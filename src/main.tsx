import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import * as THREE from 'three'
import './index.css'
import App from './App'
import { useDoc } from './store/doc'
import { useUI } from './store/ui'
import * as actions from './lib/actions'
import * as sketchTools from './lib/sketchTools'
import { loadDocument } from './components/ui/AppBar'
import { assemblyDoc } from './kernel/exampleAssembly'
import { emptyDoc } from './kernel/defaultDoc'
import { keyboardDoc } from './kernel/exampleKeyboard'
import { usbFanDoc } from './kernel/exampleUsbFan'
import { simActions } from './workspaces/simulation/actions'
import { camActions } from './workspaces/manufacture/actions'
import { animActions } from './workspaces/animation/actions'
import { useSim } from './store/sim'
import { useCam } from './store/cam'
import { useAnim } from './store/anim'

// CAD convention: Z is up
THREE.Object3D.DEFAULT_UP.set(0, 0, 1)

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)

;(window as unknown as Record<string, unknown>).__fw = { useDoc, useUI, actions, sketchTools, loadDocument, assemblyDoc, keyboardDoc, usbFanDoc, emptyDoc, simActions, camActions, animActions, useSim, useCam, useAnim }
