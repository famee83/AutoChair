import { useEffect, useMemo } from 'react'
import { Grid, Html, Line, Environment, Lightformer, ContactShadows } from '@react-three/drei'
import { useThree, type ThreeEvent } from '@react-three/fiber'
import * as THREE from 'three'
import { useDoc } from '../../store/doc'
import { useUI } from '../../store/ui'
import { sceneBounds } from './CameraRig'
import { camState } from '../../store/anim'
import { dist, sub, fmt, type V3 } from '../../kernel/vec'

const PLANE_COLORS: Record<string, string> = { XY: '#4f8bff', XZ: '#4fd08b', YZ: '#ff7a6b' }

export function OriginOverlay() {
  const show = useUI((s) => s.showOrigin)
  const pick = useUI((s) => s.pick)
  const hover = useUI((s) => s.hover)
  const build = useDoc((s) => s.build)
  const doc = useDoc((s) => s.doc)
  const sketching = useUI((s) => !!s.sketch)
  const { radius } = sceneBounds(build)
  const size = Math.max(36, radius * 1.15)
  const pickable = pick?.mode === 'plane'
  const hidden = useUI((s) => s.hiddenTree)
  const ws = useUI((s) => s.workspace)
  if (sketching || ws === 'render') return null
  const planeProps = (id: string) => ({
    onPointerMove: pickable ? (e: ThreeEvent<PointerEvent>) => (e.stopPropagation(), useUI.getState().set({ hover: { k: 'plane', id } })) : undefined,
    onPointerOut: pickable ? () => useUI.getState().set({ hover: null }) : undefined,
    onClick: pickable ? (e: ThreeEvent<MouseEvent>) => (e.stopPropagation(), pick!.onPick({ k: 'plane', id })) : undefined,
  })
  const Plane = ({ id, rot, color, s = size, pos }: { id: string; rot: [number, number, number]; color: string; s?: number; pos?: V3 }) => {
    const hot = hover?.k === 'plane' && hover.id === id
    return (
      <group position={pos ?? [0, 0, 0]} rotation={rot}>
        <mesh {...planeProps(id)} renderOrder={-1}>
          <planeGeometry args={[s * 2, s * 2]} />
          <meshBasicMaterial color={color} transparent opacity={hot ? 0.38 : pickable ? 0.2 : 0.08} side={THREE.DoubleSide} depthWrite={false} />
        </mesh>
        <Line points={[[-s, -s, 0], [s, -s, 0], [s, s, 0], [-s, s, 0], [-s, -s, 0]]} color={color} lineWidth={hot ? 2 : 1} transparent opacity={0.7} />
      </group>
    )
  }
  const cplanes = build?.planes ?? {}
  return (
    <>
      {(show || pickable) && !hidden['origin'] && (
        <>
          <Plane id="XY" rot={[0, 0, 0]} color={PLANE_COLORS.XY} />
          <Plane id="XZ" rot={[Math.PI / 2, 0, 0]} color={PLANE_COLORS.XZ} />
          <Plane id="YZ" rot={[0, Math.PI / 2, 0]} color={PLANE_COLORS.YZ} />
          <Line points={[[-size, 0, 0], [size, 0, 0]]} color="#e5484d" lineWidth={2} />
          <Line points={[[0, -size, 0], [0, size, 0]]} color="#30a46c" lineWidth={2} />
          <Line points={[[0, 0, -size], [0, 0, size]]} color="#3e63dd" lineWidth={2} />
          <mesh>
            <sphereGeometry args={[radius * 0.02 + 0.3, 12, 12]} />
            <meshBasicMaterial color="#f5a524" />
          </mesh>
        </>
      )}
      {doc.features.map((f) => {
        if (f.kind !== 'cplane' || hidden[f.id] || !cplanes[f.id]) return null
        const p = cplanes[f.id]
        const q = new THREE.Matrix4().makeBasis(new THREE.Vector3(...p.x), new THREE.Vector3(...[p.n[1] * p.x[2] - p.n[2] * p.x[1], p.n[2] * p.x[0] - p.n[0] * p.x[2], p.n[0] * p.x[1] - p.n[1] * p.x[0]]), new THREE.Vector3(...p.n))
        const quat = new THREE.Quaternion().setFromRotationMatrix(q)
        const eul = new THREE.Euler().setFromQuaternion(quat)
        return <Plane key={f.id} id={f.id} rot={[eul.x, eul.y, eul.z]} pos={p.origin} color="#e5a24a" s={size * 0.7} />
      })}
      {doc.features.map((f) => {
        if (f.kind !== 'caxis' || hidden[f.id]) return null
        const a = build?.axes[f.id]
        if (!a) return null
        const L = size
        return <Line key={f.id} points={[[a.origin[0] - a.dir[0] * L, a.origin[1] - a.dir[1] * L, a.origin[2] - a.dir[2] * L], [a.origin[0] + a.dir[0] * L, a.origin[1] + a.dir[1] * L, a.origin[2] + a.dir[2] * L]]} color="#e5a24a" lineWidth={1.5} dashed dashSize={2} gapSize={1} />
      })}
    </>
  )
}

export function GridFloor() {
  const grid = useUI((s) => s.grid)
  const sketching = useUI((s) => !!s.sketch)
  const ws = useUI((s) => s.workspace)
  if (!grid || sketching || ws === 'render') return null
  return (
    <Grid
      rotation={[Math.PI / 2, 0, 0]}
      position={[0, 0, -0.02]}
      args={[10, 10]}
      cellSize={5}
      sectionSize={25}
      cellColor="#bcc5d1"
      sectionColor="#8e9bad"
      cellThickness={0.6}
      sectionThickness={1.1}
      fadeDistance={700}
      fadeStrength={1.5}
      infiniteGrid
    />
  )
}

export function SectionClip() {
  const section = useUI((s) => s.section)
  const { gl, scene } = useThree()
  const build = useDoc((s) => s.build)
  useEffect(() => {
    gl.localClippingEnabled = true
    if (!section.on) {
      gl.clippingPlanes = []
      return
    }
    const n = new THREE.Vector3(section.axis === 'x' ? 1 : 0, section.axis === 'y' ? 1 : 0, section.axis === 'z' ? 1 : 0)
    if (!section.flip) n.negate()
    gl.clippingPlanes = [new THREE.Plane(n, section.flip ? -section.offset : section.offset)]
    return () => {
      gl.clippingPlanes = []
    }
  }, [section, gl, scene])
  const { radius, center } = sceneBounds(build)
  if (!section.on) return null
  const s = radius * 1.3
  const rot: [number, number, number] = section.axis === 'z' ? [0, 0, 0] : section.axis === 'x' ? [0, Math.PI / 2, 0] : [Math.PI / 2, 0, 0]
  const pos: V3 = section.axis === 'z' ? [center[0], center[1], section.offset] : section.axis === 'x' ? [section.offset, center[1], center[2]] : [center[0], section.offset, center[2]]
  return (
    <group position={pos} rotation={rot}>
      <mesh>
        <planeGeometry args={[s * 2, s * 2]} />
        <meshBasicMaterial color="#f2a03d" transparent opacity={0.08} side={THREE.DoubleSide} depthWrite={false} clippingPlanes={[]} />
      </mesh>
      <Line points={[[-s, -s, 0], [s, -s, 0], [s, s, 0], [-s, s, 0], [-s, -s, 0]]} color="#f2a03d" lineWidth={1.5} />
    </group>
  )
}

export function MeasureOverlay() {
  const tool = useUI((s) => s.tool)
  const m = useUI((s) => s.measure)
  const units = useDoc((s) => s.doc.units)
  if (tool !== 'measure' || !m.pts.length) return null
  const k = units === 'in' ? 1 / 25.4 : 1
  const u = units
  return (
    <>
      {m.pts.map((p, i) => (
        <mesh key={i} position={p} renderOrder={30}>
          <sphereGeometry args={[camState.dist * 0.008, 12, 12]} />
          <meshBasicMaterial color="#ff4d4f" depthTest={false} />
        </mesh>
      ))}
      {m.pts.length === 2 && (
        <>
          <Line points={m.pts} color="#ff4d4f" lineWidth={2} depthTest={false} renderOrder={30} />
          <Html position={[(m.pts[0][0] + m.pts[1][0]) / 2, (m.pts[0][1] + m.pts[1][1]) / 2, (m.pts[0][2] + m.pts[1][2]) / 2]} center>
            <div className="whitespace-nowrap rounded bg-slate-900/90 px-2 py-1 text-[11px] text-white shadow">
              <b>{fmt(dist(m.pts[0], m.pts[1]) * k, 3)} {u}</b>
              <div className="text-[10px] text-slate-300">
                ΔX {fmt((m.pts[1][0] - m.pts[0][0]) * k, 3)} · ΔY {fmt((m.pts[1][1] - m.pts[0][1]) * k, 3)} · ΔZ {fmt((m.pts[1][2] - m.pts[0][2]) * k, 3)}
              </div>
            </div>
          </Html>
        </>
      )}
    </>
  )
}

export function JointMarkers() {
  const joints = useDoc((s) => s.doc.joints)
  const ws = useUI((s) => s.workspace)
  if (ws !== 'design' && ws !== 'animation') return null
  return (
    <>
      {joints.map((j) => (
        <group key={j.id} position={j.origin}>
          <mesh>
            <sphereGeometry args={[1.2, 12, 12]} />
            <meshBasicMaterial color={j.type === 'rigid' ? '#5b6573' : j.type === 'revolute' ? '#e5484d' : '#30a46c'} />
          </mesh>
          <Line points={[[0, 0, 0], [j.axis[0] * 8, j.axis[1] * 8, j.axis[2] * 8]]} color="#f5a524" lineWidth={2} />
        </group>
      ))}
    </>
  )
}

// ───────── environment ─────────
export function StudioEnv({ preset, brightness }: { preset: 'studio' | 'shop' | 'soft' | 'dark'; brightness: number }) {
  const k = brightness
  return (
    <Environment resolution={256} environmentRotation={[Math.PI / 2, 0, 0]} key={preset}>
      {preset === 'studio' && (
        <>
          <color attach="background" args={['#202428']} />
          <Lightformer form="rect" intensity={2.6 * k} position={[0, 6, 0]} rotation={[Math.PI / 2, 0, 0]} scale={[12, 12, 1]} />
          <Lightformer form="rect" intensity={3.2 * k} position={[-6, 2.5, 4]} target={[0, 0, 0]} scale={[6, 4, 1]} />
          <Lightformer form="rect" intensity={1.8 * k} position={[6, 1.5, 3]} target={[0, 0, 0]} scale={[3, 6, 1]} />
          <Lightformer form="rect" intensity={2.2 * k} position={[0, 3, -7]} target={[0, 0, 0]} scale={[10, 2, 1]} />
          <Lightformer form="ring" intensity={1.2 * k} position={[0, 0.5, 7]} target={[0, 0, 0]} scale={4} />
          <Lightformer form="rect" intensity={0.5 * k} position={[0, -6, 0]} rotation={[-Math.PI / 2, 0, 0]} scale={[14, 14, 1]} color="#b7bfca" />
        </>
      )}
      {preset === 'shop' && (
        <>
          <color attach="background" args={['#15191f']} />
          {[-5, -1.7, 1.7, 5].map((x) => (
            <Lightformer key={x} form="rect" intensity={4.5 * k} position={[x, 6.5, 0]} rotation={[Math.PI / 2, 0, 0]} scale={[0.9, 14, 1]} color="#f4f8ff" />
          ))}
          <Lightformer form="rect" intensity={1.8 * k} position={[-8, 2, 2]} target={[0, 0, 0]} scale={[5, 5, 1]} color="#ffb067" />
          <Lightformer form="rect" intensity={1.2 * k} position={[8, 1, -3]} target={[0, 0, 0]} scale={[5, 3, 1]} color="#79a9ff" />
          <Lightformer form="rect" intensity={0.4 * k} position={[0, -5, 0]} rotation={[-Math.PI / 2, 0, 0]} scale={[16, 16, 1]} color="#2c333d" />
        </>
      )}
      {preset === 'soft' && (
        <>
          <color attach="background" args={['#e9edf3']} />
          <Lightformer form="circle" intensity={1.8 * k} position={[0, 8, 0]} rotation={[Math.PI / 2, 0, 0]} scale={16} />
          <Lightformer form="rect" intensity={1.4 * k} position={[-8, 3, 4]} target={[0, 0, 0]} scale={[10, 10, 1]} />
          <Lightformer form="rect" intensity={1.1 * k} position={[8, 3, 4]} target={[0, 0, 0]} scale={[10, 10, 1]} />
          <Lightformer form="rect" intensity={0.9 * k} position={[0, 3, -9]} target={[0, 0, 0]} scale={[14, 8, 1]} />
          <Lightformer form="rect" intensity={0.7 * k} position={[0, -6, 0]} rotation={[-Math.PI / 2, 0, 0]} scale={[16, 16, 1]} color="#d4d9e1" />
        </>
      )}
      {preset === 'dark' && (
        <>
          <color attach="background" args={['#050608']} />
          <Lightformer form="rect" intensity={5 * k} position={[-5, 2, -4]} target={[0, 0, 0]} scale={[1.2, 9, 1]} color="#6f9cff" />
          <Lightformer form="rect" intensity={5 * k} position={[5, 2, -4]} target={[0, 0, 0]} scale={[1.2, 9, 1]} color="#ff8a4d" />
          <Lightformer form="rect" intensity={1.4 * k} position={[0, 6, 2]} rotation={[Math.PI / 2, 0, 0]} scale={[5, 3, 1]} />
        </>
      )}
    </Environment>
  )
}

export function RenderGround({ reflect, children }: { reflect: boolean; children?: React.ReactNode }) {
  const build = useDoc((s) => s.build)
  const { radius } = sceneBounds(build)
  let minZ = 0
  for (const b of build?.bodies ?? []) minZ = Math.min(minZ, b.min[2])
  const bg = useDoc((s) => s.doc.scene.background)
  return (
    <group>
      {reflect && (
        <group position={[0, 0, 2 * minZ]} scale={[1, 1, -1]}>
          {children}
        </group>
      )}
      <mesh position={[0, 0, minZ - 0.02]} receiveShadow renderOrder={3}>
        <circleGeometry args={[radius * 30, 64]} />
        <meshStandardMaterial color={bg} roughness={0.9} metalness={0} transparent={reflect} opacity={reflect ? 0.86 : 1} depthWrite={!reflect} />
      </mesh>
      <ContactShadows position={[0, 0, minZ + 0.01]} rotation={[Math.PI / 2, 0, 0]} opacity={0.7} scale={radius * 8} blur={2.6} far={radius * 1.2} resolution={1024} color="#000000" renderOrder={4} />
    </group>
  )
}

export function useBoundsKey() {
  const build = useDoc((s) => s.build)
  return useMemo(() => build?.bodies.map((b) => b.id + b.volume.toFixed(2)).join('|') ?? '', [build])
}

export { sub }
