import { initKernel, getM } from '../src/kernel/manifold'
import { manifoldFromMesh } from '../src/kernel/features'
const M = await initKernel()
const c = M.Manifold.cube([20,30,10], false)
const mesh = c.getMesh()
console.log(mesh.numProp, mesh.vertProperties.length, mesh.triVerts.length)
const pos:any[] = []
for (let i=0;i<mesh.vertProperties.length;i+=mesh.numProp) pos.push([mesh.vertProperties[i],mesh.vertProperties[i+1],mesh.vertProperties[i+2]])
console.log(pos.length)
const m = manifoldFromMesh(M, pos, Array.from({length: mesh.triVerts.length/3}, (_,i)=>[mesh.triVerts[i*3],mesh.triVerts[i*3+1],mesh.triVerts[i*3+2]] as any))
console.log(m.status(), m.volume())
