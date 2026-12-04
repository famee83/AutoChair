import { initKernel } from '../src/kernel/manifold'
const M = await initKernel()
const c = M.Manifold.cube([20,30,10], false)
const a = c.trimByPlane([0,1,0], 10)
console.log('trim keep +y of y=10:', a.boundingBox().min, a.boundingBox().max)
const b = c.rotate([90,0,0])
console.log(b.boundingBox().min, b.boundingBox().max)
const cs = c.slice(5)
console.log(cs.area(), cs.toPolygons())
