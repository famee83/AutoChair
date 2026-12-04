import { useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { useDoc } from '../../store/doc'
import { useCam } from '../../store/cam'
import { makeFrame, toWorld, worldStock } from './cam'

const RAPID = 6000

export function CamScene() {
  const build = useDoc((s) => s.build)
  const cam = useDoc((s) => s.doc.cam)
  const result = useCam((s) => s.result)
  const showPaths = useCam((s) => s.showPaths)
  const solids = useMemo(() => (build?.bodies ?? []).filter((b) => b.visible && !b.surface), [build])
  const stock = useMemo(() => (solids.length ? worldStock(solids, cam) : null), [solids, cam])
  const toolRef = useRef<THREE.Group>(null)
  const progRef = useRef<THREE.LineSegments>(null)

  const data = useMemo(() => {
    if (!result || !solids.length) return null
    const frames = { top: makeFrame(solids, cam, 'top'), bottom: makeFrame(solids, cam, 'bottom') }
    const pos: number[] = []
    const col: number[] = []
    const seq: { p: THREE.Vector3; t: number; side: 'top' | 'bottom'; tool: string; k: string }[] = []
    let total = 0
    let vi = 0
    const segEnd: number[] = [] // cumulative time at each vertex pair
    for (const op of result.ops) {
      const f = frames[op.side]
      let prev: THREE.Vector3 | null = null
      for (const m of op.moves) {
        const w = toWorld(f, m.p)
        const v = new THREE.Vector3(...w)
        if (prev) {
          const d = prev.distanceTo(v)
          const dt = d / (m.k === 'rapid' ? RAPID : m.f || 500)
          pos.push(prev.x, prev.y, prev.z, v.x, v.y, v.z)
          const c = m.k === 'rapid' ? [0.95, 0.35, 0.3] : m.k === 'plunge' ? [1, 0.75, 0.1] : [0.15, 0.6, 1]
          col.push(...c, ...c)
          total += dt
          segEnd.push(total)
          seq.push({ p: v.clone(), t: total, side: op.side, tool: op.tool, k: m.k })
          vi++
        } else seq.push({ p: v.clone(), t: total, side: op.side, tool: op.tool, k: m.k })
        prev = v
      }
    }
    void vi
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
    geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3))
    return { geo, seq, total, segEnd, count: pos.length / 3 }
  }, [result, solids, cam])

  const toolDef = (id: string) => cam.tools.find((t) => t.id === id) ?? cam.tools[0]

  useFrame((_, dt) => {
    const st = useCam.getState()
    if (!data || !toolRef.current) return
    if (st.playing) {
      const np = st.playhead + (dt * st.speed) / 25
      if (np >= 1) st.set({ playhead: 1, playing: false })
      else st.set({ playhead: np })
    }
    const T = useCam.getState().playhead * data.total
    // locate
    const seq = data.seq
    let lo = 0
    let hi = seq.length - 1
    while (lo < hi) {
      const mid = (lo + hi) >> 1
      if (seq[mid].t < T) lo = mid + 1
      else hi = mid
    }
    const a = seq[Math.max(0, lo - 1)]
    const b = seq[lo]
    const u = b.t > a.t ? Math.max(0, Math.min(1, (T - a.t) / (b.t - a.t))) : 1
    const p = a.p.clone().lerp(b.p, u)
    toolRef.current.position.copy(p)
    toolRef.current.rotation.set(b.side === 'bottom' ? Math.PI : 0, 0, 0)
    for (const c of toolRef.current.children) c.visible = c.name === toolDef(b.tool).id
    if (progRef.current) {
      const segs = Math.min(data.segEnd.filter((t) => t <= T).length, data.count / 2)
      progRef.current.geometry.setDrawRange(0, segs * 2)
    }
  })

  return (
    <>
      {stock && (
        <group>
          <mesh position={[(stock.min[0] + stock.max[0]) / 2, (stock.min[1] + stock.max[1]) / 2, (stock.min[2] + stock.max[2]) / 2]}>
            <boxGeometry args={[stock.max[0] - stock.min[0], stock.max[1] - stock.min[1], stock.max[2] - stock.min[2]]} />
            <meshBasicMaterial color="#f5a524" transparent opacity={0.07} depthWrite={false} />
          </mesh>
          <lineSegments position={[(stock.min[0] + stock.max[0]) / 2, (stock.min[1] + stock.max[1]) / 2, (stock.min[2] + stock.max[2]) / 2]}>
            <edgesGeometry args={[new THREE.BoxGeometry(stock.max[0] - stock.min[0], stock.max[1] - stock.min[1], stock.max[2] - stock.min[2])]} />
            <lineBasicMaterial color="#e08a00" />
          </lineSegments>
        </group>
      )}
      {data && showPaths && (
        <>
          <lineSegments geometry={data.geo} renderOrder={5}>
            <lineBasicMaterial vertexColors transparent opacity={0.35} depthTest={false} />
          </lineSegments>
          <lineSegments ref={progRef} geometry={data.geo} renderOrder={6}>
            <lineBasicMaterial vertexColors depthTest={false} linewidth={2} />
          </lineSegments>
        </>
      )}
      {data && (
        <group ref={toolRef}>
          {cam.tools.map((t) => (
            <group key={t.id} name={t.id} visible={false}>
              <ToolMesh toolId={t.id} />
            </group>
          ))}
        </group>
      )}
    </>
  )
}

function ToolMesh({ toolId }: { toolId?: string }) {
  const cam = useDoc((s) => s.doc.cam)
  const t = cam.tools.find((x) => x.id === toolId) ?? cam.tools[0]
  const r = t.dia / 2
  const fl = Math.min(t.len * 0.5, 12)
  return (
    <group>
      {t.type === 'drill' ? (
        <>
          <mesh position={[0, 0, r * 0.3 + 0.01]} rotation={[Math.PI / 2, 0, 0]}>
            <coneGeometry args={[r, r * 0.6, 24]} />
            <meshStandardMaterial color="#c8cdd4" metalness={0.9} roughness={0.25} />
          </mesh>
          <mesh position={[0, 0, r * 0.6 + fl / 2]} rotation={[Math.PI / 2, 0, 0]}>
            <cylinderGeometry args={[r, r, fl, 24]} />
            <meshStandardMaterial color="#c8cdd4" metalness={0.9} roughness={0.25} />
          </mesh>
        </>
      ) : (
        <mesh position={[0, 0, fl / 2]} rotation={[Math.PI / 2, 0, 0]}>
          <cylinderGeometry args={[r, r, fl, 24]} />
          <meshStandardMaterial color="#d6a84a" metalness={0.85} roughness={0.25} />
        </mesh>
      )}
      <mesh position={[0, 0, fl + 8]} rotation={[Math.PI / 2, 0, 0]}>
        <cylinderGeometry args={[Math.max(r * 1.4, 4), Math.max(r * 1.4, 4), 16, 24]} />
        <meshStandardMaterial color="#3b4048" metalness={0.7} roughness={0.4} />
      </mesh>
    </group>
  )
}
