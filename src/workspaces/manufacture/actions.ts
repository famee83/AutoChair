import { useDoc } from '../../store/doc'
import { useUI } from '../../store/ui'
import { useCam } from '../../store/cam'
import { generateCam, postProcess } from './cam'
import { downloadText } from '../../lib/files'
import type { CamOp } from '../../kernel/types'

export const camActions = {
  focusSetup() {
    useUI.getState().notify('Stock, tools and post settings are in the Manufacture panel on the right', 'info')
  },
  flip() {
    useDoc.getState().commit('Flip setup', (d) => void (d.cam.side = d.cam.side === 'top' ? 'bottom' : 'top'))
    useUI.getState().notify(`New operations will machine the ${useDoc.getState().doc.cam.side} side (part flipped about X for the bottom setup)`, 'info')
  },
  addOp(type: CamOp['type']) {
    const st = useDoc.getState()
    let side: 'top' | 'bottom' = st.doc.cam.side
    if (type === 'drill') {
      const holes = st.build?.bodies.flatMap((b) => b.analysis.holes) ?? []
      if (holes.length) side = holes.some((h) => h.axis[2] < -0.9) ? 'top' : 'bottom'
    }
    st.commit('Add operation', (d) => {
      d.cam.ops.push({
        id: `op${d.counter++}`,
        type,
        tool: type === 'drill' ? 'T3' : 'T1',
        stepdown: type === 'drill' ? 3 : 4,
        stepover: 3,
        feed: type === 'drill' ? 150 : 800,
        plunge: type === 'drill' ? 120 : 300,
        rpm: type === 'drill' ? 4000 : 8000,
        enabled: true,
        side,
      })
    })
    useCam.getState().set({ result: null })
  },
  generate() {
    const { build, doc } = useDoc.getState()
    if (!build) return
    try {
      const t = performance.now()
      const res = generateCam(build.bodies, doc)
      useCam.getState().set({ result: res, playhead: 0, playing: false })
      const warn = res.ops.flatMap((o) => o.warnings)
      useUI.getState().notify(`Toolpaths generated (${res.ops.length} ops, ${(performance.now() - t).toFixed(0)} ms)${warn.length ? ' – ' + warn[0] : ''}`, warn.length ? 'info' : 'ok')
    } catch (e) {
      useUI.getState().notify(`CAM: ${(e as Error).message}`, 'error')
    }
  },
  simulate() {
    if (!useCam.getState().result) camActions.generate()
    const r = useCam.getState().result
    if (!r) return
    useCam.getState().set({ playing: !useCam.getState().playing, playhead: useCam.getState().playhead >= 0.999 ? 0 : useCam.getState().playhead })
  },
  postProcess() {
    if (!useCam.getState().result) camActions.generate()
    const r = useCam.getState().result
    if (!r) return
    const doc = useDoc.getState().doc
    const code = postProcess(r, doc)
    useCam.getState().set({ result: { ...r, gcode: code } })
    downloadText(`${doc.name.replace(/[^\w.-]+/g, '_')}.nc`, code)
    useUI.getState().notify(`Exported ${code.split('\n').length} lines of ${doc.cam.dialect === 'fanuc' ? 'Fanuc' : 'GRBL'} G-code`, 'ok')
  },
}
