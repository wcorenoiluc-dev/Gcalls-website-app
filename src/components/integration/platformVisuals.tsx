import { BarChart3, Filter, MessageSquare, Phone, PhoneIncoming, Send, Tag, User } from 'lucide-react'

/**
 * Code-native illustrations for the legacy platform integration pages
 * (`/tich-hop/<slug>/`, restored 2026-12-09).
 *
 * The 2022 pages used screenshots of real accounts. They are NOT reused:
 * captures of this kind have already leaked real account tags and phone
 * numbers on this site. Everything here is a neutral Gcalls-side surface with
 * masked numbers and sample labels, never vendor styling, and each visual
 * sits inside `ProductVisual`, whose caption says it is illustrative data.
 *
 * Claim register (owner decision 2026-12-09): context is shown as "Theo cấu
 * hình", never as an automatic pop-up; no duration, count, score or
 * percentage appears anywhere.
 */

const PANEL =
  'w-full overflow-hidden rounded-[16px] border border-brand-border bg-white shadow-[0_14px_40px_rgba(103,58,183,0.11)]'

function PanelHeader({ title, badge }: { title: string; badge: string }) {
  return (
    <div className="flex items-center justify-between gap-3 border-b border-brand-border px-4 py-3">
      <span className="truncate text-[13px] font-bold uppercase tracking-wide text-muted-foreground">
        {title}
      </span>
      <span className="shrink-0 rounded-full bg-brand-light px-2.5 py-1 text-[12px] font-bold text-brand">
        {badge}
      </span>
    </div>
  )
}

/** A customer record from the platform with the Click-to-Call point and context fields. */
export function PlatformRecordMockup({
  platform,
  recordLabel,
  fields,
}: {
  platform: string
  recordLabel: string
  fields: readonly string[]
}) {
  return (
    <div className={PANEL}>
      <PanelHeader title={`${platform} · ${recordLabel}`} badge="Theo cấu hình" />

      <div className="flex items-center gap-3 px-4 pt-4">
        <span
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-brand-light text-brand"
          aria-hidden="true"
        >
          <User size={18} />
        </span>
        <span className="min-w-0">
          <span className="block truncate text-[15px] font-bold text-foreground">Khách hàng mẫu</span>
          <span className="block truncate text-[13px] text-muted-foreground">Dữ liệu minh hoạ</span>
        </span>
      </div>

      <ul className="flex flex-col gap-2 px-4 pt-4">
        {fields.map((field) => (
          <li
            key={field}
            className="flex items-center gap-2.5 rounded-[10px] border border-brand-border/70 px-3 py-2.5"
          >
            <Tag size={13} className="shrink-0 text-brand" aria-hidden="true" />
            <span className="min-w-0 flex-1 truncate text-[13px] text-muted-foreground">{field}</span>
            <span className="h-2 w-14 shrink-0 rounded-full bg-brand-border" aria-hidden="true" />
          </li>
        ))}
      </ul>

      <div className="m-4 flex items-center gap-3 rounded-[12px] border border-brand/30 bg-brand-light/50 px-3 py-3">
        <span className="min-w-0 flex-1">
          <span className="block text-[12px] font-bold uppercase tracking-wider text-muted-foreground">
            Số điện thoại
          </span>
          <span className="block truncate text-[15px] font-bold text-foreground">••• ••• •24</span>
        </span>
        <span
          className="inline-flex shrink-0 items-center gap-1.5 rounded-[9px] bg-brand px-3 py-2 text-[13px] font-bold text-white"
          aria-hidden="true"
        >
          <Phone size={13} />
          Click-to-Call
        </span>
      </div>
    </div>
  )
}

/** Gcalls-side panel while a call is connected: who is calling, what the agent can open. */
export function IncomingContextMockup({
  platform,
  fields,
}: {
  platform: string
  fields: readonly string[]
}) {
  return (
    <div className={PANEL}>
      <PanelHeader title="Gcalls · Cuộc gọi đến" badge="Theo cấu hình" />
      <div className="flex items-center gap-3 px-4 pt-4">
        <span
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-brand text-white"
          aria-hidden="true"
        >
          <PhoneIncoming size={18} />
        </span>
        <span className="min-w-0">
          <span className="block truncate text-[15px] font-bold text-foreground">••• ••• •24</span>
          <span className="block truncate text-[13px] text-muted-foreground">
            Khớp với bản ghi trên {platform}
          </span>
        </span>
      </div>
      <ul className="mt-4 flex flex-wrap gap-1.5 px-4">
        {fields.map((field) => (
          <li
            key={field}
            className="rounded-full border border-brand-border bg-background px-2.5 py-1 text-[12px] font-semibold text-muted-foreground"
          >
            {field}
          </li>
        ))}
      </ul>
      <div className="m-4 rounded-[12px] border border-brand-border/70 bg-surface-alt px-3 py-3 text-[13px] font-semibold text-brand">
        Mở bản ghi trên {platform} →
      </div>
    </div>
  )
}

/** Call statistics on Gcalls: filters only, no values. */
export function CallReportMockup() {
  const filters = ['Nhân viên', 'Thời gian', 'Trạng thái', 'Thời lượng', 'Nhãn cuộc gọi']
  return (
    <div className={PANEL}>
      <PanelHeader title="Gcalls · Lịch sử cuộc gọi" badge="Minh hoạ" />
      <div className="flex flex-wrap items-center gap-1.5 px-4 pt-4">
        <Filter size={13} className="text-brand" aria-hidden="true" />
        {filters.map((f) => (
          <span
            key={f}
            className="rounded-full border border-brand-border bg-background px-2.5 py-1 text-[12px] font-semibold text-muted-foreground"
          >
            {f}
          </span>
        ))}
      </div>
      <ul className="m-4 flex flex-col divide-y divide-brand-border/60 rounded-[12px] border border-brand-border/70">
        {['Cuộc gọi ra', 'Cuộc gọi đến', 'Cuộc gọi nhỡ'].map((kind) => (
          <li key={kind} className="flex items-center gap-3 px-3 py-2.5">
            <Phone size={13} className="shrink-0 text-brand" aria-hidden="true" />
            <span className="min-w-0 flex-1 truncate text-[13px] font-semibold text-foreground">{kind}</span>
            <span className="h-2 w-16 shrink-0 rounded-full bg-brand-border" aria-hidden="true" />
          </li>
        ))}
      </ul>
    </div>
  )
}

/** Sending an SMS from a template, after or outside a call. */
export function SmsTemplateMockup({ platform }: { platform: string }) {
  return (
    <div className={PANEL}>
      <PanelHeader title={`Gcalls · SMS qua ${platform}`} badge="Theo cấu hình" />
      <div className="px-4 pt-4">
        <span className="block text-[12px] font-bold uppercase tracking-wider text-muted-foreground">
          Mẫu tin nhắn
        </span>
        <div className="mt-2 rounded-[10px] border border-brand-border/70 px-3 py-2.5 text-[13px] font-semibold text-foreground">
          Cảm ơn quý khách đã liên hệ
        </div>
        <div className="mt-2 rounded-[10px] bg-surface-alt px-3 py-3 text-[13px] leading-relaxed text-muted-foreground">
          Xin chào {'{'}tên khách hàng{'}'}, cảm ơn quý khách đã liên hệ. Nhân viên phụ trách sẽ phản hồi
          theo thông tin đã trao đổi.
        </div>
      </div>
      <div className="m-4 flex items-center justify-between gap-3">
        <span className="inline-flex items-center gap-1.5 text-[13px] text-muted-foreground">
          <MessageSquare size={13} className="text-brand" aria-hidden="true" />
          Lưu vào ghi chú liên hệ
        </span>
        <span
          className="inline-flex shrink-0 items-center gap-1.5 rounded-[9px] bg-brand px-3 py-2 text-[13px] font-bold text-white"
          aria-hidden="true"
        >
          <Send size={13} />
          Gửi
        </span>
      </div>
    </div>
  )
}

/** A report canvas built from Gcalls call data. Bars carry no values. */
export function ReportDashboardMockup({ platform }: { platform: string }) {
  const bars = [46, 72, 58, 84, 40, 66, 52]
  const panels = ['Lịch sử cuộc gọi', 'Theo trạng thái và ngày', 'Theo nhân viên']
  return (
    <div className={PANEL}>
      <PanelHeader title={`${platform} · Báo cáo tổng đài`} badge="Minh hoạ" />
      <div className="px-4 pt-4">
        <div className="flex h-28 items-end gap-2 rounded-[12px] border border-brand-border/70 px-3 pb-3 pt-4" aria-hidden="true">
          {bars.map((h, i) => (
            <span key={i} className="flex-1 rounded-t-[4px] bg-brand/70" style={{ height: `${h}%` }} />
          ))}
        </div>
      </div>
      <ul className="m-4 flex flex-col gap-2">
        {panels.map((p) => (
          <li key={p} className="flex items-center gap-2.5 rounded-[10px] border border-brand-border/70 px-3 py-2.5">
            <BarChart3 size={13} className="shrink-0 text-brand" aria-hidden="true" />
            <span className="min-w-0 flex-1 truncate text-[13px] text-muted-foreground">{p}</span>
          </li>
        ))}
      </ul>
    </div>
  )
}
