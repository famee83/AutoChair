import type { CrossSection, Manifold, ManifoldToplevel } from 'manifold-3d'
import { ShapeUtils, Vector2 } from 'three'
import { evaluate, resolveParams, type Ctx } from './expr'
import { analyze, weld, type Analysis, type EdgeChain, type MeshData } from './mesh'
import { getM } from './manifold'
import { textCrossSection } from './font'
import { getAppearance, getMaterial } from './materials'
import { entityPolyline, extractLoops, extractPath, planeY, toWorld } from './sketch'
import { solveSketch } from './solver'
import type { Doc, EdgeRef, FaceRef, Feature, Op, PlaneDef, Sketch } from './types'
import {
  add, close, cross, deg, dot, frameMatrix, type Mat16, len, mul, neg, norm, perpendicular, rad, rotateAround, sub,
  type V2, type V3,
} from './vec'

export interface BodyResult {
  id: string
  name: string
  mesh: MeshData
  analysis: Analysis
  volume: number
  area: number
  min: V3
  max: V3
  material: string
  appearance: string
  color?: string
  opacity: number
  visible: boolean
  surface: boolean
  componentId?: string
}

export interface SketchResult {
  sketch: Sketch
  plane: PlaneDef
  dof: number
  ok: boolean
  error?: string
  loops: V2[][]
}

export interface BuildResult {
  bodies: BodyResult[]
  planes: Record<string, PlaneDef>
  axes: Record<string, { origin: V3; dir: V3 }>
  sketches: Record<string, SketchResult>
  status: Record<string, { ok: boolean; error?: string }>
  ctx: Ctx
  paramErrors: Record<string, string>
  ms: number
}

type Scene = Map<string, { m: Manifold; surface?: boolean; name?: string }>

class Arena {
  items: { delete(): void }[] = []
  t<T extends { delete(): void }>(x: T): T {
    this.items.push(x)
    return x
  }
  free() {
    for (const i of this.items) {
      try {
        i.delete()
      } catch {
        /* already freed */
      }
    }
    this.items = []
  }
}

const bboxOverlap = (a: { min: V3; max: V3 }, b: { min: V3; max: V3 }, pad = 1e-6) =>
  a.min[0] <= b.max[0] + pad && a.max[0] >= b.min[0] - pad &&
  a.min[1] <= b.max[1] + pad && a.max[1] >= b.min[1] - pad &&
  a.min[2] <= b.max[2] + pad && a.max[2] >= b.min[2] - pad

const bb = (m: Manifold) => {
  const b = m.boundingBox()
  return { min: b.min as V3, max: b.max as V3 }
}

export function meshOf(m: Manifold): MeshData {
  const mesh = m.getMesh()
  const np = mesh.numProp
  const n = mesh.vertProperties.length / np
  const positions = new Float32Array(n * 3)
  for (let i = 0; i < n; i++) {
    positions[i * 3] = mesh.vertProperties[i * np]
    positions[i * 3 + 1] = mesh.vertProperties[i * np + 1]
    positions[i * 3 + 2] = mesh.vertProperties[i * np + 2]
  }
  return { positions, indices: new Uint32Array(mesh.triVerts) }
}

export function manifoldFromMesh(M: ManifoldToplevel, pos: V3[], tris: [number, number, number][]): Manifold {
  const vp = new Float32Array(pos.length * 3)
  pos.forEach((p, i) => vp.set(p, i * 3))
  const tv = new Uint32Array(tris.length * 3)
  tris.forEach((t, i) => tv.set(t, i * 3))
  const mesh = new M.Mesh({ numProp: 3, vertProperties: vp, triVerts: tv })
  return M.Manifold.ofMesh(mesh)
}

// ───────────────────────── geometry helpers ─────────────────────────

function polygonsCS(M: ManifoldToplevel, loops: V2[][]): CrossSection {
  return M.CrossSection.ofPolygons(loops as unknown as [number, number][][], 'EvenOdd')
}

function strokeCS(M: ManifoldToplevel, polys: V2[][], width: number): CrossSection | null {
  const parts: CrossSection[] = []
  for (const p of polys)
    for (let i = 0; i < p.length - 1; i++) {
      const a = M.CrossSection.circle(width / 2, 8).translate(p[i])
      const b = M.CrossSection.circle(width / 2, 8).translate(p[i + 1])
      parts.push(M.CrossSection.hull([a, b]))
    }
  return parts.length ? M.CrossSection.union(parts) : null
}

function planeMatrix(p: PlaneDef, ox = 0, oy = 0): Mat16 {
  const y = planeY(p)
  return frameMatrix(add(add(p.origin, mul(p.x, ox)), mul(y, oy)), p.x, y, p.n)
}

/** Build a closed solid from ring cross sections (all rings same vertex count) + triangulated caps. */
function ringsSolid(M: ManifoldToplevel, rings: V3[][]): Manifold {
  const n = rings[0].length
  const pos: V3[] = []
  rings.forEach((r) => r.forEach((p) => pos.push(p)))
  const tris: [number, number, number][] = []
  for (let k = 0; k < rings.length - 1; k++)
    for (let i = 0; i < n; i++) {
      const a = k * n + i
      const b = k * n + ((i + 1) % n)
      const c = (k + 1) * n + i
      const d = (k + 1) * n + ((i + 1) % n)
      tris.push([a, b, d], [a, d, c])
    }
  const cap = (ring: V3[], base: number, flip: boolean) => {
    let nrm: V3 = [0, 0, 0]
    for (let i = 0; i < ring.length; i++) nrm = add(nrm, cross(ring[i], ring[(i + 1) % ring.length]))
    nrm = norm(nrm)
    const ex = perpendicular(nrm)
    const ey = cross(nrm, ex)
    const c2 = ring.map((p) => new Vector2(dot(p, ex), dot(p, ey)))
    const idx = ShapeUtils.triangulateShape(c2, [])
    for (const t of idx) tris.push(flip ? [base + t[0], base + t[2], base + t[1]] : [base + t[0], base + t[1], base + t[2]])
  }
  cap(rings[0], 0, true)
  cap(rings[rings.length - 1], (rings.length - 1) * n, false)
  // orient outward
  let vol = 0
  for (const [a, b, c] of tris) vol += dot(pos[a], cross(pos[b], pos[c])) / 6
  const oriented = vol < 0 ? tris.map(([a, b, c]) => [a, c, b] as [number, number, number]) : tris
  return manifoldFromMesh(M, pos, oriented)
}

function resample(poly: V3[], n: number, closed: boolean): V3[] {
  const pts = closed ? [...poly, poly[0]] : poly
  const seg: number[] = [0]
  for (let i = 1; i < pts.length; i++) seg.push(seg[i - 1] + len(sub(pts[i], pts[i - 1])))
  const total = seg[seg.length - 1]
  const out: V3[] = []
  const count = closed ? n : n
  for (let k = 0; k < count; k++) {
    const s = closed ? (k / n) * total : (k / (n - 1)) * total
    let i = 1
    while (i < seg.length - 1 && seg[i] < s) i++
    const t = (s - seg[i - 1]) / ((seg[i] - seg[i - 1]) || 1)
    out.push(add(pts[i - 1], mul(sub(pts[i], pts[i - 1]), t)))
  }
  return out
}

// ───────────────────────── feature references ─────────────────────────

export const edgeRefOf = (c: EdgeChain): EdgeRef => ({ mid: c.mid, dir: c.dir, length: c.length, n1: c.n1, n2: c.n2 })

export function findEdge(
  bodies: { id: string; analysis: Analysis }[],
  ref: EdgeRef,
): { bodyId: string; chain: EdgeChain; score: number } | null {
  let best: { bodyId: string; chain: EdgeChain; score: number } | null = null
  for (const b of bodies)
    for (const c of b.analysis.edges) {
      let s = len(sub(c.mid, ref.mid))
      s += 0.5 * Math.abs(c.length - ref.length)
      s += 8 * (1 - Math.abs(dot(c.dir, ref.dir)))
      if (ref.n1 && ref.n2) {
        const same = dot(c.n1, ref.n1) + dot(c.n2, ref.n2)
        const swap = dot(c.n1, ref.n2) + dot(c.n2, ref.n1)
        s += 6 * (2 - Math.max(same, swap))
      }
      if (!best || s < best.score) best = { bodyId: b.id, chain: c, score: s }
    }
  return best
}

export function findFace(bodies: { id: string; analysis: Analysis }[], ref: FaceRef) {
  let best: { bodyId: string; group: number; score: number } | null = null
  for (const b of bodies) {
    if (ref.body && ref.body !== b.id && bodies.length > 1) continue
    for (const g of b.analysis.groups) {
      let s = len(sub(g.centroid, ref.point)) * 0.15
      if (g.kind === 'plane') s += Math.abs(dot(sub(ref.point, g.centroid), g.normal)) * 3
      s += 10 * (1 - dot(g.normal, ref.normal))
      if (!best || s < best.score) best = { bodyId: b.id, group: g.id, score: s }
    }
  }
  return best
}

// ───────────────────────── chamfer / fillet ─────────────────────────

interface EdgeOpts {
  kind: 'chamfer' | 'fillet'
  d1: number
  d2: number
  mode?: 'equal' | 'two' | 'angle'
  angle?: number
  radius?: number
}

function edgeCutters(M: ManifoldToplevel, A: Arena, chains: EdgeChain[], o: EdgeOpts): Manifold[] {
  type S = { a: V3; b: V3; u1: V3; u2: V3 }
  const segs: S[] = []
  for (const c of chains) for (const s of c.segs) if (s.convex) segs.push(s)
  if (!segs.length) throw new Error('No convex edges in selection')
  const key = (p: V3) => `${Math.round(p[0] * 1e3)},${Math.round(p[1] * 1e3)},${Math.round(p[2] * 1e3)}`
  const at = new Map<string, { seg: S; dir: V3 }[]>()
  for (const s of segs) {
    const dab = norm(sub(s.b, s.a))
    for (const [v, d] of [[s.a, dab], [s.b, neg(dab)]] as [V3, V3][]) {
      const k = key(v)
      if (!at.has(k)) at.set(k, [])
      at.get(k)!.push({ seg: s, dir: d })
    }
  }
  const scale = Math.max(o.d1, o.d2, o.radius ?? 0)
  const ext = (v: V3, s: S, dir: V3) => {
    let e = 0.03
    for (const other of at.get(key(v)) ?? []) {
      if (other.seg === s) continue
      const ang = Math.acos(Math.max(-1, Math.min(1, dot(dir, other.dir))))
      const phi = Math.PI - ang
      if (phi < rad(4)) continue
      e = Math.max(e, scale * Math.tan(Math.min(phi, rad(120)) / 2))
    }
    return Math.min(e, scale * 3)
  }
  const out: Manifold[] = []
  for (const s of segs) {
    const t = norm(sub(s.b, s.a))
    const L = len(sub(s.b, s.a))
    if (L < 1e-6) continue
    const cs = dot(s.u1, s.u2)
    const sinT = Math.sqrt(Math.max(0, 1 - cs * cs))
    if (sinT < 0.05) continue
    const theta = Math.acos(cs)
    const e0 = ext(s.a, s, t)
    const e1 = ext(s.b, s, neg(t))
    let poly: V2[]
    if (o.kind === 'chamfer') {
      let d1 = o.d1
      let d2 = o.d2
      if (o.mode === 'equal') d2 = d1
      if (o.mode === 'angle') {
        const al = rad(o.angle ?? 45)
        d2 = (d1 * Math.sin(al)) / Math.max(1e-6, Math.sin(al + theta))
      }
      const sOut = (d1 + d2) * 1.2 + 0.2
      poly = [[d1, 0], [0, d2], [-sOut, d2 - sOut], [d1 - sOut, -sOut]]
    } else {
      const r = o.radius!
      const dt = r / Math.tan(theta / 2)
      const k = r / Math.sin(theta / 2)
      const Co: V2 = [k * Math.cos(theta / 2), k * Math.sin(theta / 2)]
      const T1: V2 = [dt, 0]
      const T2: V2 = [dt * Math.cos(theta), dt * Math.sin(theta)]
      const a1 = Math.atan2(T1[1] - Co[1], T1[0] - Co[0])
      let a2 = Math.atan2(T2[1] - Co[1], T2[0] - Co[0])
      while (a2 < a1) a2 += Math.PI * 2
      // short way round (π − θ)
      const sweepRaw = a2 - a1
      const sweep = sweepRaw > Math.PI ? sweepRaw - Math.PI * 2 : sweepRaw
      const N = Math.max(6, Math.ceil(Math.abs(sweep) / rad(7.5)))
      const toAB = (w: V2): V2 => {
        const b = w[1] / sinT
        return [w[0] - b * cs, b]
      }
      const pts: V2[] = []
      for (let i = 0; i <= N; i++) {
        const a = a1 + (sweep * i) / N
        pts.push(toAB([Co[0] + r * Math.cos(a), Co[1] + r * Math.sin(a)]))
      }
      const sOut = dt + r + 0.5
      poly = [...pts, [pts[N][0] - sOut, pts[N][1] - sOut], [pts[0][0] - sOut, pts[0][1] - sOut]]
    }
    const cut = A.t(M.CrossSection.ofPolygons([poly as unknown as [number, number][]], 'NonZero'))
    const prism = A.t(cut.extrude(L + e0 + e1))
    const mat = frameMatrix(sub(s.a, mul(t, e0)), s.u1, s.u2, t)
    out.push(A.t(prism.transform(mat)))
  }
  return out
}

// ───────────────────────── draft ─────────────────────────

function applyDraft(
  M: ManifoldToplevel,
  mesh: MeshData,
  an: Analysis,
  groupIds: number[],
  angle: number,
  pull: V3,
  neutral: number,
): Manifold {
  const { pos, tris, src } = weld(mesh)
  const p = norm(pull)
  const key = (v: V3) => `${Math.round(v[0] * 1e4)},${Math.round(v[1] * 1e4)},${Math.round(v[2] * 1e4)}`
  const planes: { n: V3; verts: Set<string> }[] = []
  for (const gid of groupIds) {
    const g = an.groups[gid]
    if (!g || g.kind !== 'plane') continue
    const set = new Set<string>()
    tris.forEach((tr, i) => {
      if (an.triGroup[src[i]] === gid) for (const vi of tr) set.add(key(pos[vi]))
    })
    planes.push({ n: g.normal, verts: set })
  }
  const tn = Math.tan(rad(angle))
  const outPos = pos.map((v) => {
    const mine = planes.filter((pl) => pl.verts.has(key(v)))
    if (!mine.length) return v
    const h = dot(v, p) - neutral
    const rows: V3[] = mine.map((m) => m.n)
    const rhs = mine.map(() => -tn * h)
    rows.push(p)
    rhs.push(0)
    // normal equations
    const A = [[0, 0, 0], [0, 0, 0], [0, 0, 0]]
    const b = [0, 0, 0]
    rows.forEach((r, i) => {
      for (let a = 0; a < 3; a++) {
        b[a] += r[a] * rhs[i]
        for (let c = 0; c < 3; c++) A[a][c] += r[a] * r[c]
      }
    })
    for (let a = 0; a < 3; a++) A[a][a] += 1e-9
    const sol = solve3(A, b)
    return sol ? add(v, sol as V3) : v
  })
  return manifoldFromMesh(M, outPos, tris)
}

function solve3(A: number[][], b: number[]): number[] | null {
  const M = A.map((r, i) => [...r, b[i]])
  for (let c = 0; c < 3; c++) {
    let p = c
    for (let r = c + 1; r < 3; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r
    if (Math.abs(M[p][c]) < 1e-12) return null
    ;[M[c], M[p]] = [M[p], M[c]]
    for (let r = 0; r < 3; r++) {
      if (r === c) continue
      const f = M[r][c] / M[c][c]
      for (let k = c; k < 4; k++) M[r][k] -= f * M[c][k]
    }
  }
  return [M[0][3] / M[0][0], M[1][3] / M[1][1], M[2][3] / M[2][2]]
}

// ───────────────────────── rebuild ─────────────────────────

export function rebuild(doc: Doc): BuildResult {
  const t0 = performance.now()
  const M = getM()
  const A = new Arena()
  const { ctx, errors } = resolveParams(doc.params)
  const result: BuildResult = {
    bodies: [],
    planes: {},
    axes: {},
    sketches: {},
    status: {},
    ctx,
    paramErrors: errors,
    ms: 0,
  }
  const scene: Scene = new Map()
  const order: string[] = []
  const ev = (s: string | number) => evaluate(s, ctx)

  // solve all sketches
  for (const sk of Object.values(doc.sketches)) {
    const sol = solveSketch(sk, ctx)
    result.sketches[sk.id] = {
      sketch: sol.sketch,
      plane: sk.plane,
      dof: sol.dof,
      ok: sol.ok,
      error: sol.error,
      loops: extractLoops(sol.sketch),
    }
  }

  const getSketch = (id: string) => {
    const s = result.sketches[id]
    if (!s) throw new Error('Sketch not found')
    return s
  }
  const profile = (id: string): CrossSection => {
    const s = getSketch(id)
    if (!s.loops.length) throw new Error(`Sketch "${s.sketch.name}" has no closed profile`)
    return A.t(polygonsCS(M, s.loops))
  }

  const bodyCount = () => order.length
  const put = (id: string, m: Manifold, surface?: boolean) => {
    if (!scene.has(id)) order.push(id)
    scene.set(id, { m, surface })
  }
  const drop = (id: string) => {
    scene.delete(id)
    const i = order.indexOf(id)
    if (i >= 0) order.splice(i, 1)
  }

  const applyOp = (fid: string, tool: Manifold, op: Op, target?: string, surface?: boolean) => {
    const tb = bb(tool)
    if (op === 'newbody' || scene.size === 0 && op === 'join') {
      put(fid, tool, surface)
      return
    }
    const overlap = order.filter((id) => bboxOverlap(bb(scene.get(id)!.m), tb))
    if (op === 'join') {
      const tid = target && scene.has(target) ? target : overlap[overlap.length - 1]
      if (!tid) {
        put(fid, tool, surface)
        return
      }
      put(tid, A.t(M.Manifold.union(scene.get(tid)!.m, tool)))
      return
    }
    const targets = target && scene.has(target) ? [target] : overlap
    if (!targets.length) throw new Error('Tool does not intersect any body')
    for (const id of targets) {
      const cur = scene.get(id)!.m
      const res = A.t(op === 'cut' ? M.Manifold.difference(cur, tool) : M.Manifold.intersection(cur, tool))
      if (res.isEmpty()) {
        if (op === 'cut' && targets.length === 1) throw new Error('Cut removed the whole body')
        drop(id)
      } else put(id, res)
    }
  }

  const current = () => order.map((id) => ({ id, m: scene.get(id)!.m }))
  const analysisCache = new Map<string, Analysis>()
  const analysisOf = (id: string): Analysis => {
    const m = scene.get(id)!.m
    const key = id + ':' + m.volume().toFixed(6) + ':' + m.numTri()
    let a = analysisCache.get(key)
    if (!a) {
      a = analyze(meshOf(m))
      analysisCache.set(key, a)
    }
    return a
  }
  const analyzed = () => order.map((id) => ({ id, analysis: analysisOf(id) }))

  const frameFor = (p: PlaneDef, cx = 0, cy = 0) => planeMatrix(p, cx, cy)

  const features = doc.features.slice(0, doc.rollback)
  for (const f of features) {
    if (f.suppressed) {
      result.status[f.id] = { ok: true }
      continue
    }
    try {
      exec(f)
      result.status[f.id] = { ok: true }
    } catch (e) {
      result.status[f.id] = { ok: false, error: (e as Error).message || String(e) }
    }
  }

  function exec(f: Feature) {
    switch (f.kind) {
      case 'sketch': {
        const s = result.sketches[f.sketchId]
        if (!s) throw new Error('Missing sketch')
        const ref = s.sketch.planeRef
        if (ref && result.planes[ref]) s.plane = result.planes[ref]
        if (!s.ok && s.error) throw new Error(s.error)
        return
      }
      case 'extrude': {
        const s = getSketch(f.sketchId)
        const cs = profile(f.sketchId)
        const d1 = ev(f.distance)
        const d2 = ev(f.distance2)
        if (Math.abs(d1) < 1e-9) throw new Error('Distance must be non-zero')
        let z0 = 0
        let h = d1
        if (f.direction === 'sym') {
          z0 = -d1 / 2
          h = d1
        } else if (f.direction === 'two') {
          z0 = -d2
          h = d1 + d2
        }
        if (f.flip) {
          z0 = -z0 - h
        }
        let tool: Manifold
        const taper = ev(f.taper || '0')
        if (Math.abs(taper) > 1e-6) {
          const bx = cs.bounds()
          const w = bx.max[0] - bx.min[0]
          const hh = bx.max[1] - bx.min[1]
          const dd = Math.abs(h) * Math.tan(rad(taper))
          const sx = Math.max(0.01, 1 - (2 * dd) / w)
          const sy = Math.max(0.01, 1 - (2 * dd) / hh)
          const cx = (bx.min[0] + bx.max[0]) / 2
          const cy = (bx.min[1] + bx.max[1]) / 2
          const moved = A.t(cs.translate([-cx, -cy]))
          const ex = A.t(moved.extrude(Math.abs(h), 0, 0, [sx, sy]))
          tool = A.t(ex.translate([cx, cy, 0]))
        } else tool = A.t(cs.extrude(Math.abs(h)))
        if (h < 0) tool = A.t(tool.translate([0, 0, h]))
        tool = A.t(tool.translate([0, 0, z0]))
        tool = A.t(tool.transform(planeMatrix(s.plane)))
        applyOp(f.id, tool, f.op, f.target)
        return
      }
      case 'revolve': {
        const s = getSketch(f.sketchId)
        let loops = s.loops
        if (!loops.length) throw new Error('Sketch has no closed profile')
        if (f.axis === 'x') loops = loops.map((l) => l.map(([x, y]) => [Math.abs(y), x] as V2))
        else loops = loops.map((l) => l.map(([x, y]) => [Math.abs(x), y] as V2))
        const cs = A.t(polygonsCS(M, loops))
        const ang = ev(f.angle)
        const rev = A.t(ang >= 359.999 ? cs.revolve(96) : cs.revolve(96, ang))
        const p = s.plane
        const y = planeY(p)
        // axis y → local Z = sketch y ; axis x → local Z = sketch x
        const mat = f.axis === 'y' ? frameMatrix(p.origin, p.x, neg(p.n), y) : frameMatrix(p.origin, y, p.n, p.x)
        applyOp(f.id, A.t(rev.transform(mat)), f.op, f.target)
        return
      }
      case 'sweep': {
        const prof = getSketch(f.profileId)
        const path = getSketch(f.pathId)
        const pp = extractPath(path.sketch).map((q) => toWorld(path.plane, q))
        if (pp.length < 2) throw new Error('Path sketch needs at least one open curve')
        const start = pp[0]
        const loops = prof.loops
        if (!loops.length) throw new Error('Profile has no closed loop')
        // simplify path
        const pts: V3[] = [pp[0]]
        for (const q of pp.slice(1)) if (len(sub(q, pts[pts.length - 1])) > 1e-4) pts.push(q)
        const tang = pts.map((q, i) => {
          const a = i > 0 ? norm(sub(q, pts[i - 1])) : norm(sub(pts[1], q))
          const b = i < pts.length - 1 ? norm(sub(pts[i + 1], q)) : a
          return norm(add(a, b))
        })
        // frames via parallel transport starting from the profile plane axes
        const frames: { x: V3; y: V3 }[] = []
        let X = prof.plane.x
        let Y = planeY(prof.plane)
        for (let i = 0; i < pts.length; i++) {
          if (i > 0) {
            const axis = cross(tang[i - 1], tang[i])
            const l = len(axis)
            if (l > 1e-9) {
              const ang = Math.asin(Math.min(1, l))
              X = rotateAround(X, axis, ang)
              Y = rotateAround(Y, axis, ang)
            }
          }
          frames.push({ x: X, y: Y })
        }
        const solids: { solid: Manifold; area: number }[] = []
        for (const loop of loops) {
          const rel = loop.map((q) => toWorld(prof.plane, q)).map((w) => {
            const d = sub(w, start)
            return [dot(d, prof.plane.x), dot(d, planeY(prof.plane))] as V2
          })
          const rings = pts.map((q, i) => rel.map(([a, b]) => add(add(q, mul(frames[i].x, a)), mul(frames[i].y, b))))
          let ar = 0
          for (let i = 0; i < rel.length; i++) {
            const q = rel[(i + 1) % rel.length]
            ar += rel[i][0] * q[1] - q[0] * rel[i][1]
          }
          solids.push({ solid: A.t(ringsSolid(M, rings)), area: Math.abs(ar / 2) })
        }
        solids.sort((a, b) => b.area - a.area)
        // largest = outer; the rest alternate by containment depth (assume holes)
        let res = solids[0].solid
        for (const s of solids.slice(1)) res = A.t(M.Manifold.difference(res, s.solid))
        applyOp(f.id, res, f.op, f.target)
        return
      }
      case 'loft': {
        if (f.sketchIds.length < 2) throw new Error('Loft needs at least two profiles')
        const N = 72
        const rings: V3[][] = []
        for (const id of f.sketchIds) {
          const s = getSketch(id)
          const loop = s.loops.slice().sort((a, b) => b.length - a.length)[0]
          if (!loop) throw new Error('Loft profile is not closed')
          rings.push(resample(loop.map((q) => toWorld(s.plane, q)), N, true))
        }
        // align orientation & start index with previous ring
        for (let k = 1; k < rings.length; k++) {
          const prev = rings[k - 1]
          let best = Infinity
          let bestRing = rings[k]
          for (const dirRev of [false, true]) {
            const base = dirRev ? rings[k].slice().reverse() : rings[k]
            for (let sft = 0; sft < N; sft++) {
              let d = 0
              for (let i = 0; i < N; i += 4) d += len(sub(prev[i], base[(i + sft) % N]))
              if (d < best) {
                best = d
                bestRing = base.map((_, i) => base[(i + sft) % N])
              }
            }
          }
          rings[k] = bestRing
        }
        applyOp(f.id, A.t(ringsSolid(M, rings)), f.op, f.target)
        return
      }
      case 'primitive': {
        const a = ev(f.a)
        const b = ev(f.b)
        const c = ev(f.c)
        const cx = ev(f.cx)
        const cy = ev(f.cy)
        let m: Manifold
        switch (f.shape) {
          case 'box':
            m = A.t(M.Manifold.cube([a, b, c], false))
            m = A.t(m.translate([-a / 2, -b / 2, 0]))
            break
          case 'cylinder':
            m = A.t(M.Manifold.cylinder(b, a / 2, a / 2, 96))
            break
          case 'sphere':
            m = A.t(M.Manifold.sphere(a / 2, 64))
            break
          case 'torus': {
            const cs = A.t(M.CrossSection.circle(b / 2, 36).translate([a / 2, 0]))
            m = A.t(cs.revolve(72))
            break
          }
          case 'pipe': {
            const outer = A.t(M.Manifold.cylinder(c, a / 2, a / 2, 96))
            const inner = A.t(M.Manifold.cylinder(c + 2, a / 2 - b, a / 2 - b, 96).translate([0, 0, -1]))
            m = A.t(M.Manifold.difference(outer, inner))
            break
          }
        }
        applyOp(f.id, A.t(m.transform(frameFor(f.plane, cx, cy))), f.op, f.target)
        return
      }
      case 'text': {
        const cs0 = textCrossSection(M, f.text, ev(f.height))
        if (!cs0) throw new Error('Text is empty or unsupported')
        A.t(cs0)
        const m = A.t(cs0.extrude(ev(f.depth)))
        applyOp(f.id, A.t(m.transform(frameFor(f.plane, ev(f.cx), ev(f.cy)))), f.op, f.target)
        return
      }
      case 'hole': {
        const dia = ev(f.diameter)
        const d = norm(f.dir)
        const ex = perpendicular(d)
        const ey = cross(d, ex)
        const extent = (() => {
          let m = 0
          for (const id of order) {
            const b = bb(scene.get(id)!.m)
            m = Math.max(m, len(sub(b.max, b.min)))
          }
          return m + 5
        })()
        const depth = f.through ? extent : ev(f.depth)
        const parts: Manifold[] = []
        const mk = (h: number, r1: number, r2: number, z = 0) =>
          A.t(A.t(M.Manifold.cylinder(h, r1, r2, 64)).translate([0, 0, z]))
        parts.push(mk(depth + 0.5, dia / 2, dia / 2, -0.5))
        if (f.holeType === 'cbore') parts.push(mk(ev(f.cboreDepth) + 0.5, ev(f.cboreDia) / 2, ev(f.cboreDia) / 2, -0.5))
        if (f.holeType === 'csink') {
          const R = ev(f.csinkDia) / 2
          const h = (R - dia / 2) / Math.tan(rad(ev(f.csinkAngle) / 2))
          parts.push(mk(h + 0.5, R + (0.5 * (R - dia / 2)) / Math.max(h, 1e-6), dia / 2, -0.5))
        }
        const one = A.t(M.Manifold.union(parts))
        const tools = f.points.map((p) => {
          const o: V3 = [ev(p[0]), ev(p[1]), ev(p[2])]
          return A.t(one.transform(frameMatrix(o, ex, ey, d)))
        })
        const tool = A.t(M.Manifold.union(tools))
        applyOp(f.id, tool, 'cut', f.target)
        return
      }
      case 'chamfer':
      case 'fillet': {
        const found = f.edges.map((r) => findEdge(analyzed().filter((b) => !f.body || b.id === f.body), r)).filter(Boolean) as NonNullable<ReturnType<typeof findEdge>>[]
        if (!found.length) throw new Error('Edges not found')
        const byBody = new Map<string, EdgeChain[]>()
        for (const x of found) {
          if (!byBody.has(x.bodyId)) byBody.set(x.bodyId, [])
          const list = byBody.get(x.bodyId)!
          if (!list.includes(x.chain)) list.push(x.chain)
        }
        for (const [bid, chains] of byBody) {
          const opts: EdgeOpts =
            f.kind === 'chamfer'
              ? { kind: 'chamfer', d1: ev(f.d), d2: ev(f.d2), mode: f.mode, angle: ev(f.angle) }
              : { kind: 'fillet', d1: ev(f.radius), d2: ev(f.radius), radius: ev(f.radius) }
          const cutters = edgeCutters(M, A, chains, opts)
          const u = A.t(M.Manifold.union(cutters))
          const res = A.t(M.Manifold.difference(scene.get(bid)!.m, u))
          if (res.isEmpty()) throw new Error('Operation removed the whole body')
          put(bid, res)
        }
        return
      }
      case 'shell': {
        const t = ev(f.thickness)
        const body = scene.get(f.body)
        if (!body) throw new Error('Body not found')
        const an = analysisOf(f.body)
        const ball = A.t(M.Manifold.sphere(t, 8))
        const cavity = A.t(body.m.minkowskiDifference(ball))
        if (cavity.isEmpty()) throw new Error('Wall thickness is too large')
        let full = cavity
        for (const fr of f.faces) {
          const hit = findFace([{ id: f.body, analysis: an }], fr)
          if (!hit) continue
          const g = an.groups[hit.group]
          if (g.kind !== 'plane') continue
          const n = g.normal
          const c = dot(g.centroid, n)
          const ex = perpendicular(n)
          const ey = cross(n, ex)
          const mat = frameMatrix([0, 0, 0], ex, ey, n)
          // inverse of rotation = transpose
          const inv: Mat16 = [ex[0], ey[0], n[0], 0, ex[1], ey[1], n[1], 0, ex[2], ey[2], n[2], 0, 0, 0, 0, 1]
          const local = A.t(full.transform(inv))
          const z0 = c - t - 0.01
          const sl = A.t(local.slice(z0))
          if (sl.isEmpty()) continue
          const ext = A.t(A.t(sl.extrude(t + 2)).translate([0, 0, z0]))
          full = A.t(M.Manifold.union(full, A.t(ext.transform(mat))))
        }
        put(f.body, A.t(M.Manifold.difference(body.m, full)))
        return
      }
      case 'draft': {
        const body = scene.get(f.body)
        if (!body) throw new Error('Body not found')
        const an = analysisOf(f.body)
        const ids: number[] = []
        for (const fr of f.faces) {
          const h = findFace([{ id: f.body, analysis: an }], fr)
          if (h) ids.push(h.group)
        }
        if (!ids.length) throw new Error('No faces selected')
        put(f.body, A.t(applyDraft(M, meshOf(body.m), an, ids, ev(f.angle), f.pull, ev(f.neutral))))
        return
      }
      case 'scale': {
        const body = scene.get(f.body)
        if (!body) throw new Error('Body not found')
        const k = ev(f.factor)
        const b = bb(body.m)
        const c = mul(add(b.min, b.max), 0.5)
        const m = A.t(A.t(A.t(body.m.translate(neg(c))).scale(k)).translate(c))
        if (f.copy) put(f.id, m)
        else put(f.body, m)
        return
      }
      case 'combine': {
        const t = scene.get(f.target)
        if (!t) throw new Error('Target body not found')
        let cur = t.m
        for (const id of f.tools) {
          const o = scene.get(id)
          if (!o || id === f.target) continue
          cur = A.t(f.op === 'join' ? M.Manifold.union(cur, o.m) : f.op === 'cut' ? M.Manifold.difference(cur, o.m) : M.Manifold.intersection(cur, o.m))
          if (!f.keepTools) drop(id)
        }
        put(f.target, cur)
        return
      }
      case 'split': {
        const body = scene.get(f.body)
        if (!body) throw new Error('Body not found')
        const n = norm(f.plane.n)
        const off = dot(f.plane.origin, n)
        const h1 = A.t(body.m.trimByPlane(n, off))
        const h2 = A.t(body.m.trimByPlane(neg(n), -off))
        drop(f.body)
        if (!h1.isEmpty()) put(f.body, h1)
        if (!h2.isEmpty()) put(f.id, h2)
        return
      }
      case 'move': {
        const body = scene.get(f.body)
        if (!body) throw new Error('Body not found')
        const b = bb(body.m)
        const c = mul(add(b.min, b.max), 0.5)
        let m = A.t(body.m.translate(neg(c)))
        m = A.t(m.rotate([ev(f.rx), ev(f.ry), ev(f.rz)]))
        m = A.t(m.translate(add(c, [ev(f.tx), ev(f.ty), ev(f.tz)])))
        if (f.copy) put(f.id, m)
        else put(f.body, m)
        return
      }
      case 'rectPattern': {
        const body = scene.get(f.body)
        if (!body) throw new Error('Body not found')
        const n1 = Math.max(1, Math.round(ev(f.count1)))
        const n2 = Math.max(1, Math.round(ev(f.count2)))
        const d1 = ev(f.dist1)
        const d2 = ev(f.dist2)
        let k = 0
        for (let i = 0; i < n1; i++)
          for (let j = 0; j < n2; j++) {
            if (i === 0 && j === 0) continue
            const off = add(mul(norm(f.dir1), i * d1), mul(norm(f.dir2), j * d2))
            put(`${f.id}:${k++}`, A.t(body.m.translate(off)))
          }
        return
      }
      case 'circPattern': {
        const body = scene.get(f.body)
        if (!body) throw new Error('Body not found')
        const n = Math.max(2, Math.round(ev(f.count)))
        const total = ev(f.angle)
        const step = Math.abs(total) >= 359.99 ? total / n : total / (n - 1)
        const ax = norm(f.axis)
        const ex = perpendicular(ax)
        const ey = cross(ax, ex)
        for (let i = 1; i < n; i++) {
          const a = step * i
          const c = Math.cos(rad(a))
          const s = Math.sin(rad(a))
          // rotation matrix about axis through origin point
          const R = (v: V3) => rotateAround(v, ax, rad(a))
          const cols = [R([1, 0, 0]), R([0, 1, 0]), R([0, 0, 1])]
          const t = sub(f.origin, R(f.origin))
          void c, s, ex, ey
          const mat: Mat16 = [...cols[0], 0, ...cols[1], 0, ...cols[2], 0, ...t, 1]
          put(`${f.id}:${i}`, A.t(body.m.transform(mat)))
        }
        return
      }
      case 'mirror': {
        const body = scene.get(f.body)
        if (!body) throw new Error('Body not found')
        const n = norm(f.plane.n)
        const off = dot(f.plane.origin, n)
        const moved = A.t(body.m.translate(mul(n, -off)))
        const mir = A.t(A.t(moved.mirror(n)).translate(mul(n, off)))
        if (f.join) put(f.body, A.t(M.Manifold.union(body.m, mir)))
        else put(f.id, mir)
        return
      }
      case 'cplane': {
        const b = f.base
        let p: PlaneDef
        if (f.mode === 'offset') p = { ...b, origin: add(b.origin, mul(norm(b.n), ev(f.offset))) }
        else if (f.mode === 'mid' && f.base2) {
          const n = norm(b.n)
          const d = dot(sub(f.base2.origin, b.origin), n) / 2
          p = { ...b, origin: add(b.origin, mul(n, d)) }
        } else {
          const a = rad(ev(f.angle))
          const nn = rotateAround(b.n, b.x, a)
          p = { origin: add(b.origin, mul(norm(b.n), ev(f.offset))), x: b.x, n: norm(nn) }
        }
        result.planes[f.id] = p
        return
      }
      case 'caxis':
        result.axes[f.id] = { origin: f.origin, dir: norm(f.dir) }
        return
      case 'sheet': {
        const t = ev(f.thickness)
        const L1 = ev(f.base)
        const L2 = ev(f.flange)
        const W = ev(f.width)
        const r = ev(f.radius)
        const th = rad(ev(f.angle))
        if (f.sheetKind === 'flat') {
          const BA = th * (r + 0.44 * t)
          const length = L1 + L2 + BA
          const m = A.t(A.t(M.Manifold.cube([length, W, t], false)).translate([0, -W - 10, 0]))
          applyOp(f.id, A.t(m.transform(planeMatrix(f.plane))), 'newbody')
          return
        }
        const R = r + t
        const C: V2 = [L1, t + r]
        const base = A.t(M.CrossSection.square([L1, t], false))
        const ann = A.t(A.t(M.CrossSection.circle(R, 64)).subtract(A.t(M.CrossSection.circle(r, 64)))).translate(C)
        A.t(ann)
        const wedgePts: V2[] = [C]
        const N = 16
        for (let i = 0; i <= N; i++) {
          const a = -Math.PI / 2 + (th * i) / N
          wedgePts.push([C[0] + (R + 5) * Math.cos(a), C[1] + (R + 5) * Math.sin(a)])
        }
        const wedge = A.t(M.CrossSection.ofPolygons([wedgePts as unknown as [number, number][]], 'NonZero'))
        const sector = A.t(ann.intersect(wedge))
        const phi = -Math.PI / 2 + th
        const er: V2 = [Math.cos(phi), Math.sin(phi)]
        const et: V2 = [-Math.sin(phi), Math.cos(phi)]
        const fl: V2[] = [
          [C[0] + r * er[0], C[1] + r * er[1]],
          [C[0] + R * er[0], C[1] + R * er[1]],
          [C[0] + R * er[0] + L2 * et[0], C[1] + R * er[1] + L2 * et[1]],
          [C[0] + r * er[0] + L2 * et[0], C[1] + r * er[1] + L2 * et[1]],
        ]
        const flange = A.t(M.CrossSection.ofPolygons([fl as unknown as [number, number][]], 'NonZero'))
        const prof = A.t(M.CrossSection.union([base, sector, flange]))
        const ext = A.t(prof.extrude(W, 0, 0, 1, true))
        const mat = frameMatrix(add(f.plane.origin, mul(planeY(f.plane), 0)), f.plane.x, f.plane.n, neg(planeY(f.plane)))
        applyOp(f.id, A.t(ext.transform(mat)), 'newbody')
        return
      }
      case 'surface': {
        const s = getSketch(f.sketchId)
        const d = ev(f.distance)
        let cs: CrossSection | null
        if (f.mode === 'patch') cs = s.loops.length ? profile(f.sketchId) : null
        else {
          const polys = s.loops.length ? s.loops.map((l) => [...l, l[0]]) : [extractPath(s.sketch)]
          cs = strokeCS(M, polys, 0.02)
        }
        if (!cs) throw new Error('Nothing to build a surface from')
        A.t(cs)
        const m = A.t(cs.extrude(f.mode === 'patch' ? 0.02 : Math.max(Math.abs(d), 0.02)))
        put(f.id, A.t(m.transform(planeMatrix(s.plane))), true)
        return
      }
      case 'thicken': {
        const sf = doc.features.find((x) => x.id === f.surfaceId)
        if (!sf || sf.kind !== 'surface' || !scene.has(f.surfaceId)) throw new Error('Surface not found')
        const s = getSketch(sf.sketchId)
        const t = ev(f.thickness)
        let cs: CrossSection | null
        let h = ev(sf.distance)
        if (sf.mode === 'patch') {
          cs = profile(sf.sketchId)
          h = t
        } else {
          const polys = s.loops.length ? s.loops.map((l) => [...l, l[0]]) : [extractPath(s.sketch)]
          cs = strokeCS(M, polys, t)
        }
        if (!cs) throw new Error('Cannot thicken')
        A.t(cs)
        const m = A.t(cs.extrude(Math.max(Math.abs(h), 0.02)))
        put(f.surfaceId, A.t(m.transform(planeMatrix(s.plane))), false)
        return
      }
    }
  }
  void bodyCount

  // finalize
  let n = 1
  const surfaces = new Set(
    order.filter((id) => {
      const f = doc.features.find((x) => x.id === id)
      return !!f && f.kind === 'surface' && f.suppressed !== true && doc.features.indexOf(f) < doc.rollback &&
        !doc.features.some((x) => x.kind === 'thicken' && x.surfaceId === id && doc.features.indexOf(x) < doc.rollback)
    }),
  )
  for (const id of order) {
    const m = scene.get(id)!.m
    const meta = doc.bodies[id] ?? {}
    const mesh = meshOf(m)
    const b = bb(m)
    const mat = meta.material ?? doc.defaultMaterial
    result.bodies.push({
      id,
      name: meta.name ?? `Body${n++}`,
      mesh,
      analysis: analysisOf(id),
      volume: m.volume(),
      area: m.surfaceArea(),
      min: b.min,
      max: b.max,
      material: mat,
      appearance: meta.appearance ?? getMaterial(mat).appearance ?? getAppearance(mat).id,
      color: meta.color,
      opacity: meta.opacity ?? 1,
      visible: meta.visible !== false,
      surface: surfaces.has(id),
      componentId: doc.components.find((c) => c.bodyIds.includes(id))?.id,
    })
  }
  A.free()
  result.ms = performance.now() - t0
  return result
}

export { close, deg, entityPolyline }
