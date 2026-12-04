import { useEffect } from 'react'
import { useUI } from '../../store/ui'
import { useDoc } from '../../store/doc'
import { evaluate } from '../../kernel/expr'

export function PromptDialog() {
  const p = useUI((s) => s.prompt)
  useEffect(() => {
    if (!p) return
    const h = (e: KeyboardEvent) => {
      if (e.key === 'Escape') p.resolve(null)
    }
    window.addEventListener('keydown', h)
    return () => window.removeEventListener('keydown', h)
  }, [p])
  const ctx = useDoc((s) => s.build?.ctx)
  if (!p) return null
  let preview = ''
  try {
    if (p.value.trim() && /^[\w\s.+\-*/^%()]+$/.test(p.value) && /[A-Za-z]/.test(p.value)) preview = `= ${+evaluate(p.value, ctx ?? {}).toFixed(4)}`
  } catch {
    preview = '⚠ invalid expression'
  }
  return (
    <div className="fixed inset-0 z-[200] flex items-start justify-center bg-black/20 pt-32" onMouseDown={() => p.resolve(null)}>
      <form
        className="w-80 rounded-lg border border-slate-300 bg-white p-4 shadow-2xl"
        onMouseDown={(e) => e.stopPropagation()}
        onSubmit={(e) => {
          e.preventDefault()
          p.resolve(p.value)
        }}
      >
        <div className="mb-2 text-sm font-semibold text-slate-800">{p.title}</div>
        <input
          autoFocus
          className="w-full rounded border border-slate-300 px-2 py-1.5 text-sm outline-none focus:border-blue-500"
          value={p.value}
          onFocus={(e) => e.target.select()}
          onChange={(e) => useUI.setState({ prompt: { ...p, value: e.target.value } })}
        />
        <div className="mt-1 min-h-4 text-[11px] text-slate-500">{preview || p.label}</div>
        <div className="mt-3 flex justify-end gap-2">
          <button type="button" className="rounded px-3 py-1 text-sm text-slate-600 hover:bg-slate-100" onClick={() => p.resolve(null)}>
            Cancel
          </button>
          <button type="submit" className="rounded bg-blue-600 px-3 py-1 text-sm font-medium text-white hover:bg-blue-700">
            OK
          </button>
        </div>
      </form>
    </div>
  )
}

export function Toast() {
  const t = useUI((s) => s.toast)
  if (!t) return null
  const color = t.kind === 'error' ? 'bg-rose-600' : t.kind === 'ok' ? 'bg-emerald-600' : 'bg-slate-800'
  return <div className={`fixed bottom-16 left-1/2 z-[300] -translate-x-1/2 rounded-md px-4 py-2 text-sm text-white shadow-xl ${color}`}>{t.msg}</div>
}
