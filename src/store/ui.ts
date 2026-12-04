import { create } from 'zustand'
import type { FeatureKind, Feature, PlaneDef } from '../kernel/types'
import type { V2, V3 } from '../kernel/vec'

export type Workspace = 'design' | 'render' | 'drawing' | 'simulation' | 'manufacture' | 'animation'
export type DisplayMode = 'shaded' | 'edges' | 'hidden' | 'wire'

export type Sel =
  | { k: 'face'; body: string; group: number }
  | { k: 'edge'; body: string; chain: number }
  | { k: 'body'; body: string }
  | { k: 'plane'; id: string }
  | { k: 'sk'; sketch: string; id: string }
  | { k: 'feature'; id: string }

export type PickMode = 'face' | 'edge' | 'body' | 'plane' | 'point'

export interface Pick {
  mode: PickMode
  multi?: boolean
  label?: string
  onPick: (s: Sel, point?: V3) => void
}

export type SketchTool =
  | 'select'
  | 'line'
  | 'rect2'
  | 'rectc'
  | 'circle'
  | 'arc3'
  | 'polygon'
  | 'spline'
  | 'dim'
  | 'trim'
  | 'offset'
  | 'mirror'
  | 'linpat'
  | 'circpat'
  | 'sfillet'
  | 'construction'

export interface SketchEdit {
  sketchId: string
  tool: SketchTool
  /** points collected for the in-progress shape (sketch coords) */
  temp: V2[]
  /** ids of existing points picked during multi-click tools */
  tempIds: string[]
  sel: string[]
  polySides: number
  cursor: V2 | null
}

export interface DialogState {
  kind: FeatureKind | 'chamferFillet' | 'params' | 'appearance' | 'about'
  featureId?: string
  draft?: Feature
  /** 'new' dialogs insert at rollback, 'edit' replace */
  mode?: 'new' | 'edit'
}

export interface PromptState {
  title: string
  label?: string
  value: string
  resolve: (v: string | null) => void
}

export interface ViewReq {
  id: number
  kind: 'home' | 'dir' | 'fit' | 'named' | 'sketch'
  dir?: V3
  up?: V3
  position?: V3
  target?: V3
  scale?: number
}

export interface Measure {
  pts: V3[]
  mode: 'point' | 'face' | 'edge'
  entities: Sel[]
}

interface UIState {
  workspace: Workspace
  tab: Record<Workspace, string>
  display: DisplayMode
  ortho: boolean
  grid: boolean
  snap: boolean
  showOrigin: boolean
  navMode: 'orbit' | 'pan' | 'zoom'
  hover: Sel | null
  sel: Sel[]
  pick: Pick | null
  tool: string | null
  viewReq: ViewReq | null
  section: { on: boolean; axis: 'x' | 'y' | 'z'; offset: number; flip: boolean }
  measure: Measure
  sketch: SketchEdit | null
  dialog: DialogState | null
  prompt: PromptState | null
  ctx: { x: number; y: number; target: Sel | null; point?: V3 } | null
  toast: { id: number; msg: string; kind: 'info' | 'error' | 'ok' } | null
  isolate: string | null
  hiddenTree: Record<string, boolean>
  rendering: boolean
  lastRender: string | null
  treeOpen: Record<string, boolean>
  rightPanel: boolean
  explode: number
  hole: { dia: number }
  set: (p: Partial<UIState>) => void
  setTab: (t: string) => void
  notify: (msg: string, kind?: 'info' | 'error' | 'ok') => void
  ask: (title: string, value: string, label?: string) => Promise<string | null>
  requestView: (r: Omit<ViewReq, 'id'>) => void
  select: (s: Sel | null, additive?: boolean) => void
  openDialog: (d: DialogState) => void
  closeDialog: () => void
}

let viewId = 1
let toastId = 1

export const useUI = create<UIState>((set, get) => ({
  workspace: 'design',
  tab: { design: 'solid', render: 'appearance', drawing: 'views', simulation: 'setup', manufacture: 'setup', animation: 'explode' },
  display: 'edges',
  ortho: false,
  grid: true,
  snap: true,
  showOrigin: true,
  navMode: 'orbit',
  hover: null,
  sel: [],
  pick: null,
  tool: null,
  viewReq: null,
  section: { on: false, axis: 'z', offset: 6, flip: false },
  measure: { pts: [], mode: 'point', entities: [] },
  sketch: null,
  dialog: null,
  prompt: null,
  ctx: null,
  toast: null,
  isolate: null,
  hiddenTree: {},
  rendering: false,
  lastRender: null,
  treeOpen: { settings: false, views: false, origin: false, bodies: true, components: true, sketches: true, construction: true, joints: true },
  rightPanel: true,
  explode: 0,
  hole: { dia: 4 },
  set: (p) => set(p),
  setTab: (t) => set((s) => ({ tab: { ...s.tab, [s.workspace]: t } })),
  notify: (msg, kind = 'info') => {
    const id = toastId++
    set({ toast: { id, msg, kind } })
    setTimeout(() => {
      if (get().toast?.id === id) set({ toast: null })
    }, 3500)
  },
  ask: (title, value, label) =>
    new Promise((resolve) => set({ prompt: { title, value, label, resolve: (v) => { set({ prompt: null }); resolve(v) } } })),
  requestView: (r) => set({ viewReq: { ...r, id: viewId++ } }),
  select: (s, additive) =>
    set((st) => {
      if (!s) return { sel: [] }
      const same = (a: Sel, b: Sel) => JSON.stringify(a) === JSON.stringify(b)
      if (additive) {
        const has = st.sel.some((x) => same(x, s))
        return { sel: has ? st.sel.filter((x) => !same(x, s)) : [...st.sel, s] }
      }
      return { sel: [s] }
    }),
  openDialog: (d) => set({ dialog: d, tool: null }),
  closeDialog: () => set({ dialog: null, pick: null }),
}))

export const PLANE_IDS = ['XY', 'XZ', 'YZ'] as const
export type { PlaneDef }
