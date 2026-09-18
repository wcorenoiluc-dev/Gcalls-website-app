#!/usr/bin/env node
/**
 * Blocker 3 — a runtime round-trip on every route that has an authored visual.
 *
 * The PHP harness proves the STORE contract; this proves the rendered page
 * honours it. For each route it reads the live document three times:
 *
 *   seeded    — the slot holds a published attachment, so the page must render
 *               an <img data-editable-visual> pointing at that attachment;
 *   reset     — the section is restored to defaults, so the page must render
 *               its built-in mockup again and the attachment must be gone;
 *   attachment survives — the file is still in the Media Library either way.
 *
 * Reading the document rather than the REST payload is the point: a route can
 * store media perfectly and still render nothing, which is exactly how the
 * earlier responsive run passed while measuring zero visuals.
 *
 * Usage: node scripts/media-runtime-routes.mjs [--json]
 */
import fs from 'node:fs'
import { chromium } from 'playwright-core'

const BASE = process.env.GCALLS_FIXTURE ?? 'http://127.0.0.1:9700'

const registry = JSON.parse(fs.readFileSync('wordpress/wp-content/plugins/gcalls-react-shell/routes.json', 'utf8'))
const ROUTES = Array.isArray(registry) ? registry : registry.routes ?? []
const pathFor = (key) => {
  const r = ROUTES.find((x) => x.key === key)
  if (!r) return null
  const t = `/${String(r.path).replace(/^\/|\/$/g, '')}`
  return t === '/' ? '/' : `${t}/`
}

const checks = []
const failures = []
const check = (name, pass, detail = '') => {
  checks.push({ name, pass, detail })
  if (!pass) failures.push(`${name}${detail ? ` — ${detail}` : ''}`)
}

const getJson = async (qs) => (await fetch(`${BASE}/?${qs}`)).json()

/*
 * The document must be read AFTER React has run.
 *
 * The Shell ships a root div and a bundle; the <img> a slot renders does not
 * exist in the HTML the server sends. Fetching the markup and grepping it
 * reported 0 visuals on all 15 slots while every one of them was rendering
 * correctly in a browser.
 */
const browser = await chromium.launch({ channel: 'chrome', headless: true })
const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } })
const getHtml = async (path) => {
  await page.goto(`${BASE}${path}`, { waitUntil: 'networkidle', timeout: 45000 })
  await page.waitForTimeout(600)
  return page.content()
}

/** Visuals the document actually rendered, with the mode each is in. */
function readVisuals(html) {
  const out = []
  const re = /<img[^>]*data-editable-visual="([^"]*)"[^>]*>/g
  let m
  while ((m = re.exec(html))) {
    const tag = m[0]
    const src = (tag.match(/\ssrc="([^"]*)"/) ?? [])[1] ?? ''
    out.push({ mode: m[1], src, hasSrcset: /\ssrcset="/.test(tag), alt: (tag.match(/\salt="([^"]*)"/) ?? [])[1] ?? '' })
  }
  return out
}

/* ---------------------------------------------------------------- seeded --- */

const seedReport = await getJson('gcalls_m7_seed=1')
const seeded = seedReport.seeded ?? []
check('seed published cleanly on every planned slot', seeded.every((s) => s.published), JSON.stringify(seeded.filter((s) => !s.published).slice(0, 2)))

const routesSeeded = [...new Set(seeded.map((s) => s.route))]
const perRoute = []

for (const entry of seeded) {
  const path = pathFor(entry.route)
  if (!path) { check(`[${entry.route}] route is in the registry`, false, 'not found in routes.json'); continue }

  /*
   * The Blog hero slot is fallback-only by design: whenever WordPress has a
   * featured post, the column belongs to that post and the editable visual
   * must stay out of the way. It gets its own pair of cases below rather than
   * being asserted here, where "renders the attachment" would be wrong.
   */
  if (entry.route === 'blog') continue

  const html = await getHtml(path)
  const visuals = readVisuals(html)
  const tag = `[${entry.route} ${entry.mode}]`

  /*
   * Match the file THIS entry seeded, not merely "a seeded file".
   *
   * Home carries two seeded slots, so `includes('m7-seed-')` matched
   * callTimeline's contained PNG while checking the natural WebP on crm, and
   * reported a display-mode mismatch that did not exist.
   */
  const expectFile = `m7-seed-${entry.kind ?? ''}.`
  check(`${tag} renders at least one editable visual`, visuals.length > 0, `found ${visuals.length}`)
  const mine = visuals.find((v) => (entry.kind ? v.src.includes(expectFile) : v.src.includes('m7-seed-')))
  check(`${tag} renders the published attachment`, !!mine, visuals.map((v) => v.src.slice(-28)).join(', ') || '(none)')
  if (mine) {
    check(`${tag} renders in the declared display mode`, mine.mode === entry.mode, `got ${mine.mode}`)
    check(`${tag} carries alt text`, mine.alt.length > 0, `alt="${mine.alt}"`)
  }
  perRoute.push({ route: entry.route, section: entry.section, slot: entry.slot, mode: entry.mode, visuals: visuals.length, rendered: !!mine })
}

/* ------------------------------------------------- blog: the two states --- */

{
  const blogPath = pathFor('blog')
  const withPosts = await getHtml(blogPath)
  const vWith = readVisuals(withPosts)
  check('BLOG_FEATURED_RUNTIME: featured post owns the hero column',
    !vWith.some((v) => v.src.includes('m7-seed-')),
    vWith.map((v) => v.src.slice(-24)).join(', '))
  check('BLOG_FEATURED_RUNTIME: a featured article is rendered',
    /data-page="blog"/.test(withPosts) && !/Page not found/.test(withPosts), '')

  // Take every post out of publication: the hero has nothing to borrow.
  const off = await getJson('gcalls_fixture_posts=none')
  check('fixture can reach the no-featured-post state', (off.published ?? -1) === 0, JSON.stringify(off))

  const noPosts = await getHtml(blogPath)
  const vNone = readVisuals(noPosts)
  const heroMedia = vNone.find((v) => v.src.includes('m7-seed-'))
  check('BLOG_FALLBACK_RUNTIME: the editable visual fills the empty column', !!heroMedia,
    vNone.map((v) => v.src.slice(-24)).join(', ') || '(none)')
  check('BLOG_FALLBACK_RUNTIME: it renders in cover mode', heroMedia?.mode === 'cover', heroMedia?.mode ?? '(none)')

  await getJson('gcalls_fixture_posts=restore')
  const restored = await getHtml(blogPath)
  check('BLOG_FALLBACK_RUNTIME: posts restored, featured takes the column back',
    !readVisuals(restored).some((v) => v.src.includes('m7-seed-')), '')
}

/* ----------------------------------------------------------------- reset --- */

const unseed = await getJson('gcalls_m7_unseed=1')
check('reset ran on every seeded section', (unseed.unseeded ?? []).every((u) => u.restored), JSON.stringify((unseed.unseeded ?? []).filter((u) => !u.restored).slice(0, 2)))

for (const entry of seeded) {
  const path = pathFor(entry.route)
  if (!path || entry.route === 'blog') continue
  const html = await getHtml(path)
  const visuals = readVisuals(html)
  const tag = `[${entry.route} reset]`
  check(`${tag} the seeded attachment is gone`, !visuals.some((v) => v.src.includes('m7-seed-')), visuals.map((v) => v.src.slice(-28)).join(', '))
  // The mockup is a code component, so it leaves no <img data-editable-visual>.
  check(`${tag} the page still renders (mockup restored)`, html.includes('id="root"') && !/Page not found/.test(html), '')
}

const stillThere = await getJson('gcalls_m7=run')
check('reset did not delete attachments from the Media Library', (stillThere.failed ?? 1) === 0, JSON.stringify(stillThere.failures ?? []))

/* ---------------------------------------------------------------- report --- */

await browser.close()

const passed = checks.filter((c) => c.pass).length
const families = new Set(perRoute.map((r) => r.mode))

console.log(`media-runtime-routes: ${passed}/${checks.length} checks`)
console.log(`  ROUTES_RUNTIME_TESTED   ${routesSeeded.length}`)
console.log(`  SLOTS_EXERCISED         ${seeded.length}`)
console.log(`  DISPLAY_MODES_COVERED   ${[...families].join(', ')}`)
console.log(`  ROUTES_RENDERING_MEDIA  ${perRoute.filter((r) => r.rendered).length}/${perRoute.length}`)

if (process.argv.includes('--json')) {
  fs.writeFileSync('scripts/media-runtime-results.json', JSON.stringify({ checks, perRoute, routesSeeded, passed, total: checks.length }, null, 2))
}

if (failures.length) {
  console.log(`\nFAIL — ${failures.length}:`)
  for (const f of failures.slice(0, 15)) console.log(`  ✗ ${f}`)
  process.exit(1)
}
console.log('\nPASS — every route with an authored visual renders its media and reverts to its mockup.')
