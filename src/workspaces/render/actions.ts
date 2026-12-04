import { useDoc } from '../../store/doc'
import { useUI } from '../../store/ui'
import { captureBridge } from '../../lib/capture'
import { downloadDataUrl } from '../../lib/files'
import type { SceneSettings } from '../../kernel/types'

export const renderActions = {
  setScene(patch: Partial<SceneSettings>) {
    useDoc.getState().live((d) => {
      d.scene = { ...d.scene, ...patch }
    })
  },
  async capture(scale: number) {
    const ui = useUI.getState()
    if (ui.workspace !== 'render') ui.set({ workspace: 'render' })
    if (!captureBridge.capture) return ui.notify('Viewport not ready', 'error')
    ui.set({ rendering: true, sel: [], hover: null })
    ui.notify(`Rendering at ${scale}× resolution…`, 'info')
    await new Promise((r) => setTimeout(r, 300))
    try {
      const url = await captureBridge.capture(scale)
      useUI.setState({ lastRender: url })
      useUI.getState().notify('Render complete', 'ok')
      return url
    } catch (e) {
      useUI.getState().notify(`Render failed: ${(e as Error).message}`, 'error')
    } finally {
      useUI.setState({ rendering: false })
    }
  },
  async download(format: 'png' | 'jpg') {
    let url = useUI.getState().lastRender
    if (!url) url = (await renderActions.capture(2)) ?? null
    if (!url) return
    const name = useDoc.getState().doc.name.replace(/[^\w.-]+/g, '_')
    if (format === 'png') return downloadDataUrl(`${name}_render.png`, url)
    const img = new Image()
    img.onload = () => {
      const c = document.createElement('canvas')
      c.width = img.width
      c.height = img.height
      const g = c.getContext('2d')!
      g.fillStyle = useDoc.getState().doc.scene.background
      g.fillRect(0, 0, c.width, c.height)
      g.drawImage(img, 0, 0)
      downloadDataUrl(`${name}_render.jpg`, c.toDataURL('image/jpeg', 0.95))
    }
    img.src = url
  },
}
