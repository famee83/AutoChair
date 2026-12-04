import { useEffect, useRef } from 'react'
import { OrbitControls, OrthographicCamera, PerspectiveCamera } from '@react-three/drei'
import { useFrame, useThree } from '@react-three/fiber'
import * as THREE from 'three'
import { MOUSE } from 'three'
import { useDoc } from '../../store/doc'
import { useUI } from '../../store/ui'
import { useAnim, camState } from '../../store/anim'
import { norm, type V3 } from '../../kernel/vec'
import type { BuildResult } from '../../kernel/features'

export function sceneBounds(build: BuildResult | null) {
  const min: V3 = [Infinity, Infinity, Infinity]
  const max: V3 = [-Infinity, -Infinity, -Infinity]
  for (const b of build?.bodies ?? []) {
    if (!b.visible) continue
    for (let k = 0; k < 3; k++) {
      min[k] = Math.min(min[k], b.min[k])
      max[k] = Math.max(max[k], b.max[k])
    }
  }
  if (!isFinite(min[0])) return { center: [0, 0, 0] as V3, radius: 40 }
  const center: V3 = [(min[0] + max[0]) / 2, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2]
  const radius = Math.max(5, Math.hypot(max[0] - min[0], max[1] - min[1], max[2] - min[2]) / 2)
  return { center, radius }
}

export const HOME_DIR: V3 = norm([1, -1, 0.85])

interface Anim {
  t: number
  fromPos: THREE.Vector3
  toPos: THREE.Vector3
  fromTarget: THREE.Vector3
  toTarget: THREE.Vector3
}

export function CameraRig() {
  const ortho = useUI((s) => s.ortho)
  const viewReq = useUI((s) => s.viewReq)
  const navMode = useUI((s) => s.navMode)
  const sketching = useUI((s) => !!s.sketch)
  const lock = useUI((s) => s.tool === 'dragpt')
  const fov = useDoc((s) => s.doc.scene?.fov ?? 35)
  const { camera, size } = useThree()
  const controls = useRef<any>(null)
  const anim = useRef<Anim | null>(null)
  const orthoKey = useRef(ortho)

  const applyOrthoZoom = (dist: number) => {
    const c = camera as THREE.OrthographicCamera
    if (c.isOrthographicCamera) {
      c.zoom = size.height / (2 * dist * Math.tan((fov * Math.PI) / 360))
      c.updateProjectionMatrix()
    }
  }

  // keep camera pose when toggling ortho / perspective
  useEffect(() => {
    if (orthoKey.current === ortho) return
    orthoKey.current = ortho
    const p = new THREE.Vector3(...camState.position)
    camera.position.copy(p)
    camera.up.set(0, 0, 1)
    camera.lookAt(new THREE.Vector3(...camState.target))
    applyOrthoZoom(camState.dist)
    controls.current?.update()
  }, [ortho])

  useEffect(() => {
    if (!viewReq) return
    const build = useDoc.getState().build
    const { center, radius } = sceneBounds(build)
    const half = (fov * Math.PI) / 360
    const fitDist = (radius / Math.sin(half)) * 1.55 * (viewReq.scale ?? 1)
    let dir: V3
    let target: V3 = center
    let dist = fitDist
    const cur = new THREE.Vector3(...camState.position).sub(new THREE.Vector3(...camState.target))
    if (viewReq.kind === 'home') dir = HOME_DIR
    else if (viewReq.kind === 'dir') dir = viewReq.dir!
    else if (viewReq.kind === 'sketch') {
      dir = viewReq.dir!
      target = [0, 0, 0]
      dist = Math.max(120, fitDist * 0.9)
      // keep the sketch origin in view but include bodies if they are near
      const k = new THREE.Vector3(...center)
      if (k.length() < 120) target = [center[0] * 0.5, center[1] * 0.5, center[2] * 0.5]
    } else if (viewReq.kind === 'named') {
      dir = norm([viewReq.position![0] - viewReq.target![0], viewReq.position![1] - viewReq.target![1], viewReq.position![2] - viewReq.target![2]])
      target = viewReq.target!
      dist = new THREE.Vector3(...viewReq.position!).distanceTo(new THREE.Vector3(...viewReq.target!))
    } else {
      dir = norm(cur.toArray() as V3)
    }
    if (Math.abs(dir[2]) > 0.9999) {
      // pole view: nudge the camera so the screen "up" is +Y (top) / -Y (bottom) or the sketch Y axis
      const up = viewReq.kind === 'sketch' && viewReq.up ? viewReq.up : ([0, dir[2] > 0 ? 1 : -1, 0] as V3)
      dir = [-up[0] * 1e-3, -up[1] * 1e-3, dir[2]]
    }
    dir = norm(dir)
    // top/bottom: nudge so +Y is "up" on screen
    const toPos = new THREE.Vector3(target[0] + dir[0] * dist, target[1] + dir[1] * dist, target[2] + dir[2] * dist)
    anim.current = {
      t: 0,
      fromPos: camera.position.clone(),
      toPos,
      fromTarget: new THREE.Vector3(...camState.target),
      toTarget: new THREE.Vector3(...target),
    }
  }, [viewReq?.id])

  useFrame((_, dt) => {
    const a = anim.current
    const c = controls.current
    if (a && c) {
      a.t = Math.min(1, a.t + dt / 0.45)
      const k = 1 - Math.pow(1 - a.t, 3)
      // interpolate direction & distance separately for a natural arc
      const d0 = a.fromPos.clone().sub(a.fromTarget)
      const d1 = a.toPos.clone().sub(a.toTarget)
      const dir = d0.clone().normalize().lerp(d1.clone().normalize(), k).normalize()
      const dist = d0.length() + (d1.length() - d0.length()) * k
      const tgt = a.fromTarget.clone().lerp(a.toTarget, k)
      camera.position.copy(tgt).addScaledVector(dir, dist)
      c.target.copy(tgt)
      camera.up.set(0, 0, 1)
      applyOrthoZoom(dist)
      c.update()
      if (a.t >= 1) anim.current = null
    }
    const an = useAnim.getState()
    if ((an.playing || an.scrub) && c && useUI.getState().workspace === 'animation') {
      const kfs = useDoc.getState().doc.anim.keyframes.slice().sort((x, y) => x.t - y.t)
      if (kfs.length >= 2) {
        const t = an.time
        let i = 0
        while (i < kfs.length - 2 && kfs[i + 1].t < t) i++
        const A = kfs[i]
        const B = kfs[i + 1]
        const u = Math.max(0, Math.min(1, (t - A.t) / Math.max(1e-6, B.t - A.t)))
        const e = u * u * (3 - 2 * u)
        const pa = new THREE.Vector3(...A.position)
        const pb = new THREE.Vector3(...B.position)
        const ta = new THREE.Vector3(...A.target)
        const tb = new THREE.Vector3(...B.target)
        camera.position.lerpVectors(pa, pb, e)
        c.target.lerpVectors(ta, tb, e)
        c.update()
      }
    }
    camState.position = camera.position.toArray() as V3
    camState.target = (c?.target.toArray() ?? [0, 0, 0]) as V3
    camState.dist = camera.position.distanceTo(c?.target ?? new THREE.Vector3())
    camState.quat = camera.quaternion.toArray() as [number, number, number, number]
  })

  const mouse = sketching
    ? { LEFT: undefined, MIDDLE: MOUSE.PAN, RIGHT: MOUSE.ROTATE }
    : navMode === 'pan'
      ? { LEFT: MOUSE.PAN, MIDDLE: MOUSE.PAN, RIGHT: MOUSE.PAN }
      : navMode === 'zoom'
        ? { LEFT: MOUSE.DOLLY, MIDDLE: MOUSE.PAN, RIGHT: MOUSE.PAN }
        : { LEFT: MOUSE.ROTATE, MIDDLE: MOUSE.PAN, RIGHT: MOUSE.PAN }

  return (
    <>
      {ortho ? (
        <OrthographicCamera makeDefault position={camState.position} near={-5000} far={5000} up={[0, 0, 1]} zoom={size.height / (2 * camState.dist * Math.tan((fov * Math.PI) / 360))} />
      ) : (
        <PerspectiveCamera makeDefault position={camState.position} fov={fov} near={0.5} far={20000} up={[0, 0, 1]} />
      )}
      <OrbitControls
        ref={controls}
        key={String(ortho)}
        makeDefault
        enabled={!lock}
        target={camState.target}
        enableDamping
        dampingFactor={0.12}
        zoomToCursor
        mouseButtons={mouse as any}
        maxPolarAngle={Math.PI}
      />
    </>
  )
}
