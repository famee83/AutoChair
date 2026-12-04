import { initKernel } from '../src/kernel/manifold'
import { bracketDoc } from '../src/kernel/defaultDoc'
import { rebuild } from '../src/kernel/features'
import { generateCam } from '../src/workspaces/manufacture/cam'
await initKernel()
const d = bracketDoc()
const r = rebuild(d)
for (const dialect of ['fanuc', 'grbl'] as const) {
  d.cam.dialect = dialect
  const t = performance.now()
  const res = generateCam(r.bodies, d)
  console.log(dialect, 'ms', (performance.now() - t).toFixed(0), 'ops', res.ops.map(o => `${o.opType}:${o.moves.length}:${o.warnings.join('|')}`).join(' '), 'len', res.length.toFixed(0), 'time', res.timeMin.toFixed(1))
  console.log(res.gcode.split('\n').slice(0, 30).join('\n'))
  console.log('...', res.gcode.split('\n').length, 'lines')
}
