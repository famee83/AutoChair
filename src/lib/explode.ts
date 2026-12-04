import type { BuildResult } from '../kernel/features'
import type { Doc } from '../kernel/types'
import type { V3 } from '../kernel/vec'

/** Per-body explode offsets: components move away from the assembly centre along their dominant axis. */
export function explodeOffsets(build: BuildResult | null, doc: Doc, factor: number): Record<string, V3> {
  const out: Record<string, V3> = {}
  if (!build || factor <= 0) return out
  const parts: { ids: string[]; center: V3; custom?: V3 }[] = []
  const used = new Set<string>()
  const centerOf = (ids: string[]): V3 | null => {
    const bs = build.bodies.filter((b) => ids.includes(b.id))
    if (!bs.length) return null
    const c: V3 = [0, 0, 0]
    for (const b of bs) for (let k = 0; k < 3; k++) c[k] += (b.min[k] + b.max[k]) / 2 / bs.length
    return c
  }
  for (const comp of doc.components) {
    const c = centerOf(comp.bodyIds)
    if (!c) continue
    comp.bodyIds.forEach((i) => used.add(i))
    parts.push({ ids: comp.bodyIds, center: c, custom: comp.explode })
  }
  for (const b of build.bodies) {
    if (used.has(b.id)) continue
    parts.push({ ids: [b.id], center: [(b.min[0] + b.max[0]) / 2, (b.min[1] + b.max[1]) / 2, (b.min[2] + b.max[2]) / 2] })
  }
  if (parts.length < 2) return out
  // reference = the largest part (it stays put); everything else moves away from it
  const volOf = (ids: string[]) => build.bodies.filter((b) => ids.includes(b.id)).reduce((s, b) => s + b.volume, 0)
  const ref = parts.reduce((a, b) => (volOf(b.ids) > volOf(a.ids) ? b : a))
  let size = 0
  for (const b of build.bodies) size = Math.max(size, Math.hypot(b.max[0] - b.min[0], b.max[1] - b.min[1], b.max[2] - b.min[2]))
  const extent = (ids: string[]): V3 => {
    const bs = build.bodies.filter((b) => ids.includes(b.id))
    const lo: V3 = [Infinity, Infinity, Infinity]
    const hi: V3 = [-Infinity, -Infinity, -Infinity]
    for (const b of bs) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], b.min[k]); hi[k] = Math.max(hi[k], b.max[k]) }
    return [hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]]
  }
  for (const p of parts) {
    let v: V3 = [0, 0, 0]
    if (p.custom) v = p.custom
    else if (p !== ref) {
      const d: V3 = [p.center[0] - ref.center[0], p.center[1] - ref.center[1], p.center[2] - ref.center[2]]
      const e = extent(p.ids)
      const sorted = [0, 1, 2].sort((a, b) => e[b] - e[a])
      const elongated = e[sorted[0]] >= 1.6 * e[sorted[1]]
      const dom = Math.abs(d[0]) >= Math.abs(d[1]) && Math.abs(d[0]) >= Math.abs(d[2]) ? 0 : Math.abs(d[1]) >= Math.abs(d[2]) ? 1 : 2
      const k = elongated ? sorted[0] : dom
      v[k] = (d[k] >= 0 ? 1 : -1) * size * 0.7
    }
    for (const id of p.ids) out[id] = [v[0] * factor, v[1] * factor, v[2] * factor]
  }
  return out
}
