import { emptyDoc } from './defaultDoc'
import type { Doc, Feature, PlaneDef, Sketch } from './types'

const YZ: PlaneDef = { origin: [0, 0, 0], x: [0, 1, 0], n: [1, 0, 0] }
const XY: PlaneDef = { origin: [0, 0, 0], x: [1, 0, 0], n: [0, 0, 1] }

function circleSketch(id: string, name: string, x: number, radius: number, diameter?: string): Sketch {
  return {
    id,
    name,
    plane: { ...YZ, origin: [x, 0, 0] },
    points: { c: { x: 0, y: 0 }, p: { x: radius, y: 0 } },
    entities: [{ id: `${id}_circle`, type: 'circle', c: 'c', p: 'p' }],
    constraints: diameter ? [{ id: `${id}_diameter`, type: 'diameter', refs: [`${id}_circle`], value: diameter }] : [],
  }
}

function splineSketch(id: string, name: string, plane: PlaneDef, coords: [number, number][], closed: boolean): Sketch {
  const points: Sketch['points'] = {}
  const ids = coords.map(([x, y], i) => {
    const pointId = `p${i}`
    points[pointId] = { x, y }
    return pointId
  })
  return {
    id,
    name,
    plane,
    points,
    entities: [{ id: `${id}_spline`, type: 'spline', pts: ids, closed }],
    constraints: [],
  }
}

function polygonSketch(id: string, name: string, plane: PlaneDef, coords: [number, number][]): Sketch {
  const points: Sketch['points'] = {}
  const ids = coords.map(([x, y], i) => {
    const pointId = `p${i}`
    points[pointId] = { x, y }
    return pointId
  })
  return {
    id,
    name,
    plane,
    points,
    entities: ids.map((a, i) => ({ id: `${id}_edge${i}`, type: 'line', a, b: ids[(i + 1) % ids.length] })),
    constraints: [],
  }
}

/** Cream two-blade USB desk fan with a flexible S-neck and a Type-A connector. */
export function usbFanDoc(): Doc {
  const d = emptyDoc('USB Mini Fan')
  d.params = [
    { name: 'TotalLength', expr: '149', comment: 'Approximate overall length' },
    { name: 'NeckLength', expr: '105', comment: 'Flexible neck centreline length' },
    { name: 'NeckDia', expr: '9', comment: 'Flexible neck diameter' },
    { name: 'BladeSpan', expr: '46', comment: 'Tip-to-tip propeller span' },
    { name: 'BladeThickness', expr: '2', comment: 'Propeller blade thickness' },
    { name: 'HubDia', expr: '10', comment: 'Motor hub diameter' },
    { name: 'BaseDia', expr: '16', comment: 'Flared connector base diameter' },
    { name: 'PlugW', expr: '12', comment: 'USB Type-A shell width' },
    { name: 'PlugH', expr: '4.5', comment: 'USB Type-A shell height' },
    { name: 'PlugL', expr: 'TotalLength - 135', comment: 'USB Type-A shell length' },
  ]

  const feature: Feature[] = []
  const addSketch = (sk: Sketch) => {
    d.sketches[sk.id] = sk
    feature.push({ id: `f_${sk.id}`, name: sk.name, kind: 'sketch', sketchId: sk.id })
  }

  const hubProfiles = [
    circleSketch('hubRear', 'Hub rear cap', -5, 3.7),
    circleSketch('hubShoulder', 'Hub shoulder', -3.5, 5, 'HubDia'),
    circleSketch('hubBody', 'Hub body', 8, 5),
    circleSketch('hubFront', 'Hub front shoulder', 15, 3.8),
  ]
  hubProfiles.forEach(addSketch)
  feature.push({ id: 'hub', name: 'Motor Hub Cap', kind: 'loft', sketchIds: hubProfiles.map((s) => s.id), op: 'newbody' })

  const bladePlane: PlaneDef = { origin: [-1, 0, 0], x: [0, 1, 0], n: [0.9962, 0, -0.0872] }
  const blade = splineSketch(
    'bladeProfile',
    'Curved Paddle Blade',
    bladePlane,
    [
      [4.1, -1.7],
      [7.4, -4.4],
      [12.5, -5.5],
      [18, -4.9],
      [23, -3.1],
      [22, -1.2],
      [18.5, 0.9],
      [13.5, 2.8],
      [8.8, 3.5],
      [5, 2.2],
    ],
    true,
  )
  blade.points.axis = { x: 0, y: 0 }
  blade.constraints = [
    { id: 'bladeAxis', type: 'fix', refs: ['axis'] },
    { id: 'bladeSpan', type: 'hdistance', refs: ['axis', 'p4'], value: 'BladeSpan/2' },
  ]
  addSketch(blade)
  feature.push(
    { id: 'bladeA', name: 'Paddle Blade A', kind: 'extrude', sketchId: blade.id, distance: 'BladeThickness', distance2: '0', direction: 'one', op: 'newbody', taper: '0' },
    { id: 'bladeB', name: 'Opposite Paddle Blade', kind: 'mirror', body: 'bladeA', plane: { origin: [0, 0, 0], x: [1, 0, 0], n: [0, 1, 0] } },
  )

  const neckProfile = circleSketch('neckProfile', 'Neck circular profile', 15, 4.5, 'NeckDia')
  const neckPath = splineSketch(
    'neckPath',
    'S-curved neck path',
    XY,
    [[15, 0], [29, 4], [44, 6], [59, 5], [74, 0], [88, -4], [102, -5], [115, 0]],
    false,
  )
  neckPath.constraints = [
    { id: 'neckStart', type: 'fix', refs: ['p0'] },
    { id: 'neckLength', type: 'hdistance', refs: ['p0', 'p7'], value: 'NeckLength - 5' },
    { id: 'neckLevel', type: 'vdistance', refs: ['p0', 'p7'], value: '0' },
  ]
  addSketch(neckProfile)
  addSketch(neckPath)
  feature.push({ id: 'neck', name: 'Flexible Gooseneck', kind: 'sweep', profileId: neckProfile.id, pathId: neckPath.id, op: 'newbody' })

  const baseProfiles = [
    circleSketch('baseNeck', 'Base neck transition', 112, 4.6),
    circleSketch('baseFlare1', 'Base flare lower', 117, 6),
    circleSketch('baseFlare2', 'Base flare maximum', 123, 8, 'BaseDia'),
    circleSketch('basePlugEnd', 'Base connector end', 132, 7.2),
  ]
  baseProfiles.forEach(addSketch)
  feature.push({ id: 'base', name: 'Flared Connector Base', kind: 'loft', sketchIds: baseProfiles.map((s) => s.id), op: 'newbody' })

  const plugPlane = (x: number): PlaneDef => ({ ...YZ, origin: [x, 0, 0] })
  const halfW = 6
  const halfH = 2.25
  const bevel = 0.65
  const shellSketch = polygonSketch('plugShellProfile', 'USB metal shell profile', plugPlane(130), [
    [-halfW + bevel, -halfH], [halfW - bevel, -halfH], [halfW, -halfH + bevel], [halfW, halfH - bevel],
    [halfW - bevel, halfH], [-halfW + bevel, halfH], [-halfW, halfH - bevel], [-halfW, -halfH + bevel],
  ])
  shellSketch.constraints = [
    { id: 'plugWidth', type: 'hdistance', refs: ['p6', 'p2'], value: 'PlugW' },
    { id: 'plugHeight', type: 'vdistance', refs: ['p0', 'p4'], value: 'PlugH' },
  ]
  addSketch(shellSketch)
  feature.push({ id: 'usbShell', name: 'USB Type-A Metal Shell', kind: 'extrude', sketchId: shellSketch.id, distance: 'PlugL', distance2: '0', direction: 'one', op: 'newbody', taper: '0' })

  const cavitySketch = polygonSketch('plugCavityProfile', 'USB tongue cavity profile', plugPlane(135), [
    [-4.45, -1.15], [4.45, -1.15], [4.45, 1.15], [-4.45, 1.15],
  ])
  addSketch(cavitySketch)
  feature.push({ id: 'usbCavity', name: 'Open Shell for Tongue', kind: 'extrude', sketchId: cavitySketch.id, distance: 'PlugL - 5', distance2: '0', direction: 'one', op: 'cut', taper: '0', target: 'usbShell' })

  const tongueSketch = polygonSketch('plugTongueProfile', 'Dark USB insert profile', plugPlane(135.05), [
    [-4.05, -0.78], [4.05, -0.78], [4.05, 0.78], [-4.05, 0.78],
  ])
  addSketch(tongueSketch)
  feature.push({ id: 'usbTongue', name: 'Dark USB Tongue', kind: 'extrude', sketchId: tongueSketch.id, distance: 'PlugL - 5.1', distance2: '0', direction: 'one', op: 'newbody', taper: '0' })

  d.features = feature
  d.rollback = feature.length
  d.bodies = {
    hub: { name: 'Motor Hub', material: 'abs', appearance: 'abs-white', color: '#eee5d2' },
    bladeA: { name: 'Propeller Blade A', material: 'abs', appearance: 'abs-white', color: '#eee5d2' },
    bladeB: { name: 'Propeller Blade B', material: 'abs', appearance: 'abs-white', color: '#eee5d2' },
    neck: { name: 'Flexible Neck', material: 'abs', appearance: 'abs-white', color: '#eee5d2' },
    base: { name: 'Flared Base', material: 'abs', appearance: 'abs-white', color: '#eee5d2' },
    usbShell: { name: 'USB Type-A Shell', material: 'ss304', appearance: 'stainless' },
    usbTongue: { name: 'USB Tongue', material: 'abs', appearance: 'abs' },
  }
  d.components = [
    { id: 'compPropeller', name: 'Propeller', bodyIds: ['hub', 'bladeA', 'bladeB'], visible: true, explode: [-20, 0, 0] },
    { id: 'compNeck', name: 'Flexible Neck', bodyIds: ['neck'], visible: true, explode: [0, 0, 0] },
    { id: 'compBase', name: 'Flared Base', bodyIds: ['base'], visible: true, explode: [8, 0, 0] },
    { id: 'compPlug', name: 'USB Plug', bodyIds: ['usbShell', 'usbTongue'], visible: true, explode: [20, 0, 0] },
  ]
  d.drawing.sheet = 'A4'
  d.drawing.title.part = 'USB Mini Fan'
  d.drawing.title.material = 'Cream ABS / Stainless Steel'
  d.drawing.views = [
    { id: 'v1', type: 'base', x: 0, y: 0, dims: true },
    { id: 'v2', type: 'top', x: 0, y: 0, dims: true },
    { id: 'v3', type: 'right', x: 0, y: 0, dims: true },
    { id: 'v4', type: 'iso', x: 0, y: 0 },
  ]
  d.scene.env = 'studio'
  return d
}
