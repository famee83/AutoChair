import type { Param } from './types'

export type Ctx = Record<string, number>

const FUNCS: Record<string, (...a: number[]) => number> = {
  sin: (x) => Math.sin((x * Math.PI) / 180),
  cos: (x) => Math.cos((x * Math.PI) / 180),
  tan: (x) => Math.tan((x * Math.PI) / 180),
  asin: (x) => (Math.asin(x) * 180) / Math.PI,
  acos: (x) => (Math.acos(x) * 180) / Math.PI,
  atan: (x) => (Math.atan(x) * 180) / Math.PI,
  atan2: (y, x) => (Math.atan2(y, x) * 180) / Math.PI,
  sqrt: Math.sqrt,
  abs: Math.abs,
  min: Math.min,
  max: Math.max,
  round: Math.round,
  floor: Math.floor,
  ceil: Math.ceil,
  pow: Math.pow,
  log: Math.log,
  exp: Math.exp,
}
const CONSTS: Ctx = { pi: Math.PI, PI: Math.PI, e: Math.E }
const UNITS: Ctx = { mm: 1, cm: 10, m: 1000, in: 25.4, deg: 1 }

/** Recursive-descent evaluator for `fx` expressions: + - * / ^ %, functions, params, unit suffixes. */
export function evaluate(src: string | number, ctx: Ctx): number {
  if (typeof src === 'number') return src
  const s = src.trim()
  if (s === '') throw new Error('Empty expression')
  const direct = Number(s)
  if (!Number.isNaN(direct)) return direct
  let i = 0
  const peek = () => {
    while (i < s.length && s[i] === ' ') i++
    return s[i]
  }
  const expect = (c: string) => {
    if (peek() !== c) throw new Error(`Expected '${c}' in "${src}"`)
    i++
  }
  function primary(): number {
    const c = peek()
    if (c === '(') {
      i++
      const v = additive()
      expect(')')
      return v
    }
    if (c === '-') {
      i++
      return -power()
    }
    if (c === '+') {
      i++
      return power()
    }
    if (c !== undefined && /[0-9.]/.test(c)) {
      const m = /^[0-9]*\.?[0-9]+(e[+-]?[0-9]+)?|^[0-9]+\.?/i.exec(s.slice(i))
      if (!m) throw new Error(`Bad number in "${src}"`)
      i += m[0].length
      let v = parseFloat(m[0])
      const u = /^\s*(mm|cm|m|in|deg)\b/.exec(s.slice(i))
      if (u) {
        v *= UNITS[u[1]]
        i += u[0].length
      }
      return v
    }
    if (c !== undefined && /[A-Za-z_]/.test(c)) {
      const m = /^[A-Za-z_][A-Za-z0-9_]*/.exec(s.slice(i))!
      i += m[0].length
      const name = m[0]
      if (peek() === '(') {
        i++
        const args: number[] = []
        if (peek() !== ')') {
          args.push(additive())
          while (peek() === ',') {
            i++
            args.push(additive())
          }
        }
        expect(')')
        const f = FUNCS[name]
        if (!f) throw new Error(`Unknown function ${name}`)
        return f(...args)
      }
      if (name in ctx) return ctx[name]
      if (name in CONSTS) return CONSTS[name]
      throw new Error(`Unknown parameter "${name}"`)
    }
    throw new Error(`Unexpected '${c ?? 'end'}' in "${src}"`)
  }
  function power(): number {
    const b = primary()
    if (peek() === '^') {
      i++
      return Math.pow(b, power())
    }
    return b
  }
  function multiplicative(): number {
    let v = power()
    for (;;) {
      const c = peek()
      if (c === '*') {
        i++
        v *= power()
      } else if (c === '/') {
        i++
        v /= power()
      } else if (c === '%') {
        i++
        v %= power()
      } else return v
    }
  }
  function additive(): number {
    let v = multiplicative()
    for (;;) {
      const c = peek()
      if (c === '+') {
        i++
        v += multiplicative()
      } else if (c === '-') {
        i++
        v -= multiplicative()
      } else return v
    }
  }
  const v = additive()
  if (peek() !== undefined) throw new Error(`Unexpected '${peek()}' in "${src}"`)
  if (!Number.isFinite(v)) throw new Error(`Expression "${src}" is not finite`)
  return v
}

/** Resolve user parameters in order (later ones may reference earlier ones). */
export function resolveParams(params: Param[]): { ctx: Ctx; errors: Record<string, string> } {
  const ctx: Ctx = {}
  const errors: Record<string, string> = {}
  for (const p of params) {
    try {
      ctx[p.name] = evaluate(p.expr, ctx)
    } catch (e) {
      errors[p.name] = (e as Error).message
      ctx[p.name] = 0
    }
  }
  return { ctx, errors }
}

export const isValidName = (n: string) => /^[A-Za-z_][A-Za-z0-9_]*$/.test(n) && !(n in FUNCS) && !(n in CONSTS)
