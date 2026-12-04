import { useDoc } from '../../store/doc'
import { useUI } from '../../store/ui'
import { useDrawingUI } from '../../store/drawing'
import { layoutViews } from './engine'
import type { DrawingView } from '../../kernel/types'

const doc = () => useDoc.getState().doc
const build = () => useDoc.getState().build

export const drawingActions = {
  addView(type: DrawingView['type']) {
    const d = doc()
    if (d.drawing.views.some((v) => v.type === type)) return useUI.getState().notify(`A ${type} view already exists`, 'info')
    useDoc.getState().commit('Add view', (dd) => {
      dd.drawing.views.push({ id: `v${dd.counter++}`, type, x: 0, y: 0, dims: type !== 'iso' })
    })
  },
  async addSection() {
    const b = build()
    if (!b?.bodies.length) return
    const mid = (b.bodies[0].min[1] + b.bodies[0].max[1]) / 2
    const v = await useUI.getState().ask('Section plane: axis, offset (mm)', `y, ${+mid.toFixed(2)}`, 'Axis x / y / z and its position — e.g. "y, 7.5"')
    if (!v) return
    const [ax, off] = v.split(',').map((s) => s.trim())
    if (!['x', 'y', 'z'].includes(ax)) return useUI.getState().notify('Axis must be x, y or z', 'error')
    useDoc.getState().commit('Section view', (dd) => {
      dd.drawing.views.push({ id: `v${dd.counter++}`, type: 'section', x: 0, y: 0, axis: ax as 'x' | 'y' | 'z', offset: Number(off) || 0, dims: true })
    })
  },
  async addDetail() {
    const d = doc()
    const parent = d.drawing.views.find((v) => v.type === 'base') ?? d.drawing.views[0]
    if (!parent) return useUI.getState().notify('Create a parent view first', 'info')
    const v = await useUI.getState().ask('Detail view: centre dx, dy, radius, zoom', '10, 0, 10, 3', 'Offsets from the parent view centre (mm of model), circle radius and magnification')
    if (!v) return
    const [cx, cy, r, z] = v.split(',').map((s) => Number(s.trim()))
    useDoc.getState().commit('Detail view', (dd) => {
      const n = dd.drawing.views.filter((x) => x.type === 'detail').length
      dd.drawing.views.push({ id: `v${dd.counter++}`, type: 'detail', x: 0, y: 0, parent: parent.id, cx: cx || 0, cy: cy || 0, r: r || 8, zoom: z || 3, label: String.fromCharCode(65 + n) })
    })
  },
  autoLayout() {
    const b = build()
    if (!b) return
    const laid = layoutViews(doc(), b)
    useDoc.getState().commit('Auto layout', (dd) => {
      dd.drawing.views.forEach((v, i) => {
        v.x = laid[i].x
        v.y = laid[i].y
      })
    })
  },
  toggle(key: 'autoDims' | 'centerlines' | 'hiddenLines') {
    useDoc.getState().commit('Drawing option', (dd) => void (dd.drawing[key] = !dd.drawing[key]))
  },
  setSheet(s: 'A4' | 'A3') {
    useDoc.getState().commit('Sheet size', (dd) => {
      dd.drawing.sheet = s
      dd.drawing.views.forEach((v) => ((v.x = 0), (v.y = 0)))
    })
  },
  toggleProjection() {
    useDoc.getState().commit('Projection', (dd) => {
      dd.drawing.title.projection = dd.drawing.title.projection === 'third' ? 'first' : 'third'
      dd.drawing.views.forEach((v) => ((v.x = 0), (v.y = 0)))
    })
  },
  async addAnnotation(type: 'note' | 'finish' | 'gdt' | 'dim') {
    const defaults = { note: 'NOTE: BREAK SHARP EDGES', finish: 'Ra 1.6', gdt: '⏥ | 0.05 | A', dim: '' }
    let text = ''
    if (type !== 'dim') {
      const v = await useUI.getState().ask(type === 'gdt' ? 'GD&T frame (segments separated by |)' : type === 'finish' ? 'Surface finish' : 'Note text', defaults[type].replace('⏥', 'FLAT'), type === 'gdt' ? 'e.g. FLAT | 0.05 | A' : undefined)
      if (v === null) return
      text = v
    }
    useDrawingUI.setState({ pending: { type, text } })
    useUI.getState().notify(type === 'dim' ? 'Click two points on the sheet' : 'Click on the sheet to place', 'info')
  },
  deleteView(id: string) {
    useDoc.getState().commit('Delete view', (dd) => void (dd.drawing.views = dd.drawing.views.filter((v) => v.id !== id)))
  },
}
