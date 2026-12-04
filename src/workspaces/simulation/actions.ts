import { useDoc } from '../../store/doc'
import { useUI } from '../../store/ui'
import { useSim } from '../../store/sim'
import { runFEA } from './fea'
import { faceRefFromSel } from '../../lib/geom'
import { mul, norm } from '../../kernel/vec'

export const simActions = {
  pickFixed() {
    const ui = useUI.getState()
    ui.set({
      tool: null,
      pick: {
        mode: 'face',
        multi: true,
        label: 'Fixed Constraint — click faces to fix (Esc to finish)',
        onPick: (s) => {
          const r = faceRefFromSel(useDoc.getState().build, s)
          if (!r) return
          useDoc.getState().commit('Fixed constraint', (d) => void d.sim.fixed.push(r))
          useSim.getState().set({ result: null })
        },
      },
    })
  },
  pickLoad() {
    const ui = useUI.getState()
    ui.set({
      tool: null,
      pick: {
        mode: 'face',
        label: 'Force Load — click the loaded face',
        onPick: async (s) => {
          const r = faceRefFromSel(useDoc.getState().build, s)
          if (!r) return
          useUI.getState().set({ pick: null })
          const def = mul(norm(r.normal), -500)
          const v = await useUI.getState().ask('Force vector Fx, Fy, Fz (N)', def.map((x) => +x.toFixed(2)).join(', '), 'Default: 500 N pressing into the face')
          if (!v) return
          const F = v.split(',').map((x) => Number(x.trim()))
          if (F.length !== 3 || F.some((x) => Number.isNaN(x))) return useUI.getState().notify('Enter three numbers', 'error')
          useDoc.getState().commit('Force load', (d) => void d.sim.loads.push({ face: r, force: F as [number, number, number] }))
          useSim.getState().set({ result: null })
        },
      },
    })
  },
  clear() {
    useDoc.getState().commit('Clear simulation setup', (d) => {
      d.sim.fixed = []
      d.sim.loads = []
    })
    useSim.getState().set({ result: null })
  },
  clearResults() {
    useSim.getState().set({ result: null })
  },
  toggleDeform() {
    const s = useSim.getState()
    s.set({ showDeform: !s.showDeform })
  },
  async run() {
    const st = useDoc.getState()
    const sim = useSim.getState()
    if (sim.running) return
    useUI.getState().set({ pick: null })
    sim.set({ running: true, progress: 0.02, result: null })
    try {
      await new Promise((r) => setTimeout(r, 30))
      const res = await runFEA(st.build?.bodies ?? [], st.doc.sim, (p) => useSim.getState().set({ progress: p }))
      let size = 1
      for (const b of st.build?.bodies ?? []) size = Math.max(size, Math.hypot(b.max[0] - b.min[0], b.max[1] - b.min[1], b.max[2] - b.min[2]))
      useSim.getState().set({ result: res, running: false, progress: 1, deformScale: res.maxDisp > 0 ? Math.min(2000, (0.04 * size) / res.maxDisp) : 1, showDeform: true })
      useUI.getState().notify(`Solved ${res.nElem} elements in ${(res.ms / 1000).toFixed(1)} s`, 'ok')
    } catch (e) {
      useSim.getState().set({ running: false })
      useUI.getState().notify(`Simulation: ${(e as Error).message}`, 'error')
    }
  },
}
