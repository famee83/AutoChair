import { create } from 'zustand'
import { rebuild, type BuildResult } from '../kernel/features'
import { initKernel } from '../kernel/manifold'
import { bracketDoc } from '../kernel/defaultDoc'
import type { Doc, Feature, Sketch } from '../kernel/types'
import { solveSketch } from '../kernel/solver'
import { resolveParams } from '../kernel/expr'

interface Snap {
  doc: Doc
  label: string
}

interface DocState {
  doc: Doc
  build: BuildResult | null
  ready: boolean
  error: string | null
  past: Snap[]
  future: Snap[]
  preview: Feature | null
  dirty: boolean
  init: (wasmUrl: string) => Promise<void>
  loadDoc: (d: Doc, label?: string) => void
  commit: (label: string, fn: (d: Doc) => void) => void
  /** Mutate without recording undo (live drags / previews). */
  live: (fn: (d: Doc) => void) => void
  undo: () => void
  redo: () => void
  setRollback: (n: number) => void
  setPreview: (f: Feature | null) => void
  commitSketch: (label: string, id: string, fn: (s: Sketch) => void, history?: boolean) => void
}

const clone = <T,>(x: T): T => structuredClone(x)

function docForBuild(doc: Doc, preview: Feature | null): Doc {
  if (!preview) return doc
  const idx = doc.features.findIndex((f) => f.id === preview.id)
  const features = doc.features.slice()
  if (idx >= 0) {
    features[idx] = preview
    return { ...doc, features }
  }
  features.splice(doc.rollback, 0, preview)
  return { ...doc, features, rollback: doc.rollback + 1 }
}

export const useDoc = create<DocState>((set, get) => {
  const compute = (doc: Doc, preview: Feature | null) => {
    try {
      return { build: rebuild(docForBuild(doc, preview)), error: null as string | null }
    } catch (e) {
      console.error(e)
      return { build: get().build, error: (e as Error).message }
    }
  }
  return {
    doc: {} as Doc,
    build: null,
    ready: false,
    error: null,
    past: [],
    future: [],
    preview: null,
    dirty: false,
    init: async (wasmUrl) => {
      await initKernel(wasmUrl)
      const doc = bracketDoc()
      set({ doc, ready: true, ...compute(doc, null) })
    },
    loadDoc: (d, label = 'Open') => {
      set({ doc: d, past: [], future: [], preview: null, dirty: false, ...compute(d, null) })
      void label
    },
    commit: (label, fn) => {
      const { doc, past, preview } = get()
      const next = clone(doc)
      fn(next)
      set({
        doc: next,
        past: [...past.slice(-99), { doc, label }],
        future: [],
        dirty: true,
        ...compute(next, preview),
      })
    },
    live: (fn) => {
      const next = clone(get().doc)
      fn(next)
      set({ doc: next, dirty: true, ...compute(next, get().preview) })
    },
    undo: () => {
      const { past, doc, future } = get()
      const last = past[past.length - 1]
      if (!last) return
      set({
        doc: last.doc,
        past: past.slice(0, -1),
        future: [{ doc, label: last.label }, ...future],
        preview: null,
        ...compute(last.doc, null),
      })
    },
    redo: () => {
      const { past, doc, future } = get()
      const nx = future[0]
      if (!nx) return
      set({
        doc: nx.doc,
        past: [...past, { doc, label: nx.label }],
        future: future.slice(1),
        preview: null,
        ...compute(nx.doc, null),
      })
    },
    setRollback: (n) => {
      get().live((d) => {
        d.rollback = Math.max(0, Math.min(d.features.length, n))
      })
    },
    setPreview: (f) => {
      set({ preview: f, ...compute(get().doc, f) })
    },
    commitSketch: (label, id, fn, history = true) => {
      const apply = (d: Doc) => {
        const sk = d.sketches[id]
        if (!sk) return
        fn(sk)
        const { ctx } = resolveParams(d.params)
        d.sketches[id] = solveSketch(sk, ctx).sketch
      }
      if (history) get().commit(label, apply)
      else get().live(apply)
    },
  }
})

export const useBuild = () => useDoc((s) => s.build)
