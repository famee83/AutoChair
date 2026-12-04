import { useState } from 'react'
import { Grid3x3, Hand, Magnet, Maximize, Orbit, ScanSearch, ZoomIn, Layers, ChevronUp, Box, Eye, Axis3d } from 'lucide-react'
import { useUI, type DisplayMode } from '../../store/ui'

const MODES: { id: DisplayMode; label: string }[] = [
  { id: 'shaded', label: 'Shaded' },
  { id: 'edges', label: 'Shaded with Visible Edges' },
  { id: 'hidden', label: 'Shaded with Hidden Edges' },
  { id: 'wire', label: 'Wireframe' },
]

export function NavBar() {
  const ui = useUI()
  const [open, setOpen] = useState<'display' | 'grid' | null>(null)
  const btn = (active: boolean) =>
    `flex h-7 w-7 items-center justify-center rounded transition-colors ${active ? 'bg-blue-500 text-white' : 'text-slate-700 hover:bg-slate-200'}`
  return (
    <div className="absolute bottom-3 left-1/2 z-10 -translate-x-1/2 select-none">
      <div className="flex items-center gap-0.5 rounded-lg border border-slate-300 bg-white/90 px-1.5 py-1 shadow-lg backdrop-blur">
        <button title="Orbit" className={btn(ui.navMode === 'orbit')} onClick={() => ui.set({ navMode: 'orbit' })}>
          <Orbit size={16} />
        </button>
        <button title="Pan" className={btn(ui.navMode === 'pan')} onClick={() => ui.set({ navMode: 'pan' })}>
          <Hand size={16} />
        </button>
        <button title="Zoom (drag) — wheel also zooms" className={btn(ui.navMode === 'zoom')} onClick={() => ui.set({ navMode: 'zoom' })}>
          <ZoomIn size={16} />
        </button>
        <button title="Fit to window" className={btn(false)} onClick={() => ui.requestView({ kind: 'fit' })}>
          <Maximize size={16} />
        </button>
        <button title="Look at selection / Home" className={btn(false)} onClick={() => ui.requestView({ kind: 'home' })}>
          <ScanSearch size={16} />
        </button>
        <div className="mx-1 h-5 w-px bg-slate-300" />
        <div className="relative">
          <button title="Display Settings" className={btn(open === 'display')} onClick={() => setOpen(open === 'display' ? null : 'display')}>
            <Layers size={16} />
            <ChevronUp size={10} />
          </button>
          {open === 'display' && (
            <div className="absolute bottom-9 left-0 w-56 rounded-md border border-slate-300 bg-white p-1 text-xs shadow-xl">
              <div className="px-2 py-1 font-semibold text-slate-500">Visual Style</div>
              {MODES.map((m) => (
                <button key={m.id} className={`flex w-full items-center gap-2 rounded px-2 py-1 text-left hover:bg-slate-100 ${ui.display === m.id ? 'font-semibold text-blue-600' : ''}`} onClick={() => (ui.set({ display: m.id }), setOpen(null))}>
                  <span className="w-3">{ui.display === m.id ? '●' : ''}</span>
                  {m.label}
                </button>
              ))}
              <div className="my-1 h-px bg-slate-200" />
              <label className="flex cursor-pointer items-center gap-2 px-2 py-1 hover:bg-slate-100">
                <input type="checkbox" checked={ui.showOrigin} onChange={(e) => ui.set({ showOrigin: e.target.checked })} /> <Axis3d size={12} /> Origin
              </label>
              <label className="flex cursor-pointer items-center gap-2 px-2 py-1 hover:bg-slate-100">
                <input type="checkbox" checked={ui.ortho} onChange={(e) => ui.set({ ortho: e.target.checked })} /> <Box size={12} /> Orthographic camera
              </label>
            </div>
          )}
        </div>
        <div className="relative">
          <button title="Grid and Snaps" className={btn(open === 'grid')} onClick={() => setOpen(open === 'grid' ? null : 'grid')}>
            <Grid3x3 size={16} />
            <ChevronUp size={10} />
          </button>
          {open === 'grid' && (
            <div className="absolute bottom-9 left-0 w-48 rounded-md border border-slate-300 bg-white p-1 text-xs shadow-xl">
              <label className="flex cursor-pointer items-center gap-2 px-2 py-1 hover:bg-slate-100">
                <input type="checkbox" checked={ui.grid} onChange={(e) => ui.set({ grid: e.target.checked })} /> <Eye size={12} /> Show Grid
              </label>
              <label className="flex cursor-pointer items-center gap-2 px-2 py-1 hover:bg-slate-100">
                <input type="checkbox" checked={ui.snap} onChange={(e) => ui.set({ snap: e.target.checked })} /> <Magnet size={12} /> Snap to Grid
              </label>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
