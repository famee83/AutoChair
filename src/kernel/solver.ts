import { evaluate, type Ctx } from './expr'
import type { Constraint, Sketch, SketchEntity } from './types'

export interface SolveResult {
  sketch: Sketch
  dof: number
  residual: number
  ok: boolean
  error?: string
}

/** Gaussian elimination with partial pivoting. Solves A x = b in place; returns null if singular. */
function gauss(A: number[][], b: number[]): number[] | null {
  const n = b.length
  for (let c = 0; c < n; c++) {
    let p = c
    for (let r = c + 1; r < n; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r
    if (Math.abs(A[p][c]) < 1e-14) return null
    ;[A[c], A[p]] = [A[p], A[c]]
    ;[b[c], b[p]] = [b[p], b[c]]
    for (let r = c + 1; r < n; r++) {
      const f = A[r][c] / A[c][c]
      if (f === 0) continue
      for (let k = c; k < n; k++) A[r][k] -= f * A[c][k]
      b[r] -= f * b[c]
    }
  }
  const x = new Array(n).fill(0)
  for (let r = n - 1; r >= 0; r--) {
    let s = b[r]
    for (let k = r + 1; k < n; k++) s -= A[r][k] * x[k]
    x[r] = s / A[r][r]
  }
  return x
}

function rankOf(J: number[][], n: number): number {
  const M = J.map((r) => r.slice())
  let rank = 0
  const row = M.length
  for (let c = 0; c < n && rank < row; c++) {
    let p = rank
    for (let r = rank + 1; r < row; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r
    if (Math.abs(M[p][c]) < 1e-6) continue
    ;[M[rank], M[p]] = [M[p], M[rank]]
    for (let r = rank + 1; r < row; r++) {
      const f = M[r][c] / M[rank][c]
      for (let k = c; k < n; k++) M[r][k] -= f * M[rank][k]
    }
    rank++
  }
  return rank
}

type Pt = { x: number; y: number }

export function solveSketch(
  sk: Sketch,
  ctx: Ctx,
  pinned: Record<string, Pt> = {},
): SolveResult {
  const pts: Record<string, Pt> = {}
  for (const [k, v] of Object.entries(sk.points)) pts[k] = { x: v.x, y: v.y }
  for (const [k, v] of Object.entries(pinned)) if (pts[k]) pts[k] = { x: v.x, y: v.y }

  const fixed = new Set<string>(Object.keys(pinned))
  for (const c of sk.constraints) if (c.type === 'fix') c.refs.forEach((r) => fixed.add(r))

  // merge coincident constraints' points by treating as equations (kept simple)
  const ids = Object.keys(pts).filter((k) => !fixed.has(k))
  const idx: Record<string, number> = {}
  ids.forEach((k, i) => (idx[k] = i * 2))
  const n = ids.length * 2
  const ent = new Map<string, SketchEntity>(sk.entities.map((e) => [e.id, e]))

  const values = new Map<string, number>()
  let error: string | undefined
  for (const c of sk.constraints) {
    if (c.value !== undefined) {
      try {
        values.set(c.id, evaluate(c.value, ctx))
      } catch (e) {
        error = (e as Error).message
      }
    }
  }

  const x0 = new Array(n)
  ids.forEach((k) => {
    x0[idx[k]] = pts[k].x
    x0[idx[k] + 1] = pts[k].y
  })
  const P = (id: string, x: number[]): Pt => {
    const i = idx[id]
    return i === undefined ? pts[id] : { x: x[i], y: x[i + 1] }
  }
  const lineDir = (id: string, x: number[]) => {
    const e = ent.get(id)
    if (!e || e.type !== 'line') return null
    const a = P(e.a, x)
    const b = P(e.b, x)
    return { dx: b.x - a.x, dy: b.y - a.y }
  }
  const radiusOf = (id: string, x: number[]) => {
    const e = ent.get(id)
    if (!e) return 0
    if (e.type === 'circle') {
      const c = P(e.c, x)
      const p = P(e.p, x)
      return Math.hypot(p.x - c.x, p.y - c.y)
    }
    if (e.type === 'arc') {
      const c = P(e.c, x)
      const p = P(e.s, x)
      return Math.hypot(p.x - c.x, p.y - c.y)
    }
    return 0
  }
  const signs = new Map<string, number>()
  for (const c of sk.constraints) {
    if (c.type === 'hdistance' || c.type === 'vdistance') {
      const a = pts[c.refs[0]]
      const b = pts[c.refs[1]]
      if (a && b) {
        const d = c.type === 'hdistance' ? b.x - a.x : b.y - a.y
        signs.set(c.id, d < 0 ? -1 : 1)
      }
    }
  }

  const resid = (x: number[]): number[] => {
    const r: number[] = []
    for (const c of sk.constraints) evalConstraint(c, x, r)
    for (const e of sk.entities) {
      if (e.type === 'arc') {
        const cc = P(e.c, x)
        const s = P(e.s, x)
        const en = P(e.e, x)
        r.push(Math.hypot(en.x - cc.x, en.y - cc.y) - Math.hypot(s.x - cc.x, s.y - cc.y))
      }
    }
    return r
  }

  function evalConstraint(c: Constraint, x: number[], r: number[]) {
    const v = values.get(c.id)
    switch (c.type) {
      case 'horizontal':
      case 'vertical': {
        const e = ent.get(c.refs[0])
        if (!e || e.type !== 'line') return
        const a = P(e.a, x)
        const b = P(e.b, x)
        r.push(c.type === 'horizontal' ? a.y - b.y : a.x - b.x)
        return
      }
      case 'coincident': {
        const a = P(c.refs[0], x)
        const b = P(c.refs[1], x)
        if (!a || !b) return
        r.push(a.x - b.x, a.y - b.y)
        return
      }
      case 'equal': {
        const e1 = ent.get(c.refs[0])
        const e2 = ent.get(c.refs[1])
        if (!e1 || !e2) return
        if (e1.type === 'line' && e2.type === 'line') {
          const d1 = lineDir(e1.id, x)!
          const d2 = lineDir(e2.id, x)!
          r.push(Math.hypot(d1.dx, d1.dy) - Math.hypot(d2.dx, d2.dy))
        } else r.push(radiusOf(e1.id, x) - radiusOf(e2.id, x))
        return
      }
      case 'parallel':
      case 'perpendicular': {
        const d1 = lineDir(c.refs[0], x)
        const d2 = lineDir(c.refs[1], x)
        if (!d1 || !d2) return
        const l = Math.hypot(d1.dx, d1.dy) * Math.hypot(d2.dx, d2.dy) || 1
        r.push(
          (c.type === 'parallel' ? d1.dx * d2.dy - d1.dy * d2.dx : d1.dx * d2.dx + d1.dy * d2.dy) / l,
        )
        return
      }
      case 'distance': {
        if (v === undefined) return
        const a = P(c.refs[0], x)
        const b = P(c.refs[1], x)
        r.push(Math.hypot(b.x - a.x, b.y - a.y) - Math.abs(v))
        return
      }
      case 'hdistance':
      case 'vdistance': {
        if (v === undefined) return
        const a = P(c.refs[0], x)
        const b = P(c.refs[1], x)
        const s = signs.get(c.id) ?? 1
        r.push((c.type === 'hdistance' ? b.x - a.x : b.y - a.y) - s * Math.abs(v))
        return
      }
      case 'radius':
        if (v !== undefined) r.push(radiusOf(c.refs[0], x) - v)
        return
      case 'diameter':
        if (v !== undefined) r.push(2 * radiusOf(c.refs[0], x) - v)
        return
      case 'angle': {
        if (v === undefined) return
        const d1 = lineDir(c.refs[0], x)
        const d2 = lineDir(c.refs[1], x)
        if (!d1 || !d2) return
        const ang = Math.atan2(d1.dx * d2.dy - d1.dy * d2.dx, d1.dx * d2.dx + d1.dy * d2.dy)
        let diff = ang - (v * Math.PI) / 180
        diff = Math.atan2(Math.sin(diff), Math.cos(diff))
        r.push(diff * 20)
        return
      }
    }
  }

  let x = x0.slice()
  let r = resid(x)
  const m0 = r.length
  const sumsq = (a: number[]) => a.reduce((s, v) => s + v * v, 0)
  let f = sumsq(r)
  let lambda = 1e-3
  const jac = (xx: number[], rr: number[]) => {
    const J: number[][] = rr.map(() => new Array(n).fill(0))
    for (let j = 0; j < n; j++) {
      const h = 1e-6 * Math.max(1, Math.abs(xx[j]))
      const xp = xx.slice()
      xp[j] += h
      const rp = resid(xp)
      for (let i = 0; i < rr.length; i++) J[i][j] = (rp[i] - rr[i]) / h
    }
    return J
  }

  if (n > 0 && m0 > 0 && f > 1e-20) {
    for (let it = 0; it < 80; it++) {
      const J = jac(x, r)
      const JtJ: number[][] = Array.from({ length: n }, () => new Array(n).fill(0))
      const g = new Array(n).fill(0)
      for (let i = 0; i < J.length; i++)
        for (let a = 0; a < n; a++) {
          if (J[i][a] === 0) continue
          g[a] += J[i][a] * r[i]
          for (let b = 0; b < n; b++) JtJ[a][b] += J[i][a] * J[i][b]
        }
      let improved = false
      for (let tries = 0; tries < 8; tries++) {
        const A = JtJ.map((row, a) => row.map((v, b) => (a === b ? v + lambda * (1 + v) : v)))
        const dx = gauss(A, g.map((v) => -v))
        if (dx) {
          const xn = x.map((v, i) => v + dx[i])
          const rn = resid(xn)
          const fn = sumsq(rn)
          if (fn < f) {
            x = xn
            r = rn
            const done = f - fn < 1e-22
            f = fn
            lambda = Math.max(lambda / 5, 1e-9)
            improved = true
            if (done) it = 999
            break
          }
        }
        lambda *= 6
      }
      if (!improved || f < 1e-20) break
    }
  }

  let dof = n
  if (n > 0) {
    const J = r.length ? jac(x, r) : []
    dof = n - rankOf(J, n)
  }

  const out: Sketch = { ...sk, points: {} }
  for (const [k, v] of Object.entries(pts)) out.points[k] = { x: v.x, y: v.y }
  ids.forEach((k) => {
    out.points[k] = { x: x[idx[k]], y: x[idx[k] + 1] }
  })
  const ok = f < 1e-8 && !error
  return { sketch: out, dof, residual: Math.sqrt(f), ok, error: error ?? (ok ? undefined : 'Sketch is over-constrained or conflicting') }
}
