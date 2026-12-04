import { AlertTriangle, ArrowRightToLine, Box, ChevronFirst, ChevronLast, ChevronLeft, ChevronRight, CircleDot, Combine, Copy, Frame, Layers, Layers2, LayoutGrid, Move3d, Orbit, Package, PenLine, Radius, Scaling, Split, Triangle, Type, Waypoints, Wrench, ArrowLeftRight, Layers3, Axis3d, Slash, Square, Eye, EyeOff, Pencil, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { useDoc } from '../../store/doc'
import { useUI } from '../../store/ui'
import { deleteFeature, editFeature, renameFeature, toggleSuppress } from '../../lib/actions'
import type { FeatureKind } from '../../kernel/types'

const ICONS: Record<FeatureKind, typeof Box> = {
  sketch: PenLine, extrude: Package, revolve: Orbit, sweep: Waypoints, loft: Layers, primitive: Box, text: Type, hole: CircleDot, chamfer: Triangle,
  fillet: Radius, shell: Frame, draft: Slash, scale: Scaling, combine: Combine, split: Split, move: Move3d, rectPattern: LayoutGrid, circPattern: Orbit,
  mirror: ArrowLeftRight, cplane: Layers3, caxis: Axis3d, sheet: Wrench, surface: Square, thicken: Layers2,
}

export function Timeline() {
  const doc = useDoc((s) => s.doc)
  const build = useDoc((s) => s.build)
  const preview = useDoc((s) => s.preview)
  const [menu, setMenu] = useState<{ x: number; y: number; id: string } | null>(null)
  const set = (n: number) => useDoc.getState().setRollback(n)
  const features = doc.features
  const pv = preview && !features.some((f) => f.id === preview.id) ? preview : null
  return (
    <div className="flex h-[58px] shrink-0 select-none items-center border-t border-slate-300 bg-[#e9edf3] px-2">
      <div className="mr-2 flex items-center gap-0.5 text-slate-600">
        <button title="Go to start" className="rounded p-1 hover:bg-white" onClick={() => set(0)}><ChevronFirst size={16} /></button>
        <button title="Previous feature" className="rounded p-1 hover:bg-white" onClick={() => set(doc.rollback - 1)}><ChevronLeft size={16} /></button>
        <button title="Next feature" className="rounded p-1 hover:bg-white" onClick={() => set(doc.rollback + 1)}><ChevronRight size={16} /></button>
        <button title="Go to end" className="rounded p-1 hover:bg-white" onClick={() => set(features.length)}><ChevronLast size={16} /></button>
      </div>
      <div className="relative flex h-full flex-1 items-center gap-1 overflow-x-auto pr-4">
        {features.length === 0 && !pv && <span className="text-[12px] text-slate-500">Timeline is empty — create a sketch or a primitive to begin.</span>}
        {features.map((f, i) => {
          const Icon = ICONS[f.kind] ?? Box
          const st = build?.status[f.id]
          const active = i < doc.rollback
          const err = st && !st.ok
          return (
            <div key={f.id} className="flex items-center">
              {i === doc.rollback && <Marker />}
              <button
                title={`${f.name}${err ? ' — ' + st.error : ''}`}
                onClick={() => set(i + 1)}
                onDoubleClick={() => editFeature(f.id)}
                onContextMenu={(e) => (e.preventDefault(), setMenu({ x: e.clientX, y: e.clientY, id: f.id }))}
                className={`relative flex h-8 w-8 shrink-0 items-center justify-center rounded border transition-colors ${err ? 'border-rose-400 bg-rose-50 text-rose-600' : active ? 'border-slate-300 bg-white text-slate-700 hover:border-blue-400' : 'border-transparent bg-transparent text-slate-400 opacity-50'} ${f.suppressed ? 'line-through opacity-40' : ''}`}
              >
                <Icon size={16} />
                {err && <AlertTriangle size={9} className="absolute -right-0.5 -top-0.5 text-rose-600" />}
              </button>
            </div>
          )
        })}
        {doc.rollback === features.length && <Marker />}
        {pv && (
          <div className="flex h-8 w-8 items-center justify-center rounded border border-dashed border-blue-400 bg-blue-50 text-blue-600">
            {(() => {
              const I = ICONS[pv.kind] ?? Box
              return <I size={16} />
            })()}
          </div>
        )}
      </div>
      <div className="ml-2 whitespace-nowrap text-[11px] text-slate-500">
        {doc.rollback}/{features.length} · {build ? `${build.ms.toFixed(0)} ms` : ''}
      </div>
      {menu && (
        <div className="fixed inset-0 z-[150]" onMouseDown={() => setMenu(null)}>
          <div className="absolute w-44 rounded-md border border-slate-300 bg-white py-1 text-[13px] shadow-2xl" style={{ left: menu.x, top: menu.y - 130 }}>
            {[
              { l: 'Edit Feature', i: Pencil, f: () => editFeature(menu.id) },
              { l: 'Roll Here', i: ArrowRightToLine, f: () => set(features.findIndex((x) => x.id === menu.id) + 1) },
              { l: features.find((x) => x.id === menu.id)?.suppressed ? 'Unsuppress' : 'Suppress', i: features.find((x) => x.id === menu.id)?.suppressed ? Eye : EyeOff, f: () => toggleSuppress(menu.id) },
              { l: 'Rename…', i: Copy, f: async () => { const n = await useUI.getState().ask('Rename feature', features.find((x) => x.id === menu.id)?.name ?? ''); if (n) renameFeature(menu.id, n) } },
              { l: 'Delete', i: Trash2, f: () => deleteFeature(menu.id) },
            ].map((m) => (
              <button key={m.l} className="flex w-full items-center gap-2 px-3 py-1 text-left hover:bg-blue-50" onClick={() => (setMenu(null), m.f())}>
                <m.i size={13} /> {m.l}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}

function Marker() {
  return <div className="mx-0.5 h-9 w-[3px] shrink-0 rounded bg-blue-500 shadow" title="Rollback marker — click a feature to move" />
}
