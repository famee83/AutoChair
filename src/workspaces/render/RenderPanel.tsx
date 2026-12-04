import { Camera, Download } from 'lucide-react'
import { useDoc } from '../../store/doc'
import { useUI } from '../../store/ui'
import { APPEARANCES } from '../../kernel/materials'
import { setBodyMeta } from '../../lib/actions'
import { renderActions } from './actions'
import { Panel } from '../../components/ui/DesignPanels'

const Slider = ({ label, value, min, max, step, onChange, fmt }: { label: string; value: number; min: number; max: number; step: number; onChange: (v: number) => void; fmt?: (v: number) => string }) => (
  <div className="py-1">
    <div className="flex justify-between text-slate-600">
      <span>{label}</span>
      <span className="font-medium text-slate-800">{fmt ? fmt(value) : value}</span>
    </div>
    <input type="range" className="w-full" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} />
  </div>
)

export function RenderPanel() {
  const sc = useDoc((s) => s.doc.scene)
  const build = useDoc((s) => s.build)
  const sel = useUI((s) => s.sel)
  const last = useUI((s) => s.lastRender)
  const rendering = useUI((s) => s.rendering)
  const selBody = (sel.find((s) => 'body' in s) as { body: string } | undefined)?.body
  const focal = Math.round(12 / Math.tan((sc.fov * Math.PI) / 360))
  const apply = (id: string) => (selBody ? [selBody] : build?.bodies.map((b) => b.id) ?? []).forEach((b) => setBodyMeta(b, { appearance: id, color: undefined }))
  return (
    <>
      <Panel title="Appearance Library">
        <div className="mb-1 text-[11px] text-slate-500">Click to apply to {selBody ? 'the selected body' : 'all bodies'}. Drag onto the viewport works too.</div>
        <div className="grid grid-cols-3 gap-1.5">
          {APPEARANCES.map((a) => (
            <button
              key={a.id}
              draggable
              onDragStart={(e) => e.dataTransfer.setData('appearance', a.id)}
              onClick={() => apply(a.id)}
              title={a.name}
              className="rounded border border-slate-200 p-1 text-left hover:border-blue-500"
            >
              <div className="h-8 rounded" style={{ background: a.tex === 'carbon' ? 'repeating-linear-gradient(45deg,#14151a 0 4px,#3a3d45 4px 8px)' : `linear-gradient(135deg, ${a.color} 0%, ${a.metalness > 0.5 ? '#ffffffaa' : '#00000040'} 50%, ${a.color} 100%)`, opacity: a.id === 'acrylic' ? 0.55 : 1 }} />
              <div className="mt-0.5 truncate text-[10px] leading-tight">{a.name.replace('Anodized Aluminum', 'Anod.')}</div>
            </button>
          ))}
        </div>
      </Panel>
      <Panel title="Scene Settings">
        <div className="mb-1 grid grid-cols-2 gap-1">
          {(['studio', 'shop', 'soft', 'dark'] as const).map((e) => (
            <button key={e} className={`rounded border px-2 py-1 ${sc.env === e ? 'border-blue-500 bg-blue-50 text-blue-700' : 'border-slate-300 hover:bg-slate-100'}`} onClick={() => renderActions.setScene({ env: e })}>
              {{ studio: 'Studio', shop: 'Machine Shop', soft: 'Soft Light', dark: 'Dark Room' }[e]}
            </button>
          ))}
        </div>
        <Slider label="Brightness" value={sc.brightness} min={0.2} max={3} step={0.05} onChange={(v) => renderActions.setScene({ brightness: v })} fmt={(v) => v.toFixed(2)} />
        <Slider label="Focal length" value={focal} min={18} max={135} step={1} onChange={(v) => renderActions.setScene({ fov: (2 * Math.atan(12 / v) * 180) / Math.PI })} fmt={(v) => `${v} mm`} />
        <label className="flex items-center gap-2 py-1">
          <input type="checkbox" checked={sc.groundReflect} onChange={(e) => renderActions.setScene({ groundReflect: e.target.checked })} /> Ground plane reflections
        </label>
        <label className="flex items-center gap-2 py-1">
          <input type="checkbox" checked={sc.bloom} onChange={(e) => renderActions.setScene({ bloom: e.target.checked })} /> Bloom
        </label>
        <label className="flex items-center gap-2 py-1">
          <input type="checkbox" checked={sc.dof} onChange={(e) => renderActions.setScene({ dof: e.target.checked })} /> Depth of field
        </label>
        {sc.dof && (
          <>
            <Slider label="Focus distance" value={sc.focus} min={0} max={1} step={0.01} onChange={(v) => renderActions.setScene({ focus: v })} fmt={(v) => v.toFixed(2)} />
            <Slider label="Aperture" value={sc.aperture} min={0.005} max={0.12} step={0.005} onChange={(v) => renderActions.setScene({ aperture: v })} fmt={(v) => v.toFixed(3)} />
          </>
        )}
        <div className="flex items-center justify-between py-1">
          Ground colour
          <input type="color" value={sc.background} onChange={(e) => renderActions.setScene({ background: e.target.value })} />
        </div>
      </Panel>
      <Panel title="Capture">
        <div className="mb-2 text-[11px] text-slate-500">Hides the grid and UI overlays, applies soft shadows, reflections and anti-aliasing, and exports a high-resolution image.</div>
        <div className="grid grid-cols-3 gap-1">
          {[1, 2, 4].map((s) => (
            <button key={s} disabled={rendering} className="flex items-center justify-center gap-1 rounded bg-emerald-600 px-2 py-1.5 font-medium text-white hover:bg-emerald-700 disabled:opacity-50" onClick={() => void renderActions.capture(s)}>
              <Camera size={13} /> {s}×
            </button>
          ))}
        </div>
        {last && (
          <div className="mt-2">
            <img src={last} alt="render" className="w-full rounded border border-slate-300 bg-slate-800" />
            <div className="mt-1 flex gap-1">
              <button className="flex flex-1 items-center justify-center gap-1 rounded border border-slate-300 px-2 py-1 hover:bg-slate-100" onClick={() => void renderActions.download('png')}>
                <Download size={12} /> PNG
              </button>
              <button className="flex flex-1 items-center justify-center gap-1 rounded border border-slate-300 px-2 py-1 hover:bg-slate-100" onClick={() => void renderActions.download('jpg')}>
                <Download size={12} /> JPG
              </button>
            </div>
          </div>
        )}
      </Panel>
    </>
  )
}
