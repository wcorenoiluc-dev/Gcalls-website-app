/**
 * Consultation lead — the React Shell half of the Gcalls CRM 0.1.0 contract.
 *
 * Server: wordpress/wp-content/plugins/gcalls-crm/includes/class-rest.php
 * (POST /wp-json/gcalls-crm/v1/leads) and class-leads.php (allowlist, normalizers).
 * `scripts/crm-form-contract.mjs` fails if keys, product values or phone rules
 * drift apart. The server re-validates everything; these checks only make the
 * form helpful before a round trip.
 *
 * Duplicate contract: one `submission_uuid` per deliberate submit. A retry of the
 * same submit (double click, network error) reuses it, so the server answers with
 * the same lead. Editing a field after a failed attempt = a new submit = a new uuid.
 */
import type { MessageKey } from '@/i18n'

/** Stable product keys — the contract with Leads::products(). */
export const INTERESTS = [
  { value: 'gcalls_plus_webphone', label: 'lead.interest.gcalls_plus_webphone' },
  { value: 'qa_qc_center', label: 'lead.interest.qa_qc_center' },
  { value: 'gcalls_cx', label: 'lead.interest.gcalls_cx' },
  { value: 'voicebot_ai', label: 'lead.interest.voicebot_ai' },
  { value: 'crm_erp_integration', label: 'lead.interest.crm_erp_integration' },
  { value: 'helpdesk_integration', label: 'lead.interest.helpdesk_integration' },
  { value: 'pos_integration', label: 'lead.interest.pos_integration' },
  { value: 'international_calling', label: 'lead.interest.international_calling' },
  { value: 'cloud_call_center', label: 'lead.interest.cloud_call_center' },
  { value: 'hotline_1800_1900_voip', label: 'lead.interest.hotline_1800_1900_voip' },
  { value: 'contact_center', label: 'lead.interest.contact_center' },
  { value: 'outsourcing', label: 'lead.interest.outsourcing' },
  { value: 'other', label: 'lead.interest.other' },
] as const satisfies readonly { value: string; label: MessageKey }[]

export type InterestValue = (typeof INTERESTS)[number]['value']

const INTEREST_SET = new Set<string>(INTERESTS.map((i) => i.value))

export function isInterest(v: unknown): v is InterestValue {
  return typeof v === 'string' && INTEREST_SET.has(v)
}

/** CTA `source` (existing LeadSource values) → preselected product. */
export const SOURCE_TO_INTEREST: Readonly<Record<string, InterestValue>> = {
  gcalls_plus: 'gcalls_plus_webphone',
  qa_qc_center: 'qa_qc_center',
  gcalls_cx: 'gcalls_cx',
  voicebot_ai: 'voicebot_ai',
  crm_integration: 'crm_erp_integration',
  helpdesk_integration: 'helpdesk_integration',
  pos_integration: 'pos_integration',
  international: 'international_calling',
}

/**
 * Product and solution routes whose `/lien-he/` CTAs open the shared dialog
 * instead of navigating. `null` = a hub: nothing preselected. Every other route
 * keeps the link to /lien-he/.
 */
export const DIALOG_ROUTES: Readonly<Record<string, InterestValue | null>> = {
  '/san-pham/': null,
  '/giai-phap/': null,
  '/gcalls-plus-webphone/': 'gcalls_plus_webphone',
  '/qc-bot-ai/': 'qa_qc_center',
  '/gcalls-cx/': 'gcalls_cx',
  '/voicebot-ai/': 'voicebot_ai',
  '/tong-dai-tich-hop-crm/': 'crm_erp_integration',
  '/tong-dai-tich-hop-helpdesk/': 'helpdesk_integration',
  '/tong-dai-tich-hop-pos/': 'pos_integration',
  '/tong-dai-quoc-te/': 'international_calling',
}

/** Mirrors Leads::CAPS. */
export const CAPS = { full_name: 120, company: 160, job_title: 120, email: 254, phone: 32, message: 2000 } as const

export interface ConsultationValues {
  full_name: string
  email: string
  phone: string
  company: string
  job_title: string
  interest_product: InterestValue | ''
  message: string
  consent: boolean
  /** Honeypot — must stay empty. */
  website: string
}

export type FieldKey = 'full_name' | 'email' | 'phone' | 'company' | 'job_title' | 'interest_product' | 'message' | 'consent'
export type FieldErrorCode = 'required' | 'invalid' | 'too_long'
export type FieldErrors = Partial<Record<FieldKey, FieldErrorCode>>

export const FIELD_ORDER: readonly FieldKey[] = ['full_name', 'email', 'phone', 'company', 'job_title', 'interest_product', 'message', 'consent']

export interface NormalizedPhone {
  e164: string
  display: string
  kind: 'mobile' | 'landline' | 'international' | ''
}

const NONE: NormalizedPhone = { e164: '', display: '', kind: '' }

/** Mirror of Leads::normalize_phone(). */
export function normalizePhone(input: string): NormalizedPhone {
  const raw = input.trim()
  if (raw === '' || raw.length > CAPS.phone || !/^[\s(]*\+?[\d\s.\-()]+$/.test(raw)) return NONE

  const plus = raw.replace(/^[\s(]+/, '').startsWith('+')
  const digits = raw.replace(/\D+/g, '')

  let nsn: string | null = null
  if (plus && digits.startsWith('84')) nsn = digits.slice(2)
  else if (!plus && digits.startsWith('84') && (digits.length === 11 || digits.length === 12)) nsn = digits.slice(2)
  else if (!plus && digits.startsWith('0')) nsn = digits.slice(1)

  if (nsn !== null) {
    if (nsn.startsWith('0') && (plus || digits.startsWith('84'))) nsn = nsn.slice(1)

    if (/^[35789]\d{8}$/.test(nsn)) {
      const local = `0${nsn}`
      return { e164: `+84${nsn}`, display: `${local.slice(0, 4)} ${local.slice(4, 7)} ${local.slice(7)}`, kind: 'mobile' }
    }
    if (/^2\d{9}$/.test(nsn)) {
      const local = `0${nsn}`
      const area = ['024', '028'].includes(local.slice(0, 3)) ? 3 : 4
      const rest = local.slice(area)
      return { e164: `+84${nsn}`, display: `${local.slice(0, area)} ${rest.slice(0, 4)} ${rest.slice(4)}`, kind: 'landline' }
    }
    return NONE
  }

  if (plus && /^[1-9]\d{7,14}$/.test(digits)) return { e164: `+${digits}`, display: `+${digits}`, kind: 'international' }
  return NONE
}

const collapse = (v: string) => v.replace(/\s+/gu, ' ').trim()

/** Mirror of Leads::normalize_email() + WordPress is_email(). */
export function normalizeEmail(input: string): string {
  const v = input.replace(/^[ \t]+|[ \t]+$/g, '')
  // eslint-disable-next-line no-control-regex
  if (v === '' || v.length > CAPS.email || /[\x00-\x20\x7F‎‏‪-‮⁦-⁩]/u.test(v)) return ''
  const at = v.lastIndexOf('@')
  if (at < 0) return ''
  const email = `${v.slice(0, at)}@${v.slice(at + 1).toLowerCase()}`
  if (email.length < 6 || email.indexOf('@', 1) < 0) return ''
  const first = email.indexOf('@')
  const local = email.slice(0, first)
  const domain = email.slice(first + 1)
  if (!/^[a-zA-Z0-9!#$%&'*+/=?^_`{|}~.-]+$/.test(local)) return ''
  if (/\.{2,}/.test(domain) || /^[.\s]|[.\s]$/.test(domain)) return ''
  const subs = domain.split('.')
  if (subs.length < 2) return ''
  for (const sub of subs) {
    if (/^[\s-]|[\s-]$/.test(sub) || !/^[a-z0-9-]+$/i.test(sub)) return ''
  }
  return email
}

/** Mirror of Leads::parse() validation (server is the authority). */
export function validateConsultation(v: ConsultationValues): FieldErrors {
  const e: FieldErrors = {}
  const name = collapse(v.full_name)
  if (name === '') e.full_name = 'required'
  else if (name.length > CAPS.full_name || !/\p{L}/u.test(name)) e.full_name = 'invalid'

  if (v.email.trim() === '') e.email = 'required'
  else if (normalizeEmail(v.email) === '') e.email = 'invalid'

  if (v.phone.trim() === '') e.phone = 'required'
  else if (normalizePhone(v.phone).e164 === '') e.phone = 'invalid'

  if (collapse(v.company).length > CAPS.company) e.company = 'too_long'
  if (collapse(v.job_title).length > CAPS.job_title) e.job_title = 'too_long'
  if (v.message.trim().length > CAPS.message) e.message = 'too_long'

  if (v.interest_product === '') e.interest_product = 'required'
  else if (!isInterest(v.interest_product)) e.interest_product = 'invalid'

  if (v.consent !== true) e.consent = 'required'
  return e
}

/* --------------------------------------------------------- availability */

/**
 * Printed by the Gcalls CRM plugin in <head> (Rest::print_form_config). Absent
 * (plugin inactive) or `enabled: false` = no form, only the honest notice.
 */
export interface CrmFormConfig {
  enabled: boolean
  endpoint: string
  privacyUrl: string
  thankYouUrl: string | null
}

declare global {
  interface Window {
    gcallsCrmForm?: Partial<CrmFormConfig>
  }
}

export function readFormConfig(w: Pick<Window, 'gcallsCrmForm'> | undefined = typeof window !== 'undefined' ? window : undefined): CrmFormConfig {
  const c = w?.gcallsCrmForm
  const sameOrigin = (u: unknown): string | null => {
    if (typeof u !== 'string' || u === '') return null
    try {
      const url = new URL(u, location.href)
      return url.origin === location.origin ? url.pathname : null
    } catch {
      return null
    }
  }
  const endpoint = sameOrigin(c?.endpoint)
  const privacyUrl = sameOrigin(c?.privacyUrl)
  return {
    enabled: c?.enabled === true && !!endpoint && !!privacyUrl,
    endpoint: endpoint ?? '',
    privacyUrl: privacyUrl ?? '/chinh-sach-bao-mat/',
    thankYouUrl: sameOrigin(c?.thankYouUrl),
  }
}

/* ---------------------------------------------------------- attribution */

const CLICK_KEYS = ['gclid', 'fbclid'] as const
const UTM_KEYS = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term'] as const
const KEEP = new Set<string>([...UTM_KEYS, ...CLICK_KEYS])
const FIRST = 'gcalls.crm.ft'
const LAST = 'gcalls.crm.lt'

type Utm = Partial<Record<(typeof UTM_KEYS)[number], string>>
interface Touch {
  landing: string
  referrer: string
  at: string
  utm: Utm
  gclid?: string
  fbclid?: string
}

/** Same rule as the CRM's Leads::attr_value(): a value that looks like an email or phone is dropped. */
const PII_LIKE = /@|\+?\d[\d\s.-]{8,}\d/

/** URL without anything but UTM/click-id params (no email/phone/other query ever leaves the page). */
export function cleanUrl(href: string): string {
  try {
    const u = new URL(href)
    const q = new URLSearchParams()
    for (const [k, v] of u.searchParams) if (KEEP.has(k) && v && !PII_LIKE.test(v)) q.set(k, v.slice(0, 200))
    const s = q.toString()
    return `${u.origin}${u.pathname}${s ? `?${s}` : ''}`.slice(0, 500)
  } catch {
    return ''
  }
}

/** External referrer only, path kept, query dropped. */
function cleanReferrer(ref: string): string {
  try {
    const u = new URL(ref)
    return u.origin === location.origin ? '' : `${u.origin}${u.pathname}`.slice(0, 500)
  } catch {
    return ''
  }
}

function touchFrom(href: string, referrer: string): Touch {
  const u = new URL(href)
  const utm: Utm = {}
  for (const k of UTM_KEYS) {
    const v = u.searchParams.get(k)
    if (v && !PII_LIKE.test(v)) utm[k] = v.slice(0, 200)
  }
  const t: Touch = { landing: cleanUrl(href), referrer: cleanReferrer(referrer), at: new Date().toISOString(), utm }
  for (const k of CLICK_KEYS) {
    const v = u.searchParams.get(k)
    if (v && !PII_LIKE.test(v)) t[k] = v.slice(0, 200)
  }
  return t
}

const hasCampaign = (t: Touch) => Object.keys(t.utm).length > 0 || !!t.gclid || !!t.fbclid

function read(store: Storage, key: string): Touch | null {
  try {
    const v = JSON.parse(store.getItem(key) ?? 'null') as Touch | null
    return v && typeof v.landing === 'string' ? v : null
  } catch {
    return null
  }
}

/**
 * Called once per page load. First touch: the first landing ever seen in this
 * browser (localStorage). Last touch: the latest landing that carried a campaign
 * or an external referrer (sessionStorage), else the first landing of this tab.
 * Best effort: blocked storage just means the server classifies from what it gets.
 */
export function captureTouch(href: string = location.href, referrer: string = document.referrer): void {
  try {
    const t = touchFrom(href, referrer)
    if (!read(localStorage, FIRST)) localStorage.setItem(FIRST, JSON.stringify(t))
    if (!read(sessionStorage, LAST) || hasCampaign(t) || t.referrer) sessionStorage.setItem(LAST, JSON.stringify(t))
  } catch {
    /* storage blocked */
  }
}

export interface CtaContext {
  ctaId?: string
  ctaLocation?: string
}

export function buildAttribution(cta: CtaContext): Record<string, unknown> {
  let first: Touch | null = null
  let last: Touch | null = null
  try {
    first = read(localStorage, FIRST)
    last = read(sessionStorage, LAST)
  } catch {
    /* storage blocked */
  }
  const now = touchFrom(location.href, document.referrer)
  const lt = hasCampaign(now) ? now : (last ?? now)
  const ft = first ?? lt
  const out: Record<string, unknown> = {
    first_landing_page: ft.landing,
    first_referrer: ft.referrer,
    first_touch_at: ft.at,
    first_utm: ft.utm,
    form_page_url: cleanUrl(location.href),
    form_page_title: document.title.slice(0, 200),
    referrer_url: lt.referrer,
    ...lt.utm,
    gclid: lt.gclid ?? '',
    fbclid: lt.fbclid ?? '',
    device_type: window.matchMedia?.('(max-width: 767px)').matches ? 'mobile' : window.matchMedia?.('(max-width: 1023px)').matches ? 'tablet' : 'desktop',
  }
  if (cta.ctaId) out.cta_id = cta.ctaId.slice(0, 120)
  if (cta.ctaLocation) out.cta_location = cta.ctaLocation.slice(0, 120)
  return out
}

/* --------------------------------------------------------------- submit */

export function newSubmissionUuid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID()
  const b = crypto.getRandomValues(new Uint8Array(16))
  b[6] = (b[6] & 0x0f) | 0x40
  b[8] = (b[8] & 0x3f) | 0x80
  const h = [...b].map((x) => x.toString(16).padStart(2, '0')).join('')
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`
}

/** Exactly Leads::ALLOWED_KEYS — any other key is a 400 unknown_field. */
export const PAYLOAD_KEYS = ['submission_uuid', 'full_name', 'phone', 'email', 'company', 'job_title', 'interested_products', 'message', 'consent', 'website', 'form_opened_at', 'attribution'] as const

export function buildPayload(values: ConsultationValues, ctx: { submissionUuid: string; formOpenedAt: number; attribution: Record<string, unknown> }): Record<string, unknown> {
  return {
    submission_uuid: ctx.submissionUuid,
    full_name: collapse(values.full_name),
    phone: values.phone.trim(),
    email: values.email.replace(/^[ \t]+|[ \t]+$/g, ''),
    company: collapse(values.company),
    job_title: collapse(values.job_title),
    interested_products: values.interest_product ? [values.interest_product] : [],
    message: values.message.trim(),
    consent: values.consent === true,
    website: values.website,
    form_opened_at: ctx.formOpenedAt,
    attribution: ctx.attribution,
  }
}

export type SubmitOutcome =
  | { kind: 'success'; leadCode: string; redirect: string | null }
  | { kind: 'validation'; fieldErrors: FieldErrors }
  | { kind: 'not_enabled' }
  | { kind: 'network' }
  | { kind: 'server' }

const TIMEOUT_MS = 20_000
const FIELD_SET = new Set<string>(FIELD_ORDER)
const CODE_SET = new Set<string>(['required', 'invalid', 'too_long'])

/** Success ONLY on 2xx + ok:true, which the server sends after the lead row is committed. */
export async function submitConsultation(endpoint: string, payload: Record<string, unknown>, fetchImpl: typeof fetch = fetch): Promise<SubmitOutcome> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS)
  try {
    const res = await fetchImpl(endpoint, {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: controller.signal,
    })
    const body = (await res.json().catch(() => null)) as { ok?: boolean; code?: string; lead_code?: string; redirect?: string; fields?: Record<string, string> } | null
    if (res.status >= 200 && res.status < 300 && body?.ok === true && typeof body.lead_code === 'string') {
      return { kind: 'success', leadCode: body.lead_code, redirect: typeof body.redirect === 'string' ? body.redirect : null }
    }
    if (res.status === 400 && body?.code === 'validation' && body.fields) {
      const fe: FieldErrors = {}
      for (const [k, v] of Object.entries(body.fields)) {
        const key = k === 'interested_products' ? 'interest_product' : k
        if (FIELD_SET.has(key)) fe[key as FieldKey] = (CODE_SET.has(v) ? v : 'invalid') as FieldErrorCode
      }
      return Object.keys(fe).length ? { kind: 'validation', fieldErrors: fe } : { kind: 'server' }
    }
    if (res.status === 503 && (body?.code === 'form_disabled' || body?.code === 'privacy_policy_missing')) return { kind: 'not_enabled' }
    return { kind: 'server' }
  } catch {
    return { kind: 'network' }
  } finally {
    clearTimeout(timer)
  }
}
