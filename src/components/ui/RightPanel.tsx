import { useUI } from '../../store/ui'
import { MeasurePanel, PropertiesPanel, SectionPanel } from './DesignPanels'
import { RenderPanel } from '../../workspaces/render/RenderPanel'
import { DrawingPanel } from '../../workspaces/drawing/DrawingPanel'
import { SimPanel } from '../../workspaces/simulation/SimPanel'
import { CamPanel } from '../../workspaces/manufacture/CamPanel'
import { AnimPanel } from '../../workspaces/animation/AnimPanel'

export function RightPanel() {
  const ws = useUI((s) => s.workspace)
  return (
    <div className="h-full w-[268px] shrink-0 overflow-auto border-l border-slate-300 bg-[#f4f6f9]">
      {ws === 'design' && (
        <>
          <MeasurePanel />
          <SectionPanel />
          <PropertiesPanel />
        </>
      )}
      {ws === 'render' && <RenderPanel />}
      {ws === 'drawing' && <DrawingPanel />}
      {ws === 'simulation' && <SimPanel />}
      {ws === 'manufacture' && <CamPanel />}
      {ws === 'animation' && <AnimPanel />}
    </div>
  )
}
