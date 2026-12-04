import { useDoc } from '../../store/doc'
import { useUI } from '../../store/ui'
import { useAnim, camState } from '../../store/anim'
import { sceneBounds, HOME_DIR } from '../../components/viewport/CameraRig'
import type { V3 } from '../../kernel/vec'

let raf = 0
export function tweenExplode(to: number, ms = 1400) {
  cancelAnimationFrame(raf)
  const from = useAnim.getState().explode
  const t0 = performance.now()
  const step = (now: number) => {
    const u = Math.min(1, (now - t0) / ms)
    const e = u * u * (3 - 2 * u)
    useAnim.getState().set({ explode: from + (to - from) * e })
    if (u < 1) raf = requestAnimationFrame(step)
  }
  raf = requestAnimationFrame(step)
}

export const animActions = {
  autoExplode() {
    const doc = useDoc.getState().doc
    const parts = new Set<string>()
    for (const c of doc.components) parts.add(c.id)
    for (const b of useDoc.getState().build?.bodies ?? []) if (!doc.components.some((c) => c.bodyIds.includes(b.id))) parts.add(b.id)
    if (parts.size < 2) useUI.getState().notify('Only one component — use File ▸ Load Example Assembly to see a multi-part explode', 'info')
    const cur = useAnim.getState().explode
    tweenExplode(cur > 0.5 ? 0 : 1)
    if (cur <= 0.5) useUI.getState().requestView({ kind: 'fit', scale: 1.9 })
  },
  reset() {
    useAnim.getState().set({ time: 0, playing: false })
    tweenExplode(0, 600)
  },
  addKeyframe() {
    const an = useAnim.getState()
    useDoc.getState().commit('Add keyframe', (d) => {
      const existing = d.anim.keyframes.find((k) => Math.abs(k.t - an.time) < 0.05)
      const kf = { id: existing?.id ?? `k${d.counter++}`, t: an.time, position: camState.position, target: camState.target, explode: an.explode }
      if (existing) Object.assign(existing, kf)
      else d.anim.keyframes.push(kf)
      d.anim.keyframes.sort((a, b) => a.t - b.t)
    })
  },
  clearKeys() {
    useDoc.getState().commit('Clear keyframes', (d) => void (d.anim.keyframes = []))
  },
  demo() {
    const b = useDoc.getState().build
    const { center, radius } = sceneBounds(b)
    const D = useDoc.getState().doc.anim.duration
    const dist = (radius / Math.sin((35 * Math.PI) / 360)) * 1.1
    const at = (ang: number, elev: number, d: number): V3 => [center[0] + Math.cos(ang) * Math.cos(elev) * d, center[1] + Math.sin(ang) * Math.cos(elev) * d, center[2] + Math.sin(elev) * d]
    const base = Math.atan2(HOME_DIR[1], HOME_DIR[0])
    useDoc.getState().commit('Demo sequence', (d) => {
      d.anim.keyframes = [
        { id: `k${d.counter++}`, t: 0, position: at(base, 0.6, dist), target: center, explode: 0 },
        { id: `k${d.counter++}`, t: D * 0.35, position: at(base + 0.6, 0.55, dist * 1.35), target: center, explode: 1 },
        { id: `k${d.counter++}`, t: D * 0.7, position: at(base + 1.6, 0.4, dist * 1.35), target: center, explode: 1 },
        { id: `k${d.counter++}`, t: D, position: at(base + 2.2, 0.6, dist), target: center, explode: 0 },
      ]
    })
    useAnim.getState().set({ time: 0 })
    useUI.getState().notify('Demo camera + explode sequence created — press Play', 'ok')
  },
  toggle() {
    const a = useAnim.getState()
    const d = useDoc.getState().doc.anim
    a.set({ playing: !a.playing, time: a.time >= d.duration - 0.01 ? 0 : a.time })
  },
}
