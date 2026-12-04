import type { BodyResult } from '../kernel/features'
import type { SimResult } from '../store/sim'

export function simBodyView(body: BodyResult, result: SimResult, scale: number): { body: BodyResult; colors: Float32Array } | null {
  const colors = result.colors[body.id]
  if (!colors) return null
  const disp = result.disp[body.id]
  if (scale > 0 && disp) {
    const positions = new Float32Array(body.mesh.positions.length)
    for (let i = 0; i < positions.length; i++) positions[i] = body.mesh.positions[i] + disp[i] * scale
    return { body: { ...body, mesh: { ...body.mesh, positions } }, colors }
  }
  return { body, colors }
}

/** Blue → cyan → green → yellow → red heat map. */
export function heat(t: number): [number, number, number] {
  t = Math.max(0, Math.min(1, t))
  const stops: [number, number, number][] = [
    [0.05, 0.15, 0.85],
    [0.0, 0.7, 0.95],
    [0.1, 0.8, 0.3],
    [0.98, 0.9, 0.1],
    [0.9, 0.1, 0.05],
  ]
  const f = t * (stops.length - 1)
  const i = Math.min(stops.length - 2, Math.floor(f))
  const u = f - i
  return [0, 1, 2].map((k) => stops[i][k] + (stops[i + 1][k] - stops[i][k]) * u) as [number, number, number]
}
