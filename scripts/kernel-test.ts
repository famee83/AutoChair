import { initKernel } from '../src/kernel/manifold'
import { bracketDoc } from '../src/kernel/defaultDoc'
import { rebuild } from '../src/kernel/features'

await initKernel()
const t = performance.now()
const d = bracketDoc()
const r = rebuild(d)
console.log('bracket build ms', performance.now() - t, 'rebuild ms', r.ms)
console.log('status', JSON.stringify(r.status))
for (const b of r.bodies) {
  console.log(b.name, 'vol', b.volume.toFixed(2), 'area', b.area.toFixed(2), 'min', b.min, 'max', b.max, 'tris', b.mesh.indices.length / 3)
  console.log('groups', b.analysis.groups.length, 'edges', b.analysis.edges.length, 'holes', JSON.stringify(b.analysis.holes.map(h => ({r: h.radius, d: h.depth, c: h.center.map(x=>+x.toFixed(2)), s: h.start.map(x=>+x.toFixed(2)), a: h.axis.map(x=>+x.toFixed(2)), thr: h.through}))))
  console.log('groups kinds', b.analysis.groups.map(g => g.kind[0] + g.tris.length).join(' '))
}
console.log('mass g', r.bodies[0].volume / 1000 * 2.7)
console.log('sketch', r.sketches.sketch1.dof, r.sketches.sketch1.ok, r.sketches.sketch1.loops.length)
d.params[0].expr = '55'
const r2 = rebuild(d)
console.log('LegA=55 status', JSON.stringify(r2.status), 'max', r2.bodies[0].max, 'vol', r2.bodies[0].volume.toFixed(1))
