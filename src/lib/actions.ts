import { useDoc } from '../store/doc'
import { useUI, type Sel } from '../store/ui'
import type { Doc, Feature, FeatureKind, PlaneDef, Sketch } from '../kernel/types'
import { ORIGIN_PLANES, planeY } from '../kernel/sketch'
import { planeOfSel, sketchFromFace, bodyOf } from './geom'
import { downloadText } from './files'

export const FEATURE_LABEL: Record<FeatureKind, string> = {
  sketch: 'Sketch',
  extrude: 'Extrude',
  revolve: 'Revolve',
  sweep: 'Sweep',
  loft: 'Loft',
  primitive: 'Primitive',
  text: 'Text',
  hole: 'Hole',
  chamfer: 'Chamfer',
  fillet: 'Fillet',
  shell: 'Shell',
  draft: 'Draft',
  scale: 'Scale',
  combine: 'Combine',
  split: 'Split Body',
  move: 'Move/Copy',
  rectPattern: 'Rectangular Pattern',
  circPattern: 'Circular Pattern',
  mirror: 'Mirror',
  cplane: 'Plane',
  caxis: 'Axis',
  sheet: 'Sheet Metal',
  surface: 'Surface',
  thicken: 'Thicken',
}

const doc = () => useDoc.getState().doc
const build = () => useDoc.getState().build

export function nextName(d: Doc, kind: FeatureKind, label?: string): string {
  const n = d.features.filter((f) => f.kind === kind).length + 1
  return `${label ?? FEATURE_LABEL[kind]}${n}`
}

// ───────── sketches ─────────
export function pickSketchPlane() {
  const ui = useUI.getState()
  ui.set({
    tool: null,
    pick: {
      mode: 'plane',
      label: 'Select a plane or planar face to sketch on',
      onPick: (s) => {
        const pl = planeOfSel(build(), s)
        if (!pl) return ui.notify('Pick a planar face or an origin plane', 'error')
        useUI.getState().set({ pick: null })
        createSketch(pl.plane, pl.ref)
      },
    },
  })
}

export function createSketch(plane: PlaneDef, planeRef?: string, preset?: (sk: Sketch) => void): string {
  const d = doc()
  const id = `sketch${d.counter}`
  const name = nextName(d, 'sketch')
  useDoc.getState().commit('Create Sketch', (dd) => {
    const sk: Sketch = { id, name, plane, planeRef, points: {}, entities: [], constraints: [] }
    preset?.(sk)
    dd.sketches[id] = sk
    dd.features.splice(dd.rollback, 0, { id: `f_${id}`, name, kind: 'sketch', sketchId: id })
    dd.rollback++
    dd.counter++
  })
  enterSketch(id)
  return id
}

export function enterSketch(id: string) {
  const sk = doc().sketches[id]
  if (!sk) return
  const b = build()
  const plane = b?.sketches[id]?.plane ?? sk.plane
  useUI.getState().set({
    sketch: { sketchId: id, tool: 'select', temp: [], tempIds: [], sel: [], polySides: 6, cursor: null },
    tool: null,
    pick: null,
    dialog: null,
    sel: [],
  })
  useUI.getState().requestView({ kind: 'sketch', dir: plane.n, up: planeY(plane) })
}

export function finishSketch() {
  useUI.getState().set({ sketch: null })
  useUI.getState().requestView({ kind: 'home' })
}

export function pressPull(sel: Sel) {
  if (sel.k !== 'face') return useUI.getState().notify('Select a planar face first', 'error')
  const b = build()
  const body = bodyOf(b, sel.body)
  const g = body?.analysis.groups[sel.group]
  if (!b || !body || !g || g.kind !== 'plane') return useUI.getState().notify('Press/Pull works on planar faces', 'error')
  const d = doc()
  const sid = `sketch${d.counter}`
  const sk = sketchFromFace(b, sel.body, sel.group, sid, `PP Sketch`)
  if (!sk) return
  const draft: Feature = {
    id: `extrude${d.counter + 1}`,
    name: nextName(d, 'extrude', 'PressPull'),
    kind: 'extrude',
    sketchId: sid,
    distance: '5',
    distance2: '0',
    direction: 'one',
    op: 'join',
    taper: '0',
    target: sel.body,
  }
  // the helper sketch is committed on OK
  useDoc.getState().live((dd) => {
    dd.sketches[sid] = sk
  })
  useUI.getState().set({ dialog: { kind: 'extrude', draft, mode: 'new', featureId: 'pp' }, tool: null })
  useDoc.getState().setPreview(draft)
}

// ───────── feature dialogs ─────────
export function defaultFeature(kind: FeatureKind, sel?: Sel[]): Feature | null {
  const d = doc()
  const b = build()
  const id = `${kind}${d.counter}`
  const name = nextName(d, kind)
  const sketches = d.features.filter((f) => f.kind === 'sketch').map((f) => (f as Extract<Feature, { kind: 'sketch' }>).sketchId)
  const lastSk = sketches[sketches.length - 1] ?? ''
  const selBody = sel?.find((s) => s.k === 'body' || s.k === 'face' || s.k === 'edge') as { body?: string } | undefined
  const body = selBody?.body ?? b?.bodies[0]?.id ?? ''
  const XY = ORIGIN_PLANES.XY
  const base = { id, name }
  switch (kind) {
    case 'extrude':
      return { ...base, kind, sketchId: lastSk, distance: '10', distance2: '0', direction: 'one', op: b?.bodies.length ? 'join' : 'newbody', taper: '0' }
    case 'revolve':
      return { ...base, kind, sketchId: lastSk, axis: 'y', angle: '360', op: b?.bodies.length ? 'join' : 'newbody' }
    case 'sweep':
      return { ...base, kind, profileId: sketches[sketches.length - 2] ?? lastSk, pathId: lastSk, op: 'newbody' }
    case 'loft':
      return { ...base, kind, sketchIds: sketches.slice(-2), op: 'newbody' }
    case 'primitive':
      return { ...base, kind, shape: 'box', plane: XY, cx: '0', cy: '0', a: '20', b: '20', c: '20', op: 'newbody' }
    case 'text':
      return { ...base, kind, text: 'FUSION', plane: XY, cx: '0', cy: '0', height: '8', depth: '1', op: 'newbody' }
    case 'hole':
      return { ...base, kind, holeType: 'simple', points: [], dir: [0, 0, -1], diameter: '5', depth: '10', cboreDia: '9', cboreDepth: '4', csinkDia: '10', csinkAngle: '90' }
    case 'chamfer':
      return { ...base, kind, edges: [], mode: 'equal', d: '1', d2: '1', angle: '45' }
    case 'fillet':
      return { ...base, kind, edges: [], radius: '2' }
    case 'shell':
      return { ...base, kind, body, faces: [], thickness: '2' }
    case 'draft':
      return { ...base, kind, body, faces: [], angle: '5', pull: [0, 0, 1], neutral: '0' }
    case 'scale':
      return { ...base, kind, body, factor: '1.5' }
    case 'combine':
      return { ...base, kind, target: body, tools: b?.bodies.filter((x) => x.id !== body).map((x) => x.id).slice(0, 1) ?? [], op: 'join' }
    case 'split':
      return { ...base, kind, body, plane: { origin: [0, 0, 6], x: [1, 0, 0], n: [0, 0, 1] } }
    case 'move':
      return { ...base, kind, body, tx: '10', ty: '0', tz: '0', rx: '0', ry: '0', rz: '0', copy: false }
    case 'rectPattern':
      return { ...base, kind, body, dir1: [1, 0, 0], count1: '3', dist1: '50', dir2: [0, 1, 0], count2: '1', dist2: '50' }
    case 'circPattern':
      return { ...base, kind, body, origin: [0, 0, 0], axis: [0, 0, 1], count: '4', angle: '360' }
    case 'mirror':
      return { ...base, kind, body, plane: { origin: [0, 0, 0], x: [0, 1, 0], n: [1, 0, 0] }, join: false }
    case 'cplane':
      return { ...base, kind, mode: 'offset', base: XY, offset: '10', angle: '45' }
    case 'caxis':
      return { ...base, kind, origin: [0, 0, 0], dir: [0, 0, 1] }
    case 'sheet':
      return { ...base, kind, sheetKind: 'flange', plane: XY, thickness: '2', base: '40', flange: '25', width: '30', radius: '2', angle: '90' }
    case 'surface':
      return { ...base, kind, sketchId: lastSk, mode: 'extrude', distance: '20' }
    case 'thicken': {
      const sf = d.features.filter((f) => f.kind === 'surface').pop()
      return { ...base, kind, surfaceId: sf?.id ?? '', thickness: '2' }
    }
    default:
      return null
  }
}

export function openFeature(kind: FeatureKind, sel?: Sel[], patch?: Partial<Feature>) {
  const ui = useUI.getState()
  if (ui.sketch) finishSketch()
  const draft = defaultFeature(kind, sel ?? ui.sel)
  if (!draft) return
  const full = { ...draft, ...(patch ?? {}) } as Feature
  ui.set({ dialog: { kind, draft: full, mode: 'new' }, tool: null, pick: null })
  useDoc.getState().setPreview(full)
}

export function editFeature(id: string) {
  const f = doc().features.find((x) => x.id === id)
  if (!f) return
  if (f.kind === 'sketch') return enterSketch(f.sketchId)
  const draft = structuredClone(f)
  useUI.getState().set({ dialog: { kind: f.kind, draft, mode: 'edit', featureId: id }, tool: null, pick: null, sketch: null })
  useDoc.getState().setPreview(draft)
}

export function updateDraft(patch: Partial<Feature>) {
  const ui = useUI.getState()
  if (!ui.dialog?.draft) return
  const draft = { ...ui.dialog.draft, ...patch } as Feature
  useUI.setState({ dialog: { ...ui.dialog, draft } })
  useDoc.getState().setPreview(draft)
}

export function applyDialog() {
  const ui = useUI.getState()
  const dlg = ui.dialog
  if (!dlg?.draft) return
  const draft = dlg.draft
  const st = useDoc.getState()
  const status = st.build?.status[draft.id]
  if (status && !status.ok) {
    ui.notify(`Cannot apply: ${status.error}`, 'error')
    return
  }
  useDoc.setState({ preview: null })
  st.commit(dlg.mode === 'edit' ? `Edit ${draft.name}` : `Create ${draft.name}`, (d) => {
    const idx = d.features.findIndex((f) => f.id === draft.id)
    if (idx >= 0) d.features[idx] = draft
    else {
      d.features.splice(d.rollback, 0, draft)
      d.rollback++
      d.counter++
      if (dlg.featureId === 'pp') d.counter++
    }
  })
  ui.set({ dialog: null, pick: null, sel: [] })
}

export function cancelDialog() {
  useDoc.getState().setPreview(null)
  const dlg = useUI.getState().dialog
  if (dlg?.featureId === 'pp') {
    useDoc.getState().live((d) => {
      for (const k of Object.keys(d.sketches)) if (!d.features.some((f) => f.kind === 'sketch' && f.sketchId === k) && !d.features.some((f) => f.kind === 'extrude' && f.sketchId === k)) delete d.sketches[k]
    })
  }
  useUI.getState().set({ dialog: null, pick: null })
}

export function deleteFeature(id: string) {
  useDoc.getState().commit('Delete feature', (d) => {
    const i = d.features.findIndex((f) => f.id === id)
    if (i < 0) return
    const f = d.features[i]
    d.features.splice(i, 1)
    if (i < d.rollback) d.rollback--
    if (f.kind === 'sketch') {
      const used = d.features.some((x) => 'sketchId' in x && x.sketchId === f.sketchId)
      if (!used) delete d.sketches[f.sketchId]
    }
  })
}

export function toggleSuppress(id: string) {
  useDoc.getState().commit('Suppress', (d) => {
    const f = d.features.find((x) => x.id === id)
    if (f) f.suppressed = !f.suppressed
  })
}

export function renameFeature(id: string, name: string) {
  useDoc.getState().commit('Rename', (d) => {
    const f = d.features.find((x) => x.id === id)
    if (f) f.name = name
  })
}

export function setBodyMeta(id: string, patch: Partial<Doc['bodies'][string]>) {
  useDoc.getState().commit('Change appearance', (d) => {
    d.bodies[id] = { ...(d.bodies[id] ?? {}), ...patch }
  })
}

// ───────── file ─────────
export function saveProject() {
  const d = doc()
  downloadText(`${d.name.replace(/[^\w.-]+/g, '_')}.fusionweb.json`, JSON.stringify({ app: 'FusionWeb', version: 1, doc: d }, null, 2), 'application/json')
}
