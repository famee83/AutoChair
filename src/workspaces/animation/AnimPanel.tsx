import { useEffect, useRef } from 'react'
import { Diamond, Pause, Play, Repeat, SkipBack, Trash2 } from 'lucide-react'
import { useDoc } from '../../store/doc'
import { useUI } from '../../store/ui'
import { useAnim, camState } from '../../store/anim'
import { animActions } from './actions'
import { Panel } from '../../components/ui/DesignPanels'

/** Applies explode interpolation from keyframes at time t. */
function applyExplode(t: number) {
  const kfs = useDoc.getState().doc.anim.keyframes
  if (kfs.length < 2) return
  const s = kfs.slice().sort((a, b) => a.t - b.t)
  let i = 0
  while (i < s.length - 2 && s[i + 1].t < t) i++
  const A = s[i]
  const B = s[i + 1]
  const u = Math.max(0, Math.min(1, (t - A.t) / Math.max(1e-6, B.t - A.t)))
  const e = u * u * (3 - 2 * u)
  useAnim.getState().set({ explode: A.explode + (B.explode - A.explode) * e })
}

export function AnimTimeline() {
  const an = useAnim()
  const anim = useDoc((s) => s.doc.anim)
  const track = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!an.playing) return
    let last = performance.now()
    let id = 0
    const step = (now: number) => {
      const dt = (now - last) / 1000
      last = now
      const a = useAnim.getState()
      const D = useDoc.getState().doc.anim.duration
      let t = a.time + dt
      if (t >= D) {
        if (a.loop) t = 0
        else {
          useAnim.getState().set({ time: D, playing: false })
          applyExplode(D)
          return
        }
      }
      useAnim.getState().set({ time: t })
      applyExplode(t)
      id = requestAnimationFrame(step)
    }
    id = requestAnimationFrame(step)
    return () => cancelAnimationFrame(id)
  }, [an.playing])
  const seek = (clientX: number) => {
    const r = track.current!.getBoundingClientRect()
    const t = Math.max(0, Math.min(anim.duration, ((clientX - r.left) / r.width) * anim.duration))
    useAnim.getState().set({ time: t })
    applyExplode(t)
  }
  return (
    <div className="flex h-[78px] shrink-0 select-none items-center gap-3 border-t border-slate-300 bg-[#e9edf3] px-3">
      <div className="flex items-center gap-1">
        <button className="rounded bg-blue-600 p-2 text-white hover:bg-blue-700" onClick={() => animActions.toggle()}>
          {an.playing ? <Pause size={16} /> : <Play size={16} />}
        </button>
        <button className="rounded p-2 hover:bg-white" title="Rewind" onClick={() => (useAnim.getState().set({ time: 0, playing: false }), applyExplode(0))}>
          <SkipBack size={16} />
        </button>
        <button className={`rounded p-2 hover:bg-white ${an.loop ? 'bg-blue-100 text-blue-700' : ''}`} title="Loop" onClick={() => an.set({ loop: !an.loop })}>
          <Repeat size={16} />
        </button>
      </div>
      <div className="flex-1">
        <div
          ref={track}
          className="relative h-6 cursor-pointer rounded bg-white shadow-inner"
          onPointerDown={(e) => {
            ;(e.target as HTMLElement).setPointerCapture?.(e.pointerId)
            useAnim.getState().set({ scrub: true, playing: false })
            seek(e.clientX)
          }}
          onPointerMove={(e) => e.buttons === 1 && seek(e.clientX)}
          onPointerUp={() => useAnim.getState().set({ scrub: false })}
        >
          {Array.from({ length: Math.floor(anim.duration) + 1 }, (_, i) => (
            <div key={i} className="absolute top-0 h-full border-l border-slate-200 text-[9px] text-slate-400" style={{ left: `${(i / anim.duration) * 100}%` }}>
              <span className="ml-0.5">{i}s</span>
            </div>
          ))}
          {anim.keyframes.map((k) => (
            <button
              key={k.id}
              title={`Keyframe @ ${k.t.toFixed(1)}s (explode ${k.explode.toFixed(2)}) — click to go, Del to remove`}
              className={`absolute top-1/2 -translate-x-1/2 -translate-y-1/2 ${an.selectedKey === k.id ? 'text-orange-500' : 'text-blue-600'}`}
              style={{ left: `${(k.t / anim.duration) * 100}%` }}
              onPointerDown={(e) => e.stopPropagation()}
              onClick={() => {
                an.set({ selectedKey: k.id, time: k.t, playing: false })
                useUI.getState().requestView({ kind: 'named', position: k.position, target: k.target })
                useAnim.getState().set({ explode: k.explode })
              }}
            >
              <Diamond size={14} fill="currentColor" />
            </button>
          ))}
          <div className="pointer-events-none absolute top-0 h-full w-0.5 bg-rose-500" style={{ left: `${(an.time / anim.duration) * 100}%` }}>
            <div className="absolute -left-[5px] -top-1 h-2.5 w-3 rounded-sm bg-rose-500" />
          </div>
        </div>
        <div className="mt-1 flex items-center gap-3 text-[11px] text-slate-600">
          <span>
            {an.time.toFixed(2)} / {anim.duration.toFixed(1)} s
          </span>
          <label className="flex items-center gap-1">
            Duration
            <input type="number" className="w-14 rounded border border-slate-300 px-1" value={anim.duration} min={1} onChange={(e) => useDoc.getState().commit('Duration', (d) => void (d.anim.duration = Math.max(1, Number(e.target.value))))} />
          </label>
          <button className="flex items-center gap-1 rounded border border-slate-300 bg-white px-2 py-0.5 hover:bg-slate-50" onClick={() => animActions.addKeyframe()}>
            <Diamond size={11} /> Add keyframe
          </button>
          {an.selectedKey && (
            <button className="flex items-center gap-1 text-rose-600" onClick={() => (useDoc.getState().commit('Delete keyframe', (d) => void (d.anim.keyframes = d.anim.keyframes.filter((k) => k.id !== an.selectedKey))), an.set({ selectedKey: null }))}>
              <Trash2 size={11} /> delete
            </button>
          )}
          <span className="ml-auto text-slate-400">{anim.keyframes.length} keyframes · camera: {camState.dist.toFixed(0)} mm</span>
        </div>
      </div>
    </div>
  )
}

export function AnimPanel() {
  const doc = useDoc((s) => s.doc)
  const build = useDoc((s) => s.build)
  const explode = useAnim((s) => s.explode)
  const parts = [...doc.components, ...(build?.bodies ?? []).filter((b) => !doc.components.some((c) => c.bodyIds.includes(b.id))).map((b) => ({ id: b.id, name: b.name, bodyIds: [b.id], explode: undefined as undefined | [number, number, number] }))]
  const size = Math.max(10, ...(build?.bodies ?? []).map((b) => Math.hypot(b.max[0] - b.min[0], b.max[1] - b.min[1], b.max[2] - b.min[2])))
  const AX: Record<string, [number, number, number] | undefined> = {
    auto: undefined,
    '+x': [size * 0.9, 0, 0], '-x': [-size * 0.9, 0, 0], '+y': [0, size * 0.9, 0], '-y': [0, -size * 0.9, 0], '+z': [0, 0, size * 0.9], '-z': [0, 0, -size * 0.9],
  }
  const cur = (v?: [number, number, number]) => (v ? Object.entries(AX).find(([, a]) => a && a.every((x, i) => Math.abs(x - v[i]) < 1e-6))?.[0] ?? 'auto' : 'auto')
  return (
    <>
      <Panel title="Exploded View">
        <div className="mb-1 flex justify-between text-slate-600">
          <span>Explode</span>
          <span className="font-medium text-slate-800">{(explode * 100).toFixed(0)}%</span>
        </div>
        <input type="range" className="w-full" min={0} max={1} step={0.005} value={explode} onChange={(e) => useAnim.getState().set({ explode: Number(e.target.value) })} />
        <div className="mt-2 grid grid-cols-2 gap-1">
          <button className="rounded bg-emerald-600 py-1.5 font-medium text-white hover:bg-emerald-700" onClick={() => animActions.autoExplode()}>
            Auto Explode
          </button>
          <button className="rounded border border-slate-300 py-1.5 hover:bg-slate-100" onClick={() => animActions.demo()}>
            Demo Sequence
          </button>
        </div>
        {parts.length < 2 && <div className="mt-2 rounded bg-amber-50 p-2 text-[11px] text-amber-700">This design has a single component. Use <b>File ▸ Load Example Assembly</b> to try explode on bracket + plate + fasteners.</div>}
      </Panel>
      <Panel title={`Components (${parts.length})`}>
        {parts.map((c) => (
          <div key={c.id} className="flex items-center gap-1 py-[2px]">
            <span className="flex-1 truncate">{c.name}</span>
            <select
              className="rounded border border-slate-300 px-1 py-0.5 text-[11px]"
              value={cur(c.explode)}
              onChange={(e) =>
                useDoc.getState().commit('Explode axis', (d) => {
                  const comp = d.components.find((x) => x.id === c.id)
                  if (comp) comp.explode = AX[e.target.value]
                  else if (AX[e.target.value]) d.components.push({ id: `c${d.counter++}`, name: c.name, bodyIds: c.bodyIds, visible: true, explode: AX[e.target.value] })
                })
              }
            >
              <option value="auto">Auto</option>
              {['+x', '-x', '+y', '-y', '+z', '-z'].map((a) => (
                <option key={a} value={a}>
                  {a.toUpperCase()}
                </option>
              ))}
            </select>
          </div>
        ))}
      </Panel>
    </>
  )
}
