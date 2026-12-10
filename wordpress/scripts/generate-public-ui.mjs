#!/usr/bin/env node
/**
 * Generates gcalls-react-shell/public-ui.json — the data the plugin's PHP needs
 * to render the site-wide public UI (contact widget, theme-page language
 * switcher, pre-mount fallback header) WITHOUT a second hand-written copy:
 *
 *   contact     <- src/config/navigation.ts (via the theme navigation.json the
 *                  previous build step generates from it)
 *   navGroups   <- same
 *   primaryCta  <- same
 *   locales     <- src/i18n/locales.ts (LOCALES)
 *   strings     <- src/i18n/messages/vi.ts (contact.* and lang.* keys)
 *
 * Run after generate-theme-navigation.mjs (build:wordpress does).
 * The PHP keeps a tiny hard-coded fallback (VI + the two contact links) for
 * the case where this file is missing or corrupt; scripts/i18n-contract.mjs
 * checks that fallback against this file.
 */
import { readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const WP_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const ROOT = path.resolve(WP_DIR, '..')
const NAV_JSON = path.join(WP_DIR, 'wp-content/themes/gcalls-theme/assets/data/navigation.json')
const LOCALES_TS = path.join(ROOT, 'src/i18n/locales.ts')
const VI_TS = path.join(ROOT, 'src/i18n/messages/vi.ts')
const OUT = path.join(WP_DIR, 'wp-content/plugins/gcalls-react-shell/public-ui.json')

const nav = JSON.parse(await readFile(NAV_JSON, 'utf8'))
const localesSrc = await readFile(LOCALES_TS, 'utf8')
const viSrc = await readFile(VI_TS, 'utf8')

const problems = []

/* LOCALES: one `{ code: 'vi', ... }` object per line inside the LOCALES array. */
const block = localesSrc.slice(localesSrc.indexOf('export const LOCALES'), localesSrc.indexOf('] as const'))
const locales = []
for (const m of block.matchAll(/\{([^{}]+)\}/g)) {
  const field = (k) => {
    const f = m[1].match(new RegExp(`\\b${k}:\\s*(?:'([^']*)'|(true|false))`))
    return f ? (f[1] !== undefined ? f[1] : f[2] === 'true') : undefined
  }
  const loc = { code: field('code'), bcp47: field('bcp47'), prefix: field('prefix'), label: field('label'), name: field('name'), public: field('public') }
  if (Object.values(loc).some((v) => v === undefined)) problems.push(`unparsed locale: ${m[1].trim().slice(0, 60)}`)
  locales.push(loc)
}
if (locales.length !== 6) problems.push(`expected 6 locales, parsed ${locales.length}`)
if (!locales.some((l) => l.code === 'vi' && l.public === true)) problems.push('vi must be public')

/* vi strings needed server-side. */
const strings = {}
for (const m of viSrc.matchAll(/^\s*'((?:contact|lang)\.[a-zA-Z.]+)':\s*'([^']*)'/gm)) strings[m[1]] = m[2]
for (const k of ['contact.call.label', 'contact.call.short', 'contact.call.aria', 'contact.messenger.label', 'contact.messenger.short', 'contact.messenger.aria', 'contact.zalo.label', 'contact.zalo.short', 'contact.zalo.aria', 'contact.group.aria', 'contact.collapse', 'contact.expand', 'lang.switcher.aria', 'lang.current', 'lang.pending', 'lang.menu.fallback']) {
  if (!strings[k]) problems.push(`missing vi string ${k}`)
}

const contact = { phone: nav.contact?.phone, phoneHref: nav.contact?.phoneHref }
const navSrc = await readFile(path.join(ROOT, 'src/config/navigation.ts'), 'utf8')
const messenger = navSrc.match(/messengerHref:\s*'([^']+)'/)
contact.messengerHref = messenger ? messenger[1] : undefined
const zalo = navSrc.match(/zaloHref:\s*'([^']+)'/)
contact.zaloHref = zalo ? zalo[1] : undefined
if (contact.phoneHref !== 'tel:+842873025469') problems.push(`phoneHref is ${contact.phoneHref}`)
if (contact.messengerHref !== 'https://m.me/gcallsvietnam') problems.push(`messengerHref is ${contact.messengerHref}`)
if (contact.zaloHref !== 'https://zalo.me/2550381247068031429') problems.push(`zaloHref is ${contact.zaloHref}`)
if (!Array.isArray(nav.navGroups) || nav.navGroups.length < 3) problems.push('navGroups missing')

if (problems.length) {
  console.error('generate-public-ui: refusing to write')
  for (const p of problems) console.error(`  FAIL ${p}`)
  process.exit(1)
}

const payload = {
  note: 'Generated file — do not edit. Run: node wordpress/scripts/generate-public-ui.mjs',
  contact,
  primaryCta: nav.primaryCta,
  navGroups: nav.navGroups.map((g) => ({ label: g.label, path: g.path })),
  locales,
  strings,
}
await writeFile(OUT, JSON.stringify(payload, null, 2) + '\n', 'utf8')
console.log(`generate-public-ui: ${locales.length} locales (${locales.filter((l) => l.public).map((l) => l.code).join(',')} public), ${payload.navGroups.length} nav groups → ${path.relative(ROOT, OUT)}`)
