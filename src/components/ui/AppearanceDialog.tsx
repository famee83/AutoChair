import { X } from 'lucide-react'
import { useDoc } from '../../store/doc'
import { useUI } from '../../store/ui'
import { APPEARANCES, MATERIALS, getMaterial } from '../../kernel/materials'
import { setBodyMeta } from '../../lib/actions'

const SWATCH: Record<string, string> = {}
for (const a of APPEARANCES) SWATCH[a.id] = a.color

export function Appearance() {
  const dlg = useUI((s) => s.dialog)
  const build = useDoc((s) => s.build)
  const doc = useDoc((s) => s.doc)
  if (!dlg) return null
  const body = build?.bodies.find((b) => b.id === dlg.featureId)
  const targets = body ? [body] : build?.bodies ?? []
  const cats = ['Metal', 'Anodized', 'Plastic', 'Composite', 'Glass'] as const
  const apply = (id: string) => targets.forEach((b) => setBodyMeta(b.id, { appearance: id, color: undefined }))
  return (
    <div className="fixed inset-0 z-[120] flex items-start justify-center bg-black/10 pt-24" onMouseDown={() => useUI.getState().closeDialog()}>
      <div className="w-[460px] rounded-lg border border-slate-300 bg-white shadow-2xl" onMouseDown={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between rounded-t-lg bg-slate-700 px-3 py-1.5 text-[13px] font-semibold text-white">
          <span>Appearance — {body?.name ?? 'All bodies'}</span>
          <button onClick={() => useUI.getState().closeDialog()}>
            <X size={14} />
          </button>
        </div>
        <div className="max-h-[60vh] overflow-auto p-3">
          <div className="mb-2 flex items-center gap-2 text-[12px]">
            <span className="text-slate-600">Physical material</span>
            <select
              className="rounded border border-slate-300 px-2 py-1"
              value={body?.material ?? doc.defaultMaterial}
              onChange={(e) => targets.forEach((b) => setBodyMeta(b.id, { material: e.target.value, appearance: getMaterial(e.target.value).appearance }))}
            >
              {MATERIALS.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name} ({m.density} g/cm³)
                </option>
              ))}
            </select>
          </div>
          {cats.map((c) => (
            <div key={c} className="mb-2">
              <div className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-slate-500">{c}</div>
              <div className="grid grid-cols-4 gap-2">
                {APPEARANCES.filter((a) => a.category === c).map((a) => (
                  <button key={a.id} title={a.name} onClick={() => apply(a.id)} className={`rounded border p-1 text-left text-[10px] hover:border-blue-500 ${body?.appearance === a.id ? 'border-blue-500 ring-1 ring-blue-400' : 'border-slate-200'}`}>
                    <div className="h-9 rounded" style={{ background: a.tex === 'carbon' ? 'repeating-linear-gradient(45deg,#1b1d21 0 4px,#34373d 4px 8px)' : `linear-gradient(135deg, ${a.color}, ${a.metalness > 0.5 ? '#ffffff55' : '#00000033'} 55%, ${a.color})`, opacity: a.id === 'acrylic' ? 0.6 : 1 }} />
                    <div className="mt-1 truncate leading-tight">{a.name}</div>
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
