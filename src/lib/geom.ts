import type { Analysis } from '../kernel/mesh'
import type { BodyResult, BuildResult } from '../kernel/features'
import { ORIGIN_PLANES, planeFromFace } from '../kernel/sketch'
import type { PlaneDef, Sketch } from '../kernel/types'
import { add, dot, mul, norm, sub, len, type V3 } from '../kernel/vec'
import { toLocal } from '../kernel/sketch'
import type { Sel } from '../store/ui'
import { addCircle, addLine } from '../store/sketchOps'

export function bodyOf(build: BuildResult | null, id: string): BodyResult | undefined {
  return build?.bodies.find((b) => b.id === id)
}

export function planeOfSel(build: BuildResult | null, s: Sel): { plane: PlaneDef; ref?: string } | null {
  if (s.k === 'plane') {
    if (s.id in ORIGIN_PLANES) return { plane: ORIGIN_PLANES[s.id as 'XY'] }
    const p = build?.planes[s.id]
    return p ? { plane: p, ref: s.id } : null
  }
  if (s.k === 'face') {
    const b = bodyOf(build, s.body)
    const g = b?.analysis.groups[s.group]
    if (!b || !g || g.kind !== 'plane') return null
    const n = g.normal
    // project the world origin onto the face plane so sketch coordinates stay intuitive
    const d = dot(sub(g.centroid, [0, 0, 0]), n)
    const origin = mul(n, d)
    return { plane: planeFromFace(origin, n) }
  }
  return null
}

/** Closed boundary loops (3D) of a face group, plus circle detection. */
export function faceLoops(an: Analysis, gid: number) {
  type Seg = { a: V3; b: V3; other: number }
  const segs: Seg[] = []
  for (const e of an.edges) {
    if (e.g1 !== gid && e.g2 !== gid) continue
    const other = e.g1 === gid ? e.g2 : e.g1
    for (const s of e.segs) segs.push({ a: s.a, b: s.b, other })
  }
  const key = (p: V3) => `${Math.round(p[0] * 1e3)},${Math.round(p[1] * 1e3)},${Math.round(p[2] * 1e3)}`
  const adj = new Map<string, { to: V3; idx: number }[]>()
  segs.forEach((s, i) => {
    for (const [u, v] of [[s.a, s.b], [s.b, s.a]] as [V3, V3][]) {
      const k = key(u)
      if (!adj.has(k)) adj.set(k, [])
      adj.get(k)!.push({ to: v, idx: i })
    }
  })
  const used = new Array(segs.length).fill(false)
  const loops: { pts: V3[]; circle?: { c: V3; r: number } }[] = []
  for (let i = 0; i < segs.length; i++) {
    if (used[i]) continue
    used[i] = true
    const pts: V3[] = [segs[i].a, segs[i].b]
    const others = new Set<number>([segs[i].other])
    for (let guard = 0; guard < 100000; guard++) {
      const end = pts[pts.length - 1]
      if (key(end) === key(pts[0])) break
      const nx = (adj.get(key(end)) ?? []).find((x) => !used[x.idx])
      if (!nx) break
      used[nx.idx] = true
      others.add(segs[nx.idx].other)
      pts.push(nx.to)
    }
    if (key(pts[pts.length - 1]) !== key(pts[0])) continue
    pts.pop()
    // circle? all other faces cylindrical and points equidistant from centroid
    let c: V3 = [0, 0, 0]
    pts.forEach((p) => (c = add(c, p)))
    c = mul(c, 1 / pts.length)
    const rs = pts.map((p) => len(sub(p, c)))
    const r = rs.reduce((a, b) => a + b, 0) / rs.length
    const isCyl = [...others].every((o) => an.groups[o].kind === 'cylinder')
    const round = pts.length > 8 && rs.every((x) => Math.abs(x - r) < 0.02 * r + 1e-6)
    loops.push({ pts: simplify(pts), circle: isCyl && round ? { c, r } : undefined })
  }
  return loops
}

function simplify(pts: V3[]): V3[] {
  const out: V3[] = []
  const n = pts.length
  for (let i = 0; i < n; i++) {
    const a = pts[(i + n - 1) % n]
    const b = pts[i]
    const c = pts[(i + 1) % n]
    const d1 = norm(sub(b, a))
    const d2 = norm(sub(c, b))
    if (dot(d1, d2) < 1 - 1e-6) out.push(b)
  }
  return out.length >= 3 ? out : pts
}

/** Build a sketch containing the boundary of a planar face. */
export function sketchFromFace(build: BuildResult, body: string, gid: number, id: string, name: string): Sketch | null {
  const b = bodyOf(build, body)
  if (!b) return null
  const pl = planeOfSel(build, { k: 'face', body, group: gid })
  if (!pl) return null
  const sk: Sketch = { id, name, plane: pl.plane, points: {}, entities: [], constraints: [] }
  for (const loop of faceLoops(b.analysis, gid)) {
    if (loop.circle) {
      const c = toLocal(pl.plane, loop.circle.c)
      addCircle(sk, c, [c[0] + loop.circle.r, c[1]])
    } else {
      const pts = loop.pts.map((p) => toLocal(pl.plane, p))
      const ids: string[] = []
      for (let i = 0; i < pts.length; i++) {
        const k = `p${Object.keys(sk.points).length}`
        sk.points[k] = { x: pts[i][0], y: pts[i][1] }
        ids.push(k)
      }
      for (let i = 0; i < pts.length; i++) addLine(sk, pts[i], pts[(i + 1) % pts.length], ids[i], ids[(i + 1) % pts.length], false)
    }
  }
  return sk
}

export const selLabel = (s: Sel, build: BuildResult | null) => {
  if (s.k === 'face') return `Face ${s.group} of ${bodyOf(build, s.body)?.name ?? s.body}`
  if (s.k === 'edge') return `Edge ${s.chain}`
  if (s.k === 'body') return bodyOf(build, s.body)?.name ?? s.body
  if (s.k === 'plane') return `Plane ${s.id}`
  if (s.k === 'feature') return s.id
  return s.id
}

import type { EdgeRef, FaceRef } from '../kernel/types'
import { edgeRefOf } from '../kernel/features'

export function edgeRefFromSel(build: BuildResult | null, s: Sel): EdgeRef | null {
  if (s.k !== 'edge') return null
  const c = bodyOf(build, s.body)?.analysis.edges[s.chain]
  return c ? edgeRefOf(c) : null
}

export function faceRefFromSel(build: BuildResult | null, s: Sel): FaceRef | null {
  if (s.k !== 'face') return null
  const g = bodyOf(build, s.body)?.analysis.groups[s.group]
  return g ? { point: g.centroid, normal: g.normal, body: s.body } : null
}
