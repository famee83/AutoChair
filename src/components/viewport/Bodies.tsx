import { useMemo } from 'react'
import { Line } from '@react-three/drei'
import type { ThreeEvent } from '@react-three/fiber'
import * as THREE from 'three'
import { toCreasedNormals } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import type { BodyResult } from '../../kernel/features'
import { useDoc } from '../../store/doc'
import { useUI, type Sel } from '../../store/ui'
import { dist, dot, norm, sub, type V3 } from '../../kernel/vec'
import { getMaterialFor, EDGE_COLOR, HOVER_COLOR, SEL_COLOR } from './materials'
import { useSim } from '../../store/sim'

const sameSel = (a: Sel | null, b: Sel | null) => !!a && !!b && JSON.stringify(a) === JSON.stringify(b)

export function makeGeometry(body: BodyResult, colors?: Float32Array | null): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.BufferAttribute(body.mesh.positions, 3))
  g.setIndex(new THREE.BufferAttribute(body.mesh.indices, 1))
  if (colors) g.setAttribute('color', new THREE.BufferAttribute(colors, 3))
  const out = toCreasedNormals(g, (35 * Math.PI) / 180)
  g.dispose()
  // box-projected UVs for brushed / weave textures (mm → 1 tile per 25 mm)
  const pos = out.getAttribute('position')
  const uv = new Float32Array(pos.count * 2)
  for (let i = 0; i < pos.count; i += 3) {
    const a = new THREE.Vector3().fromBufferAttribute(pos, i)
    const b = new THREE.Vector3().fromBufferAttribute(pos, i + 1)
    const c = new THREE.Vector3().fromBufferAttribute(pos, i + 2)
    const n = new THREE.Vector3().crossVectors(b.clone().sub(a), c.clone().sub(a))
    const ax = Math.abs(n.x)
    const ay = Math.abs(n.y)
    const az = Math.abs(n.z)
    for (let k = 0; k < 3; k++) {
      const v = k === 0 ? a : k === 1 ? b : c
      let u: number, w: number
      if (az >= ax && az >= ay) [u, w] = [v.x, v.y]
      else if (ay >= ax) [u, w] = [v.x, v.z]
      else [u, w] = [v.y, v.z]
      uv[(i + k) * 2] = u / 25
      uv[(i + k) * 2 + 1] = w / 25
    }
  }
  out.setAttribute('uv', new THREE.BufferAttribute(uv, 2))
  return out
}

/** Nearest feature-edge chain to a local point. */
export function nearestEdge(body: BodyResult, p: V3, tol: number): number | null {
  let best: number | null = null
  let bd = tol
  for (const c of body.analysis.edges)
    for (const s of c.segs) {
      const ab = sub(s.b, s.a)
      const l2 = dot(ab, ab) || 1
      const t = Math.max(0, Math.min(1, dot(sub(p, s.a), ab) / l2))
      const q: V3 = [s.a[0] + ab[0] * t, s.a[1] + ab[1] * t, s.a[2] + ab[2] * t]
      const d = dist(p, q)
      if (d < bd) {
        bd = d
        best = c.id
      }
    }
  return best
}

export function nearestVertex(body: BodyResult, p: V3, tol: number): V3 | null {
  let best: V3 | null = null
  let bd = tol
  for (const c of body.analysis.edges)
    for (const q of [c.pts[0], c.pts[c.pts.length - 1]]) {
      const d = dist(p, q)
      if (d < bd) {
        bd = d
        best = q
      }
    }
  return best
}

function worldPerPixel(e: ThreeEvent<PointerEvent | MouseEvent>) {
  const cam = e.camera as THREE.PerspectiveCamera & THREE.OrthographicCamera
  const h = (e as unknown as { target: HTMLElement }).target ? 0 : 0
  void h
  const size = e.nativeEvent.target instanceof HTMLElement ? e.nativeEvent.target.clientHeight : 800
  if ((cam as THREE.OrthographicCamera).isOrthographicCamera) return (cam.top - cam.bottom) / cam.zoom / size
  const d = cam.position.distanceTo(e.point)
  return (2 * d * Math.tan((cam.fov * Math.PI) / 360)) / size
}

export function targetFromEvent(e: ThreeEvent<PointerEvent | MouseEvent>, body: BodyResult): { sel: Sel; local: V3 } | null {
  const ui = useUI.getState()
  const faceIdx = e.faceIndex ?? 0
  const gid = body.analysis.triGroup[faceIdx]
  const local = e.object.worldToLocal(e.point.clone())
  const lp: V3 = [local.x, local.y, local.z]
  const mode = ui.pick?.mode ?? (ui.tool === 'measure' ? 'point' : 'any')
  const tol = worldPerPixel(e) * 7
  if (mode === 'body') return { sel: { k: 'body', body: body.id }, local: lp }
  if (mode === 'edge' || mode === 'any' || (ui.tool === 'measure' && ui.measure.mode === 'edge')) {
    const ed = nearestEdge(body, lp, tol)
    if (ed !== null) return { sel: { k: 'edge', body: body.id, chain: ed }, local: lp }
    if (mode === 'edge') return null
  }
  if (gid < 0) return null
  return { sel: { k: 'face', body: body.id, group: gid }, local: lp }
}

export function BodyMesh({
  body,
  quality,
  offset,
  colors,
  ghost,
  noPick,
}: {
  body: BodyResult
  quality: 'draft' | 'render'
  offset?: V3
  colors?: Float32Array | null
  ghost?: boolean
  noPick?: boolean
}) {
  const geo = useMemo(() => makeGeometry(body, colors), [body, colors])
  const section = useUI((s) => s.section)
  const display = useUI((s) => s.display)
  const sketching = useUI((s) => !!s.sketch)
  const mat = useMemo(() => {
    const m = getMaterialFor(body.appearance, quality, body.surface ? 0.55 : body.opacity, body.color)
    if (colors) {
      return new THREE.MeshLambertMaterial({ vertexColors: true, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 })
    }
    if (ghost) {
      const c = m.clone()
      c.transparent = true
      c.opacity = 0.18
      c.depthWrite = false
      return c
    }
    return m
  }, [body.appearance, body.opacity, body.color, body.surface, quality, colors, ghost])
  const backMat = useMemo(() => new THREE.MeshBasicMaterial({ color: '#f2a03d', side: THREE.BackSide }), [])

  const onMove = (e: ThreeEvent<PointerEvent>) => {
    if (sketching) return
    const ui = useUI.getState()
    if (ui.workspace === 'drawing') return
    e.stopPropagation()
    const t = targetFromEvent(e, body)
    if (!sameSel(ui.hover, t?.sel ?? null)) ui.set({ hover: t?.sel ?? null })
  }
  const onClick = (e: ThreeEvent<MouseEvent>) => {
    if (sketching || e.delta > 4) return
    const ui = useUI.getState()
    e.stopPropagation()
    const t = targetFromEvent(e, body)
    if (ui.pick) {
      if (t) ui.pick.onPick(t.sel, t.local)
      return
    }
    if (ui.tool === 'measure') {
      const vtx = nearestVertex(body, t?.local ?? [e.point.x, e.point.y, e.point.z], worldPerPixel(e) * 9)
      const p = vtx ?? (t?.local as V3)
      const m = ui.measure
      const pts = m.pts.length >= 2 ? [p] : [...m.pts, p]
      ui.set({ measure: { ...m, pts, entities: t ? (m.pts.length >= 2 ? [t.sel] : [...m.entities, t.sel]) : m.entities } })
      return
    }
    if (ui.workspace === 'simulation' || ui.workspace === 'manufacture') {
      if (t) ui.select(t.sel, e.nativeEvent.shiftKey)
      return
    }
    ui.select(t?.sel ?? null, e.nativeEvent.shiftKey)
  }
  const onUp = (e: ThreeEvent<PointerEvent>) => {
    if (e.button !== 2 || e.delta > 4) return
    e.stopPropagation()
    const ui = useUI.getState()
    const t = targetFromEvent(e, body)
    if (t && !ui.sel.some((s) => sameSel(s, t.sel))) ui.select(t.sel)
    ui.set({ ctx: { x: e.nativeEvent.clientX, y: e.nativeEvent.clientY, target: t?.sel ?? { k: 'body', body: body.id }, point: t?.local } })
  }
  const hidden = display === 'wire'
  return (
    <group position={offset ?? [0, 0, 0]}>
      <mesh
        geometry={geo}
        material={mat}
        castShadow={quality === 'render'}
        receiveShadow={quality === 'render'}
        visible={!hidden}
        onPointerMove={noPick ? undefined : onMove}
        onPointerOut={noPick ? undefined : () => useUI.getState().set({ hover: null })}
        onClick={noPick ? undefined : onClick}
        onPointerUp={noPick ? undefined : onUp}
        raycast={noPick ? () => null : undefined}
      />
      {section.on && <mesh geometry={geo} material={backMat} />}
    </group>
  )
}

export function EdgeLines({ body, offset, mode }: { body: BodyResult; offset?: V3; mode: 'edges' | 'hidden' | 'wire' }) {
  const geo = useMemo(() => {
    const pts: number[] = []
    for (const c of body.analysis.edges) for (const s of c.segs) pts.push(...s.a, ...s.b)
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3))
    return g
  }, [body])
  const hiddenGeo = useMemo(() => {
    if (mode !== 'hidden') return null
    const g = geo.clone()
    const n = g.getAttribute('position').count
    const d = new Float32Array(n)
    for (let i = 0; i < n; i += 2) {
      d[i] = 0
      d[i + 1] = 1.2
    }
    g.setAttribute('lineDistance', new THREE.BufferAttribute(d, 1))
    return g
  }, [geo, mode])
  return (
    <group position={offset ?? [0, 0, 0]}>
      <lineSegments geometry={geo} renderOrder={2}>
        <lineBasicMaterial color={EDGE_COLOR} depthTest={mode !== 'wire'} polygonOffset polygonOffsetFactor={-1} polygonOffsetUnits={-1} />
      </lineSegments>
      {hiddenGeo && (
        <lineSegments geometry={hiddenGeo} renderOrder={1}>
          <lineDashedMaterial color="#5b6573" dashSize={0.8} gapSize={0.6} depthFunc={THREE.GreaterDepth} transparent opacity={0.7} />
        </lineSegments>
      )}
    </group>
  )
}

export function Highlights({ bodies, offsets }: { bodies: BodyResult[]; offsets: Record<string, V3> }) {
  const sel = useUI((s) => s.sel)
  const hover = useUI((s) => s.hover)
  const pick = useUI((s) => s.pick)
  const dialog = useUI((s) => s.dialog)
  const simFixed = useSim((s) => s.highlight)
  const ws = useUI((s) => s.workspace)
  const items: { s: Sel; hot: boolean; color?: string }[] = []
  for (const s of sel) items.push({ s, hot: false })
  if (hover) items.push({ s: hover, hot: true })
  const draftSels = useDraftSelections(dialog?.draft)
  for (const s of draftSels) items.push({ s, hot: false, color: '#ffb02e' })
  for (const h of simFixed) items.push({ s: h.s, hot: false, color: h.color })
  void pick
  if (ws === 'render' || ws === 'drawing') return null
  return (
    <>
      {items.map((it, i) => {
        const b = bodies.find((x) => 'body' in it.s && x.id === it.s.body)
        if (!b) return null
        const off = offsets[b.id] ?? [0, 0, 0]
        const color = it.color ?? (it.hot ? HOVER_COLOR : SEL_COLOR)
        if (it.s.k === 'face') return <FaceHL key={i} body={b} group={it.s.group} color={color} offset={off} hot={it.hot} />
        if (it.s.k === 'edge') {
          const c = b.analysis.edges[it.s.chain]
          if (!c) return null
          return (
            <group key={i} position={off}>
              <Line points={c.pts} color={color} lineWidth={it.hot ? 3 : 4} depthTest={false} renderOrder={10} />
            </group>
          )
        }
        if (it.s.k === 'body')
          return (
            <group key={i} position={off}>
              {b.analysis.edges.map((c) => (
                <Line key={c.id} points={c.pts} color={color} lineWidth={2} depthTest={false} renderOrder={10} />
              ))}
            </group>
          )
        return null
      })}
    </>
  )
}

function FaceHL({ body, group, color, offset, hot }: { body: BodyResult; group: number; color: string; offset: V3; hot: boolean }) {
  const geo = useMemo(() => {
    const g = body.analysis.groups[group]
    if (!g) return null
    const pos = new Float32Array(g.tris.length * 9)
    g.tris.forEach((t, i) => {
      for (let k = 0; k < 3; k++) {
        const v = body.mesh.indices[t * 3 + k]
        pos[i * 9 + k * 3] = body.mesh.positions[v * 3]
        pos[i * 9 + k * 3 + 1] = body.mesh.positions[v * 3 + 1]
        pos[i * 9 + k * 3 + 2] = body.mesh.positions[v * 3 + 2]
      }
    })
    const bg = new THREE.BufferGeometry()
    bg.setAttribute('position', new THREE.BufferAttribute(pos, 3))
    return bg
  }, [body, group])
  if (!geo) return null
  return (
    <mesh geometry={geo} position={offset} renderOrder={5}>
      <meshBasicMaterial color={color} transparent opacity={hot ? 0.35 : 0.5} depthWrite={false} polygonOffset polygonOffsetFactor={-2} polygonOffsetUnits={-2} />
    </mesh>
  )
}

/** Resolve edge/face refs stored in a feature draft into live selections (for highlighting). */
function useDraftSelections(draft: unknown): Sel[] {
  const build = useDoc((s) => s.build)
  return useMemo(() => {
    const out: Sel[] = []
    if (!draft || !build) return out
    const d = draft as { edges?: { mid: V3; dir: V3; length: number; n1?: V3; n2?: V3 }[]; faces?: { point: V3; normal: V3 }[]; body?: string }
    const bodies = build.bodies
    for (const r of d.edges ?? []) {
      let best: { body: string; chain: number; s: number } | null = null
      for (const b of bodies)
        for (const c of b.analysis.edges) {
          const s = dist(c.mid, r.mid) + 0.5 * Math.abs(c.length - r.length) + 8 * (1 - Math.abs(dot(c.dir, r.dir)))
          if (!best || s < best.s) best = { body: b.id, chain: c.id, s }
        }
      if (best && best.s < 4) out.push({ k: 'edge', body: best.body, chain: best.chain })
    }
    for (const r of d.faces ?? []) {
      let best: { body: string; group: number; s: number } | null = null
      for (const b of bodies)
        for (const g of b.analysis.groups) {
          const s = dist(g.centroid, r.point) * 0.15 + 10 * (1 - dot(norm(g.normal), norm(r.normal)))
          if (!best || s < best.s) best = { body: b.id, group: g.id, s }
        }
      if (best && best.s < 6) out.push({ k: 'face', body: best.body, group: best.group })
    }
    return out
  }, [draft, build])
}
