import { useDoc } from '../store/doc'
import { useUI, type SketchTool } from '../store/ui'
import type { Sketch, SketchEntity } from '../kernel/types'
import { arcAngles } from '../kernel/sketch'
import type { V2 } from '../kernel/vec'
import {
  addArc3, addCircle, addConstraint, addLine, addPolygon, addRect, addSpline, deleteEntity, deletePoint, measureDim,
  mirrorEntities, offsetEntity, sketchFillet, transformCopy, trimAt,
} from '../store/sketchOps'
import { evaluate } from '../kernel/expr'

const ui = () => useUI.getState()
const doc = () => useDoc.getState()

export function currentSketch(): Sketch | null {
  const st = ui().sketch
  if (!st) return null
  return doc().build?.sketches[st.sketchId]?.sketch ?? doc().doc.sketches[st.sketchId] ?? null
}

function patchEdit(p: Partial<NonNullable<ReturnType<typeof useUI.getState>['sketch']>>) {
  const st = ui().sketch
  if (st) ui().set({ sketch: { ...st, ...p } })
}

export function setSketchTool(tool: SketchTool) {
  patchEdit({ tool, temp: [], tempIds: [], cursor: null })
  if (tool === 'linpat') void linearPattern()
  if (tool === 'circpat') void circularPattern()
  if (tool === 'construction') toggleConstruction()
}

function mutate(label: string, fn: (sk: Sketch) => void) {
  const st = ui().sketch
  if (!st) return
  doc().commitSketch(label, st.sketchId, fn)
  const r = doc().build?.sketches[st.sketchId]
  if (r && !r.ok && r.error) {
    ui().notify(`Sketch solver: ${r.error}`, 'error')
  }
}

export function endChain() {
  patchEdit({ temp: [], tempIds: [] })
}

export function cancelSketchTool() {
  const st = ui().sketch
  if (!st) return
  if (st.temp.length || st.tempIds.length) return patchEdit({ temp: [], tempIds: [], cursor: null })
  patchEdit({ tool: 'select', sel: [] })
}

export function sketchEnter() {
  const st = ui().sketch
  if (!st) return
  if (st.tool === 'spline' && st.temp.length >= 2) {
    const pts = st.temp
    mutate('Spline', (sk) => addSpline(sk, pts))
  }
  patchEdit({ temp: [], tempIds: [] })
}

export async function sketchClick(p: V2, pid: string | null, ent: SketchEntity | null, shift: boolean) {
  const st = ui().sketch
  if (!st) return
  const t = st.tool
  switch (t) {
    case 'select': {
      const id = pid ?? ent?.id ?? null
      if (!id) return patchEdit({ sel: [] })
      patchEdit({ sel: shift ? (st.sel.includes(id) ? st.sel.filter((x) => x !== id) : [...st.sel, id]) : [id] })
      return
    }
    case 'line': {
      // tempIds = [chain start point id, current end point id]
      if (!st.temp.length) return patchEdit({ temp: [p], tempIds: [pid ?? '', pid ?? ''] })
      const a = st.temp[0]
      const ia = st.tempIds[1] || undefined
      if (Math.hypot(p[0] - a[0], p[1] - a[1]) < 1e-6) return
      let startId = ''
      let endId = ''
      mutate('Line', (sk) => {
        const id = addLine(sk, a, p, ia, pid ?? undefined)
        const e = sk.entities.find((x) => x.id === id) as Extract<SketchEntity, { type: 'line' }>
        startId = e.a
        endId = e.b
      })
      const first = st.tempIds[0] || startId
      if (pid && pid === first) return patchEdit({ temp: [], tempIds: [] })
      return patchEdit({ temp: [p], tempIds: [first, endId] })
    }
    case 'rect2':
    case 'rectc': {
      if (!st.temp.length) return patchEdit({ temp: [p], tempIds: [pid ?? ''] })
      const a = st.temp[0]
      const c: V2 = t === 'rectc' ? a : a
      const A: V2 = t === 'rectc' ? [2 * a[0] - p[0], 2 * a[1] - p[1]] : a
      const C: V2 = p
      void c
      if (Math.abs(A[0] - C[0]) < 1e-6 || Math.abs(A[1] - C[1]) < 1e-6) return
      mutate('Rectangle', (sk) => addRect(sk, A, C, t === 'rectc' ? undefined : st.tempIds[0] || undefined, pid ?? undefined))
      return patchEdit({ temp: [], tempIds: [] })
    }
    case 'circle': {
      if (!st.temp.length) return patchEdit({ temp: [p], tempIds: [pid ?? ''] })
      const c = st.temp[0]
      if (Math.hypot(p[0] - c[0], p[1] - c[1]) < 1e-6) return
      mutate('Circle', (sk) => addCircle(sk, c, p, st.tempIds[0] || undefined))
      return patchEdit({ temp: [], tempIds: [] })
    }
    case 'polygon': {
      if (!st.temp.length) return patchEdit({ temp: [p], tempIds: [] })
      const c = st.temp[0]
      if (Math.hypot(p[0] - c[0], p[1] - c[1]) < 1e-6) return
      mutate('Polygon', (sk) => addPolygon(sk, c, p, st.polySides))
      return patchEdit({ temp: [], tempIds: [] })
    }
    case 'arc3': {
      if (st.temp.length < 2) return patchEdit({ temp: [...st.temp, p], tempIds: [...st.tempIds, pid ?? ''] })
      const [s, e] = st.temp
      mutate('Arc', (sk) => {
        if (!addArc3(sk, s, e, p, st.tempIds[0] || undefined, st.tempIds[1] || undefined)) ui().notify('Points are collinear', 'error')
      })
      return patchEdit({ temp: [], tempIds: [] })
    }
    case 'spline': {
      return patchEdit({ temp: [...st.temp, p] })
    }
    case 'trim': {
      if (ent) mutate('Trim', (sk) => trimAt(sk, ent, p))
      return
    }
    case 'offset': {
      if (!ent) return
      const v = await ui().ask('Offset distance (mm)', '2', 'Positive = outward')
      if (v === null) return
      const d = Number(v)
      if (!d) return
      mutate('Offset', (sk) => {
        try {
          offsetEntity(sk, ent, d, p)
        } catch (e) {
          ui().notify((e as Error).message, 'error')
        }
      })
      return
    }
    case 'mirror': {
      if (!ent || ent.type !== 'line') return ui().notify('Click a line to mirror about (select entities first with Select)', 'info')
      const ids = st.sel.filter((id) => id !== ent.id && !id.startsWith('p'))
      if (!ids.length) return ui().notify('Select the entities to mirror first (Select tool)', 'info')
      mutate('Mirror', (sk) => {
        const e = sk.entities.find((x) => x.id === ent.id) as Extract<SketchEntity, { type: 'line' }>
        mirrorEntities(sk, ids, { a: [sk.points[e.a].x, sk.points[e.a].y], b: [sk.points[e.b].x, sk.points[e.b].y] })
      })
      return
    }
    case 'sfillet': {
      if (!pid) return ui().notify('Click a corner point', 'info')
      const v = await ui().ask('Fillet radius (mm)', '3')
      if (v === null) return
      mutate('Sketch Fillet', (sk) => {
        if (!sketchFillet(sk, pid, Number(v))) ui().notify('Cannot fillet this corner (needs two lines and a radius that fits)', 'error')
      })
      return
    }
    case 'dim':
      return dimClick(pid, ent, shift)
  }
}

async function dimClick(pid: string | null, ent: SketchEntity | null, shift: boolean) {
  const st = ui().sketch!
  const sk = currentSketch()!
  const place = async (type: 'distance' | 'hdistance' | 'vdistance' | 'radius' | 'diameter' | 'angle', refs: string[]) => {
    const cur = measureDim(sk, { type, refs })
    const v = await ui().ask(`${type === 'angle' ? 'Angle (deg)' : type === 'diameter' ? 'Diameter' : type === 'radius' ? 'Radius' : 'Distance'}`, String(+cur.toFixed(4)), 'Number or expression using parameters')
    if (v === null) return
    try {
      evaluate(v, doc().build?.ctx ?? {})
    } catch (e) {
      return ui().notify((e as Error).message, 'error')
    }
    mutate('Dimension', (s) => addConstraint(s, { type, refs, value: v, off: [0, 0] }))
    patchEdit({ tempIds: [] })
  }
  if (ent) {
    if (ent.type === 'line') {
      if (shift && st.tempIds[0] && st.tempIds[0] !== ent.id && !st.tempIds[0].startsWith('p')) return place('angle', [st.tempIds[0], ent.id])
      if (shift) return patchEdit({ tempIds: [ent.id] })
      return place('distance', [ent.a, ent.b])
    }
    if (ent.type === 'circle') return place('diameter', [ent.id])
    if (ent.type === 'arc') return place('radius', [ent.id])
  }
  if (pid) {
    const first = st.tempIds.find((x) => x.startsWith('p'))
    if (!first) return patchEdit({ tempIds: [pid] })
    if (first === pid) return
    const A = sk.points[first]
    const B = sk.points[pid]
    const type = Math.abs(A.y - B.y) < 1e-9 ? 'hdistance' : Math.abs(A.x - B.x) < 1e-9 ? 'vdistance' : 'distance'
    return place(type, [first, pid])
  }
}

export function sketchDelete() {
  const st = ui().sketch
  if (!st || !st.sel.length) return
  const ids = st.sel
  mutate('Delete', (sk) => {
    for (const id of ids) {
      if (sk.points[id]) deletePoint(sk, id)
      else if (sk.entities.some((e) => e.id === id)) deleteEntity(sk, id)
      else sk.constraints = sk.constraints.filter((c) => c.id !== id)
    }
  })
  patchEdit({ sel: [] })
}

export function toggleConstruction() {
  const st = ui().sketch
  if (!st) return
  mutate('Construction', (sk) => {
    for (const e of sk.entities) if (st.sel.includes(e.id)) e.construction = !e.construction
  })
  patchEdit({ tool: 'select' })
}

export function applyConstraint(type: 'horizontal' | 'vertical' | 'coincident' | 'equal' | 'parallel' | 'perpendicular' | 'fix') {
  const st = ui().sketch
  const sk = currentSketch()
  if (!st || !sk) return
  const sel = st.sel
  const pts = sel.filter((s) => sk.points[s])
  const ents = sel.filter((s) => sk.entities.some((e) => e.id === s))
  const lines = ents.filter((s) => sk.entities.find((e) => e.id === s)?.type === 'line')
  mutate(`Constraint ${type}`, (s) => {
    switch (type) {
      case 'horizontal':
      case 'vertical':
        if (lines.length) for (const l of lines) addConstraint(s, { type, refs: [l] })
        else if (pts.length === 2) {
          // make two points aligned via a temporary coincidence on one axis: use distance 0 (h/v)
          addConstraint(s, { type: type === 'horizontal' ? 'vdistance' : 'hdistance', refs: [pts[0], pts[1]], value: '0' })
        } else ui().notify('Select one or more lines', 'info')
        break
      case 'coincident':
        if (pts.length === 2) addConstraint(s, { type, refs: pts })
        else ui().notify('Select two points', 'info')
        break
      case 'equal':
        if (ents.length >= 2) for (let i = 1; i < ents.length; i++) addConstraint(s, { type, refs: [ents[0], ents[i]] })
        else ui().notify('Select two lines or circles', 'info')
        break
      case 'parallel':
      case 'perpendicular':
        if (lines.length === 2) addConstraint(s, { type, refs: lines })
        else ui().notify('Select two lines', 'info')
        break
      case 'fix':
        if (pts.length) for (const p of pts) addConstraint(s, { type, refs: [p] })
        else {
          // fix endpoints of selected lines
          for (const l of lines) {
            const e = s.entities.find((x) => x.id === l) as Extract<SketchEntity, { type: 'line' }>
            addConstraint(s, { type: 'fix', refs: [e.a] })
            addConstraint(s, { type: 'fix', refs: [e.b] })
          }
        }
        break
    }
  })
}

export async function linearPattern() {
  const st = ui().sketch
  if (!st) return
  const ids = st.sel.filter((s) => !s.startsWith('p'))
  if (!ids.length) {
    ui().notify('Select entities with the Select tool first', 'info')
    return patchEdit({ tool: 'select' })
  }
  const v = await ui().ask('Linear pattern: count, dx, dy', '3, 10, 0', 'Total copies including original, spacing along X and Y (mm)')
  patchEdit({ tool: 'select' })
  if (!v) return
  const [n, dx, dy] = v.split(',').map((x) => Number(x.trim()))
  if (!n || n < 2) return
  mutate('Linear Pattern', (sk) => {
    for (let i = 1; i < n; i++) transformCopy(sk, ids, (p) => [p[0] + dx * i, p[1] + dy * i])
  })
}

export async function circularPattern() {
  const st = ui().sketch
  if (!st) return
  const ids = st.sel.filter((s) => !s.startsWith('p'))
  if (!ids.length) {
    ui().notify('Select entities with the Select tool first', 'info')
    return patchEdit({ tool: 'select' })
  }
  const v = await ui().ask('Circular pattern: count, centre x, centre y, total angle', '4, 0, 0, 360')
  patchEdit({ tool: 'select' })
  if (!v) return
  const [n, cx, cy, ang] = v.split(',').map((x) => Number(x.trim()))
  if (!n || n < 2) return
  const step = Math.abs(ang) >= 359.99 ? ang / n : ang / (n - 1)
  mutate('Circular Pattern', (sk) => {
    for (let i = 1; i < n; i++) {
      const a = (step * i * Math.PI) / 180
      transformCopy(sk, ids, (p) => [cx + (p[0] - cx) * Math.cos(a) - (p[1] - cy) * Math.sin(a), cy + (p[0] - cx) * Math.sin(a) + (p[1] - cy) * Math.cos(a)])
    }
  })
}

export function editDimension(id: string) {
  const sk = currentSketch()
  const c = sk?.constraints.find((x) => x.id === id)
  if (!sk || !c) return
  void ui()
    .ask('Edit dimension', c.value ?? '', 'Number or expression')
    .then((v) => {
      if (v === null) return
      try {
        evaluate(v, doc().build?.ctx ?? {})
      } catch (e) {
        return ui().notify((e as Error).message, 'error')
      }
      mutate('Edit dimension', (s) => {
        const cc = s.constraints.find((x) => x.id === id)
        if (cc) cc.value = v
      })
    })
}

export { arcAngles }
