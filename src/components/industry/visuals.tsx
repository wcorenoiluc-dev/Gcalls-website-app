import {
  BadgeCheck,
  CalendarClock,
  ClipboardList,
  Headphones,
  PhoneCall,
  ShieldCheck,
  ShoppingBag,
  Users,
} from 'lucide-react'

/**
 * Hero visuals for the six `/nganh/…` pages — one per industry.
 *
 * ---------------------------------------------------------------------------
 * WHY THESE ARE CODE-NATIVE
 * ---------------------------------------------------------------------------
 * The Media Library holds no approved, PII-free capture of an industry
 * workflow, and every product capture that would suit one is either withheld
 * (`piiBlocked`) or burnt-in with a real account tag. Per the media priority
 * order these are therefore option 3: code-native product illustrations built
 * from the design system. They are the single swap point when authentic,
 * approved captures exist.
 *
 * ---------------------------------------------------------------------------
 * RULES EVERY PANEL FOLLOWS
 * ---------------------------------------------------------------------------
 *  - NO PII. Contacts are masked identifiers ("Liên hệ 01", "HS-2481"),
 *    people are role labels ("Tư vấn viên A"). No real name, phone number,
 *    email address, customer logo or account tag appears anywhere.
 *  - NO fabricated outcome. Nothing shows a conversion rate, a saving, an
 *    answer rate, a revenue figure or any number that could be read as a
 *    Gcalls result. Counts that do appear are queue/board states in an
 *    obviously illustrative surface, captioned as sample data.
 *  - NO capability is asserted that the claim guard withholds — no auto
 *    dialer, no number rotation, no brandname, no compliance or certification
 *    badge. `src/data/industries/types.ts` is the authority.
 *  - SIX DIFFERENT SURFACES. A list, a record, a renewal schedule, a pipeline,
 *    an order card and a supervisor board — because the whole point of six
 *    routes is that the operating context differs. They are not one panel
 *    with the industry name swapped.
 *  - Decorative chrome is `aria-hidden`; each panel is labelled by the `alt`
 *    text its page passes to <IndustryHeroVisual>.
 * ---------------------------------------------------------------------------
 */

const PANEL =
  'w-full overflow-hidden rounded-[16px] border border-brand-border bg-white shadow-[0_14px_40px_rgba(103,58,183,0.11)]'

const BAR = 'flex items-center gap-2 bg-brand px-4 py-2.5 text-white'
const BAR_TEXT = 'text-[13px] font-bold tracking-wide'

/** A small state pill. `tone` only changes hue, never meaning. */
function Pill({
  children,
  tone = 'brand',
}: {
  children: string
  tone?: 'brand' | 'amber' | 'green' | 'slate'
}) {
  const tones = {
    brand: 'bg-brand-light text-brand',
    amber: 'bg-amber-50 text-amber-700',
    green: 'bg-emerald-50 text-emerald-700',
    slate: 'bg-slate-100 text-slate-600',
  } as const
  return (
    <span className={`shrink-0 rounded-full px-2.5 py-1 text-[11px] font-bold ${tones[tone]}`}>
      {children}
    </span>
  )
}

function Footnote({ children }: { children: string }) {
  return (
    <p className="border-t border-brand-border/60 px-4 py-3 text-[12px] leading-relaxed text-muted-foreground">
      {children}
    </p>
  )
}

/* ── 1 · Giáo dục — danh sách người quan tâm + lịch gọi lại ──────────────── */

export function EducationVisual() {
  const rows = [
    { id: 'Liên hệ 01', note: 'Quan tâm chương trình buổi tối', state: 'Chờ tư vấn', tone: 'amber' },
    { id: 'Liên hệ 02', note: 'Đã tư vấn · hẹn gọi lại', state: 'Gọi lại T5', tone: 'brand' },
    { id: 'Liên hệ 03', note: 'Đã gửi thông tin học phí', state: 'Đang theo dõi', tone: 'slate' },
  ] as const

  return (
    <div className={PANEL}>
      <div className={BAR}>
        <ClipboardList size={14} aria-hidden="true" />
        <span className={BAR_TEXT}>GCALLS · DANH SÁCH TƯ VẤN TUYỂN SINH</span>
      </div>

      <ul className="flex flex-col gap-2 px-4 py-4">
        {rows.map((row) => (
          <li
            key={row.id}
            className="flex items-center gap-2.5 rounded-[10px] border border-brand-border/70 px-3 py-2.5"
          >
            <span
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[8px] bg-brand-light text-brand"
              aria-hidden="true"
            >
              <PhoneCall size={14} />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[14px] font-bold leading-snug text-foreground">
                {row.id}
              </span>
              <span className="block truncate text-[12px] text-muted-foreground">{row.note}</span>
            </span>
            <Pill tone={row.tone}>{row.state}</Pill>
          </li>
        ))}
      </ul>

      <div className="flex items-center gap-2 border-t border-brand-border/60 px-4 py-3">
        <CalendarClock size={14} className="shrink-0 text-brand" aria-hidden="true" />
        <span className="text-[12px] font-semibold text-foreground">Lịch gọi lại hôm nay</span>
        <span className="ml-auto text-[12px] text-muted-foreground">3 lịch hẹn</span>
      </div>

      <Footnote>Ghi chú tư vấn và lịch sử liên hệ được lưu cùng hồ sơ người học.</Footnote>
    </div>
  )
}

/* ── 2 · Tài chính — hồ sơ khách hàng + cuộc gọi gắn CRM ─────────────────── */

export function FinanceVisual() {
  return (
    <div className={PANEL}>
      <div className={BAR}>
        <ShieldCheck size={14} aria-hidden="true" />
        <span className={BAR_TEXT}>GCALLS · HỒ SƠ KHÁCH HÀNG</span>
      </div>

      <div className="px-4 py-4">
        <div className="flex items-center gap-3 rounded-[10px] bg-brand-light/60 px-3 py-3">
          <span
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white text-[12px] font-extrabold text-brand"
            aria-hidden="true"
          >
            KH
          </span>
          <span className="min-w-0">
            <span className="block text-[14px] font-bold text-foreground">Hồ sơ HS-2481</span>
            <span className="block text-[12px] text-muted-foreground">
              Phụ trách: Chuyên viên A · Quyền xem theo vai trò
            </span>
          </span>
        </div>

        <dl className="mt-3 flex flex-col gap-2">
          {[
            ['Trạng thái xử lý', 'Đang bổ sung hồ sơ'],
            ['Tương tác gần nhất', 'Cuộc gọi ra · đã ghi âm'],
            ['Ghi chú', 'Khách hẹn phản hồi trong tuần'],
          ].map(([k, v]) => (
            <div
              key={k}
              className="flex items-baseline justify-between gap-3 rounded-[10px] border border-brand-border/70 px-3 py-2.5"
            >
              <dt className="shrink-0 text-[12px] text-muted-foreground">{k}</dt>
              <dd className="min-w-0 truncate text-right text-[13px] font-semibold text-foreground">
                {v}
              </dd>
            </div>
          ))}
        </dl>
      </div>

      <Footnote>
        Lịch sử tương tác được đồng bộ về hệ thống quản lý khách hàng theo phạm vi tích hợp.
      </Footnote>
    </div>
  )
}

/* ── 3 · Bảo hiểm — hợp đồng + lịch nhắc phí/tái tục ─────────────────────── */

export function InsuranceVisual() {
  const schedule = [
    { code: 'HĐ-1042', due: 'Nhắc phí · 05 ngày tới', tone: 'amber' },
    { code: 'HĐ-1077', due: 'Tái tục · 21 ngày tới', tone: 'brand' },
    { code: 'HĐ-1105', due: 'Đã chăm sóc trong kỳ', tone: 'green' },
  ] as const

  return (
    <div className={PANEL}>
      <div className={BAR}>
        <CalendarClock size={14} aria-hidden="true" />
        <span className={BAR_TEXT}>GCALLS · LỊCH NHẮC PHÍ & TÁI TỤC</span>
      </div>

      <ul className="flex flex-col gap-2 px-4 py-4">
        {schedule.map((row) => (
          <li
            key={row.code}
            className="flex items-center gap-3 rounded-[10px] border border-brand-border/70 px-3 py-2.5"
          >
            <span className="min-w-0 flex-1">
              <span className="block text-[14px] font-bold leading-snug text-foreground">
                {row.code}
              </span>
              <span className="block truncate text-[12px] text-muted-foreground">
                Tư vấn viên phụ trách: TV-0{schedule.indexOf(row) + 1}
              </span>
            </span>
            <Pill tone={row.tone}>{row.due}</Pill>
          </li>
        ))}
      </ul>

      <div className="flex items-center gap-2 border-t border-brand-border/60 px-4 py-3">
        <PhoneCall size={14} className="shrink-0 text-brand" aria-hidden="true" />
        <span className="text-[12px] text-muted-foreground">
          Cuộc gọi gắn với hồ sơ hợp đồng và người phụ trách.
        </span>
      </div>

      <Footnote>Lịch sử chăm sóc được lưu theo vòng đời hợp đồng.</Footnote>
    </div>
  )
}

/* ── 4 · Bất động sản — pipeline lead theo dự án ─────────────────────────── */

export function RealEstateVisual() {
  const columns = [
    { title: 'Lead mới', items: ['Liên hệ 07', 'Liên hệ 08'] },
    { title: 'Đã liên hệ', items: ['Liên hệ 04'] },
    { title: 'Hẹn gọi lại', items: ['Liên hệ 02'] },
  ]

  return (
    <div className={PANEL}>
      <div className={BAR}>
        <Users size={14} aria-hidden="true" />
        <span className={BAR_TEXT}>GCALLS · PHÂN BỔ LEAD THEO DỰ ÁN</span>
      </div>

      <div className="grid grid-cols-3 gap-2 px-4 py-4">
        {columns.map((col) => (
          <div key={col.title} className="min-w-0 rounded-[10px] bg-brand-light/40 p-2">
            <p className="truncate text-[11px] font-bold uppercase tracking-wide text-brand">
              {col.title}
            </p>
            <ul className="mt-2 flex flex-col gap-1.5">
              {col.items.map((item) => (
                <li
                  key={item}
                  className="truncate rounded-[8px] border border-brand-border/70 bg-white px-2 py-1.5 text-[12px] font-semibold text-foreground"
                >
                  {item}
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>

      <div className="flex items-center gap-2 border-t border-brand-border/60 px-4 py-3">
        <BadgeCheck size={14} className="shrink-0 text-brand" aria-hidden="true" />
        <span className="text-[12px] text-muted-foreground">
          Dự án quan tâm và người phụ trách gắn với từng lead.
        </span>
      </div>

      <Footnote>Ghi chú và lịch sử gọi được lưu để bàn giao giữa các sales.</Footnote>
    </div>
  )
}

/* ── 5 · Thương mại điện tử — đơn hàng + chăm sóc sau bán ────────────────── */

export function EcommerceVisual() {
  return (
    <div className={PANEL}>
      <div className={BAR}>
        <ShoppingBag size={14} aria-hidden="true" />
        <span className={BAR_TEXT}>GCALLS · XÁC NHẬN ĐƠN HÀNG</span>
      </div>

      <div className="px-4 py-4">
        <div className="rounded-[10px] border border-brand-border/70 px-3 py-3">
          <div className="flex items-center justify-between gap-3">
            <span className="text-[14px] font-bold text-foreground">Đơn DH-50912</span>
            <Pill tone="green">Đã xác nhận</Pill>
          </div>
          <p className="mt-1 text-[12px] text-muted-foreground">
            Gọi ra từ dữ liệu đơn hàng · đã ghi âm
          </p>
        </div>

        <ul className="mt-2 flex flex-col gap-2">
          {[
            { label: 'Đơn DH-50918', state: 'Chờ xác nhận', tone: 'amber' as const },
            { label: 'Đơn DH-50877', state: 'Yêu cầu đổi trả', tone: 'brand' as const },
          ].map((row) => (
            <li
              key={row.label}
              className="flex items-center justify-between gap-3 rounded-[10px] border border-brand-border/70 px-3 py-2.5"
            >
              <span className="truncate text-[13px] font-semibold text-foreground">{row.label}</span>
              <Pill tone={row.tone}>{row.state}</Pill>
            </li>
          ))}
        </ul>
      </div>

      <Footnote>
        Lịch sử mua hàng và lịch sử gọi được tra cứu trước khi chăm sóc sau bán.
      </Footnote>
    </div>
  )
}

/* ── 6 · BPO — bảng điều hành nhiều dự án ────────────────────────────────── */

export function BpoVisual() {
  const projects = [
    { name: 'Dự án A', agents: 'Nhóm 6 agent', state: 'Đang nhận cuộc', tone: 'green' },
    { name: 'Dự án B', agents: 'Nhóm 4 agent', state: 'Đang họp', tone: 'amber' },
    { name: 'Dự án C', agents: 'Nhóm 5 agent', state: 'Đang nhận cuộc', tone: 'green' },
  ] as const

  return (
    <div className={PANEL}>
      <div className={BAR}>
        <Headphones size={14} aria-hidden="true" />
        <span className={BAR_TEXT}>GCALLS · GIÁM SÁT THEO DỰ ÁN</span>
      </div>

      <ul className="flex flex-col gap-2 px-4 py-4">
        {projects.map((p) => (
          <li
            key={p.name}
            className="flex items-center gap-3 rounded-[10px] border border-brand-border/70 px-3 py-2.5"
          >
            <span className="min-w-0 flex-1">
              <span className="block text-[14px] font-bold leading-snug text-foreground">
                {p.name}
              </span>
              <span className="block truncate text-[12px] text-muted-foreground">{p.agents}</span>
            </span>
            <Pill tone={p.tone}>{p.state}</Pill>
          </li>
        ))}
      </ul>

      <div className="flex items-center gap-2 border-t border-brand-border/60 px-4 py-3">
        <ClipboardList size={14} className="shrink-0 text-brand" aria-hidden="true" />
        <span className="text-[12px] text-muted-foreground">
          Bộ tiêu chí QA và báo cáo được tách riêng theo từng dự án.
        </span>
      </div>

      <Footnote>Phân luồng cuộc gọi và phân quyền cấu hình theo từng nhóm.</Footnote>
    </div>
  )
}
