import { jsPDF } from 'jspdf'
import { useDoc } from '../../store/doc'
import { useUI } from '../../store/ui'
import { buildSheet, type Prim, type SheetModel } from './engine'
import { getMaterial } from '../../kernel/materials'
import type { Doc } from '../../kernel/types'
import type { BuildResult } from '../../kernel/features'

function parseColor(c?: string): [number, number, number] {
  if (!c) return [0, 0, 0]
  const short = /^#([0-9a-f])([0-9a-f])([0-9a-f])$/i.exec(c)
  if (short) return [parseInt(short[1] + short[1], 16), parseInt(short[2] + short[2], 16), parseInt(short[3] + short[3], 16)]
  const m = /^#([0-9a-f]{6})$/i.exec(c)
  if (m) return [parseInt(m[1].slice(0, 2), 16), parseInt(m[1].slice(2, 4), 16), parseInt(m[1].slice(4, 6), 16)]
  const r = /rgb\((\d+),\s*(\d+),\s*(\d+)\)/.exec(c)
  if (r) return [Number(r[1]), Number(r[2]), Number(r[3])]
  return [0, 0, 0]
}

const PT = 2.835

export function drawPrims(pdf: jsPDF, prims: Prim[]) {
  for (const p of prims) {
    switch (p.t) {
      case 'line':
        pdf.setLineWidth(p.w)
        pdf.setDrawColor(...parseColor(p.color))
        pdf.setLineDashPattern(p.dash ?? [], 0)
        pdf.line(p.x1, p.y1, p.x2, p.y2)
        break
      case 'poly': {
        if (p.pts.length < 2) break
        pdf.setLineDashPattern([], 0)
        const segs: [number, number][] = []
        for (let i = 1; i < p.pts.length; i++) segs.push([p.pts[i][0] - p.pts[i - 1][0], p.pts[i][1] - p.pts[i - 1][1]])
        if (p.fill) pdf.setFillColor(...parseColor(p.fill))
        pdf.setDrawColor(...parseColor(p.stroke ?? p.fill))
        pdf.setLineWidth(p.w ?? 0.2)
        pdf.setLineDashPattern(p.dash ?? [], 0)
        const style = p.fill && p.stroke ? 'FD' : p.fill ? 'F' : 'S'
        pdf.lines(segs, p.pts[0][0], p.pts[0][1], [1, 1], style, !!p.closed)
        break
      }
      case 'circle':
        pdf.setLineWidth(p.w)
        pdf.setDrawColor(0, 0, 0)
        pdf.setLineDashPattern(p.dash ?? [], 0)
        pdf.circle(p.cx, p.cy, p.r, 'S')
        break
      case 'text':
        pdf.setFont('helvetica', p.bold ? 'bold' : 'normal')
        pdf.setFontSize(p.size * PT)
        pdf.setTextColor(...parseColor(p.color))
        pdf.text(p.s, p.x, p.y, { align: p.anchor === 'middle' ? 'center' : p.anchor === 'end' ? 'right' : 'left', angle: p.rot ? -p.rot : 0 })
        break
      case 'image':
        pdf.addImage(p.src, 'PNG', p.x, p.y, p.w, p.h)
        break
    }
  }
  pdf.setLineDashPattern([], 0)
}

function reportPage(pdf: jsPDF, doc: Doc, build: BuildResult | null, model: SheetModel, render: string | null) {
  const { w: W, h: H } = model
  pdf.addPage([W, H], 'landscape')
  pdf.setDrawColor(0)
  pdf.setLineWidth(0.5)
  pdf.rect(10, 10, W - 20, H - 20)
  pdf.setFont('helvetica', 'bold')
  pdf.setFontSize(16)
  pdf.text(`Design Report — ${doc.drawing.title.part}`, 16, 22)
  pdf.setFont('helvetica', 'normal')
  pdf.setFontSize(9)
  pdf.setTextColor(90)
  pdf.text(`${doc.drawing.title.company}  ·  ${doc.drawing.title.designer}  ·  ${doc.drawing.title.date}  ·  Rev ${doc.drawing.title.revision}`, 16, 28)
  pdf.setTextColor(0)
  let y = 38
  if (render) {
    const imgW = Math.min(150, W * 0.5)
    const imgH = imgW * 0.62
    try {
      pdf.addImage(render, 'PNG', W - 16 - imgW, 34, imgW, imgH)
      pdf.setDrawColor(150)
      pdf.rect(W - 16 - imgW, 34, imgW, imgH)
      pdf.setFontSize(8)
      pdf.setTextColor(90)
      pdf.text('Photorealistic render (PBR, ACES tone mapping)', W - 16 - imgW, 34 + imgH + 4)
      pdf.setTextColor(0)
    } catch {
      /* ignore image errors */
    }
  }
  const section = (title: string, rows: [string, string][]) => {
    pdf.setFont('helvetica', 'bold')
    pdf.setFontSize(11)
    pdf.text(title, 16, y)
    y += 2
    pdf.setLineWidth(0.2)
    pdf.line(16, y, 16 + 110, y)
    y += 5
    pdf.setFont('helvetica', 'normal')
    pdf.setFontSize(9)
    for (const [k, v] of rows) {
      pdf.setTextColor(90)
      pdf.text(k, 18, y)
      pdf.setTextColor(0)
      pdf.text(v, 62, y)
      y += 4.6
    }
    y += 4
  }
  const bodies = (build?.bodies ?? []).filter((b) => !b.surface)
  let mass = 0
  let vol = 0
  for (const b of bodies) {
    mass += (b.volume / 1000) * getMaterial(b.material).density
    vol += b.volume
  }
  section('Mass properties', [
    ['Bodies', String(bodies.length)],
    ['Volume', `${vol.toFixed(1)} mm³`],
    ['Mass', `${mass.toFixed(2)} g`],
    ...bodies.slice(0, 6).map((b) => [b.name, `${getMaterial(b.material).name} · ${((b.volume / 1000) * getMaterial(b.material).density).toFixed(2)} g`] as [string, string]),
  ])
  section('Parameters', doc.params.slice(0, 12).map((p) => [p.name, `${p.expr} = ${+(build?.ctx[p.name] ?? 0).toFixed(3)}${p.comment ? '   (' + p.comment + ')' : ''}`] as [string, string]))
  section('Feature history', doc.features.slice(0, doc.rollback).slice(0, 14).map((f, i) => [`${i + 1}. ${f.name}`, f.kind] as [string, string]))
}

export async function exportDrawingPdf() {
  const { doc, build } = useDoc.getState()
  if (!build?.bodies.length) return useUI.getState().notify('Nothing to draw yet', 'error')
  const render = useUI.getState().lastRender
  const model = buildSheet(doc, build, render)
  const pdf = new jsPDF({ orientation: 'landscape', unit: 'mm', format: [model.w, model.h], compress: true })
  pdf.setProperties({ title: `${doc.drawing.title.part} – Engineering Drawing`, creator: 'FusionWeb' })
  drawPrims(pdf, model.prims)
  if (doc.drawing.report !== false || (doc.drawing.embedRender && render)) reportPage(pdf, doc, build, model, doc.drawing.embedRender ? render : null)
  pdf.save(`${doc.name.replace(/[^\w.-]+/g, '_')}_drawing.pdf`)
  useUI.getState().notify('PDF drawing exported', 'ok')
}

export function pdfBlob(): Blob | null {
  const { doc, build } = useDoc.getState()
  if (!build) return null
  const model = buildSheet(doc, build, null)
  const pdf = new jsPDF({ orientation: 'landscape', unit: 'mm', format: [model.w, model.h] })
  drawPrims(pdf, model.prims)
  return pdf.output('blob')
}
