#!/usr/bin/env node
/**
 * URL fields, end to end: the row Content Studio stores, through its real REST
 * draft and publish, to the href of an anchor on the public page.
 *
 *   flat payload ({ "primaryCta.path": … }) or repeater items → POST draft →
 *   POST publish → stored row (asserted byte-identical, siblings untouched) →
 *   public page bootstrap → useGcallsContent → component → <a href>.
 *
 * Cases:
 *   - all 21 url fields that were read but never became a link before the
 *     fix (lead-form final CTAs, "current page" routing rows), each published
 *     with its own value and found as an href;
 *   - formats on one CTA: https, #fragment, mailto:, tel:, a Vietnamese label
 *     with a percent-encoded path;
 *   - unsafe values through REST (refused by Content Studio, page keeps its
 *     default) and through the page bootstrap (refused by the Shell);
 *   - Blog: its final CTA plus the WordPress posts it renders, which must
 *     still come from WordPress.
 *
 * Writes content, so it runs only on a fixture that proves it is this tree.
 *
 * Usage:
 *   node scripts/url-fields-render.mjs --base=http://127.0.0.1:98xx
 *   node scripts/url-fields-render.mjs --base=... --break=<control>
 *     no-publish   drafts saved, never published → every href check must fail
 *     wrong-route  each row published to another route → every href check must fail
 *     lost-path    the url key is sent misspelled, as a sanitizer that loses
 *                  it would store it → every href check must fail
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
const CONTROLS = ['no-publish', 'wrong-route', 'lost-path']
if (!BASE) { console.error('INCONCLUSIVE — no --base given'); process.exit(2) }
if (/:(9600|9777)(\/|$)/.test(BASE)) { console.error('refusing the demo / foreign port — this suite writes content'); process.exit(2) }
if (BREAK && !CONTROLS.includes(BREAK)) { console.error(`unknown control "${BREAK}" — one of ${CONTROLS.join(', ')}`); process.exit(2) }

const identity = JSON.parse(execFileSync('curl', ['-fsS', '--max-time', '20', `${BASE}/?gcalls_fixture_identity=1`], { encoding: 'utf8' }))
const head = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: ROOT, encoding: 'utf8' }).trim()
if (String(identity.sourceCommit).slice(0, 7) !== head.slice(0, 7)) { console.error(`INCONCLUSIVE — fixture is ${identity.sourceCommit}, tree is ${head.slice(0, 7)}`); process.exit(2) }

const MANIFEST = JSON.parse(fs.readFileSync(path.join(ROOT, 'wordpress/wp-content/plugins/gcalls-react-shell/content-manifest.json'), 'utf8'))
const page = (key) => MANIFEST.pages.find((p) => p.key === key)
const sectionOf = (route, key) => page(route).sections.find((s) => s.key === key)

/* ── The 21: finalCta paths and current-row paths ───────────────────────── */
let n = 0
const FINAL = [
  ['products', 'primaryCta'], ['gcallsPlus', 'primaryCta'], ['qcCenter', 'primaryCta'], ['qcCenter', 'secondaryCta'],
  ['gcallsCx', 'primaryCta'], ['gcallsCx', 'secondaryCta'], ['voicebotAi', 'primaryCta'], ['solutions', 'primaryCta'],
  ['crmIntegration', 'primaryCta'], ['helpdeskIntegration', 'primaryCta'], ['posIntegration', 'primaryCta'], ['blog', 'primaryCta'],
]
const ROWS = [
  ['qcCenter', 'boundaries'], ['gcallsCx', 'boundaries'], ['crmIntegration', 'boundaries'], ['helpdeskIntegration', 'boundaries'],
  ['posIntegration', 'boundaries'], ['salesforce', 'relationships'], ['zohoCrm', 'boundary'], ['freshdesk', 'boundary'], ['zendesk', 'boundary'],
]
const CASES = []
// one publish per route+section; each carries every target field of that section
const finalBy = new Map()
for (const [route, cta] of FINAL) {
  const c = finalBy.get(route) ?? { route, section: 'finalCta', fields: {}, expect: [] }
  const label = `CTA ${route} ${cta} thử ợ ${++n}`
  const href = `/bang-gia/?u=${n}`
  c.fields[`${cta}.label`] = label
  c.fields[`${cta}.path`] = href
  c.expect.push({ field: `${route}.finalCta.${cta}.path`, text: label, href })
  finalBy.set(route, c)
}
CASES.push(...finalBy.values())
for (const [route, sectionKey] of ROWS) {
  const s = sectionOf(route, sectionKey)
  const itemSchema = s.fields.items.item
  const items = s.defaults.items.map((it) => Object.fromEntries(Object.keys(itemSchema).filter((k) => k in it).map((k) => [k, it[k]])))
  const i = s.defaults.items.findIndex((it) => it.current === true)
  const href = `/giai-phap/?u=${++n}`
  items[i] = { ...items[i], path: href }
  CASES.push({ route, section: sectionKey, fields: { items }, expect: [{ field: `${route}.${sectionKey}.items[${i}].path`, text: s.defaults.items[i].product, href, row: true }] })
}

/* ── Formats on one CTA, published one after another ───────────────────── */
const FORMATS = [
  ['https', 'https://example.com/gcalls?x=1&y=2', 'Mở trang ngoài https'],
  ['fragment', '#cau-hoi-thuong-gap', 'Đi tới mục câu hỏi'],
  ['mailto', 'mailto:sales@example.com', 'Gửi email cho Gcalls'],
  ['tel', 'tel:+84 1900 0000', 'Gọi tổng đài Gcalls'],
  ['unicode', '/tin-t%E1%BB%A9c/?q=%C4%91%E1%BB%95', 'Đăng ký tư vấn — Ưu đãi ổ ữ'],
]
const UNSAFE = ['javascript:alert(1)', 'data:text/html,<b>x</b>', 'vbscript:msgbox(1)', '//evil.example/x']

const checks = []
const check = (name, pass, detail = '') => checks.push({ name, pass: !!pass, detail: String(detail) })

const browser = await chromium.launch({ channel: 'chrome', headless: true })
const admin = await browser.newPage()
await admin.goto(`${BASE}/wp-admin/admin.php?page=gcalls-content-studio`, { waitUntil: 'networkidle', timeout: 90000 })
if (!(await admin.evaluate(() => !!window.GcallsContentStudio))) { console.error('INCONCLUSIVE — no Content Studio bootstrap'); process.exit(2) }

/** Draft then publish one section through the real REST endpoints, as the admin. */
async function publish(route, section, fields, { skipPublish = false } = {}) {
  return admin.evaluate(async ({ route, section, fields, skipPublish }) => {
    const g = window.GcallsContentStudio
    const H = { 'X-WP-Nonce': g.wpNonce, 'Content-Type': 'application/json' }
    const get = async () => (await fetch(`${g.restUrl}/content/${route}?context=edit`, { headers: { 'X-WP-Nonce': g.wpNonce } })).json()
    const body = { section, fields }
    const save = await fetch(`${g.restUrl}/content/${route}/draft`, { method: 'POST', headers: H, body: JSON.stringify(body) })
    const saveBody = (await save.text()).slice(0, 300)
    const afterDraft = await get()
    let pub = { status: 0 }
    let pubBody = ''
    if (!skipPublish && save.status === 200) {
      pub = await fetch(`${g.restUrl}/content/${route}/publish`, { method: 'POST', headers: H, body: JSON.stringify({ ...body, baseVersion: afterDraft.meta?.version }) })
      pubBody = (await pub.text()).slice(0, 300)
    }
    const after = await get()
    return { save: save.status, saveBody, publish: pub.status, pubBody, row: after.sections?.[section] ?? null }
  }, { route, section, fields, skipPublish })
}

async function render(route, { override = null } = {}) {
  const p = await browser.newPage({ viewport: { width: 1440, height: 1000 } })
  if (override) {
    await p.addInitScript((sections) => {
      let cfg
      Object.defineProperty(window, '__GCALLS_SHELL_CONFIG__', {
        configurable: true, get: () => cfg,
        set(next) { cfg = next; if (cfg?.gcallsContent) cfg.gcallsContent.publishedContent = { sections } },
      })
    }, override)
  }
  const res = await p.goto(`${BASE}${page(route).path}?cb=${Date.now()}`, { waitUntil: 'networkidle', timeout: 60000 })
  if (route === 'blog') await p.waitForTimeout(2500)
  await p.evaluate(async () => { for (let y = 0; y < document.body.scrollHeight; y += 700) { window.scrollTo(0, y); await new Promise((r) => setTimeout(r, 50)) } })
  const dom = await p.evaluate(() => ({
    text: document.body.innerText,
    links: [...document.querySelectorAll('#root a[href]')].map((a) => ({ text: a.innerText.replace(/\s+/g, ' ').trim(), href: a.getAttribute('href') })),
    routePath: window.__GCALLS_SHELL_CONFIG__?.routePath ?? null,
  }))
  await p.close()
  return { status: res?.status() ?? 0, ...dom }
}

// Defaults first, before anything is written: the hrefs a refused value must fall back to.
const before = { products: await render('products'), qcCenter: await render('qcCenter') }
const productsLabel = sectionOf('products', 'finalCta').defaults.primaryCta.label
const defaultProductsHref = before.products.links.filter((l) => l.text.includes(productsLabel)).at(-1)?.href
const qcLabel = sectionOf('qcCenter', 'finalCta').defaults.primaryCta.label
const defaultQcHref = before.qcCenter.links.filter((l) => l.text.includes(qcLabel)).at(-1)?.href
check('defaults: lead-form href on products final CTA', /^\/lien-he\/\?intent=/.test(defaultProductsHref ?? ''), defaultProductsHref)
const posts = JSON.parse(execFileSync('curl', ['-fsS', `${BASE}/wp-json/wp/v2/posts?per_page=3&_fields=title,link`], { encoding: 'utf8' }))

/* ── The 21 ─────────────────────────────────────────────────────────────── */
for (const c of CASES) {
  let fields = c.fields
  if (BREAK === 'lost-path') fields = Object.fromEntries(Object.entries(fields).map(([k, v]) => (k.endsWith('.path') ? [`${k}x`, v] : k === 'items' ? [k, v.map((it) => { const { path: p, ...rest } = it; return { ...rest, pathx: p } })] : [k, v])))
  // wrong-route: the same row sent to another editable route (refused or stored there — never here)
  const target = BREAK === 'wrong-route' ? (c.route === 'products' ? 'solutions' : 'products') : c.route
  const s = await publish(target, c.section, fields, { skipPublish: BREAK === 'no-publish' })
  check(`[${c.route}.${c.section}] draft saved`, s.save === 200, `HTTP ${s.save} ${s.saveBody}`)
  if (BREAK !== 'no-publish') check(`[${c.route}.${c.section}] published`, s.publish === 200, `HTTP ${s.publish} ${s.pubBody}`)
  if (!BREAK) {
    for (const [k, v] of Object.entries(c.fields)) check(`[${c.route}.${c.section}] stored byte-identical: ${k}`, s.row && JSON.stringify(s.row[k]) === JSON.stringify(v), JSON.stringify(s.row?.[k]).slice(0, 200))
  }
  const dom = await render(c.route)
  check(`[${c.route}] HTTP 200 on its route`, dom.status === 200 && dom.routePath === page(c.route).path, `${dom.status} ${dom.routePath}`)
  for (const e of c.expect) {
    const hit = dom.links.find((l) => l.href === e.href)
    check(`[${e.field}] href is the published value`, !!hit && hit.text.includes(e.text), JSON.stringify(dom.links.filter((l) => l.text.includes(e.text)).slice(0, 3)))
    if (e.row) {
      const need = (c.fields.items.find((it) => it.path === e.href) ?? {}).need
      check(`[${e.field}] row text unchanged`, !!need && dom.text.includes(need), need)
    }
  }
  if (c.route === 'blog') {
    const decode = (h) => h.replace(/&#8211;/g, '–').replace(/&#8217;/g, '’').replace(/&amp;/g, '&').replace(/&#8220;|&#8221;/g, '"')
    check('[blog] WordPress posts still render', posts.length > 0 && posts.every((p) => dom.text.includes(decode(p.title.rendered))), posts.map((p) => p.title.rendered).join(' | '))
    check('[blog] post links still come from WordPress', posts.length > 0 && posts.every((p) => dom.links.some((l) => l.href === p.link)), posts.map((p) => p.link).join(' | '))
  }
}

if (!BREAK) {
  /* ── Formats ─────────────────────────────────────────────────────────── */
  for (const [kind, href, label] of FORMATS) {
    const s = await publish('products', 'finalCta', { 'primaryCta.label': label, 'primaryCta.path': href })
    check(`[format ${kind}] published and stored byte-identical`, s.publish === 200 && s.row?.['primaryCta.path'] === href && s.row?.['primaryCta.label'] === label, `${s.publish} ${JSON.stringify(s.row?.['primaryCta.path'])}`)
    const dom = await render('products')
    const hit = dom.links.find((l) => l.text.includes(label))
    check(`[format ${kind}] href ${href}`, hit?.href === href, hit?.href)
  }

  /* ── Unsafe through REST: refused on save, page keeps its default ────── */
  for (const bad of UNSAFE) {
    const label = 'Nút với URL không an toàn'
    const s = await publish('products', 'finalCta', { 'primaryCta.label': label, 'primaryCta.path': bad })
    const stored = s.row?.['primaryCta.path']
    check(`[REST ${JSON.stringify(bad)}] never stored`, stored !== bad && !/^(javascript|data|vbscript):|^\/\//i.test(String(stored ?? '')), `save=${s.save} stored=${JSON.stringify(stored)}`)
    const dom = await render('products')
    const hit = dom.links.filter((l) => l.text.includes(label) || l.text.includes(productsLabel)).at(-1)
    check(`[REST ${JSON.stringify(bad)}] page href is safe`, !!hit && !/^(javascript|data|vbscript):|^\/\//i.test(hit.href) && (hit.href === defaultProductsHref || hit.href.startsWith('/')), hit?.href)
  }

  /* ── Unsafe through the page bootstrap: refused by the Shell ─────────── */
  for (const bad of ['javascript:alert(1)', 'data:text/html,x', 'vbscript:x', '//evil.example/x', ' javascript:alert(1)']) {
    const label = 'Nút bootstrap không an toàn'
    const dom = await render('qcCenter', { override: { finalCta: { 'primaryCta.label': label, 'primaryCta.path': bad } } })
    const hit = dom.links.find((l) => l.text.includes(label))
    check(`[Shell ${JSON.stringify(bad)}] falls back to the default href`, hit?.href === defaultQcHref, hit?.href)
    check(`[Shell ${JSON.stringify(bad)}] no unsafe href anywhere`, !dom.links.some((l) => /^\s*(javascript|data|vbscript):|^\/\//i.test(l.href)), '')
  }
}
await browser.close()

const failures = checks.filter((c) => !c.pass)
for (const c of checks) console.log(`${c.pass ? 'PASS' : 'FAIL'}  ${c.name}${c.pass || !c.detail ? '' : ` — ${c.detail}`}`)
if (BREAK) {
  const hrefChecks = checks.filter((c) => /href is the published value/.test(c.name))
  const fired = hrefChecks.length === 21 && hrefChecks.every((c) => !c.pass)
  console.log(fired ? `control "${BREAK}" fired — 21/21 href checks failed` : `CONTROL DID NOT FIRE — ${BREAK} (${hrefChecks.filter((c) => !c.pass).length}/${hrefChecks.length} failed)`)
  process.exit(fired ? 0 : 1)
}
const hrefs = checks.filter((c) => /href is the published value/.test(c.name))
fs.writeFileSync(path.join(ROOT, 'scripts/url-fields-render-results.json'), JSON.stringify({ suite: 'url fields end to end', provenance: auditProvenance(BASE, { root: ROOT, identity }), total: checks.length, passed: checks.length - failures.length, urlFieldsProven: hrefs.filter((c) => c.pass).length, checks }, null, 2) + '\n')
console.log(`${checks.length - failures.length}/${checks.length} · url fields with a published href ${hrefs.filter((c) => c.pass).length}/${hrefs.length}`)
process.exit(failures.length || hrefs.length !== 21 ? 1 : 0)
