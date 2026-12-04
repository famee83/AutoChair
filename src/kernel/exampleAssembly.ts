import { bracketDoc } from './defaultDoc'
import type { Doc, Feature } from './types'

/** Bracket + base plate + two M4 screws, grouped as components so the Animation workspace can explode it. */
export function assemblyDoc(): Doc {
  const d = bracketDoc()
  d.name = 'L-Bracket Assembly'
  d.drawing.title.part = 'L-Bracket Assembly'
  const plane = (z: number) => ({ origin: [0, 0, z] as [number, number, number], x: [1, 0, 0] as [number, number, number], n: [0, 0, 1] as [number, number, number] })
  const fs: Feature[] = [
    { id: 'plate', name: 'Base Plate', kind: 'primitive', shape: 'box', plane: plane(-8), cx: '22', cy: '22', a: '70', b: '70', c: '8', op: 'newbody' },
    { id: 'plateHole1', name: 'Plate Hole 1', kind: 'hole', holeType: 'simple', points: [['HoleDist', 'HoleOff', '0']], dir: [0, 0, -1], diameter: 'HoleDia', depth: '8', through: true, cboreDia: '8', cboreDepth: '3', csinkDia: '8', csinkAngle: '90', target: 'plate' },
    { id: 'plateHole2', name: 'Plate Hole 2', kind: 'hole', holeType: 'simple', points: [['HoleOff', 'HoleDist', '0']], dir: [0, 0, -1], diameter: 'HoleDia', depth: '8', through: true, cboreDia: '8', cboreDepth: '3', csinkDia: '8', csinkAngle: '90', target: 'plate' },
  ]
  const pos: [string, string][] = [['HoleDist', 'HoleOff'], ['HoleOff', 'HoleDist']]
  pos.forEach(([x, y], i) => {
    const id = `screw${i + 1}`
    fs.push({ id, name: `Screw ${i + 1} Shank`, kind: 'primitive', shape: 'cylinder', plane: plane(-8), cx: x, cy: y, a: 'HoleDia - 0.3', b: '14', c: '0', op: 'newbody' })
    fs.push({ id: `${id}Head`, name: `Screw ${i + 1} Head`, kind: 'primitive', shape: 'cylinder', plane: plane(-10.5), cx: x, cy: y, a: '7', b: '2.5', c: '0', op: 'join', target: id })
  })
  d.features.push(...fs)
  d.rollback = d.features.length
  d.counter = 100
  d.bodies['plate'] = { name: 'Base Plate', material: 'steel', appearance: 'anod-black' }
  d.bodies['screw1'] = { name: 'Screw M4 #1', material: 'steel', appearance: 'stainless' }
  d.bodies['screw2'] = { name: 'Screw M4 #2', material: 'steel', appearance: 'stainless' }
  d.components = [
    { id: 'comp1', name: 'L-Bracket', bodyIds: ['extrude1'], visible: true, explode: [0, 0, 45] },
    { id: 'comp2', name: 'Base Plate', bodyIds: ['plate'], visible: true },
    { id: 'comp3', name: 'Screw M4 #1', bodyIds: ['screw1'], visible: true, explode: [0, 0, -38] },
    { id: 'comp4', name: 'Screw M4 #2', bodyIds: ['screw2'], visible: true, explode: [0, 0, -38] },
  ]
  d.joints = [
    { id: 'j1', name: 'Rigid 1', type: 'rigid', a: 'comp1', b: 'comp2', origin: [25, 7.5, 0], axis: [0, 0, 1] },
    { id: 'j2', name: 'Rigid 2', type: 'rigid', a: 'comp3', b: 'comp1', origin: [25, 7.5, -8], axis: [0, 0, 1] },
  ]
  d.anim.explode = 0
  return d
}
