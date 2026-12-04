import { useMemo, useRef } from 'react'
import { useDoc } from '../../store/doc'
import { useUI } from '../../store/ui'
import { useDrawingUI } from '../../store/drawing'
import { buildSheet, type Prim } from './engine'

function PrimEl({ p, i }: { p: Prim; i: number }) {
  switch (p.t) {
    case 'line':
      return <line key={i} x1={p.x1} y1={p.y1} x2={p.x2} y2={p.y2} stroke={p.color ?? '#111'} strokeWidth={p.w} strokeDasharray={p.dash?.join(' ')} strokeLinecap="round" />
    case 'poly':
      return p.closed || p.fill ? (
        <polygon key={i} points={p.pts.map((q) => q.join(',')).join(' ')} fill={p.fill ?? 'none'} stroke={p.stroke ?? p.fill ?? 'none'} strokeWidth={p.w ?? 0.2} strokeLinejoin="round" strokeDasharray={p.dash?.join(' ')} />
      ) : (
        <polyline key={i} points={p.pts.map((q) => q.join(',')).join(' ')} fill="none" stroke={p.stroke ?? '#111'} strokeWidth={p.w ?? 0.2} strokeLinejoin="round" strokeLinecap="round" strokeDasharray={p.dash?.join(' ')} />
      )
    case 'circle':
      return <circle key={i} cx={p.cx} cy={p.cy} r={p.r} fill={p.fill ?? 'none'} stroke="#111" strokeWidth={p.w} strokeDasharray={p.dash?.join(' ')} />
    case 'text':
      return (
        <text key={i} x={p.x} y={p.y} fontSize={p.size} fontFamily="Helvetica, Arial, sans-serif" fontWeight={p.bold ? 700 : 400} fill={p.color ?? '#111'} textAnchor={p.anchor ?? 'start'} transform={p.rot ? `rotate(${p.rot} ${p.x} ${p.y})` : undefined}>
          {p.s}
        </text>
      )
    case 'image':
      return <image key={i} href={p.src} x={p.x} y={p.y} width={p.w} height={p.h} />
  }
}

export function DrawingSheet() {
  const doc = useDoc((s) => s.doc)
  const build = useDoc((s) => s.build)
  const pending = useDrawingUI((s) => s.pending)
  const selected = useDrawingUI((s) => s.selectedView)
  const svg = useRef<SVGSVGElement>(null)
  const drag = useRef<{ id: string; dx: number; dy: number; doc0: typeof doc } | null>(null)
  const model = useMemo(() => buildSheet(doc, build), [doc.drawing, doc.units, build, doc.params])
  const toSheet = (e: { clientX: number; clientY: number }) => {
    const r = svg.current!.getBoundingClientRect()
    return [((e.clientX - r.left) / r.width) * model.w, ((e.clientY - r.top) / r.height) * model.h] as [number, number]
  }
  const viewsNow = doc.drawing.views
  const onSheetClick = (e: React.MouseEvent) => {
    if (!pending) return
    const [x, y] = toSheet(e)
    if (pending.type === 'dim') {
      if (!pending.first) return useDrawingUI.setState({ pending: { ...pending, first: [x, y] } })
      useDoc.getState().commit('Add dimension', (d) => void d.drawing.annotations.push({ id: `a${d.counter++}`, type: 'dim', x: pending.first![0], y: pending.first![1], x2: x, y2: y, text: '' }))
    } else {
      useDoc.getState().commit('Add annotation', (d) => void d.drawing.annotations.push({ id: `a${d.counter++}`, type: pending.type, x, y, text: pending.text, ...(pending.type === 'note' ? { lx: x - 18, ly: y + 12 } : {}) }))
    }
    useDrawingUI.setState({ pending: null })
  }
  return (
    <div className="flex h-full w-full items-center justify-center overflow-auto bg-[#6b7280] p-6">
      <svg
        ref={svg}
        viewBox={`0 0 ${model.w} ${model.h}`}
        className="max-h-full max-w-full bg-white shadow-2xl"
        style={{ aspectRatio: `${model.w}/${model.h}`, width: '100%', maxWidth: 1400, cursor: pending ? 'crosshair' : 'default' }}
        onClick={onSheetClick}
        onPointerMove={(e) => {
          const d = drag.current
          if (!d) return
          const [x, y] = toSheet(e)
          useDoc.getState().live((dd) => {
            const v = dd.drawing.views.find((q) => q.id === d.id)
            if (v) {
              v.x = x - d.dx
              v.y = y - d.dy
            }
          })
        }}
        onPointerUp={() => {
          const d = drag.current
          drag.current = null
          if (d) {
            const s = useDoc.getState()
            if (s.doc !== d.doc0) useDoc.setState({ past: [...s.past, { doc: d.doc0, label: 'Move view' }].slice(-100), future: [] })
          }
        }}
      >
        <rect width={model.w} height={model.h} fill="#fff" />
        {model.prims.map((p, i) => (
          <PrimEl key={i} p={p} i={i} />
        ))}
        {!pending &&
          model.boxes.map((b) => {
            const v = viewsNow.find((q) => q.id === b.id)
            return (
              <rect
                key={b.id}
                x={b.x - 2}
                y={b.y - 2}
                width={b.w + 4}
                height={b.h + 4}
                fill="transparent"
                stroke={selected === b.id ? '#2f7bff' : 'transparent'}
                strokeDasharray="2 1"
                strokeWidth={0.4}
                className="cursor-move hover:stroke-blue-300"
                onPointerDown={(e) => {
                  e.stopPropagation()
                  useDrawingUI.setState({ selectedView: b.id })
                  const [x, y] = toSheet(e)
                  if (v) {
                    const cur = model.boxes.find((q) => q.id === b.id)!
                    // views store their centre; use the box centre as reference for stable dragging
                    const cx = v.x || cur.x + cur.w / 2
                    const cy = v.y || cur.y + cur.h / 2
                    if (!v.x && !v.y) useDoc.getState().live((dd) => { const q = dd.drawing.views.find((z) => z.id === b.id)!; q.x = cx; q.y = cy })
                    drag.current = { id: b.id, dx: x - cx, dy: y - cy, doc0: useDoc.getState().doc }
                  }
                }}
              />
            )
          })}
      </svg>
      {pending && <div className="pointer-events-none absolute left-1/2 top-4 -translate-x-1/2 rounded-full bg-blue-600 px-4 py-1 text-xs text-white shadow-lg">{pending.type === 'dim' && !pending.first ? 'Click the first point' : pending.type === 'dim' ? 'Click the second point' : 'Click to place annotation'}</div>}
      <input className="hidden" onChange={() => useUI.getState()} />
    </div>
  )
}
