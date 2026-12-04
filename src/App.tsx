import { useEffect } from 'react'
import wasmUrl from 'manifold-3d/manifold.wasm?url'
import { useDoc } from './store/doc'
import { useUI } from './store/ui'
import { useSim } from './store/sim'
import { useCam } from './store/cam'
import { AppBar } from './components/ui/AppBar'
import { Ribbon } from './components/ui/Ribbon'
import { BrowserTree } from './components/ui/BrowserTree'
import { Timeline } from './components/ui/Timeline'
import { RightPanel } from './components/ui/RightPanel'
import { Viewport } from './components/viewport/Viewport'
import { FeatureDialog } from './components/ui/FeatureDialog'
import { ParamsDialog } from './components/ui/ParamsDialog'
import { PromptDialog, Toast } from './components/ui/Dialogs'
import { DrawingSheet } from './workspaces/drawing/DrawingSheet'
import { AnimTimeline } from './workspaces/animation/AnimPanel'
import { applyDialog, cancelDialog, deleteFeature, finishSketch, openFeature, pickSketchPlane } from './lib/actions'
import { cancelSketchTool, sketchDelete, sketchEnter } from './lib/sketchTools'

function useShortcuts() {
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement).tagName
      const typing = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT'
      const mod = e.metaKey || e.ctrlKey
      const ui = useUI.getState()
      if (mod && e.key.toLowerCase() === 'z') {
        e.preventDefault()
        if (e.shiftKey) useDoc.getState().redo()
        else useDoc.getState().undo()
        return
      }
      if (mod && e.key.toLowerCase() === 'y') {
        e.preventDefault()
        useDoc.getState().redo()
        return
      }
      if (typing) return
      if (e.key === 'Escape') {
        if (ui.prompt) return
        if (ui.dialog && ui.dialog.draft) cancelDialog()
        else if (ui.dialog) ui.closeDialog()
        else if (ui.pick) ui.set({ pick: null })
        else if (ui.sketch) cancelSketchTool()
        else if (ui.tool) ui.set({ tool: null })
        else ui.set({ sel: [] })
        return
      }
      if (ui.sketch) {
        if (e.key === 'Enter') sketchEnter()
        if (e.key === 'Delete' || e.key === 'Backspace') sketchDelete()
        return
      }
      if (ui.workspace === 'design' && !ui.dialog) {
        const k = e.key.toLowerCase()
        if (k === 'e') openFeature('extrude')
        else if (k === 'f') openFeature('fillet')
        else if (k === 'h') openFeature('hole')
        else if (k === 's' && !mod) pickSketchPlane()
        else if (k === 'm') ui.set({ tool: ui.tool === 'measure' ? null : 'measure' })
        else if (k === 'delete' || k === 'backspace') {
          const f = ui.sel.find((s) => s.k === 'feature') as { id: string } | undefined
          if (f) deleteFeature(f.id)
        }
      }
      if (e.key === 'Enter' && ui.dialog?.draft) applyDialog()
      void finishSketch
    }
    window.addEventListener('keydown', h)
    return () => window.removeEventListener('keydown', h)
  }, [])
}

export default function App() {
  const ready = useDoc((s) => s.ready)
  const err = useDoc((s) => s.error)
  const ws = useUI((s) => s.workspace)
  useShortcuts()
  useEffect(() => {
    useDoc
      .getState()
      .init(wasmUrl)
      .then(() => {
        useUI.getState().requestView({ kind: 'home' })
      })
      .catch((e) => console.error('Kernel init failed', e))
    // invalidate derived results (simulation / toolpaths) when geometry changes
    let lastKey = ''
    const unsub = useDoc.subscribe((s) => {
      const key = s.build?.bodies.map((b) => b.id + ':' + b.volume.toFixed(4)).join('|') ?? ''
      if (key !== lastKey) {
        if (lastKey) {
          useSim.getState().set({ result: null })
          useCam.getState().set({ result: null, playing: false })
        }
        lastKey = key
      }
    })
    return unsub
  }, [])
  if (!ready)
    return (
      <div className="flex h-full flex-col items-center justify-center gap-3 bg-[#2b3139] text-white">
        <div className="flex h-12 w-12 animate-pulse items-center justify-center rounded-lg bg-gradient-to-br from-orange-400 to-rose-500 text-2xl font-black">F</div>
        <div className="text-sm text-slate-300">Initialising geometry kernel (manifold-3d)…</div>
        {err && <div className="text-xs text-rose-300">{err}</div>}
      </div>
    )
  return (
    <div className="flex h-full flex-col">
      <AppBar />
      <Ribbon />
      <div className="flex min-h-0 flex-1">
        <BrowserTree />
        <div className="relative min-w-0 flex-1">
          {ws === 'drawing' ? <DrawingSheet /> : <Viewport />}
          {ws !== 'drawing' && ws !== 'render' && <FeatureDialog />}
        </div>
        <RightPanel />
      </div>
      {ws === 'animation' ? <AnimTimeline /> : ws === 'design' ? <Timeline /> : <div className="h-[26px] shrink-0 border-t border-slate-300 bg-[#e9edf3] px-3 text-[11px] leading-[26px] text-slate-500">{statusText(ws)}</div>}
      <ParamsDialog />
      <PromptDialog />
      <Toast />
    </div>
  )
}

function statusText(ws: string) {
  switch (ws) {
    case 'render':
      return 'RENDER — PBR materials · HDRI-style lighting · ACES filmic tone mapping · soft shadows · high-resolution capture'
    case 'drawing':
      return 'DRAWING — orthographic projection with hidden-line removal · auto dimensions · drag views to reposition · vector PDF export'
    case 'simulation':
      return 'SIMULATION — static stress, voxel hex8 finite elements · von Mises heat map'
    case 'manufacture':
      return 'MANUFACTURE — 2.5D milling toolpaths · animated end-mill · Fanuc / GRBL G-code'
  }
  return ''
}
