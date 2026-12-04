import { rebuild, edgeRefOf } from './features'
import type { Doc, Feature, Sketch } from './types'

export function emptyDoc(name = 'Untitled'): Doc {
  return {
    name,
    units: 'mm',
    params: [],
    sketches: {},
    features: [],
    rollback: 0,
    bodies: {},
    components: [],
    joints: [],
    namedViews: [],
    defaultMaterial: 'al6061',
    counter: 1,
    drawing: {
      sheet: 'A4',
      title: {
        part: name,
        designer: 'FusionWeb User',
        material: 'Aluminum 6061',
        mass: '',
        scale: '',
        units: 'mm',
        projection: 'third',
        date: new Date().toISOString().slice(0, 10),
        revision: 'A',
        company: 'FusionWeb CAD',
      },
      views: [],
      annotations: [],
      scale: 0,
      autoDims: true,
      centerlines: true,
      hiddenLines: true,
      embedRender: true,
      report: true,
    },
    sim: { fixed: [], loads: [], resolution: 24 },
    cam: {
      stockMargin: 3,
      stockTop: 1,
      side: 'top',
      dialect: 'fanuc',
      safeZ: 5,
      tools: [
        { id: 'T1', name: 'Ø6 Flat End Mill', type: 'flat', dia: 6, flutes: 3, len: 25 },
        { id: 'T2', name: 'Ø3 Flat End Mill', type: 'flat', dia: 3, flutes: 2, len: 18 },
        { id: 'T3', name: 'Ø4 Drill', type: 'drill', dia: 4, flutes: 2, len: 30 },
      ],
      ops: [],
    },
    anim: { duration: 6, keyframes: [], explode: 0 },
    scene: {
      env: 'studio',
      brightness: 1,
      groundReflect: true,
      fov: 35,
      dof: false,
      focus: 0.5,
      aperture: 0.02,
      bloom: true,
      background: '#9aa4b2',
      exposure: 1,
    },
  }
}

export function uid(doc: Doc, prefix: string): string {
  return `${prefix}${doc.counter++}`
}

export function makeRectSketch(doc: Doc, name: string, plane: Sketch['plane'], w: string, h: string): Sketch {
  void w
  void h
  return { id: uid(doc, 'sketch'), name, plane, points: {}, entities: [], constraints: [] }
}

/** The pre-loaded parametric 90° machined aluminium L-bracket. */
export function bracketDoc(): Doc {
  const d = emptyDoc('90° Aluminum L-Bracket')
  d.params = [
    { name: 'LegA', expr: '40', comment: 'Leg A length' },
    { name: 'LegB', expr: '40', comment: 'Leg B length' },
    { name: 'LegWidth', expr: '15', comment: 'Leg width' },
    { name: 'Height', expr: '12', comment: 'Extrusion height' },
    { name: 'Chamfer', expr: '2.0', comment: '45° edge chamfer' },
    { name: 'HoleDia', expr: '4.0', comment: 'Mounting hole diameter' },
    { name: 'HoleDepth', expr: '8.0', comment: 'Blind hole depth' },
    { name: 'HoleDist', expr: '25', comment: 'Hole distance from outer apex' },
    { name: 'HoleOff', expr: 'LegWidth/2', comment: 'Hole offset from edges (7.5)' },
  ]
  const sk: Sketch = {
    id: 'sketch1',
    name: 'Sketch1',
    plane: { origin: [0, 0, 0], x: [1, 0, 0], n: [0, 0, 1] },
    points: {
      p0: { x: 0, y: 0 },
      p1: { x: 40, y: 0 },
      p2: { x: 40, y: 15 },
      p3: { x: 15, y: 15 },
      p4: { x: 15, y: 40 },
      p5: { x: 0, y: 40 },
    },
    entities: [
      { id: 'l0', type: 'line', a: 'p0', b: 'p1' },
      { id: 'l1', type: 'line', a: 'p1', b: 'p2' },
      { id: 'l2', type: 'line', a: 'p2', b: 'p3' },
      { id: 'l3', type: 'line', a: 'p3', b: 'p4' },
      { id: 'l4', type: 'line', a: 'p4', b: 'p5' },
      { id: 'l5', type: 'line', a: 'p5', b: 'p0' },
    ],
    constraints: [
      { id: 'c0', type: 'fix', refs: ['p0'] },
      { id: 'c1', type: 'horizontal', refs: ['l0'] },
      { id: 'c2', type: 'vertical', refs: ['l1'] },
      { id: 'c3', type: 'horizontal', refs: ['l2'] },
      { id: 'c4', type: 'vertical', refs: ['l3'] },
      { id: 'c5', type: 'horizontal', refs: ['l4'] },
      { id: 'c6', type: 'vertical', refs: ['l5'] },
      { id: 'd0', type: 'distance', refs: ['p0', 'p1'], value: 'LegA', off: [0, -6] },
      { id: 'd1', type: 'vdistance', refs: ['p1', 'p2'], value: 'LegWidth', off: [6, 0] },
      { id: 'd2', type: 'hdistance', refs: ['p5', 'p4'], value: 'LegWidth', off: [0, 6] },
      { id: 'd3', type: 'distance', refs: ['p0', 'p5'], value: 'LegB', off: [-6, 0] },
    ],
  }
  d.sketches[sk.id] = sk
  d.counter = 10
  const fs: Feature[] = [
    { id: 'f_sketch1', name: 'Sketch1', kind: 'sketch', sketchId: 'sketch1' },
    {
      id: 'extrude1',
      name: 'Extrude1',
      kind: 'extrude',
      sketchId: 'sketch1',
      distance: 'Height',
      distance2: '0',
      direction: 'one',
      op: 'newbody',
      taper: '0',
    },
  ]
  d.features = fs
  d.rollback = fs.length
  d.bodies['extrude1'] = { name: 'L-Bracket', material: 'al6061', appearance: 'brushed-al' }

  // select chamfer edges from the live extrusion: convex top-perimeter edges + convex vertical corner edges
  const r = rebuild(d)
  const body = r.bodies[0]
  const H = 12
  const refs = body.analysis.edges
    .filter((e) => e.convex && !e.closed)
    .filter((e) => (Math.abs(e.dir[2]) < 0.1 && Math.abs(e.mid[2] - H) < 1e-3) || Math.abs(e.dir[2]) > 0.9)
    .map(edgeRefOf)
  fs.push({
    id: 'chamfer1',
    name: 'Chamfer1',
    kind: 'chamfer',
    edges: refs,
    mode: 'equal',
    d: 'Chamfer',
    d2: 'Chamfer',
    angle: '45',
  })
  for (const [i, p] of (
    [
      ['HoleDist', 'HoleOff', '0'],
      ['HoleOff', 'HoleDist', '0'],
    ] as [string, string, string][]
  ).entries())
    fs.push({
      id: `hole${i + 1}`,
      name: `Hole${i + 1}`,
      kind: 'hole',
      holeType: 'simple',
      points: [p],
      dir: [0, 0, 1],
      diameter: 'HoleDia',
      depth: 'HoleDepth',
      cboreDia: '8',
      cboreDepth: '3',
      csinkDia: '8',
      csinkAngle: '90',
    })
  d.rollback = fs.length
  d.components = [{ id: 'comp1', name: 'L-Bracket', bodyIds: ['extrude1'], visible: true }]

  d.sim = {
    fixed: [{ point: [40, 7.5, 5.6], normal: [1, 0, 0] }],
    loads: [{ face: { point: [7.5, 40, 5.6], normal: [0, 1, 0] }, force: [-500, 0, 0] }],
    resolution: 24,
  }
  d.cam.ops = [
    { id: 'op0', type: 'pocket', tool: 'T1', stepdown: 4, stepover: 3, feed: 800, plunge: 300, rpm: 8000, enabled: true, side: 'top' },
    { id: 'op1', type: 'contour', tool: 'T1', stepdown: 4, stepover: 3, feed: 800, plunge: 300, rpm: 8000, enabled: true, side: 'top' },
    { id: 'op2', type: 'drill', tool: 'T3', stepdown: 3, stepover: 0, feed: 800, plunge: 120, rpm: 4000, enabled: true, side: 'bottom' },
  ]
  d.drawing.views = [
    { id: 'v1', type: 'base', x: 0, y: 0, dims: true },
    { id: 'v2', type: 'top', x: 0, y: 0, dims: true },
    { id: 'v3', type: 'right', x: 0, y: 0, dims: true },
    { id: 'v5', type: 'bottom', x: 0, y: 0, dims: true },
    { id: 'v4', type: 'iso', x: 0, y: 0 },
  ]
  d.drawing.annotations = [{ id: 'n1', type: 'finish', x: 0, y: 0, text: 'Ra 1.6' }]
  d.drawing.title.part = 'L-Bracket 90°'
  return d
}
