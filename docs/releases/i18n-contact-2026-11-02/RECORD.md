# gcalls.co — floating contact + multilingual foundation (2026-11-02)

Scope verified: turboweb-102303 cPanel, account `fdmibjophosting`, docroot
`/home/fdmibjophosting/public_html`, DB `fdmibjophosting_gnext` (prefix `Qyr_default`),
PHP 8.3.36, WP 7.1.3. Not touched: DB `_74`, `public_html-old-*`, the demo/rehearsal
hosts, account `xvfjmtpchosting`, the legacy-backup lane. Core stays 0.10.12; the lead
form is not deployed.

## Snapshots (outside webroot, dir 700 / files 600, SHA256SUMS inside)

| when | path | contents |
|---|---|---|
| Phase 0 | `~/gcalls-next-private/snapshots/pre-i18n-contact-20261102-124020` | gnext.sql.gz, config-guard.tar.gz, react-shell-0.4.2.tar.gz, plugins-themes.csv |
| before Polylang | `~/gcalls-next-private/snapshots/pre-polylang-20261102-140625` | gnext.sql.gz (db965e39…), plugins.tar.gz incl. mu-plugins (dd256109…), plugins.csv |

Rollback dirs: `rollback-gcalls-react-shell-0.4.2`, `-0.4.3`; guard backups
`gcalls-staging-guard.php.pre-wporg`, `p3/gcalls-i18n-guard.php.v1|v2-live`.
`guard-switches.txt` unchanged (mail http cron forms trackers).

## Phase 1 — "Plugin → Thêm plugin"

Root cause **GUARD_BLOCK**: mu-plugin `gcalls-staging-guard` (`http` switch) answered
every `pre_http_request` to a foreign host with "Outbound HTTP blocked on staging."
(101 api.wordpress.org blocks in guard.log). DNS, TLS (curl 8.22 / OpenSSL 1.1.1w) and
`DISALLOW_FILE_MODS` (undefined) were fine.

Fix — narrow allowlist in section 3 of the guard (`scripts/guard-wporg-patch.php`):
HTTPS GET/HEAD only, no port/userinfo, `api.wordpress.org` `/plugins/info/` +
`/translations/`, `downloads.wordpress.org` `/plugin/` + `/translation/`; for those
requests cookies are emptied, Authorization/Cookie/Referer stripped, redirection 0,
`reject_unsafe_urls`, UA `WordPress/<ver>` (no site URL). Everything else stays blocked
(update-check POST, version-check, http://, HubSpot, GA, IndexNow, Elementor, look-alike
hosts, other api.wordpress.org paths). `scripts/guard-test.php`: 14/14, rerun at Phase 6.
Plugin search "Polylang" → 1,796 results, first = Polylang by Chouby.

## Phase 2 — floating contact (React Shell 0.4.3, commit 9c90a58)

ZIP sha256 `62d9e6c223682bbf18b79f231932ed9345f645fff31ebcec4f402904930fc981`.
Hotline `tel:+842873025469` ("028 7302 5469"), Messenger `https://m.me/gcallsvietnam`
(target _blank, noopener noreferrer). No SDK, no pixel, no analytics events (no approved
analytics mechanism exists on the site). Desktop: fixed bottom-right, hover/focus labels
"Gọi Gcalls" / "Nhắn Messenger", collapse toggle. Mobile: two-button bar "Gọi ngay" /
"Messenger" with safe-area padding, in-flow spacer, hidden while a text field has focus,
covered by the mobile menu.

Messenger destination: page id 969393256531582 → og:url facebook.com/gcallsvietnam/
(Fanpage "Gcalls - Giải pháp tổng đài CSKH và bán hàng"). Desktop logged-out → messenger.com
login `next=/t/969393256531582`; mobile (iPhone 13 emulation) → m.facebook.com/msg/969393256531582.
**Desktop logged-in not tested** (no Facebook session may be created by the agent) — owner check.

Tests: `contact-widget-audit` 234/0 locally and on https://gcalls.co (38 routes × 3
viewports, anon + admin-bar); control `--break=no-spacer` fires. `test:cta` 38×3 pass —
the guard now re-probes controls covered by *fixed* chrome with the control centred;
control `--break-fixed-overlay` fails 6/6. `test:header`, `test:header-admin-bar` 35/35.

## Phase 3 — Polylang 3.9.1 (official, wordpress.org)

Installed through the plugin directory (allowlist above); 544/544 files match
`https://downloads.wordpress.org/plugin-checksums/polylang/3.9.1.json`
(`polylang-3.9.1.sha256`). Requires WP 6.8 / PHP 7.4, tested 7.1.4. Pre-tested on a
WordPress Playground fixture with Rank Math 1.0.276 + Shell + Content Studio
(`fixture/`): Vietnamese URLs, canonical, REST and Rank Math sitemaps identical.

Configuration (`scripts/pll-configure.php`): vi (default, root, `hide_default`), en_US
`/en/`, th `/th/`, ja `/ja/`, ko_KR `/ko/`, zh_CN `/zh-hans/`; directory URLs, browser
detection off, media support off (no duplicated media), 298 objects assigned to vi, no
translations created.

Polylang free has no "hidden language" and does not filter REST by language, so
mu-plugin **`gcalls-i18n-guard.php`** (source `wordpress/wp-content/mu-plugins/`, live
v3 sha `c759beab…`) owns visibility: option `gcalls_public_languages` = `['vi']`;
anonymous requests in a hidden language → 404 (editors: preview with noindex);
`pll_translation_url` empty for hidden languages (so no hreflang, no Polylang switcher
entry, no Rank Math `og:locale:alternate` — the front page advertised 5 before v3);
Rank Math sitemap entries of hidden languages dropped; REST `?lang=` filter on
posts/pages, hidden-language content closed to anonymous collection and single reads;
`/pll/v1` editor-only; `PLL_COOKIE=false`.

## Phase 4 — React Shell 0.4.4 (commit ef6d84b)

ZIP sha256 `21f99ffd647a9108b5c87d39ae41c8acc127d0bea606b2ba7dd8c70008aeefd6`.
`src/i18n` locale resolver + Vietnamese catalogue (fallback, never machine translated),
`routes.ts` registry (empty → no fake URLs), `LanguageSwitcher` in header + mobile menu
(labels VI, EN, TH, 日本語, 한국어, 简体中文) rendering only when ≥2 locales are public and
the page has an approved translation — inert today; posts REST sends `lang=<slug>`.
Translation manifest `docs/i18n/TRANSLATION-MANIFEST.tsv` (key, vi, missing, route,
owner, status, note — 26 keys) + `docs/i18n/APPROVED.tsv`; `i18n-manifest --check` fails
on any translation without an owner approval row. `i18n-contract` 25/25 (control: EN
public → fail). Header/mobile-menu DOM identical to live 0.4.3 on 114 route/viewport pairs.

## Phase 5 — SEO (live, `scripts/vi-seo-baseline.mjs`, diff vs pre-Polylang)

220/220 sitemap URLs 200, canonical self 220/220, hreflang 0 (no public translation, so
no x-default either), og:locale:alternate 0, schema inLanguage `vi`, og:locale vi_VN,
43/43 × 301 to the mapped destination, 20/20 × 410, robots.txt unchanged, no per-language
sitemap (`/en/sitemap_index.xml` 404), hidden prefixes 404. **DIFFS 0.**

## Known / out of scope

- `/favicon.ico` 404 — pre-existing, no Site Icon; recorded only.
- WP 7.1.4 available — not updated in this lane.
- Polylang admin notices ("translate your static front page", setup wizard) are expected
  and left alone: no translation is created without owner approval.
