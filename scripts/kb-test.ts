import { initKernel } from '../src/kernel/manifold'
import { keyboardDoc } from '../src/kernel/exampleKeyboard'
import { rebuild } from '../src/kernel/features'
await initKernel()
const d = keyboardDoc()
const r = rebuild(d)
console.log('ms', r.ms.toFixed(0), JSON.stringify(Object.entries(r.status).filter(([,v]) => !v.ok)))
console.log('sketch1 dof', r.sketches.sketch1.dof, r.sketches.sketch1.ok, 'loops keys', r.sketches.sketch2.loops.length)
for (const b of r.bodies) console.log(b.name, b.volume.toFixed(0), b.min.map(x=>+x.toFixed(1)), b.max.map(x=>+x.toFixed(1)), 'tris', b.mesh.indices.length/3)
