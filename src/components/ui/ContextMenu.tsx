import { useEffect } from 'react'
import { useUI, type Sel } from '../../store/ui'
import { useDoc } from '../../store/doc'
import { openFeature, pressPull, createSketch } from '../../lib/actions'
import { bodyOf, edgeRefFromSel, faceRefFromSel, planeOfSel } from '../../lib/geom'
import type { V3 } from '../../kernel/vec'
import { mul, norm } from '../../kernel/vec'

export function ContextMenu() {
  const ctx = useUI((s) => s.ctx)
  const build = useDoc((s) => s.build)
  const sel = useUI((s) => s.sel)
  useEffect(() => {
    if (!ctx) return
    const close = () => useUI.getState().set({ ctx: null })
    window.addEventListener('keydown', close)
    window.addEventListener('wheel', close)
    return () => {
      window.removeEventListener('keydown', close)
      window.removeEventListener('wheel', close)
    }
  }, [ctx])
  if (!ctx) return null
  const t = ctx.target as Sel | null
  const bodyId = t && 'body' in t ? t.body : undefined
  const close = () => useUI.getState().set({ ctx: null })
  const face = t?.k === 'face' ? bodyOf(build, t.body)?.analysis.groups[t.group] : undefined
  const planar = face?.kind === 'plane'
  const run = (f: () => void) => () => {
    close()
    f()
  }
  const edgeSels = sel.filter((s) => s.k === 'edge')
  const Item = ({ label, onClick, disabled, hint }: { label: string; onClick: () => void; disabled?: boolean; hint?: string }) => (
    <button disabled={disabled} className="flex w-full items-center justify-between gap-6 rounded px-3 py-1 text-left text-[13px] hover:bg-blue-50 disabled:cursor-not-allowed disabled:text-slate-400 disabled:hover:bg-transparent" onClick={run(onClick)}>
      <span>{label}</span>
      {hint && <span className="text-[10px] text-slate-400">{hint}</span>}
    </button>
  )
  return (
    <div className="fixed inset-0 z-[150]" onMouseDown={close} onContextMenu={(e) => (e.preventDefault(), close())}>
      <div className="absolute w-52 rounded-md border border-slate-300 bg-white py-1 shadow-2xl" style={{ left: Math.min(ctx.x, window.innerWidth - 220), top: Math.min(ctx.y, window.innerHeight - 330) }} onMouseDown={(e) => e.stopPropagation()}>
        <Item label="Press Pull" hint="Q" disabled={!planar} onClick={() => pressPull(t!)} />
        <Item label="Extrude…" hint="E" onClick={() => openFeature('extrude')} />
        <Item
          label="Fillet…"
          hint="F"
          onClick={() => openFeature('fillet', undefined, { edges: edgeSels.map((s) => edgeRefFromSel(build, s)!).filter(Boolean) } as never)}
        />
        <Item
          label="Chamfer…"
          onClick={() => openFeature('chamfer', undefined, { edges: edgeSels.map((s) => edgeRefFromSel(build, s)!).filter(Boolean) } as never)}
        />
        <Item
          label="Hole…"
          hint="H"
          disabled={!planar || !ctx.point}
          onClick={() => {
            const n = face!.normal
            const p = ctx.point as V3
            const d = (p[0] - face!.centroid[0]) * n[0] + (p[1] - face!.centroid[1]) * n[1] + (p[2] - face!.centroid[2]) * n[2]
            const q = [p[0] - n[0] * d, p[1] - n[1] * d, p[2] - n[2] * d].map((x) => String(+x.toFixed(3))) as [string, string, string]
            const dir = mul(norm(n), -1)
            openFeature('hole', undefined, { points: [q], dir } as never)
          }}
        />
        <Item label="Shell…" disabled={!bodyId} onClick={() => openFeature('shell', undefined, { body: bodyId, faces: t?.k === 'face' ? [faceRefFromSel(build, t)!] : [] } as never)} />
        <div className="my-1 h-px bg-slate-200" />
        <Item
          label="Create Sketch"
          disabled={!t || (t.k === 'face' && !planar)}
          onClick={() => {
            const p = planeOfSel(build, t!)
            if (p) createSketch(p.plane, p.ref)
          }}
        />
        <Item label="Appearance…" disabled={!bodyId} onClick={() => useUI.getState().set({ dialog: { kind: 'appearance', featureId: bodyId } })} />
        <Item
          label={useUI.getState().isolate ? 'Show All' : 'Isolate'}
          disabled={!bodyId && !useUI.getState().isolate}
          onClick={() => useUI.getState().set({ isolate: useUI.getState().isolate ? null : bodyId ?? null })}
        />
        <Item label="Hide" disabled={!bodyId} onClick={() => useDoc.getState().commit('Hide body', (d) => { d.bodies[bodyId!] = { ...(d.bodies[bodyId!] ?? {}), visible: false } })} />
      </div>
    </div>
  )
}
