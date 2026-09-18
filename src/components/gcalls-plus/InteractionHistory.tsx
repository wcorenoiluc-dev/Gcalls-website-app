import { History } from 'lucide-react'
import { FramedCapture, ProductMediaFrame } from '@/components/common/ProductMediaFrame'
import { GCALLS_PLUS_IMAGES } from '@/data/productImages'
import { GP_MEDIA } from '@/data/gcallsPlus'
import { FeatureSplit } from '@/components/common/FeatureSplit'
import { ROUTES } from '@/config/navigation'
import { useGcallsContent } from '@/lib/gcallsContent/useGcallsContent'
import { EditableVisual } from '@/components/common/EditableVisual'
import { readMediaSlot } from '@/lib/gcallsContent/media'
import { GP_HISTORY_CONTENT } from '@/content/mediaSlots'

/**
 * Interaction history — timeline, call history and filtering.
 *
 * The visual is the approved, masked call-history capture — the one section
 * whose subject it actually depicts. It is portrait (808×983) and dense, so
 * it sits `object-fit: contain` inside a bounded frame rather than being
 * scaled to full column width; the section's meaning is carried by the live
 * bullet list beside it.
 */
export function InteractionHistory() {
  const cHistory = useGcallsContent(ROUTES.gcallsPlus, 'history', GP_HISTORY_CONTENT)
  return (
    <FeatureSplit
      eyebrow={cHistory.eyebrow}
      eyebrowIcon={<History size={14} aria-hidden="true" />}
      title={cHistory.h2}
      titleId="lich-su-tuong-tac"
      description={cHistory.description}
      points={cHistory.points}
      reverse
      visual={
        <ProductMediaFrame
          caption={GP_MEDIA.history.caption}
          aspectRatio="1 / 1"
          maxWidth="500px"
          maxHeight="500px"
        >
          <EditableVisual media={readMediaSlot(cHistory, 'visual')}>
            <FramedCapture image={GCALLS_PLUS_IMAGES.callHistoryDesktop} />
          </EditableVisual>
        </ProductMediaFrame>
      }
    />
  )
}
