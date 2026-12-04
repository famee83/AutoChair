import { useState, type ReactNode } from 'react'
import { Box, Boxes, ChevronDown, ChevronRight, Eye, EyeOff, FolderTree, Home, Layers3, Link2, PenLine, Plus, Settings2, Square, Axis3d, Camera, Trash2 } from 'lucide-react'
import { useDoc } from '../../store/doc'
import { useUI } from '../../store/ui'
import { enterSketch } from '../../lib/actions'
import { camState } from '../../store/anim'
import { getMaterial } from '../../kernel/materials'

function Section({ id, title, icon, children, action }: { id: string; title: string; icon: ReactNode; children: ReactNode; action?: ReactNode }) {
  const open = useUI((s) => s.treeOpen[id])
  return (
    <div>
      <div className="flex w-full items-center gap-1 px-1 py-[3px] text-left text-[12px] font-medium text-slate-700 hover:bg-slate-200/70">
        <button className="flex flex-1 items-center gap-1" onClick={() => useUI.setState((s) => ({ treeOpen: { ...s.treeOpen, [id]: !open } }))}>
          {open ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
          {icon}
          <span>{title}</span>
        </button>
        {action}
      </div>
      {open && <div className="ml-4 border-l border-slate-300/70 pl-1">{children}</div>}
    </div>
  )
}

function Eye_({ hidden, onClick }: { hidden: boolean; onClick: () => void }) {
  return (
    <button className="text-slate-500 hover:text-slate-900" onClick={(e) => (e.stopPropagation(), onClick())} title="Toggle visibility">
      {hidden ? <EyeOff size={13} /> : <Eye size={13} />}
    </button>
  )
}

function Row({ children, active, onClick, onDouble, dim }: { children: ReactNode; active?: boolean; onClick?: () => void; onDouble?: () => void; dim?: boolean }) {
  return (
    <div onClick={onClick} onDoubleClick={onDouble} className={`flex cursor-pointer items-center gap-1.5 rounded px-1 py-[2px] text-[12px] ${active ? 'bg-blue-100 text-blue-800' : 'text-slate-700 hover:bg-slate-200/70'} ${dim ? 'opacity-50' : ''}`}>
      {children}
    </div>
  )
}

export function BrowserTree() {
  const doc = useDoc((s) => s.doc)
  const build = useDoc((s) => s.build)
  const hidden = useUI((s) => s.hiddenTree)
  const sel = useUI((s) => s.sel)
  const pick = useUI((s) => s.pick)
  const isolate = useUI((s) => s.isolate)
  const [editing, setEditing] = useState<string | null>(null)
  const toggle = (k: string, def = false) => useUI.setState((s) => ({ hiddenTree: { ...s.hiddenTree, [k]: !(s.hiddenTree[k] ?? def) } }))
  const sketches = doc.features.filter((f) => f.kind === 'sketch')
  const construction = doc.features.filter((f) => f.kind === 'cplane' || f.kind === 'caxis')
  const addView = async () => {
    const name = await useUI.getState().ask('Named view', `View ${doc.namedViews.length + 1}`)
    if (!name) return
    useDoc.getState().commit('Named view', (d) => {
      d.namedViews.push({ id: `nv${d.counter++}`, name, position: camState.position, target: camState.target, ortho: useUI.getState().ortho })
    })
  }
  return (
    <div className="flex h-full w-[236px] shrink-0 flex-col border-r border-slate-300 bg-[#eef1f5]">
      <div className="flex items-center gap-1.5 border-b border-slate-300 bg-[#e3e8ef] px-2 py-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-600">
        <FolderTree size={13} /> Browser
      </div>
      <div className="flex-1 overflow-auto pb-4 text-slate-800">
        <div className="px-2 py-1.5 text-[12px] font-semibold text-slate-800">{doc.name}</div>
        <Section id="settings" title="Document Settings" icon={<Settings2 size={13} />}>
          <div className="flex items-center gap-2 px-1 py-1 text-[12px]">
            Units
            <select className="rounded border border-slate-300 bg-white px-1" value={doc.units} onChange={(e) => useDoc.getState().commit('Units', (d) => void (d.units = e.target.value as 'mm' | 'in'))}>
              <option value="mm">Millimeter</option>
              <option value="in">Inch</option>
            </select>
          </div>
          <div className="px-1 pb-1 text-[11px] text-slate-500">Default material: {getMaterial(doc.defaultMaterial).name}</div>
        </Section>
        <Section id="views" title="Named Views" icon={<Camera size={13} />} action={<button title="Save current view" onClick={addView} className="text-slate-500 hover:text-blue-600"><Plus size={13} /></button>}>
          {[
            { n: 'Home', d: [1, -1, 0.85] },
            { n: 'Top', d: [0, 0, 1] },
            { n: 'Front', d: [0, -1, 0] },
            { n: 'Right', d: [1, 0, 0] },
          ].map((v) => (
            <Row key={v.n} onClick={() => useUI.getState().requestView({ kind: v.n === 'Home' ? 'home' : 'dir', dir: v.d as [number, number, number] })}>
              <Home size={12} /> {v.n}
            </Row>
          ))}
          {doc.namedViews.map((v) => (
            <Row key={v.id} onClick={() => (useUI.getState().set({ ortho: !!v.ortho }), useUI.getState().requestView({ kind: 'named', position: v.position, target: v.target }))}>
              <Camera size={12} /> {v.name}
              <button className="ml-auto text-slate-400 hover:text-rose-600" onClick={(e) => (e.stopPropagation(), useDoc.getState().commit('Delete view', (d) => void (d.namedViews = d.namedViews.filter((x) => x.id !== v.id))))}>
                <Trash2 size={11} />
              </button>
            </Row>
          ))}
        </Section>
        <Section id="origin" title="Origin" icon={<Axis3d size={13} />} action={<Eye_ hidden={!!hidden['origin']} onClick={() => toggle('origin')} />}>
          {(['XY', 'XZ', 'YZ'] as const).map((p) => (
            <Row key={p} active={sel.some((s) => s.k === 'plane' && s.id === p)} onClick={() => (pick ? pick.onPick({ k: 'plane', id: p }) : useUI.getState().select({ k: 'plane', id: p }))}>
              <Square size={12} className={p === 'XY' ? 'text-blue-500' : p === 'XZ' ? 'text-emerald-500' : 'text-rose-500'} /> {p} Plane
            </Row>
          ))}
          {['X', 'Y', 'Z'].map((a) => (
            <Row key={a}>
              <Axis3d size={12} className={a === 'X' ? 'text-red-500' : a === 'Y' ? 'text-green-600' : 'text-blue-600'} /> {a} Axis
            </Row>
          ))}
        </Section>
        <Section id="bodies" title={`Bodies (${build?.bodies.length ?? 0})`} icon={<Box size={13} />}>
          {build?.bodies.map((b) => (
            <Row key={b.id} active={sel.some((s) => s.k === 'body' && s.body === b.id)} onClick={() => useUI.getState().select({ k: 'body', body: b.id })} dim={hidden['body:' + b.id] || b.visible === false}>
              <Eye_ hidden={!!hidden['body:' + b.id] || b.visible === false} onClick={() => (b.visible === false ? useDoc.getState().commit('Show body', (d) => void (d.bodies[b.id] = { ...(d.bodies[b.id] ?? {}), visible: true })) : toggle('body:' + b.id))} />
              <Box size={12} className={b.surface ? 'text-violet-500' : 'text-slate-500'} />
              {editing === b.id ? (
                <input
                  autoFocus
                  defaultValue={b.name}
                  className="w-full rounded border border-blue-400 px-1"
                  onBlur={(e) => (setEditing(null), useDoc.getState().commit('Rename body', (d) => void (d.bodies[b.id] = { ...(d.bodies[b.id] ?? {}), name: e.target.value })))}
                  onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
                />
              ) : (
                <span className="flex-1 truncate" onDoubleClick={() => setEditing(b.id)}>
                  {b.name}
                </span>
              )}
              {isolate === b.id && <span className="text-[9px] text-orange-600">ISO</span>}
            </Row>
          ))}
        </Section>
        <Section id="components" title={`Components (${doc.components.length})`} icon={<Boxes size={13} />}>
          {doc.components.map((c) => (
            <div key={c.id}>
              <Row>
                <Eye_ hidden={c.bodyIds.every((id) => hidden['body:' + id])} onClick={() => c.bodyIds.forEach((id) => useUI.setState((s) => ({ hiddenTree: { ...s.hiddenTree, ['body:' + id]: !c.bodyIds.every((x) => s.hiddenTree['body:' + x]) } })))} />
                <Boxes size={12} className="text-amber-600" /> <span className="truncate">{c.name}</span>
              </Row>
              {c.bodyIds.map((id) => (
                <div key={id} className="ml-5 flex items-center gap-1 py-[1px] text-[11px] text-slate-500">
                  <Box size={10} /> {build?.bodies.find((b) => b.id === id)?.name ?? id}
                </div>
              ))}
            </div>
          ))}
          {doc.components.length === 0 && <div className="px-1 py-1 text-[11px] text-slate-400">No components</div>}
        </Section>
        <Section id="sketches" title={`Sketches (${sketches.length})`} icon={<PenLine size={13} />}>
          {sketches.map((f) => {
            const sid = (f as Extract<typeof f, { kind: 'sketch' }>).sketchId
            const used = doc.features.some((x) => 'sketchId' in x && x.sketchId === sid && x.kind !== 'sketch')
            const hiddenState = hidden['sketch:' + sid] ?? used
            return (
              <Row key={f.id} onDouble={() => enterSketch(sid)} dim={hiddenState}>
                <Eye_ hidden={hiddenState} onClick={() => toggle('sketch:' + sid, used)} />
                <PenLine size={12} className="text-blue-600" /> {doc.sketches[sid]?.name ?? f.name}
                <span className="ml-auto text-[9px] text-slate-400">{build?.sketches[sid]?.dof === 0 ? '●' : '○'}</span>
              </Row>
            )
          })}
        </Section>
        <Section id="construction" title="Construction" icon={<Layers3 size={13} />}>
          {construction.map((f) => (
            <Row key={f.id} dim={hidden[f.id]}>
              <Eye_ hidden={!!hidden[f.id]} onClick={() => toggle(f.id)} />
              {f.kind === 'cplane' ? <Square size={12} className="text-amber-500" /> : <Axis3d size={12} className="text-amber-500" />} {f.name}
            </Row>
          ))}
          {construction.length === 0 && <div className="px-1 py-1 text-[11px] text-slate-400">None</div>}
        </Section>
        <Section id="joints" title={`Joints (${doc.joints.length})`} icon={<Link2 size={13} />}>
          {doc.joints.map((j) => (
            <Row key={j.id}>
              <Link2 size={12} /> {j.name} <span className="ml-auto text-[10px] text-slate-400">{j.type}</span>
            </Row>
          ))}
          {doc.joints.length === 0 && <div className="px-1 py-1 text-[11px] text-slate-400">None</div>}
        </Section>
      </div>
    </div>
  )
}
