#!/usr/bin/env node
/**
 * The composite editor UI, measured in the real Content Studio.
 *
 * The claims P2 makes about this UI are DOM claims — "removed from the DOM and
 * the tab order", not "hidden" — so they are measured on a rendered editor
 * against a real fixture, never inferred from the source. A previous release
 * shipped a button it believed it had hidden because WordPress core CSS
 * outranked `[hidden]`; the lesson is that visibility is not a property of the
 * code that wrote it.
 *
 * Usage:
 *   node scripts/content-studio-composite-ui.mjs --base=http://127.0.0.1:9777
 *   node scripts/content-studio-composite-ui.mjs --base=... --break=<case>
 */
import fs from 'node:fs'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { chromium } from 'playwright-core'

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..')
const arg = (name, fallback = null) => {
  const hit = process.argv.slice(2).find((a) => a === `--${name}` || a.startsWith(`--${name}=`))
  if (hit === undefined) return fallback
  const eq = hit.indexOf('=')
  return eq === -1 ? true : hit.slice(eq + 1)
}
const BASE = arg('base')
const BREAK = typeof arg('break') === 'string' ? arg('break') : null
if (!BASE) {
  console.error('INCONCLUSIVE — no --base given (and there is deliberately no default)')
  process.exit(2)
}
if (String(BASE).includes(':9600')) {
  console.error('refusing :9600 — that install belongs to GCALLS-WP-LOCAL')
  process.exit(2)
}

const checks = []
const check = (name, pass, detail = '') => checks.push({ name, pass, detail: String(detail) })
const json = (url) => JSON.parse(execFileSync('curl', ['-fsS', url], { encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 }))

const identity = json(`${BASE}/?gcalls_fixture_identity=1`)
const provenance = {
  base: BASE,
  marker: identity.marker,
  pid: fs.existsSync(path.join(ROOT, `wordpress/fixture/.run/fixture-${new URL(BASE).port}.pid`))
    ? Number(fs.readFileSync(path.join(ROOT, `wordpress/fixture/.run/fixture-${new URL(BASE).port}.pid`), 'utf8').trim())
    : null,
  sourceCommit: execFileSync('git', ['rev-parse', 'HEAD'], { cwd: ROOT, encoding: 'utf8' }).trim(),
  fixtureCommit: identity.sourceCommit,
  versions: identity.versions,
  measuredAt: new Date().toISOString(),
}
check('provenance: the editor under test is THIS working tree',
  provenance.sourceCommit.slice(0, 7) === String(identity.sourceCommit).slice(0, 7),
  `${provenance.sourceCommit.slice(0, 7)} vs ${identity.sourceCommit}`)

const browser = await chromium.launch({ channel: 'chrome', headless: true })

/**
 * Reads the composite block in a FRESH editor session.
 *
 * Content Studio restores an editor's unsaved local edits, which is correct
 * behaviour and ruinous for a test: reusing one browser context across a
 * server-state change measures what the previous reading left behind rather
 * than what the server now holds. Each measurement therefore gets its own
 * context, and the cost of the extra page loads is the price of measuring the
 * right thing.
 */
let page = null
async function readEditor(route) {
  const context = await browser.newContext({ viewport: { width: 1500, height: 1000 } })
  page = await context.newPage()
  await page.goto(`${BASE}/wp-admin/admin.php?page=gcalls-content-studio${route ? `&route=${route}` : ''}`, { waitUntil: 'networkidle' })
  await page.waitForTimeout(3500)
  const result = await page.evaluate(() => {
    const block = document.querySelector('.gcs-composite')
    const focusableIn = (root) =>
      [...root.querySelectorAll('input, select, textarea, button, a[href], [tabindex]')]
        .filter((el) => el.offsetParent !== null || el.getClientRects().length)
    return {
      present: !!block,
      group: block?.dataset.compositeGroup ?? null,
      titles: block ? [...block.querySelectorAll('.gcs-composite__title')].map((t) => t.textContent) : [],
      slots: block ? [...block.querySelectorAll('[data-media-slot]')].map((s) => s.dataset.mediaSlot) : [],
      labels: block ? [...block.querySelectorAll('.gcs-field__label')].map((l) => l.textContent.trim()) : [],
      focusableOwners: block
        ? [...new Set(focusableIn(block).map((el) => el.closest('[data-media-slot]')?.dataset.mediaSlot ?? 'note'))]
        : [],
      note: document.querySelector('.gcs-composite__note')?.textContent?.trim() ?? null,
      badges: [...document.querySelectorAll('.gcs-chip, .gcs-badge, [class*="status"]')].map((b) => b.textContent.trim()).filter(Boolean),
    }
  })
  return result
}

/* ── Layered state: every control present ─────────────────────────────── */

json(`${BASE}/?gcalls_p2=${BREAK === 'children-kept-visible' ? 'b' : 'n'}`)
let ui = await readEditor('home')
check('layered: the composite block renders for the declared group', ui.present && ui.group === 'home.hero', ui.group)
check('layered: both headings are present, in Vietnamese',
  ui.titles.join('|') === 'Thay toàn bộ cụm|Tùy chỉnh từng thành phần', ui.titles.join('|'))
check('layered: all six home-hero slots are offered', ui.slots.length === 6, ui.slots.join(','))
check('layered: the slots appear in contract order, whole first',
  ui.slots.join(',') === 'stageVisual,heroImage,recordingCard,kpiCard,incomingCallCard,dialPad', ui.slots.join(','))

const WANTED_LABELS = ['Toàn bộ cụm hero', 'Dashboard chính', 'Thẻ ghi âm khách hàng', 'Thẻ KPI', 'Thẻ cuộc gọi đến', 'Bàn phím gọi']
const missingLabels = WANTED_LABELS.filter((l) => !ui.labels.includes(l))
check('layered: every slot carries its agreed Vietnamese label', missingLabels.length === 0, missingLabels.join(', '))
check('layered: no "children are hidden" note while they are not', ui.note === null, ui.note ?? '')

/* ── Whole active: children absent from DOM and tab order ─────────────── */

json(`${BASE}/?gcalls_p2=b`)
ui = await readEditor('home')
check('whole active: only the whole slot remains in the DOM', ui.slots.join(',') === 'stageVisual', ui.slots.join(','))
check('whole active: nothing focusable belongs to a child slot',
  ui.focusableOwners.every((o) => o === 'stageVisual' || o === 'note'), ui.focusableOwners.join(','))
check('whole active: the heading for the child block still explains what happened',
  ui.titles.includes('Tùy chỉnh từng thành phần'), ui.titles.join('|'))
check('whole active: the note says the child values are preserved and will return',
  !!ui.note && /vẫn được lưu/.test(ui.note) && /gỡ ảnh/.test(ui.note), ui.note?.slice(0, 80) ?? 'none')

/*
 * The stored values are the point of the note, so they are read back from the
 * server rather than taken on trust.
 */
json(`${BASE}/?gcalls_p2=c`)
json(`${BASE}/?gcalls_p2=b`)
const preserved = json(`${BASE}/?gcalls_p2_state=1`)
const keptChildren = Object.values(preserved.layers).filter((l) => l.value).length
check('whole active: every child value is still stored on the server', keptChildren === 5, keptChildren)

/* ── Removing the whole brings the children back ──────────────────────── */

json(`${BASE}/?gcalls_p2=c`)
ui = await readEditor('home')
check('whole removed: the child controls return', ui.slots.length === 6, ui.slots.join(','))
check('whole removed: the note is gone', ui.note === null, ui.note ?? '')

/* ── An unusable whole is not an active whole ─────────────────────────── */

for (const [c, label] of [['j', 'deleted'], ['k', 'unsupported MIME'], ['l', 'blocked']]) {
  json(`${BASE}/?gcalls_p2=${c}`)
  ui = await readEditor('home')
  check(`unusable whole (${label}): the child controls stay available`, ui.slots.length === 6, ui.slots.join(','))
}

/* ── Media-only routes ────────────────────────────────────────────────── */

for (const route of ['education', 'internationalCalling']) {
  const view = await readEditor(route)
  const mediaOnly = await page.evaluate(() => ({
    badge: [...document.querySelectorAll('*')].map((e) => e.textContent).find((t) => t && t.trim() === 'CÓ THỂ CHỈNH ẢNH') ?? null,
    nonMediaFields: [...document.querySelectorAll('.gcs-field')]
      .map((f) => f.className)
      .filter((c) => !/gcs-field--(image|imageAlt|decorative|select|number)\b/.test(c)),
  }))
  check(`media-only ${route}: the badge reads CÓ THỂ CHỈNH ẢNH`, mediaOnly.badge !== null, mediaOnly.badge ?? 'not found')
  check(`media-only ${route}: no text, CTA or array control is offered`, mediaOnly.nonMediaFields.length === 0, mediaOnly.nonMediaFields.slice(0, 3).join(' | '))
  check(`media-only ${route}: no composite block (these routes have no stage)`, view.present === false, view.group ?? '')
}

json(`${BASE}/?gcalls_p2=n`) // leave the fixture at its defaults for the owner
await browser.close()

const failures = checks.filter((c) => !c.pass)
for (const c of failures) console.log(`FAIL  ${c.name}${c.detail ? ` — ${c.detail}` : ''}`)
fs.writeFileSync(
  path.join(ROOT, 'scripts/content-studio-composite-ui-results.json'),
  JSON.stringify({ suite: 'P2 composite editor UI', provenance, total: checks.length, passed: checks.length - failures.length, checks }, null, 2) + '\n',
)
console.log(`${checks.length - failures.length}/${checks.length} — fixture ${provenance.marker} @ ${provenance.fixtureCommit}${BREAK ? ` — control ${BREAK}` : ''}`)

if (BREAK) {
  if (!failures.length) { console.error(`CONTROL DID NOT FIRE: ${BREAK}`); process.exit(1) }
  console.log(`control "${BREAK}" fired: ${failures.length} failure(s)`)
  process.exit(0)
}
process.exit(failures.length === 0 ? 0 : 1)
