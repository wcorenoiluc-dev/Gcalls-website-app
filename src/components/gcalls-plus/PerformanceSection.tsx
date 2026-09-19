import { BarChart2 } from 'lucide-react'
import { ProductVisual } from '@/components/common/ProductVisual'
import { AnalyticsDashboardMockup, UserStatusDashboard } from '@/components/product-ui'
import { FeatureSplit } from '@/components/common/FeatureSplit'
import { ROUTES } from '@/config/navigation'
import { useGcallsContent } from '@/lib/gcallsContent/useGcallsContent'
import { EditableVisual } from '@/components/common/EditableVisual'
import { CompositeStage } from '@/components/common/CompositeStage'
import { readMediaSlot } from '@/lib/gcallsContent/media'
import { GCALLSPLUS_PERFORMANCE_CONTENT } from '@/content/mediaSlots'

/**
 * Analytics & team performance.
 *
 * Analytics Dashboard is primary; the agent status log is stacked below it
 * (secondary), never side-by-side at mobile.
 *
 * The demo-data caption matters most here: the brief is explicit that
 * dashboard values must not be converted into marketing claims.
 */
export function PerformanceSection() {
  const cPerformance = useGcallsContent(ROUTES.gcallsPlus, 'performance', GCALLSPLUS_PERFORMANCE_CONTENT)
  return (
    <FeatureSplit
      reverse
      eyebrow={cPerformance.eyebrow}
      eyebrowIcon={<BarChart2 size={14} aria-hidden="true" />}
      title={cPerformance.h2}
      titleId="hieu-suat-doi-ngu"
      description={cPerformance.description}
      points={cPerformance.points}
      visual={
        <CompositeStage groupId="gcallsPlus.performance" content={cPerformance} className="flex flex-col gap-5">
          {(layer) => (
            <>
              <ProductVisual maxWidth="560px" note={false}>
                {layer('visual', <AnalyticsDashboardMockup />)}
              </ProductVisual>

              <ProductVisual
                maxWidth="560px"
                note="Giao diện minh họa. Các chỉ số, tên Agent và số liệu hiển thị là dữ liệu mẫu, không phải kết quả vận hành của Gcalls."
              >
                {layer('statusVisual', <UserStatusDashboard />)}
              </ProductVisual>
            </>
          )}
        </CompositeStage>
      }
    />
  )
}
