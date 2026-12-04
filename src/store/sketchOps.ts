import type { Constraint, Sketch, SketchEntity } from '../kernel/types'
import { arcAngles, entityPolyline } from '../kernel/sketch'
import { getM } from '../kernel/manifold'
import type { V2 } from '../kernel/vec'

let seq = 0
const nid = (p: string) => `${p}${Date.now().toString(36)}${(seq++).toString(36)}`

export const newPointId = (sk: Sketch) => {
  let i = Object.keys(sk.points).length
  while (sk.points['p' + i]) i++
  return 'p' + i
}

export function ensurePoint(sk: Sketch, p: V2, id?: string): string {
  if (id && sk.points[id]) return id
  const k = newPointId(sk)
  sk.points[k] = { x: p[0], y: p[1] }
  return k
}

const near = (a: number, b: number) => Math.abs(a - b) < 1e-9

export function addLine(sk: Sketch, a: V2, b: V2, ida?: string, idb?: string, auto = true, construction = false): string {
  const pa = ensurePoint(sk, a, ida)
  const pb = ensurePoint(sk, b, idb)
  const e: SketchEntity = { id: nid('l'), type: 'line', a: pa, b: pb, construction }
  sk.entities.push(e)
  if (auto) {
    const A = sk.points[pa]
    const B = sk.points[pb]
    if (near(A.y, B.y)) sk.constraints.push({ id: nid('c'), type: 'horizontal', refs: [e.id] })
    else if (near(A.x, B.x)) sk.constraints.push({ id: nid('c'), type: 'vertical', refs: [e.id] })
  }
  return e.id
}

export function addRect(sk: Sketch, a: V2, c: V2, ia?: string, ic?: string) {
  const p0 = ensurePoint(sk, a, ia)
  const p2 = ensurePoint(sk, c, ic)
  const p1 = ensurePoint(sk, [c[0], a[1]])
  const p3 = ensurePoint(sk, [a[0], c[1]])
  const ids = [p0, p1, p2, p3]
  const lines: string[] = []
  for (let i = 0; i < 4; i++) {
    const e: SketchEntity = { id: nid('l'), type: 'line', a: ids[i], b: ids[(i + 1) % 4] }
    sk.entities.push(e)
    lines.push(e.id)
    sk.constraints.push({ id: nid('c'), type: i % 2 === 0 ? 'horizontal' : 'vertical', refs: [e.id] })
  }
}

export function addCircle(sk: Sketch, c: V2, p: V2, ic?: string): string {
  const pc = ensurePoint(sk, c, ic)
  const pp = ensurePoint(sk, p)
  const e: SketchEntity = { id: nid('o'), type: 'circle', c: pc, p: pp }
  sk.entities.push(e)
  return e.id
}

export function circleFrom3(a: V2, b: V2, c: V2): { c: V2; r: number } | null {
  const d = 2 * (a[0] * (b[1] - c[1]) + b[0] * (c[1] - a[1]) + c[0] * (a[1] - b[1]))
  if (Math.abs(d) < 1e-9) return null
  const ux = ((a[0] ** 2 + a[1] ** 2) * (b[1] - c[1]) + (b[0] ** 2 + b[1] ** 2) * (c[1] - a[1]) + (c[0] ** 2 + c[1] ** 2) * (a[1] - b[1])) / d
  const uy = ((a[0] ** 2 + a[1] ** 2) * (c[0] - b[0]) + (b[0] ** 2 + b[1] ** 2) * (a[0] - c[0]) + (c[0] ** 2 + c[1] ** 2) * (b[0] - a[0])) / d
  return { c: [ux, uy], r: Math.hypot(a[0] - ux, a[1] - uy) }
}

export function addArc3(sk: Sketch, s: V2, e: V2, m: V2, is?: string, ie?: string): boolean {
  const cc = circleFrom3(s, e, m)
  if (!cc) return false
  const [a1, a2] = arcAngles(cc.c, s, e)
  const am = Math.atan2(m[1] - cc.c[1], m[0] - cc.c[0])
  let amm = am
  while (amm < a1) amm += Math.PI * 2
  const ccw = amm <= a2
  const pc = ensurePoint(sk, cc.c)
  const ps = ensurePoint(sk, s, is)
  const pe = ensurePoint(sk, e, ie)
  sk.entities.push({ id: nid('a'), type: 'arc', c: pc, s: ccw ? ps : pe, e: ccw ? pe : ps })
  return true
}

export function addPolygon(sk: Sketch, c: V2, p: V2, n: number) {
  const r = Math.hypot(p[0] - c[0], p[1] - c[1])
  const a0 = Math.atan2(p[1] - c[1], p[0] - c[0])
  const ids: string[] = []
  for (let i = 0; i < n; i++) {
    const a = a0 + (i / n) * Math.PI * 2
    ids.push(ensurePoint(sk, [c[0] + r * Math.cos(a), c[1] + r * Math.sin(a)]))
  }
  const lines: string[] = []
  for (let i = 0; i < n; i++) {
    const e: SketchEntity = { id: nid('l'), type: 'line', a: ids[i], b: ids[(i + 1) % n] }
    sk.entities.push(e)
    lines.push(e.id)
  }
  for (let i = 1; i < n; i++) sk.constraints.push({ id: nid('c'), type: 'equal', refs: [lines[0], lines[i]] })
}

export function addSpline(sk: Sketch, pts: V2[], closed = false) {
  const ids = pts.map((p) => ensurePoint(sk, p))
  sk.entities.push({ id: nid('s'), type: 'spline', pts: ids, closed })
}

export function deleteEntity(sk: Sketch, id: string) {
  sk.entities = sk.entities.filter((e) => e.id !== id)
  sk.constraints = sk.constraints.filter((c) => !c.refs.includes(id))
  cleanPoints(sk)
}

export function cleanPoints(sk: Sketch) {
  const used = new Set<string>()
  for (const e of sk.entities) {
    if (e.type === 'line') {
      used.add(e.a)
      used.add(e.b)
    } else if (e.type === 'circle') {
      used.add(e.c)
      used.add(e.p)
    } else if (e.type === 'arc') {
      used.add(e.c)
      used.add(e.s)
      used.add(e.e)
    } else e.pts.forEach((p) => used.add(p))
  }
  for (const c of sk.constraints) for (const r of c.refs) if (sk.points[r]) used.add(r)
  for (const k of Object.keys(sk.points)) if (!used.has(k)) delete sk.points[k]
  sk.constraints = sk.constraints.filter((c) => c.refs.every((r) => sk.points[r] || sk.entities.some((e) => e.id === r)))
}

export function deletePoint(sk: Sketch, pid: string) {
  const dead = sk.entities.filter((e) => {
    if (e.type === 'line') return e.a === pid || e.b === pid
    if (e.type === 'circle') return e.c === pid
    if (e.type === 'arc') return e.c === pid || e.s === pid || e.e === pid
    return e.pts.includes(pid)
  })
  for (const e of dead) deleteEntity(sk, e.id)
  delete sk.points[pid]
  sk.constraints = sk.constraints.filter((c) => !c.refs.includes(pid))
}

export function addConstraint(sk: Sketch, c: Omit<Constraint, 'id'>) {
  sk.constraints.push({ ...c, id: nid('c') })
}

// ───────── hit testing ─────────
function segDist(p: V2, a: V2, b: V2): number {
  const dx = b[0] - a[0]
  const dy = b[1] - a[1]
  const l2 = dx * dx + dy * dy
  let t = l2 ? ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2 : 0
  t = Math.max(0, Math.min(1, t))
  return Math.hypot(p[0] - (a[0] + t * dx), p[1] - (a[1] + t * dy))
}

export function polyDist(p: V2, poly: V2[]): number {
  let d = Infinity
  for (let i = 0; i < poly.length - 1; i++) d = Math.min(d, segDist(p, poly[i], poly[i + 1]))
  return d
}

export function hitPoint(sk: Sketch, p: V2, tol: number): string | null {
  let best: string | null = null
  let bd = tol
  for (const [k, v] of Object.entries(sk.points)) {
    const d = Math.hypot(v.x - p[0], v.y - p[1])
    if (d < bd) {
      bd = d
      best = k
    }
  }
  return best
}

export function hitEntity(sk: Sketch, p: V2, tol: number): SketchEntity | null {
  let best: SketchEntity | null = null
  let bd = tol
  for (const e of sk.entities) {
    const d = polyDist(p, entityPolyline(sk, e))
    if (d < bd) {
      bd = d
      best = e
    }
  }
  return best
}

// ───────── modify tools ─────────
function lineIntersect(a: V2, b: V2, c: V2, d: V2): { t: number; u: number } | null {
  const r: V2 = [b[0] - a[0], b[1] - a[1]]
  const s: V2 = [d[0] - c[0], d[1] - c[1]]
  const den = r[0] * s[1] - r[1] * s[0]
  if (Math.abs(den) < 1e-12) return null
  const t = ((c[0] - a[0]) * s[1] - (c[1] - a[1]) * s[0]) / den
  const u = ((c[0] - a[0]) * r[1] - (c[1] - a[1]) * r[0]) / den
  return { t, u }
}

export function trimAt(sk: Sketch, e: SketchEntity, p: V2): boolean {
  if (e.type !== 'line') {
    deleteEntity(sk, e.id)
    return true
  }
  const A: V2 = [sk.points[e.a].x, sk.points[e.a].y]
  const B: V2 = [sk.points[e.b].x, sk.points[e.b].y]
  const ts: number[] = []
  for (const o of sk.entities) {
    if (o.id === e.id) continue
    const poly = entityPolyline(sk, o)
    for (let i = 0; i < poly.length - 1; i++) {
      const x = lineIntersect(A, B, poly[i], poly[i + 1])
      if (x && x.t > 1e-6 && x.t < 1 - 1e-6 && x.u >= -1e-9 && x.u <= 1 + 1e-9) ts.push(x.t)
    }
  }
  const dx = B[0] - A[0]
  const dy = B[1] - A[1]
  const tc = ((p[0] - A[0]) * dx + (p[1] - A[1]) * dy) / (dx * dx + dy * dy)
  const lo = Math.max(0, ...ts.filter((t) => t <= tc))
  const hi = Math.min(1, ...ts.filter((t) => t >= tc))
  const at = (t: number): V2 => [A[0] + dx * t, A[1] + dy * t]
  const ea = e.a
  const eb = e.b
  deleteEntity(sk, e.id)
  if (!sk.points[ea]) sk.points[ea] = { x: A[0], y: A[1] }
  if (!sk.points[eb]) sk.points[eb] = { x: B[0], y: B[1] }
  if (lo > 1e-6) addLine(sk, A, at(lo), ea, undefined, false)
  if (hi < 1 - 1e-6) addLine(sk, at(hi), B, undefined, eb, false)
  cleanPoints(sk)
  return true
}

export function loopContaining(sk: Sketch, e: SketchEntity): V2[] | null {
  // walk connected lines/arcs via shared point ids
  const group = new Set<string>([e.id])
  const edgesOf = (x: SketchEntity) => (x.type === 'line' ? [x.a, x.b] : x.type === 'arc' ? [x.s, x.e] : [])
  let changed = true
  while (changed) {
    changed = false
    const pts = new Set<string>()
    for (const g of group) edgesOf(sk.entities.find((x) => x.id === g)!).forEach((p) => pts.add(p))
    for (const o of sk.entities)
      if (!group.has(o.id) && edgesOf(o).some((p) => pts.has(p))) {
        group.add(o.id)
        changed = true
      }
  }
  const sub: Sketch = { ...sk, entities: sk.entities.filter((x) => group.has(x.id)) }
  const loops = loopsOf(sub)
  return loops[0] ?? null
}

import { extractLoops } from '../kernel/sketch'
const loopsOf = (sk: Sketch) => extractLoops(sk)

export function offsetEntity(sk: Sketch, e: SketchEntity, dist: number, side: V2): string {
  if (e.type === 'circle') {
    const c = sk.points[e.c]
    const r = Math.hypot(sk.points[e.p].x - c.x, sk.points[e.p].y - c.y)
    const nr = Math.max(0.01, r + dist)
    return addCircle(sk, [c.x, c.y], [c.x + nr, c.y], e.c)
  }
  const loop = loopContaining(sk, e)
  if (!loop) throw new Error('Offset needs a closed profile')
  const M = getM()
  const cs = M.CrossSection.ofPolygons([loop as unknown as [number, number][]], 'EvenOdd')
  const inside = cs.area() > 0 && pointInPoly(side, loop)
  const delta = inside ? -dist : dist
  const out = cs.offset(delta, 'Miter', 2)
  const polys = out.toPolygons()
  for (const poly of polys) {
    const ids = poly.map((q) => ensurePoint(sk, q as V2))
    for (let i = 0; i < poly.length; i++) {
      sk.entities.push({ id: nid('l'), type: 'line', a: ids[i], b: ids[(i + 1) % poly.length] })
    }
  }
  cs.delete()
  out.delete()
  return ''
}

export function pointInPoly(p: V2, poly: V2[]): boolean {
  let inside = false
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i]
    const [xj, yj] = poly[j]
    if (yi > p[1] !== yj > p[1] && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi) + xi) inside = !inside
  }
  return inside
}

export function mirrorEntities(sk: Sketch, ids: string[], axis: { a: V2; b: V2 }) {
  const dx = axis.b[0] - axis.a[0]
  const dy = axis.b[1] - axis.a[1]
  const l2 = dx * dx + dy * dy
  const refl = (p: V2): V2 => {
    const t = ((p[0] - axis.a[0]) * dx + (p[1] - axis.a[1]) * dy) / l2
    const fx = axis.a[0] + t * dx
    const fy = axis.a[1] + t * dy
    return [2 * fx - p[0], 2 * fy - p[1]]
  }
  const map = new Map<string, string>()
  const mp = (pid: string) => {
    if (map.has(pid)) return map.get(pid)!
    const q = refl([sk.points[pid].x, sk.points[pid].y])
    const k = ensurePoint(sk, q)
    map.set(pid, k)
    return k
  }
  for (const id of ids) {
    const e = sk.entities.find((x) => x.id === id)
    if (!e) continue
    if (e.type === 'line') sk.entities.push({ id: nid('l'), type: 'line', a: mp(e.a), b: mp(e.b) })
    else if (e.type === 'circle') sk.entities.push({ id: nid('o'), type: 'circle', c: mp(e.c), p: mp(e.p) })
    else if (e.type === 'arc') sk.entities.push({ id: nid('a'), type: 'arc', c: mp(e.c), s: mp(e.e), e: mp(e.s) })
    else sk.entities.push({ id: nid('s'), type: 'spline', pts: e.pts.map(mp), closed: e.closed })
  }
}

export function transformCopy(sk: Sketch, ids: string[], f: (p: V2) => V2) {
  const map = new Map<string, string>()
  const mp = (pid: string) => {
    if (map.has(pid)) return map.get(pid)!
    const k = ensurePoint(sk, f([sk.points[pid].x, sk.points[pid].y]))
    map.set(pid, k)
    return k
  }
  for (const id of ids) {
    const e = sk.entities.find((x) => x.id === id)
    if (!e) continue
    if (e.type === 'line') sk.entities.push({ id: nid('l'), type: 'line', a: mp(e.a), b: mp(e.b) })
    else if (e.type === 'circle') sk.entities.push({ id: nid('o'), type: 'circle', c: mp(e.c), p: mp(e.p) })
    else if (e.type === 'arc') sk.entities.push({ id: nid('a'), type: 'arc', c: mp(e.c), s: mp(e.s), e: mp(e.e) })
    else sk.entities.push({ id: nid('s'), type: 'spline', pts: e.pts.map(mp), closed: e.closed })
  }
}

export function sketchFillet(sk: Sketch, pid: string, r: number): boolean {
  const lines = sk.entities.filter((e) => e.type === 'line' && (e.a === pid || e.b === pid)) as Extract<SketchEntity, { type: 'line' }>[]
  if (lines.length !== 2) return false
  const P = sk.points[pid]
  const other = (l: (typeof lines)[0]) => sk.points[l.a === pid ? l.b : l.a]
  const o1 = other(lines[0])
  const o2 = other(lines[1])
  const u1: V2 = [o1.x - P.x, o1.y - P.y]
  const u2: V2 = [o2.x - P.x, o2.y - P.y]
  const l1 = Math.hypot(...u1)
  const l2 = Math.hypot(...u2)
  u1[0] /= l1; u1[1] /= l1; u2[0] /= l2; u2[1] /= l2
  const cosT = u1[0] * u2[0] + u1[1] * u2[1]
  const th = Math.acos(Math.max(-1, Math.min(1, cosT)))
  if (th < 0.05 || th > Math.PI - 0.05) return false
  const t = r / Math.tan(th / 2)
  if (t >= l1 || t >= l2) return false
  const t1: V2 = [P.x + u1[0] * t, P.y + u1[1] * t]
  const t2: V2 = [P.x + u2[0] * t, P.y + u2[1] * t]
  const bis: V2 = [u1[0] + u2[0], u1[1] + u2[1]]
  const bl = Math.hypot(...bis)
  const k = r / Math.sin(th / 2)
  const c: V2 = [P.x + (bis[0] / bl) * k, P.y + (bis[1] / bl) * k]
  const i1 = ensurePoint(sk, t1)
  const i2 = ensurePoint(sk, t2)
  const ic = ensurePoint(sk, c)
  for (const [l, ni] of [[lines[0], i1], [lines[1], i2]] as const) {
    if (l.a === pid) l.a = ni
    else l.b = ni
  }
  const cr = (t1[0] - c[0]) * (t2[1] - c[1]) - (t1[1] - c[1]) * (t2[0] - c[0])
  sk.entities.push({ id: nid('a'), type: 'arc', c: ic, s: cr > 0 ? i1 : i2, e: cr > 0 ? i2 : i1 })
  sk.constraints = sk.constraints.filter(
    (c2) => !c2.refs.includes(pid) && !(lines.some((l) => c2.refs.includes(l.id)) && (c2.type === 'horizontal' || c2.type === 'vertical')),
  )
  cleanPoints(sk)
  return true
}

export function measureDim(sk: Sketch, c: Pick<Constraint, 'type' | 'refs'>): number {
  const P = (id: string) => sk.points[id]
  switch (c.type) {
    case 'distance':
      return Math.hypot(P(c.refs[1]).x - P(c.refs[0]).x, P(c.refs[1]).y - P(c.refs[0]).y)
    case 'hdistance':
      return Math.abs(P(c.refs[1]).x - P(c.refs[0]).x)
    case 'vdistance':
      return Math.abs(P(c.refs[1]).y - P(c.refs[0]).y)
    case 'radius':
    case 'diameter': {
      const e = sk.entities.find((x) => x.id === c.refs[0])
      if (!e || (e.type !== 'circle' && e.type !== 'arc')) return 0
      const cc = P(e.c)
      const p = P(e.type === 'circle' ? e.p : e.s)
      const r = Math.hypot(p.x - cc.x, p.y - cc.y)
      return c.type === 'radius' ? r : 2 * r
    }
    case 'angle': {
      const [e1, e2] = c.refs.map((id) => sk.entities.find((x) => x.id === id)) as Extract<SketchEntity, { type: 'line' }>[]
      const d1: V2 = [P(e1.b).x - P(e1.a).x, P(e1.b).y - P(e1.a).y]
      const d2: V2 = [P(e2.b).x - P(e2.a).x, P(e2.b).y - P(e2.a).y]
      return (Math.atan2(d1[0] * d2[1] - d1[1] * d2[0], d1[0] * d2[0] + d1[1] * d2[1]) * 180) / Math.PI
    }
  }
  return 0
}
