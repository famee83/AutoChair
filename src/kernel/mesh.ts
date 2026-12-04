import { add, cross, dot, len, mul, norm, sub, type V3 } from './vec'

export interface MeshData {
  positions: Float32Array
  indices: Uint32Array
}

export interface FaceGroup {
  id: number
  tris: number[]
  planar: boolean
  kind: 'plane' | 'cylinder' | 'other'
  normal: V3
  centroid: V3
  area: number
  min: V3
  max: V3
  axis?: V3
  center?: V3
  radius?: number
  concave?: boolean
  axisMin?: number
  axisMax?: number
}

export interface EdgeSeg {
  a: V3
  b: V3
  u1: V3
  u2: V3
  n1: V3
  n2: V3
  convex: boolean
}

export interface EdgeChain {
  id: number
  segs: EdgeSeg[]
  pts: V3[]
  g1: number
  g2: number
  closed: boolean
  convex: boolean
  length: number
  mid: V3
  dir: V3
  n1: V3
  n2: V3
}

export interface HoleInfo {
  center: V3
  axis: V3
  radius: number
  depth: number
  group: number
  /** world position where the hole starts (open end) */
  start: V3
  through: boolean
}

export interface Analysis {
  groups: FaceGroup[]
  edges: EdgeChain[]
  triGroup: Int32Array
  triNormals: Float32Array
  holes: HoleInfo[]
}

const vkey = (x: number, y: number, z: number) => `${Math.round(x * 1e4)},${Math.round(y * 1e4)},${Math.round(z * 1e4)}`

export function weld(mesh: MeshData): { pos: V3[]; tris: [number, number, number][]; src: number[] } {
  const map = new Map<string, number>()
  const pos: V3[] = []
  const remap = new Int32Array(mesh.positions.length / 3)
  for (let i = 0; i < remap.length; i++) {
    const x = mesh.positions[i * 3]
    const y = mesh.positions[i * 3 + 1]
    const z = mesh.positions[i * 3 + 2]
    const k = vkey(x, y, z)
    let id = map.get(k)
    if (id === undefined) {
      id = pos.length
      map.set(k, id)
      pos.push([x, y, z])
    }
    remap[i] = id
  }
  const tris: [number, number, number][] = []
  const src: number[] = []
  for (let t = 0; t < mesh.indices.length; t += 3) {
    const a = remap[mesh.indices[t]]
    const b = remap[mesh.indices[t + 1]]
    const c = remap[mesh.indices[t + 2]]
    if (a === b || b === c || a === c) continue
    tris.push([a, b, c])
    src.push(t / 3)
  }
  return { pos, tris, src }
}

class UF {
  p: number[]
  constructor(n: number) {
    this.p = Array.from({ length: n }, (_, i) => i)
  }
  find(x: number): number {
    while (this.p[x] !== x) {
      this.p[x] = this.p[this.p[x]]
      x = this.p[x]
    }
    return x
  }
  union(a: number, b: number) {
    a = this.find(a)
    b = this.find(b)
    if (a !== b) this.p[b] = a
  }
}

const COPLANAR = Math.cos((0.6 * Math.PI) / 180)
const SMOOTH = (24 * Math.PI) / 180

export function analyze(mesh: MeshData): Analysis {
  const { pos, tris, src } = weld(mesh)
  const nT = tris.length
  const tn: V3[] = new Array(nT)
  const ta = new Float64Array(nT)
  for (let t = 0; t < nT; t++) {
    const [a, b, c] = tris[t]
    const cr = cross(sub(pos[b], pos[a]), sub(pos[c], pos[a]))
    ta[t] = len(cr) / 2
    tn[t] = norm(cr)
  }
  // edge -> triangles
  const emap = new Map<number, number[]>()
  const ek = (a: number, b: number) => (a < b ? a * 4194304 + b : b * 4194304 + a)
  for (let t = 0; t < nT; t++) {
    const [a, b, c] = tris[t]
    for (const [u, v] of [[a, b], [b, c], [c, a]] as [number, number][]) {
      const k = ek(u, v)
      const l = emap.get(k)
      if (l) l.push(t)
      else emap.set(k, [t])
    }
  }
  // phase 1: coplanar clusters
  const uf1 = new UF(nT)
  for (const l of emap.values()) if (l.length === 2 && dot(tn[l[0]], tn[l[1]]) > COPLANAR) uf1.union(l[0], l[1])
  const clusterOf = new Int32Array(nT)
  const cid = new Map<number, number>()
  for (let t = 0; t < nT; t++) {
    const r = uf1.find(t)
    if (!cid.has(r)) cid.set(r, cid.size)
    clusterOf[t] = cid.get(r)!
  }
  const nC = cid.size
  // cluster adjacency with dihedral angles
  const nb: Map<number, number>[] = Array.from({ length: nC }, () => new Map())
  for (const l of emap.values()) {
    if (l.length !== 2) continue
    const ca = clusterOf[l[0]]
    const cb = clusterOf[l[1]]
    if (ca === cb) continue
    const ang = Math.acos(Math.max(-1, Math.min(1, dot(tn[l[0]], tn[l[1]]))))
    if (!nb[ca].has(cb)) {
      nb[ca].set(cb, ang)
      nb[cb].set(ca, ang)
    }
  }
  const supported = (a: number, b: number, ang: number) => {
    for (const [c, ang2] of nb[a]) if (c !== b && Math.abs(ang2 - ang) < 0.3 * ang && ang2 < SMOOTH) return true
    return false
  }
  const uf2 = new UF(nC)
  for (let a = 0; a < nC; a++)
    for (const [b, ang] of nb[a])
      if (a < b && ang < SMOOTH && supported(a, b, ang) && supported(b, a, ang)) uf2.union(a, b)
  const gid = new Map<number, number>()
  const triGroup = new Int32Array(nT)
  for (let t = 0; t < nT; t++) {
    const r = uf2.find(clusterOf[t])
    if (!gid.has(r)) gid.set(r, gid.size)
    triGroup[t] = gid.get(r)!
  }
  const nG = gid.size
  const multiCluster = new Array<Set<number>>(nG).fill(null as never).map(() => new Set<number>())
  for (let t = 0; t < nT; t++) multiCluster[triGroup[t]].add(clusterOf[t])

  const groups: FaceGroup[] = []
  for (let g = 0; g < nG; g++)
    groups.push({
      id: g,
      tris: [],
      planar: multiCluster[g].size === 1,
      kind: 'other',
      normal: [0, 0, 0],
      centroid: [0, 0, 0],
      area: 0,
      min: [Infinity, Infinity, Infinity],
      max: [-Infinity, -Infinity, -Infinity],
    })
  for (let t = 0; t < nT; t++) {
    const G = groups[triGroup[t]]
    G.tris.push(t)
    G.area += ta[t]
    const [a, b, c] = tris[t]
    const cen = mul(add(add(pos[a], pos[b]), pos[c]), 1 / 3)
    G.centroid = add(G.centroid, mul(cen, ta[t]))
    G.normal = add(G.normal, mul(tn[t], ta[t]))
    for (const v of [a, b, c])
      for (let k = 0; k < 3; k++) {
        G.min[k] = Math.min(G.min[k], pos[v][k])
        G.max[k] = Math.max(G.max[k], pos[v][k])
      }
  }
  for (const G of groups) {
    G.centroid = mul(G.centroid, 1 / (G.area || 1))
    G.normal = norm(G.normal)
    if (G.planar) {
      G.kind = 'plane'
      // snap centroid onto plane
      const t0 = tris[G.tris[0]]
      const p0 = pos[t0[0]]
      G.centroid = sub(G.centroid, mul(G.normal, dot(sub(G.centroid, p0), G.normal)))
    } else classifyCurved(G, tris, tn, pos)
  }

  // feature edges
  type RawSeg = { a: number; b: number; g1: number; g2: number; t1: number; t2: number }
  const raw: RawSeg[] = []
  for (const [k, l] of emap) {
    if (l.length !== 2) continue
    const g1 = triGroup[l[0]]
    const g2 = triGroup[l[1]]
    if (g1 === g2) continue
    const a = Math.floor(k / 4194304)
    const b = k % 4194304
    raw.push({ a, b, g1: Math.min(g1, g2), g2: Math.max(g1, g2), t1: g1 < g2 ? l[0] : l[1], t2: g1 < g2 ? l[1] : l[0] })
  }
  const segOf = (r: RawSeg): EdgeSeg => {
    const A = pos[r.a]
    const B = pos[r.b]
    const d = norm(sub(B, A))
    const other = (t: number) => tris[t].find((v) => v !== r.a && v !== r.b)!
    const perp = (w: V3) => {
      const q = sub(w, A)
      return norm(sub(q, mul(d, dot(q, d))))
    }
    const w1 = pos[other(r.t1)]
    const w2 = pos[other(r.t2)]
    const u1 = perp(w1)
    const u2 = perp(w2)
    const n1 = tn[r.t1]
    const n2 = tn[r.t2]
    // convex if the second face lies below the first face's plane
    const convex = dot(sub(w2, A), n1) < -1e-6 && dot(sub(w1, A), n2) < -1e-6
    return { a: A, b: B, u1, u2, n1, n2, convex }
  }
  const byPair = new Map<string, RawSeg[]>()
  for (const r of raw) {
    const k = `${r.g1}-${r.g2}`
    if (!byPair.has(k)) byPair.set(k, [])
    byPair.get(k)!.push(r)
  }
  const edges: EdgeChain[] = []
  for (const list of byPair.values()) {
    const vmap = new Map<number, number[]>()
    list.forEach((r, i) => {
      for (const v of [r.a, r.b]) {
        if (!vmap.has(v)) vmap.set(v, [])
        vmap.get(v)!.push(i)
      }
    })
    const used = new Array(list.length).fill(false)
    const dirOf = (r: RawSeg, from: number) => norm(sub(pos[from === r.a ? r.b : r.a], pos[from]))
    const nextFrom = (v: number, cur: number): number => {
      const dirIn = dirOf(list[cur], v) // pointing back into current seg
      let best = -1
      let bestDot = -2
      for (const j of vmap.get(v)!) {
        if (j === cur || used[j]) continue
        const dj = dirOf(list[j], v)
        const dd = -dot(dirIn, dj) // 1 = straight continuation
        if (dd > bestDot) {
          bestDot = dd
          best = j
        }
      }
      return bestDot > Math.cos((35 * Math.PI) / 180) ? best : -1
    }
    for (let i0 = 0; i0 < list.length; i0++) {
      if (used[i0]) continue
      used[i0] = true
      let chain: { seg: RawSeg; from: number; to: number }[] = [{ seg: list[i0], from: list[i0].a, to: list[i0].b }]
      // forward
      for (;;) {
        const last = chain[chain.length - 1]
        const j = nextFrom(last.to, list.indexOf(last.seg))
        if (j < 0) break
        used[j] = true
        const s = list[j]
        chain.push({ seg: s, from: last.to, to: s.a === last.to ? s.b : s.a })
        if (chain[chain.length - 1].to === chain[0].from) break
      }
      // backward
      if (chain[chain.length - 1].to !== chain[0].from) {
        for (;;) {
          const first = chain[0]
          const j = nextFrom(first.from, list.indexOf(first.seg))
          if (j < 0) break
          used[j] = true
          const s = list[j]
          chain.unshift({ seg: s, from: s.a === first.from ? s.b : s.a, to: first.from })
        }
      }
      const segs = chain.map((c) => {
        const s = segOf(c.seg)
        if (c.from !== c.seg.a) return { ...s, a: s.b, b: s.a }
        return s
      })
      const pts: V3[] = [segs[0].a, ...segs.map((s) => s.b)]
      const closed = chain[chain.length - 1].to === chain[0].from
      let length = 0
      for (const s of segs) length += len(sub(s.b, s.a))
      // midpoint by arc length
      let acc = 0
      let midp: V3 = pts[0]
      for (const s of segs) {
        const l = len(sub(s.b, s.a))
        if (acc + l >= length / 2) {
          midp = add(s.a, mul(sub(s.b, s.a), (length / 2 - acc) / (l || 1)))
          break
        }
        acc += l
      }
      const dir = norm(sub(pts[pts.length - 1], pts[0]))
      edges.push({
        id: edges.length,
        segs,
        pts,
        g1: list[i0].g1,
        g2: list[i0].g2,
        closed,
        convex: segs.filter((s) => s.convex).length > segs.length / 2,
        length,
        mid: midp,
        dir: closed ? norm(sub(segs[0].b, segs[0].a)) : dir,
        n1: segs[0].n1,
        n2: segs[0].n2,
      })
    }
  }

  // holes: concave cylinders
  const holes: HoleInfo[] = []
  for (const G of groups) {
    if (G.kind !== 'cylinder' || !G.concave || !G.axis || !G.center || !G.radius) continue
    const axMin = G.axisMin!
    const axMax = G.axisMax!
    const depth = axMax - axMin
    // pick the open end: the end that has a ring edge shared with a plane facing away from the axis direction
    const startLo = add(G.center, mul(G.axis, axMin))
    const startHi = add(G.center, mul(G.axis, axMax))
    // open end is where adjacent planar face's normal is parallel to axis and points outward of the cylinder
    let start = startLo
    let through = false
    const ends = edges.filter((e) => (e.g1 === G.id || e.g2 === G.id) && e.closed)
    let openLo = false
    let openHi = false
    for (const e of ends) {
      const m = dot(sub(e.mid, G.center), G.axis)
      const other = groups[e.g1 === G.id ? e.g2 : e.g1]
      if (other.kind !== 'plane') continue
      const facesOut = dot(other.normal, G.axis) // normal along axis direction
      // outward face normal pointing along +axis at hi end means open at hi
      if (Math.abs(m - axMax) < Math.abs(m - axMin)) {
        if (facesOut > 0.9) openHi = true
      } else if (facesOut < -0.9) openLo = true
    }
    if (openLo && openHi) through = true
    if (openHi && !openLo) start = startHi
    holes.push({
      center: G.center,
      axis: openHi && !openLo ? mul(G.axis, -1) : G.axis,
      radius: G.radius,
      depth,
      group: G.id,
      start,
      through,
    })
  }
  const nOrig = mesh.indices.length / 3
  const triNormals = new Float32Array(nOrig * 3)
  const triGroupOrig = new Int32Array(nOrig).fill(-1)
  tn.forEach((n, i) => {
    triNormals.set(n, src[i] * 3)
    triGroupOrig[src[i]] = triGroup[i]
  })
  for (const G of groups) G.tris = G.tris.map((t) => src[t])
  return { groups, edges, triGroup: triGroupOrig, triNormals, holes }
}

function classifyCurved(G: FaceGroup, tris: [number, number, number][], tn: V3[], pos: V3[]) {
  // axis candidate = cross of two most different normals
  let best: V3 = [0, 0, 0]
  let bl = 0
  const sample = G.tris.slice(0, 40)
  for (let i = 0; i < sample.length; i++)
    for (let j = i + 1; j < sample.length; j++) {
      const c = cross(tn[sample[i]], tn[sample[j]])
      const l = len(c)
      if (l > bl) {
        bl = l
        best = c
      }
    }
  if (bl < 0.1) return
  const axis = norm(best)
  let ok = true
  for (const t of G.tris)
    if (Math.abs(dot(tn[t], axis)) > 0.06) {
      ok = false
      break
    }
  if (!ok) return
  // circle fit in plane ⟂ axis (algebraic)
  const ref: V3 = Math.abs(axis[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0]
  const ex = norm(cross(ref, axis))
  const ey = cross(axis, ex)
  const pts = new Set<number>()
  for (const t of G.tris) tris[t].forEach((v) => pts.add(v))
  let sx = 0, sy = 0, sxx = 0, syy = 0, sxy = 0, sz = 0, sxz = 0, syz = 0
  const n = pts.size
  for (const v of pts) {
    const x = dot(pos[v], ex)
    const y = dot(pos[v], ey)
    const z = x * x + y * y
    sx += x; sy += y; sxx += x * x; syy += y * y; sxy += x * y; sz += z; sxz += x * z; syz += y * z
  }
  // solve [sxx sxy sx; sxy syy sy; sx sy n] [A B C] = [sxz syz sz]
  const M = [
    [sxx, sxy, sx, sxz],
    [sxy, syy, sy, syz],
    [sx, sy, n, sz],
  ]
  for (let c = 0; c < 3; c++) {
    let p = c
    for (let r = c + 1; r < 3; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r
    ;[M[c], M[p]] = [M[p], M[c]]
    if (Math.abs(M[c][c]) < 1e-12) return
    for (let r = 0; r < 3; r++) {
      if (r === c) continue
      const f = M[r][c] / M[c][c]
      for (let k = c; k < 4; k++) M[r][k] -= f * M[c][k]
    }
  }
  const A = M[0][3] / M[0][0]
  const B = M[1][3] / M[1][1]
  const C = M[2][3] / M[2][2]
  const cx = A / 2
  const cy = B / 2
  const r = Math.sqrt(Math.max(0, C + cx * cx + cy * cy))
  // axial position: use mean of projections
  let az = 0
  let amin = Infinity
  let amax = -Infinity
  for (const v of pts) {
    const a = dot(pos[v], axis)
    az += a
    amin = Math.min(amin, a)
    amax = Math.max(amax, a)
  }
  az /= n
  const center = add(add(mul(ex, cx), mul(ey, cy)), mul(axis, az))
  // validate radius
  let maxDev = 0
  for (const v of pts) {
    const d = sub(pos[v], center)
    const rr = Math.hypot(dot(d, ex), dot(d, ey))
    maxDev = Math.max(maxDev, Math.abs(rr - r))
  }
  if (maxDev > 0.05 * Math.max(r, 1)) return
  // concave when normals point towards the axis
  let toward = 0
  for (const t of G.tris) {
    const [a] = tris[t]
    const rv = sub(pos[a], center)
    const radial = sub(rv, mul(axis, dot(rv, axis)))
    if (dot(tn[t], radial) < 0) toward++
  }
  G.kind = 'cylinder'
  G.axis = axis
  G.center = center
  G.radius = r
  G.concave = toward > G.tris.length / 2
  G.axisMin = amin - az
  G.axisMax = amax - az
}

export function meshBounds(m: MeshData): { min: V3; max: V3 } {
  const min: V3 = [Infinity, Infinity, Infinity]
  const max: V3 = [-Infinity, -Infinity, -Infinity]
  for (let i = 0; i < m.positions.length; i += 3)
    for (let k = 0; k < 3; k++) {
      min[k] = Math.min(min[k], m.positions[i + k])
      max[k] = Math.max(max[k], m.positions[i + k])
    }
  return { min, max }
}
