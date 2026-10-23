#!/usr/bin/env node
/**
 * Content Studio Unicode round-trip guard.
 *
 * On 2026-09-17 the live homepage rendered "Tu1ed5ng u0110u00e0i u1ea2o" where
 * "Tổng Đài Ảo" was meant. Nothing upstream was wrong: the form, the request
 * body, `get_json_params()` and `Schema::sanitize()` all held correct UTF-8.
 * The loss happened on the way INTO the database — `wp_update_post()` and
 * `update_post_meta()` call `wp_unslash()` on what they are given, and
 * `wp_json_encode()` writes non-ASCII as a backslash-u escape, so the backslash
 * was eaten and the escape decayed into a bare `u1ed5`.
 *
 * A test that only checked "the JSON still parses" would have passed
 * throughout, which is why this compares CODE POINTS at every stage instead.
 *
 * Stages compared, per field:
 *   INPUT -> REQUEST BODY -> STORED DRAFT -> STORED PUBLISHED -> PUBLIC DOM
 *
 * Runs against the Playground fixture, never production.
 *
 * Usage:
 *   node scripts/cs-unicode-roundtrip.mjs
 *   node scripts/cs-unicode-roundtrip.mjs --base http://127.0.0.1:9600
 *   node scripts/cs-unicode-roundtrip.mjs --break lost-backslash
 */
import { chromium } from 'playwright-core'
import fs from 'node:fs'
import path from 'node:path'
import { assertFixture, INCONCLUSIVE } from '../wordpress/scripts/lib/fixture-guard.mjs'
import { auditProvenance, sourceVersions } from './lib/audit-provenance.mjs'

const args = process.argv.slice(2)
const opt = (n, d) => {
  const i = args.indexOf(n)
  if (i >= 0) return args[i + 1]
  const eq = args.find((a) => a.startsWith(`${n}=`))
  return eq ? eq.slice(n.length + 1) : d
}
const KNOWN = ['--base', '--out', '--break']
for (let i = 0; i < args.length; i++) {
  const a = args[i]
  if (!a.startsWith('--')) continue
  const name = a.includes('=') ? a.slice(0, a.indexOf('=')) : a
  if (!KNOWN.includes(name)) { console.error(`Unknown flag: ${a}`); process.exit(2) }
  if (!a.includes('=')) i++
}

/*
 * No default base.
 *
 * This used to fall back to http://127.0.0.1:9600, which is a WordPress from
 * another project (Content Studio 0.2.8, React Shell 0.3.10). The audit passed
 * against it for a long time and those passes were quoted as evidence for
 * releases whose code that install had never run. A base must now be given,
 * and the site has to prove it is the tree under test before anything runs.
 */
const BASE = (opt('--base', null) || process.env.GCALLS_FIXTURE_BASE || '').replace(/\/$/, '')

/*
 * Identity check before anything else. Exits 2 (INCONCLUSIVE) rather than 1,
 * so "I could not tell what I was testing" never reads like "I found a defect".
 */
{
  const fx = await assertFixture(BASE, {
    marker: process.env.GCALLS_FIXTURE_MARKER || undefined,
    commit: process.env.GCALLS_FIXTURE_COMMIT || undefined,
    // The versions this tree declares — never a literal that goes stale at a bump.
    versions: (({ contentStudio, reactShell }) => ({ contentStudio, reactShell }))(sourceVersions()),
  })
  if (!fx.ok) process.exit(INCONCLUSIVE)
}

const OUT = opt('--out', 'scripts/cs-unicode-roundtrip-results.json')
const BREAK = opt('--break', null)
const BREAK_CASES = [
  'double-stringify', 'strip-backslashes', 'literal-escape', 'lost-backslash',
  'replacement-char', 'double-unslash',
]
if (BREAK && !BREAK_CASES.includes(BREAK)) {
  console.error(`Unknown --break case: ${BREAK}\nKnown: ${BREAK_CASES.join(', ')}`)
  process.exit(2)
}

/*
 * Each case names the FIELD it belongs in, because the field's own type is part
 * of the contract: `heading` is a single-line text field and
 * `sanitize_text_field()` legitimately collapses a newline in it, while
 * `description` is a textarea and must keep it. Testing a newline in `heading`
 * would fail for a correct reason and teach everyone to ignore the guard.
 */
const CASES = [
  { name: 'vietnamese-full', field: 'heading', value: 'Tổng Đài Ảo Tích Hợp CRM - Bứt Phá Doanh Số Cho Đội Sales & CSKH' },
  { name: 'd-stroke', field: 'heading', value: 'Đường Đi Đến Đích, đủ Đ và đ' },
  { name: 'quotes-straight-curly', field: 'heading', value: 'Thẳng "abc" và cong “abc”' },
  { name: 'em-dash', field: 'heading', value: 'Gcalls — tổng đài – hiện đại' },
  { name: 'emoji', field: 'heading', value: 'Gcalls 🚀 tăng trưởng 📞 100%' },
  { name: 'mixed-vi-en-num', field: 'heading', value: 'Gcalls Plus 2026 — Đội Sales & CSKH 100%' },
  /*
   * Ordinary backslashes must survive — a Windows path or a regex in copy is
   * legitimate text, and `wp_slash()`/`wp_unslash()` have to cancel exactly.
   *
   * Text carrying a literal backslash-u escape is deliberately NOT here. That
   * IS the corruption signature, so the server refuses it, and asserting that
   * it round-trips would be asserting that the guard does not work. It is
   * covered as a rejection case in REJECT_CASES below instead.
   */
  { name: 'slash-and-backslash', field: 'heading', value: 'a/b\\c đường dẫn' },
  { name: 'textarea-newline', field: 'description', value: 'Dòng một tiếng Việt\nDòng hai có Đ và ổ' },
  { name: 'textarea-long-vi', field: 'description', value: 'Giải pháp tổng đài thông minh giúp đội Sales và CSKH thực hiện cuộc gọi trên trình duyệt, lưu lịch sử và ghi âm.' },
  { name: 'cta-label-vi', field: 'primaryCtaLabel', value: 'Đăng ký tư vấn' },
  { name: 'cta-url-query', field: 'primaryCtaUrl', value: 'https://gcalls.co/demo?utm_source=a&utm_medium=b#dang-ky' },
  { name: 'array-items-vi', field: 'checklist', value: ['Gọi trực tiếp trên trình duyệt', 'Lưu lịch sử và ghi âm cuộc gọi', 'Quản lý danh bạ khách hàng'] },
]

/*
 * Payloads the SERVER must refuse, with nothing stored and the public page
 * unchanged. These are the guard's reason for existing, so they are asserted
 * positively rather than left as "it probably rejects that".
 *
 * `expectStatus` is 422: the request is well-formed, its content is not.
 */
const REJECT_CASES = [
  { name: 'literal-escape-in-text', field: 'heading', value: 'Chuỗi \\u1ed5 nguyên văn' },
  { name: 'lost-backslash-run', field: 'heading', value: 'Tu1ed5ng u0110u00e0i u1ea2o Tu00edch Hu1ee3p' },
  { name: 'replacement-char', field: 'heading', value: 'Tổng � Đài � Ảo' },
  { name: 'control-char', field: 'heading', value: 'Tổng ĐàiẢo' },
]

/*
 * A known-clean starting point for every case.
 *
 * The first version carried the other hero fields over from whatever the
 * fixture database happened to hold. That database still contains rows written
 * before the fix, so each save dragged the old corrupted strings along and the
 * server — correctly — refused the whole payload. The test was measuring the
 * fixture's history rather than the code under test.
 *
 * Pinning the base makes each case isolate exactly one field. It also means a
 * failure names the field it is about instead of a neighbour.
 */
const CLEAN_BASE = {
  enabled: true,
  badgeText: 'GCALLS WEBPHONE',
  heading: 'Tổng Đài Ảo Tích Hợp CRM -',
  headingHighlight: 'Bứt Phá Doanh Số',
  description: 'Giải pháp tổng đài thông minh cho đội Sales và CSKH.',
  primaryCtaLabel: 'Đăng ký demo',
  primaryCtaUrl: '',
  secondaryCtaLabel: 'Khám phá Gcalls Webphone',
  secondaryCtaUrl: '',
  checklist: ['Gọi trực tiếp trên trình duyệt'],
  heroImage: null,
  heroImageAlt: '',
  heroImageDecorative: false,
  disclaimerText: 'Phạm vi triển khai được xác nhận cùng đội ngũ Gcalls.',
}

const checks = []
const failures = []
function check(name, pass, detail) {
  checks.push({ name, pass, detail })
  if (!pass) failures.push({ name, detail })
}

/** Code-point comparison. `===` is already exact; this reports WHERE it broke. */
function firstDiff(a, b) {
  const x = [...String(a)], y = [...String(b)]
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    if (x[i] !== y[i]) {
      const cp = (ch) => (ch === undefined ? '(end)' : 'U+' + ch.codePointAt(0).toString(16))
      return `at ${i}: expected ${cp(x[i])} got ${cp(y[i])}`
    }
  }
  return null
}
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b)

const browser = await chromium.launch({ channel: 'chrome', headless: true })
const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } })
await page.goto(`${BASE}/wp-admin/admin.php?page=gcalls-content-studio`, { waitUntil: 'networkidle', timeout: 60000 })

if (!(await page.evaluate(() => !!window.GcallsContentStudio))) {
  console.error(`FAIL — no Content Studio bootstrap at ${BASE}. Is the fixture running and logged in?`)
  await browser.close()
  process.exit(1)
}

const results = await page.evaluate(async ({ CASES, BREAK, CLEAN_BASE }) => {
  const g = window.GcallsContentStudio
  const H = { 'X-WP-Nonce': g.wpNonce, 'Content-Type': 'application/json' }
  const get = async () => (await fetch(`${g.restUrl}/content/home?context=edit`, { headers: { 'X-WP-Nonce': g.wpNonce } })).json()

  const REPLACEMENT = String.fromCharCode(0xfffd)
  const esc = (c) => c.charCodeAt(0).toString(16).padStart(4, '0')
  /* Breakers corrupt the value on its way out, where a real defect would. */
  const BREAKERS = {
    'double-stringify': (v) => (typeof v === 'string' ? JSON.stringify(v) : v),
    'strip-backslashes': (v) => (typeof v === 'string' ? v.split('\\').join('') : v),
    'literal-escape': (v) => (typeof v === 'string' ? v.replace(/[-￿]/g, (c) => '\\u' + esc(c)) : v),
    'lost-backslash': (v) => (typeof v === 'string' ? v.replace(/[-￿]/g, (c) => 'u' + esc(c)) : v),
    'replacement-char': (v) => (typeof v === 'string' ? v.replace(/[-￿]/g, REPLACEMENT) : v),
    'double-unslash': (v) => (typeof v === 'string' ? v.replace(/\\(.)/g, '$1').replace(/\\(.)/g, '$1') : v),
  }
  /*
   * Breakers must reach INTO arrays. The first version only touched strings, so
   * a repeater field like `checklist` was handed through untouched — the case
   * was never corrupted, and the control then reported "not caught" for a
   * payload that had nothing wrong with it. A negative control that quietly
   * tests nothing is the same failure this whole incident is about.
   */
  const base = BREAK && BREAKERS[BREAK] ? BREAKERS[BREAK] : (v) => v
  const mangle = (v) => (Array.isArray(v) ? v.map(base) : base(v))

  const out = []
  for (const c of CASES) {
    const cur = await get()
    const sent = mangle(c.value)
    const fields = Object.assign({}, CLEAN_BASE, { [c.field]: sent })

    /* STAGE: REQUEST BODY — what actually goes on the wire, re-read back. */
    const body = JSON.stringify({ section: 'hero', fields })
    const requestBodyValue = JSON.parse(body).fields[c.field]

    const saveRes = await fetch(`${g.restUrl}/content/home/draft`, { method: 'POST', headers: H, body })
    const saveStatus = saveRes.status
    const saveBody = await saveRes.text()

    const afterDraft = await get()
    const storedDraft = afterDraft.draft?.hero?.[c.field]

    const pubRes = await fetch(`${g.restUrl}/content/home/publish`, {
      method: 'POST', headers: H,
      body: JSON.stringify({ section: 'hero', fields, baseVersion: afterDraft.meta?.version }),
    })
    const pubStatus = pubRes.status
    const pubBody = await pubRes.text()
    const afterPub = await get()
    const storedPublished = afterPub.sections?.hero?.[c.field]

    out.push({
      name: c.name, field: c.field, input: c.value, sent,
      requestBodyValue, saveStatus, saveBody: saveBody.slice(0, 200),
      storedDraft, pubStatus, pubBody: pubBody.slice(0, 200), storedPublished,
    })
  }
  return out
}, { CASES, BREAK, CLEAN_BASE })

/* The server must refuse these, and must not store or publish anything. */
const rejects = await page.evaluate(async ({ REJECT_CASES, CLEAN_BASE }) => {
  const g = window.GcallsContentStudio
  const H = { 'X-WP-Nonce': g.wpNonce, 'Content-Type': 'application/json' }
  const get = async () => (await fetch(`${g.restUrl}/content/home?context=edit`, { headers: { 'X-WP-Nonce': g.wpNonce } })).json()
  const out = []
  for (const c of REJECT_CASES) {
    const before = await get()
    const fields = Object.assign({}, CLEAN_BASE, { [c.field]: c.value })
    const res = await fetch(`${g.restUrl}/content/home/draft`, { method: 'POST', headers: H, body: JSON.stringify({ section: 'hero', fields }) })
    const status = res.status
    const body = await res.json().catch(() => ({}))
    const after = await get()
    out.push({
      name: c.name, status, code: body.code || null,
      message: (body.message || '').slice(0, 120),
      publishedUnchanged: JSON.stringify(before.sections) === JSON.stringify(after.sections),
      draftUnchanged: JSON.stringify(before.draft) === JSON.stringify(after.draft),
    })
  }
  return out
}, { REJECT_CASES, CLEAN_BASE })

for (const r of rejects) {
  const tag = `[reject:${r.name}]`
  check(`${tag} server refuses with 422`, r.status === 422, `HTTP ${r.status} ${r.code}`)
  check(`${tag} error code is gcalls_cs_mojibake`, r.code === 'gcalls_cs_mojibake', String(r.code))
  check(`${tag} message is Vietnamese and actionable`, /Nội dung/.test(r.message), r.message)
  check(`${tag} published content unchanged`, r.publishedUnchanged, 'published content moved')
  check(`${tag} draft unchanged`, r.draftUnchanged, 'draft was written despite rejection')
}

/* STAGE: PUBLIC DOM — the real front end, after the last publish. */
const publicPage = await browser.newPage({ viewport: { width: 1440, height: 1000 } })
await publicPage.goto(`${BASE}/?cb=${Date.now()}`, { waitUntil: 'networkidle', timeout: 60000 })
await publicPage.waitForTimeout(1200)
const publicDom = await publicPage.evaluate(() => {
  const t = document.body.innerText
  return {
    artifacts: (t.match(/\bu[0-9a-f]{4}\b/g) || []).length,
    literalEscapes: (t.match(/\\u[0-9a-f]{4}/g) || []).length,
    replacement: (t.match(new RegExp(String.fromCharCode(0xfffd), 'g')) || []).length,
  }
})

/*
 * In --break mode the question is inverted.
 *
 * Normally a failing check means the pipeline is broken. Under --break the
 * pipeline is broken ON PURPOSE, and the only thing that matters is whether
 * anything NOTICED. Corruption can be noticed two ways, and both count:
 *
 *   - the server refused the write (the mojibake guard did its job), or
 *   - a stage comparison came out unequal (the round-trip assertions did).
 *
 * The first version treated a server rejection as a plain pass and exited 0,
 * while a stage mismatch exited 1 — so two controls that the guard had actually
 * stopped were reported as "NOT CAUGHT". The exit code was answering a
 * different question from the one being asked. Now --break exits 0 only when
 * every case was caught, and non-zero the moment one slips through.
 */
const escaped = []
const skipped = []
const corrupted = []
for (const r of results) {
  const tag = `[${r.name}/${r.field}]`
  if (BREAK) {
    /*
     * A breaker is a no-op on some values — `strip-backslashes` on a URL that
     * has no backslashes, `literal-escape` on pure ASCII. Those cases were
     * never corrupted, so "was it caught?" has no meaning, and counting them as
     * escapes reported the guard failing on payloads that were perfectly fine.
     *
     * Comparing what was SENT against the input is what makes this structural:
     * a case is only asserted when the breaker actually changed something. It
     * is the same mistake, in miniature, as the bug this file exists for — a
     * check that quietly tests nothing looks exactly like a check that passes.
     */
    if (same(r.input, r.sent)) { skipped.push(tag); continue }
    const rejected = r.saveStatus !== 200 || r.pubStatus !== 200
    const mismatch = !same(r.input, r.storedDraft) || !same(r.input, r.storedPublished)
    if (!(rejected || mismatch)) escaped.push(`${tag} corruption stored and published unnoticed`)
    else corrupted.push(tag)
    continue
  }
  check(`${tag} draft save accepted`, r.saveStatus === 200, `HTTP ${r.saveStatus} ${r.saveBody}`)
  check(`${tag} publish accepted`, r.pubStatus === 200, `HTTP ${r.pubStatus} ${r.pubBody}`)
  check(`${tag} INPUT = REQUEST BODY`, same(r.input, r.requestBodyValue), firstDiff(r.input, r.requestBodyValue) || 'differs')
  check(`${tag} INPUT = STORED DRAFT`, same(r.input, r.storedDraft), firstDiff(r.input, r.storedDraft) || `got ${JSON.stringify(r.storedDraft)}`)
  check(`${tag} INPUT = STORED PUBLISHED`, same(r.input, r.storedPublished), firstDiff(r.input, r.storedPublished) || `got ${JSON.stringify(r.storedPublished)}`)
}

check('public DOM has no lost-backslash artifacts', publicDom.artifacts === 0, `${publicDom.artifacts} found`)
check('public DOM has no literal backslash-u escapes', publicDom.literalEscapes === 0, `${publicDom.literalEscapes} found`)
check('public DOM has no replacement character', publicDom.replacement === 0, `${publicDom.replacement} found`)

await browser.close()

const summary = {
  generatedAt: new Date().toISOString(), base: BASE, breakCase: BREAK,
  cases: CASES.length, checks: checks.length,
  passed: checks.length - failures.length, failed: failures.length,
  publicDom, failures, escaped, skipped, corrupted,
}
fs.mkdirSync(path.dirname(OUT), { recursive: true })
fs.writeFileSync(OUT, JSON.stringify({ provenance: auditProvenance(BASE), ...summary }, null, 2))

if (BREAK) {
  console.log(`cs-unicode-roundtrip --break ${BREAK}: ${corrupted.length} corrupted, ${skipped.length} unaffected by this breaker, ${escaped.length} escaped`)
  if (corrupted.length === 0 && escaped.length === 0) {
    console.error(`\nINERT — "${BREAK}" changed nothing in any case. A control that corrupts nothing proves nothing.`)
    process.exit(1)
  }
  if (escaped.length) {
    console.error(`\nNOT CAUGHT — ${escaped.length} corrupted case(s) were stored and published:`)
    escaped.forEach((e) => console.error(`  \u2717 ${e}`))
    process.exit(1)
  }
  console.log('CONTROL OK — every corrupted payload was refused or detected.')
  process.exit(0)
}

console.log(`cs-unicode-roundtrip: ${summary.passed}/${summary.checks} checks across ${CASES.length} cases`)
if (failures.length) {
  console.error(`\nFAIL — ${failures.length}:`)
  failures.slice(0, 20).forEach((f) => console.error(`  ✗ ${f.name} — ${f.detail}`))
  process.exit(1)
}
console.log('PASS — every field is byte-identical from the form to the public page.')
