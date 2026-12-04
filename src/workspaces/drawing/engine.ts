import type { BodyResult, BuildResult } from '../../kernel/features'
import { manifoldFromMesh } from '../../kernel/features'
import { getM } from '../../kernel/manifold'
import { weld } from '../../kernel/mesh'
import { getMaterial } from '../../kernel/materials'
import type { Doc, DrawingView } from '../../kernel/types'
import { cross, dot, norm, sub, type V2, type V3 } from '../../kernel/vec'

export type Prim =
  | { t: 'line'; x1: number; y1: number; x2: number; y2: number; w: number; dash?: number[]; color?: string }
  | { t: 'poly'; pts: [number, number][]; fill?: string; stroke?: string; w?: number; closed?: boolean; dash?: number[] }
  | { t: 'circle'; cx: number; cy: number; r: number; w: number; fill?: string; dash?: number[] }
  | { t: 'text'; x: number; y: number; s: string; size: number; anchor?: 'start' | 'middle' | 'end'; rot?: number; bold?: boolean; color?: string }
  | { t: 'image'; x: number; y: number; w: number; h: number; src: string }

export interface SheetModel {
  w: number
  h: number
  prims: Prim[]
  boxes: { id: string; x: number; y: number; w: number; h: number }[]
  scale: number
}

export const SHEETS = { A4: [297, 210], A3: [420, 297] } as const

interface Basis {
  f: V3
  r: V3
  u: V3
}
const basisOf = (f: V3, up: V3): Basis => {
  f = norm(f)
  const r = norm(cross(f, up))
  const u = cross(r, f)
  return { f, r, u }
}

const BASES: Record<string, Basis> = {
  base: basisOf([0, 1, 0], [0, 0, 1]),
  back: basisOf([0, -1, 0], [0, 0, 1]),
  top: basisOf([0, 0, -1], [0, 1, 0]),
  bottom: basisOf([0, 0, 1], [0, -1, 0]),
  right: basisOf([-1, 0, 0], [0, 0, 1]),
  left: basisOf([1, 0, 0], [0, 0, 1]),
  iso: basisOf([-1, 1, -0.85], [0, 0, 1]),
}

const P2 = (b: Basis, p: V3): V2 => [dot(p, b.r), dot(p, b.u)]

export interface ViewGeom {
  lines: { a: V2; b: V2; vis: boolean; kind: 'feat' | 'sil' }[]
  polylines: { pts: V2[]; vis: boolean }[]
  polys: { pts: V2[]; shade: number }[]
  hatch: V2[][]
  outline: V2[][]
  bounds: { x0: number; y0: number; x1: number; y1: number }
  holes: { c: V2; r: number; dir: 'axial' | 'side'; dia: number; depth: number; axis2: [V2, V2]; through: boolean; visible: boolean }[]
  basis: Basis
}

interface SoupTri {
  a: V3
  b: V3
  c: V3
  n: V3
  g: number
  bi: number
}

function rayHits(tris: SoupTri[], bb: number[][], o: V2, depth: number, B: Basis, eps: number): boolean {
  // viewer is at depth -∞ along f; a triangle occludes if it is in front (smaller depth) of the point
  for (let i = 0; i < tris.length; i++) {
    const bx = bb[i]
    if (o[0] < bx[0] || o[0] > bx[2] || o[1] < bx[1] || o[1] > bx[3]) continue
    const t = tris[i]
    const A = P2(B, t.a)
    const Bq = P2(B, t.b)
    const C = P2(B, t.c)
    const d = (Bq[1] - C[1]) * (A[0] - C[0]) + (C[0] - Bq[0]) * (A[1] - C[1])
    if (Math.abs(d) < 1e-12) continue
    const l1 = ((Bq[1] - C[1]) * (o[0] - C[0]) + (C[0] - Bq[0]) * (o[1] - C[1])) / d
    const l2 = ((C[1] - A[1]) * (o[0] - C[0]) + (A[0] - C[0]) * (o[1] - C[1])) / d
    const l3 = 1 - l1 - l2
    if (l1 < -1e-7 || l2 < -1e-7 || l3 < -1e-7) continue
    const z = l1 * dot(t.a, B.f) + l2 * dot(t.b, B.f) + l3 * dot(t.c, B.f)
    if (z < depth - eps) return true
  }
  return false
}

export function viewGeometry(bodies: BodyResult[], kind: DrawingView['type'], opts: { section?: { axis: 'x' | 'y' | 'z'; offset: number } } = {}): ViewGeom {
  let B = BASES[kind === 'section' || kind === 'detail' ? 'base' : kind] ?? BASES.base
  let work = bodies.filter((b) => !b.surface)
  let hatch: V2[][] = []
  let cut: { axis: 'x' | 'y' | 'z'; offset: number } | null = null
  const owned: { delete(): void }[] = []
  if (kind === 'section' && opts.section) {
    cut = opts.section
    const M = getM()
    B = cut.axis === 'y' ? BASES.base : cut.axis === 'x' ? BASES.right : BASES.top
    const normal: V3 = cut.axis === 'y' ? [0, 1, 0] : cut.axis === 'x' ? [-1, 0, 0] : [0, 0, -1]
    const off = cut.axis === 'y' ? cut.offset : cut.axis === 'x' ? -cut.offset : -cut.offset
    const trimmedBodies: BodyResult[] = []
    for (const b of work) {
      const { pos, tris } = weld(b.mesh)
      const m = manifoldFromMesh(M, pos, tris)
      owned.push(m)
      const t = m.trimByPlane(normal, off)
      owned.push(t)
      if (t.isEmpty()) continue
      const mesh = t.getMesh()
      const np = mesh.numProp
      const positions = new Float32Array((mesh.vertProperties.length / np) * 3)
      for (let i = 0; i < positions.length / 3; i++) positions.set([mesh.vertProperties[i * np], mesh.vertProperties[i * np + 1], mesh.vertProperties[i * np + 2]], i * 3)
      const mm = { positions, indices: new Uint32Array(mesh.triVerts) }
      trimmedBodies.push({ ...b, mesh: mm, analysis: null as never })
      // cross-section for hatching
      const rot = cut.axis === 'z' ? m : cut.axis === 'x' ? m.rotate([0, -90, 0]) : m.rotate([90, 0, 0])
      if (rot !== m) owned.push(rot)
      const cs = rot.slice(cut.offset)
      owned.push(cs)
      for (const poly of cs.toPolygons()) {
        const pts: V2[] = poly.map(([x, y]) => {
          const w: V3 = cut!.axis === 'y' ? [x, cut!.offset, -y] : cut!.axis === 'x' ? [cut!.offset, y, -x] : [x, y, cut!.offset]
          return P2(B, w)
        })
        hatch.push(pts)
      }
    }
    work = trimmedBodies
  }

  // triangle soup + edge candidates
  const tris: SoupTri[] = []
  const cand: { a: V3; b: V3; kind: 'feat' | 'sil' }[] = []
  work.forEach((b, bi) => {
    const { pos, tris: tr } = weld(b.mesh)
    const edgeMap = new Map<number, number[]>()
    const key = (u: number, v: number) => (u < v ? u * 4194304 + v : v * 4194304 + u)
    tr.forEach(([a, bb, c], t) => {
      const n = norm(cross(sub(pos[bb], pos[a]), sub(pos[c], pos[a])))
      tris.push({ a: pos[a], b: pos[bb], c: pos[c], n, g: -1, bi })
      for (const [u, v] of [[a, bb], [bb, c], [c, a]] as [number, number][]) {
        const k = key(u, v)
        if (!edgeMap.has(k)) edgeMap.set(k, [])
        edgeMap.get(k)!.push(tris.length - 1)
      }
    })
    const featKeys = new Set<string>()
    const vk = (p: V3) => `${Math.round(p[0] * 1e3)},${Math.round(p[1] * 1e3)},${Math.round(p[2] * 1e3)}`
    if (b.analysis) {
      for (const e of b.analysis.edges)
        for (const s of e.segs) {
          cand.push({ a: s.a, b: s.b, kind: 'feat' })
          featKeys.add(vk(s.a) + '|' + vk(s.b))
          featKeys.add(vk(s.b) + '|' + vk(s.a))
        }
    }
    for (const [k, l] of edgeMap) {
      const u = Math.floor(k / 4194304)
      const v = k % 4194304
      if (l.length === 1) {
        // open boundary (cut face edges) – always a feature
        cand.push({ a: pos[u], b: pos[v], kind: 'feat' })
        continue
      }
      if (l.length !== 2) continue
      const d1 = dot(tris[l[0]].n, B.f)
      const d2 = dot(tris[l[1]].n, B.f)
      const isFeature = featKeys.has(vk(pos[u]) + '|' + vk(pos[v]))
      if (!b.analysis && dot(tris[l[0]].n, tris[l[1]].n) < Math.cos((25 * Math.PI) / 180)) {
        cand.push({ a: pos[u], b: pos[v], kind: 'feat' })
        continue
      }
      if (!isFeature && d1 * d2 < 0 && Math.abs(d1) + Math.abs(d2) > 1e-4) cand.push({ a: pos[u], b: pos[v], kind: 'sil' })
    }
  })

  // 2D bounding boxes for occlusion culling
  const bbs = tris.map((t) => {
    const A = P2(B, t.a)
    const Bq = P2(B, t.b)
    const C = P2(B, t.c)
    return [Math.min(A[0], Bq[0], C[0]) - 1e-6, Math.min(A[1], Bq[1], C[1]) - 1e-6, Math.max(A[0], Bq[0], C[0]) + 1e-6, Math.max(A[1], Bq[1], C[1]) + 1e-6]
  })
  const lines: ViewGeom['lines'] = []
  for (const e of cand) {
    const L = Math.hypot(e.a[0] - e.b[0], e.a[1] - e.b[1], e.a[2] - e.b[2])
    const n = Math.max(1, Math.min(24, Math.ceil(L / 2.5)))
    let curVis: boolean | null = null
    let start: V2 | null = null
    let prev: V2 | null = null
    for (let i = 0; i < n; i++) {
      const t0 = i / n
      const t1 = (i + 1) / n
      const pa: V3 = [e.a[0] + (e.b[0] - e.a[0]) * t0, e.a[1] + (e.b[1] - e.a[1]) * t0, e.a[2] + (e.b[2] - e.a[2]) * t0]
      const pb: V3 = [e.a[0] + (e.b[0] - e.a[0]) * t1, e.a[1] + (e.b[1] - e.a[1]) * t1, e.a[2] + (e.b[2] - e.a[2]) * t1]
      const pm: V3 = [(pa[0] + pb[0]) / 2, (pa[1] + pb[1]) / 2, (pa[2] + pb[2]) / 2]
      const o = P2(B, pm)
      const vis = !rayHits(tris, bbs, o, dot(pm, B.f), B, 2e-3)
      const a2 = P2(B, pa)
      const b2 = P2(B, pb)
      if (curVis === null) {
        curVis = vis
        start = a2
      } else if (vis !== curVis) {
        lines.push({ a: start!, b: prev!, vis: curVis, kind: e.kind })
        curVis = vis
        start = a2
      }
      prev = b2
    }
    if (start && prev && curVis !== null) lines.push({ a: start, b: prev, vis: curVis, kind: e.kind })
  }

  // shaded polygons (for iso)
  const polys: ViewGeom['polys'] = []
  if (kind === 'iso') {
    const light = norm([-0.4, 0.5, -0.8])
    const front = tris.filter((t) => dot(t.n, B.f) < 0)
    front.sort((a, b) => dot(b.a, B.f) + dot(b.b, B.f) + dot(b.c, B.f) - (dot(a.a, B.f) + dot(a.b, B.f) + dot(a.c, B.f)))
    for (const t of front) polys.push({ pts: [P2(B, t.a), P2(B, t.b), P2(B, t.c)], shade: Math.max(0.12, Math.min(1, 0.35 + 0.65 * Math.max(0, -dot(t.n, light)))) })
  }

  // outline of the projected silhouette (used for dimensions)
  let outline: V2[][] = []
  try {
    const M = getM()
    const css = tris
      .map((t) => {
        const pts = [P2(B, t.a), P2(B, t.b), P2(B, t.c)]
        const area = (pts[1][0] - pts[0][0]) * (pts[2][1] - pts[0][1]) - (pts[2][0] - pts[0][0]) * (pts[1][1] - pts[0][1])
        if (Math.abs(area) < 1e-9) return null
        return area < 0 ? pts.reverse() : pts
      })
      .filter(Boolean) as V2[][]
    if (css.length && kind !== 'iso') {
      const cs = M.CrossSection.ofPolygons(css as unknown as [number, number][][], 'Positive')
      outline = cs.toPolygons() as V2[][]
      cs.delete()
    }
  } catch {
    outline = []
  }

  // holes
  const holes: ViewGeom['holes'] = []
  if (kind !== 'section') {
    for (const b of work) {
      for (const h of b.analysis?.holes ?? []) {
        const along = dot(norm(h.axis), B.f)
        const c3 = h.start
        const end: V3 = [h.start[0] + h.axis[0] * h.depth, h.start[1] + h.axis[1] * h.depth, h.start[2] + h.axis[2] * h.depth]
        if (Math.abs(along) > 0.985) {
          holes.push({ c: P2(B, c3), r: h.radius, dir: 'axial', dia: h.radius * 2, depth: h.depth, axis2: [P2(B, c3), P2(B, end)], through: h.through, visible: along > 0 || h.through })
        } else if (Math.abs(along) < 0.1) {
          holes.push({ c: P2(B, c3), r: h.radius, dir: 'side', dia: h.radius * 2, depth: h.depth, axis2: [P2(B, c3), P2(B, end)], through: h.through, visible: false })
        }
      }
    }
  }

  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity
  const grow = (p: V2) => {
    x0 = Math.min(x0, p[0]); y0 = Math.min(y0, p[1]); x1 = Math.max(x1, p[0]); y1 = Math.max(y1, p[1])
  }
  for (const l of lines) {
    grow(l.a)
    grow(l.b)
  }
  for (const p of polys) p.pts.forEach(grow)
  if (!isFinite(x0)) {
    x0 = y0 = -5
    x1 = y1 = 5
  }
  for (const o of owned) {
    try {
      o.delete()
    } catch {
      /* ignore */
    }
  }
  return { lines, polylines: mergeLines(lines), polys, hatch, outline, bounds: { x0, y0, x1, y1 }, holes, basis: B }
}


function mergeLines(lines: ViewGeom['lines']): ViewGeom['polylines'] {
  const key = (p: V2) => `${Math.round(p[0] * 500)},${Math.round(p[1] * 500)}`
  const used = new Array(lines.length).fill(false)
  const at = new Map<string, number[]>()
  lines.forEach((l, i) => {
    for (const p of [l.a, l.b]) {
      const k = key(p)
      if (!at.has(k)) at.set(k, [])
      at.get(k)!.push(i)
    }
  })
  const out: ViewGeom['polylines'] = []
  const next = (pt: V2, from: number, vis: boolean): number => {
    const c = (at.get(key(pt)) ?? []).filter((j) => j !== from && !used[j] && lines[j].vis === vis)
    return c.length === 1 && (at.get(key(pt)) ?? []).length === 2 ? c[0] : -1
  }
  for (let i = 0; i < lines.length; i++) {
    if (used[i]) continue
    used[i] = true
    const pts: V2[] = [lines[i].a, lines[i].b]
    const vis = lines[i].vis
    for (let side = 0; side < 2; side++) {
      for (let guard = 0; guard < 100000; guard++) {
        const end = side === 0 ? pts[pts.length - 1] : pts[0]
        const j = next(end, -1, vis)
        if (j < 0) break
        used[j] = true
        const o = key(lines[j].a) === key(end) ? lines[j].b : lines[j].a
        if (side === 0) pts.push(o)
        else pts.unshift(o)
      }
    }
    out.push({ pts, vis })
  }
  return out
}

const geomCache = new WeakMap<BuildResult, Map<string, ViewGeom>>()
export function cachedGeometry(build: BuildResult, v: DrawingView): ViewGeom {
  let m = geomCache.get(build)
  if (!m) {
    m = new Map()
    geomCache.set(build, m)
  }
  const key = `${v.type}|${v.axis ?? ''}|${v.offset ?? ''}`
  let g = m.get(key)
  if (!g) {
    g = viewGeometry(build.bodies.filter((b) => b.visible), v.type, v.type === 'section' ? { section: { axis: v.axis ?? 'y', offset: v.offset ?? 0 } } : {})
    m.set(key, g)
  }
  return g
}

// ───────────────────────── sheet composition ─────────────────────────

const STD_SCALES = [10, 5, 4, 2, 1, 0.5, 0.25, 0.2, 0.1, 0.05]
const scaleLabel = (s: number) => (s >= 1 ? `${s}:1` : `1:${Math.round(1 / s)}`)

export function autoScale(doc: Doc, build: BuildResult): number {
  const [W, H] = SHEETS[doc.drawing.sheet]
  const g = viewGeometry(build.bodies.filter((b) => b.visible), 'base')
  const t = viewGeometry(build.bodies.filter((b) => b.visible), 'top')
  const r = viewGeometry(build.bodies.filter((b) => b.visible), 'right')
  const wf = g.bounds.x1 - g.bounds.x0
  const hf = g.bounds.y1 - g.bounds.y0
  const dt = t.bounds.y1 - t.bounds.y0
  const wr = r.bounds.x1 - r.bounds.x0
  const availW = W - 20 - 30 - 70
  const availH = H - 12 - 48 - 20 - 34
  for (const s of STD_SCALES) {
    if ((wf + wr) * s + 26 <= availW && (dt + hf) * s + 26 <= availH) return s
  }
  return 0.05
}

export function layoutViews(doc: Doc, build: BuildResult): DrawingView[] {
  const d = doc.drawing
  const [W, H] = SHEETS[d.sheet]
  const s = d.scale || autoScale(doc, build)
  const vis = build.bodies.filter((b) => b.visible)
  const G = (t: DrawingView['type']) => viewGeometry(vis, t)
  const gb = G('base').bounds
  const gt = G('top').bounds
  const gr = G('right').bounds
  const wf = (gb.x1 - gb.x0) * s
  const hf = (gb.y1 - gb.y0) * s
  const dt = (gt.y1 - gt.y0) * s
  const wr = (gr.x1 - gr.x0) * s
  const gap = 26
  const left = 22
  const top = 20
  const third = d.title.projection === 'third'
  const usableBottom = H - 12 - 48
  const totalH = dt + gap + hf
  const y0 = Math.max(top, top + (usableBottom - top - totalH) / 2)
  const out: DrawingView[] = []
  const cx = left + 25 + wf / 2
  const frontY = third ? y0 + dt + gap + hf / 2 : y0 + hf / 2
  const topY = third ? y0 + dt / 2 : y0 + hf + gap + dt / 2
  for (const v of d.views) {
    let x = cx
    let y = frontY
    switch (v.type) {
      case 'base':
      case 'section':
        break
      case 'top':
        y = topY
        break
      case 'bottom':
        x = third ? cx + wf / 2 + gap + wr / 2 : cx - wf / 2 - gap - wr / 2
        y = topY
        break
      case 'right':
        x = third ? cx + wf / 2 + gap + wr / 2 : cx - wf / 2 - gap - wr / 2
        break
      case 'left':
        x = third ? cx - wf / 2 - gap - wr / 2 : cx + wf / 2 + gap + wr / 2
        break
      case 'back':
        x = cx + wf / 2 + gap * 2 + wr
        break
      case 'iso':
        x = W - 12 - 55
        y = y0 + 40
        break
      case 'detail':
        x = W - 70
        y = H - 12 - 48 - 40
        break
    }
    out.push({ ...v, x, y })
  }
  // spread sections to the right of the right view
  const secs = out.filter((v) => v.type === 'section')
  secs.forEach((v, i) => {
    v.x = cx + wf / 2 + gap + wr + 30 + i * 10
    v.y = frontY
  })
  return out
}

const fm = (v: number, units: 'mm' | 'in') => (units === 'in' ? (v / 25.4).toFixed(3) : +v.toFixed(2) === Math.round(v) ? String(Math.round(v)) : (+v.toFixed(2)).toString())

function dimension(prims: Prim[], x1: number, y1: number, x2: number, y2: number, off: number, text: string, orient: 'h' | 'v', side: 1 | -1 = 1) {
  const w = 0.13
  const ext = 1.5
  const arrow = (x: number, y: number, dx: number, dy: number) => {
    const L = 2.4
    const wd = 0.7
    prims.push({ t: 'poly', pts: [[x, y], [x - dx * L + dy * wd, y - dy * L - dx * wd], [x - dx * L - dy * wd, y - dy * L + dx * wd]], fill: '#111', stroke: '#111', w: 0.05, closed: true })
  }
  if (orient === 'h') {
    const yy = (side === 1 ? Math.max(y1, y2) : Math.min(y1, y2)) + side * off
    prims.push({ t: 'line', x1, y1: y1 + side * 1.2, x2: x1, y2: yy + side * ext, w })
    prims.push({ t: 'line', x1: x2, y1: y2 + side * 1.2, x2, y2: yy + side * ext, w })
    prims.push({ t: 'line', x1, y1: yy, x2, y2: yy, w })
    const d = x2 >= x1 ? 1 : -1
    arrow(x1, yy, -d, 0)
    arrow(x2, yy, d, 0)
    prims.push({ t: 'text', x: (x1 + x2) / 2, y: yy - 0.8, s: text, size: 2.8, anchor: 'middle' })
  } else {
    const xx = (side === 1 ? Math.max(x1, x2) : Math.min(x1, x2)) + side * off
    prims.push({ t: 'line', x1: x1 + side * 1.2, y1, x2: xx + side * ext, y2: y1, w })
    prims.push({ t: 'line', x1: x2 + side * 1.2, y1: y2, x2: xx + side * ext, y2, w })
    prims.push({ t: 'line', x1: xx, y1, x2: xx, y2, w })
    const d = y2 >= y1 ? 1 : -1
    arrow(xx, y1, 0, -d)
    arrow(xx, y2, 0, d)
    prims.push({ t: 'text', x: xx - 0.9, y: (y1 + y2) / 2, s: text, size: 2.8, anchor: 'middle', rot: -90 })
  }
}

function clusterCoords(vals: number[]): number[] {
  const s = vals.slice().sort((a, b) => a - b)
  const out: number[] = []
  for (const v of s) if (!out.length || v - out[out.length - 1] > 0.25) out.push(v)
  return out
}

function hatchLines(polys: V2[][], spacing: number): [V2, V2][] {
  const out: [V2, V2][] = []
  if (!polys.length) return out
  // 45° lines: u = x + y constant
  let umin = Infinity
  let umax = -Infinity
  for (const p of polys) for (const [x, y] of p) { umin = Math.min(umin, x + y); umax = Math.max(umax, x + y) }
  for (let u = Math.ceil(umin / spacing) * spacing; u <= umax; u += spacing) {
    const xs: number[] = []
    for (const p of polys)
      for (let i = 0; i < p.length; i++) {
        const a = p[i]
        const b = p[(i + 1) % p.length]
        const ua = a[0] + a[1]
        const ub = b[0] + b[1]
        if ((ua - u) * (ub - u) < 0) {
          const t = (u - ua) / (ub - ua)
          xs.push(a[0] + (b[0] - a[0]) * t)
        }
      }
    xs.sort((a, b) => a - b)
    for (let i = 0; i + 1 < xs.length; i += 2) out.push([[xs[i], u - xs[i]], [xs[i + 1], u - xs[i + 1]]])
  }
  return out
}

function clipSegCircle(a: V2, b: V2, c: V2, r: number): [V2, V2] | null {
  const dx = b[0] - a[0]
  const dy = b[1] - a[1]
  const fx = a[0] - c[0]
  const fy = a[1] - c[1]
  const A = dx * dx + dy * dy
  const Bq = 2 * (fx * dx + fy * dy)
  const C = fx * fx + fy * fy - r * r
  if (A < 1e-12) return C <= 0 ? [a, b] : null
  const disc = Bq * Bq - 4 * A * C
  if (disc < 0) return null
  const s = Math.sqrt(disc)
  const t0 = Math.max(0, (-Bq - s) / (2 * A))
  const t1 = Math.min(1, (-Bq + s) / (2 * A))
  if (t0 >= t1) return null
  return [[a[0] + dx * t0, a[1] + dy * t0], [a[0] + dx * t1, a[1] + dy * t1]]
}

export function buildSheet(doc: Doc, build: BuildResult | null, lastRender?: string | null): SheetModel {
  const d = doc.drawing
  const [W, H] = SHEETS[d.sheet]
  const prims: Prim[] = []
  const boxes: SheetModel['boxes'] = []
  // border & frame
  prims.push({ t: 'line', x1: 5, y1: 5, x2: W - 5, y2: 5, w: 0.25 }, { t: 'line', x1: W - 5, y1: 5, x2: W - 5, y2: H - 5, w: 0.25 }, { t: 'line', x1: W - 5, y1: H - 5, x2: 5, y2: H - 5, w: 0.25 }, { t: 'line', x1: 5, y1: H - 5, x2: 5, y2: 5, w: 0.25 })
  prims.push({ t: 'poly', pts: [[10, 10], [W - 10, 10], [W - 10, H - 10], [10, H - 10]], stroke: '#000', w: 0.6, closed: true })
  // zone ticks
  for (let i = 1; i < 6; i++) {
    const x = 10 + ((W - 20) * i) / 6
    prims.push({ t: 'line', x1: x, y1: 5, x2: x, y2: 10, w: 0.2 }, { t: 'line', x1: x, y1: H - 10, x2: x, y2: H - 5, w: 0.2 })
    prims.push({ t: 'text', x: x - (W - 20) / 12, y: 8.6, s: String(i), size: 2.5, anchor: 'middle' })
  }
  'ABCD'.split('').forEach((c, i) => {
    const y = 10 + ((H - 20) * (i + 0.5)) / 4
    prims.push({ t: 'text', x: 7.5, y: y + 1, s: c, size: 2.5, anchor: 'middle' })
  })
  const vis = build?.bodies.filter((b) => b.visible && !b.surface) ?? []
  const scale = build ? d.scale || autoScale(doc, build) : 1
  let mass = 0
  for (const b of vis) mass += (b.volume / 1000) * getMaterial(b.material).density
  const units = doc.units
  if (build && vis.length) {
    const views = layoutViews(doc, build).map((v, i) => ({ ...v, x: d.views[i].x || v.x, y: d.views[i].y || v.y }))
    // pre-compute geometry
    for (const v of views) {
      const g = cachedGeometry(build, v)
      const s = v.type === 'detail' ? (v.zoom ?? 2) * scale : v.type === 'iso' ? scale * 0.8 : scale
      const cx = (g.bounds.x0 + g.bounds.x1) / 2
      const cy = (g.bounds.y0 + g.bounds.y1) / 2
      let T = (p: V2): [number, number] => [v.x + (p[0] - cx) * s, v.y - (p[1] - cy) * s]
      let clip: { c: V2; r: number } | null = null
      let detailLabel = ''
      if (v.type === 'detail') {
        const parent = views.find((p) => p.id === v.parent) ?? views.find((p) => p.type === 'base')!
        const pg = cachedGeometry(build, parent)
        const pcx = (pg.bounds.x0 + pg.bounds.x1) / 2
        const pcy = (pg.bounds.y0 + pg.bounds.y1) / 2
        const dc: V2 = [pcx + (v.cx ?? 0), pcy + (v.cy ?? 0)]
        clip = { c: dc, r: v.r ?? 8 }
        T = (p) => [v.x + (p[0] - dc[0]) * s, v.y - (p[1] - dc[1]) * s]
        detailLabel = v.label ?? 'A'
        // mark region on parent
        const ps = parent.type === 'iso' ? scale * 0.8 : scale
        const [px, py] = [parent.x + (dc[0] - pcx) * ps, parent.y - (dc[1] - pcy) * ps]
        prims.push({ t: 'circle', cx: px, cy: py, r: (v.r ?? 8) * ps, w: 0.2, dash: [3, 1, 0.6, 1] })
        prims.push({ t: 'text', x: px + (v.r ?? 8) * ps + 1, y: py - (v.r ?? 8) * ps, s: detailLabel, size: 3.5, bold: true })
      }
      // shaded polygons
      for (const p of g.polys) {
        const sh = Math.round(60 + 180 * p.shade)
        const col = `rgb(${sh},${sh + 4},${sh + 10})`
        prims.push({ t: 'poly', pts: p.pts.map(T), fill: col, stroke: col, w: 0.08, closed: true })
      }
      // hatch
      if (v.type === 'section' && g.hatch.length) {
        for (const [a, b] of hatchLines(g.hatch, 2.2 / s)) prims.push({ t: 'line', x1: T(a)[0], y1: T(a)[1], x2: T(b)[0], y2: T(b)[1], w: 0.13 })
      }
      const emit = (pts: V2[], vis: boolean) => {
        if (pts.length < 2) return
        const tp = pts.map((p) => T(p))
        prims.push(vis ? { t: 'poly', pts: tp, stroke: '#000', w: 0.35, closed: false } : { t: 'poly', pts: tp, stroke: '#444', w: 0.18, closed: false, dash: [1.6, 0.8] })
      }
      for (const pl of g.polylines) {
        if (!pl.vis && !d.hiddenLines) continue
        if (!pl.vis && (v.type === 'iso' || v.type === 'section')) continue
        if (!clip) {
          emit(pl.pts, pl.vis)
          continue
        }
        let run: V2[] = []
        for (let i = 0; i < pl.pts.length - 1; i++) {
          const cl = clipSegCircle(pl.pts[i], pl.pts[i + 1], clip.c, clip.r)
          if (!cl) {
            emit(run, pl.vis)
            run = []
            continue
          }
          if (!run.length) run.push(cl[0])
          run.push(cl[1])
          if (Math.hypot(cl[1][0] - pl.pts[i + 1][0], cl[1][1] - pl.pts[i + 1][1]) > 1e-6) {
            emit(run, pl.vis)
            run = []
          }
        }
        emit(run, pl.vis)
      }
      if (clip) prims.push({ t: 'circle', cx: v.x, cy: v.y, r: clip.r * s, w: 0.35, fill: 'none' })
      const bx0 = T([g.bounds.x0, g.bounds.y1])
      const bx1 = T([g.bounds.x1, g.bounds.y0])
      const box = clip ? { x: v.x - clip.r * s, y: v.y - clip.r * s, w: clip.r * s * 2, h: clip.r * s * 2 } : { x: bx0[0], y: bx0[1], w: bx1[0] - bx0[0], h: bx1[1] - bx0[1] }
      boxes.push({ id: v.id, ...box })

      // centre marks / centerlines
      if (d.centerlines && v.type !== 'iso' && v.type !== 'detail') {
        for (const h of g.holes) {
          if (!h.visible && h.dir === 'axial' && !h.through) continue
          if (h.dir === 'axial') {
            const [x, y] = T(h.c)
            const r = h.r * s
            prims.push({ t: 'line', x1: x - r - 2, y1: y, x2: x + r + 2, y2: y, w: 0.15, dash: [5, 1, 0.8, 1], color: '#c0392b' })
            prims.push({ t: 'line', x1: x, y1: y - r - 2, x2: x, y2: y + r + 2, w: 0.15, dash: [5, 1, 0.8, 1], color: '#c0392b' })
          } else {
            const a = T(h.axis2[0])
            const b = T(h.axis2[1])
            const dx = b[0] - a[0]
            const dy = b[1] - a[1]
            const L = Math.hypot(dx, dy) || 1
            prims.push({ t: 'line', x1: a[0] - (dx / L) * 2, y1: a[1] - (dy / L) * 2, x2: b[0] + (dx / L) * 2, y2: b[1] + (dy / L) * 2, w: 0.15, dash: [5, 1, 0.8, 1], color: '#c0392b' })
          }
        }
      }
      // dimensions
      if (d.autoDims && v.dims !== false && ['base', 'top', 'right', 'left', 'bottom', 'back', 'section'].includes(v.type)) {
        const xs: number[] = []
        const ys: number[] = []
        for (const loop of g.outline)
          for (let i = 0; i < loop.length; i++) {
            const a = loop[i]
            const b = loop[(i + 1) % loop.length]
            const len = Math.hypot(b[0] - a[0], b[1] - a[1])
            if (len < 3) continue
            if (Math.abs(a[1] - b[1]) < 1e-3) ys.push((a[1] + b[1]) / 2)
            if (Math.abs(a[0] - b[0]) < 1e-3) xs.push((a[0] + b[0]) / 2)
          }
        const hc = g.holes.filter((h) => h.dir === 'axial' && (h.visible || h.through))
        for (const h of hc) {
          xs.push(h.c[0])
          ys.push(h.c[1])
        }
        const cx_ = clusterCoords(xs)
        const cy_ = clusterCoords(ys)
        const bb = g.bounds
        const left = T([bb.x0, bb.y0])
        const right = T([bb.x1, bb.y0])
        const topP = T([bb.x0, bb.y1])
        const botY = left[1]
        if (cx_.length >= 2) {
          const pts = cx_.slice(0, 7)
          if (pts.length > 2) for (let i = 0; i < pts.length - 1; i++) {
            const a = T([pts[i], bb.y0])
            const b = T([pts[i + 1], bb.y0])
            dimension(prims, a[0], botY, b[0], botY, 7, fm(pts[i + 1] - pts[i], units), 'h')
          }
          dimension(prims, left[0], botY, right[0], botY, pts.length > 2 ? 14 : 7, fm(bb.x1 - bb.x0, units), 'h')
        }
        if (cy_.length >= 2) {
          const pts = cy_.slice(0, 7)
          if (pts.length > 2) for (let i = 0; i < pts.length - 1; i++) {
            const a = T([bb.x1, pts[i]])
            const b = T([bb.x1, pts[i + 1]])
            dimension(prims, right[0], a[1], right[0], b[1], 7, fm(pts[i + 1] - pts[i], units), 'v')
          }
          dimension(prims, right[0], botY, right[0], topP[1], pts.length > 2 ? 14 : 7, fm(bb.y1 - bb.y0, units), 'v')
        }
        // hole callouts
        hc.forEach((h, i) => {
          const [x, y] = T(h.c)
          const r = h.r * s
          const ang = (-35 - i * 12) * (Math.PI / 180) + (Math.PI * 0.0)
          const sx = x + Math.cos(ang) * r
          const sy = y + Math.sin(ang) * r
          const ex = x + Math.cos(ang) * (r + 10)
          const ey = y + Math.sin(ang) * (r + 10) - 4
          prims.push({ t: 'line', x1: sx, y1: sy, x2: ex, y2: ey, w: 0.13 }, { t: 'line', x1: ex, y1: ey, x2: ex + 3, y2: ey, w: 0.13 })
          prims.push({ t: 'text', x: ex + 3.4, y: ey + 0.9, s: `Ø${fm(h.dia, units)}${h.through ? ' THRU' : ` x ${fm(h.depth, units)} DEEP`}`, size: 2.6 })
        })
      }
      // labels
      const caption =
        v.type === 'section' ? `SECTION ${v.axis === 'x' ? 'X' : v.axis === 'z' ? 'Z' : 'Y'}-${v.axis === 'x' ? 'X' : v.axis === 'z' ? 'Z' : 'Y'}` : v.type === 'detail' ? `DETAIL ${detailLabel}  (${scaleLabel(s)})` : v.type === 'iso' ? 'ISOMETRIC' : v.type === 'base' ? 'FRONT' : v.type.toUpperCase()
      const by = clip ? v.y + clip.r * s + 6 : bx1[1] + (d.autoDims ? 24 : 7)
      prims.push({ t: 'text', x: v.x, y: Math.min(by, H - 62), s: `${caption}${v.type === 'iso' || v.type === 'detail' ? '' : `   (${scaleLabel(s)})`}`, size: 3.2, anchor: 'middle', bold: true })
    }
  }
  // annotations
  for (const a of d.annotations) {
    const x = a.x || 60
    const y = a.y || 40
    if (a.type === 'note') {
      if (a.lx !== undefined && a.ly !== undefined) {
        prims.push({ t: 'line', x1: x, y1: y, x2: a.lx, y2: a.ly, w: 0.15 })
        prims.push({ t: 'poly', pts: [[a.lx, a.ly], [a.lx + (x - a.lx) * 0.08 + 0.5, a.ly + (y - a.ly) * 0.08 - 0.5], [a.lx + (x - a.lx) * 0.08 - 0.5, a.ly + (y - a.ly) * 0.08 + 0.5]], fill: '#111', closed: true })
      }
      prims.push({ t: 'text', x, y: y - 1, s: a.text, size: 3 })
    } else if (a.type === 'finish') {
      prims.push({ t: 'poly', pts: [[x - 3, y - 3], [x, y], [x + 4, y - 7]], stroke: '#000', w: 0.3 })
      prims.push({ t: 'line', x1: x + 4, y1: y - 7, x2: x + 11, y2: y - 7, w: 0.3 })
      prims.push({ t: 'text', x: x + 5, y: y - 8, s: a.text, size: 2.8 })
    } else if (a.type === 'gdt') {
      const parts = a.text.split('|').map((s) => s.trim())
      let cx = x
      for (const p of parts) {
        const w = Math.max(6, p.length * 2.1 + 3)
        prims.push({ t: 'poly', pts: [[cx, y - 6], [cx + w, y - 6], [cx + w, y], [cx, y]], stroke: '#000', w: 0.3, closed: true })
        prims.push({ t: 'text', x: cx + w / 2, y: y - 2, s: p, size: 3, anchor: 'middle' })
        cx += w
      }
    } else if (a.type === 'dim' && a.x2 !== undefined && a.y2 !== undefined) {
      const L = Math.hypot((a.x2 ?? 0) - x, (a.y2 ?? 0) - (a.y ?? 0)) / scale
      prims.push({ t: 'line', x1: x, y1: y, x2: a.x2, y2: a.y2, w: 0.13 })
      prims.push({ t: 'text', x: (x + a.x2) / 2, y: (y + a.y2) / 2 - 1.2, s: fm(L, units), size: 2.8, anchor: 'middle' })
    }
  }
  // title block
  const tb = d.title
  const bw = 180
  const bh = 44
  const x0 = W - 10 - bw
  const y0 = H - 10 - bh
  prims.push({ t: 'poly', pts: [[x0, y0], [x0 + bw, y0], [x0 + bw, y0 + bh], [x0, y0 + bh]], stroke: '#000', w: 0.6, closed: true, fill: '#ffffff' })
  prims.push({ t: 'line', x1: x0, y1: y0 + 14, x2: x0 + bw, y2: y0 + 14, w: 0.35 }, { t: 'line', x1: x0, y1: y0 + 29, x2: x0 + bw, y2: y0 + 29, w: 0.35 })
  const row = (ry: number, cells: { x: number; label: string; value: string; size?: number }[]) => {
    cells.forEach((c, i) => {
      if (i > 0) prims.push({ t: 'line', x1: x0 + c.x, y1: ry, x2: x0 + c.x, y2: ry + (ry === y0 ? 14 : 15), w: 0.35 })
      prims.push({ t: 'text', x: x0 + c.x + 1.5, y: ry + 3.2, s: c.label, size: 2, color: '#555' })
      prims.push({ t: 'text', x: x0 + c.x + 1.5, y: ry + 10, s: c.value, size: c.size ?? 3.2 })
    })
  }
  row(y0, [
    { x: 0, label: 'PART NAME', value: tb.part, size: 4.4 },
    { x: 100, label: 'COMPANY', value: tb.company, size: 3.2 },
    { x: 145, label: 'DRAWING / REV', value: `${tb.part.slice(0, 8).toUpperCase().replace(/\s+/g, '-')}/${tb.revision}`, size: 3.2 },
  ])
  row(y0 + 14, [
    { x: 0, label: 'DESIGNER', value: tb.designer },
    { x: 55, label: 'MATERIAL', value: tb.material },
    { x: 115, label: 'MASS', value: `${tb.mass || (mass ? mass.toFixed(2) : '—')} g` },
    { x: 145, label: 'DATE', value: tb.date, size: 3 },
  ])
  row(y0 + 29, [
    { x: 0, label: 'SCALE', value: tb.scale || scaleLabel(scale) },
    { x: 28, label: 'UNITS', value: units === 'in' ? 'INCH' : 'MM' },
    { x: 52, label: 'PROJECTION', value: tb.projection === 'third' ? 'THIRD ANGLE' : 'FIRST ANGLE', size: 2.8 },
    { x: 110, label: 'REVISION', value: tb.revision },
    { x: 140, label: 'SHEET', value: `1 / 1   ${d.sheet}`, size: 3 },
  ])
  // projection symbol (truncated cone + circle)
  const sx = x0 + 96
  const sy = y0 + 38
  prims.push({ t: 'circle', cx: sx - 4, cy: sy, r: 1.3, w: 0.2 }, { t: 'circle', cx: sx - 4, cy: sy, r: 2.6, w: 0.2 })
  prims.push({ t: 'poly', pts: [[sx + 2, sy - 3], [sx + 2, sy + 3], [sx + 6, sy + 1.6], [sx + 6, sy - 1.6]], stroke: '#000', w: 0.2, closed: true })
  void lastRender
  return { w: W, h: H, prims, boxes, scale }
}

export const fmtDim = fm
