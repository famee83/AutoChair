import type { LucideIcon } from 'lucide-react'
import {
  ArrowDownUp, ArrowLeftRight, Axis3d, BoxSelect, Boxes, Camera, Check, ChevronsUpDown, CircleDashed, CircleDot, Combine, Copy, Crosshair, Download, Drill,
  Eraser, FileDown, FlaskConical, Flame, Frame, GitCommitHorizontal, Hammer, Image, Layers, Layers2, LayoutGrid, Link2, ListTree, Lock, Move3d, Orbit, Package, PanelTop, Pencil,
  PenLine, PenTool, Pentagon, Play, Pointer, Plus, Radius, Redo2, Ruler, Scaling, Scissors, Shapes, Slash, Sparkles, Spline, Split, Square, SquareDashedBottom, Sun, Type,
  Waypoints, Wrench, Cylinder, Circle, Triangle, Minus, Equal, MoveHorizontal, MoveVertical, Dot, Anchor, Cog, FileText, StickyNote, SeparatorVertical, Maximize2, Pipette, Layers3,
} from 'lucide-react'
import { useUI } from '../../store/ui'
import { useDoc } from '../../store/doc'
import { openFeature, pickSketchPlane, pressPull, finishSketch } from '../../lib/actions'
import { applyConstraint, setSketchTool, sketchDelete } from '../../lib/sketchTools'
import type { SketchTool } from '../../store/ui'
import { exportOBJ, exportSTL, exportStepJson } from '../../lib/exporters'
import { renderActions } from '../../workspaces/render/actions'
import { drawingActions } from '../../workspaces/drawing/actions'
import { simActions } from '../../workspaces/simulation/actions'
import { camActions } from '../../workspaces/manufacture/actions'
import { animActions } from '../../workspaces/animation/actions'
import { exportDrawingPdf } from '../../workspaces/drawing/pdf'

interface Item {
  id: string
  label: string
  icon: LucideIcon
  onClick: () => void
  active?: boolean
  disabled?: boolean
  title?: string
  accent?: boolean
}
interface Group {
  label: string
  items: Item[]
}
interface Tab {
  id: string
  label: string
  groups: Group[]
  contextual?: boolean
}

const ui = () => useUI.getState()

function toggleTool(tool: string, extra?: () => void) {
  const cur = ui().tool
  ui().set({ tool: cur === tool ? null : tool, pick: null, measure: { pts: [], mode: 'point', entities: [] } })
  extra?.()
}

function newComponent() {
  const sel = ui().sel.find((s) => 'body' in s) as { body: string } | undefined
  const bodies = useDoc.getState().build?.bodies ?? []
  const id = sel?.body ?? bodies[0]?.id
  if (!id) return ui().notify('Nothing to componentize', 'error')
  useDoc.getState().commit('New Component', (d) => {
    d.components = d.components.map((c) => ({ ...c, bodyIds: c.bodyIds.filter((x) => x !== id) }))
    const b = bodies.find((x) => x.id === id)
    d.components.push({ id: `comp${d.counter++}`, name: `${b?.name ?? 'Component'} Component`, bodyIds: [id], visible: true })
  })
}

function addJoint(type: 'rigid' | 'revolute' | 'slider') {
  const doc = useDoc.getState().doc
  if (doc.components.length < 2) return ui().notify('Create at least two components first (or load the assembly example)', 'error')
  const [a, b] = doc.components
  useDoc.getState().commit('Joint', (d) => {
    d.joints.push({ id: `j${d.counter++}`, name: `${type[0].toUpperCase()}${type.slice(1)} ${d.joints.length + 1}`, type, a: a.id, b: b.id, origin: [0, 0, 0], axis: [0, 0, 1] })
  })
}

function sketchTab(): Tab {
  const st = ui().sketch
  const tool = st?.tool
  const t = (id: SketchTool, label: string, icon: LucideIcon): Item => ({ id, label, icon, active: tool === id, onClick: () => setSketchTool(id) })
  return {
    id: 'sketch',
    label: 'SKETCH',
    contextual: true,
    groups: [
      { label: 'CREATE', items: [t('line', 'Line', Slash), t('rect2', 'Rectangle', Square), t('rectc', 'Center Rect', SquareDashedBottom), t('circle', 'Circle', Circle), t('arc3', '3-Pt Arc', Waypoints), t('polygon', 'Polygon', Pentagon), t('spline', 'Spline', Spline), t('sfillet', 'Fillet', Radius)] },
      { label: 'MODIFY', items: [t('trim', 'Trim', Scissors), t('offset', 'Offset', Layers2), t('mirror', 'Mirror', FlipIcon), t('linpat', 'Linear Pattern', LayoutGrid), t('circpat', 'Circular Pattern', Orbit), t('construction', 'Construction', Minus)] },
      {
        label: 'CONSTRAINTS',
        items: [
          { id: 'ch', label: 'Horizontal', icon: MoveHorizontal, onClick: () => applyConstraint('horizontal') },
          { id: 'cv', label: 'Vertical', icon: MoveVertical, onClick: () => applyConstraint('vertical') },
          { id: 'cc', label: 'Coincident', icon: Dot, onClick: () => applyConstraint('coincident') },
          { id: 'ce', label: 'Equal', icon: Equal, onClick: () => applyConstraint('equal') },
          { id: 'cp', label: 'Parallel', icon: SeparatorVertical, onClick: () => applyConstraint('parallel') },
          { id: 'cn', label: 'Perpendicular', icon: Crosshair, onClick: () => applyConstraint('perpendicular') },
          { id: 'cf', label: 'Fix', icon: Anchor, onClick: () => applyConstraint('fix') },
        ],
      },
      { label: 'DIMENSION', items: [t('dim', 'Sketch Dimension', Ruler), t('select', 'Select', Pointer), { id: 'del', label: 'Delete', icon: Eraser, onClick: sketchDelete }] },
      { label: 'FINISH', items: [{ id: 'fin', label: 'Finish Sketch', icon: Check, accent: true, onClick: finishSketch }] },
    ],
  }
}
const FlipIcon = ArrowLeftRight

function designTabs(): Tab[] {
  const create: Item[] = [
    { id: 'sk', label: 'Create Sketch', icon: PenLine, onClick: pickSketchPlane },
    { id: 'ex', label: 'Extrude', icon: Package, onClick: () => openFeature('extrude') },
    { id: 'rv', label: 'Revolve', icon: Orbit, onClick: () => openFeature('revolve') },
    { id: 'sw', label: 'Sweep', icon: Waypoints, onClick: () => openFeature('sweep') },
    { id: 'lf', label: 'Loft', icon: Layers, onClick: () => openFeature('loft') },
    { id: 'ho', label: 'Hole', icon: CircleDot, onClick: () => openFeature('hole') },
    { id: 'bx', label: 'Box', icon: BoxSelect, onClick: () => openFeature('primitive', undefined, { shape: 'box' } as never) },
    { id: 'cy', label: 'Cylinder', icon: Cylinder, onClick: () => openFeature('primitive', undefined, { shape: 'cylinder', a: '20', b: '30' } as never) },
    { id: 'sp', label: 'Sphere', icon: Circle, onClick: () => openFeature('primitive', undefined, { shape: 'sphere', a: '30' } as never) },
    { id: 'to', label: 'Torus', icon: CircleDashed, onClick: () => openFeature('primitive', undefined, { shape: 'torus', a: '40', b: '10' } as never) },
    { id: 'pi', label: 'Pipe', icon: Pipette, onClick: () => openFeature('primitive', undefined, { shape: 'pipe', a: '30', b: '3', c: '50' } as never) },
    { id: 'tx', label: 'Emboss Text', icon: Type, onClick: () => openFeature('text') },
  ]
  const modify: Item[] = [
    { id: 'pp', label: 'Press Pull', icon: ChevronsUpDown, onClick: () => pressPull(ui().sel[0]) },
    { id: 'fi', label: 'Fillet', icon: Radius, onClick: () => openFeature('fillet') },
    { id: 'ch', label: 'Chamfer', icon: Triangle, onClick: () => openFeature('chamfer') },
    { id: 'sh', label: 'Shell', icon: Frame, onClick: () => openFeature('shell') },
    { id: 'dr', label: 'Draft', icon: Slash, onClick: () => openFeature('draft') },
    { id: 'sc', label: 'Scale', icon: Scaling, onClick: () => openFeature('scale') },
    { id: 'co', label: 'Combine', icon: Combine, onClick: () => openFeature('combine') },
    { id: 'sb', label: 'Split Body', icon: Split, onClick: () => openFeature('split') },
    { id: 'mv', label: 'Move/Copy', icon: Move3d, onClick: () => openFeature('move') },
  ]
  const pattern: Item[] = [
    { id: 'rp', label: 'Rect Pattern', icon: LayoutGrid, onClick: () => openFeature('rectPattern') },
    { id: 'cp', label: 'Circ Pattern', icon: Orbit, onClick: () => openFeature('circPattern') },
    { id: 'mi', label: 'Mirror', icon: ArrowLeftRight, onClick: () => openFeature('mirror') },
  ]
  const construct: Item[] = [
    { id: 'op', label: 'Offset Plane', icon: Layers3, onClick: () => openFeature('cplane', undefined, { mode: 'offset' } as never) },
    { id: 'pa', label: 'Plane at Angle', icon: PanelTop, onClick: () => openFeature('cplane', undefined, { mode: 'angle' } as never) },
    { id: 'mp', label: 'Midplane', icon: Minus, onClick: () => openFeature('cplane', undefined, { mode: 'mid' } as never) },
    { id: 'ax', label: 'Axis', icon: Axis3d, onClick: () => openFeature('caxis') },
  ]
  const assemble: Item[] = [
    { id: 'nc', label: 'New Component', icon: Boxes, onClick: newComponent },
    { id: 'jr', label: 'Rigid Joint', icon: Link2, onClick: () => addJoint('rigid') },
    { id: 'jv', label: 'Revolute Joint', icon: Orbit, onClick: () => addJoint('revolute') },
    { id: 'js', label: 'Slider Joint', icon: ArrowDownUp, onClick: () => addJoint('slider') },
  ]
  const inspect: Item[] = [
    { id: 'me', label: 'Measure', icon: Ruler, active: ui().tool === 'measure', onClick: () => toggleTool('measure') },
    { id: 'se', label: 'Section Analysis', icon: Scissors, active: ui().section.on, onClick: () => ui().set({ section: { ...ui().section, on: !ui().section.on } }) },
    { id: 'pm', label: 'Change Parameters', icon: FlaskConical, onClick: () => ui().set({ dialog: { kind: 'params' } }) },
  ]
  const common: Group[] = [
    { label: 'ASSEMBLE', items: assemble },
    { label: 'INSPECT', items: inspect },
  ]
  return [
    { id: 'solid', label: 'SOLID', groups: [{ label: 'CREATE', items: create }, { label: 'MODIFY', items: modify }, { label: 'PATTERN', items: pattern }, { label: 'CONSTRUCT', items: construct }, ...common] },
    {
      id: 'surface',
      label: 'SURFACE',
      groups: [
        { label: 'CREATE', items: [
          { id: 'sk', label: 'Create Sketch', icon: PenLine, onClick: pickSketchPlane },
          { id: 'se', label: 'Surface Extrude', icon: Package, onClick: () => openFeature('surface', undefined, { mode: 'extrude' } as never) },
          { id: 'pt', label: 'Patch', icon: Square, onClick: () => openFeature('surface', undefined, { mode: 'patch' } as never) },
        ] },
        { label: 'MODIFY', items: [{ id: 'th', label: 'Thicken', icon: Layers2, onClick: () => openFeature('thicken') }] },
        { label: 'INSPECT', items: inspect },
      ],
    },
    {
      id: 'sheet',
      label: 'SHEET METAL',
      groups: [
        { label: 'CREATE', items: [
          { id: 'fl', label: 'Flange / Bend', icon: Wrench, onClick: () => openFeature('sheet', undefined, { sheetKind: 'flange' } as never) },
          { id: 'ft', label: 'Unfold / Flat Pattern', icon: FileText, onClick: () => openFeature('sheet', undefined, { sheetKind: 'flat' } as never) },
        ] },
        { label: 'INSPECT', items: inspect },
      ],
    },
    {
      id: 'mesh',
      label: 'MESH',
      groups: [
        { label: 'MESH', items: [
          { id: 'ms', label: 'Mesh Statistics', icon: Shapes, onClick: () => {
            const b = useDoc.getState().build?.bodies ?? []
            ui().notify(`${b.length} bodies · ${b.reduce((s, x) => s + x.mesh.indices.length / 3, 0)} triangles · ${b.reduce((s, x) => s + x.analysis.groups.length, 0)} faces`, 'info')
          } },
          { id: 'es', label: 'Export STL', icon: Download, onClick: () => exportSTL(useDoc.getState().build, useDoc.getState().doc.name) },
          { id: 'eo', label: 'Export OBJ', icon: Download, onClick: () => exportOBJ(useDoc.getState().build, useDoc.getState().doc.name) },
        ] },
        { label: 'INSPECT', items: inspect },
      ],
    },
    {
      id: 'utilities',
      label: 'UTILITIES',
      groups: [
        { label: 'MEASURE', items: inspect },
        { label: 'APPEARANCE', items: [{ id: 'ap', label: 'Appearance', icon: Sun, onClick: () => ui().set({ dialog: { kind: 'appearance', featureId: (ui().sel.find((s) => 'body' in s) as { body: string } | undefined)?.body } }) }] },
        { label: 'EXPORT', items: [
          { id: 'sj', label: 'STEP-JSON', icon: FileDown, onClick: () => exportStepJson(useDoc.getState().doc, useDoc.getState().build) },
          { id: 'pd', label: 'PDF Drawing', icon: FileText, onClick: () => void exportDrawingPdf() },
        ] },
      ],
    },
  ]
}

function otherTabs(ws: string): Tab[] {
  switch (ws) {
    case 'render':
      return [
        {
          id: 'appearance',
          label: 'RENDER',
          groups: [
            { label: 'APPEARANCE', items: [{ id: 'ap', label: 'Appearance', icon: Sun, onClick: () => ui().set({ dialog: { kind: 'appearance', featureId: (ui().sel.find((s) => 'body' in s) as { body: string } | undefined)?.body } }) }] },
            { label: 'ENVIRONMENT', items: (['studio', 'shop', 'soft', 'dark'] as const).map((e) => ({ id: e, label: { studio: 'Studio', shop: 'Machine Shop', soft: 'Soft Light', dark: 'Dark Room' }[e], icon: Sparkles, active: useDoc.getState().doc.scene.env === e, onClick: () => renderActions.setScene({ env: e }) })) },
            { label: 'RENDER', items: [
              { id: 'cap', label: 'In-Canvas Render', icon: Camera, accent: true, onClick: () => void renderActions.capture(2) },
              { id: 'cap4', label: 'High-Res (4×)', icon: Image, onClick: () => void renderActions.capture(4) },
              { id: 'png', label: 'Save PNG', icon: Download, onClick: () => renderActions.download('png') },
              { id: 'jpg', label: 'Save JPG', icon: Download, onClick: () => renderActions.download('jpg') },
            ] },
          ],
        },
      ]
    case 'drawing':
      return [
        {
          id: 'views',
          label: 'DRAWING',
          groups: [
            { label: 'CREATE VIEW', items: [
              { id: 'base', label: 'Base View', icon: Frame, onClick: () => drawingActions.addView('base') },
              { id: 'top', label: 'Top', icon: Frame, onClick: () => drawingActions.addView('top') },
              { id: 'right', label: 'Right', icon: Frame, onClick: () => drawingActions.addView('right') },
              { id: 'bottom', label: 'Bottom', icon: Frame, onClick: () => drawingActions.addView('bottom') },
              { id: 'iso', label: 'Isometric', icon: Package, onClick: () => drawingActions.addView('iso') },
              { id: 'sec', label: 'Section View', icon: Scissors, onClick: () => void drawingActions.addSection() },
              { id: 'det', label: 'Detail View', icon: Maximize2, onClick: () => drawingActions.addDetail() },
              { id: 'auto', label: 'Auto Layout', icon: LayoutGrid, onClick: () => drawingActions.autoLayout() },
            ] },
            { label: 'ANNOTATE', items: [
              { id: 'dim', label: 'Auto Dimensions', icon: Ruler, active: useDoc.getState().doc.drawing.autoDims, onClick: () => drawingActions.toggle('autoDims') },
              { id: 'cl', label: 'Centerlines', icon: Crosshair, active: useDoc.getState().doc.drawing.centerlines, onClick: () => drawingActions.toggle('centerlines') },
              { id: 'hl', label: 'Hidden Lines', icon: SquareDashedBottom, active: useDoc.getState().doc.drawing.hiddenLines, onClick: () => drawingActions.toggle('hiddenLines') },
              { id: 'dm', label: 'Linear Dim', icon: Ruler, onClick: () => void drawingActions.addAnnotation('dim') },
              { id: 'nt', label: 'Leader Note', icon: StickyNote, onClick: () => void drawingActions.addAnnotation('note') },
              { id: 'sf', label: 'Surface Finish', icon: Check, onClick: () => void drawingActions.addAnnotation('finish') },
              { id: 'gd', label: 'GD&T Frame', icon: BoxSelect, onClick: () => void drawingActions.addAnnotation('gdt') },
            ] },
            { label: 'SHEET', items: [
              { id: 'a4', label: 'A4', icon: FileText, active: useDoc.getState().doc.drawing.sheet === 'A4', onClick: () => drawingActions.setSheet('A4') },
              { id: 'a3', label: 'A3', icon: FileText, active: useDoc.getState().doc.drawing.sheet === 'A3', onClick: () => drawingActions.setSheet('A3') },
              { id: 'pj', label: 'Projection', icon: Frame, onClick: () => drawingActions.toggleProjection() },
            ] },
            { label: 'EXPORT', items: [{ id: 'pdf', label: 'Export PDF', icon: FileDown, accent: true, onClick: () => void exportDrawingPdf() }] },
          ],
        },
      ]
    case 'simulation':
      return [
        {
          id: 'setup',
          label: 'STATIC STRESS',
          groups: [
            { label: 'SETUP', items: [
              { id: 'fx', label: 'Fixed Constraint', icon: Lock, onClick: () => simActions.pickFixed() },
              { id: 'fo', label: 'Force Load', icon: ArrowDownUp, onClick: () => simActions.pickLoad() },
              { id: 'cl', label: 'Clear Setup', icon: Eraser, onClick: () => simActions.clear() },
            ] },
            { label: 'SOLVE', items: [{ id: 'run', label: 'Solve', icon: Play, accent: true, onClick: () => void simActions.run() }] },
            { label: 'RESULTS', items: [
              { id: 'def', label: 'Deformation', icon: Flame, active: true, onClick: () => simActions.toggleDeform() },
              { id: 'clr', label: 'Clear Results', icon: Eraser, onClick: () => simActions.clearResults() },
            ] },
          ],
        },
      ]
    case 'manufacture':
      return [
        {
          id: 'setup',
          label: 'MILLING',
          groups: [
            { label: 'SETUP', items: [
              { id: 'st', label: 'Setup / Stock', icon: Package, onClick: () => camActions.focusSetup() },
              { id: 'fl', label: 'Flip Setup', icon: ArrowDownUp, onClick: () => camActions.flip() },
            ] },
            { label: '2D', items: [
              { id: 'ct', label: '2D Contour', icon: PenTool, onClick: () => camActions.addOp('contour') },
              { id: 'pk', label: '2D Pocket', icon: Square, onClick: () => camActions.addOp('pocket') },
              { id: 'dr', label: 'Drilling', icon: Drill, onClick: () => camActions.addOp('drill') },
            ] },
            { label: 'ACTIONS', items: [
              { id: 'gn', label: 'Generate', icon: Hammer, accent: true, onClick: () => camActions.generate() },
              { id: 'sm', label: 'Simulate', icon: Play, onClick: () => camActions.simulate() },
              { id: 'pp', label: 'Post Process (.nc)', icon: FileDown, onClick: () => camActions.postProcess() },
            ] },
          ],
        },
      ]
    case 'animation':
      return [
        {
          id: 'explode',
          label: 'ANIMATION',
          groups: [
            { label: 'EXPLODE', items: [
              { id: 'ae', label: 'Auto Explode', icon: Sparkles, accent: true, onClick: () => animActions.autoExplode() },
              { id: 'rs', label: 'Reset', icon: Redo2, onClick: () => animActions.reset() },
            ] },
            { label: 'CAMERA', items: [
              { id: 'kf', label: 'Add Keyframe', icon: Plus, onClick: () => animActions.addKeyframe() },
              { id: 'ck', label: 'Clear Keys', icon: Eraser, onClick: () => animActions.clearKeys() },
              { id: 'ex', label: 'Demo Sequence', icon: Camera, onClick: () => animActions.demo() },
            ] },
            { label: 'PLAYBACK', items: [{ id: 'pl', label: 'Play', icon: Play, onClick: () => animActions.toggle() }] },
          ],
        },
      ]
  }
  return []
}

export function Ribbon() {
  const ws = useUI((s) => s.workspace)
  const tabId = useUI((s) => s.tab[ws])
  const sketching = useUI((s) => !!s.sketch)
  // re-render on state used for active highlighting
  useUI((s) => s.tool)
  useUI((s) => s.section.on)
  useUI((s) => s.sketch?.tool)
  useDoc((s) => s.doc.scene.env)
  useDoc((s) => s.doc.drawing)
  const tabs = ws === 'design' ? (sketching ? [sketchTab()] : designTabs()) : otherTabs(ws)
  const tab = tabs.find((t) => t.id === tabId) ?? tabs[0]
  return (
    <div className="select-none border-b border-slate-300 bg-[#f4f6f9]">
      <div className="flex items-end gap-0.5 bg-[#e6eaf0] px-2 pt-1">
        {tabs.map((t) => (
          <button key={t.id} onClick={() => ui().setTab(t.id)} className={`rounded-t px-3 py-1 text-[11px] font-semibold tracking-wide ${t.id === tab.id ? 'bg-[#f4f6f9] text-slate-900' : 'text-slate-500 hover:bg-white/60'} ${t.contextual ? 'text-orange-600' : ''}`}>
            {t.label}
          </button>
        ))}
        {sketching && (
          <div className="ml-3 flex items-center gap-1 pb-1 text-[11px] text-slate-500">
            Polygon sides
            <input type="number" min={3} max={32} className="w-12 rounded border border-slate-300 px-1" value={useUI.getState().sketch!.polySides} onChange={(e) => ui().set({ sketch: { ...ui().sketch!, polySides: Math.max(3, Number(e.target.value)) } })} />
            <span className="ml-2">Shift-click for multi-select · Dim: click line / circle / two points · Enter/Esc/double-click ends chain</span>
          </div>
        )}
      </div>
      <div className="flex h-[78px] items-stretch overflow-x-auto px-2 py-1">
        {tab.groups.map((g, gi) => (
          <div key={gi} className="flex flex-col border-r border-slate-300 px-1.5 last:border-0">
            <div className="flex flex-1 items-start gap-0.5">
              {g.items.map((it) => (
                <button
                  key={it.id}
                  disabled={it.disabled}
                  title={it.title ?? it.label}
                  onClick={it.onClick}
                  className={`flex h-[52px] min-w-[46px] flex-col items-center justify-center gap-0.5 rounded px-1 transition-colors disabled:opacity-40 ${it.active ? 'bg-blue-100 text-blue-700 ring-1 ring-blue-400' : it.accent ? 'bg-emerald-600 text-white hover:bg-emerald-700' : 'text-slate-700 hover:bg-white hover:shadow'}`}
                >
                  <it.icon size={20} strokeWidth={1.7} />
                  <span className="max-w-[58px] text-center text-[9.5px] leading-[10px]">{it.label}</span>
                </button>
              ))}
            </div>
            <div className="text-center text-[10px] font-medium text-slate-500">{g.label}</div>
          </div>
        ))}
      </div>
    </div>
  )
}

export { Cog, Copy, GitCommitHorizontal, ListTree, Pencil, Sparkles, Slash, Plus, Camera, Hammer, Pointer }
