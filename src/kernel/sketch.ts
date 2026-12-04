import type { PlaneDef, PlaneName, Sketch, SketchEntity } from './types'
import { cross, add, mul, sub, dot, norm, type V2, type V3 } from './vec'

export const ORIGIN_PLANES: Record<PlaneName, PlaneDef> = {
  XY: { origin: [0, 0, 0], x: [1, 0, 0], n: [0, 0, 1] },
  XZ: { origin: [0, 0, 0], x: [1, 0, 0], n: [0, -1, 0] },
  YZ: { origin: [0, 0, 0], x: [0, 1, 0], n: [1, 0, 0] },
}

export const planeY = (p: PlaneDef): V3 => cross(p.n, p.x)
export const toWorld = (p: PlaneDef, v: V2): V3 => add(add(p.origin, mul(p.x, v[0])), mul(planeY(p), v[1]))
export const toLocal = (p: PlaneDef, w: V3): V2 => {
  const d = sub(w, p.origin)
  return [dot(d, p.x), dot(d, planeY(p))]
}
export const planeFromFace = (point: V3, normal: V3): PlaneDef => {
  const n = norm(normal)
  const ref: V3 = Math.abs(n[2]) > 0.9 ? [1, 0, 0] : Math.abs(n[0]) > 0.9 ? [0, 1, 0] : [1, 0, 0]
  // xDir = projection of a world axis onto the plane
  const x = norm(sub(ref, mul(n, dot(ref, n))))
  return { origin: point, x, n }
}

export function circleSegments(r: number) {
  return Math.max(32, Math.min(144, Math.ceil(r * 4 / 4) * 4))
}

export function arcAngles(c: V2, s: V2, e: V2): [number, number] {
  const a1 = Math.atan2(s[1] - c[1], s[0] - c[0])
  let a2 = Math.atan2(e[1] - c[1], e[0] - c[0])
  while (a2 <= a1 + 1e-9) a2 += Math.PI * 2
  return [a1, a2]
}

function catmull(pts: V2[], closed: boolean, per = 12): V2[] {
  const n = pts.length
  if (n < 2) return pts.slice()
  const out: V2[] = []
  const get = (i: number): V2 =>
    closed ? pts[((i % n) + n) % n] : pts[Math.max(0, Math.min(n - 1, i))]
  const segs = closed ? n : n - 1
  for (let i = 0; i < segs; i++) {
    const p0 = get(i - 1)
    const p1 = get(i)
    const p2 = get(i + 1)
    const p3 = get(i + 2)
    for (let k = 0; k < per; k++) {
      const t = k / per
      const t2 = t * t
      const t3 = t2 * t
      out.push([
        0.5 * (2 * p1[0] + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
        0.5 * (2 * p1[1] + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3),
      ])
    }
  }
  if (!closed) out.push(pts[n - 1])
  return out
}

export function entityPolyline(sk: Sketch, e: SketchEntity): V2[] {
  const P = (id: string): V2 => [sk.points[id].x, sk.points[id].y]
  switch (e.type) {
    case 'line':
      return [P(e.a), P(e.b)]
    case 'circle': {
      const c = P(e.c)
      const p = P(e.p)
      const r = Math.hypot(p[0] - c[0], p[1] - c[1])
      const a0 = Math.atan2(p[1] - c[1], p[0] - c[0])
      const N = circleSegments(r)
      const out: V2[] = []
      for (let i = 0; i < N; i++) {
        const a = a0 + (i / N) * Math.PI * 2
        out.push([c[0] + r * Math.cos(a), c[1] + r * Math.sin(a)])
      }
      out.push(out[0])
      return out
    }
    case 'arc': {
      const c = P(e.c)
      const s = P(e.s)
      const en = P(e.e)
      const r = Math.hypot(s[0] - c[0], s[1] - c[1])
      const [a1, a2] = arcAngles(c, s, en)
      const N = Math.max(4, Math.ceil(((a2 - a1) / (Math.PI * 2)) * circleSegments(r)))
      const out: V2[] = []
      for (let i = 0; i <= N; i++) {
        const a = a1 + ((a2 - a1) * i) / N
        out.push([c[0] + r * Math.cos(a), c[1] + r * Math.sin(a)])
      }
      out[0] = s
      out[N] = en
      return out
    }
    case 'spline': {
      const pts = e.pts.map(P)
      const poly = catmull(pts, !!e.closed)
      if (e.closed) poly.push(poly[0])
      return poly
    }
  }
}

const key = (p: V2) => `${Math.round(p[0] * 1e4)},${Math.round(p[1] * 1e4)}`

export function polyArea(p: V2[]): number {
  let a = 0
  for (let i = 0; i < p.length; i++) {
    const q = p[(i + 1) % p.length]
    a += p[i][0] * q[1] - q[0] * p[i][1]
  }
  return a / 2
}

/** Extract closed loops from non-construction entities by welding shared endpoints. */
export function extractLoops(sk: Sketch): V2[][] {
  const loops: V2[][] = []
  type Edge = { poly: V2[]; a: string; b: string; used: boolean }
  const edges: Edge[] = []
  for (const e of sk.entities) {
    if (e.construction) continue
    const poly = entityPolyline(sk, e)
    if (poly.length < 2) continue
    const a = key(poly[0])
    const b = key(poly[poly.length - 1])
    if (a === b && poly.length > 3) loops.push(poly.slice(0, -1))
    else if (a !== b) edges.push({ poly, a, b, used: false })
  }
  const adj = new Map<string, Edge[]>()
  for (const ed of edges) {
    for (const k of [ed.a, ed.b]) {
      if (!adj.has(k)) adj.set(k, [])
      adj.get(k)!.push(ed)
    }
  }
  for (const start of edges) {
    if (start.used) continue
    const chain: V2[] = []
    let cur = start
    let at = start.a
    let ok = true
    const first = start.a
    for (;;) {
      cur.used = true
      const forward = cur.a === at
      const pts = forward ? cur.poly : cur.poly.slice().reverse()
      chain.push(...pts.slice(0, -1))
      at = forward ? cur.b : cur.a
      if (at === first) break
      const nexts = (adj.get(at) ?? []).filter((x) => x !== cur && !x.used)
      if (adj.get(at)!.length !== 2 || nexts.length !== 1) {
        ok = false
        break
      }
      cur = nexts[0]
    }
    if (ok && chain.length >= 3) loops.push(chain)
  }
  return loops
}

/** Open (non-closed) polyline path from a sketch – used by sweep. */
export function extractPath(sk: Sketch): V2[] {
  const ents = sk.entities.filter((e) => !e.construction)
  if (ents.length === 0) return []
  const polys = ents.map((e) => entityPolyline(sk, e))
  const out: V2[] = polys[0].slice()
  const rest = polys.slice(1)
  const near = (a: V2, b: V2) => Math.hypot(a[0] - b[0], a[1] - b[1]) < 1e-3
  let guard = 0
  while (rest.length && guard++ < 1000) {
    let found = false
    for (let i = 0; i < rest.length; i++) {
      const p = rest[i]
      const end = out[out.length - 1]
      const start = out[0]
      if (near(p[0], end)) out.push(...p.slice(1))
      else if (near(p[p.length - 1], end)) out.push(...p.slice().reverse().slice(1))
      else if (near(p[p.length - 1], start)) out.unshift(...p.slice(0, -1))
      else if (near(p[0], start)) out.unshift(...p.slice().reverse().slice(0, -1))
      else continue
      rest.splice(i, 1)
      found = true
      break
    }
    if (!found) break
  }
  return out
}

export function loopsBounds(loops: V2[][]) {
  let x0 = Infinity,
    y0 = Infinity,
    x1 = -Infinity,
    y1 = -Infinity
  for (const l of loops)
    for (const [x, y] of l) {
      x0 = Math.min(x0, x)
      y0 = Math.min(y0, y)
      x1 = Math.max(x1, x)
      y1 = Math.max(y1, y)
    }
  return { x0, y0, x1, y1 }
}
