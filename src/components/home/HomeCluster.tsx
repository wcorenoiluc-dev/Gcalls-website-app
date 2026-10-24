import type { ReactNode } from 'react'

/**
 * One top-level homepage group (homepage consolidation).
 *
 * A plain wrapper, not a `<section>`: the sections inside keep their own
 * `<section aria-labelledby>`, heading and preview selector, so nothing about
 * how Content Studio finds or previews them changes. The wrapper only gives the
 * group an anchor and lets src/styles/home-clusters.css tighten the vertical
 * rhythm between the sections it holds.
 */
export function HomeCluster({ id, children }: { id: string; children: ReactNode }) {
  return (
    <div id={id} data-home-cluster={id} className="scroll-mt-24">
      {children}
    </div>
  )
}
