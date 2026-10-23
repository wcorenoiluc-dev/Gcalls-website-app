#!/usr/bin/env node
/**
 * Dotted fields, end to end: the payload Content Studio actually stores, all
 * the way to the DOM.
 *
 *   flat payload ({ "primaryCta.label": … }) → POST draft → POST publish
 *   → stored row (asserted FLAT — this suite does not get to assume the fix
 *     moved storage) → public page bootstrap → useGcallsContent → component
 *   → text and href in the DOM.
 *
 * Cases: CTA label, CTA path (href), a checklist (before.steps), a repeater
 * whose own key is dotted (related.links), Vietnamese text throughout, a route
 * with no dotted key (home), and Blog — its dotted finalCta plus the
 * WordPress posts it renders from the REST API, which must be unaffected.
 *
 * Writes content, so it runs only on a fixture that proves it is this tree.
 *
 * Usage:
 *   node scripts/dotted-fields-render.mjs --base=http://127.0.0.1:98xx
 *   node scripts/dotted-fields-render.mjs --base=... --break=strip-flat
 *     strip-flat  the public page's bootstrap loses its dotted keys → every
 *                 dotted DOM check must fail, home's must not
 */
import fs from 'node:fs'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { chromium } from 'playwright-core'
import { auditProvenance } from './lib/audit-provenance.mjs'

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..')
const arg = (n) => { const h = process.argv.slice(2).find((a) => a.startsWith(`--${n}=`)); return h ? h.slice(n.length + 3) : null }
const BASE = arg('base')?.replace(/\/$/, '')
const BREAK = arg('break')
if (!BASE) { console.error('INCONCLUSIVE — no --base given'); process.exit(2) }
if (/:(9600|9777)(\/|$)/.test(BASE)) { console.error('refusing the demo / foreign port — this suite writes content'); process.exit(2) }
if (BREAK && BREAK !== 'strip-flat') { console.error(`unknown control "${BREAK}" — strip-flat`); process.exit(2) }

const identity = JSON.parse(execFileSync('curl', ['-fsS', '--max-time', '20', `${BASE}/?gcalls_fixture_identity=1`], { encoding: 'utf8' }))
const head = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: ROOT, encoding: 'utf8' }).trim()
if (String(identity.sourceCommit).slice(0, 7) !== head.slice(0, 7)) { console.error(`INCONCLUSIVE — fixture is ${identity.sourceCommit}, tree is ${head.slice(0, 7)}`); process.exit(2) }

const MANIFEST = JSON.parse(fs.readFileSync(path.join(ROOT, 'wordpress/wp-content/plugins/gcalls-react-shell/content-manifest.json'), 'utf8'))
const page = (key) => MANIFEST.pages.find((p) => p.key === key)
const defaultsOf = (route, section) => page(route).sections.find((s) => s.key === section).defaults

const relatedLinks = defaultsOf('crmIntegration', 'boundaries').related.links
const CASES = [
  {
    route: 'products', section: 'hero',
    fields: { 'primaryCta.label': 'Đăng ký tư vấn — bản thử ổ', 'secondaryCta.label': 'Xem đối tác Gcalls đ', 'secondaryCta.path': '/cong-ty/doi-tac/' },
    expect: [
      { kind: 'text', label: 'CTA label (primaryCta.label)', value: 'Đăng ký tư vấn — bản thử ổ', dotted: true },
      { kind: 'link', label: 'CTA path (secondaryCta.path → href)', text: 'Xem đối tác Gcalls đ', href: '/cong-ty/doi-tac/', dotted: true },
    ],
  },
  {
    route: 'zohoCrm', section: 'beforeAfter',
    fields: { 'before.steps': ['Bước một: mở hồ sơ Zoho', 'Bước hai: gọi trực tiếp', 'Bước ba: ghi chú tự động'] },
    expect: [
      { kind: 'text', label: 'before.steps[0]', value: 'Bước một: mở hồ sơ Zoho', dotted: true },
      { kind: 'text', label: 'before.steps[2]', value: 'Bước ba: ghi chú tự động', dotted: true },
    ],
  },
  {
    route: 'crmIntegration', section: 'boundaries',
    fields: { 'related.links': relatedLinks.map((item, i) => (i === 0 ? { ...item, label: 'Liên kết thử nghiệm Ưu tiên' } : item)) },
    expect: [{ kind: 'text', label: 'related.links[0].label (dotted repeater)', value: 'Liên kết thử nghiệm Ưu tiên', dotted: true }],
  },
  {
    route: 'home', section: 'hero',
    fields: { ...defaultsOf('home', 'hero'), heading: 'Tiêu đề không có khóa chấm — Đ' },
    expect: [{ kind: 'text', label: 'home heading (no dotted key)', value: 'Tiêu đề không có khóa chấm — Đ', dotted: false }],
  },
  {
    route: 'blog', section: 'finalCta',
    fields: { 'primaryCta.label': 'Nhận tư vấn từ Blog ợ', 'primaryCta.path': '/referral/' },
    /*
     * Blog passes a lead context, so the default path (the contact route)
     * becomes the lead form with that context. Any other published path is
     * the href as given — it used to be dropped for the lead form, which is
     * the defect scripts/url-fields-render.mjs covers for all 21 such fields.
     */
    expect: [{ kind: 'link', label: 'Blog finalCta (primaryCta.label + primaryCta.path → href)', text: 'Nhận tư vấn từ Blog ợ', href: '/referral/', dotted: true }],
  },
]
// home's defaults carry image slots as null; send only what the schema keeps.
for (const c of CASES) for (const [k, v] of Object.entries(c.fields)) if (v === undefined) delete c.fields[k]

const checks = []
const check = (name, pass, detail = '') => checks.push({ name, pass: !!pass, detail: String(detail) })

const browser = await chromium.launch({ channel: 'chrome', headless: true })
const admin = await browser.newPage()
await admin.goto(`${BASE}/wp-admin/admin.php?page=gcalls-content-studio`, { waitUntil: 'networkidle', timeout: 90000 })
if (!(await admin.evaluate(() => !!window.GcallsContentStudio))) { console.error('INCONCLUSIVE — no Content Studio bootstrap'); process.exit(2) }

// Blog's WordPress posts before anything is published: the titles it must still render.
const posts = JSON.parse(execFileSync('curl', ['-fsS', `${BASE}/wp-json/wp/v2/posts?per_page=3&_fields=title`], { encoding: 'utf8' })).map((p) => p.title?.rendered ?? '').filter(Boolean)

const stored = await admin.evaluate(async (CASES) => {
  const g = window.GcallsContentStudio
  const H = { 'X-WP-Nonce': g.wpNonce, 'Content-Type': 'application/json' }
  const get = async (route) => (await fetch(`${g.restUrl}/content/${route}?context=edit`, { headers: { 'X-WP-Nonce': g.wpNonce } })).json()
  const out = []
  for (const c of CASES) {
    const body = { section: c.section, fields: c.fields }
    const save = await fetch(`${g.restUrl}/content/${c.route}/draft`, { method: 'POST', headers: H, body: JSON.stringify(body) })
    const afterDraft = await get(c.route)
    const pub = await fetch(`${g.restUrl}/content/${c.route}/publish`, { method: 'POST', headers: H, body: JSON.stringify({ ...body, baseVersion: afterDraft.meta?.version }) })
    const after = await get(c.route)
    out.push({ route: c.route, save: save.status, saveBody: (await save.text()).slice(0, 200), publish: pub.status, pubBody: (await pub.text()).slice(0, 200), row: after.sections?.[c.section] ?? null })
  }
  return out
}, CASES)

for (const [i, c] of CASES.entries()) {
  const s = stored[i]
  check(`[${c.route}.${c.section}] draft saved`, s.save === 200, `HTTP ${s.save} ${s.saveBody}`)
  check(`[${c.route}.${c.section}] published`, s.publish === 200, `HTTP ${s.publish} ${s.pubBody}`)
  for (const [k, v] of Object.entries(c.fields)) {
    if (!k.includes('.')) continue
    // Storage is untouched by the fix: the row keeps the flat key, and no nested copy.
    check(`[${c.route}.${c.section}] stored flat: '${k}'`, s.row && Object.hasOwn(s.row, k) && JSON.stringify(s.row[k]) === JSON.stringify(v) && !Object.hasOwn(s.row, k.split('.')[0]), JSON.stringify(s.row?.[k]))
  }
}

for (const c of CASES) {
  const p = await browser.newPage({ viewport: { width: 1440, height: 1000 } })
  if (BREAK === 'strip-flat') {
    await p.addInitScript(() => {
      let cfg
      Object.defineProperty(window, '__GCALLS_SHELL_CONFIG__', {
        configurable: true,
        get: () => cfg,
        set(next) {
          cfg = next
          for (const row of Object.values(next?.gcallsContent?.publishedContent?.sections ?? {})) {
            for (const k of Object.keys(row ?? {})) if (k.includes('.')) delete row[k]
          }
        },
      })
    })
  }
  const res = await p.goto(`${BASE}${page(c.route).path}?cb=${Date.now()}`, { waitUntil: 'networkidle', timeout: 60000 })
  if (c.route === 'blog') await p.waitForTimeout(2500)
  await p.evaluate(async () => { for (let y = 0; y < document.body.scrollHeight; y += 700) { window.scrollTo(0, y); await new Promise((r) => setTimeout(r, 50)) } })
  const dom = await p.evaluate(() => ({
    text: document.body.innerText,
    links: [...document.querySelectorAll('a')].map((a) => ({ text: a.innerText.trim(), href: a.getAttribute('href') ?? '' })),
    routePath: window.__GCALLS_SHELL_CONFIG__?.routePath ?? null,
  }))
  check(`[${c.route}] HTTP 200 on the declared route`, res?.status() === 200 && dom.routePath === page(c.route).path, `status=${res?.status()} routePath=${dom.routePath}`)
  for (const e of c.expect) {
    const ok = e.kind === 'text'
      ? dom.text.includes(e.value)
      : dom.links.some((l) => l.text.includes(e.text) && (e.hrefPrefix ? l.href.startsWith(e.hrefPrefix) : l.href === e.href || l.href.endsWith(e.href)))
    check(`[${c.route}] DOM: ${e.label}`, ok, e.kind === 'link' ? JSON.stringify(dom.links.filter((l) => l.text.includes(e.text))) : '')
  }
  if (c.route === 'blog') {
    check('[blog] fixture has WordPress posts to render', posts.length > 0, `${posts.length} posts`)
    const decode = (h) => h.replace(/&#8211;/g, '–').replace(/&#8217;/g, '’').replace(/&amp;/g, '&').replace(/&#8220;|&#8221;/g, '"')
    check('[blog] dynamic WordPress posts still render', posts.length > 0 && posts.some((t) => dom.text.includes(decode(t))), posts.slice(0, 2).join(' | '))
  }
  await p.close()
}
await browser.close()

const failures = checks.filter((c) => !c.pass)
for (const c of checks) console.log(`${c.pass ? 'PASS' : 'FAIL'}  ${c.name}${c.pass || !c.detail ? '' : ` — ${c.detail}`}`)

if (BREAK) {
  // The control must break every dotted DOM check, and only those.
  const dottedDom = checks.filter((c) => /\] DOM: /.test(c.name) && !/home heading/.test(c.name))
  const homeDom = checks.find((c) => /home heading/.test(c.name))
  const fired = dottedDom.length > 0 && dottedDom.every((c) => !c.pass) && homeDom?.pass
  console.log(fired ? `control "${BREAK}" fired — ${dottedDom.length} dotted DOM checks failed, home still renders` : `CONTROL DID NOT FIRE — ${BREAK}`)
  process.exit(fired ? 0 : 1)
}
fs.writeFileSync(path.join(ROOT, 'scripts/dotted-fields-render-results.json'), JSON.stringify({ suite: 'dotted fields end to end', provenance: auditProvenance(BASE, { root: ROOT }), total: checks.length, passed: checks.length - failures.length, checks }, null, 2) + '\n')
console.log(`${checks.length - failures.length}/${checks.length}`)
process.exit(failures.length ? 1 : 0)
