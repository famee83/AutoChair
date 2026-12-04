import type { CrossSection, Manifold } from 'manifold-3d'
import type { BodyResult } from '../../kernel/features'
import { manifoldFromMesh } from '../../kernel/features'
import { getM } from '../../kernel/manifold'
import { weld } from '../../kernel/mesh'
import type { CamOp, CamSetup, CamTool, Doc } from '../../kernel/types'
import type { CamResult, Move, OpResult } from '../../store/cam'
import type { V3 } from '../../kernel/vec'

interface Frame {
  side: 'top' | 'bottom'
  ox: number
  oy: number
  ztop: number
  ymin: number
  ymax: number
  zmin: number
  zmax: number
}

export const toWork = (f: Frame, p: V3): V3 =>
  f.side === 'top' ? [p[0] - f.ox, p[1] - f.oy, p[2] - f.ztop] : [p[0] - f.ox, f.ymin + f.ymax - p[1] - f.oy, f.zmin + f.zmax - p[2] - f.ztop]
export const toWorld = (f: Frame, p: V3): V3 =>
  f.side === 'top' ? [p[0] + f.ox, p[1] + f.oy, p[2] + f.ztop] : [p[0] + f.ox, f.ymin + f.ymax - (p[1] + f.oy), f.zmin + f.zmax - (p[2] + f.ztop)]

export function makeFrame(bodies: BodyResult[], cam: CamSetup, side: 'top' | 'bottom'): Frame {
  const min: V3 = [Infinity, Infinity, Infinity]
  const max: V3 = [-Infinity, -Infinity, -Infinity]
  for (const b of bodies) for (let k = 0; k < 3; k++) {
    min[k] = Math.min(min[k], b.min[k])
    max[k] = Math.max(max[k], b.max[k])
  }
  return { side, ox: min[0] - cam.stockMargin, oy: min[1] - cam.stockMargin, ztop: max[2] + cam.stockTop, ymin: min[1], ymax: max[1], zmin: min[2], zmax: max[2] }
}

export function worldStock(bodies: BodyResult[], cam: CamSetup): { min: V3; max: V3 } {
  const min: V3 = [Infinity, Infinity, Infinity]
  const max: V3 = [-Infinity, -Infinity, -Infinity]
  for (const b of bodies) for (let k = 0; k < 3; k++) {
    min[k] = Math.min(min[k], b.min[k])
    max[k] = Math.max(max[k], b.max[k])
  }
  return { min: [min[0] - cam.stockMargin, min[1] - cam.stockMargin, min[2]], max: [max[0] + cam.stockMargin, max[1] + cam.stockMargin, max[2] + cam.stockTop] }
}

function modelInWork(bodies: BodyResult[], f: Frame, trash: { delete(): void }[]): Manifold {
  const M = getM()
  const parts: Manifold[] = []
  for (const b of bodies) {
    const { pos, tris } = weld(b.mesh)
    const p2 = pos.map((p) => toWork(f, p))
    const m = manifoldFromMesh(M, p2, tris)
    trash.push(m)
    parts.push(m)
  }
  const u = parts.length > 1 ? M.Manifold.union(parts) : parts[0]
  trash.push(u)
  return u
}

const fnum = (n: number) => {
  const s = n.toFixed(3).replace(/\.?0+$/, '')
  return s === '-0' ? '0' : s
}

function nearestStart(loop: [number, number][], at: [number, number] | null): [number, number][] {
  if (!at) return loop
  let bi = 0
  let bd = Infinity
  loop.forEach((p, i) => {
    const d = Math.hypot(p[0] - at[0], p[1] - at[1])
    if (d < bd) {
      bd = d
      bi = i
    }
  })
  return [...loop.slice(bi), ...loop.slice(0, bi)]
}

export function generateCam(bodies: BodyResult[], doc: Doc): CamResult {
  const cam = doc.cam
  const M = getM()
  const solids = bodies.filter((b) => b.visible && !b.surface)
  if (!solids.length) throw new Error('No bodies to machine')
  const trash: { delete(): void }[] = []
  const results: OpResult[] = []
  const tools = new Map<string, CamTool>(cam.tools.map((t) => [t.id, t]))
  const stock = worldStock(solids, cam)
  let totalLen = 0
  let cutLen = 0
  let timeMin = 0
  const frames = { top: makeFrame(solids, cam, 'top'), bottom: makeFrame(solids, cam, 'bottom') }
  const models: Partial<Record<'top' | 'bottom', Manifold>> = {}
  const modelFor = (side: 'top' | 'bottom') => (models[side] ??= modelInWork(solids, frames[side], trash))

  try {
    for (const op of cam.ops) {
      if (!op.enabled) continue
      const tool = tools.get(op.tool)
      if (!tool) continue
      const side = op.side ?? cam.side
      const f = frames[side]
      const model = modelFor(side)
      const moves: Move[] = []
      const warnings: string[] = []
      const r = tool.dia / 2
      const safeZ = cam.safeZ
      const topZ = 0
      const partBottomZ = f.zmin - f.ztop
      const partTopZ = f.zmax - f.ztop
      const sx0 = 0
      const sy0 = 0
      const [sx1, sy1] = stockSize(solids, cam)
      let last: [number, number] | null = null
      const rapidTo = (x: number, y: number) => {
        moves.push({ k: 'rapid', p: [x, y, safeZ] })
      }
      const levels = (depth: number, step: number) => {
        const n = Math.max(1, Math.ceil(depth / Math.max(0.1, step)))
        return Array.from({ length: n }, (_, i) => -Math.min(depth, (i + 1) * (depth / n)))
      }
      const loopMoves = (loop: [number, number][], z: number) => {
        const lp = nearestStart(loop, last)
        rapidTo(lp[0][0], lp[0][1])
        moves.push({ k: 'plunge', p: [lp[0][0], lp[0][1], z], f: op.plunge })
        for (let i = 1; i < lp.length; i++) moves.push({ k: 'cut', p: [lp[i][0], lp[i][1], z], f: op.feed })
        moves.push({ k: 'cut', p: [lp[0][0], lp[0][1], z], f: op.feed })
        last = lp[0]
      }
      const sliceAt = (z: number): CrossSection | null => {
        const zz = Math.max(partBottomZ + 0.01, Math.min(partTopZ - 0.01, z))
        if (z > partTopZ - 0.005) return null
        const cs = model.slice(zz)
        trash.push(cs)
        return cs
      }
      const layerOutline = (zBottom: number, step: number): CrossSection | null => {
        const a = sliceAt(zBottom + 0.01)
        const b = sliceAt(zBottom + step)
        if (!a && !b) return null
        const parts = [a, b].filter(Boolean) as CrossSection[]
        const u = parts.length > 1 ? M.CrossSection.union(parts) : parts[0]
        trash.push(u)
        return u
      }
      if (op.type === 'contour') {
        const depth = Math.abs(partBottomZ) + 0.3
        const lv = levels(depth, op.stepdown)
        const step = depth / lv.length
        for (const z of lv) {
          const out = layerOutline(z, step)
          if (!out) continue
          const off = out.offset(r + 0.02, 'Round', 2, 32)
          trash.push(off)
          for (const loop of off.toPolygons() as [number, number][][]) {
            if (loop.length < 3) continue
            loopMoves(loop, Math.max(z, partBottomZ - 0.3))
          }
        }
      } else if (op.type === 'pocket') {
        const depth = Math.abs(partBottomZ) + 0.3
        const lv = levels(depth, op.stepdown)
        const step = depth / lv.length
        const stockCS = M.CrossSection.square([sx1 - sx0, sy1 - sy0], false)
        trash.push(stockCS)
        for (const z of lv) {
          const out = layerOutline(z, step)
          const region = out ? M.CrossSection.difference(stockCS, out) : stockCS
          trash.push(region)
          for (let k = 0; k < 80; k++) {
            const o = region.offset(-(r + k * Math.max(0.2, op.stepover)), 'Round', 2, 32)
            trash.push(o)
            if (o.isEmpty()) break
            for (const loop of o.toPolygons() as [number, number][][]) if (loop.length >= 3) loopMoves(loop, Math.max(z, partBottomZ - 0.3))
          }
        }
        if (!moves.length) warnings.push('Nothing to clear with this tool (region narrower than the tool)')
      } else if (op.type === 'drill') {
        const drills: NonNullable<OpResult['drills']> = []
        for (const b of solids) {
          for (const h of b.analysis.holes) {
            const s = toWork(f, h.start)
            const e = toWork(f, [h.start[0] + h.axis[0], h.start[1] + h.axis[1], h.start[2] + h.axis[2]])
            const ax: V3 = [e[0] - s[0], e[1] - s[1], e[2] - s[2]]
            if (ax[2] > -0.9) continue // must drill downward in this setup
            if (Math.abs(h.radius * 2 - tool.dia) > 0.75) {
              warnings.push(`Hole Ø${(h.radius * 2).toFixed(2)} does not match tool Ø${tool.dia}`)
              continue
            }
            const thick = f.zmax - f.zmin
            const z1 = s[2] - (h.through ? thick + 1 : h.depth)
            drills.push({ x: s[0], y: s[1], z0: s[2], z1, peck: Math.max(0.5, op.stepdown) })
          }
        }
        // nearest-neighbour ordering
        const ordered: typeof drills = []
        let cur: [number, number] = [0, 0]
        const pool = drills.slice()
        while (pool.length) {
          let bi = 0
          let bd = Infinity
          pool.forEach((d, i) => {
            const dd = Math.hypot(d.x - cur[0], d.y - cur[1])
            if (dd < bd) {
              bd = dd
              bi = i
            }
          })
          const d = pool.splice(bi, 1)[0]
          ordered.push(d)
          cur = [d.x, d.y]
        }
        for (const d of ordered) {
          rapidTo(d.x, d.y)
          let z = d.z0
          moves.push({ k: 'rapid', p: [d.x, d.y, d.z0 + 2] })
          while (z > d.z1 + 1e-6) {
            z = Math.max(d.z1, z - d.peck)
            moves.push({ k: 'plunge', p: [d.x, d.y, z], f: op.plunge })
            if (z > d.z1 + 1e-6) moves.push({ k: 'rapid', p: [d.x, d.y, z + 0.5] })
          }
          moves.push({ k: 'rapid', p: [d.x, d.y, safeZ] })
        }
        if (!ordered.length) warnings.push(`No holes accessible from the ${side} side for this tool`)
        results.push({ opId: op.id, opType: op.type, side, tool: tool.id, moves, drills: ordered, warnings })
        accumulate(moves)
        continue
      }
      if (moves.length) moves.push({ k: 'rapid', p: [moves[moves.length - 1].p[0], moves[moves.length - 1].p[1], safeZ] })
      if (!moves.length && !warnings.length) warnings.push('No toolpath produced')
      results.push({ opId: op.id, opType: op.type, side, tool: tool.id, moves, warnings })
      accumulate(moves)
      void topZ
    }
  } finally {
    for (const t of trash) {
      try {
        t.delete()
      } catch {
        /* ignore */
      }
    }
  }

  function accumulate(moves: Move[]) {
    for (let i = 1; i < moves.length; i++) {
      const a = moves[i - 1].p
      const b = moves[i].p
      const l = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2])
      totalLen += l
      if (moves[i].k !== 'rapid') {
        cutLen += l
        timeMin += l / (moves[i].f || 500)
      } else timeMin += l / 6000
    }
  }

  const res: CamResult = { ops: results, stock, length: totalLen, cutLength: cutLen, timeMin, gcode: '' }
  res.gcode = postProcess(res, doc)
  return res
}

function stockSize(bodies: BodyResult[], cam: CamSetup): [number, number, number] {
  const s = worldStock(bodies, cam)
  return [s.max[0] - s.min[0], s.max[1] - s.min[1], s.max[2] - s.min[2]]
}

export function postProcess(res: CamResult, doc: Doc): string {
  const cam = doc.cam
  const fanuc = cam.dialect === 'fanuc'
  const L: string[] = []
  let n = 10
  const N = (s: string) => (fanuc ? `N${n++ * 1} ${s}` : s)
  const size = [res.stock.max[0] - res.stock.min[0], res.stock.max[1] - res.stock.min[1], res.stock.max[2] - res.stock.min[2]]
  if (fanuc) {
    L.push('%')
    L.push(`O1001 (${doc.drawing.title.part.toUpperCase()})`)
  }
  L.push(`(GENERATED BY FUSIONWEB CAM PREVIEW - ${fanuc ? 'FANUC' : 'GRBL'})`)
  L.push(`(STOCK ${fnum(size[0])} X ${fnum(size[1])} X ${fnum(size[2])} MM, WCS AT STOCK LOWER-LEFT, Z0 = STOCK TOP)`)
  L.push(N('G90 G94 G17 G21'))
  if (fanuc) L.push(N('G49 G80 G40'))
  let curSide = ''
  let curTool = ''
  const toolOf = (id: string) => cam.tools.find((t) => t.id === id)!
  res.ops.forEach((o, oi) => {
    const op = cam.ops.find((x) => x.id === o.opId) as CamOp
    const tool = toolOf(o.tool)
    if (curSide !== o.side) {
      curSide = o.side
      const wcs = o.side === 'top' ? 'G54' : 'G55'
      L.push(`(--- SETUP ${o.side === 'top' ? 1 : 2}: ${o.side.toUpperCase()} SIDE${o.side === 'bottom' ? ' - FLIP PART ABOUT X AXIS' : ''} ---)`)
      if (fanuc) L.push(N(wcs))
      else if (oi > 0) L.push('M0 (FLIP PART, RE-ZERO)')
    }
    L.push(`(OP${oi + 1}: ${o.opType.toUpperCase()} - T${tool.id.replace('T', '')} ${tool.name})`)
    if (curTool !== tool.id) {
      curTool = tool.id
      if (fanuc) L.push(N(`T${tool.id.replace('T', '')} M6`))
      else L.push(`M0 (TOOL CHANGE: ${tool.name})`)
    }
    L.push(N(`S${op.rpm} M3`))
    if (fanuc) L.push(N(`G43 H${tool.id.replace('T', '')} Z${fnum(cam.safeZ)}`))
    if (fanuc && o.opType === 'drill' && o.drills?.length) {
      L.push(N('G0 Z' + fnum(cam.safeZ)))
      o.drills.forEach((d, i) => {
        const g = i === 0 ? `G83 X${fnum(d.x)} Y${fnum(d.y)} Z${fnum(d.z1)} R${fnum(d.z0 + 2)} Q${fnum(d.peck)} F${fnum(op.plunge)}` : `X${fnum(d.x)} Y${fnum(d.y)}`
        L.push(N(g))
      })
      L.push(N('G80'))
    } else {
      let mode = ''
      let lx = NaN, ly = NaN, lz = NaN
      for (const m of o.moves) {
        const [x, y, z] = m.p
        const code = m.k === 'rapid' ? 'G0' : 'G1'
        const parts: string[] = []
        if (code !== mode) parts.push(code)
        if (x !== lx) parts.push(`X${fnum(x)}`)
        if (y !== ly) parts.push(`Y${fnum(y)}`)
        if (z !== lz) parts.push(`Z${fnum(z)}`)
        if (m.k !== 'rapid' && m.f) parts.push(`F${fnum(m.f)}`)
        mode = code
        lx = x; ly = y; lz = z
        if (parts.length) L.push(N(parts.join(' ')))
      }
    }
    L.push(N('M5'))
    if (fanuc) L.push(N('G91 G28 Z0'), N('G90'))
  })
  if (fanuc) L.push(N('G91 G28 X0 Y0'), N('G90'), 'M30', '%')
  else L.push('G0 X0 Y0', 'M2')
  return L.join('\n')
}
