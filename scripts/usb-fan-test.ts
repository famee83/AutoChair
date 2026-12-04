import { initKernel } from '../src/kernel/manifold'
import { rebuild } from '../src/kernel/features'
import { usbFanDoc } from '../src/kernel/exampleUsbFan'

await initKernel()
const doc = usbFanDoc()
const result = rebuild(doc)
const failed = Object.entries(result.status).filter(([, status]) => !status.ok)
console.log('failed features', JSON.stringify(failed.map(([id, status]) => ({ id, error: status.error }))))
for (const body of result.bodies) {
  console.log(
    body.name,
    'volume', body.volume.toFixed(2),
    'bbox', body.min.map((x) => +x.toFixed(2)), body.max.map((x) => +x.toFixed(2)),
  )
}
if (failed.length || result.bodies.length === 0 || result.bodies.some((body) => body.volume <= 0)) {
  throw new Error('USB Mini Fan rebuild must have all features successful and non-empty bodies')
}
