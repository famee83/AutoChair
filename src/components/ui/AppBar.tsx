import { useEffect, useRef, useState } from 'react'
import { Box, Camera, ChevronDown, Cog, FileText, FolderOpen, Layers3, Palette, PencilRuler, Redo2, Save, Undo2, Film, FilePlus2, Download, Package, Sparkles } from 'lucide-react'
import { useDoc } from '../../store/doc'
import { useUI, type Workspace } from '../../store/ui'
import { bracketDoc, emptyDoc } from '../../kernel/defaultDoc'
import { assemblyDoc } from '../../kernel/exampleAssembly'
import { keyboardDoc } from '../../kernel/exampleKeyboard'
import { usbFanDoc } from '../../kernel/exampleUsbFan'
import { saveProject } from '../../lib/actions'
import { exportOBJ, exportSTL, exportStepJson, openProject } from '../../lib/exporters'
import { exportDrawingPdf } from '../../workspaces/drawing/pdf'

export const WORKSPACES: { id: Workspace; label: string; icon: typeof Box }[] = [
  { id: 'design', label: 'DESIGN', icon: PencilRuler },
  { id: 'render', label: 'RENDER', icon: Camera },
  { id: 'drawing', label: 'DRAWING', icon: FileText },
  { id: 'simulation', label: 'SIMULATION', icon: Layers3 },
  { id: 'manufacture', label: 'MANUFACTURE', icon: Cog },
  { id: 'animation', label: 'ANIMATION', icon: Film },
]

function Menu({ label, icon, children }: { label: string; icon?: React.ReactNode; children: (close: () => void) => React.ReactNode }) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const h = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false)
    window.addEventListener('mousedown', h)
    return () => window.removeEventListener('mousedown', h)
  }, [open])
  return (
    <div className="relative" ref={ref}>
      <button className={`flex items-center gap-1 rounded px-2.5 py-1 text-[13px] hover:bg-white/10 ${open ? 'bg-white/15' : ''}`} onClick={() => setOpen(!open)}>
        {icon}
        {label}
        <ChevronDown size={12} />
      </button>
      {open && <div className="absolute left-0 top-8 z-[100] min-w-[250px] rounded-md border border-slate-300 bg-white py-1 text-[13px] text-slate-800 shadow-2xl">{children(() => setOpen(false))}</div>}
    </div>
  )
}

const MI = ({ icon, label, onClick, hint }: { icon?: React.ReactNode; label: string; onClick: () => void; hint?: string }) => (
  <button className="flex w-full items-center gap-2 px-3 py-1.5 text-left hover:bg-blue-50" onClick={onClick}>
    <span className="w-4 text-slate-500">{icon}</span>
    <span className="flex-1">{label}</span>
    {hint && <span className="text-[11px] text-slate-400">{hint}</span>}
  </button>
)

export function loadDocument(d: ReturnType<typeof emptyDoc>) {
  useDoc.getState().loadDoc(d)
  useUI.getState().set({ sketch: null, sel: [], dialog: null, pick: null, tool: null, isolate: null, hiddenTree: {}, explode: 0 })
  useUI.getState().requestView({ kind: 'home' })
}

export function AppBar() {
  const name = useDoc((s) => s.doc.name)
  const canUndo = useDoc((s) => s.past.length > 0)
  const canRedo = useDoc((s) => s.future.length > 0)
  const build = useDoc((s) => s.build)
  const doc = useDoc((s) => s.doc)
  const ws = useUI((s) => s.workspace)
  const cur = WORKSPACES.find((w) => w.id === ws)!
  const fname = name.replace(/[^\w.-]+/g, '_')
  return (
    <div className="flex h-10 select-none items-center gap-1 bg-[#2b3139] px-2 text-white">
      <div className="mr-2 flex items-center gap-2 pl-1">
        <div className="flex h-6 w-6 items-center justify-center rounded bg-gradient-to-br from-orange-400 to-rose-500 text-[13px] font-black">F</div>
        <span className="text-[13px] font-semibold tracking-wide">FusionWeb</span>
      </div>
      <Menu label="File" icon={<FolderOpen size={14} />}>
        {(close) => (
          <>
            <MI icon={<FilePlus2 size={14} />} label="New Design" onClick={() => (close(), loadDocument(emptyDoc('Untitled')))} />
            <MI icon={<FolderOpen size={14} />} label="Open JSON Project…" onClick={() => (close(), void openProject())} />
            <MI icon={<Sparkles size={14} />} label="Load Example Bracket" onClick={() => (close(), loadDocument(bracketDoc()))} />
            <MI icon={<Package size={14} />} label="Load Example Assembly (for Animation)" onClick={() => (close(), loadDocument(assemblyDoc()))} />
            <MI icon={<Sparkles size={14} />} label="Load Example Apple Keyboard" onClick={() => (close(), loadDocument(keyboardDoc()))} />
            <MI icon={<Sparkles size={14} />} label="Load Example USB Fan" onClick={() => (close(), loadDocument(usbFanDoc()))} />
            <div className="my-1 h-px bg-slate-200" />
            <MI icon={<Save size={14} />} label="Save Project (JSON)" onClick={() => (close(), saveProject())} />
            <div className="my-1 h-px bg-slate-200" />
            <div className="px-3 py-1 text-[11px] font-semibold uppercase text-slate-400">Export</div>
            <MI icon={<Download size={14} />} label="Export STL (binary)" onClick={() => (close(), exportSTL(build, fname))} />
            <MI icon={<Download size={14} />} label="Export OBJ" onClick={() => (close(), exportOBJ(build, fname))} />
            <MI icon={<Download size={14} />} label="Export STEP-JSON" onClick={() => (close(), exportStepJson(doc, build))} />
            <MI icon={<FileText size={14} />} label="Export PDF Drawing" onClick={() => (close(), void exportDrawingPdf())} />
          </>
        )}
      </Menu>
      <div className="mx-1 h-5 w-px bg-white/20" />
      <button title="Save" className="rounded p-1.5 hover:bg-white/10" onClick={saveProject}>
        <Save size={15} />
      </button>
      <button title="Undo (Ctrl+Z)" disabled={!canUndo} className="rounded p-1.5 hover:bg-white/10 disabled:opacity-30" onClick={() => useDoc.getState().undo()}>
        <Undo2 size={15} />
      </button>
      <button title="Redo (Ctrl+Shift+Z)" disabled={!canRedo} className="rounded p-1.5 hover:bg-white/10 disabled:opacity-30" onClick={() => useDoc.getState().redo()}>
        <Redo2 size={15} />
      </button>
      <div className="mx-3 flex-1 truncate text-center text-[13px] text-slate-200">
        {name}
        {useDoc.getState().dirty ? ' •' : ''}
      </div>
      <Menu label={cur.label} icon={<cur.icon size={14} />}>
        {(close) =>
          WORKSPACES.map((w) => (
            <button
              key={w.id}
              className={`flex w-full items-center gap-2 px-3 py-1.5 text-left hover:bg-blue-50 ${w.id === ws ? 'font-semibold text-blue-600' : ''}`}
              onClick={() => {
                close()
                const ui = useUI.getState()
                ui.set({ workspace: w.id, tool: null, pick: null, dialog: null, sketch: null, ctx: null })
                if (w.id === 'drawing') ui.set({ section: { ...ui.section, on: false } })
              }}
            >
              <w.icon size={14} />
              {w.label}
            </button>
          ))
        }
      </Menu>
      <Palette size={0} />
    </div>
  )
}
