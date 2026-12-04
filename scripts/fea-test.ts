import { initKernel } from '../src/kernel/manifold'
import { bracketDoc } from '../src/kernel/defaultDoc'
import { rebuild } from '../src/kernel/features'
import { runFEA } from '../src/workspaces/simulation/fea'
await initKernel()
const d = bracketDoc()
const r = rebuild(d)
for (const res of [16, 24, 36]) {
  const t = performance.now()
  const out = await runFEA(r.bodies, { ...d.sim, resolution: res }, () => {})
  console.log(res, 'elems', out.nElem, 'maxVM', out.maxVM.toFixed(1), 'disp', out.maxDisp.toFixed(4), 'SF', out.safety.toFixed(2), 'ms', (performance.now() - t).toFixed(0))
}
