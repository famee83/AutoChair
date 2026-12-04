import { useMemo, useState } from 'react'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import * as THREE from 'three'
import { Home } from 'lucide-react'
import { camState } from '../../store/anim'
import { useUI } from '../../store/ui'
import type { V3 } from '../../kernel/vec'

function faceTexture(label: string) {
  const c = document.createElement('canvas')
  c.width = c.height = 128
  const g = c.getContext('2d')!
  g.fillStyle = '#e9edf2'
  g.fillRect(0, 0, 128, 128)
  g.fillStyle = '#2b3340'
  g.font = '700 30px Inter, system-ui, sans-serif'
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  g.fillText(label, 64, 66)
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  t.anisotropy = 4
  return t
}

type Region = { dir: V3; pos: V3; size: V3; kind: 'face' | 'edge' | 'corner'; label?: string; rot?: V3 }

function buildRegions(): Region[] {
  const R: Region[] = []
  const a = 0.62
  const e = 0.19
  const faces: [V3, string][] = [
    [[0, 0, 1], 'TOP'],
    [[0, 0, -1], 'BOTTOM'],
    [[0, -1, 0], 'FRONT'],
    [[0, 1, 0], 'BACK'],
    [[1, 0, 0], 'RIGHT'],
    [[-1, 0, 0], 'LEFT'],
  ]
  for (const [d, label] of faces) {
    const size: V3 = [d[0] ? 0.02 : a, d[1] ? 0.02 : a, d[2] ? 0.02 : a]
    R.push({ dir: d, pos: [d[0] * 0.5, d[1] * 0.5, d[2] * 0.5], size, kind: 'face', label })
  }
  for (const sx of [-1, 0, 1])
    for (const sy of [-1, 0, 1])
      for (const sz of [-1, 0, 1]) {
        const n = Math.abs(sx) + Math.abs(sy) + Math.abs(sz)
        if (n < 2) continue
        const size: V3 = [sx ? e : a, sy ? e : a, sz ? e : a]
        R.push({ dir: [sx, sy, sz], pos: [sx * (0.5 - e / 2 + 0.001), sy * (0.5 - e / 2 + 0.001), sz * (0.5 - e / 2 + 0.001)], size, kind: n === 2 ? 'edge' : 'corner' })
      }
  return R
}

function Cube() {
  const regions = useMemo(buildRegions, [])
  const textures = useMemo(() => Object.fromEntries(['TOP', 'BOTTOM', 'FRONT', 'BACK', 'RIGHT', 'LEFT'].map((l) => [l, faceTexture(l)])), [])
  const [hover, setHover] = useState<number | null>(null)
  const { camera } = useThree()
  useFrame(() => {
    const q = new THREE.Quaternion(...camState.quat)
    camera.quaternion.copy(q)
    camera.position.set(0, 0, 3.6).applyQuaternion(q)
  })
  return (
    <>
      <ambientLight intensity={1.5} />
      <mesh>
        <boxGeometry args={[0.99, 0.99, 0.99]} />
        <meshBasicMaterial color="#c9d0d9" />
      </mesh>
      {regions.map((r, i) => {
        const hot = hover === i
        const color = hot ? '#3b9bff' : r.kind === 'face' ? '#f3f5f8' : '#b9c2ce'
        return (
          <group key={i} position={r.pos}>
            {r.kind === 'face' ? (
              <mesh
                position={[0, 0, 0]}
                rotation={r.dir[2] === 1 ? [0, 0, 0] : r.dir[2] === -1 ? [Math.PI, 0, 0] : r.dir[1] === -1 ? [Math.PI / 2, 0, 0] : r.dir[1] === 1 ? [-Math.PI / 2, 0, Math.PI] : r.dir[0] === 1 ? [Math.PI / 2, Math.PI / 2, 0] : [Math.PI / 2, -Math.PI / 2, 0]}
                onPointerOver={(e) => (e.stopPropagation(), setHover(i))}
                onPointerOut={() => setHover(null)}
                onClick={(e) => (e.stopPropagation(), useUI.getState().requestView({ kind: 'dir', dir: r.dir, up: [0, 0, 1] }))}
              >
                <planeGeometry args={[0.62, 0.62]} />
                <meshBasicMaterial map={textures[r.label!]} color={hot ? '#a9d4ff' : '#ffffff'} />
              </mesh>
            ) : (
              <mesh
                onPointerOver={(e) => (e.stopPropagation(), setHover(i))}
                onPointerOut={() => setHover(null)}
                onClick={(e) => (e.stopPropagation(), useUI.getState().requestView({ kind: 'dir', dir: r.dir, up: [0, 0, 1] }))}
              >
                <boxGeometry args={r.size} />
                <meshBasicMaterial color={color} />
              </mesh>
            )}
          </group>
        )
      })}
    </>
  )
}

export function ViewCube() {
  const ortho = useUI((s) => s.ortho)
  return (
    <div className="absolute right-3 top-3 z-10 select-none">
      <div className="relative h-[132px] w-[132px]">
        <Canvas flat camera={{ position: [0, 0, 3.6], fov: 34, up: [0, 0, 1] }} dpr={[1, 2]} gl={{ alpha: true }} style={{ background: 'transparent' }}>
          <Cube />
        </Canvas>
        <button
          title="Home (isometric)"
          className="absolute left-0 top-0 flex h-6 w-6 items-center justify-center rounded bg-white/80 text-slate-600 shadow hover:bg-white"
          onClick={() => useUI.getState().requestView({ kind: 'home' })}
        >
          <Home size={14} />
        </button>
      </div>
      <button
        className="mx-auto mt-0.5 block rounded bg-white/85 px-2 py-0.5 text-[10px] font-medium text-slate-700 shadow hover:bg-white"
        onClick={() => useUI.getState().set({ ortho: !ortho })}
      >
        {ortho ? 'Orthographic' : 'Perspective'} ▾
      </button>
    </div>
  )
}
