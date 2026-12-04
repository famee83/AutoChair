import { Trash2 } from 'lucide-react'
import { useDoc } from '../../store/doc'
import { useDrawingUI } from '../../store/drawing'
import { Panel } from '../../components/ui/DesignPanels'
import { drawingActions } from './actions'
import { exportDrawingPdf } from './pdf'
import { SHEETS } from './engine'

const F = ({ label, value, onChange, type = 'text' }: { label: string; value: string; onChange: (v: string) => void; type?: string }) => (
  <label className="grid grid-cols-[84px_1fr] items-center gap-1 py-[2px]">
    <span className="text-slate-500">{label}</span>
    <input type={type} className="rounded border border-slate-300 px-1.5 py-0.5 text-[12px] outline-none focus:border-blue-500" value={value} onChange={(e) => onChange(e.target.value)} />
  </label>
)

export function DrawingPanel() {
  const doc = useDoc((s) => s.doc)
  const build = useDoc((s) => s.build)
  const selected = useDrawingUI((s) => s.selectedView)
  const t = doc.drawing.title
  const set = (patch: Partial<typeof t>) => useDoc.getState().live((d) => void Object.assign(d.drawing.title, patch))
  const mass = (build?.bodies ?? []).reduce((s, b) => s + (b.surface ? 0 : b.volume), 0)
  void mass
  return (
    <>
      <Panel title="Sheet">
        <div className="mb-1 grid grid-cols-2 gap-1">
          {(['A4', 'A3'] as const).map((s) => (
            <button key={s} className={`rounded border px-2 py-1 ${doc.drawing.sheet === s ? 'border-blue-500 bg-blue-50 text-blue-700' : 'border-slate-300 hover:bg-slate-100'}`} onClick={() => drawingActions.setSheet(s)}>
              {s} ({SHEETS[s][0]}×{SHEETS[s][1]})
            </button>
          ))}
        </div>
        <div className="grid grid-cols-[84px_1fr] items-center gap-1 py-[2px]">
          <span className="text-slate-500">Scale</span>
          <select className="rounded border border-slate-300 px-1 py-0.5" value={doc.drawing.scale} onChange={(e) => useDoc.getState().commit('Drawing scale', (d) => void (d.drawing.scale = Number(e.target.value)))}>
            <option value={0}>Auto-fit</option>
            {[10, 5, 2, 1, 0.5, 0.2, 0.1].map((s) => (
              <option key={s} value={s}>
                {s >= 1 ? `${s}:1` : `1:${Math.round(1 / s)}`}
              </option>
            ))}
          </select>
        </div>
        <div className="grid grid-cols-[84px_1fr] items-center gap-1 py-[2px]">
          <span className="text-slate-500">Projection</span>
          <select className="rounded border border-slate-300 px-1 py-0.5" value={t.projection} onChange={() => drawingActions.toggleProjection()}>
            <option value="third">3rd angle (ANSI)</option>
            <option value="first">1st angle (ISO)</option>
          </select>
        </div>
      </Panel>
      <Panel title="Title Block">
        <F label="Part name" value={t.part} onChange={(v) => set({ part: v })} />
        <F label="Designer" value={t.designer} onChange={(v) => set({ designer: v })} />
        <F label="Company" value={t.company} onChange={(v) => set({ company: v })} />
        <F label="Material" value={t.material} onChange={(v) => set({ material: v })} />
        <F label="Mass (g)" value={t.mass} onChange={(v) => set({ mass: v })} />
        <F label="Scale text" value={t.scale} onChange={(v) => set({ scale: v })} />
        <F label="Date" value={t.date} onChange={(v) => set({ date: v })} />
        <F label="Revision" value={t.revision} onChange={(v) => set({ revision: v })} />
        <div className="mt-1 text-[10px] text-slate-400">Leave Mass / Scale empty to compute automatically.</div>
      </Panel>
      <Panel title={`Views (${doc.drawing.views.length})`}>
        {doc.drawing.views.map((v) => (
          <div key={v.id} className={`flex items-center gap-1 rounded px-1 py-[2px] ${selected === v.id ? 'bg-blue-50' : ''}`} onClick={() => useDrawingUI.setState({ selectedView: v.id })}>
            <span className="flex-1 capitalize">
              {v.type === 'base' ? 'Base (front)' : v.type}
              {v.type === 'section' ? ` ${v.axis}=${v.offset}` : ''}
              {v.type === 'detail' ? ` ${v.label} ×${v.zoom}` : ''}
            </span>
            {v.type !== 'iso' && v.type !== 'detail' && (
              <label className="flex items-center gap-0.5 text-[10px] text-slate-500">
                <input type="checkbox" checked={v.dims !== false} onChange={(e) => useDoc.getState().commit('View dims', (d) => void (d.drawing.views.find((q) => q.id === v.id)!.dims = e.target.checked))} />
                dims
              </label>
            )}
            <button className="text-slate-400 hover:text-rose-600" onClick={() => drawingActions.deleteView(v.id)}>
              <Trash2 size={12} />
            </button>
          </div>
        ))}
        <div className="mt-1 text-[10px] text-slate-400">Drag a view on the sheet to reposition it.</div>
      </Panel>
      <Panel title={`Annotations (${doc.drawing.annotations.length})`}>
        {doc.drawing.annotations.map((a) => (
          <div key={a.id} className="flex items-center gap-1 py-[2px]">
            <span className="w-14 text-[10px] uppercase text-slate-400">{a.type}</span>
            <span className="flex-1 truncate">{a.text || '(dimension)'}</span>
            <button className="text-slate-400 hover:text-rose-600" onClick={() => useDoc.getState().commit('Delete annotation', (d) => void (d.drawing.annotations = d.drawing.annotations.filter((x) => x.id !== a.id)))}>
              <Trash2 size={12} />
            </button>
          </div>
        ))}
      </Panel>
      <Panel title="PDF Export">
        <label className="flex items-center gap-2 py-0.5">
          <input type="checkbox" checked={doc.drawing.report !== false} onChange={(e) => useDoc.getState().live((d) => void (d.drawing.report = e.target.checked))} /> Add design report page
        </label>
        <label className="flex items-center gap-2 py-0.5">
          <input type="checkbox" checked={!!doc.drawing.embedRender} onChange={(e) => useDoc.getState().live((d) => void (d.drawing.embedRender = e.target.checked))} /> Embed last render in report
        </label>
        <button className="mt-2 w-full rounded bg-emerald-600 py-1.5 font-medium text-white hover:bg-emerald-700" onClick={() => void exportDrawingPdf()}>
          Export PDF Drawing
        </button>
      </Panel>
    </>
  )
}
