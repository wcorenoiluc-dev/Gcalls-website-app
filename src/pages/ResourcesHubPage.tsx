import '@/styles/pages-intl-industries-resources.css'
import { HubLayout } from '@/components/hub/HubLayout'
import { RESOURCES_HUB } from '@/data/hubs'

/**
 * `/tai-nguyen/` — resource hub.
 *
 * Six categories: Blog, Guides, Case Studies, Ebook, Glossary, FAQ. No content
 * count, article title or publication date is claimed — categories awaiting
 * content say so. Copy lives in `src/data/hubs.ts`.
 */
export function ResourcesHubPage() {
  return (
    /* Page-scoped heading polish — see src/styles/pages-intl-industries-resources.css.
     * Measured: five headings clipped their descenders here without it. */
    <div data-page="tai-nguyen">
      <HubLayout content={RESOURCES_HUB} trail={[{ label: 'Tài nguyên' }]} />
    </div>
  )
}
