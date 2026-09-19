import type { ReactNode } from 'react'
import { EditableVisual } from './EditableVisual'
import { resolveGroup, type SectionContent } from '@/content/mediaResolve'

/**
 * One composite visual — a stage that can be replaced whole, or layer by layer.
 *
 * Every composite on the site renders through this, so the precedence lives in
 * one place and comes from the CONTRACT rather than from how the JSX happens to
 * nest. `resolveGroup()` reads the group's declared `precedence` and each
 * slot's declared `slotKind`; this component only draws what it is told. That
 * is the difference between a rule and a habit: nesting one EditableVisual
 * inside another would produce the same picture today and would quietly stop
 * meaning anything the moment somebody moved a wrapper.
 *
 * Usage — the render prop hands back a `layer()` that draws one slot:
 *
 *   <CompositeStage groupId="home.hero" content={content} className={stage}>
 *     {(layer) => <>
 *       <div className={main}>{layer('heroImage', <DashboardMain />)}</div>
 *       <div className={float}>{layer('dialPad', <FloatingDialpad />)}</div>
 *     </>}
 *   </CompositeStage>
 *
 * What it deliberately does NOT do: position or size anything. The stage's own
 * wrapper classes and the section's existing responsive rules decide where a
 * layer sits and whether it appears at all, exactly as they did before a slot
 * existed. There is no free-position control, no resize handle, and a layer the
 * layout hides at 390px stays hidden whether or not an editor gave it an image.
 */
export function CompositeStage({
  groupId,
  content,
  className = '',
  children,
  priority = false,
}: {
  groupId: string
  content: SectionContent
  className?: string
  /** Receives `layer(key, fallback)` — draws that layer's image, or its own mockup. */
  children: (layer: (key: string, fallback: ReactNode) => ReactNode) => ReactNode
  priority?: boolean
}) {
  const resolved = resolveGroup(groupId, content)

  // An unknown group is a build error, not a blank section: draw the
  // composition rather than nothing at all.
  if (!resolved) {
    return <div className={className}>{children((_key, fallback) => fallback)}</div>
  }

  /*
   * Rule 1: a usable whole image replaces the composition. The layers are not
   * rendered — and, being storage, are not touched either, so removing the
   * whole brings back exactly what was configured (rule 3).
   */
  if (resolved.render === 'whole' && resolved.whole.media) {
    return (
      <div className={className} data-composite-stage={groupId} data-composite-render="whole">
        <EditableVisual media={resolved.whole.media} priority={priority}>
          {children((_key, fallback) => fallback)}
        </EditableVisual>
      </div>
    )
  }

  const layer = (key: string, fallback: ReactNode): ReactNode => {
    const slot = resolved.layers.find((l) => l.mediaSlotId.endsWith(`.${key}`))
    // A layer with no usable image renders its own component (rules 4 and 6),
    // and its siblings are unaffected because each one asks separately.
    if (!slot || slot.source !== 'media' || !slot.media) return fallback
    return (
      <EditableVisual media={slot.media} priority={priority}>
        {fallback}
      </EditableVisual>
    )
  }

  return (
    <div className={className} data-composite-stage={groupId} data-composite-render="layers">
      {children(layer)}
    </div>
  )
}
