import { emptyDoc } from './defaultDoc'
import { edgeRefOf, rebuild } from './features'
import type { Doc, Feature, Sketch } from './types'

/** Compact Apple Magic Keyboard (US layout, 78 keys): aluminium wedge body + keycap sketch. */
export function keyboardDoc(): Doc {
  const d = emptyDoc('Apple Magic Keyboard')
  d.params = [
    { name: 'Width', expr: '279', comment: 'Body width' },
    { name: 'Depth', expr: '115', comment: 'Body depth' },
    { name: 'FrontH', expr: '4.1', comment: 'Front thickness' },
    { name: 'BackH', expr: '10.9', comment: 'Back thickness (wedge)' },
    { name: 'CornerR', expr: '5', comment: 'Plan-view corner radius' },
    { name: 'KeyH', expr: '3.2', comment: 'Keycap height' },
  ]
  const W = 279
  const D = 115
  const FH = 4.1
  const BH = 10.9

  // side profile (YZ plane: sketch x = world Y, sketch y = world Z)
  const prof: Sketch = {
    id: 'sketch1',
    name: 'Side Profile',
    plane: { origin: [0, 0, 0], x: [0, 1, 0], n: [1, 0, 0] },
    points: { p0: { x: 0, y: 0 }, p1: { x: D, y: 0 }, p2: { x: D, y: BH }, p3: { x: 0, y: FH } },
    entities: [
      { id: 'l0', type: 'line', a: 'p0', b: 'p1' },
      { id: 'l1', type: 'line', a: 'p1', b: 'p2' },
      { id: 'l2', type: 'line', a: 'p2', b: 'p3' },
      { id: 'l3', type: 'line', a: 'p3', b: 'p0' },
    ],
    constraints: [
      { id: 'c0', type: 'fix', refs: ['p0'] },
      { id: 'c1', type: 'horizontal', refs: ['l0'] },
      { id: 'c2', type: 'vertical', refs: ['l1'] },
      { id: 'c3', type: 'vertical', refs: ['l3'] },
      { id: 'd0', type: 'distance', refs: ['p0', 'p1'], value: 'Depth' },
      { id: 'd1', type: 'vdistance', refs: ['p1', 'p2'], value: 'BackH' },
      { id: 'd2', type: 'vdistance', refs: ['p0', 'p3'], value: 'FrontH' },
    ],
  }

  // keycap layout on the sloped top surface
  const theta = Math.atan2(BH - FH, D)
  const s = Math.sin(theta)
  const c = Math.cos(theta)
  const plane = { origin: [0, 0, FH] as [number, number, number], x: [1, 0, 0] as [number, number, number], n: [0, -s, c] as [number, number, number] }
  const U = 18.2
  const GAP = 1.6
  const x0 = (W - 15 * U) / 2
  const keyH = U - GAP
  type K = { x: number; y: number; w: number; h: number }
  const keys: K[] = []
  const row = (y: number, h: number, widths: number[]) => {
    let x = x0
    for (const w of widths) {
      keys.push({ x: x + GAP / 2, y, w: w * U - GAP, h })
      x += w * U
    }
  }
  const rowY = (r: number) => 6 + r * U // r = 0 (bottom) … 4
  row(rowY(4) + U, 10.9, [1.5, ...Array(12).fill(1), 1.5]) // function row (Esc, F1-F12, Touch ID)
  row(rowY(4), keyH, [...Array(13).fill(1), 2])
  row(rowY(3), keyH, [1.5, ...Array(12).fill(1), 1.5])
  row(rowY(2), keyH, [1.75, ...Array(11).fill(1), 2.25])
  row(rowY(1), keyH, [2.25, ...Array(10).fill(1), 2.75])
  // bottom row: fn ctrl opt cmd | space | cmd opt | arrows
  const bottom = [1, 1, 1, 1.25, 5.5, 1.25, 1]
  row(rowY(0), keyH, bottom)
  const ax = x0 + bottom.reduce((a, b) => a + b, 0) * U
  const half = (keyH - GAP) / 2
  keys.push({ x: ax + GAP / 2, y: rowY(0), w: U - GAP, h: half }) // left
  keys.push({ x: ax + U + GAP / 2, y: rowY(0), w: U - GAP, h: half }) // down
  keys.push({ x: ax + U + GAP / 2, y: rowY(0) + half + GAP, w: U - GAP, h: half }) // up
  keys.push({ x: ax + 2 * U + GAP / 2, y: rowY(0), w: U - GAP, h: half }) // right

  const kcap: Sketch = { id: 'sketch2', name: 'Keycap Layout', plane, points: {}, entities: [], constraints: [] }
  let n = 0
  for (const k of keys) {
    const ids = [0, 1, 2, 3].map(() => `p${n++}`)
    const pts: [number, number][] = [[k.x, k.y], [k.x + k.w, k.y], [k.x + k.w, k.y + k.h], [k.x, k.y + k.h]]
    pts.forEach((p, i) => (kcap.points[ids[i]] = { x: +p[0].toFixed(3), y: +p[1].toFixed(3) }))
    for (let i = 0; i < 4; i++) kcap.entities.push({ id: `l${n}_${i}`, type: 'line', a: ids[i], b: ids[(i + 1) % 4] })
  }

  d.sketches[prof.id] = prof
  d.sketches[kcap.id] = kcap
  d.counter = 10
  const fs: Feature[] = [
    { id: 'f_sketch1', name: 'Side Profile', kind: 'sketch', sketchId: 'sketch1' },
    { id: 'body', name: 'Extrude Body', kind: 'extrude', sketchId: 'sketch1', distance: 'Width', distance2: '0', direction: 'one', op: 'newbody', taper: '0' },
  ]
  d.features = fs
  d.rollback = fs.length
  d.bodies['body'] = { name: 'Aluminum Case', material: 'al6061', appearance: 'brushed-al' }

  // round the four plan-view corners
  const r0 = rebuild(d)
  const edges = r0.bodies[0].analysis.edges.filter((e) => e.convex && !e.closed && Math.abs(e.dir[2]) > 0.9).map(edgeRefOf)
  fs.push({ id: 'fillet1', name: 'Corner Fillet', kind: 'fillet', edges, radius: 'CornerR' })
  fs.push(
    { id: 'f_sketch2', name: 'Keycap Layout', kind: 'sketch', sketchId: 'sketch2' },
    { id: 'keys', name: 'Extrude Keycaps', kind: 'extrude', sketchId: 'sketch2', distance: 'KeyH', distance2: '0', direction: 'one', op: 'newbody', taper: '0' },
  )
  d.rollback = fs.length
  d.bodies['keys'] = { name: 'Keycaps', material: 'abs', appearance: 'abs-white' }
  d.components = [
    { id: 'comp1', name: 'Aluminum Case', bodyIds: ['body'], visible: true, explode: [0, 0, -30] },
    { id: 'comp2', name: 'Keycaps', bodyIds: ['keys'], visible: true, explode: [0, 0, 30] },
  ]
  d.drawing.views = [
    { id: 'v1', type: 'top', x: 0, y: 0, dims: true },
    { id: 'v2', type: 'base', x: 0, y: 0, dims: true },
    { id: 'v3', type: 'right', x: 0, y: 0, dims: true },
    { id: 'v4', type: 'iso', x: 0, y: 0 },
  ]
  d.drawing.title.part = 'Magic Keyboard'
  d.drawing.title.material = 'Aluminum 6061 / ABS'
  d.drawing.sheet = 'A3'
  d.scene.env = 'studio'
  return d
}
