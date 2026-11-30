import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { AlertCircle, CheckCircle2, Loader2, MessageCircle, Phone } from 'lucide-react'
import { useT, type MessageKey } from '@/i18n'
import { CONTACT } from '@/config/navigation'
import {
  FIELD_ORDER,
  INTERESTS,
  CAPS,
  buildAttribution,
  buildPayload,
  cleanUrl,
  newSubmissionUuid,
  normalizePhone,
  readFormConfig,
  submitConsultation,
  validateConsultation,
  type ConsultationValues,
  type CrmFormConfig,
  type CtaContext,
  type FieldErrors,
  type FieldKey,
  type InterestValue,
  type SubmitOutcome,
} from '@/lib/leads/consultation'

/**
 * The consultation form (Shell 0.4.10, Gcalls CRM 0.1.0). One component for
 * `/lien-he/` and the product/solution dialog.
 *
 *  - Availability comes from `window.gcallsCrmForm` (printed by the CRM plugin).
 *    While the public form is off, or the plugin is absent, NO form renders:
 *    only an honest notice with the hotline and Messenger.
 *  - Success only after the server confirms the lead row is stored; then the
 *    visitor goes to /cam-on-dang-ky/ (when enabled) — nothing personal in the URL.
 *  - Double submit is blocked by an in-flight ref and a disabled fieldset; the
 *    submission_uuid survives a failed attempt (a retry is a replay, never a
 *    duplicate) and is renewed after any edit.
 *  - Nothing typed is logged, put in the URL, or pushed to analytics.
 */

type Phase = 'idle' | 'submitting' | 'success' | 'error'

const EMPTY: ConsultationValues = { full_name: '', email: '', phone: '', company: '', job_title: '', interest_product: '', message: '', consent: false, website: '' }

export interface ConsultationFormProps {
  placement: 'contact_page' | 'product_dialog'
  initialInterest?: InterestValue
  cta?: CtaContext
  /** Id of an external heading that labels the form (dialog). */
  labelledBy?: string
  /** Hide the built-in heading (the dialog renders its own). */
  hideHeading?: boolean
  config?: CrmFormConfig
  fetchImpl?: typeof fetch
  /** Test seam for the thank-you navigation. */
  navigate?: (url: string) => void
}

const errorKey = (field: FieldKey, code: string): MessageKey => `lead.error.${field}.${code}` as MessageKey

export function ConsultationForm({ placement, initialInterest, cta, labelledBy, hideHeading = false, config: given, fetchImpl, navigate }: ConsultationFormProps) {
  const t = useT()
  const uid = useId()
  const id = (k: string) => `${uid}-${k}`

  const [values, setValues] = useState<ConsultationValues>({ ...EMPTY, interest_product: initialInterest ?? '' })
  const [errors, setErrors] = useState<FieldErrors>({})
  const [phase, setPhase] = useState<Phase>('idle')
  const [outcome, setOutcome] = useState<SubmitOutcome | null>(null)
  const [announce, setAnnounce] = useState('')
  const [config, setConfig] = useState<CrmFormConfig>(() => given ?? readFormConfig())

  const uuidRef = useRef<string | null>(null)
  const openedAt = useRef(Date.now())
  const inflight = useRef(false)
  const successRef = useRef<HTMLHeadingElement>(null)
  const alertRef = useRef<HTMLDivElement>(null)
  const fieldRefs = useRef<Partial<Record<FieldKey, HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement | null>>>({})

  useEffect(() => {
    if (initialInterest) setValues((v) => (v.interest_product === '' ? { ...v, interest_product: initialInterest } : v))
  }, [initialInterest])

  useEffect(() => {
    if (phase === 'success') successRef.current?.focus()
    if (phase === 'error') alertRef.current?.focus()
  }, [phase])

  const update = <K extends keyof ConsultationValues>(key: K, value: ConsultationValues[K]) => {
    setValues((v) => ({ ...v, [key]: value }))
    uuidRef.current = null // edited → a new submission
    if (key !== 'website' && errors[key as FieldKey]) setErrors((e) => ({ ...e, [key]: undefined }))
  }

  // Focus is applied after render: on a server 422 the fieldset is still
  // disabled from submitting when the response arrives, and a disabled control
  // silently refuses focus.
  const focusNext = useRef<FieldKey | null>(null)
  const showFieldErrors = (fe: FieldErrors) => {
    setErrors(fe)
    setAnnounce(t('lead.error.summary'))
    focusNext.current = FIELD_ORDER.find((k) => fe[k]) ?? null
  }

  useEffect(() => {
    if (phase === 'submitting' || !focusNext.current) return
    fieldRefs.current[focusNext.current]?.focus()
    focusNext.current = null
  }, [errors, phase])

  async function onSubmit(event: FormEvent) {
    event.preventDefault()
    if (inflight.current || !config.enabled || phase === 'success') return

    setAnnounce('')
    const fe = validateConsultation(values)
    if (Object.keys(fe).length) {
      setPhase('idle')
      showFieldErrors(fe)
      return
    }

    inflight.current = true
    uuidRef.current ??= newSubmissionUuid()
    setErrors({})
    setOutcome(null)
    setPhase('submitting')

    const payload = buildPayload(values, {
      submissionUuid: uuidRef.current,
      formOpenedAt: openedAt.current,
      attribution: buildAttribution({ ctaId: cta?.ctaId, ctaLocation: cta?.ctaLocation ?? placement }),
    })
    const result = await submitConsultation(config.endpoint, payload, fetchImpl)
    inflight.current = false
    setOutcome(result)

    switch (result.kind) {
      case 'success':
        uuidRef.current = null
        if (config.thankYouUrl) {
          setPhase('success')
          // The thank-you page's referrer is this URL. Reduce it first to the path plus
          // UTM/click ids (cleanUrl), so analytics on the next page never receives any
          // other query value the visitor arrived with.
          try {
            const clean = cleanUrl(window.location.href)
            if (clean && clean !== window.location.href) window.history.replaceState(window.history.state, '', clean)
          } catch {
            /* best effort */
          }
          ;(navigate ?? ((u: string) => window.location.assign(u)))(config.thankYouUrl)
          return
        }
        setPhase('success')
        return
      case 'validation':
        setPhase('idle')
        showFieldErrors(result.fieldErrors)
        return
      case 'not_enabled':
        setConfig((c) => ({ ...c, enabled: false }))
        setPhase('idle')
        return
      default:
        // Keep the uuid: if the first attempt landed, the retry is a replay, not a duplicate.
        setPhase('error')
    }
  }

  const alternatives = (
    <div className="mt-3 flex flex-wrap gap-2">
      <a href={CONTACT.phoneHref} className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-[#d6cfe6] bg-white px-4 text-sm font-semibold text-[#4c1d95] hover:bg-[#f6f3fc] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#673ab7]">
        <Phone size={16} aria-hidden="true" /> {t('lead.alt.call')}
      </a>
      <a href={CONTACT.messengerHref} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-[#d6cfe6] bg-white px-4 text-sm font-semibold text-[#4c1d95] hover:bg-[#f6f3fc] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#673ab7]">
        <MessageCircle size={16} aria-hidden="true" /> {t('lead.alt.messenger')}
      </a>
    </div>
  )

  const shell = (children: ReactNode, state: string) => (
    <div className="rounded-2xl border border-[#e7e1f3] bg-white p-5 sm:p-7" data-lead-form="" data-lead-state={state}>
      {!hideHeading && (
        <div className="mb-4">
          <h2 className="text-xl font-extrabold text-foreground">{t('lead.title')}</h2>
        </div>
      )}
      {children}
    </div>
  )

  if (!config.enabled) {
    return shell(
      <div role="status" className="rounded-xl bg-[#f6f3fc] p-4 text-base text-foreground" data-lead-notice="disabled">
        {t('lead.state.disabled')}
        {alternatives}
      </div>,
      'disabled',
    )
  }

  if (phase === 'success' && outcome?.kind === 'success') {
    return (
      <div role="status" className="rounded-2xl border border-[#b7e4c7] bg-[#f0faf3] p-6" data-lead-form="" data-lead-state="success">
        <h2 ref={successRef} tabIndex={-1} className="flex items-center gap-2 text-lg font-extrabold text-foreground focus:outline-none">
          <CheckCircle2 size={22} className="shrink-0 text-[#15803d]" aria-hidden="true" />
          {t('lead.success.title')}
        </h2>
        <p className="mt-2 text-base text-foreground">{t('lead.success.body')}</p>
        <p className="mt-3 text-sm text-muted-foreground">
          {t('lead.success.reference')}: <span className="font-mono font-semibold text-foreground" data-lead-code="">{outcome.leadCode}</span>
        </p>
      </div>
    )
  }

  const submitting = phase === 'submitting'

  const globalMessage: MessageKey | null =
    phase !== 'error' || !outcome
      ? null
      : outcome.kind === 'network'
        ? 'lead.state.network'
        : 'lead.state.server'

  const describedBy = (field: FieldKey, hint?: string) =>
    [hint, errors[field] ? id(`${field}-error`) : undefined].filter(Boolean).join(' ') || undefined

  const inputCls = (field: FieldKey) =>
    'block w-full min-h-12 rounded-xl border bg-white px-4 text-base text-foreground placeholder:text-muted-foreground ' +
    'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#673ab7] ' +
    (errors[field] ? 'border-[#b42318]' : 'border-[#d6cfe6]')

  const fieldError = (field: FieldKey) =>
    errors[field] ? (
      <p id={id(`${field}-error`)} className="mt-1.5 flex items-start gap-1.5 text-sm font-medium text-[#b42318]">
        <AlertCircle size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
        {t(errorKey(field, errors[field]!))}
      </p>
    ) : null

  const requiredMark = <span aria-hidden="true" className="text-[#b42318]">*</span>

  const privacyLink = (
    <a href={config.privacyUrl} target="_blank" rel="noopener" className="font-semibold text-[#4c1d95] underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#673ab7]">
      {t('lead.consent.link')}
    </a>
  )
  const consentLabel = (
    <>
      {t('lead.consent.before')}
      {privacyLink}
      {t('lead.consent.after')}
    </>
  )

  return (
    <form
      noValidate
      onSubmit={onSubmit}
      aria-labelledby={labelledBy ?? (hideHeading ? undefined : id('title'))}
      aria-busy={submitting || undefined}
      className="relative rounded-2xl border border-[#e7e1f3] bg-white p-5 sm:p-7"
      data-lead-form=""
      data-lead-state={phase === 'error' && outcome ? outcome.kind : phase}
    >
      {!hideHeading && (
        <div className="mb-5">
          <h2 id={id('title')} className="text-xl font-extrabold text-foreground">{t('lead.title')}</h2>
          <p className="mt-1.5 text-base text-muted-foreground">{t('lead.intro')}</p>
        </div>
      )}

      <p aria-live="polite" className="sr-only" data-lead-announce="">{announce}</p>

      {globalMessage && (
        <div ref={alertRef} tabIndex={-1} role="alert" className="mb-5 rounded-xl border border-[#f5c2c0] bg-[#fef3f2] p-4 text-base text-[#7a271a] focus:outline-none">
          <p className="flex items-start gap-2">
            <AlertCircle size={18} className="mt-0.5 shrink-0" aria-hidden="true" />
            {t(globalMessage)}
          </p>
          {alternatives}
        </div>
      )}

      <fieldset disabled={submitting} className="m-0 min-w-0 border-0 p-0">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <label htmlFor={id('full_name')} className="mb-1.5 block text-sm font-semibold text-foreground">
              {t('lead.field.full_name')} {requiredMark}
            </label>
            <input
              ref={(el) => { fieldRefs.current.full_name = el }}
              id={id('full_name')}
              name="full_name"
              type="text"
              autoComplete="name"
              maxLength={CAPS.full_name}
              required
              aria-required="true"
              aria-invalid={errors.full_name ? true : undefined}
              aria-describedby={describedBy('full_name')}
              value={values.full_name}
              onChange={(e) => update('full_name', e.target.value)}
              className={inputCls('full_name')}
            />
            {fieldError('full_name')}
          </div>

          <div>
            <label htmlFor={id('email')} className="mb-1.5 block text-sm font-semibold text-foreground">
              {t('lead.field.email')} {requiredMark}
            </label>
            <input
              ref={(el) => { fieldRefs.current.email = el }}
              id={id('email')}
              name="email"
              type="email"
              inputMode="email"
              autoComplete="email"
              autoCapitalize="none"
              spellCheck={false}
              maxLength={254}
              required
              aria-required="true"
              aria-invalid={errors.email ? true : undefined}
              aria-describedby={describedBy('email')}
              value={values.email}
              onChange={(e) => update('email', e.target.value)}
              className={inputCls('email')}
            />
            {fieldError('email')}
          </div>

          <div>
            <label htmlFor={id('phone')} className="mb-1.5 block text-sm font-semibold text-foreground">
              {t('lead.field.phone')} {requiredMark}
            </label>
            <input
              ref={(el) => { fieldRefs.current.phone = el }}
              id={id('phone')}
              name="phone"
              type="tel"
              inputMode="tel"
              autoComplete="tel"
              maxLength={32}
              required
              aria-required="true"
              aria-invalid={errors.phone ? true : undefined}
              aria-describedby={describedBy('phone', id('phone-hint'))}
              value={values.phone}
              onChange={(e) => update('phone', e.target.value)}
              onBlur={() => {
                const n = normalizePhone(values.phone)
                if (n.display && n.display !== values.phone) setValues((v) => ({ ...v, phone: n.display }))
              }}
              className={inputCls('phone')}
            />
            <p id={id('phone-hint')} className="mt-1.5 text-sm text-muted-foreground">{t('lead.field.phoneHint')}</p>
            {fieldError('phone')}
          </div>

          <div>
            <label htmlFor={id('company')} className="mb-1.5 block text-sm font-semibold text-foreground">
              {t('lead.field.company')} <span className="font-normal text-muted-foreground">{t('lead.field.optional')}</span>
            </label>
            <input
              ref={(el) => { fieldRefs.current.company = el }}
              id={id('company')}
              name="company"
              type="text"
              autoComplete="organization"
              maxLength={CAPS.company}
              aria-invalid={errors.company ? true : undefined}
              aria-describedby={describedBy('company')}
              value={values.company}
              onChange={(e) => update('company', e.target.value)}
              className={inputCls('company')}
            />
            {fieldError('company')}
          </div>

          <div>
            <label htmlFor={id('job_title')} className="mb-1.5 block text-sm font-semibold text-foreground">
              {t('lead.field.job_title')} <span className="font-normal text-muted-foreground">{t('lead.field.optional')}</span>
            </label>
            <input
              ref={(el) => { fieldRefs.current.job_title = el }}
              id={id('job_title')}
              name="job_title"
              type="text"
              autoComplete="organization-title"
              maxLength={CAPS.job_title}
              aria-invalid={errors.job_title ? true : undefined}
              aria-describedby={describedBy('job_title')}
              value={values.job_title}
              onChange={(e) => update('job_title', e.target.value)}
              className={inputCls('job_title')}
            />
            {fieldError('job_title')}
          </div>

          <div className="sm:col-span-2">
            <label htmlFor={id('interest_product')} className="mb-1.5 block text-sm font-semibold text-foreground">
              {t('lead.field.interest_product')} {requiredMark}
            </label>
            <select
              ref={(el) => { fieldRefs.current.interest_product = el }}
              id={id('interest_product')}
              name="interest_product"
              required
              aria-required="true"
              aria-invalid={errors.interest_product ? true : undefined}
              aria-describedby={describedBy('interest_product')}
              value={values.interest_product}
              onChange={(e) => update('interest_product', e.target.value as InterestValue | '')}
              className={inputCls('interest_product')}
            >
              <option value="">{t('lead.field.interest_productPlaceholder')}</option>
              {INTERESTS.map((i) => (
                <option key={i.value} value={i.value}>{t(i.label)}</option>
              ))}
            </select>
            {fieldError('interest_product')}
          </div>

          <div className="sm:col-span-2">
            <label htmlFor={id('message')} className="mb-1.5 block text-sm font-semibold text-foreground">
              {t('lead.field.message')} <span className="font-normal text-muted-foreground">{t('lead.field.optional')}</span>
            </label>
            <textarea
              ref={(el) => { fieldRefs.current.message = el }}
              id={id('message')}
              name="message"
              rows={4}
              maxLength={CAPS.message}
              aria-invalid={errors.message ? true : undefined}
              aria-describedby={describedBy('message')}
              value={values.message}
              onChange={(e) => update('message', e.target.value)}
              className={inputCls('message') + ' py-3'}
            />
            {fieldError('message')}
          </div>

          <div className="sm:col-span-2">
            <div className="flex min-h-11 items-start gap-3">
              <input
                ref={(el) => { fieldRefs.current.consent = el }}
                id={id('consent')}
                name="consent"
                type="checkbox"
                required
                aria-required="true"
                aria-invalid={errors.consent ? true : undefined}
                aria-describedby={describedBy('consent')}
                checked={values.consent}
                onChange={(e) => update('consent', e.target.checked)}
                className="mt-0.5 h-6 w-6 shrink-0 accent-[#673ab7] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#673ab7]"
              />
              <label htmlFor={id('consent')} className="py-0.5 text-sm text-foreground">
                {consentLabel} {requiredMark}
              </label>
            </div>
            {fieldError('consent')}
          </div>
        </div>

        {/* Honeypot: off-screen, out of the tab order and the accessibility tree. */}
        <div aria-hidden="true" className="absolute -left-[10000px] top-auto h-px w-px overflow-hidden">
          <label htmlFor={id('website')}>{t('lead.honeypot')}</label>
          <input
            id={id('website')}
            name="website"
            type="text"
            tabIndex={-1}
            autoComplete="off"
            value={values.website}
            onChange={(e) => update('website', e.target.value)}
          />
        </div>

        <button
          type="submit"
          className="mt-6 inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#673ab7] px-6 text-base font-semibold text-white hover:bg-[#5b2fa6] disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#673ab7] sm:w-auto"
          data-gcalls-button=""
          data-variant="primary"
        >
          {submitting && <Loader2 size={18} className="motion-safe:animate-spin" aria-hidden="true" />}
          {submitting ? t('lead.submitting') : t('lead.submit')}
        </button>
      </fieldset>
    </form>
  )
}
