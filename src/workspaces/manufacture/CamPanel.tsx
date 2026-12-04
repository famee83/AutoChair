import { Pause, Play, Trash2 } from 'lucide-react'
import { useDoc } from '../../store/doc'
import { useCam } from '../../store/cam'
import { Panel, KV } from '../../components/ui/DesignPanels'
import { camActions } from './actions'

const N = ({ label, value, onChange, step = 1 }: { label: string; value: number; onChange: (v: number) => void; step?: number }) => (
  <label className="grid grid-cols-[88px_1fr] items-center gap-1 py-[2px]">
    <span className="text-slate-500">{label}</span>
    <input type="number" step={step} className="rounded border border-slate-300 px-1.5 py-0.5 text-[12px]" value={value} onChange={(e) => onChange(Number(e.target.value))} />
  </label>
)

export function CamPanel() {
  const cam = useDoc((s) => s.doc.cam)
  const cs = useCam()
  const res = cs.result
  const set = (fn: (c: typeof cam) => void) => {
    useDoc.getState().commit('CAM setting', (d) => fn(d.cam))
    useCam.getState().set({ result: null, playing: false })
  }
  return (
    <>
      <Panel title="Setup / Stock">
        <N label="Stock margin (mm)" value={cam.stockMargin} onChange={(v) => set((c) => void (c.stockMargin = v))} step={0.5} />
        <N label="Stock above part" value={cam.stockTop} onChange={(v) => set((c) => void (c.stockTop = v))} step={0.5} />
        <N label="Safe Z (mm)" value={cam.safeZ} onChange={(v) => set((c) => void (c.safeZ = v))} />
        <div className="grid grid-cols-[88px_1fr] items-center gap-1 py-[2px]">
          <span className="text-slate-500">Post processor</span>
          <select className="rounded border border-slate-300 px-1 py-0.5" value={cam.dialect} onChange={(e) => set((c) => void (c.dialect = e.target.value as 'fanuc' | 'grbl'))}>
            <option value="fanuc">Fanuc (G83 cycles)</option>
            <option value="grbl">GRBL (expanded)</option>
          </select>
        </div>
        <div className="mt-1 text-[10px] text-slate-400">WCS at stock lower-left, Z0 on stock top. Bottom setup flips the part about the X axis.</div>
      </Panel>
      <Panel title="Tool Library">
        {cam.tools.map((t, i) => (
          <div key={t.id} className="mb-1 grid grid-cols-[28px_1fr_58px] items-center gap-1">
            <span className="rounded bg-slate-200 px-1 text-center text-[10px] font-semibold">{t.id}</span>
            <span className="truncate text-[11px]">{t.name}</span>
            <input type="number" step={0.5} className="rounded border border-slate-300 px-1 py-0.5 text-[11px]" value={t.dia} title="Diameter (mm)" onChange={(e) => set((c) => void (c.tools[i].dia = Number(e.target.value)))} />
          </div>
        ))}
      </Panel>
      <Panel title={`Operations (${cam.ops.length})`}>
        {cam.ops.map((o, i) => (
          <div key={o.id} className="mb-2 rounded border border-slate-200 bg-white p-1.5">
            <div className="flex items-center gap-1">
              <input type="checkbox" checked={o.enabled} onChange={(e) => set((c) => void (c.ops[i].enabled = e.target.checked))} />
              <span className="flex-1 text-[12px] font-semibold capitalize">{i + 1}. {o.type === 'drill' ? 'Drilling' : o.type === 'pocket' ? '2D Pocket' : '2D Contour'}</span>
              <button className="text-slate-400 hover:text-rose-600" onClick={() => set((c) => void c.ops.splice(i, 1))}>
                <Trash2 size={12} />
              </button>
            </div>
            <div className="mt-1 grid grid-cols-2 gap-1">
              <select className="rounded border border-slate-300 px-1 py-0.5 text-[11px]" value={o.tool} onChange={(e) => set((c) => void (c.ops[i].tool = e.target.value))}>
                {cam.tools.filter((t) => (o.type === 'drill' ? t.type === 'drill' : t.type === 'flat')).map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.id} Ø{t.dia}
                  </option>
                ))}
              </select>
              <select className="rounded border border-slate-300 px-1 py-0.5 text-[11px]" value={o.side ?? cam.side} onChange={(e) => set((c) => void (c.ops[i].side = e.target.value as 'top' | 'bottom'))}>
                <option value="top">Top setup</option>
                <option value="bottom">Bottom setup (flip)</option>
              </select>
              <label className="text-[10px] text-slate-500">
                Feed
                <input type="number" className="w-full rounded border border-slate-300 px-1 py-0.5 text-[11px]" value={o.feed} onChange={(e) => set((c) => void (c.ops[i].feed = Number(e.target.value)))} />
              </label>
              <label className="text-[10px] text-slate-500">
                Plunge
                <input type="number" className="w-full rounded border border-slate-300 px-1 py-0.5 text-[11px]" value={o.plunge} onChange={(e) => set((c) => void (c.ops[i].plunge = Number(e.target.value)))} />
              </label>
              <label className="text-[10px] text-slate-500">
                RPM
                <input type="number" className="w-full rounded border border-slate-300 px-1 py-0.5 text-[11px]" value={o.rpm} onChange={(e) => set((c) => void (c.ops[i].rpm = Number(e.target.value)))} />
              </label>
              <label className="text-[10px] text-slate-500">
                {o.type === 'drill' ? 'Peck (mm)' : 'Stepdown'}
                <input type="number" className="w-full rounded border border-slate-300 px-1 py-0.5 text-[11px]" value={o.stepdown} onChange={(e) => set((c) => void (c.ops[i].stepdown = Number(e.target.value)))} />
              </label>
              {o.type === 'pocket' && (
                <label className="text-[10px] text-slate-500">
                  Stepover
                  <input type="number" className="w-full rounded border border-slate-300 px-1 py-0.5 text-[11px]" value={o.stepover} onChange={(e) => set((c) => void (c.ops[i].stepover = Number(e.target.value)))} />
                </label>
              )}
            </div>
          </div>
        ))}
        <button className="w-full rounded bg-emerald-600 py-1.5 font-medium text-white hover:bg-emerald-700" onClick={() => camActions.generate()}>
          Generate Toolpaths
        </button>
      </Panel>
      {res && (
        <Panel title="Simulation">
          <KV k="Toolpath length" v={`${(res.length / 1000).toFixed(2)} m`} />
          <KV k="Cutting length" v={`${(res.cutLength / 1000).toFixed(2)} m`} />
          <KV k="Est. machining time" v={`${res.timeMin.toFixed(1)} min`} />
          {res.ops.flatMap((o) => o.warnings).map((w, i) => (
            <div key={i} className="mt-1 rounded bg-amber-50 px-2 py-1 text-[11px] text-amber-700">⚠ {w}</div>
          ))}
          <div className="mt-2 flex items-center gap-2">
            <button className="rounded bg-blue-600 p-1.5 text-white hover:bg-blue-700" onClick={() => camActions.simulate()}>
              {cs.playing ? <Pause size={14} /> : <Play size={14} />}
            </button>
            <input type="range" className="flex-1" min={0} max={1} step={0.001} value={cs.playhead} onChange={(e) => cs.set({ playhead: Number(e.target.value), playing: false })} />
          </div>
          <div className="mt-1 flex items-center gap-2 text-slate-500">
            Speed
            <select className="rounded border border-slate-300 px-1" value={cs.speed} onChange={(e) => cs.set({ speed: Number(e.target.value) })}>
              {[0.25, 0.5, 1, 2, 4, 8].map((s) => (
                <option key={s} value={s}>
                  {s}×
                </option>
              ))}
            </select>
            <label className="ml-auto flex items-center gap-1">
              <input type="checkbox" checked={cs.showPaths} onChange={(e) => cs.set({ showPaths: e.target.checked })} /> Paths
            </label>
          </div>
          <div className="mt-2 flex items-center justify-between">
            <span className="text-[11px] font-semibold text-slate-600">G-code ({cam.dialect === 'fanuc' ? 'Fanuc' : 'GRBL'})</span>
            <button className="rounded border border-slate-300 px-2 py-0.5 hover:bg-slate-100" onClick={() => camActions.postProcess()}>
              Download .nc
            </button>
          </div>
          <pre className="mt-1 max-h-48 overflow-auto rounded bg-slate-900 p-2 font-mono text-[10px] leading-snug text-emerald-300">{res.gcode.split('\n').slice(0, 80).join('\n')}</pre>
        </Panel>
      )}
    </>
  )
}
