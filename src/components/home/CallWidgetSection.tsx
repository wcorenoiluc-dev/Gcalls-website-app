import { Check, Code2, MousePointerClick, Zap } from "lucide-react";
import { WidgetMockup } from "./IntegrationsSection";
import { useGcallsContent } from "@/lib/gcallsContent/useGcallsContent";
import { EditableVisual } from '@/components/common/EditableVisual'
import { readMediaSlot } from '@/lib/gcallsContent/media'
import { HOME_CALLWIDGET_CONTENT } from '@/content/mediaSlots'

// ─── Call Button Widget ───────────────────────────────────────────────────────

/**
 * Promoted out of the old integrations monolith, where these were "Block 4"
 * (widget) and "Block 5" (ecosystem grid). They are one section because the
 * approved structure pairs them: the widget creates the call, the ecosystem
 * grid shows where that call's data can go.
 *
 * Withheld here, deliberately: "kết nối trong 5 giây" from the source content.
 * Connection time depends on agent availability and carrier routing, so it is
 * the same family of claim as the withheld deployment-time figures.
 */

/** Benefit accent colours by index; labels live in homeContent.ts. */
const widgetBenefitColors = ["#673ab7", "#0891b2", "#16a34a"];

export function CallWidgetSection() {
  const content = useGcallsContent('/', 'callWidget', HOME_CALLWIDGET_CONTENT);
  const widgetBenefits = content.benefits.map((label, i) => ({
    label,
    color: widgetBenefitColors[i % widgetBenefitColors.length],
  }));
  return (
    <section
      aria-labelledby="home-call-widget-heading"
      className="py-24 overflow-hidden"
      style={{ background: "#fff", fontFamily: "'Open Sans', sans-serif" }}
    >
      <div className="max-w-7xl mx-auto px-5 lg:px-8">

        {/* ── Widget ── */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-12 lg:gap-14 items-center">
          {/* Left: widget mockup */}
          <div className="flex items-center justify-center min-w-0 order-2 lg:order-1">
            <EditableVisual media={readMediaSlot(content, 'visual')}>
              <WidgetMockup />
            </EditableVisual>
          </div>

          {/* Right copy */}
          <div className="flex flex-col gap-6 order-1 lg:order-2">
            <div
              className="inline-flex items-center gap-2 self-start px-3.5 py-1.5 rounded-full text-xs font-bold tracking-widest uppercase"
              style={{ background: "rgba(103,58,183,0.10)", color: "#673ab7", letterSpacing: "0.08em" }}
            >
              <MousePointerClick size={11} color="#673ab7" aria-hidden="true" />
              {content.badge}
            </div>

            <h2
              id="home-call-widget-heading"
              className="font-extrabold tracking-tight"
              style={{ fontSize: "clamp(26px, 3.2vw, 42px)", color: "#1e2026", lineHeight: 1.14 }}
            >
              {content.heading}{" "}
              <span
                style={{
                  background: "linear-gradient(135deg, #673ab7 0%, #9c63d6 100%)",
                  WebkitBackgroundClip: "text",
                  WebkitTextFillColor: "transparent",
                  backgroundClip: "text",
                }}
              >
                {content.headingHighlight}
              </span>
            </h2>

            <p style={{ color: "#5b5f6b", fontSize: "16px", lineHeight: 1.7, maxWidth: "500px" }}>
              {content.description}
            </p>

            <ul className="flex flex-col gap-2.5">
              {widgetBenefits.map((b) => (
                <li key={b.label} className="flex items-start gap-2.5">
                  <span
                    className="w-5 h-5 rounded-full flex items-center justify-center flex-shrink-0 mt-0.5"
                    style={{ background: b.color + "15" }}
                    aria-hidden="true"
                  >
                    <Check size={11} color={b.color} strokeWidth={3} />
                  </span>
                  <span className="text-sm leading-relaxed" style={{ color: "#5b5f6b" }}>{b.label}</span>
                </li>
              ))}
            </ul>

            <div className="flex flex-wrap items-center gap-3">
              <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl" style={{ background: "#f0ecf9" }}>
                <Code2 size={12} color="#673ab7" aria-hidden="true" />
                <span className="text-xs font-semibold" style={{ color: "#673ab7" }}>{"<script>"} 1 dòng</span>
              </div>
              <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl" style={{ background: "#f0fdf4" }}>
                <Zap size={12} color="#16a34a" aria-hidden="true" />
                <span className="text-xs font-semibold" style={{ color: "#16a34a" }}>{content.callbackChip}</span>
              </div>
            </div>
          </div>
        </div>

        {/*
          * The integration-ecosystem grid that used to follow here is gone from
          * the homepage: it listed the same platforms as the integration
          * section's logo grid and feature cards (HubSpot, Salesforce, Zoho CRM,
          * Freshdesk, Zendesk, Facebook, Zalo OA, Email, Open API, Webhook,
          * Custom) a few hundred pixels further down. Homepage consolidation,
          * REMOVE_DUPLICATE — its three text fields left the schema with it.
          */}
      </div>
    </section>
  );
}
