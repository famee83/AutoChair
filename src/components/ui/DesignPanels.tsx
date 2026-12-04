import { useMemo } from 'react'
import { X } from 'lucide-react'
import { useDoc } from '../../store/doc'
import { useUI } from '../../store/ui'
import { bodyOf } from '../../lib/geom'
import { MATERIALS, getMaterial } from '../../kernel/materials'
import { setBodyMeta } from '../../lib/actions'
import { dist, dot, fmt, deg, norm, sub, type V3 } from '../../kernel/vec'
import { getM } from '../../kernel/manifold'
import { manifoldFromMesh } from '../../kernel/features'
import { weld } from '../../kernel/mesh'

export function Panel({ title, children, onClose }: { title: string; children: React.ReactNode; onClose?: () => void }) {
  return (
    <div className="border-b border-slate-300">
      <div className="flex items-center justify-between bg-[#e3e8ef] px-2.5 py-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-600">
        {title}
        {onClose && (
          <button onClick={onClose} className="text-slate-500 hover:text-slate-900">
            <X size={13} />
          </button>
        )}
      </div>
      <div className="px-2.5 py-2 text-[12px] text-slate-700">{children}</div>
    </div>
  )
}

export const KV = ({ k, v }: { k: string; v: React.ReactNode }) => (
  <div className="flex justify-between gap-2 py-[1.5px]">
    <span className="text-slate-500">{k}</span>
    <span className="text-right font-medium text-slate-800">{v}</span>
  </div>
)

export function useUnits() {
  const units = useDoc((s) => s.doc.units)
  const k = units === 'in' ? 1 / 25.4 : 1
  return { units, len: (v: number, d = 3) => `${fmt(v * k, d)} ${units}`, area: (v: number) => `${fmt(v * k * k, 2)} ${units}²`, vol: (v: number) => `${fmt(v * k * k * k, 2)} ${units}³` }
}

export function PropertiesPanel() {
  const sel = useUI((s) => s.sel)
  const build = useDoc((s) => s.build)
  const doc = useDoc((s) => s.doc)
  const u = useUnits()
  const body = bodyOf(build, (sel.find((s) => 'body' in s) as { body: string } | undefined)?.body ?? build?.bodies[0]?.id ?? '')
  const mat = body ? getMaterial(body.material) : null
  const solids = (build?.bodies ?? []).filter((b) => !b.surface)
  const totalMass = solids.reduce((s, b) => s + (b.volume / 1000) * getMaterial(b.material).density, 0)
  const s0 = sel[0]
  return (
    <>
      <Panel title="Properties">
        {body && mat ? (
          <>
            <div className="mb-1 font-semibold text-slate-900">{body.name}</div>
            <div className="mb-2 flex items-center gap-1">
              <span className="text-slate-500">Material</span>
              <select className="ml-auto max-w-[130px] rounded border border-slate-300 bg-white px-1 py-0.5" value={body.material} onChange={(e) => setBodyMeta(body.id, { material: e.target.value, appearance: getMaterial(e.target.value).appearance })}>
                {MATERIALS.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
              </select>
            </div>
            <KV k="Density" v={`${mat.density.toFixed(2)} g/cm³`} />
            <KV k="Volume" v={u.vol(body.volume)} />
            <KV k="Mass" v={body.surface ? '—' : `${fmt((body.volume / 1000) * mat.density, 2)} g`} />
            <KV k="Surface area" v={u.area(body.area)} />
            <KV k="Size (X×Y×Z)" v={`${fmt(body.max[0] - body.min[0], 1)} × ${fmt(body.max[1] - body.min[1], 1)} × ${fmt(body.max[2] - body.min[2], 1)}`} />
            <KV k="Faces / Edges" v={`${body.analysis.groups.length} / ${body.analysis.edges.length}`} />
            <KV k="Triangles" v={body.mesh.indices.length / 3} />
          </>
        ) : (
          <div className="text-slate-500">No bodies yet.</div>
        )}
        {solids.length > 1 && <KV k="Assembly mass" v={`${fmt(totalMass, 2)} g`} />}
      </Panel>
      {s0 && (s0.k === 'face' || s0.k === 'edge') && (
        <Panel title="Selection">
          {s0.k === 'face' &&
            (() => {
              const g = bodyOf(build, s0.body)?.analysis.groups[s0.group]
              return g ? (
                <>
                  <KV k="Face type" v={g.kind === 'plane' ? 'Planar' : g.kind === 'cylinder' ? (g.concave ? 'Cylindrical (hole)' : 'Cylindrical') : 'Curved'} />
                  <KV k="Area" v={u.area(g.area)} />
                  {g.kind === 'plane' && <KV k="Normal" v={g.normal.map((x) => fmt(x, 2)).join(', ')} />}
                  {g.radius && <KV k="Diameter" v={u.len(g.radius * 2)} />}
                  {g.axisMax !== undefined && <KV k="Length" v={u.len(g.axisMax - g.axisMin!)} />}
                </>
              ) : null
            })()}
          {s0.k === 'edge' &&
            (() => {
              const e = bodyOf(build, s0.body)?.analysis.edges[s0.chain]
              return e ? (
                <>
                  <KV k="Edge length" v={u.len(e.length)} />
                  <KV k="Type" v={e.closed ? 'Closed loop' : 'Open'} />
                  <KV k="Convexity" v={e.convex ? 'Convex' : 'Concave'} />
                </>
              ) : null
            })()}
        </Panel>
      )}
      {doc.params.length > 0 && (
        <Panel title="Parameters">
          {doc.params.slice(0, 10).map((p) => (
            <KV key={p.name} k={p.name} v={<span className="font-mono">{+(build?.ctx[p.name] ?? 0).toFixed(3)}</span>} />
          ))}
          <button className="mt-1 text-blue-600 hover:underline" onClick={() => useUI.getState().set({ dialog: { kind: 'params' } })}>
            Edit parameters (fx)…
          </button>
        </Panel>
      )}
    </>
  )
}

export function MeasurePanel() {
  const tool = useUI((s) => s.tool)
  const m = useUI((s) => s.measure)
  const build = useDoc((s) => s.build)
  const u = useUnits()
  if (tool !== 'measure') return null
  const ents = m.entities
  const faces = ents.filter((e) => e.k === 'face') as { k: 'face'; body: string; group: number }[]
  const getG = (f: { body: string; group: number }) => bodyOf(build, f.body)?.analysis.groups[f.group]
  let angle: number | null = null
  if (faces.length >= 2) {
    const a = getG(faces[0])
    const b = getG(faces[1])
    if (a && b) angle = deg(Math.acos(Math.max(-1, Math.min(1, dot(a.normal, b.normal)))))
  }
  const body = bodyOf(build, (ents.find((e) => 'body' in e) as { body: string } | undefined)?.body ?? '')
  return (
    <Panel title="Measure" onClose={() => useUI.getState().set({ tool: null, measure: { pts: [], mode: 'point', entities: [] } })}>
      <div className="mb-1 text-slate-500">Click points, vertices or edge ends. Two picks give distance and deltas.</div>
      {m.pts.length === 2 ? (
        <>
          <KV k="Distance" v={u.len(dist(m.pts[0], m.pts[1]))} />
          <KV k="ΔX / ΔY / ΔZ" v={(sub(m.pts[1], m.pts[0]) as V3).map((x) => fmt(Math.abs(x), 3)).join(' / ')} />
        </>
      ) : (
        <div className="text-slate-400">{m.pts.length}/2 points</div>
      )}
      {angle !== null && <KV k="Angle between faces" v={`${fmt(angle, 2)}°`} />}
      {faces[0] && getG(faces[0]) && <KV k="Face area" v={u.area(getG(faces[0])!.area)} />}
      {body && (
        <>
          <KV k={`${body.name} volume`} v={u.vol(body.volume)} />
          <KV k="Mass" v={`${fmt((body.volume / 1000) * getMaterial(body.material).density, 3)} g`} />
          <KV k="Area" v={u.area(body.area)} />
        </>
      )}
      <button className="mt-2 rounded border border-slate-300 px-2 py-0.5 hover:bg-slate-100" onClick={() => useUI.getState().set({ measure: { pts: [], mode: 'point', entities: [] } })}>
        Clear
      </button>
    </Panel>
  )
}

export function SectionPanel() {
  const s = useUI((st) => st.section)
  const build = useDoc((st) => st.build)
  const u = useUnits()
  const area = useMemo(() => {
    if (!s.on || !build) return null
    try {
      const M = getM()
      let total = 0
      for (const b of build.bodies) {
        if (b.surface) continue
        const { pos, tris } = weld(b.mesh)
        const m = manifoldFromMesh(M, pos, tris)
        const axisN = s.axis === 'x' ? [1, 0, 0] : s.axis === 'y' ? [0, 1, 0] : [0, 0, 1]
        // rotate so the section axis becomes Z for slice()
        const rot = s.axis === 'z' ? m : s.axis === 'x' ? m.rotate([0, -90, 0]) : m.rotate([90, 0, 0])
        const z = s.offset
        void axisN
        const cs = rot.slice(z)
        total += cs.area()
        cs.delete()
        if (rot !== m) rot.delete()
        m.delete()
      }
      return total
    } catch {
      return null
    }
  }, [s.on, s.axis, s.offset, build])
  if (!s.on) return null
  let min = -50
  let max = 50
  const ai = s.axis === 'x' ? 0 : s.axis === 'y' ? 1 : 2
  if (build?.bodies.length) {
    min = Math.min(...build.bodies.map((b) => b.min[ai]))
    max = Math.max(...build.bodies.map((b) => b.max[ai]))
  }
  return (
    <Panel title="Section Analysis" onClose={() => useUI.getState().set({ section: { ...s, on: false } })}>
      <div className="mb-2 flex gap-1">
        {(['x', 'y', 'z'] as const).map((a) => (
          <button key={a} className={`flex-1 rounded border px-2 py-0.5 uppercase ${s.axis === a ? 'border-blue-500 bg-blue-50 text-blue-700' : 'border-slate-300 hover:bg-slate-100'}`} onClick={() => useUI.getState().set({ section: { ...s, axis: a, offset: 0 } })}>
            {a}
          </button>
        ))}
      </div>
      <input type="range" className="w-full" min={min - 1} max={max + 1} step={0.1} value={s.offset} onChange={(e) => useUI.getState().set({ section: { ...s, offset: Number(e.target.value) } })} />
      <KV k="Offset" v={u.len(s.offset, 2)} />
      {area !== null && <KV k="Cross-section area" v={u.area(area)} />}
      <label className="mt-1 flex items-center gap-2">
        <input type="checkbox" checked={s.flip} onChange={(e) => useUI.getState().set({ section: { ...s, flip: e.target.checked } })} /> Flip side
      </label>
    </Panel>
  )
}

void norm
