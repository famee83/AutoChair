import { useEffect, useMemo } from 'react'
import { Canvas, useThree } from '@react-three/fiber'
import { Bloom, DepthOfField, EffectComposer, ToneMapping } from '@react-three/postprocessing'
import { ToneMappingMode } from 'postprocessing'
import * as THREE from 'three'
import { useDoc } from '../../store/doc'
import { useUI } from '../../store/ui'
import { useSim } from '../../store/sim'
import { useAnim, camState } from '../../store/anim'
import { explodeOffsets } from '../../lib/explode'
import { simBodyView } from '../../lib/simView'
import { BodyMesh, EdgeLines, Highlights } from './Bodies'
import { CameraRig } from './CameraRig'
import { GridFloor, JointMarkers, MeasureOverlay, OriginOverlay, RenderGround, SectionClip, StudioEnv } from './Overlays'
import { SketchLayer } from './SketchLayer'
import { NavBar } from './NavBar'
import { ViewCube } from './ViewCube'
import { ContextMenu } from '../ui/ContextMenu'
import { CamScene } from '../../workspaces/manufacture/CamScene'
import { captureBridge } from '../../lib/capture'
import type { V3 } from '../../kernel/vec'


function CaptureHook() {
  const { gl, scene, camera, size, setDpr, invalidate } = useThree()
  useEffect(() => {
    captureBridge.capture = async (scale) => {
      const prev = gl.getPixelRatio()
      setDpr(scale)
      for (let i = 0; i < 4; i++) await new Promise((r) => requestAnimationFrame(r))
      invalidate()
      await new Promise((r) => requestAnimationFrame(r))
      const url = gl.domElement.toDataURL('image/png')
      setDpr(prev)
      return url
    }
    return () => {
      captureBridge.capture = null
    }
  }, [gl, scene, camera, size, setDpr, invalidate])
  return null
}

function Effects() {
  const sc = useDoc((s) => s.doc.scene)
  const rendering = useUI((s) => s.rendering)
  const dist = camState.dist
  return (
    <EffectComposer multisampling={rendering ? 8 : 4} enableNormalPass={false}>
      {sc.dof ? (
        <DepthOfField worldFocusDistance={dist * (0.6 + sc.focus * 0.8)} worldFocusRange={dist * 0.35} bokehScale={sc.aperture * 120} />
      ) : (
        <></>
      )}
      {sc.bloom ? <Bloom intensity={0.35} luminanceThreshold={0.85} luminanceSmoothing={0.3} mipmapBlur /> : <></>}
      <ToneMapping mode={ToneMappingMode.ACES_FILMIC} />
    </EffectComposer>
  )
}

function Lights({ render }: { render: boolean }) {
  const sc = useDoc((s) => s.doc.scene)
  const build = useDoc((s) => s.build)
  let r = 40
  for (const b of build?.bodies ?? []) r = Math.max(r, Math.hypot(b.max[0] - b.min[0], b.max[1] - b.min[1]) / 2)
  return (
    <>
      <ambientLight intensity={render ? 0.15 * sc.brightness : 0.55} />
      <directionalLight
        position={[r * 1.2, -r * 1.5, r * 2.2]}
        intensity={render ? 1.6 * sc.brightness : 0.9}
        castShadow={render}
        shadow-mapSize={[2048, 2048]}
        shadow-bias={-0.0004}
        shadow-radius={5}
        shadow-camera-left={-r * 2}
        shadow-camera-right={r * 2}
        shadow-camera-top={r * 2}
        shadow-camera-bottom={-r * 2}
        shadow-camera-far={r * 8}
      />
    </>
  )
}

function Scene() {
  const build = useDoc((s) => s.build)
  const doc = useDoc((s) => s.doc)
  const ws = useUI((s) => s.workspace)
  const display = useUI((s) => s.display)
  const isolate = useUI((s) => s.isolate)
  const hiddenTree = useUI((s) => s.hiddenTree)
  const sim = useSim()
  const animExplode = useAnim((s) => s.explode)
  const explodeUI = useUI((s) => s.explode)
  const sc = doc.scene
  const render = ws === 'render'
  const factor = ws === 'animation' ? animExplode : explodeUI
  const offsets = useMemo(() => explodeOffsets(build, doc, factor), [build, doc, factor])
  const bodies = (build?.bodies ?? []).filter((b) => b.visible && !hiddenTree['body:' + b.id] && (!isolate || isolate === b.id))
  const simOn = ws === 'simulation' && !!sim.result
  return (
    <>
      <CameraRig />
      {render ? <color attach="background" args={[sc.background]} /> : null}
      <StudioEnv preset={render ? sc.env : 'studio'} brightness={render ? sc.brightness : 1.9} />
      <Lights render={render} />
      {bodies.map((b) => {
        const v = simOn ? simBodyView(b, sim.result!, sim.showDeform ? sim.deformScale : 0) : null
        return (
          <group key={b.id}>
            <BodyMesh body={v?.body ?? b} quality={render ? 'render' : 'draft'} offset={offsets[b.id]} colors={v?.colors} ghost={ws === 'manufacture'} />
            {!render && !v && display !== 'shaded' && <EdgeLines body={b} offset={offsets[b.id]} mode={display} />}
          </group>
        )
      })}
      <Highlights bodies={bodies} offsets={offsets} />
      <OriginOverlay />
      <GridFloor />
      <SketchLayer />
      <SectionClip />
      <MeasureOverlay />
      <JointMarkers />
      {ws === 'manufacture' && <CamScene />}
      {render && (
        <RenderGround reflect={sc.groundReflect}>
          {bodies.map((b) => (
            <BodyMesh key={b.id} body={b} quality="draft" offset={offsets[b.id]} ghost={false} noPick />
          ))}
        </RenderGround>
      )}
      {render && <Effects />}
      <CaptureHook />
    </>
  )
}

export function Viewport() {
  const ws = useUI((s) => s.workspace)
  const rendering = useUI((s) => s.rendering)
  const pick = useUI((s) => s.pick)
  const sketching = useUI((s) => !!s.sketch)
  const tool = useUI((s) => s.tool)
  const display = useUI((s) => s.display)
  void display
  return (
    <div
      className="relative h-full w-full overflow-hidden"
      style={{ background: ws === 'render' ? '#1a1d22' : 'radial-gradient(circle at 50% 35%, #eef2f7 0%, #cdd5e0 70%, #b6c0ce 100%)' }}
      onContextMenu={(e) => e.preventDefault()}
    >
      <Canvas
        shadows="soft"
        dpr={[1, 2]}
        gl={{ antialias: true, preserveDrawingBuffer: true, alpha: ws !== 'render', toneMapping: ws === 'render' ? THREE.NoToneMapping : THREE.ACESFilmicToneMapping, toneMappingExposure: 1 }}
        onPointerMissed={(e) => {
          if (e.button === 0 && !sketching) {
            const ui = useUI.getState()
            if (!ui.pick) ui.set({ sel: [], ctx: null })
            else ui.set({ ctx: null })
          }
        }}
        style={{ position: 'absolute', inset: 0 }}
      >
        <Scene />
      </Canvas>
      {!rendering && <ViewCube />}
      {!rendering && <NavBar />}
      {pick && !rendering && (
        <div className="pointer-events-none absolute left-1/2 top-3 z-10 -translate-x-1/2 rounded-full bg-blue-600 px-4 py-1 text-xs font-medium text-white shadow-lg">{pick.label ?? 'Select an item in the canvas'}</div>
      )}
      {tool === 'measure' && !rendering && (
        <div className="pointer-events-none absolute left-1/2 top-3 z-10 -translate-x-1/2 rounded-full bg-rose-600 px-4 py-1 text-xs font-medium text-white shadow-lg">Measure: click two points / vertices / edge ends</div>
      )}
      <ContextMenu />
    </div>
  )
}

export type { V3 }
