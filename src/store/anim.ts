import { create } from 'zustand'
import type { V3 } from '../kernel/vec'

export interface AnimState {
  time: number
  playing: boolean
  scrub: boolean
  loop: boolean
  /** live explode factor 0..1 (does not trigger geometry rebuilds) */
  explode: number
  selectedKey: string | null
  set: (p: Partial<AnimState>) => void
}

export const useAnim = create<AnimState>((set) => ({
  time: 0,
  playing: false,
  scrub: false,
  loop: false,
  explode: 0,
  selectedKey: null,
  set: (p) => set(p),
}))

/** Mutable camera state shared between the 3D canvas and the ViewCube. */
export const camState = {
  quat: [0, 0, 0, 1] as [number, number, number, number],
  target: [0, 0, 0] as V3,
  position: [100, -100, 80] as V3,
  dist: 150,
}
