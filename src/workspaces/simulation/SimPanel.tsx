import { useEffect } from 'react'
import { Trash2 } from 'lucide-react'
import { useDoc } from '../../store/doc'
import { useSim } from '../../store/sim'
import { findFace } from '../../kernel/features'
import { getMaterial, MATERIALS } from '../../kernel/materials'
import { Panel, KV } from '../../components/ui/DesignPanels'
import { simActions } from './actions'
import { heat } from '../../lib/simView'

export function SimPanel() {
  const doc = useDoc((s) => s.doc)
  const build = useDoc((s) => s.build)
  const sim = useSim()
  // highlight constraint / load faces in the viewport
  useEffect(() => {
    const anal = (build?.bodies ?? []).map((b) => ({ id: b.id, analysis: b.analysis }))
    const hl: { s: { k: 'face'; body: string; group: number }; color: string }[] = []
    for (const f of doc.sim.fixed) {
      const h = findFace(anal, f)
      if (h) hl.push({ s: { k: 'face', body: h.bodyId, group: h.group }, color: '#2f7bff' })
    }
    for (const l of doc.sim.loads) {
      const h = findFace(anal, l.face)
      if (h) hl.push({ s: { k: 'face', body: h.bodyId, group: h.group }, color: '#ff4d4f' })
    }
    useSim.getState().set({ highlight: hl })
    return () => useSim.getState().set({ highlight: [] })
  }, [doc.sim, build])
  const body = build?.bodies[0]
  const mat = getMaterial(doc.sim.material ?? body?.material ?? 'al6061')
  const r = sim.result
  const setLoad = (i: number, c: number, v: number) => useDoc.getState().commit('Edit load', (d) => void (d.sim.loads[i].force![c] = v))
  return (
    <>
      <Panel title="Study: Static Stress">
        <div className="mb-1 flex items-center gap-1">
          <span className="text-slate-500">Material</span>
          <select className="ml-auto rounded border border-slate-300 px-1 py-0.5" value={mat.id} onChange={(e) => useDoc.getState().commit('Sim material', (d) => void (d.sim.material = e.target.value))}>
            {MATERIALS.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}
              </option>
            ))}
          </select>
        </div>
        <KV k="Yield strength" v={`${mat.yieldMPa} MPa`} />
        <KV k="Young's modulus" v={`${(mat.E / 1000).toFixed(1)} GPa`} />
        <div className="mt-1 flex items-center gap-1">
          <span className="text-slate-500">Mesh</span>
          <select className="ml-auto rounded border border-slate-300 px-1 py-0.5" value={doc.sim.resolution < 8 ? 24 : doc.sim.resolution} onChange={(e) => useDoc.getState().commit('Sim mesh', (d) => void (d.sim.resolution = Number(e.target.value)))}>
            <option value={16}>Coarse (16)</option>
            <option value={24}>Medium (24)</option>
            <option value={36}>Fine (36)</option>
          </select>
        </div>
      </Panel>
      <Panel title="Constraints & Loads">
        {doc.sim.fixed.map((f, i) => (
          <div key={'f' + i} className="flex items-center gap-1 py-0.5">
            <span className="rounded bg-blue-100 px-1.5 text-[10px] font-semibold text-blue-700">FIXED</span>
            <span className="flex-1 text-[11px] text-slate-500">face @ {f.point.map((x) => x.toFixed(0)).join(',')}</span>
            <button className="text-slate-400 hover:text-rose-600" onClick={() => useDoc.getState().commit('Remove constraint', (d) => void d.sim.fixed.splice(i, 1))}>
              <Trash2 size={12} />
            </button>
          </div>
        ))}
        {doc.sim.loads.map((l, i) => (
          <div key={'l' + i} className="py-0.5">
            <div className="flex items-center gap-1">
              <span className="rounded bg-rose-100 px-1.5 text-[10px] font-semibold text-rose-700">FORCE</span>
              <span className="flex-1 text-[11px] text-slate-500">|F| = {Math.hypot(...(l.force ?? [0, 0, 0])).toFixed(0)} N</span>
              <button className="text-slate-400 hover:text-rose-600" onClick={() => useDoc.getState().commit('Remove load', (d) => void d.sim.loads.splice(i, 1))}>
                <Trash2 size={12} />
              </button>
            </div>
            <div className="mt-0.5 grid grid-cols-3 gap-1">
              {[0, 1, 2].map((c) => (
                <input key={c} type="number" className="w-full rounded border border-slate-300 px-1 py-0.5 text-[11px]" value={l.force?.[c] ?? 0} title={'FXYZ'[c + 1] + ' (N)'} onChange={(e) => setLoad(i, c, Number(e.target.value))} />
              ))}
            </div>
          </div>
        ))}
        {!doc.sim.fixed.length && !doc.sim.loads.length && <div className="text-slate-400">Use Fixed Constraint and Force Load in the ribbon, then click faces.</div>}
        <button disabled={sim.running} className="mt-2 w-full rounded bg-emerald-600 py-1.5 font-medium text-white hover:bg-emerald-700 disabled:opacity-50" onClick={() => void simActions.run()}>
          {sim.running ? `Solving… ${(sim.progress * 100).toFixed(0)}%` : 'Solve'}
        </button>
      </Panel>
      {r && (
        <Panel title="Results">
          <KV k="Max von Mises" v={`${r.maxVM.toFixed(1)} MPa`} />
          <KV k="Max displacement" v={`${r.maxDisp.toFixed(4)} mm`} />
          <KV k="Safety factor" v={<span className={r.safety < 1.5 ? 'font-bold text-rose-600' : r.safety < 2.5 ? 'font-bold text-amber-600' : 'font-bold text-emerald-600'}>{r.safety > 99 ? '>99' : r.safety.toFixed(2)}</span>} />
          <KV k="Elements" v={`${r.nElem} (h=${r.h.toFixed(2)} mm)`} />
          <div className="mt-2 h-3 w-full rounded" style={{ background: `linear-gradient(90deg, ${[0, 0.25, 0.5, 0.75, 1].map((t) => `rgb(${heat(t).map((c) => Math.round(c * 255)).join(',')})`).join(',')})` }} />
          <div className="flex justify-between text-[10px] text-slate-500">
            <span>0</span>
            <span>{(r.maxVM / 2).toFixed(0)}</span>
            <span>{r.maxVM.toFixed(0)} MPa</span>
          </div>
          <label className="mt-2 flex items-center gap-2">
            <input type="checkbox" checked={sim.showDeform} onChange={(e) => sim.set({ showDeform: e.target.checked })} /> Show deformation
          </label>
          {sim.showDeform && (
            <>
              <div className="mt-1 flex justify-between text-slate-500">
                <span>Exaggeration</span>
                <span>{sim.deformScale.toFixed(0)}×</span>
              </div>
              <input type="range" className="w-full" min={1} max={Math.max(100, sim.deformScale * 3)} value={sim.deformScale} onChange={(e) => sim.set({ deformScale: Number(e.target.value) })} />
            </>
          )}
          <div className="mt-1 text-[10px] text-slate-400">Linear-elastic voxel hex8 FEM — fast preview, not a certified result.</div>
        </Panel>
      )}
    </>
  )
}
