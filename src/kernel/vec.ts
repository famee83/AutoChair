export type V3 = [number, number, number]
export type V2 = [number, number]

export const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]]
export const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
export const mul = (a: V3, s: number): V3 => [a[0] * s, a[1] * s, a[2] * s]
export const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
export const cross = (a: V3, b: V3): V3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
]
export const len = (a: V3) => Math.hypot(a[0], a[1], a[2])
export const norm = (a: V3): V3 => {
  const l = len(a)
  return l < 1e-12 ? [0, 0, 0] : [a[0] / l, a[1] / l, a[2] / l]
}
export const lerp = (a: V3, b: V3, t: number): V3 => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
  a[2] + (b[2] - a[2]) * t,
]
export const dist = (a: V3, b: V3) => len(sub(a, b))
export const neg = (a: V3): V3 => [-a[0], -a[1], -a[2]]
export const mid = (a: V3, b: V3): V3 => mul(add(a, b), 0.5)
export const rad = (d: number) => (d * Math.PI) / 180
export const deg = (r: number) => (r * 180) / Math.PI
export const close = (a: V3, b: V3, e = 1e-6) => dist(a, b) < e

/** Column-major 4x4 matrix mapping local (x,y,z) -> origin + x*ex + y*ey + z*ez */
export type Mat16 = [number, number, number, number, number, number, number, number, number, number, number, number, number, number, number, number]
export function frameMatrix(o: V3, ex: V3, ey: V3, ez: V3): Mat16 {
  return [ex[0], ex[1], ex[2], 0, ey[0], ey[1], ey[2], 0, ez[0], ez[1], ez[2], 0, o[0], o[1], o[2], 1]
}

export function perpendicular(n: V3): V3 {
  const a: V3 = Math.abs(n[2]) > 0.9 ? [1, 0, 0] : [0, 0, 1]
  return norm(cross(a, n))
}

export function rotateAround(p: V3, axis: V3, ang: number): V3 {
  const k = norm(axis)
  const c = Math.cos(ang)
  const s = Math.sin(ang)
  const kxp = cross(k, p)
  const kdp = dot(k, p)
  return [
    p[0] * c + kxp[0] * s + k[0] * kdp * (1 - c),
    p[1] * c + kxp[1] * s + k[1] * kdp * (1 - c),
    p[2] * c + kxp[2] * s + k[2] * kdp * (1 - c),
  ]
}

export const fmt = (n: number, d = 2) => (Math.abs(n) < 1e-9 ? 0 : +n.toFixed(d)).toString()
