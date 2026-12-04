import type { V3, V2 } from './vec'

export interface Param {
  name: string
  expr: string
  comment?: string
}

/** Local frame: y = n × x */
export interface PlaneDef {
  origin: V3
  x: V3
  n: V3
}

export type PlaneName = 'XY' | 'XZ' | 'YZ'

// ───────────── Sketch ─────────────
export type SketchEntity =
  | { id: string; type: 'line'; a: string; b: string; construction?: boolean }
  | { id: string; type: 'circle'; c: string; p: string; construction?: boolean }
  | { id: string; type: 'arc'; c: string; s: string; e: string; construction?: boolean }
  | { id: string; type: 'spline'; pts: string[]; closed?: boolean; construction?: boolean }

export type ConstraintType =
  | 'horizontal'
  | 'vertical'
  | 'coincident'
  | 'equal'
  | 'parallel'
  | 'perpendicular'
  | 'fix'
  | 'distance'
  | 'hdistance'
  | 'vdistance'
  | 'radius'
  | 'diameter'
  | 'angle'

export interface Constraint {
  id: string
  type: ConstraintType
  refs: string[]
  value?: string
  /** label anchor offset for dimension display */
  off?: V2
}

export interface Sketch {
  id: string
  name: string
  plane: PlaneDef
  planeRef?: string
  points: Record<string, { x: number; y: number }>
  entities: SketchEntity[]
  constraints: Constraint[]
  visible?: boolean
}

// ───────────── Features ─────────────
export type Op = 'join' | 'cut' | 'intersect' | 'newbody'

export interface EdgeRef {
  mid: V3
  dir: V3
  length: number
  n1?: V3
  n2?: V3
}
export interface FaceRef {
  point: V3
  normal: V3
  body?: string
}

interface FBase {
  id: string
  name: string
  suppressed?: boolean
}

export type PrimitiveShape = 'box' | 'cylinder' | 'sphere' | 'torus' | 'pipe'
export type SheetMetalKind = 'flange' | 'flat'

export type Feature = FBase &
  (
    | { kind: 'sketch'; sketchId: string }
    | {
        kind: 'extrude'
        sketchId: string
        distance: string
        distance2: string
        direction: 'one' | 'two' | 'sym'
        op: Op
        taper: string
        flip?: boolean
        target?: string
      }
    | { kind: 'revolve'; sketchId: string; axis: 'x' | 'y'; angle: string; op: Op; target?: string }
    | { kind: 'sweep'; profileId: string; pathId: string; op: Op; target?: string }
    | { kind: 'loft'; sketchIds: string[]; op: Op; target?: string }
    | {
        kind: 'primitive'
        shape: PrimitiveShape
        plane: PlaneDef
        cx: string
        cy: string
        a: string // box: length  | cylinder/sphere: diameter | torus: major dia | pipe: outer dia
        b: string // box: width   | cylinder: height | torus: minor dia | pipe: wall thickness
        c: string // box: height  | pipe: length
        op: Op
        target?: string
      }
    | {
        kind: 'text'
        text: string
        plane: PlaneDef
        cx: string
        cy: string
        height: string
        depth: string
        op: Op
        target?: string
      }
    | {
        kind: 'hole'
        holeType: 'simple' | 'cbore' | 'csink'
        /** hole start points on the face, in world space (expressions) */
        points: [string, string, string][]
        /** drilling direction (into material) */
        dir: V3
        diameter: string
        depth: string
        through?: boolean
        cboreDia: string
        cboreDepth: string
        csinkDia: string
        csinkAngle: string
        threaded?: boolean
        target?: string
      }
    | {
        kind: 'chamfer'
        edges: EdgeRef[]
        mode: 'equal' | 'two' | 'angle'
        d: string
        d2: string
        angle: string
        body?: string
      }
    | { kind: 'fillet'; edges: EdgeRef[]; radius: string; body?: string }
    | { kind: 'shell'; body: string; faces: FaceRef[]; thickness: string }
    | { kind: 'draft'; body: string; faces: FaceRef[]; angle: string; pull: V3; neutral: string }
    | { kind: 'scale'; body: string; factor: string; copy?: boolean }
    | { kind: 'combine'; target: string; tools: string[]; op: 'join' | 'cut' | 'intersect'; keepTools?: boolean }
    | { kind: 'split'; body: string; plane: PlaneDef }
    | { kind: 'move'; body: string; tx: string; ty: string; tz: string; rx: string; ry: string; rz: string; copy?: boolean }
    | {
        kind: 'rectPattern'
        body: string
        dir1: V3
        count1: string
        dist1: string
        dir2: V3
        count2: string
        dist2: string
      }
    | { kind: 'circPattern'; body: string; origin: V3; axis: V3; count: string; angle: string }
    | { kind: 'mirror'; body: string; plane: PlaneDef; join?: boolean }
    | {
        kind: 'cplane'
        mode: 'offset' | 'angle' | 'mid'
        base: PlaneDef
        base2?: PlaneDef
        offset: string
        angle: string
      }
    | { kind: 'caxis'; origin: V3; dir: V3 }
    | { kind: 'surface'; sketchId: string; mode: 'extrude' | 'patch'; distance: string }
    | { kind: 'thicken'; surfaceId: string; thickness: string }
    | {
        kind: 'sheet'
        sheetKind: SheetMetalKind
        plane: PlaneDef
        thickness: string
        base: string
        flange: string
        width: string
        radius: string
        angle: string
      }
  )

export type FeatureKind = Feature['kind']

// ───────────── Document ─────────────
export interface BodyMeta {
  name?: string
  material?: string
  visible?: boolean
  color?: string
  appearance?: string
  opacity?: number
}

export interface Component {
  id: string
  name: string
  bodyIds: string[]
  visible?: boolean
  explode?: V3
}

export interface Joint {
  id: string
  name: string
  type: 'rigid' | 'revolute' | 'slider'
  a: string
  b: string
  origin: V3
  axis: V3
}

export interface NamedView {
  id: string
  name: string
  position: V3
  target: V3
  ortho?: boolean
}

export interface TitleBlock {
  part: string
  designer: string
  material: string
  mass: string
  scale: string
  units: string
  projection: 'third' | 'first'
  date: string
  revision: string
  company: string
}

export interface DrawingView {
  id: string
  type: 'base' | 'top' | 'bottom' | 'right' | 'left' | 'back' | 'iso' | 'section' | 'detail'
  x: number
  y: number
  scale?: number
  /** section: axis & offset; detail: parent view id, centre & radius in parent view mm */
  axis?: 'x' | 'y' | 'z'
  offset?: number
  parent?: string
  cx?: number
  cy?: number
  r?: number
  zoom?: number
  label?: string
  dims?: boolean
}

export interface DrawingAnnotation {
  id: string
  type: 'note' | 'finish' | 'gdt' | 'dim'
  x: number
  y: number
  text: string
  /** leader end */
  lx?: number
  ly?: number
  /** dim endpoints (sheet mm) */
  x2?: number
  y2?: number
}

export interface DrawingDoc {
  sheet: 'A4' | 'A3'
  title: TitleBlock
  views: DrawingView[]
  annotations: DrawingAnnotation[]
  scale: number
  autoDims: boolean
  centerlines: boolean
  hiddenLines: boolean
  embedRender?: boolean
  report?: boolean
}

export interface SimLoad {
  face: FaceRef
  force?: V3 // newtons
}
export interface SimSetup {
  fixed: FaceRef[]
  loads: SimLoad[]
  resolution: number
  material?: string
}

export interface CamOp {
  id: string
  type: 'contour' | 'pocket' | 'drill'
  tool: string
  stepdown: number
  stepover: number
  feed: number
  plunge: number
  rpm: number
  depth?: number
  enabled: boolean
  side?: 'top' | 'bottom'
}
export interface CamTool {
  id: string
  name: string
  type: 'flat' | 'drill'
  dia: number
  flutes: number
  len: number
}
export interface CamSetup {
  stockMargin: number
  stockTop: number
  side: 'top' | 'bottom'
  dialect: 'fanuc' | 'grbl'
  safeZ: number
  tools: CamTool[]
  ops: CamOp[]
}

export interface Keyframe {
  id: string
  t: number
  position: V3
  target: V3
  explode: number
}
export interface AnimSetup {
  duration: number
  keyframes: Keyframe[]
  explode: number
}

export interface SceneSettings {
  env: 'studio' | 'shop' | 'soft' | 'dark'
  brightness: number
  groundReflect: boolean
  fov: number
  dof: boolean
  focus: number
  aperture: number
  bloom: boolean
  background: string
  exposure: number
}

export interface Doc {
  name: string
  units: 'mm' | 'in'
  params: Param[]
  sketches: Record<string, Sketch>
  features: Feature[]
  rollback: number
  bodies: Record<string, BodyMeta>
  components: Component[]
  joints: Joint[]
  namedViews: NamedView[]
  defaultMaterial: string
  drawing: DrawingDoc
  sim: SimSetup
  cam: CamSetup
  anim: AnimSetup
  scene: SceneSettings
  counter: number
}
