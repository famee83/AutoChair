import { create } from 'zustand'
import type { Sel } from './ui'
import type { V3 } from '../kernel/vec'

export interface SimResult {
  vm: Float32Array // von Mises per element
  maxVM: number
  maxDisp: number
  safety: number
  yieldMPa: number
  nElem: number
  h: number
  origin: V3
  dims: [number, number, number]
  /** body id -> per-vertex colour (RGB) */
  colors: Record<string, Float32Array>
  /** body id -> per-vertex displacement */
  disp: Record<string, Float32Array>
  ms: number
}

interface SimState {
  running: boolean
  progress: number
  result: SimResult | null
  highlight: { s: Sel; color: string }[]
  showDeform: boolean
  deformScale: number
  set: (p: Partial<SimState>) => void
}

export const useSim = create<SimState>((set) => ({
  running: false,
  progress: 0,
  result: null,
  highlight: [],
  showDeform: true,
  deformScale: 1,
  set: (p) => set(p),
}))
