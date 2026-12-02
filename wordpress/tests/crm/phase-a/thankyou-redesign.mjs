#!/usr/bin/env node
/**
 * Task 12 — redesigned /cam-on-dang-ky/ (Shell 0.4.13) on a throwaway local Playground. Never touches production.
 *
 *   node wordpress/tests/crm/phase-a/thankyou-redesign.mjs --scratch <new dir> --evidence <dir> \
 *     --crm-zip <gcalls-crm-0.1.3.zip> --shell-zip <gcalls-react-shell-0.4.13.zip> --gtag-js <local gtag.js> --posts-dir <dir>
 *
 * --posts-dir holds <slug>.fixture.json + image for the three articles (copied from the public gcalls.co REST API), seeded
 * as published posts so the article block has real titles/images. Everything that is not 127.0.0.1 is recorded and
 * ABORTED (gtag.js is fulfilled from the local file so Google's library builds the hits); nothing leaves the machine.
 * Fake visitors only.
 *
 * CRM 0.1.4 (copy only): the server <title> and the plain-HTML fallback carry the React page's words. Checked in three
 * states: React normal (A/B/C), React held back (S: Shell JS delayed, pre-mount fallback then mount), JavaScript off (N),
 * plus the theme fallback CRM prints when the Shell is not serving pages (F).
 */
import { spawn, execFileSync } from 'node:child_process'
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright-core'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const ROOT = path.resolve(HERE, '../../../..')
const ACC = path.join(ROOT, 'wordpress/tests/crm/acceptance-storage-only')
const KNOWN = new Set(['--scratch', '--evidence', '--crm-zip', '--shell-zip', '--gtag-js', '--posts-dir'])
const opts = {}
for (let i = 2; i < process.argv.length; i++) {
  const a = process.argv[i]; const eq = a.indexOf('='); const k = eq > 0 ? a.slice(0, eq) : a
  if (!KNOWN.has(k)) { console.error(`unknown argument: ${a}`); process.exit(2) }
  const v = eq > 0 ? a.slice(eq + 1) : process.argv[++i]
  if (v === undefined || v === '') { console.error(`missing value for ${k}`); process.exit(2) }
  opts[k.slice(2)] = v
}
for (const k of KNOWN) if (!opts[k.slice(2)]) { console.error(`${k} is required`); process.exit(2) }
const S = path.resolve(opts.scratch); const EV = path.resolve(opts.evidence)
if (fs.existsSync(path.join(S, 'site'))) { console.error('need a fresh --scratch'); process.exit(2) }
const SHOTS = path.join(EV, 'screenshots'); fs.mkdirSync(SHOTS, { recursive: true })
const CLI = path.join(ROOT, 'node_modules/@wp-playground/cli/cli.js')
const sh = (c, a, o = {}) => execFileSync(c, a, { encoding: 'utf8', ...o })
const sha = (f) => crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex')
const results = []
const check = (id, ok, detail = '') => { results.push({ id, ok: !!ok, detail }); console.log(`${ok ? 'PASS' : 'FAIL'} ${id}${detail ? ' — ' + detail : ''}`) }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

const WHO = { name: 'Khách Thử Cảm Ơn', email: 'acc.t12thanks@example.invalid', phone: '0912 000 412', msg: 'Nhu cau thu ACCT12' }
const NEEDLES = ['Thử Cảm Ơn', 'acc.t12thanks', '912000412', '0912 000 412', 'ACCT12', encodeURIComponent('Thử'), encodeURIComponent('acc.t12thanks')]
const piiIn = (t) => NEEDLES.filter((n) => String(t).includes(n))
const THANKS = '/cam-on-dang-ky/'
const FORM_URL = '/lien-he/'
const POST_SLUGS = ['tong-dai-tren-trinh-duyet-hoat-dong-the-nao', 'tong-dai-cong-nghe-la-gi-co-nen-dau-tu-vao-tong-dai-ao', 'checklist-danh-gia-san-sang-tich-hop-tong-dai-voi-crm']
const H1 = 'Cảm ơn bạn đã quan tâm đến Gcalls'
const FALLBACK_MSG = 'Nếu bạn vừa gửi yêu cầu tư vấn, đội ngũ Gcalls sẽ liên hệ qua thông tin bạn đã cung cấp để trao đổi về nhu cầu của doanh nghiệp.'
// Old thank-you words, anywhere on the page. The Messenger link was only in the old thank-you body; the site-wide
// floating contact still offers Messenger, so OLD_LINK is checked inside the thank-you content only.
const OLD_COPY = /sớm nhất|đã đăng ký tư vấn|Gcalls đã nhận đăng ký/i
const OLD_LINK = /Messenger|m\.me\//i
const BODY = 'Nếu bạn vừa gửi yêu cầu tư vấn, đội ngũ Gcalls sẽ liên hệ qua thông tin bạn đã cung cấp để trao đổi về nhu cầu của doanh nghiệp. Trong lúc chờ, bạn có thể tìm hiểu thêm về sản phẩm và các bài viết dưới đây.'

/* ------------------------------------------------------------ site */
const SITE = path.join(S, 'site'); const PL = path.join(SITE, 'plugins'); const MU = path.join(SITE, 'mu'); const SEED = path.join(SITE, 'seed')
for (const d of [PL, MU, SEED, path.join(SEED, 'posts')]) fs.mkdirSync(d, { recursive: true })
const zips = { crm: path.resolve(opts['crm-zip']), shell: path.resolve(opts['shell-zip']) }
for (const z of Object.values(zips)) sh('unzip', ['-qo', z, '-d', PL])
const ver = (f) => (fs.readFileSync(f, 'utf8').match(/Version:\s+(\S+)/) || [])[1]
const crmVer = ver(path.join(PL, 'gcalls-crm/gcalls-crm.php')); const shellVer = ver(path.join(PL, 'gcalls-react-shell/gcalls-react-shell.php'))
for (const slug of ['gcalls-core', 'gcalls-measurement']) fs.cpSync(path.join(ROOT, 'wordpress/wp-content/plugins', slug), path.join(PL, slug), { recursive: true })
fs.cpSync(path.join(ROOT, 'wordpress/wp-content/themes/gcalls-theme'), path.join(SITE, 'theme'), { recursive: true })
fs.copyFileSync(path.join(ROOT, 'wordpress/wp-content/mu-plugins/gcalls-i18n-guard.php'), path.join(MU, 'gcalls-i18n-guard.php'))
fs.copyFileSync(path.join(ACC, '000-acceptance-guard.php'), path.join(MU, '000-acceptance-guard.php'))
fs.copyFileSync(path.join(ACC, 'seed.php'), path.join(SEED, 'seed.php'))
fs.writeFileSync(path.join(SEED, 'flags-off.txt'), '\n')
for (const f of fs.readdirSync(opts['posts-dir'])) if (/\.(fixture\.json|webp|png|jpe?g)$/.test(f)) fs.copyFileSync(path.join(opts['posts-dir'], f), path.join(SEED, 'posts', f))
// Test-only endpoint (scratch mount): unpublish one seeded post, to prove a dropped article is not rendered.
fs.writeFileSync(path.join(MU, '002-t12-draft.php'), `<?php
add_action( 'rest_api_init', static function () {
	register_rest_route( 'gcalls-t12/v1', '/draft', array( 'methods' => 'POST', 'permission_callback' => '__return_true', 'callback' => static function ( $r ) {
		$p = get_page_by_path( sanitize_title( (string) $r['slug'] ), OBJECT, 'post' );
		if ( ! $p ) { return array( 'ok' => false ); }
		wp_update_post( array( 'ID' => $p->ID, 'post_status' => 'draft' ) );
		return array( 'ok' => true, 'status' => get_post_status( $p->ID ) );
	} ) );
	// Test-only: switch the React Shell scope, to render CRM's theme fallback (Shell not serving pages).
	register_rest_route( 'gcalls-t12/v1', '/shell-scope', array( 'methods' => 'POST', 'permission_callback' => '__return_true', 'callback' => static function ( $r ) {
		update_option( 'gcalls_react_shell_scope', sanitize_key( (string) $r['scope'] ) );
		return array( 'scope' => get_option( 'gcalls_react_shell_scope' ) );
	} ) );
} );
`)
fs.writeFileSync(path.join(SEED, 'posts.php'), `<?php
require_once '/wordpress/wp-load.php';
require_once ABSPATH . 'wp-admin/includes/media.php';
require_once ABSPATH . 'wp-admin/includes/file.php';
require_once ABSPATH . 'wp-admin/includes/image.php';
$log = array();
foreach ( glob( '/seed/posts/*.fixture.json' ) as $f ) {
	$d   = json_decode( file_get_contents( $f ), true );
	$id  = wp_insert_post( wp_slash( array( 'post_type' => 'post', 'post_status' => 'publish', 'post_name' => $d['slug'], 'post_title' => html_entity_decode( $d['title'], ENT_QUOTES, 'UTF-8' ), 'post_excerpt' => trim( wp_strip_all_tags( $d['excerpt'] ) ), 'post_content' => '<p>' . esc_html( trim( wp_strip_all_tags( $d['excerpt'] ) ) ) . '</p>', 'post_date' => $d['date'] ) ), true );
	if ( is_wp_error( $id ) ) { $log[] = 'ERR ' . $d['slug']; continue; }
	$tmp = wp_tempnam( $d['image'] ); copy( '/seed/posts/' . $d['image'], $tmp );
	$att = media_handle_sideload( array( 'name' => $d['image'], 'tmp_name' => $tmp ), $id );
	if ( ! is_wp_error( $att ) ) { set_post_thumbnail( $id, $att ); update_post_meta( $att, '_wp_attachment_image_alt', $d['alt'] ); }
	if ( taxonomy_exists( 'gcalls_hub' ) && ! empty( $d['hubs'] ) ) { foreach ( $d['hubs'] as $h ) { $t = term_exists( $h, 'gcalls_hub' ) ?: wp_insert_term( $h, 'gcalls_hub' ); if ( ! is_wp_error( $t ) ) { wp_set_object_terms( $id, (int) $t['term_id'], 'gcalls_hub', true ); } } }
	$log[] = $d['slug'] . ' ' . get_post_status( $id ) . ' thumb=' . ( has_post_thumbnail( $id ) ? 1 : 0 );
}
// A newer unrelated post, so "newest posts" and "our three" can be told apart.
wp_insert_post( array( 'post_type' => 'post', 'post_status' => 'publish', 'post_name' => 'bai-moi-khong-chon', 'post_title' => 'Bài mới nhất không được chọn' ) );
file_put_contents( '/seed/posts.txt', implode( "\\n", $log ) . "\\nseeded\\n" );
`)
fs.writeFileSync(path.join(SEED, 'blueprint.json'), JSON.stringify({ preferredVersions: { php: '8.3', wp: '7.1.5' }, steps: [{ step: 'runPHP', code: "<?php require '/seed/seed.php';" }, { step: 'runPHP', code: "<?php require '/seed/posts.php';" }] }))
const GTAG = fs.readFileSync(path.resolve(opts['gtag-js']))

let PORT = 0
for (let p = 9960; p <= 9989; p++) { try { sh('lsof', ['-nP', `-iTCP:${p}`, '-sTCP:LISTEN']) } catch { PORT = p; break } }
const BASE = `http://127.0.0.1:${PORT}`
const m = (a, b) => ['--mount', `${a}:${b}`]
const pgOut = fs.openSync(path.join(EV, 'playground.out'), 'w')
const pg = spawn(process.execPath, [path.join(ACC, 'wrapper.mjs'), CLI, path.join(EV, 'NET-STATS.json'), 'server', '--port', String(PORT), '--php', '8.3', '--wp', '7.1.5',
  ...['gcalls-crm', 'gcalls-react-shell', 'gcalls-core', 'gcalls-measurement'].flatMap((x) => m(path.join(PL, x), `/wordpress/wp-content/plugins/${x}`)),
  ...m(path.join(SITE, 'theme'), '/wordpress/wp-content/themes/gcalls-theme'), ...m(MU, '/wordpress/wp-content/mu-plugins'), ...m(SEED, '/seed'),
  '--blueprint', path.join(SEED, 'blueprint.json')], { cwd: S, stdio: ['ignore', pgOut, pgOut] })
let stopped = false
const stop = async () => { if (stopped) return; stopped = true; pg.kill('SIGTERM'); for (let i = 0; i < 15 && pg.exitCode === null; i++) await sleep(1000); if (pg.exitCode === null) pg.kill('SIGKILL') }
const cap = setTimeout(() => { console.error('hard cap'); stop().then(() => process.exit(4)) }, 20 * 60 * 1000)
async function http(method, p, { body } = {}) {
  const res = await fetch(BASE + p, { method, redirect: 'manual', headers: body ? { 'content-type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined })
  const text = await res.text(); let json = null; try { json = JSON.parse(text) } catch { /* html */ }
  return { status: res.status, text, json, headers: res.headers }
}
const state = async () => (await http('GET', '/wp-json/gcalls-acc/v1/state')).json

function eventsOf(hits) {
  const out = []
  for (const r of hits) {
    const base = Object.fromEntries(new URL(r.url).searchParams)
    if (base.en && !(r.post ?? '').trim()) out.push({ ...base })
    for (const line of (r.post ?? '').split('\n')) { if (!line.trim()) continue; const e = { ...base, ...Object.fromEntries(new URLSearchParams(line)) }; if (e.en) out.push(e) }
  }
  // gtag sends each hit to two hosts: one logical event = (tid, _p, _s, en)
  return [...new Map(out.map((e) => [`${e.tid}|${e._p}|${e._s}|${e.en}`, e])).values()]
}
const IS_COLLECT = (u) => /\/(g\/collect|collect|ga-audiences)/.test(u) || /(google-analytics\.com|analytics\.google\.com|doubleclick\.net)/.test(u)

let browser
const external = []; const evidence = { loads: {} }
try {
  const t0 = Date.now(); let ready = false
  while (Date.now() - t0 < 300000) {
    if (pg.exitCode !== null) break
    try { if ((await fetch(BASE + '/wp-json/')).status === 200 && fs.existsSync(path.join(SEED, 'seed.txt')) && fs.existsSync(path.join(SEED, 'posts.txt'))) { ready = true; break } } catch { /* booting */ }
    await sleep(3000)
  }
  check('boot.ready', ready, `${Math.round((Date.now() - t0) / 1000)}s CRM ${crmVer} (zip ${sha(zips.crm).slice(0, 12)}) Shell ${shellVer} (zip ${sha(zips.shell).slice(0, 12)})`)
  if (!ready) throw new Error('boot failed')
  const seeded = fs.readFileSync(path.join(SEED, 'posts.txt'), 'utf8')
  check('boot.posts_seeded_with_images', POST_SLUGS.every((s) => seeded.includes(`${s} publish thumb=1`)), seeded.trim().split('\n').join(' | '))
  let st = await state()
  const eff = Object.entries(st.effective_flags).filter(([, v]) => v).map(([k]) => k).sort()
  check('lock.effective_flags_public_form_and_thankyou_only', eff.join(',') === 'public_form,thankyou', eff.join(','))

  /* -------------------- server-side: route, headers, sitemap */
  const ty = await http('GET', THANKS + '?email=probe%40example.invalid&utm_source=probe_src')
  check('server.thankyou_200', ty.status === 200, `${ty.status}`)
  check('server.x_robots_noindex', /noindex/.test(ty.headers.get('x-robots-tag') ?? ''), ty.headers.get('x-robots-tag'))
  check('server.meta_robots_noindex', /<meta name=['"]robots['"][^>]*noindex/.test(ty.text))
  // PII (the email param) and lead codes must never be echoed. utm_* is attribution that the measurement layer keeps on purpose
  // (filtered page_location, 0.4.1), so it is reported, not failed.
  const ctxOf = (re) => [...ty.text.matchAll(new RegExp(`.{0,60}(?:${re}).{0,40}`, 'g'))].map((x) => x[0].replace(/\s+/g, ' ')).slice(0, 3)
  check('server.no_pii_echo_no_gc', ctxOf('example\\.invalid|probe%40|GC-\\d').length === 0, JSON.stringify(ctxOf('example\\.invalid|probe%40|GC-\\d')))
  evidence.utmEchoInHtml = ctxOf('probe_src')
  {
    const title = (ty.text.match(/<title>([^<]*)<\/title>/) || [])[1]
    const boot = (ty.text.match(/<main class="gcalls-boot-page"[\s\S]*?<\/main>/) || [''])[0]
    const bootText = boot.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()
    evidence.serverFallback = { title, bootText, bootLinks: [...boot.matchAll(/href="([^"]+)"/g)].map((x) => x[1]) }
    check('server.title_synced', title === H1, title)
    check('server.fallback_h1_and_message', boot.includes(`<h1>${H1}</h1>`) && bootText.includes(FALLBACK_MSG), bootText.slice(0, 200))
    check('server.fallback_hotline_home', /<a href="tel:\+842873025469">Gọi hotline 028 7302 5469<\/a>/.test(boot) && />Về trang chủ<\/a>/.test(boot), evidence.serverFallback.bootLinks.join(' '))
    check('server.no_old_copy_anywhere', !OLD_COPY.test(ty.text.replace(/<script[\s\S]*?<\/script>/g, '')) && !OLD_LINK.test(boot) && !/dưới đây/.test(bootText), (ty.text.match(OLD_COPY) || boot.match(OLD_LINK) || [''])[0])
  }
  const smIdx = await http('GET', '/wp-sitemap.xml'); const subs = [...smIdx.text.matchAll(/<loc>([^<]+)<\/loc>/g)].map((x) => new URL(x[1]).pathname)
  let smAll = ''; for (const s of subs) smAll += (await http('GET', s)).text
  check('server.not_in_sitemap', smIdx.status === 200 && subs.length > 0 && !smAll.includes('cam-on-dang-ky'), `${subs.length} sub-sitemaps, ${(smAll.match(/<loc>/g) || []).length} locs`)

  browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--host-resolver-rules=MAP *google-analytics.com 0.0.0.0, MAP *analytics.google.com 0.0.0.0, MAP *doubleclick.net 0.0.0.0, MAP *.google.com.vn 0.0.0.0, MAP *.google.com 0.0.0.0'] })
  async function newCtx(width = 1440, extra = {}) {
    const ctx = await browser.newContext({ viewport: { width, height: width < 600 ? 844 : 900 }, deviceScaleFactor: width < 600 ? 2 : 1, isMobile: width < 600, hasTouch: width < 600, ...extra })
    const hits = []; const docs = []; const leaked = []; const posts = []; const errors = []
    await ctx.route('**/*', async (r) => {
      const q = r.request(); const u = new URL(q.url())
      if (u.hostname === '127.0.0.1') { if (q.method() !== 'GET') posts.push(`${q.method()} ${u.pathname}`); return r.continue() }
      if (u.hostname === 'www.googletagmanager.com' && u.pathname === '/gtag/js') return r.fulfill({ status: 200, contentType: 'application/javascript', body: GTAG })
      const rec = { url: q.url(), post: q.postData() ?? '', t: Date.now() }
      external.push(rec); if (IS_COLLECT(rec.url)) hits.push(rec)
      return r.abort()
    })
    ctx.on('requestfinished', (q) => { try { const h = new URL(q.url()).hostname; if (h !== '127.0.0.1' && h !== 'www.googletagmanager.com') leaked.push(q.url()) } catch { /* data: */ } })
    const page = await ctx.newPage()
    page.on('pageerror', (e) => errors.push(String(e.message).slice(0, 160)))
    page.on('request', (q) => { if (q.resourceType() === 'document' && q.frame() === page.mainFrame()) docs.push(q.url()) })
    return { ctx, page, hits, docs, leaked, posts, errors }
  }
  const settle = async (p) => {
    await p.waitForSelector('[data-gcalls-thank-you]', { timeout: 20000 }); await p.waitForSelector('[data-ty-posts] li', { timeout: 15000 }).catch(() => {})
    // Article images are loading=lazy: bring each into view (as a reader scrolling would) before checking they loaded.
    await p.evaluate(async () => { for (const i of document.querySelectorAll('[data-ty-posts] img')) { i.scrollIntoView({ block: 'center' }); await new Promise((r) => setTimeout(r, 250)) } scrollTo(0, 0) })
    await sleep(4500)
  }
  const tyPageViews = (hits, from = 0) => eventsOf(hits.filter((h) => h.t >= from)).filter((e) => e.en === 'page_view' && new URL(e.dl).pathname === THANKS)

  /** Content checks on a rendered thank-you page. */
  async function contentChecks(tag, w) {
    const d = await w.page.evaluate(() => {
      const root = document.querySelector('[data-gcalls-thank-you]')
      const a = (sel) => [...root.querySelectorAll(sel)].map((x) => ({ text: x.textContent.trim().replace(/\s+/g, ' '), href: x.getAttribute('href') }))
      return {
        h1: document.querySelector('h1')?.textContent?.trim(), h1count: document.querySelectorAll('h1').length,
        text: root.innerText, all: document.body.innerText, title: document.title,
        links: a('a'), products: a('#ty-products-heading ~ ul li a'), postLinks: [...root.querySelectorAll('[data-ty-posts] li h3 a')].map((x) => x.getAttribute('href')),
        postImgs: [...root.querySelectorAll('[data-ty-posts] li img')].map((i) => i.complete && i.naturalWidth > 0),
        forms: document.querySelectorAll('form, [data-lead-form]').length, buttons: [...root.querySelectorAll('button')].map((b) => b.textContent.trim()),
        header: !!document.querySelector('header'), footer: !!document.querySelector('footer'),
        robots: [...document.querySelectorAll('meta[name=robots]')].map((x) => x.content),
        storage: { local: Object.keys(localStorage), session: Object.keys(sessionStorage).filter((k) => k !== 'wpEmojiSettingsSupports') },
        url: location.href, check: !!root.querySelector('svg.lucide-check'), bg: getComputedStyle(root).backgroundColor,
        card: getComputedStyle(root.querySelector('#ty-heading').closest('div')).backgroundColor,
        confetti: !!document.querySelector('canvas, [class*=confetti]'), boot: !!document.querySelector('[data-gcalls-boot-page]'),
      }
    })
    check(`${tag}.h1_neutral`, d.h1 === 'Cảm ơn bạn đã quan tâm đến Gcalls' && d.h1count === 1, `${d.h1} (h1×${d.h1count})`)
    check(`${tag}.document_title_synced_fallback_gone`, d.title === H1 && !d.boot && !OLD_COPY.test(d.all), `title=${d.title} boot=${d.boot} old=${(d.all.match(OLD_COPY) || [''])[0]}`)
    check(`${tag}.body_copy`, d.text.includes('Nếu bạn vừa gửi yêu cầu tư vấn, đội ngũ Gcalls sẽ liên hệ qua thông tin bạn đã cung cấp để trao đổi về nhu cầu của doanh nghiệp. Trong lúc chờ, bạn có thể tìm hiểu thêm về sản phẩm và các bài viết dưới đây.'))
    check(`${tag}.no_time_promise_no_resubmit`, !/sớm nhất|trong vòng|\d+\s*(giờ|phút)|đăng ký lại|gửi lại/i.test(d.text) && d.forms === 0 && d.buttons.length === 0, `forms=${d.forms} buttons=${JSON.stringify(d.buttons)}`)
    const hot = d.links.find((l) => /^tel:/.test(l.href ?? ''))
    check(`${tag}.hotline_from_config`, hot?.href === 'tel:+842873025469' && hot.text.includes('028 7302 5469'), JSON.stringify(hot))
    check(`${tag}.home_link`, d.links.some((l) => l.href === '/' && l.text === 'Về trang chủ'))
    check(`${tag}.two_product_cards`, d.products.length === 2 && d.products[0].href === '/gcalls-plus-webphone/' && d.products[1].href === '/tong-dai-tich-hop-crm/', JSON.stringify(d.products))
    check(`${tag}.three_articles_in_order`, JSON.stringify(d.postLinks.map((h) => new URL(h).pathname)) === JSON.stringify(POST_SLUGS.map((s) => `/${s}/`)), d.postLinks.map((h) => new URL(h).pathname).join(' '))
    check(`${tag}.article_images_loaded`, d.postImgs.length === 3 && d.postImgs.every(Boolean), JSON.stringify(d.postImgs))
    check(`${tag}.see_all_blog`, d.links.some((l) => l.href === '/blog/' && l.text === 'Xem tất cả bài viết'))
    check(`${tag}.shell_header_footer`, d.header && d.footer)
    check(`${tag}.visual_tokens`, d.check && !d.confetti && d.card === 'rgb(255, 255, 255)' && d.bg !== 'rgb(255, 255, 255)' && d.bg !== 'rgba(0, 0, 0, 0)', `bg=${d.bg} card=${d.card} check=${d.check} confetti=${d.confetti}`)
    check(`${tag}.noindex_meta`, d.robots.length > 0 && d.robots.every((r) => /noindex/.test(r)), d.robots.join(' | '))
    check(`${tag}.no_gc_code_no_pii_on_page`, !/GC-\d/.test(d.all) && piiIn(d.all).length === 0 && piiIn(d.url).length === 0, piiIn(d.all).join(','))
    check(`${tag}.url_clean`, new URL(d.url).pathname === THANKS && new URL(d.url).search === '', d.url)
    check(`${tag}.no_browser_storage`, d.storage.local.length === 0 && d.storage.session.length === 0, JSON.stringify(d.storage))
    check(`${tag}.no_js_errors`, w.errors.length === 0, w.errors.join(' ; '))
    return d
  }

  /* -------------------- case A: real submit → thank-you */
  {
    const w = await newCtx(1440)
    await w.page.goto(BASE + FORM_URL, { waitUntil: 'networkidle' })
    const before = (await state()).leads
    const f = w.page.locator('form[data-lead-form]')
    await f.locator('input[name=full_name]').fill(WHO.name); await f.locator('input[name=email]').fill(WHO.email)
    await f.locator('input[name=phone]').fill(WHO.phone); await f.locator('select[name=interest_product]').selectOption('gcalls_plus_webphone')
    await f.locator('textarea[name=message]').fill(WHO.msg); await f.locator('input[name=consent]').check()
    await sleep(3500)
    const tSubmit = Date.now()
    const nav = w.page.waitForURL(BASE + THANKS, { timeout: 30000 })
    await f.locator('button[type=submit]').click()
    await nav; await settle(w.page)
    st = await state()
    check('A.one_post_201_then_thankyou', w.posts.filter((p) => p.startsWith('POST /wp-json/gcalls-crm/v1/leads')).length === 1 && w.page.url() === BASE + THANKS, `${w.posts.join(',')} → ${w.page.url()}`)
    check('A.one_new_lead_count_1', st.leads === before + 1 && st.counts.at(-1) === 1, `leads ${before}->${st.leads} count=${st.counts.at(-1)}`)
    const pv = tyPageViews(w.hits, tSubmit)
    check('A.one_thank_you_page_view', pv.length === 1 && pv[0]['ep.page_type'] === 'thank_you', pv.map((e) => `${e['ep.page_type']} dl=${e.dl}`).join(','))
    evidence.loads.A = eventsOf(w.hits).map((e) => ({ en: e.en, dl: e.dl, dr: e.dr ?? '', page_type: e['ep.page_type'] ?? null }))
    await contentChecks('A', w)
    const all = w.hits.map((h) => h.url + '\n' + h.post).join('\n')
    check('A.no_pii_in_ga_hits', piiIn(all).length === 0 && piiIn(decodeURIComponent(all.replace(/\+/g, ' '))).length === 0)
    check('A.no_lead_events', !eventsOf(w.hits).some((e) => /form_start|form_submit|generate_lead/.test(e.en)), eventsOf(w.hits).map((e) => e.en).join(','))

    /* case B: refresh the thank-you page */
    const tReload = Date.now(); const leadsBefore = (await state()).leads; const postsBefore = w.posts.length
    await w.page.reload({ waitUntil: 'networkidle' }); await settle(w.page)
    const pvB = tyPageViews(w.hits, tReload)
    check('B.refresh_no_new_lead', (await state()).leads === leadsBefore && w.posts.length === postsBefore, `leads ${leadsBefore}->${(await state()).leads} writes=${w.posts.length - postsBefore}`)
    check('B.refresh_one_thank_you_page_view', pvB.length === 1 && pvB[0]['ep.page_type'] === 'thank_you', `${pvB.length}`)
    check('A_B.nothing_left_machine', w.leaked.length === 0, w.leaked.join(' ').slice(0, 200))
    await w.ctx.close()
  }

  /* -------------------- case C: direct open at 390 / 768 / 1440 (+ layout, contact bar, screenshots) */
  for (const width of [390, 768, 1440]) {
    const w = await newCtx(width); const leadsBefore = (await state()).leads
    const t = Date.now()
    await w.page.goto(BASE + THANKS, { waitUntil: 'networkidle' }); await settle(w.page)
    const tag = `C${width}`
    check(`${tag}.direct_no_lead_no_write`, (await state()).leads === leadsBefore && w.posts.length === 0, `writes=${w.posts.join(',')}`)
    const pv = tyPageViews(w.hits, t)
    check(`${tag}.one_thank_you_page_view`, pv.length === 1 && pv[0]['ep.page_type'] === 'thank_you', `${pv.length}`)
    await contentChecks(tag, w)
    const lay = await w.page.evaluate(() => {
      const r = (el) => { const b = el.getBoundingClientRect(); return { x: Math.round(b.left), y: Math.round(b.top + scrollY), w: Math.round(b.width), h: Math.round(b.height) } }
      return { overflow: document.documentElement.scrollWidth > innerWidth + 1, sw: document.documentElement.scrollWidth,
        posts: [...document.querySelectorAll('[data-ty-posts] > li')].map(r), products: [...document.querySelectorAll('#ty-products-heading ~ ul > li')].map(r), card: r(document.querySelector('#ty-heading').closest('div')) }
    })
    const row = (cs) => cs.every((c) => c.y === cs[0].y); const col = (cs) => cs.every((c, i) => i === 0 || (c.y >= cs[i - 1].y + cs[i - 1].h && c.x === cs[0].x))
    check(`${tag}.no_horizontal_overflow`, !lay.overflow, `scrollWidth=${lay.sw}`)
    if (width === 390) check(`${tag}.stacked_vertically`, col(lay.posts) && col(lay.products), JSON.stringify({ posts: lay.posts.map((c) => [c.x, c.y]), products: lay.products.map((c) => [c.x, c.y]) }))
    if (width === 1440) check(`${tag}.articles_in_one_row`, lay.posts.length === 3 && row(lay.posts) && row(lay.products), JSON.stringify(lay.posts.map((c) => [c.x, c.y, c.w])))
    if (width === 768) check(`${tag}.tablet_grid`, lay.posts.length === 3 && lay.posts[0].y === lay.posts[1].y && lay.posts[2].y > lay.posts[0].y && row(lay.products), JSON.stringify(lay.posts.map((c) => [c.x, c.y])))
    // Floating contact: every link in the page body is reachable (centred, nothing on top) and, at the very bottom, content clears the mobile bar.
    const cover = await w.page.evaluate(async () => {
      const bad = []
      for (const a of document.querySelectorAll('[data-gcalls-thank-you] a')) {
        a.scrollIntoView({ block: 'center' }); await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))
        // First line box of the link (a wrapped title's bounding-box centre can fall between its lines).
        const b = a.getClientRects()[0]; const hit = document.elementFromPoint(b.left + Math.min(b.width / 2, 12), b.top + b.height / 2)
        if (!hit || !(a === hit || a.contains(hit))) bad.push(`${a.textContent.trim().slice(0, 30)} ← ${hit?.closest('[class]')?.className?.toString().slice(0, 40)}`)
      }
      // Desktop/tablet floating buttons: at every scroll position, no button may overlap any heading, text, card or link.
      const fc = [...document.querySelectorAll('.gcalls-floating-contact a')].filter((b) => getComputedStyle(b.closest('.gcalls-floating-contact')).display !== 'none')
      const blocks = [...document.querySelectorAll('[data-gcalls-thank-you] :is(h1, h2, h3, p, li, a)')]
      const overlaps = new Set()
      for (let y = 0; fc.length && y <= document.documentElement.scrollHeight; y += 200) {
        scrollTo(0, y); await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))
        for (const b of fc) { const f = b.getBoundingClientRect(); for (const el of blocks) { const e = el.getBoundingClientRect(); if (e.width && f.left < e.right && f.right > e.left && f.top < e.bottom && f.bottom > e.top) overlaps.add(`${el.tagName}:${el.textContent.trim().slice(0, 24)}`) } }
      }
      bad.push(...[...overlaps].slice(0, 6).map((o) => `overlap ${o}`))
      scrollTo(0, document.documentElement.scrollHeight); await new Promise((r) => setTimeout(r, 300))
      const bar = document.querySelector('.gcalls-contact-bar'); const barVisible = bar && getComputedStyle(bar).display !== 'none'
      const lastPage = [...document.querySelectorAll('[data-gcalls-thank-you] a')].at(-1).getBoundingClientRect()
      const lastFoot = document.querySelector('footer')?.getBoundingClientRect()
      const barTop = barVisible ? bar.getBoundingClientRect().top : innerHeight
      return { bad, fcButtons: fc.length, barVisible: !!barVisible, barTop: Math.round(barTop), lastFootBottom: Math.round(lastFoot?.bottom ?? 0), lastPageBottom: Math.round(lastPage.bottom) }
    })
    check(`${tag}.floating_contact_covers_nothing`, cover.bad.length === 0 && cover.lastFootBottom <= cover.barTop, `${cover.bad.join(' ; ') || 'all links clickable'}; floatingButtons=${cover.fcButtons} bar=${cover.barVisible} barTop=${cover.barTop} footerBottom=${cover.lastFootBottom}`)
    if (width === 390) check(`${tag}.mobile_contact_bar_present`, cover.barVisible)
    await w.page.evaluate(() => scrollTo(0, 0)); await sleep(400)
    await w.page.screenshot({ path: path.join(SHOTS, `thank-you-${width}-full.png`), fullPage: true })
    await w.page.screenshot({ path: path.join(SHOTS, `thank-you-${width}-top.png`) })
    if (width === 390) {
      await w.page.locator('#ty-posts-heading').scrollIntoViewIfNeeded(); await w.page.evaluate(() => scrollBy(0, 500)); await sleep(400)
      await w.page.screenshot({ path: path.join(SHOTS, 'thank-you-390-articles-with-contact-bar.png') })
    }
    check(`${tag}.nothing_left_machine`, w.leaked.length === 0, w.leaked.join(' ').slice(0, 200))
    await w.ctx.close()
  }

  /* -------------------- internal links on the page resolve locally */
  for (const p of ['/gcalls-plus-webphone/', '/tong-dai-tich-hop-crm/', '/blog/', '/', ...POST_SLUGS.map((s) => `/${s}/`)]) {
    const r = await http('GET', p); check(`links.${p}`, r.status === 200, `${r.status}`)
  }

  /** Plain-HTML fallback as a reader sees it (pre-mount or no JS). */
  const fallbackDom = (p) => p.evaluate(() => {
    const main = document.querySelector('[data-gcalls-boot-page]'); const vis = (el) => !!el && el.checkVisibility() && el.getBoundingClientRect().height > 0
    return { title: document.title, main: !!main, mainVisible: vis(main), h1: main?.querySelector('h1')?.textContent.trim(), h1count: document.querySelectorAll('h1').length,
      text: main?.innerText.replace(/\s+/g, ' ').trim() ?? '', all: document.body.innerText, links: [...(main?.querySelectorAll('a') ?? [])].map((a) => ({ text: a.textContent.trim(), href: a.getAttribute('href'), visible: vis(a) })),
      mounted: !!document.querySelector('[data-gcalls-thank-you]'), robots: [...document.querySelectorAll('meta[name=robots]')].map((x) => x.content),
      overflow: document.documentElement.scrollWidth > innerWidth + 1, header: vis(document.querySelector('header, #gcalls-header, [data-gcalls-boot-header]')) }
  })
  const fallbackChecks = (tag, f) => {
    check(`${tag}.title_synced`, f.title === H1, f.title)
    check(`${tag}.fallback_visible_h1_message`, f.main && f.mainVisible && f.h1 === H1 && f.h1count === 1 && f.text.includes(FALLBACK_MSG), f.text.slice(0, 160))
    const hot = f.links.find((l) => /^tel:/.test(l.href ?? '')); const home = f.links.find((l) => l.text === 'Về trang chủ')
    check(`${tag}.fallback_hotline_home_visible`, hot?.href === 'tel:+842873025469' && hot.text === 'Gọi hotline 028 7302 5469' && hot.visible && home?.visible && f.links.length === 2, JSON.stringify(f.links))
    check(`${tag}.no_old_copy_no_time_promise`, !OLD_COPY.test(f.all) && !OLD_LINK.test(f.text + JSON.stringify(f.links)) && !/dưới đây|trong vòng|\d+\s*(giờ|phút)/.test(f.text), (f.all.match(OLD_COPY) || f.text.match(OLD_LINK) || [''])[0])
    check(`${tag}.noindex_no_pii_no_overflow`, f.robots.length > 0 && f.robots.every((r) => /noindex/.test(r)) && !/GC-\d/.test(f.all) && piiIn(f.all).length === 0 && !f.overflow, `robots=${f.robots.join('|')} overflow=${f.overflow}`)
  }

  /* -------------------- S: React slow — Shell JS held back; the fallback shows first, then React replaces it */
  for (const width of [390, 1440]) {
    const w = await newCtx(width); const leadsBefore = (await state()).leads; const t = Date.now()
    let release; const gate = new Promise((r) => { release = r }); let held = 0
    await w.page.route(/\/plugins\/gcalls-react-shell\/.+\.js(\?|$)/, async (r) => { held++; await gate; return r.fallback() })
    await w.page.goto(BASE + THANKS, { waitUntil: 'commit' })
    await w.page.waitForSelector('[data-gcalls-boot-page] h1', { timeout: 20000 }); await sleep(2500)
    const pre = await fallbackDom(w.page)
    check(`S${width}.shell_js_held`, held > 0 && !pre.mounted, `held=${held} mounted=${pre.mounted}`)
    fallbackChecks(`S${width}.pre`, pre)
    await w.page.screenshot({ path: path.join(SHOTS, `thank-you-${width}-slow-premount.png`) })
    evidence.loads[`S${width}_pre`] = { title: pre.title, text: pre.text, links: pre.links }
    release()
    await w.page.waitForLoadState('networkidle'); await settle(w.page)
    const post = await w.page.evaluate(() => ({ boot: !!document.querySelector('[data-gcalls-boot-page]'), h1s: [...document.querySelectorAll('h1')].map((h) => h.textContent.trim()), title: document.title, all: document.body.innerText }))
    check(`S${width}.react_replaced_fallback`, !post.boot && post.h1s.length === 1 && post.h1s[0] === H1 && post.title === H1 && post.all.includes(BODY) && !OLD_COPY.test(post.all), `boot=${post.boot} h1=${post.h1s.join('|')} title=${post.title} old=${(post.all.match(OLD_COPY) || [''])[0]}`)
    const pv = tyPageViews(w.hits, t)
    check(`S${width}.one_thank_you_page_view`, pv.length === 1 && pv[0]['ep.page_type'] === 'thank_you', `${pv.length}`)
    check(`S${width}.no_lead_no_write_no_errors`, (await state()).leads === leadsBefore && w.posts.length === 0 && w.errors.length === 0, `writes=${w.posts.join(',')} errors=${w.errors.join(';')}`)
    check(`S${width}.nothing_left_machine`, w.leaked.length === 0, w.leaked.join(' ').slice(0, 200))
    await w.ctx.close()
  }

  /* -------------------- N: JavaScript disabled — the fallback is the page */
  for (const width of [390, 1440]) {
    const w = await newCtx(width, { javaScriptEnabled: false }); const leadsBefore = (await state()).leads
    const resp = await w.page.goto(BASE + THANKS, { waitUntil: 'load' }); await sleep(1500)
    const f = await fallbackDom(w.page)
    check(`N${width}.status_200_not_mounted`, resp?.status() === 200 && !f.mounted, `${resp?.status()}`)
    fallbackChecks(`N${width}`, f)
    check(`N${width}.no_ga_hit_no_write`, w.hits.length === 0 && w.posts.length === 0 && (await state()).leads === leadsBefore, `hits=${w.hits.length} writes=${w.posts.length}`)
    await w.page.screenshot({ path: path.join(SHOTS, `thank-you-${width}-nojs.png`), fullPage: true })
    evidence.loads[`N${width}`] = { title: f.title, text: f.text, links: f.links, header: f.header }
    check(`N${width}.nothing_left_machine`, w.leaked.length === 0, w.leaked.join(' ').slice(0, 200))
    await w.ctx.close()
  }

  /* -------------------- F: Shell not serving pages — CRM's theme fallback carries the same words */
  {
    const off = await http('POST', '/wp-json/gcalls-t12/v1/shell-scope', { body: { scope: 'disabled' } })
    const r = await http('GET', THANKS)
    const title = (r.text.match(/<title>([^<]*)<\/title>/) || [])[1]
    const main = (r.text.match(/<main id="gcalls-crm-thanks"[\s\S]*?<\/main>/) || [''])[0]
    const txt = main.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()
    evidence.themeFallback = { scope: off.json?.scope, title, text: txt }
    check('F.theme_fallback_served', off.json?.scope === 'disabled' && r.status === 200 && main !== '' && !r.text.includes('data-gcalls-boot-page'), `scope=${off.json?.scope} status=${r.status}`)
    check('F.title_h1_message', title === H1 && main.includes(`>${H1}</h1>`) && txt.includes(FALLBACK_MSG), `${title} | ${txt.slice(0, 120)}`)
    check('F.hotline_home_only', /href="tel:\+842873025469"[^>]*>Gọi hotline 028 7302 5469</.test(main) && /Về trang chủ/.test(main) && (main.match(/<a /g) || []).length === 2, txt)
    check('F.no_old_copy_noindex', !OLD_COPY.test(r.text.replace(/<script[\s\S]*?<\/script>/g, '')) && !OLD_LINK.test(main) && /noindex/.test(r.headers.get('x-robots-tag') ?? ''), (r.text.match(OLD_COPY) || [''])[0])
    const back = await http('POST', '/wp-json/gcalls-t12/v1/shell-scope', { body: { scope: 'all_marketing_routes' } })
    const again = await http('GET', THANKS)
    check('F.scope_restored', back.json?.scope === 'all_marketing_routes' && again.text.includes('data-gcalls-boot-page'), back.json?.scope)
  }

  /* -------------------- an article that stops being published is dropped, not linked */
  {
    const d = await http('POST', '/wp-json/gcalls-t12/v1/draft', { body: { slug: POST_SLUGS[1] } })
    const w = await newCtx(1440)
    await w.page.goto(BASE + THANKS, { waitUntil: 'networkidle' }); await settle(w.page)
    const links = await w.page.$$eval('[data-ty-posts] li h3 a', (as) => as.map((a) => new URL(a.href).pathname))
    check('D.unpublished_article_dropped', d.json?.status === 'draft' && links.length === 2 && !links.includes(`/${POST_SLUGS[1]}/`), links.join(' '))
    await w.ctx.close()
  }

  /* -------------------- flag off → 404 (CRM still owns the route) */
  const fl = await http('POST', '/wp-json/gcalls-acc/v1/flag', { body: { flag: 'thankyou', on: false } })
  const off = await http('GET', THANKS)
  check('E.flag_off_404', fl.json?.thankyou === false && off.status === 404, `${off.status}`)

  st = await state()
  check('lock.still_no_outbound', st.outbound_crm === 0 && st.mail === 0 && st.jobs === 0, `crm_http=${st.outbound_crm} mail=${st.mail} jobs=${st.jobs}`)
  check('scan.external_requests_no_pii', external.every((e) => piiIn(e.url + e.post).length === 0), `${external.length} external requests, all aborted`)
} catch (e) { check('runner.exception', false, String(e?.stack ?? e).split('\n').slice(0, 3).join(' | ')) } finally {
  await browser?.close(); await stop(); clearTimeout(cap)
  fs.writeFileSync(path.join(EV, 'GA4-EVENTS.json'), JSON.stringify(evidence, null, 2))
  fs.writeFileSync(path.join(EV, 'RESULTS.json'), JSON.stringify({ port: PORT, crm: crmVer, shell: shellVer, crmZip: sha(zips.crm), shellZip: sha(zips.shell), results }, null, 2))
  const pass = results.filter((r) => r.ok).length
  console.log(`\n${pass}/${results.length} PASS`)
  process.exit(pass === results.length ? 0 : 1)
}
