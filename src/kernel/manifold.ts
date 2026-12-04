import Module from 'manifold-3d'
import type { ManifoldToplevel } from 'manifold-3d'

let M: ManifoldToplevel | null = null
let pending: Promise<ManifoldToplevel> | null = null

export function initKernel(wasmUrl?: string): Promise<ManifoldToplevel> {
  if (M) return Promise.resolve(M)
  if (!pending) {
    pending = (async () => {
      const mod = await (Module as unknown as (o?: object) => Promise<ManifoldToplevel>)(
        wasmUrl ? { locateFile: () => wasmUrl } : undefined,
      )
      mod.setup()
      M = mod
      return mod
    })()
  }
  return pending
}

export function getM(): ManifoldToplevel {
  if (!M) throw new Error('Kernel not initialised')
  return M
}

export const kernelReady = () => M !== null
