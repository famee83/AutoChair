import { initKernel } from '../src/kernel/manifold'
import { emptyDoc } from '../src/kernel/defaultDoc'
import { rebuild, edgeRefOf } from '../src/kernel/features'
import type { Doc, Feature, Sketch } from '../src/kernel/types'

await initKernel()
const XY = { origin: [0, 0, 0] as [number,number,number], x: [1, 0, 0] as [number,number,number], n: [0, 0, 1] as [number,number,number] }
function rectSketch(id: string, w: number, h: number, plane = XY): Sketch {
  return { id, name: id, plane, points: { a: { x: 0, y: 0 }, b: { x: w, y: 0 }, c: { x: w, y: h }, d: { x: 0, y: h } },
    entities: [{ id: 'l0', type: 'line', a: 'a', b: 'b' }, { id: 'l1', type: 'line', a: 'b', b: 'c' }, { id: 'l2', type: 'line', a: 'c', b: 'd' }, { id: 'l3', type: 'line', a: 'd', b: 'a' }], constraints: [] }
}
function mk(features: Feature[], sks: Sketch[]): Doc {
  const d = emptyDoc('t')
  for (const s of sks) d.sketches[s.id] = s
  d.features = features
  d.rollback = features.length
  return d
}
const report = (name: string, d: Doc) => {
  const r = rebuild(d)
  const errs = Object.entries(r.status).filter(([, v]) => !v.ok)
  console.log(name, errs.length ? 'ERR ' + JSON.stringify(errs) : 'ok', r.bodies.map(b => `${b.name}:${b.volume.toFixed(1)}`).join(' '), r.ms.toFixed(0) + 'ms')
  return r
}
const ex: Feature = { id: 'e1', name: 'E', kind: 'extrude', sketchId: 's1', distance: '10', distance2: '0', direction: 'one', op: 'newbody', taper: '0' }
let d = mk([{ id: 'fs', name: 's', kind: 'sketch', sketchId: 's1' }, ex], [rectSketch('s1', 20, 30)])
let r = report('box', d)
// fillet
const edges = r.bodies[0].analysis.edges.filter(e => e.convex && Math.abs(e.dir[2]) > 0.9).map(edgeRefOf)
d.features.push({ id: 'f1', name: 'F', kind: 'fillet', edges, radius: '3' })
d.rollback = d.features.length
r = report('fillet vertical', d)
const top = r.bodies[0].analysis.edges.filter(e => e.convex && Math.abs(e.mid[2] - 10) < 1e-3 && Math.abs(e.dir[2]) < 0.1).map(edgeRefOf)
d.features.push({ id: 'c1', name: 'C', kind: 'chamfer', edges: top, mode: 'two', d: '1', d2: '2', angle: '30' })
d.rollback = d.features.length
r = report('chamfer top (after fillet)', d)
d.features.push({ id: 'sh', name: 'Sh', kind: 'shell', body: 'e1', faces: [{ point: [10, 15, 10], normal: [0, 0, 1] }], thickness: '2' })
d.rollback = d.features.length
r = report('shell', d)
// draft
let d2 = mk([{ id: 'fs', name: 's', kind: 'sketch', sketchId: 's1' }, ex, { id: 'dr', name: 'dr', kind: 'draft', body: 'e1', faces: [{ point: [0, 15, 5], normal: [-1, 0, 0] }, { point: [20, 15, 5], normal: [1, 0, 0] }], angle: '5', pull: [0, 0, 1], neutral: '0' }], [rectSketch('s1', 20, 30)])
report('draft', d2)
// revolve
let d3 = mk([{ id: 'fs', name: 's', kind: 'sketch', sketchId: 's1' }, { id: 'rv', name: 'rv', kind: 'revolve', sketchId: 's1', axis: 'y', angle: '360', op: 'newbody' }], [{ ...rectSketch('s1', 10, 20), points: { a: { x: 5, y: 0 }, b: { x: 15, y: 0 }, c: { x: 15, y: 20 }, d: { x: 5, y: 20 } } }])
report('revolve', d3)
// loft
const s2 = rectSketch('s2', 10, 10, { origin: [5, 10, 40], x: [1, 0, 0], n: [0, 0, 1] })
let d4 = mk([{ id: 'fs', name: 's', kind: 'sketch', sketchId: 's1' }, { id: 'fs2', name: 's', kind: 'sketch', sketchId: 's2' }, { id: 'lf', name: 'lf', kind: 'loft', sketchIds: ['s1', 's2'], op: 'newbody' }], [rectSketch('s1', 20, 30), s2])
report('loft', d4)
// sweep
const path: Sketch = { id: 'p1', name: 'p', plane: { origin: [0, 0, 0], x: [1, 0, 0], n: [0, -1, 0] }, points: { a: { x: 0, y: 0 }, b: { x: 0, y: 30 }, c: { x: 30, y: 30 } }, entities: [{ id: 'l0', type: 'line', a: 'a', b: 'b' }, { id: 'l1', type: 'line', a: 'b', b: 'c' }], constraints: [] }
let d5 = mk([{ id: 'fs', name: 's', kind: 'sketch', sketchId: 's1' }, { id: 'fp', name: 's', kind: 'sketch', sketchId: 'p1' }, { id: 'sw', name: 'sw', kind: 'sweep', profileId: 's1', pathId: 'p1', op: 'newbody' }], [rectSketch('s1', 4, 4), path])
report('sweep', d5)
// primitives
for (const shape of ['box', 'cylinder', 'sphere', 'torus', 'pipe'] as const) {
  report(shape, mk([{ id: 'p', name: 'p', kind: 'primitive', shape, plane: XY, cx: '0', cy: '0', a: '20', b: '5', c: '30', op: 'newbody' }], []))
}
report('text', mk([{ id: 't', name: 't', kind: 'text', text: 'FUSION 123', plane: XY, cx: '0', cy: '0', height: '8', depth: '1', op: 'newbody' }], []))
report('sheet', mk([{ id: 'sh', name: 'sh', kind: 'sheet', sheetKind: 'flange', plane: XY, thickness: '2', base: '30', flange: '20', width: '25', radius: '2', angle: '90' }, { id: 'sh2', name: 'sh', kind: 'sheet', sheetKind: 'flat', plane: XY, thickness: '2', base: '30', flange: '20', width: '25', radius: '2', angle: '90' }], []))
// patterns / mirror / split / combine / move / scale
d = mk([{ id: 'fs', name: 's', kind: 'sketch', sketchId: 's1' }, ex,
  { id: 'rp', name: 'rp', kind: 'rectPattern', body: 'e1', dir1: [1, 0, 0], count1: '3', dist1: '30', dir2: [0, 1, 0], count2: '2', dist2: '40' },
  { id: 'cp', name: 'cp', kind: 'circPattern', body: 'e1', origin: [0, 0, 0], axis: [0, 0, 1], count: '4', angle: '360' },
  { id: 'mi', name: 'mi', kind: 'mirror', body: 'e1', plane: { origin: [0, 0, 0], x: [0, 1, 0], n: [1, 0, 0] }, join: false },
  { id: 'sp', name: 'sp', kind: 'split', body: 'e1', plane: { origin: [10, 0, 0], x: [0, 1, 0], n: [1, 0, 0] } },
  { id: 'mv', name: 'mv', kind: 'move', body: 'e1', tx: '5', ty: '0', tz: '0', rx: '0', ry: '0', rz: '45', copy: true },
  { id: 'sc', name: 'sc', kind: 'scale', body: 'e1', factor: '1.5' },
  { id: 'cb', name: 'cb', kind: 'combine', target: 'e1', tools: ['mv'], op: 'join' },
], [rectSketch('s1', 20, 30)])
report('patterns+', d)
const sf = mk([{ id: 'fs', name: 's', kind: 'sketch', sketchId: 's1' }, { id: 'su', name: 'su', kind: 'surface', sketchId: 's1', mode: 'extrude', distance: '10' }, { id: 'th', name: 'th', kind: 'thicken', surfaceId: 'su', thickness: '1' }], [rectSketch('s1', 20, 30)])
report('surface+thicken', sf)
