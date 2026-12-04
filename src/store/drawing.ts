import { create } from 'zustand'

interface DrawingUI {
  pending: { type: 'note' | 'finish' | 'gdt' | 'dim'; text: string; first?: [number, number] } | null
  selectedView: string | null
  set: (p: Partial<DrawingUI>) => void
}

export const useDrawingUI = create<DrawingUI>((set) => ({
  pending: null,
  selectedView: null,
  set: (p) => set(p),
}))
