import { Plus, Trash2, X } from 'lucide-react'
import { useState } from 'react'
import { useDoc } from '../../store/doc'
import { useUI } from '../../store/ui'
import { isValidName } from '../../kernel/expr'

export function ParamsDialog() {
  const dlg = useUI((s) => s.dialog)
  const doc = useDoc((s) => s.doc)
  const build = useDoc((s) => s.build)
  const [drafts, setDrafts] = useState<Record<string, string>>({})
  if (dlg?.kind !== 'params') return null
  const ctx = build?.ctx ?? {}
  const errs = build?.paramErrors ?? {}
  const commit = (i: number, patch: Partial<{ name: string; expr: string; comment: string }>) => {
    if (patch.name !== undefined && !isValidName(patch.name)) return useUI.getState().notify('Invalid parameter name', 'error')
    if (patch.name !== undefined && doc.params.some((p, k) => k !== i && p.name === patch.name)) return useUI.getState().notify('Duplicate name', 'error')
    useDoc.getState().commit('Change parameter', (d) => {
      const old = d.params[i].name
      d.params[i] = { ...d.params[i], ...patch }
      if (patch.name && patch.name !== old) {
        // rename inside other expressions
        const re = new RegExp(`\\b${old}\\b`, 'g')
        d.params.forEach((p) => (p.expr = p.expr.replace(re, patch.name!)))
        for (const f of d.features) for (const [k, v] of Object.entries(f)) if (typeof v === 'string' && !['id', 'name', 'kind'].includes(k)) (f as unknown as Record<string, unknown>)[k] = v.replace(re, patch.name!)
        for (const s of Object.values(d.sketches)) for (const c of s.constraints) if (c.value) c.value = c.value.replace(re, patch.name!)
      }
    })
  }
  return (
    <div className="fixed inset-0 z-[120] flex items-start justify-center bg-black/10 pt-20" onMouseDown={() => useUI.getState().closeDialog()}>
      <div className="w-[640px] rounded-lg border border-slate-300 bg-white shadow-2xl" onMouseDown={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between rounded-t-lg bg-slate-700 px-3 py-1.5 text-[13px] font-semibold text-white">
          <span>Change Parameters</span>
          <button onClick={() => useUI.getState().closeDialog()}>
            <X size={14} />
          </button>
        </div>
        <div className="max-h-[55vh] overflow-auto p-3">
          <table className="w-full text-[12px]">
            <thead className="text-left text-[11px] uppercase text-slate-500">
              <tr>
                <th className="w-32 pb-1">Name</th>
                <th className="pb-1">Expression (fx)</th>
                <th className="w-20 pb-1">Value</th>
                <th className="pb-1">Comment</th>
                <th className="w-6" />
              </tr>
            </thead>
            <tbody>
              {doc.params.map((p, i) => {
                const key = `${i}`
                return (
                  <tr key={i} className="border-t border-slate-100">
                    <td>
                      <input className="w-full rounded px-1 py-1 font-mono hover:bg-slate-50 focus:bg-white focus:outline focus:outline-blue-400" defaultValue={p.name} onBlur={(e) => e.target.value !== p.name && commit(i, { name: e.target.value })} />
                    </td>
                    <td>
                      <input
                        className={`w-full rounded px-1 py-1 font-mono hover:bg-slate-50 focus:bg-white focus:outline focus:outline-blue-400 ${errs[p.name] ? 'bg-rose-50' : ''}`}
                        value={drafts[key] ?? p.expr}
                        title={errs[p.name]}
                        onChange={(e) => setDrafts({ ...drafts, [key]: e.target.value })}
                        onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
                        onBlur={() => {
                          if (drafts[key] !== undefined && drafts[key] !== p.expr) commit(i, { expr: drafts[key] })
                          setDrafts(({ [key]: _, ...rest }) => rest)
                        }}
                      />
                    </td>
                    <td className="px-1 font-mono text-slate-700">{errs[p.name] ? <span className="text-rose-600">err</span> : +(ctx[p.name] ?? 0).toFixed(4)}</td>
                    <td>
                      <input className="w-full rounded px-1 py-1 text-slate-600 hover:bg-slate-50 focus:bg-white focus:outline focus:outline-blue-400" defaultValue={p.comment} onBlur={(e) => e.target.value !== (p.comment ?? '') && commit(i, { comment: e.target.value })} />
                    </td>
                    <td>
                      <button className="text-slate-400 hover:text-rose-600" onClick={() => useDoc.getState().commit('Delete parameter', (d) => void d.params.splice(i, 1))}>
                        <Trash2 size={13} />
                      </button>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
          <button
            className="mt-2 flex items-center gap-1 rounded border border-slate-300 px-2 py-1 text-[12px] hover:bg-slate-50"
            onClick={() =>
              useDoc.getState().commit('Add parameter', (d) => {
                let n = d.params.length + 1
                while (d.params.some((p) => p.name === `d${n}`)) n++
                d.params.push({ name: `d${n}`, expr: '10', comment: '' })
              })
            }
          >
            <Plus size={13} /> Add parameter
          </button>
          <p className="mt-3 text-[11px] leading-relaxed text-slate-500">
            Parameters can be used in any feature or sketch dimension (e.g. <code>LegWidth/2</code>, <code>2*Height + 5</code>). Supported: + − × ÷ ^ %, sin/cos/tan (degrees), sqrt, min, max, abs, pi, and unit suffixes (mm, cm, in). Changing a value recomputes every downstream feature.
          </p>
        </div>
      </div>
    </div>
  )
}
