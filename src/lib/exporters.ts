import type { BuildResult } from '../kernel/features'
import type { Doc } from '../kernel/types'
import { getMaterial } from '../kernel/materials'
import { downloadBlob, downloadText, pickFile } from './files'
import { useDoc } from '../store/doc'
import { useUI } from '../store/ui'

const solids = (b: BuildResult | null) => (b?.bodies ?? []).filter((x) => !x.surface && x.visible)

export function exportSTL(build: BuildResult | null, name: string) {
  const bodies = solids(build)
  let tris = 0
  bodies.forEach((b) => (tris += b.mesh.indices.length / 3))
  const buf = new ArrayBuffer(84 + tris * 50)
  const dv = new DataView(buf)
  const hdr = 'FusionWeb binary STL'
  for (let i = 0; i < hdr.length; i++) dv.setUint8(i, hdr.charCodeAt(i))
  dv.setUint32(80, tris, true)
  let o = 84
  for (const b of bodies) {
    const p = b.mesh.positions
    const ix = b.mesh.indices
    for (let t = 0; t < ix.length; t += 3) {
      const a = ix[t] * 3
      const bb = ix[t + 1] * 3
      const c = ix[t + 2] * 3
      const ux = p[bb] - p[a], uy = p[bb + 1] - p[a + 1], uz = p[bb + 2] - p[a + 2]
      const vx = p[c] - p[a], vy = p[c + 1] - p[a + 1], vz = p[c + 2] - p[a + 2]
      let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx
      const l = Math.hypot(nx, ny, nz) || 1
      nx /= l; ny /= l; nz /= l
      for (const v of [nx, ny, nz, p[a], p[a + 1], p[a + 2], p[bb], p[bb + 1], p[bb + 2], p[c], p[c + 1], p[c + 2]]) {
        dv.setFloat32(o, v, true)
        o += 4
      }
      dv.setUint16(o, 0, true)
      o += 2
    }
  }
  downloadBlob(`${name}.stl`, new Blob([buf], { type: 'model/stl' }))
}

export function exportOBJ(build: BuildResult | null, name: string) {
  let out = `# FusionWeb OBJ export\n`
  let off = 1
  for (const b of solids(build)) {
    out += `o ${b.name.replace(/\s+/g, '_')}\n`
    const p = b.mesh.positions
    for (let i = 0; i < p.length; i += 3) out += `v ${p[i].toFixed(5)} ${p[i + 1].toFixed(5)} ${p[i + 2].toFixed(5)}\n`
    const ix = b.mesh.indices
    for (let t = 0; t < ix.length; t += 3) out += `f ${ix[t] + off} ${ix[t + 1] + off} ${ix[t + 2] + off}\n`
    off += p.length / 3
  }
  downloadText(`${name}.obj`, out, 'text/plain')
}

/** A STEP-like, human-readable JSON description of the B-rep recovered from the mesh. */
export function exportStepJson(doc: Doc, build: BuildResult | null) {
  const out = {
    format: 'FusionWeb-STEP-JSON',
    version: 1,
    units: 'mm',
    name: doc.name,
    parameters: Object.fromEntries(doc.params.map((p) => [p.name, { expression: p.expr, value: build?.ctx[p.name] }])),
    features: doc.features.slice(0, doc.rollback).map((f) => ({ id: f.id, name: f.name, type: f.kind })),
    bodies: solids(build).map((b) => ({
      id: b.id,
      name: b.name,
      material: getMaterial(b.material).name,
      volume_mm3: +b.volume.toFixed(4),
      mass_g: +((b.volume / 1000) * getMaterial(b.material).density).toFixed(4),
      bbox: { min: b.min, max: b.max },
      faces: b.analysis.groups.map((g) => ({ id: g.id, type: g.kind.toUpperCase(), area: +g.area.toFixed(4), normal: g.kind === 'plane' ? g.normal : undefined, origin: g.centroid, axis: g.axis, radius: g.radius })),
      edges: b.analysis.edges.map((e) => ({ id: e.id, faces: [e.g1, e.g2], closed: e.closed, length: +e.length.toFixed(4), start: e.pts[0], end: e.pts[e.pts.length - 1] })),
      mesh: { vertices: Array.from(b.mesh.positions, (v) => +v.toFixed(5)), triangles: Array.from(b.mesh.indices) },
    })),
  }
  downloadText(`${doc.name.replace(/[^\w.-]+/g, '_')}.step.json`, JSON.stringify(out), 'application/json')
}

export async function openProject() {
  const f = await pickFile('.json,application/json')
  if (!f) return
  try {
    const j = JSON.parse(await f.text())
    const doc = (j.doc ?? j) as Doc
    if (!doc.features || !doc.sketches) throw new Error('Not a FusionWeb project file')
    useDoc.getState().loadDoc(doc)
    useUI.getState().set({ sketch: null, sel: [], dialog: null })
    useUI.getState().requestView({ kind: 'home' })
    useUI.getState().notify(`Opened ${f.name}`, 'ok')
  } catch (e) {
    useUI.getState().notify(`Could not open file: ${(e as Error).message}`, 'error')
  }
}
