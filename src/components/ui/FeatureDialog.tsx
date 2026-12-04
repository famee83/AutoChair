import { useEffect, type ReactNode } from 'react'
import { Check, X, MousePointer2, Trash2 } from 'lucide-react'
import { useDoc } from '../../store/doc'
import { useUI, type Sel } from '../../store/ui'
import { applyDialog, cancelDialog, updateDraft } from '../../lib/actions'
import { bodyOf, edgeRefFromSel, faceRefFromSel } from '../../lib/geom'
import { evaluate } from '../../kernel/expr'
import { ORIGIN_PLANES } from '../../kernel/sketch'
import type { EdgeRef, FaceRef, Feature, Op, PlaneDef } from '../../kernel/types'
import { add, dot, mul, norm, sub, type V3 } from '../../kernel/vec'
import { Appearance } from './AppearanceDialog'

const inputCls = 'w-full rounded border border-slate-300 bg-white px-2 py-1 text-[13px] outline-none focus:border-blue-500'

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid grid-cols-[100px_1fr] items-center gap-2 py-[3px]">
      <div className="text-[12px] text-slate-600">{label}</div>
      <div>{children}</div>
    </div>
  )
}

function Expr({ value, onChange, unit }: { value: string; onChange: (v: string) => void; unit?: string }) {
  const ctx = useDoc((s) => s.build?.ctx ?? {})
  let bad = false
  let hint = ''
  try {
    const v = evaluate(value, ctx)
    if (/[A-Za-z]/.test(value)) hint = `= ${+v.toFixed(4)}`
  } catch {
    bad = true
  }
  return (
    <div className="flex items-center gap-1">
      <input className={`${inputCls} ${bad ? 'border-rose-500 bg-rose-50' : ''}`} value={value} onChange={(e) => onChange(e.target.value)} onFocus={(e) => e.target.select()} />
      {(hint || unit) && <span className="whitespace-nowrap text-[11px] text-slate-500">{hint || unit}</span>}
    </div>
  )
}

function Select<T extends string>({ value, onChange, options }: { value: T; onChange: (v: T) => void; options: { v: T; l: string }[] }) {
  return (
    <select className={inputCls} value={value} onChange={(e) => onChange(e.target.value as T)}>
      {options.map((o) => (
        <option key={o.v} value={o.v}>
          {o.l}
        </option>
      ))}
    </select>
  )
}

const OPS: { v: Op; l: string }[] = [
  { v: 'join', l: 'Join' },
  { v: 'cut', l: 'Cut' },
  { v: 'intersect', l: 'Intersect' },
  { v: 'newbody', l: 'New Body' },
]

function SketchSelect({ value, onChange, label = 'Profile' }: { value: string; onChange: (v: string) => void; label?: string }) {
  const doc = useDoc((s) => s.doc)
  const items = Object.values(doc.sketches)
  return (
    <Row label={label}>
      <Select value={value} onChange={onChange} options={[{ v: '', l: '— select sketch —' }, ...items.map((s) => ({ v: s.id, l: s.name }))]} />
    </Row>
  )
}

function BodySelect({ value, onChange, label = 'Body' }: { value: string; onChange: (v: string) => void; label?: string }) {
  const build = useDoc((s) => s.build)
  return (
    <Row label={label}>
      <Select value={value} onChange={onChange} options={[{ v: '', l: '— any —' }, ...(build?.bodies ?? []).map((b) => ({ v: b.id, l: b.name }))]} />
    </Row>
  )
}

function PlaneSelect({ value, onChange, label = 'Plane' }: { value: PlaneDef; onChange: (p: PlaneDef) => void; label?: string }) {
  const build = useDoc((s) => s.build)
  const doc = useDoc((s) => s.doc)
  const cps = doc.features.filter((f) => f.kind === 'cplane')
  const key = (['XY', 'XZ', 'YZ'] as const).find((k) => JSON.stringify(ORIGIN_PLANES[k].n) === JSON.stringify(value.n) && JSON.stringify(ORIGIN_PLANES[k].x) === JSON.stringify(value.x) && value.origin.every((v) => v === 0))
  return (
    <Row label={label}>
      <div className="flex gap-1">
        <select
          className={inputCls}
          value={key ?? 'custom'}
          onChange={(e) => {
            const v = e.target.value
            if (v in ORIGIN_PLANES) onChange(ORIGIN_PLANES[v as 'XY'])
            else if (build?.planes[v]) onChange(build.planes[v])
          }}
        >
          {!key && <option value="custom">Custom / face</option>}
          <option value="XY">XY</option>
          <option value="XZ">XZ</option>
          <option value="YZ">YZ</option>
          {cps.map((f) => (
            <option key={f.id} value={f.id}>
              {f.name}
            </option>
          ))}
        </select>
        <button
          title="Pick a face or plane in the canvas"
          className="rounded border border-slate-300 px-1.5 hover:bg-slate-100"
          onClick={() =>
            useUI.getState().set({
              pick: {
                mode: 'plane',
                label: 'Select a plane or planar face',
                onPick: (s) => {
                  const pl = planeFromSel(s)
                  if (pl) onChange(pl)
                  useUI.getState().set({ pick: null })
                },
              },
            })
          }
        >
          <MousePointer2 size={13} />
        </button>
      </div>
    </Row>
  )
}

function planeFromSel(s: Sel): PlaneDef | null {
  const build = useDoc.getState().build
  if (s.k === 'plane') return s.id in ORIGIN_PLANES ? ORIGIN_PLANES[s.id as 'XY'] : (build?.planes[s.id] ?? null)
  if (s.k === 'face') {
    const g = bodyOf(build, s.body)?.analysis.groups[s.group]
    if (!g || g.kind !== 'plane') return null
    const x = norm(sub([1, 0, 0], mul(g.normal, g.normal[0]))).every((v) => v === 0) ? ([0, 1, 0] as V3) : norm(sub([1, 0, 0], mul(g.normal, g.normal[0])))
    return { origin: g.centroid, x, n: g.normal }
  }
  return null
}

function EdgePicker({ edges, onChange }: { edges: EdgeRef[]; onChange: (e: EdgeRef[]) => void }) {
  const pick = useUI((s) => s.pick)
  const build = useDoc((s) => s.build)
  const active = pick?.mode === 'edge'
  const start = () =>
    useUI.getState().set({
      pick: {
        mode: 'edge',
        multi: true,
        label: 'Select edges (click again to deselect) — Enter to finish',
        onPick: (s) => {
          const r = edgeRefFromSel(build, s)
          if (!r) return
          const cur = (useUI.getState().dialog?.draft as { edges?: EdgeRef[] } | undefined)?.edges ?? []
          const i = cur.findIndex((e) => Math.hypot(e.mid[0] - r.mid[0], e.mid[1] - r.mid[1], e.mid[2] - r.mid[2]) < 1e-3)
          onChange(i >= 0 ? cur.filter((_, k) => k !== i) : [...cur, r])
        },
      },
    })
  return (
    <Row label="Edges">
      <div className="flex items-center gap-1">
        <button className={`rounded border px-2 py-1 text-[12px] ${active ? 'border-blue-500 bg-blue-50 text-blue-700' : 'border-slate-300 hover:bg-slate-100'}`} onClick={() => (active ? useUI.getState().set({ pick: null }) : start())}>
          {active ? 'Selecting…' : 'Select'}
        </button>
        <span className="text-[12px] text-slate-600">{edges.length} selected</span>
        {edges.length > 0 && (
          <button title="Clear" className="ml-auto text-slate-500 hover:text-rose-600" onClick={() => onChange([])}>
            <Trash2 size={13} />
          </button>
        )}
      </div>
    </Row>
  )
}

function FacePicker({ faces, onChange, label = 'Faces', multi = true }: { faces: FaceRef[]; onChange: (e: FaceRef[]) => void; label?: string; multi?: boolean }) {
  const pick = useUI((s) => s.pick)
  const build = useDoc((s) => s.build)
  const active = pick?.mode === 'face'
  const start = () =>
    useUI.getState().set({
      pick: {
        mode: 'face',
        multi,
        label: 'Select faces',
        onPick: (s) => {
          const r = faceRefFromSel(build, s)
          if (!r) return
          const cur = (useUI.getState().dialog?.draft as { faces?: FaceRef[] } | undefined)?.faces ?? []
          const i = cur.findIndex((f) => Math.hypot(f.point[0] - r.point[0], f.point[1] - r.point[1], f.point[2] - r.point[2]) < 1e-3)
          onChange(i >= 0 ? cur.filter((_, k) => k !== i) : multi ? [...cur, r] : [r])
        },
      },
    })
  return (
    <Row label={label}>
      <div className="flex items-center gap-1">
        <button className={`rounded border px-2 py-1 text-[12px] ${active ? 'border-blue-500 bg-blue-50 text-blue-700' : 'border-slate-300 hover:bg-slate-100'}`} onClick={() => (active ? useUI.getState().set({ pick: null }) : start())}>
          {active ? 'Selecting…' : 'Select'}
        </button>
        <span className="text-[12px] text-slate-600">{faces.length} selected</span>
        {faces.length > 0 && (
          <button className="ml-auto text-slate-500 hover:text-rose-600" onClick={() => onChange([])}>
            <Trash2 size={13} />
          </button>
        )}
      </div>
    </Row>
  )
}

const AXES: { v: string; l: string; d: V3 }[] = [
  { v: '+z', l: '+Z', d: [0, 0, 1] },
  { v: '-z', l: '−Z', d: [0, 0, -1] },
  { v: '+x', l: '+X', d: [1, 0, 0] },
  { v: '-x', l: '−X', d: [-1, 0, 0] },
  { v: '+y', l: '+Y', d: [0, 1, 0] },
  { v: '-y', l: '−Y', d: [0, -1, 0] },
]
function DirSelect({ value, onChange, label }: { value: V3; onChange: (v: V3) => void; label: string }) {
  const cur = AXES.find((a) => a.d.every((x, i) => x === value[i]))?.v ?? 'custom'
  return (
    <Row label={label}>
      <Select value={cur} onChange={(v) => onChange(AXES.find((a) => a.v === v)!.d)} options={[...AXES.map((a) => ({ v: a.v, l: a.l })), ...(cur === 'custom' ? [{ v: 'custom', l: 'Custom' }] : [])]} />
    </Row>
  )
}

export function FeatureDialog() {
  const dlg = useUI((s) => s.dialog)
  const status = useDoc((s) => (dlg?.draft ? s.build?.status[dlg.draft.id] : undefined))
  useEffect(() => {
    if (!dlg || dlg.kind === 'appearance' || dlg.kind === 'params' || dlg.kind === 'about') return
    const h = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement).tagName
      if (e.key === 'Escape') cancelDialog()
      if (e.key === 'Enter' && tag !== 'BUTTON') {
        if (useUI.getState().pick) useUI.getState().set({ pick: null })
        else applyDialog()
      }
    }
    window.addEventListener('keydown', h)
    return () => window.removeEventListener('keydown', h)
  }, [dlg])
  if (!dlg) return null
  if (dlg.kind === 'appearance') return <Appearance />
  if (!dlg.draft) return null
  const f = dlg.draft
  const u = (p: Record<string, unknown>) => updateDraft(p as Partial<Feature>)
  const title = f.name
  let body: ReactNode = null
  const g = f as Record<string, any>

  switch (f.kind) {
    case 'extrude':
      body = (
        <>
          <SketchSelect value={f.sketchId} onChange={(v) => u({ sketchId: v })} />
          <Row label="Direction">
            <Select value={f.direction} onChange={(v) => u({ direction: v })} options={[{ v: 'one', l: 'One Side' }, { v: 'two', l: 'Two Sides' }, { v: 'sym', l: 'Symmetric' }]} />
          </Row>
          <Row label="Distance"><Expr value={f.distance} onChange={(v) => u({ distance: v })} unit="mm" /></Row>
          {f.direction === 'two' && <Row label="Distance 2"><Expr value={f.distance2} onChange={(v) => u({ distance2: v })} unit="mm" /></Row>}
          <Row label="Taper Angle"><Expr value={f.taper} onChange={(v) => u({ taper: v })} unit="deg" /></Row>
          <Row label="Operation"><Select value={f.op} onChange={(v) => u({ op: v })} options={OPS} /></Row>
          <BodySelect label="Target body" value={f.target ?? ''} onChange={(v) => u({ target: v || undefined })} />
          <Row label="Flip"><input type="checkbox" checked={!!f.flip} onChange={(e) => u({ flip: e.target.checked })} /></Row>
        </>
      )
      break
    case 'revolve':
      body = (
        <>
          <SketchSelect value={f.sketchId} onChange={(v) => u({ sketchId: v })} />
          <Row label="Axis"><Select value={f.axis} onChange={(v) => u({ axis: v })} options={[{ v: 'y', l: 'Sketch Y axis' }, { v: 'x', l: 'Sketch X axis' }]} /></Row>
          <Row label="Angle"><Expr value={f.angle} onChange={(v) => u({ angle: v })} unit="deg" /></Row>
          <Row label="Operation"><Select value={f.op} onChange={(v) => u({ op: v })} options={OPS} /></Row>
        </>
      )
      break
    case 'sweep':
      body = (
        <>
          <SketchSelect label="Profile" value={f.profileId} onChange={(v) => u({ profileId: v })} />
          <SketchSelect label="Path" value={f.pathId} onChange={(v) => u({ pathId: v })} />
          <Row label="Operation"><Select value={f.op} onChange={(v) => u({ op: v })} options={OPS} /></Row>
        </>
      )
      break
    case 'loft':
      body = (
        <>
          <div className="mb-1 text-[12px] text-slate-600">Profiles (in order)</div>
          <LoftList ids={f.sketchIds} onChange={(v) => u({ sketchIds: v })} />
          <Row label="Operation"><Select value={f.op} onChange={(v) => u({ op: v })} options={OPS} /></Row>
        </>
      )
      break
    case 'primitive':
      body = (
        <>
          <Row label="Shape"><Select value={f.shape} onChange={(v) => u({ shape: v })} options={[{ v: 'box', l: 'Box' }, { v: 'cylinder', l: 'Cylinder' }, { v: 'sphere', l: 'Sphere' }, { v: 'torus', l: 'Torus' }, { v: 'pipe', l: 'Pipe' }]} /></Row>
          <PlaneSelect value={f.plane} onChange={(p) => u({ plane: p })} />
          <Row label="Center X"><Expr value={f.cx} onChange={(v) => u({ cx: v })} unit="mm" /></Row>
          <Row label="Center Y"><Expr value={f.cy} onChange={(v) => u({ cy: v })} unit="mm" /></Row>
          <Row label={f.shape === 'box' ? 'Length' : f.shape === 'torus' ? 'Major Ø' : 'Diameter'}><Expr value={f.a} onChange={(v) => u({ a: v })} unit="mm" /></Row>
          {f.shape !== 'sphere' && <Row label={f.shape === 'box' ? 'Width' : f.shape === 'cylinder' ? 'Height' : f.shape === 'torus' ? 'Minor Ø' : 'Wall'}><Expr value={f.b} onChange={(v) => u({ b: v })} unit="mm" /></Row>}
          {(f.shape === 'box' || f.shape === 'pipe') && <Row label={f.shape === 'box' ? 'Height' : 'Length'}><Expr value={f.c} onChange={(v) => u({ c: v })} unit="mm" /></Row>}
          <Row label="Operation"><Select value={f.op} onChange={(v) => u({ op: v })} options={OPS} /></Row>
        </>
      )
      break
    case 'text':
      body = (
        <>
          <Row label="Text"><input className={inputCls} value={f.text} onChange={(e) => u({ text: e.target.value })} /></Row>
          <PlaneSelect value={f.plane} onChange={(p) => u({ plane: p })} />
          <Row label="Position X"><Expr value={f.cx} onChange={(v) => u({ cx: v })} unit="mm" /></Row>
          <Row label="Position Y"><Expr value={f.cy} onChange={(v) => u({ cy: v })} unit="mm" /></Row>
          <Row label="Height"><Expr value={f.height} onChange={(v) => u({ height: v })} unit="mm" /></Row>
          <Row label="Depth"><Expr value={f.depth} onChange={(v) => u({ depth: v })} unit="mm" /></Row>
          <Row label="Operation"><Select value={f.op} onChange={(v) => u({ op: v })} options={OPS} /></Row>
        </>
      )
      break
    case 'hole':
      body = <HoleForm f={f} u={u} />
      break
    case 'chamfer':
      body = (
        <>
          <EdgePicker edges={f.edges} onChange={(e) => u({ edges: e })} />
          <Row label="Type"><Select value={f.mode} onChange={(v) => u({ mode: v })} options={[{ v: 'equal', l: 'Equal Distance' }, { v: 'two', l: 'Two Distances' }, { v: 'angle', l: 'Distance and Angle' }]} /></Row>
          <Row label="Distance"><Expr value={f.d} onChange={(v) => u({ d: v })} unit="mm" /></Row>
          {f.mode === 'two' && <Row label="Distance 2"><Expr value={f.d2} onChange={(v) => u({ d2: v })} unit="mm" /></Row>}
          {f.mode === 'angle' && <Row label="Angle"><Expr value={f.angle} onChange={(v) => u({ angle: v })} unit="deg" /></Row>}
        </>
      )
      break
    case 'fillet':
      body = (
        <>
          <EdgePicker edges={f.edges} onChange={(e) => u({ edges: e })} />
          <Row label="Radius"><Expr value={f.radius} onChange={(v) => u({ radius: v })} unit="mm" /></Row>
        </>
      )
      break
    case 'shell':
      body = (
        <>
          <BodySelect value={f.body} onChange={(v) => u({ body: v })} />
          <FacePicker label="Open faces" faces={f.faces} onChange={(x) => u({ faces: x })} />
          <Row label="Thickness"><Expr value={f.thickness} onChange={(v) => u({ thickness: v })} unit="mm" /></Row>
          <div className="mt-1 text-[11px] text-slate-500">Hollowing uses a Minkowski offset and may take a moment on complex bodies.</div>
        </>
      )
      break
    case 'draft':
      body = (
        <>
          <BodySelect value={f.body} onChange={(v) => u({ body: v })} />
          <FacePicker faces={f.faces} onChange={(x) => u({ faces: x })} />
          <DirSelect label="Pull direction" value={f.pull} onChange={(v) => u({ pull: v })} />
          <Row label="Neutral plane"><Expr value={f.neutral} onChange={(v) => u({ neutral: v })} unit="mm" /></Row>
          <Row label="Angle"><Expr value={f.angle} onChange={(v) => u({ angle: v })} unit="deg" /></Row>
        </>
      )
      break
    case 'scale':
      body = (
        <>
          <BodySelect value={f.body} onChange={(v) => u({ body: v })} />
          <Row label="Factor"><Expr value={f.factor} onChange={(v) => u({ factor: v })} /></Row>
          <Row label="Copy"><input type="checkbox" checked={!!f.copy} onChange={(e) => u({ copy: e.target.checked })} /></Row>
        </>
      )
      break
    case 'combine':
      body = <CombineForm f={f} u={u} />
      break
    case 'split':
      body = (
        <>
          <BodySelect value={f.body} onChange={(v) => u({ body: v })} />
          <PlaneSelect label="Splitting plane" value={f.plane} onChange={(p) => u({ plane: p })} />
          <Row label="Offset">
            <input type="range" min={-100} max={100} step={0.5} value={dot(f.plane.origin, norm(f.plane.n))} onChange={(e) => u({ plane: { ...f.plane, origin: mul(norm(f.plane.n), Number(e.target.value)) } })} className="w-full" />
          </Row>
        </>
      )
      break
    case 'move':
      body = (
        <>
          <BodySelect value={f.body} onChange={(v) => u({ body: v })} />
          <div className="grid grid-cols-3 gap-1">
            {(['tx', 'ty', 'tz'] as const).map((k) => (
              <div key={k}>
                <div className="text-[10px] text-slate-500">{k.toUpperCase()} (mm)</div>
                <Expr value={g[k]} onChange={(v) => u({ [k]: v })} />
              </div>
            ))}
            {(['rx', 'ry', 'rz'] as const).map((k) => (
              <div key={k}>
                <div className="text-[10px] text-slate-500">{k.toUpperCase()} (°)</div>
                <Expr value={g[k]} onChange={(v) => u({ [k]: v })} />
              </div>
            ))}
          </div>
          <Row label="Create copy"><input type="checkbox" checked={!!f.copy} onChange={(e) => u({ copy: e.target.checked })} /></Row>
        </>
      )
      break
    case 'rectPattern':
      body = (
        <>
          <BodySelect value={f.body} onChange={(v) => u({ body: v })} />
          <DirSelect label="Direction 1" value={f.dir1} onChange={(v) => u({ dir1: v })} />
          <Row label="Count"><Expr value={f.count1} onChange={(v) => u({ count1: v })} /></Row>
          <Row label="Spacing"><Expr value={f.dist1} onChange={(v) => u({ dist1: v })} unit="mm" /></Row>
          <DirSelect label="Direction 2" value={f.dir2} onChange={(v) => u({ dir2: v })} />
          <Row label="Count"><Expr value={f.count2} onChange={(v) => u({ count2: v })} /></Row>
          <Row label="Spacing"><Expr value={f.dist2} onChange={(v) => u({ dist2: v })} unit="mm" /></Row>
        </>
      )
      break
    case 'circPattern':
      body = (
        <>
          <BodySelect value={f.body} onChange={(v) => u({ body: v })} />
          <DirSelect label="Axis" value={f.axis} onChange={(v) => u({ axis: v })} />
          <Row label="Count"><Expr value={f.count} onChange={(v) => u({ count: v })} /></Row>
          <Row label="Angle"><Expr value={f.angle} onChange={(v) => u({ angle: v })} unit="deg" /></Row>
        </>
      )
      break
    case 'mirror':
      body = (
        <>
          <BodySelect value={f.body} onChange={(v) => u({ body: v })} />
          <PlaneSelect label="Mirror plane" value={f.plane} onChange={(p) => u({ plane: p })} />
          <Row label="Join result"><input type="checkbox" checked={!!f.join} onChange={(e) => u({ join: e.target.checked })} /></Row>
        </>
      )
      break
    case 'cplane':
      body = (
        <>
          <Row label="Type"><Select value={f.mode} onChange={(v) => u({ mode: v })} options={[{ v: 'offset', l: 'Offset Plane' }, { v: 'angle', l: 'Plane at Angle' }, { v: 'mid', l: 'Midplane' }]} /></Row>
          <PlaneSelect label="Base plane" value={f.base} onChange={(p) => u({ base: p })} />
          {f.mode === 'mid' && <PlaneSelect label="Second plane" value={f.base2 ?? f.base} onChange={(p) => u({ base2: p })} />}
          {f.mode !== 'mid' && <Row label="Offset"><Expr value={f.offset} onChange={(v) => u({ offset: v })} unit="mm" /></Row>}
          {f.mode === 'angle' && <Row label="Angle"><Expr value={f.angle} onChange={(v) => u({ angle: v })} unit="deg" /></Row>}
        </>
      )
      break
    case 'caxis':
      body = <AxisForm f={f} u={u} />
      break
    case 'sheet':
      body = (
        <>
          <Row label="Type"><Select value={f.sheetKind} onChange={(v) => u({ sheetKind: v })} options={[{ v: 'flange', l: 'Flange (base + bend)' }, { v: 'flat', l: 'Flat Pattern (unfold)' }]} /></Row>
          <PlaneSelect value={f.plane} onChange={(p) => u({ plane: p })} />
          <Row label="Thickness"><Expr value={f.thickness} onChange={(v) => u({ thickness: v })} unit="mm" /></Row>
          <Row label="Base length"><Expr value={f.base} onChange={(v) => u({ base: v })} unit="mm" /></Row>
          <Row label="Flange length"><Expr value={f.flange} onChange={(v) => u({ flange: v })} unit="mm" /></Row>
          <Row label="Width"><Expr value={f.width} onChange={(v) => u({ width: v })} unit="mm" /></Row>
          <Row label="Bend radius"><Expr value={f.radius} onChange={(v) => u({ radius: v })} unit="mm" /></Row>
          <Row label="Bend angle"><Expr value={f.angle} onChange={(v) => u({ angle: v })} unit="deg" /></Row>
        </>
      )
      break
    case 'surface':
      body = (
        <>
          <SketchSelect value={f.sketchId} onChange={(v) => u({ sketchId: v })} />
          <Row label="Type"><Select value={f.mode} onChange={(v) => u({ mode: v })} options={[{ v: 'extrude', l: 'Surface Extrude' }, { v: 'patch', l: 'Patch (planar)' }]} /></Row>
          {f.mode === 'extrude' && <Row label="Distance"><Expr value={f.distance} onChange={(v) => u({ distance: v })} unit="mm" /></Row>}
        </>
      )
      break
    case 'thicken':
      body = (
        <>
          <Row label="Surface">
            <Select value={f.surfaceId} onChange={(v) => u({ surfaceId: v })} options={useDoc.getState().doc.features.filter((x) => x.kind === 'surface').map((x) => ({ v: x.id, l: x.name }))} />
          </Row>
          <Row label="Thickness"><Expr value={f.thickness} onChange={(v) => u({ thickness: v })} unit="mm" /></Row>
        </>
      )
      break
  }

  return (
    <div className="absolute left-3 top-3 z-20 w-[300px] rounded-lg border border-slate-300 bg-white/97 shadow-2xl backdrop-blur">
      <div className="flex items-center justify-between rounded-t-lg bg-slate-700 px-3 py-1.5 text-[13px] font-semibold text-white">
        <span>{title}</span>
        <span className="text-[10px] font-normal opacity-70">{dlg.mode === 'edit' ? 'EDIT' : 'NEW'}</span>
      </div>
      <div className="max-h-[60vh] overflow-auto px-3 py-2">{body}</div>
      {status && !status.ok && <div className="mx-3 mb-2 rounded bg-rose-50 px-2 py-1 text-[11px] text-rose-700">⚠ {status.error}</div>}
      <div className="flex justify-end gap-2 border-t border-slate-200 px-3 py-2">
        <button className="flex items-center gap-1 rounded px-3 py-1 text-[13px] text-slate-600 hover:bg-slate-100" onClick={cancelDialog}>
          <X size={14} /> Cancel
        </button>
        <button className="flex items-center gap-1 rounded bg-blue-600 px-3 py-1 text-[13px] font-medium text-white hover:bg-blue-700" onClick={applyDialog}>
          <Check size={14} /> OK
        </button>
      </div>
    </div>
  )
}

function LoftList({ ids, onChange }: { ids: string[]; onChange: (v: string[]) => void }) {
  const doc = useDoc((s) => s.doc)
  const all = Object.values(doc.sketches)
  return (
    <div className="mb-2 space-y-0.5">
      {all.map((s) => {
        const i = ids.indexOf(s.id)
        return (
          <label key={s.id} className="flex cursor-pointer items-center gap-2 rounded px-1 py-0.5 text-[12px] hover:bg-slate-50">
            <input type="checkbox" checked={i >= 0} onChange={(e) => onChange(e.target.checked ? [...ids, s.id] : ids.filter((x) => x !== s.id))} />
            {s.name}
            {i >= 0 && <span className="ml-auto rounded bg-blue-100 px-1.5 text-[10px] text-blue-700">{i + 1}</span>}
          </label>
        )
      })}
    </div>
  )
}

function CombineForm({ f, u }: { f: Extract<Feature, { kind: 'combine' }>; u: (p: Record<string, unknown>) => void }) {
  const build = useDoc((s) => s.build)
  return (
    <>
      <BodySelect label="Target" value={f.target} onChange={(v) => u({ target: v })} />
      <div className="mb-1 text-[12px] text-slate-600">Tool bodies</div>
      <div className="mb-2 space-y-0.5">
        {(build?.bodies ?? []).filter((b) => b.id !== f.target).map((b) => (
          <label key={b.id} className="flex items-center gap-2 text-[12px]">
            <input type="checkbox" checked={f.tools.includes(b.id)} onChange={(e) => u({ tools: e.target.checked ? [...f.tools, b.id] : f.tools.filter((x) => x !== b.id) })} />
            {b.name}
          </label>
        ))}
      </div>
      <Row label="Operation"><Select value={f.op} onChange={(v) => u({ op: v })} options={[{ v: 'join', l: 'Join' }, { v: 'cut', l: 'Cut' }, { v: 'intersect', l: 'Intersect' }]} /></Row>
      <Row label="Keep tools"><input type="checkbox" checked={!!f.keepTools} onChange={(e) => u({ keepTools: e.target.checked })} /></Row>
    </>
  )
}

function AxisForm({ f, u }: { f: Extract<Feature, { kind: 'caxis' }>; u: (p: Record<string, unknown>) => void }) {
  const build = useDoc((s) => s.build)
  return (
    <>
      <Row label="From">
        <button
          className="rounded border border-slate-300 px-2 py-1 text-[12px] hover:bg-slate-100"
          onClick={() =>
            useUI.getState().set({
              pick: {
                mode: 'face',
                label: 'Select a cylindrical face (hole / boss)',
                onPick: (s) => {
                  if (s.k !== 'face') return
                  const g = bodyOf(build, s.body)?.analysis.groups[s.group]
                  if (g?.kind === 'cylinder' && g.axis && g.center) {
                    u({ origin: g.center, dir: g.axis })
                    useUI.getState().set({ pick: null })
                  } else useUI.getState().notify('Pick a cylindrical face', 'error')
                },
              },
            })
          }
        >
          Pick cylinder
        </button>
      </Row>
      <div className="text-[11px] text-slate-600">
        Origin: {f.origin.map((x) => +x.toFixed(2)).join(', ')}
        <br />
        Direction: {f.dir.map((x) => +x.toFixed(2)).join(', ')}
      </div>
      <DirSelect label="Direction" value={f.dir} onChange={(v) => u({ dir: v })} />
    </>
  )
}

function HoleForm({ f, u }: { f: Extract<Feature, { kind: 'hole' }>; u: (p: Record<string, unknown>) => void }) {
  const pick = useUI((s) => s.pick)
  const build = useDoc((s) => s.build)
  const active = pick?.mode === 'face'
  const start = () =>
    useUI.getState().set({
      pick: {
        mode: 'face',
        multi: true,
        label: 'Click on a planar face to place holes — Enter to finish',
        onPick: (s, p) => {
          if (s.k !== 'face' || !p) return
          const g = bodyOf(build, s.body)?.analysis.groups[s.group]
          if (!g || g.kind !== 'plane') return useUI.getState().notify('Holes need a planar face', 'error')
          const n = g.normal
          const d = dot(sub(p, g.centroid), n)
          const q = add(p, mul(n, -d))
          const cur = (useUI.getState().dialog?.draft as Extract<Feature, { kind: 'hole' }>).points
          updateDraft({ points: [...cur, q.map((x) => String(+x.toFixed(3))) as [string, string, string]], dir: mul(n, -1) } as never)
        },
      },
    })
  return (
    <>
      <Row label="Type"><Select value={f.holeType} onChange={(v) => u({ holeType: v })} options={[{ v: 'simple', l: 'Simple' }, { v: 'cbore', l: 'Counterbore' }, { v: 'csink', l: 'Countersink' }]} /></Row>
      <Row label="Diameter"><Expr value={f.diameter} onChange={(v) => u({ diameter: v })} unit="mm" /></Row>
      <Row label="Extent">
        <Select value={f.through ? 'through' : 'blind'} onChange={(v) => u({ through: v === 'through' })} options={[{ v: 'blind', l: 'Blind' }, { v: 'through', l: 'Through All' }]} />
      </Row>
      {!f.through && <Row label="Depth"><Expr value={f.depth} onChange={(v) => u({ depth: v })} unit="mm" /></Row>}
      {f.holeType === 'cbore' && (
        <>
          <Row label="C-bore Ø"><Expr value={f.cboreDia} onChange={(v) => u({ cboreDia: v })} unit="mm" /></Row>
          <Row label="C-bore depth"><Expr value={f.cboreDepth} onChange={(v) => u({ cboreDepth: v })} unit="mm" /></Row>
        </>
      )}
      {f.holeType === 'csink' && (
        <>
          <Row label="C-sink Ø"><Expr value={f.csinkDia} onChange={(v) => u({ csinkDia: v })} unit="mm" /></Row>
          <Row label="C-sink angle"><Expr value={f.csinkAngle} onChange={(v) => u({ csinkAngle: v })} unit="deg" /></Row>
        </>
      )}
      <Row label="Threaded"><input type="checkbox" checked={!!f.threaded} onChange={(e) => u({ threaded: e.target.checked })} /></Row>
      <Row label="Placement">
        <button className={`rounded border px-2 py-1 text-[12px] ${active ? 'border-blue-500 bg-blue-50 text-blue-700' : 'border-slate-300 hover:bg-slate-100'}`} onClick={() => (active ? useUI.getState().set({ pick: null }) : start())}>
          {active ? 'Click face…' : 'Pick on face'}
        </button>
      </Row>
      <div className="space-y-1">
        {f.points.map((p, i) => (
          <div key={i} className="grid grid-cols-[1fr_1fr_1fr_16px] items-center gap-1">
            {[0, 1, 2].map((k) => (
              <Expr key={k} value={p[k]} onChange={(v) => u({ points: f.points.map((q, j) => (j === i ? q.map((x, m) => (m === k ? v : x)) : q)) })} />
            ))}
            <button className="text-slate-400 hover:text-rose-600" onClick={() => u({ points: f.points.filter((_, j) => j !== i) })}>
              <X size={12} />
            </button>
          </div>
        ))}
        {f.points.length === 0 && <div className="text-[11px] text-slate-500">No hole centres yet — pick on a face (or type X, Y, Z).</div>}
      </div>
      <button className="mt-1 text-[11px] text-blue-600 hover:underline" onClick={() => u({ points: [...f.points, ['0', '0', '0']] })}>
        + add point manually
      </button>
    </>
  )
}
