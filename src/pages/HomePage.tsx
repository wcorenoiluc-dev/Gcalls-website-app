import '@/styles/home-clusters.css'
import { Hero } from '@/components/home/HeroSection'
import { PainPointsSection } from '@/components/home/PainPointsSection'
import { SolutionBridgeSection } from '@/components/home/SolutionBridgeSection'
import { EcosystemSection } from '@/components/home/EcosystemSection'
import { CallTimelineSection } from '@/components/home/CallTimelineSection'
import { CRMSection } from '@/components/home/CRMSection'
import { AnalyticsSection } from '@/components/home/AnalyticsSection'
import { CloudSection } from '@/components/home/CloudSection'
import { CustomerPopupSection } from '@/components/home/CustomerPopupSection'
import { CallWidgetSection } from '@/components/home/CallWidgetSection'
import { IntegrationCtaSection } from '@/components/home/IntegrationsSection'
import { WorkFromAnywhereSection } from '@/components/home/WorkFromAnywhereSection'
import { UseCasesFinalCtaSection } from '@/components/home/UseCasesFinalCtaSection'
import { HomeIndustriesSection } from '@/components/home/HomeIndustriesSection'
import { HomePartnersSection, HomeTestimonialsSection } from '@/components/home/HomeVoicesSection'
import { HomeBlogSection } from '@/components/home/HomeBlogSection'
import { HomeCluster } from '@/components/home/HomeCluster'

/**
 * Home page — eight top-level groups covering the owner's eleven content
 * groups (homepage consolidation; record:
 * docs/content-studio/HOMEPAGE-CONSOLIDATION.md).
 *
 *   1  Hero                                   HeroSection
 *   2  Bộ giải pháp Gcalls                    SolutionBridgeSection + EcosystemSection
 *        (the ecosystem's solution cards carry Tổng đài quốc tế)
 *   3  Gcalls Plus Webphone                   CallTimeline, CRM, CustomerPopup,
 *        lợi ích giải pháp + phần mềm          Analytics, Cloud, CallWidget,
 *        tổng đài tích hợp                     WorkFromAnywhere, IntegrationCta
 *   4  Tại sao chọn Gcalls                    PainPointsSection (+ loss estimator)
 *   5  Lĩnh vực                               HomeIndustriesSection
 *   6  Khách hàng nói gì + Đối tác            HomeTestimonialsSection + HomePartnersSection
 *   7  Blog                                   HomeBlogSection (WordPress posts)
 *   8  Liên hệ / CTA cuối                     UseCasesFinalCtaSection
 *
 * Every section keeps its own `<section aria-labelledby>`, its Content Studio
 * key and its media slot ids; a group is only a wrapper (HomeCluster) that
 * tightens the spacing between sections of the same subject. Customer popup
 * and the call widget — the two short "moment" sections — sit side by side
 * at desktop width right after the mini CRM (stacked below lg), and the
 * integration section closes the Webphone group.
 *
 * Removed as duplicates (REMOVE_DUPLICATE): the integration-ecosystem grid
 * under the call widget (same platforms as the integration section), the stat
 * pills under callTimeline / CRM / analytics / cloud (same arrays as the
 * floating stat cards, which render in the flow below lg) and analytics'
 * illustrative metric grid (third showing of the same counts). `TeamSection`
 * still does not render here (see git history).
 *
 * Header and footer come from SiteLayout, not from here.
 */
export function HomePage() {
  return (
    <>
      <Hero />
      <HomeCluster id="bo-giai-phap">
        <SolutionBridgeSection />
        <EcosystemSection />
      </HomeCluster>
      <HomeCluster id="gcalls-plus-webphone">
        <CallTimelineSection />
        <CRMSection />
        <div data-home-pair>
          <CustomerPopupSection />
          <CallWidgetSection />
        </div>
        <AnalyticsSection />
        <CloudSection />
        <WorkFromAnywhereSection />
        <IntegrationCtaSection />
      </HomeCluster>
      <HomeCluster id="tai-sao-chon-gcalls">
        <PainPointsSection />
      </HomeCluster>
      <HomeCluster id="linh-vuc">
        <HomeIndustriesSection />
      </HomeCluster>
      <HomeCluster id="khach-hang-doi-tac">
        <HomeTestimonialsSection />
        <HomePartnersSection />
      </HomeCluster>
      <HomeCluster id="blog-gcalls">
        <HomeBlogSection />
      </HomeCluster>
      <HomeCluster id="lien-he">
        <UseCasesFinalCtaSection />
      </HomeCluster>
    </>
  )
}
