import { useMemo, useRef } from 'react'
import { Grid, Html, Line } from '@react-three/drei'
import type { ThreeEvent } from '@react-three/fiber'
import * as THREE from 'three'
import { useDoc } from '../../store/doc'
import { useUI } from '../../store/ui'
import { camState } from '../../store/anim'
import { entityPolyline, planeY } from '../../kernel/sketch'
import { solveSketch } from '../../kernel/solver'
import { evaluate } from '../../kernel/expr'
import { frameMatrix, type V2 } from '../../kernel/vec'
import { hitEntity, hitPoint } from '../../store/sketchOps'
import { editDimension, sketchClick, sketchEnter, endChain } from '../../lib/sketchTools'
import { fmt } from '../../kernel/vec'

const BLUE = '#2f7bff'
const DARK = '#2b2f36'
const ORANGE = '#ff9d2e'

function snapStep(dist: number) {
  return dist < 30 ? 0.5 : dist < 160 ? 1 : dist < 500 ? 5 : 10
}

export function SketchLayer() {
  const st = useUI((s) => s.sketch)
  const build = useDoc((s) => s.build)
  const snapOn = useUI((s) => s.snap)
  const drag = useRef<{ pid: string; doc0: ReturnType<typeof useDoc.getState>['doc'] } | null>(null)
  const res = st ? build?.sketches[st.sketchId] : undefined
  const mat = useMemo(() => {
    if (!res) return new THREE.Matrix4()
    const p = res.plane
    const m = new THREE.Matrix4()
    m.fromArray(frameMatrix(p.origin, p.x, planeY(p), p.n))
    return m
  }, [res?.plane])
  if (!st || !res) return null
  const sk = res.sketch
  const ctx = build!.ctx

  const local = (e: ThreeEvent<PointerEvent | MouseEvent>): V2 => {
    const v = e.object.worldToLocal(e.point.clone())
    let x = v.x
    let y = v.y
    if (snapOn) {
      const s = snapStep(camState.dist)
      x = Math.round(x / s) * s
      y = Math.round(y / s) * s
    }
    return [x, y]
  }
  const raw = (e: ThreeEvent<PointerEvent | MouseEvent>): V2 => {
    const v = e.object.worldToLocal(e.point.clone())
    return [v.x, v.y]
  }
  const tol = () => camState.dist * 0.018

  const onMove = (e: ThreeEvent<PointerEvent>) => {
    const r = raw(e)
    if (drag.current) {
      const q = local(e)
      const sol = solveSketch(sk, ctx, { [drag.current.pid]: { x: q[0], y: q[1] } })
      useDoc.getState().live((d) => {
        d.sketches[st.sketchId] = sol.sketch
      })
      return
    }
    const pid = hitPoint(sk, r, tol())
    const p: V2 = pid ? [sk.points[pid].x, sk.points[pid].y] : local(e)
    useUI.setState({ sketch: { ...useUI.getState().sketch!, cursor: p } })
  }
  const onDown = (e: ThreeEvent<PointerEvent>) => {
    if (e.button !== 0 || st.tool !== 'select') return
    const pid = hitPoint(sk, raw(e), tol())
    if (!pid) return
    drag.current = { pid, doc0: useDoc.getState().doc }
    useUI.getState().set({ tool: 'dragpt' })
    const up = () => {
      window.removeEventListener('pointerup', up)
      const d = drag.current
      drag.current = null
      useUI.getState().set({ tool: null })
      if (d) {
        const s = useDoc.getState()
        if (s.doc !== d.doc0) useDoc.setState({ past: [...s.past, { doc: d.doc0, label: 'Move point' }].slice(-100), future: [] })
      }
    }
    window.addEventListener('pointerup', up)
    e.stopPropagation()
  }
  const onClick = (e: ThreeEvent<MouseEvent>) => {
    if (e.delta > 4 || drag.current) return
    const r = raw(e)
    const pid = hitPoint(sk, r, tol())
    const ent = pid && st.tool !== 'dim' && st.tool !== 'trim' ? null : hitEntity(sk, r, tol())
    const p: V2 = pid ? [sk.points[pid].x, sk.points[pid].y] : local(e)
    void sketchClick(p, pid, ent, e.nativeEvent.shiftKey)
  }
  const onDouble = () => {
    if (st.tool === 'line') endChain()
    if (st.tool === 'spline') sketchEnter()
  }

  const constrained = res.dof === 0
  const edgeColor = constrained ? DARK : BLUE
  const dims = sk.constraints.filter((c) => c.value !== undefined)
  const pts = Object.entries(sk.points)

  // preview geometry
  const cur = st.cursor
  const preview: { pts: V2[]; closed?: boolean }[] = []
  if (cur && st.temp.length) {
    const a = st.temp[0]
    if (st.tool === 'line') preview.push({ pts: [st.temp[st.temp.length - 1], cur] })
    if (st.tool === 'rect2') preview.push({ pts: [a, [cur[0], a[1]], cur, [a[0], cur[1]]], closed: true })
    if (st.tool === 'rectc') {
      const o: V2 = [2 * a[0] - cur[0], 2 * a[1] - cur[1]]
      preview.push({ pts: [o, [cur[0], o[1]], cur, [o[0], cur[1]]], closed: true })
    }
    if (st.tool === 'circle' || st.tool === 'polygon') {
      const r = Math.hypot(cur[0] - a[0], cur[1] - a[1])
      const n = st.tool === 'polygon' ? st.polySides : 64
      const a0 = st.tool === 'polygon' ? Math.atan2(cur[1] - a[1], cur[0] - a[0]) : 0
      preview.push({ pts: Array.from({ length: n }, (_, i) => [a[0] + r * Math.cos(a0 + (i / n) * Math.PI * 2), a[1] + r * Math.sin(a0 + (i / n) * Math.PI * 2)] as V2), closed: true })
    }
    if (st.tool === 'arc3' && st.temp.length === 2) {
      const [s, e] = st.temp
      preview.push({ pts: [s, cur, e] })
    } else if (st.tool === 'arc3') preview.push({ pts: [a, cur] })
    if (st.tool === 'spline') preview.push({ pts: [...st.temp, cur] })
  }

  return (
    <group matrix={mat} matrixAutoUpdate={false}>
      <Grid
        position={[0, 0, -0.01]}
        rotation={[Math.PI / 2, 0, 0]}
        args={[10, 10]}
        cellSize={snapStep(camState.dist) * 2}
        sectionSize={snapStep(camState.dist) * 10}
        cellColor="#c3cbd6"
        sectionColor="#9aa6b6"
        cellThickness={0.6}
        sectionThickness={1}
        fadeDistance={900}
        fadeStrength={1.2}
        infiniteGrid
      />
      <mesh position={[0, 0, 0]} onPointerMove={onMove} onPointerDown={onDown} onClick={onClick} onDoubleClick={onDouble}>
        <planeGeometry args={[6000, 6000]} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} side={THREE.DoubleSide} />
      </mesh>
      {sk.entities.map((e) => {
        const poly = entityPolyline(sk, e)
        const selected = st.sel.includes(e.id)
        return (
          <Line
            key={e.id}
            points={poly.map(([x, y]) => [x, y, 0.05] as [number, number, number])}
            color={selected ? ORANGE : e.construction ? '#7c8794' : edgeColor}
            lineWidth={selected ? 3 : 2}
            dashed={!!e.construction}
            dashSize={1.5}
            gapSize={1}
            depthTest={false}
            renderOrder={20}
          />
        )
      })}
      {preview.map((p, i) => (
        <Line key={'pv' + i} points={(p.closed ? [...p.pts, p.pts[0]] : p.pts).map(([x, y]) => [x, y, 0.06] as [number, number, number])} color="#ff7a1a" lineWidth={1.5} dashed dashSize={1} gapSize={0.7} depthTest={false} renderOrder={21} />
      ))}
      <points renderOrder={22}>
        <bufferGeometry>
          <bufferAttribute attach="attributes-position" args={[new Float32Array(pts.flatMap(([, v]) => [v.x, v.y, 0.1])), 3]} />
        </bufferGeometry>
        <pointsMaterial color={BLUE} size={6} sizeAttenuation={false} depthTest={false} />
      </points>
      {pts
        .filter(([k]) => st.sel.includes(k) || st.tempIds.includes(k))
        .map(([k, v]) => (
          <mesh key={k} position={[v.x, v.y, 0.1]} renderOrder={23}>
            <ringGeometry args={[camState.dist * 0.008, camState.dist * 0.012, 20]} />
            <meshBasicMaterial color={ORANGE} depthTest={false} />
          </mesh>
        ))}
      {sk.constraints.filter((c) => c.type === 'fix').map((c) => {
        const p = sk.points[c.refs[0]]
        return p ? (
          <mesh key={c.id} position={[p.x, p.y, 0.1]} renderOrder={23}>
            <circleGeometry args={[camState.dist * 0.007, 4]} />
            <meshBasicMaterial color="#d0342c" depthTest={false} />
          </mesh>
        ) : null
      })}
      {cur && (
        <mesh position={[cur[0], cur[1], 0.12]} renderOrder={24}>
          <ringGeometry args={[camState.dist * 0.005, camState.dist * 0.008, 16]} />
          <meshBasicMaterial color="#ff7a1a" depthTest={false} />
        </mesh>
      )}
      {dims.map((c) => {
        const pos = dimPosition(sk, c)
        if (!pos) return null
        let val = '?'
        try {
          val = fmt(evaluate(c.value!, ctx), 3)
        } catch {
          /* ignore */
        }
        const label = c.type === 'angle' ? `${val}°` : c.type === 'diameter' ? `⌀${val}` : c.type === 'radius' ? `R${val}` : val
        const A = c.type === 'distance' || c.type === 'hdistance' || c.type === 'vdistance' ? [sk.points[c.refs[0]], sk.points[c.refs[1]]] : null
        return (
          <group key={c.id}>
          {A && A[0] && A[1] && (() => {
            const dx = A[1].x - A[0].x
            const dy = A[1].y - A[0].y
            const l = Math.hypot(dx, dy) || 1
            const k = camState.dist * 0.05
            const nx = c.type === 'vdistance' ? 1 : c.type === 'hdistance' ? 0 : -dy / l
            const ny = c.type === 'vdistance' ? 0 : c.type === 'hdistance' ? -1 : dx / l
            const a2: V2 = c.type === 'vdistance' ? [A[0].x + nx * k, A[0].y] : c.type === 'hdistance' ? [A[0].x, A[0].y + ny * k] : [A[0].x + nx * k, A[0].y + ny * k]
            const b2: V2 = c.type === 'vdistance' ? [A[0].x + nx * k, A[1].y] : c.type === 'hdistance' ? [A[1].x, A[0].y + ny * k] : [A[1].x + nx * k, A[1].y + ny * k]
            const pts = (q: V2[]) => q.map(([x, y]) => [x, y, 0.08] as [number, number, number])
            return (
              <>
                <Line points={pts([a2, b2])} color="#3a86ff" lineWidth={1} depthTest={false} renderOrder={19} />
                <Line points={pts([[A[0].x, A[0].y], a2])} color="#3a86ff" lineWidth={0.7} dashed dashSize={1} gapSize={0.6} depthTest={false} renderOrder={19} />
                <Line points={pts([[A[1].x, A[1].y], b2])} color="#3a86ff" lineWidth={0.7} dashed dashSize={1} gapSize={0.6} depthTest={false} renderOrder={19} />
              </>
            )
          })()}
          <Html position={[pos[0], pos[1], 0.2]} center zIndexRange={[20, 0]}>
            <button
              className="whitespace-nowrap rounded border border-blue-400 bg-white/95 px-1.5 py-[1px] text-[11px] font-semibold text-blue-700 shadow hover:bg-blue-50"
              onClick={() => editDimension(c.id)}
              title={c.value !== label ? `= ${c.value}` : undefined}
            >
              {label}
              {/[A-Za-z]/.test(c.value ?? '') ? ` (${c.value})` : ''}
            </button>
          </Html>
          </group>
        )
      })}
    </group>
  )
}

function dimPosition(sk: ReturnType<typeof useDoc.getState>['doc']['sketches'][string], c: { type: string; refs: string[]; off?: V2 }): V2 | null {
  const P = (id: string) => sk.points[id]
  const off = c.off ?? [0, 0]
  if (c.type === 'distance' || c.type === 'hdistance' || c.type === 'vdistance') {
    const a = P(c.refs[0])
    const b = P(c.refs[1])
    if (!a || !b) return null
    const dx = b.x - a.x
    const dy = b.y - a.y
    const l = Math.hypot(dx, dy) || 1
    const k = camState.dist * 0.05
    const nx = c.type === 'vdistance' ? 1 : c.type === 'hdistance' ? 0 : -dy / l
    const ny = c.type === 'vdistance' ? 0 : c.type === 'hdistance' ? -1 : dx / l
    return [(a.x + b.x) / 2 + nx * k + off[0] * 0, (a.y + b.y) / 2 + ny * k + off[1] * 0]
  }
  if (c.type === 'radius' || c.type === 'diameter') {
    const e = sk.entities.find((x) => x.id === c.refs[0])
    if (!e || (e.type !== 'circle' && e.type !== 'arc')) return null
    const cc = P(e.c)
    const p = P(e.type === 'circle' ? e.p : e.s)
    const r = Math.hypot(p.x - cc.x, p.y - cc.y)
    const a = Math.atan2(p.y - cc.y, p.x - cc.x) + 0.8
    return [cc.x + (r + camState.dist * 0.04) * Math.cos(a), cc.y + (r + camState.dist * 0.04) * Math.sin(a)]
  }
  if (c.type === 'angle') {
    const e = sk.entities.find((x) => x.id === c.refs[0])
    if (!e || e.type !== 'line') return null
    const a = P(e.a)
    const b = P(e.b)
    return [(a.x + b.x) / 2 + camState.dist * 0.04, (a.y + b.y) / 2 + camState.dist * 0.04]
  }
  return null
}
