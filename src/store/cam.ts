import { create } from 'zustand'
import type { V3 } from '../kernel/vec'

export type MoveKind = 'rapid' | 'cut' | 'plunge'
export interface Move {
  k: MoveKind
  p: V3 // work coordinates
  f?: number
}
export interface OpResult {
  opId: string
  opType: 'contour' | 'pocket' | 'drill'
  side: 'top' | 'bottom'
  tool: string
  moves: Move[]
  drills?: { x: number; y: number; z0: number; z1: number; peck: number }[]
  warnings: string[]
}
export interface CamResult {
  ops: OpResult[]
  stock: { min: V3; max: V3 }
  /** world<-work transforms per side */
  length: number
  cutLength: number
  timeMin: number
  gcode: string
}

interface CamState {
  result: CamResult | null
  playhead: number
  playing: boolean
  speed: number
  showPaths: boolean
  set: (p: Partial<CamState>) => void
}

export const useCam = create<CamState>((set) => ({
  result: null,
  playhead: 0,
  playing: false,
  speed: 1,
  showPaths: true,
  set: (p) => set(p),
}))
