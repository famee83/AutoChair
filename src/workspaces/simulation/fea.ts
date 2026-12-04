import type { BodyResult } from '../../kernel/features'
import { findFace } from '../../kernel/features'
import { weld } from '../../kernel/mesh'
import { getMaterial } from '../../kernel/materials'
import type { SimSetup } from '../../kernel/types'
import type { SimResult } from '../../store/sim'
import { heat } from '../../lib/simView'
import type { V3 } from '../../kernel/vec'

/** 24×24 stiffness of a unit cube hex8 element with E = 1. */
function unitStiffness(nu: number): Float64Array {
  const lam = nu / ((1 + nu) * (1 - 2 * nu))
  const mu = 1 / (2 * (1 + nu))
  const D = [
    [lam + 2 * mu, lam, lam, 0, 0, 0],
    [lam, lam + 2 * mu, lam, 0, 0, 0],
    [lam, lam, lam + 2 * mu, 0, 0, 0],
    [0, 0, 0, mu, 0, 0],
    [0, 0, 0, 0, mu, 0],
    [0, 0, 0, 0, 0, mu],
  ]
  const xi: V3[] = [[-1, -1, -1], [1, -1, -1], [1, 1, -1], [-1, 1, -1], [-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1]]
  const g = 1 / Math.sqrt(3)
  const K = new Float64Array(576)
  for (const gx of [-g, g])
    for (const gy of [-g, g])
      for (const gz of [-g, g]) {
        const B = Array.from({ length: 6 }, () => new Array(24).fill(0))
        for (let i = 0; i < 8; i++) {
          // unit cube: x = (ξ+1)/2 → d/dx = 2 d/dξ
          const dx = (2 * xi[i][0] * (1 + gy * xi[i][1]) * (1 + gz * xi[i][2])) / 8
          const dy = (2 * xi[i][1] * (1 + gx * xi[i][0]) * (1 + gz * xi[i][2])) / 8
          const dz = (2 * xi[i][2] * (1 + gx * xi[i][0]) * (1 + gy * xi[i][1])) / 8
          B[0][i * 3] = dx
          B[1][i * 3 + 1] = dy
          B[2][i * 3 + 2] = dz
          B[3][i * 3] = dy
          B[3][i * 3 + 1] = dx
          B[4][i * 3 + 1] = dz
          B[4][i * 3 + 2] = dy
          B[5][i * 3] = dz
          B[5][i * 3 + 2] = dx
        }
        const detJ = 1 / 8
        const DB = D.map((row) => new Array(24).fill(0).map((_, c) => row.reduce((s, v, k) => s + v * B[k][c], 0)))
        for (let a = 0; a < 24; a++)
          for (let b = 0; b < 24; b++) {
            let s = 0
            for (let k = 0; k < 6; k++) s += B[k][a] * DB[k][b]
            K[a * 24 + b] += s * detJ
          }
      }
  return K
}

function pointTriDist(p: V3, a: V3, b: V3, c: V3): number {
  // closest point on triangle (Ericson)
  const ab: V3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]]
  const ac: V3 = [c[0] - a[0], c[1] - a[1], c[2] - a[2]]
  const ap: V3 = [p[0] - a[0], p[1] - a[1], p[2] - a[2]]
  const d = (u: V3, v: V3) => u[0] * v[0] + u[1] * v[1] + u[2] * v[2]
  const d1 = d(ab, ap)
  const d2 = d(ac, ap)
  let q: V3
  if (d1 <= 0 && d2 <= 0) q = a
  else {
    const bp: V3 = [p[0] - b[0], p[1] - b[1], p[2] - b[2]]
    const d3 = d(ab, bp)
    const d4 = d(ac, bp)
    if (d3 >= 0 && d4 <= d3) q = b
    else {
      const vc = d1 * d4 - d3 * d2
      if (vc <= 0 && d1 >= 0 && d3 <= 0) {
        const v = d1 / (d1 - d3)
        q = [a[0] + ab[0] * v, a[1] + ab[1] * v, a[2] + ab[2] * v]
      } else {
        const cp: V3 = [p[0] - c[0], p[1] - c[1], p[2] - c[2]]
        const d5 = d(ab, cp)
        const d6 = d(ac, cp)
        if (d6 >= 0 && d5 <= d6) q = c
        else {
          const vb = d5 * d2 - d1 * d6
          if (vb <= 0 && d2 >= 0 && d6 <= 0) {
            const w = d2 / (d2 - d6)
            q = [a[0] + ac[0] * w, a[1] + ac[1] * w, a[2] + ac[2] * w]
          } else {
            const va = d3 * d6 - d5 * d4
            if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) {
              const w = (d4 - d3) / (d4 - d3 + d5 - d6)
              q = [b[0] + (c[0] - b[0]) * w, b[1] + (c[1] - b[1]) * w, b[2] + (c[2] - b[2]) * w]
            } else {
              const den = 1 / (va + vb + vc)
              const v = vb * den
              const w = vc * den
              q = [a[0] + ab[0] * v + ac[0] * w, a[1] + ab[1] * v + ac[1] * w, a[2] + ab[2] * v + ac[2] * w]
            }
          }
        }
      }
    }
  }
  return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2])
}

export async function runFEA(
  bodies: BodyResult[],
  setup: SimSetup,
  onProgress: (p: number) => void,
): Promise<SimResult> {
  const t0 = performance.now()
  const solids = bodies.filter((b) => !b.surface && b.visible)
  if (!setup.fixed.length) throw new Error('Add at least one Fixed Constraint')
  if (!setup.loads.length) throw new Error('Add at least one Force Load')
  const anal = solids.map((b) => ({ id: b.id, analysis: b.analysis }))
  const f0 = findFace(anal, setup.fixed[0])
  if (!f0) throw new Error('Fixed face not found – re-select it')
  const body = solids.find((b) => b.id === f0.bodyId)!
  const mat = getMaterial(setup.material ?? body.material)
  const { pos, tris } = weld(body.mesh)
  // grid
  const min: V3 = [...body.min]
  const max: V3 = [...body.max]
  const dim = [max[0] - min[0], max[1] - min[1], max[2] - min[2]]
  const res = Math.max(8, setup.resolution < 8 ? 24 : setup.resolution)
  const h = Math.max(...dim) / res
  const nx = Math.max(1, Math.ceil(dim[0] / h))
  const ny = Math.max(1, Math.ceil(dim[1] / h))
  const nz = Math.max(1, Math.ceil(dim[2] / h))
  const idx = (i: number, j: number, k: number) => (k * ny + j) * nx + i
  const inside = new Uint8Array(nx * ny * nz)
  // column ray casting along +Z
  const jit = h * 1.37e-3
  const cols: number[][] = Array.from({ length: nx * ny }, () => [])
  for (const [a, b, c] of tris) {
    const A = pos[a], B = pos[b], C = pos[c]
    const x0 = Math.min(A[0], B[0], C[0]), x1 = Math.max(A[0], B[0], C[0])
    const y0 = Math.min(A[1], B[1], C[1]), y1 = Math.max(A[1], B[1], C[1])
    const i0 = Math.max(0, Math.floor((x0 - min[0]) / h - 0.5) - 1)
    const i1 = Math.min(nx - 1, Math.ceil((x1 - min[0]) / h - 0.5) + 1)
    const j0 = Math.max(0, Math.floor((y0 - min[1]) / h - 0.5) - 1)
    const j1 = Math.min(ny - 1, Math.ceil((y1 - min[1]) / h - 0.5) + 1)
    const den = (B[1] - C[1]) * (A[0] - C[0]) + (C[0] - B[0]) * (A[1] - C[1])
    if (Math.abs(den) < 1e-14) continue
    for (let j = j0; j <= j1; j++)
      for (let i = i0; i <= i1; i++) {
        const px = min[0] + (i + 0.5) * h + jit
        const py = min[1] + (j + 0.5) * h + jit * 1.7
        const l1 = ((B[1] - C[1]) * (px - C[0]) + (C[0] - B[0]) * (py - C[1])) / den
        const l2 = ((C[1] - A[1]) * (px - C[0]) + (A[0] - C[0]) * (py - C[1])) / den
        const l3 = 1 - l1 - l2
        if (l1 < 0 || l2 < 0 || l3 < 0) continue
        cols[j * nx + i].push(l1 * A[2] + l2 * B[2] + l3 * C[2])
      }
  }
  let nElem = 0
  for (let j = 0; j < ny; j++)
    for (let i = 0; i < nx; i++) {
      const zs = cols[j * nx + i].sort((a, b) => a - b)
      for (let k = 0; k < nz; k++) {
        const z = min[2] + (k + 0.5) * h
        let n = 0
        for (const v of zs) if (v < z) n++
        if (n % 2 === 1) {
          inside[idx(i, j, k)] = 1
          nElem++
        }
      }
    }
  if (nElem < 8) throw new Error('Model is too small for the chosen resolution')
  // nodes
  const NX = nx + 1
  const NY = ny + 1
  const NZ = nz + 1
  const nid = (i: number, j: number, k: number) => (k * NY + j) * NX + i
  const nodeActive = new Uint8Array(NX * NY * NZ)
  const elems = new Int32Array(nElem * 8)
  const eIndex = new Int32Array(nx * ny * nz).fill(-1)
  let e = 0
  for (let k = 0; k < nz; k++)
    for (let j = 0; j < ny; j++)
      for (let i = 0; i < nx; i++) {
        if (!inside[idx(i, j, k)]) continue
        eIndex[idx(i, j, k)] = e
        const ns = [nid(i, j, k), nid(i + 1, j, k), nid(i + 1, j + 1, k), nid(i, j + 1, k), nid(i, j, k + 1), nid(i + 1, j, k + 1), nid(i + 1, j + 1, k + 1), nid(i, j + 1, k + 1)]
        ns.forEach((n, q) => {
          elems[e * 8 + q] = n
          nodeActive[n] = 1
        })
        e++
      }
  const nodePos = (n: number): V3 => {
    const i = n % NX
    const j = Math.floor(n / NX) % NY
    const k = Math.floor(n / (NX * NY))
    return [min[0] + i * h, min[1] + j * h, min[2] + k * h]
  }
  const ndof = NX * NY * NZ * 3
  const fixed = new Uint8Array(ndof)
  const f = new Float64Array(ndof)
  const tol = h * 0.8
  const faceTris = (ref: Parameters<typeof findFace>[1]) => {
    const hit = findFace([{ id: body.id, analysis: body.analysis }], ref)
    if (!hit) return null
    const g = body.analysis.groups[hit.group]
    // group tris are indices into the original mesh; map to positions directly
    return g.tris.map((t) => [0, 1, 2].map((q) => {
      const vi = body.mesh.indices[t * 3 + q]
      return [body.mesh.positions[vi * 3], body.mesh.positions[vi * 3 + 1], body.mesh.positions[vi * 3 + 2]] as V3
    }))
  }
  const nodesOnFace = (tl: V3[][]): number[] => {
    const out: number[] = []
    for (let n = 0; n < nodeActive.length; n++) {
      if (!nodeActive[n]) continue
      const p = nodePos(n)
      for (const t of tl)
        if (pointTriDist(p, t[0], t[1], t[2]) < tol) {
          out.push(n)
          break
        }
    }
    return out
  }
  let nFixed = 0
  for (const ref of setup.fixed) {
    const tl = faceTris(ref)
    if (!tl) continue
    for (const n of nodesOnFace(tl)) {
      for (let c = 0; c < 3; c++) fixed[n * 3 + c] = 1
      nFixed++
    }
  }
  if (!nFixed) throw new Error('No mesh nodes found on the fixed face (try a finer resolution)')
  let totalForce = 0
  for (const ld of setup.loads) {
    const tl = faceTris(ld.face)
    if (!tl) continue
    const ns = nodesOnFace(tl).filter((n) => !fixed[n * 3])
    if (!ns.length) throw new Error('No mesh nodes found on the load face (try a finer resolution)')
    const F = ld.force ?? [0, 0, 0]
    for (const n of ns) for (let c = 0; c < 3; c++) f[n * 3 + c] += F[c] / ns.length
    totalForce += Math.hypot(F[0], F[1], F[2])
  }
  if (totalForce === 0) throw new Error('Load magnitude is zero')

  // matrix-free CG
  const Ku = unitStiffness(mat.nu)
  const Eh = mat.E * h
  const u = new Float64Array(ndof)
  const dofs = new Int32Array(24)
  const matvec = (x: Float64Array, y: Float64Array) => {
    y.fill(0)
    const xe = new Float64Array(24)
    for (let el = 0; el < nElem; el++) {
      for (let q = 0; q < 8; q++) {
        const n = elems[el * 8 + q]
        for (let c = 0; c < 3; c++) {
          dofs[q * 3 + c] = n * 3 + c
          xe[q * 3 + c] = fixed[n * 3 + c] ? 0 : x[n * 3 + c]
        }
      }
      for (let a = 0; a < 24; a++) {
        if (fixed[dofs[a]]) continue
        let s = 0
        const row = a * 24
        for (let b = 0; b < 24; b++) s += Ku[row + b] * xe[b]
        y[dofs[a]] += s * Eh
      }
    }
    for (let d = 0; d < ndof; d++) if (fixed[d]) y[d] = x[d]
  }
  const diag = new Float64Array(ndof).fill(0)
  for (let el = 0; el < nElem; el++)
    for (let q = 0; q < 8; q++) {
      const n = elems[el * 8 + q]
      for (let c = 0; c < 3; c++) diag[n * 3 + c] += Ku[(q * 3 + c) * 24 + q * 3 + c] * Eh
    }
  for (let d = 0; d < ndof; d++) if (fixed[d] || diag[d] === 0) diag[d] = 1
  const r = new Float64Array(ndof)
  const z = new Float64Array(ndof)
  const p = new Float64Array(ndof)
  const Ap = new Float64Array(ndof)
  for (let d = 0; d < ndof; d++) r[d] = fixed[d] ? 0 : f[d]
  for (let d = 0; d < ndof; d++) z[d] = r[d] / diag[d]
  p.set(z)
  let rz = 0
  for (let d = 0; d < ndof; d++) rz += r[d] * z[d]
  const r0 = Math.sqrt(r.reduce((s, v) => s + v * v, 0))
  const maxIt = 3000
  for (let it = 0; it < maxIt; it++) {
    matvec(p, Ap)
    let pAp = 0
    for (let d = 0; d < ndof; d++) pAp += p[d] * Ap[d]
    if (pAp <= 0) break
    const alpha = rz / pAp
    let rn = 0
    for (let d = 0; d < ndof; d++) {
      u[d] += alpha * p[d]
      r[d] -= alpha * Ap[d]
      rn += r[d] * r[d]
    }
    if (Math.sqrt(rn) < 1e-7 * r0) break
    let rzn = 0
    for (let d = 0; d < ndof; d++) {
      z[d] = r[d] / diag[d]
      rzn += r[d] * z[d]
    }
    const beta = rzn / rz
    rz = rzn
    for (let d = 0; d < ndof; d++) p[d] = z[d] + beta * p[d]
    if (it % 15 === 0) {
      onProgress(Math.min(0.95, 0.1 + (it / 600) * 0.85))
      await new Promise((res2) => setTimeout(res2, 0))
    }
  }
  for (let d = 0; d < ndof; d++) if (fixed[d]) u[d] = 0

  // element stresses at centre
  const lam = (mat.nu) / ((1 + mat.nu) * (1 - 2 * mat.nu))
  const mu = 1 / (2 * (1 + mat.nu))
  const xi: V3[] = [[-1, -1, -1], [1, -1, -1], [1, 1, -1], [-1, 1, -1], [-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1]]
  const vm = new Float32Array(nElem)
  const nodeVM = new Float64Array(NX * NY * NZ)
  const nodeCnt = new Float64Array(NX * NY * NZ)
  for (let el = 0; el < nElem; el++) {
    let exx = 0, eyy = 0, ezz = 0, gxy = 0, gyz = 0, gzx = 0
    for (let q = 0; q < 8; q++) {
      const n = elems[el * 8 + q]
      const ux = u[n * 3], uy = u[n * 3 + 1], uz = u[n * 3 + 2]
      const dx = (2 * xi[q][0]) / 8 / h
      const dy = (2 * xi[q][1]) / 8 / h
      const dz = (2 * xi[q][2]) / 8 / h
      exx += dx * ux; eyy += dy * uy; ezz += dz * uz
      gxy += dy * ux + dx * uy
      gyz += dz * uy + dy * uz
      gzx += dz * ux + dx * uz
    }
    const tr = exx + eyy + ezz
    const E = mat.E
    const sx = E * (lam * tr + 2 * mu * exx)
    const sy = E * (lam * tr + 2 * mu * eyy)
    const sz = E * (lam * tr + 2 * mu * ezz)
    const txy = E * mu * gxy, tyz = E * mu * gyz, tzx = E * mu * gzx
    const v = Math.sqrt(Math.max(0, sx * sx + sy * sy + sz * sz - sx * sy - sy * sz - sz * sx + 3 * (txy * txy + tyz * tyz + tzx * tzx)))
    vm[el] = v
    for (let q = 0; q < 8; q++) {
      const n = elems[el * 8 + q]
      nodeVM[n] += v
      nodeCnt[n]++
    }
  }
  let maxVM = 0
  for (let n = 0; n < nodeVM.length; n++) {
    if (nodeCnt[n]) {
      nodeVM[n] /= nodeCnt[n]
      maxVM = Math.max(maxVM, nodeVM[n])
    }
  }
  let maxDisp = 0
  for (let n = 0; n < NX * NY * NZ; n++) if (nodeActive[n]) maxDisp = Math.max(maxDisp, Math.hypot(u[n * 3], u[n * 3 + 1], u[n * 3 + 2]))

  // sample onto the visual mesh (trilinear over active nodes)
  const sample = (pt: V3, nrm: V3 | null) => {
    const sh = h * 0.35
    const q: V3 = nrm ? [pt[0] - nrm[0] * sh, pt[1] - nrm[1] * sh, pt[2] - nrm[2] * sh] : pt
    const fx = (q[0] - min[0]) / h
    const fy = (q[1] - min[1]) / h
    const fz = (q[2] - min[2]) / h
    const i0 = Math.max(0, Math.min(nx - 1, Math.floor(fx)))
    const j0 = Math.max(0, Math.min(ny - 1, Math.floor(fy)))
    const k0 = Math.max(0, Math.min(nz - 1, Math.floor(fz)))
    let sv = 0, sw = 0
    let dux = 0, duy = 0, duz = 0
    for (let dk = 0; dk <= 1; dk++)
      for (let dj = 0; dj <= 1; dj++)
        for (let di = 0; di <= 1; di++) {
          const n = nid(i0 + di, j0 + dj, k0 + dk)
          if (!nodeActive[n]) continue
          const wx = di ? fx - i0 : 1 - (fx - i0)
          const wy = dj ? fy - j0 : 1 - (fy - j0)
          const wz = dk ? fz - k0 : 1 - (fz - k0)
          const w = Math.max(0, wx) * Math.max(0, wy) * Math.max(0, wz) + 1e-9
          sv += w * nodeVM[n]
          dux += w * u[n * 3]
          duy += w * u[n * 3 + 1]
          duz += w * u[n * 3 + 2]
          sw += w
        }
    return sw ? { v: sv / sw, d: [dux / sw, duy / sw, duz / sw] as V3 } : { v: 0, d: [0, 0, 0] as V3 }
  }
  const colors: Record<string, Float32Array> = {}
  const disp: Record<string, Float32Array> = {}
  for (const b of solids) {
    const nv = b.mesh.positions.length / 3
    const col = new Float32Array(nv * 3)
    const dsp = new Float32Array(nv * 3)
    // vertex normals (area weighted)
    const nrm = new Float32Array(nv * 3)
    for (let t = 0; t < b.mesh.indices.length; t += 3) {
      const ia = b.mesh.indices[t], ib = b.mesh.indices[t + 1], ic = b.mesh.indices[t + 2]
      const P = b.mesh.positions
      const ux = P[ib * 3] - P[ia * 3], uy = P[ib * 3 + 1] - P[ia * 3 + 1], uz = P[ib * 3 + 2] - P[ia * 3 + 2]
      const vx = P[ic * 3] - P[ia * 3], vy = P[ic * 3 + 1] - P[ia * 3 + 1], vz = P[ic * 3 + 2] - P[ia * 3 + 2]
      const nx_ = uy * vz - uz * vy, ny_ = uz * vx - ux * vz, nz_ = ux * vy - uy * vx
      for (const v of [ia, ib, ic]) {
        nrm[v * 3] += nx_
        nrm[v * 3 + 1] += ny_
        nrm[v * 3 + 2] += nz_
      }
    }
    for (let v = 0; v < nv; v++) {
      const l = Math.hypot(nrm[v * 3], nrm[v * 3 + 1], nrm[v * 3 + 2]) || 1
      const s = b.id === body.id ? sample([b.mesh.positions[v * 3], b.mesh.positions[v * 3 + 1], b.mesh.positions[v * 3 + 2]], [nrm[v * 3] / l, nrm[v * 3 + 1] / l, nrm[v * 3 + 2] / l]) : { v: 0, d: [0, 0, 0] as V3 }
      const c = heat(maxVM > 0 ? s.v / maxVM : 0)
      col.set(c, v * 3)
      dsp.set(s.d, v * 3)
    }
    colors[b.id] = col
    disp[b.id] = dsp
  }
  onProgress(1)
  return {
    vm,
    maxVM,
    maxDisp,
    safety: maxVM > 0 ? mat.yieldMPa / maxVM : Infinity,
    yieldMPa: mat.yieldMPa,
    nElem,
    h,
    origin: min,
    dims: [nx, ny, nz],
    colors,
    disp,
    ms: performance.now() - t0,
  }
}
