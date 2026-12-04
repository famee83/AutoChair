import * as THREE from 'three'
import { getAppearance, type Appearance } from '../../kernel/materials'

const cache = new Map<string, THREE.Texture>()

function brushedTexture(): THREE.Texture {
  let t = cache.get('brushed')
  if (t) return t
  const W = 512
  const H = 512
  const c = document.createElement('canvas')
  c.width = W
  c.height = H
  const g = c.getContext('2d')!
  g.fillStyle = '#808080'
  g.fillRect(0, 0, W, H)
  for (let i = 0; i < 2600; i++) {
    const y = Math.random() * H
    const x = Math.random() * W
    const l = 40 + Math.random() * 260
    const v = 90 + Math.random() * 110
    g.strokeStyle = `rgba(${v},${v},${v},${0.12 + Math.random() * 0.25})`
    g.lineWidth = 0.5 + Math.random() * 1.1
    g.beginPath()
    g.moveTo(x, y)
    g.lineTo(x + l, y + (Math.random() - 0.5) * 1.5)
    g.stroke()
  }
  t = new THREE.CanvasTexture(c)
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.colorSpace = THREE.NoColorSpace
  t.anisotropy = 8
  cache.set('brushed', t)
  return t
}

function carbonTexture(): THREE.Texture {
  let t = cache.get('carbon')
  if (t) return t
  const S = 128
  const c = document.createElement('canvas')
  c.width = c.height = S
  const g = c.getContext('2d')!
  g.fillStyle = '#0c0d0f'
  g.fillRect(0, 0, S, S)
  const cell = S / 8
  for (let y = 0; y < 8; y++)
    for (let x = 0; x < 8; x++) {
      const horiz = (x + y) % 2 === 0
      const gr = horiz ? g.createLinearGradient(0, y * cell, 0, (y + 1) * cell) : g.createLinearGradient(x * cell, 0, (x + 1) * cell, 0)
      gr.addColorStop(0, '#2a2d33')
      gr.addColorStop(0.5, '#4a4e57')
      gr.addColorStop(1, '#1a1c20')
      g.fillStyle = gr
      g.fillRect(x * cell + 0.5, y * cell + 0.5, cell - 1, cell - 1)
      g.strokeStyle = 'rgba(0,0,0,0.5)'
      g.lineWidth = 0.6
      for (let k = 1; k < 4; k++) {
        g.beginPath()
        if (horiz) {
          g.moveTo(x * cell, y * cell + (k * cell) / 4)
          g.lineTo((x + 1) * cell, y * cell + (k * cell) / 4)
        } else {
          g.moveTo(x * cell + (k * cell) / 4, y * cell)
          g.lineTo(x * cell + (k * cell) / 4, (y + 1) * cell)
        }
        g.stroke()
      }
    }
  t = new THREE.CanvasTexture(c)
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.colorSpace = THREE.SRGBColorSpace
  t.anisotropy = 8
  cache.set('carbon', t)
  return t
}

const mats = new Map<string, THREE.MeshPhysicalMaterial>()

export function getMaterialFor(appId: string, quality: 'draft' | 'render', opacity = 1, color?: string): THREE.MeshPhysicalMaterial {
  const key = `${appId}|${quality}|${opacity}|${color ?? ''}`
  let m = mats.get(key)
  if (m) return m
  const a: Appearance = getAppearance(appId)
  m = new THREE.MeshPhysicalMaterial({
    color: color ?? a.color,
    metalness: a.metalness,
    roughness: a.roughness,
    clearcoat: a.clearcoat ?? 0,
    clearcoatRoughness: 0.15,
    envMapIntensity: 1,
    side: THREE.FrontSide,
    polygonOffset: true,
    polygonOffsetFactor: 1,
    polygonOffsetUnits: 1,
    transparent: opacity < 1,
    opacity,
  })
  if (a.tex === 'brushed') {
    const tex = brushedTexture()
    m.roughnessMap = tex
    m.bumpMap = tex
    m.bumpScale = 0.6
    if (a.anisotropy) m.anisotropy = a.anisotropy
  }
  if (a.tex === 'carbon') {
    m.map = carbonTexture()
    m.color = new THREE.Color('#ffffff')
  }
  if (a.transmission && quality === 'render') {
    m.transmission = a.transmission
    m.thickness = 4
    m.ior = a.ior ?? 1.5
    m.transparent = false
  } else if (a.transmission) {
    m.transparent = true
    m.opacity = 0.45
  }
  mats.set(key, m)
  return m
}

export const SEL_COLOR = '#3b9bff'
export const HOVER_COLOR = '#8cc8ff'
export const EDGE_COLOR = '#1b1f26'
