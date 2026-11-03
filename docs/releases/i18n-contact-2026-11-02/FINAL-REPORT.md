# FINAL REPORT — floating contact + i18n foundation acceptance (2026-11-04)

Resumed from `CHECKPOINT.md` (commit d06b0a5, `PAUSED_BY_OWNER_SAFE_CHECKPOINT`, Phase 6).
Phases 0–5 were not re-run. No write was made to the site, DB, options, plugins or Content Studio
in this run (read-only wp-cli + browser + public HTTP only). Not touched: DB `_74`,
`public_html-old-*`, demo/rehearsal hosts, account `xvfjmtpchosting`, legacy backup lane,
form / HubSpot / SMTP / Cloudflare / translations.

## Resume 0 — preflight (server, read-only, cPanel Terminal)

| check | result |
|---|---|
| identity | `fdmibjophosting@turboweb-102303.inet.vn` |
| docroot | `/home/fdmibjophosting/public_html` (pwd -P) |
| DB / prefix | `fdmibjophosting_gnext` / `Qyr_default` |
| home / siteurl | `https://gcalls.co` / `https://gcalls.co` |
| PHP / WP | 8.3.36 / 7.1.3 (7.1.4 available, not updated) |
| active plugins | elementor 4.2.3, gcalls-content-studio 0.3.0, gcalls-core 0.10.12, gcalls-react-shell 0.4.4, polylang 3.9.1, seo-by-rank-math 1.0.276, updraftplus 1.26.7 — identical to `snapshots/pre-polylang-…/plugins.csv` + Polylang |
| theme | gcalls-theme 0.8.8 |
| mu-plugins sha256 (16) | i18n-guard `c759beab52ef3959` (= repo source, = checkpoint v3), staging-guard `f570e245bd0c84b7`, production-tweaks `df6ec6e4141c436d` |
| guard-switches.txt | present, mode 600, `mail http cron forms trackers`, sha `d6532e624f0b66ce`, mtime 2026-11-02 |
| files changed in docroot after 2026-11-02 16:53 (excl. uploads/cache/error_log/.git) | **0**; uploads newer than checkpoint: 0 |
| maintenance / `stage-*` | none / none |
| processes | only terminal bash + lsphp |
| cutover.log tail | `16:52:07 PAUSED_BY_OWNER_SAFE_CHECKPOINT … repo=d06b0a5 no-writes-in-flight` (last entry) |
| error_log | 14 lines, **fatal 0**, all `PHP Warning: Module "dom" is already loaded` (CLI ini; new lines coincide with this run's wp-cli calls) |
| guard-test.php | **14/14 PASS** |
| Shell bundle | live `main-VOnWeAmy.js` / `main--4grI9Im.css` sha256 = repo 0.4.4 build |
| Content Studio | manifest v3 / schema 2, 38 pages, 78 image slots — sorted slot-id list sha256 `c78c4a7a…` identical to `src/content/mediaContract.ts` (78 slots, 7 groupIds); CS audit log newest entry 2026-10-03 (no writes since) |
| Polylang | languages vi (default), en_US, th, ja, ko_KR, zh_CN; `hide_default` true, browser detection off, media support off |
| `gcalls_public_languages` | option **not stored**; guard reads `get_option(…, ['vi'])` → effective `['vi']`. No script ever wrote it; RECORD.md wording "option = ['vi']" means the effective value. Not drift. |
| DISALLOW_FILE_MODS | undefined (unchanged) |
| rollbacks | `rollback-gcalls-react-shell-0.4.1/0.4.2/0.4.3`, `snapshots/pre-i18n-contact-20261102-124020`, `pre-polylang-20261102-140625`, `pre-media-form-20261102-110811`, `~/public_html-old-20261102-080416`, DB `fdmibjophosting_74` listed by UAPI — all present |

`RESUME_PREFLIGHT=PASS`, `DRIFT_STATUS=NONE`.

## Phase 6A — acceptance

Public (anonymous, run 2026-11-04 before server access, fresh — not reused):
`contact-widget-audit` 234/0 (38 × 3, anon + admin-bar) · `header-nav-audit` 38/38 · 
`header-admin-bar-audit` 35/35 · `cta-contrast-audit` 114/114 (`cta-live.json`) ·
`blog-archive-audit` 220/220 · `vi-seo-baseline` DIFFS 0 vs `vi-seo-before.json` (`vi-seo-after.json`) ·
`i18n-contract` 25/25 · `i18n-manifest --check` 0 problems ·
`blog-batch-verify` 163/163, 1,819 images, 0 failures ·
220-URL scan (`content-scan-220.json`): old hotline 0, bit.ly 0, dead CDN 0, Facebook SDK 0, Pixel 0, third-party `<script src>` 0.

Authenticated (owner's wp-admin session, same-origin iframes, `authenticated-sweep.tsv`):
114/114 PASS (38 routes × desktop 1440 / tablet 768 / mobile 390) — React mounted, admin bar
present, header never under a fixed admin bar, ≥1 visible phone + Messenger control with exact
hrefs, every control ≥ 44×44, no horizontal overflow, no broken image, no JS error, no
wrong-host link. Third-party hosts seen: `fonts.googleapis.com`, `fonts.gstatic.com`
(site fonts, also anonymous) and `secure.gravatar.com` (admin-bar avatar, logged-in only) —
no tracker, no Facebook.

Keyboard (real key events, logged in, desktop): header "Sản phẩm" Enter → `aria-expanded=true`
with `:focus-visible`; Escape → closed, focus returned to the trigger. Tab from "Liên hệ" →
phone button (`:focus-visible`, outline 3px, label "Gọi hotline Gcalls 028 7302 5469") → Messenger
(`:focus-visible`, `target=_blank`, `rel="noopener noreferrer"`). Motion is `motion-safe:` only.

wp-admin: dashboard, profile.php, Content Studio (loads with live preview) — no visible error
notice (dashboard's community-events error node is WordPress's hidden template), console errors 0.

## Phase 6B — plugin directory + guard

`plugin-install.php` lists the featured catalogue (8 cards); search "Polylang" → 1,815 results,
first Polylang by Chouby. Nothing installed. Allowlist (staging guard lines 84–85):
`api.wordpress.org` `/plugins/info/`, `/translations/`; `downloads.wordpress.org` `/plugin/`,
`/translation/` — no wildcard. guard-test: args sanitized (cookies 0, Authorization 0,
redirection 0, UA without site), blocked: plugins/update-check POST, plugins/info POST,
core version-check, http://, HubSpot forms, Google Analytics, IndexNow, Elementor assets,
look-alike host, other wordpress.org paths. Mail / cron / forms / trackers switches unchanged.

## Phase 6C — owner Messenger test

Owner clicked the Messenger button on https://gcalls.co/ in Chrome logged in to Facebook
(2026-11-04) and confirmed all four points: opens Messenger, correct Fanpage Gcalls, no other
profile/page, conversation can be started. No message sent.

## Phase 6D — final regression (after the Messenger test)

`/` 200, `/blog/` 200, `/wp-admin/` 302 → login (200 authenticated), `/sitemap_index.xml` 200,
`/en/` 404, customersuccess.vn 200, error_log fatal 0, no maintenance, 0 files changed, guard
hashes unchanged, rollbacks 7/7 present. `/favicon.ico` 404 — pre-existing brand backlog (no
Site Icon), not fixed.

## Rollback (unchanged from CHECKPOINT.md)

- Shell: `mv ~/public_html/wp-content/plugins/gcalls-react-shell <aside> && mv ~/gcalls-next-private/rollback-gcalls-react-shell-0.4.3 ~/public_html/wp-content/plugins/gcalls-react-shell` (also 0.4.2, 0.4.1).
- Messenger only: there is no runtime switch; rollback = Shell 0.4.2 (pre-widget, also removes the hotline button) or a rebuilt Shell without the Messenger control.
- Polylang off: `~/gcalls-next-private/wp plugin deactivate polylang`; DB restore `snapshots/pre-polylang-20261102-140625/gnext.sql.gz`.
- i18n guard: `~/gcalls-next-private/p3/gcalls-i18n-guard.php.v1|v2-live|v3`.
- Staging guard: `~/gcalls-next-private/gcalls-staging-guard.php.pre-wporg`. Never delete `guard-switches.txt`.
- Cutover: `~/public_html-old-20261102-080416` + DB `fdmibjophosting_74`.

## Keys

```
RESUME_CHECKPOINT=d06b0a5
RESUME_PREFLIGHT=PASS
DRIFT_STATUS=NONE
SERVER_IDENTITY=fdmibjophosting@turboweb-102303.inet.vn
DOCROOT=/home/fdmibjophosting/public_html
DATABASE=fdmibjophosting_gnext
PREFIX=Qyr_default
PHP_VERSION=8.3.36
SHELL_VERSION=0.4.4 (bundle hash = repo build)
POLYLANG_VERSION=3.9.1
CONTENT_STUDIO_STATUS=PASS 0.3.0 — 38 routes / 78 of 78 slots / 7 of 7 groups, no writes since 2026-10-03
GUARD_TEST=14/14
WORDPRESS_ORG_ALLOWLIST=api.wordpress.org{/plugins/info/,/translations/}, downloads.wordpress.org{/plugin/,/translation/}; GET/HEAD, HTTPS, no wildcard
PLUGIN_DIRECTORY_STATUS=PASS (catalogue + search, nothing installed)
ERROR_LOG_STATUS=PASS (fatal 0; only CLI "dom already loaded" warnings)
ROLLBACK_STATUS=PASS (Shell 0.4.1/0.4.2/0.4.3, 3 snapshots, public_html-old, DB _74)
PHONE_BUTTON_STATUS=PASS (028 7302 5469 → tel:+842873025469)
MESSENGER_RENDER_STATUS=PASS (https://m.me/gcallsvietnam, _blank, noopener noreferrer)
MESSENGER_AUTHENTICATED_STATUS=PASS (owner-confirmed 2026-11-04)
PUBLIC_LANGUAGES=vi
HIDDEN_LANGUAGES=en,th,ja,ko,zh-hans (404 anonymous, no hreflang, no sitemap)
LANGUAGE_SWITCHER_STATUS=INERT (not shown to visitors)
SITEMAP_STATUS=220/220 200, canonical self 220, DIFFS 0; redirects 43/43; 410 20/20
ROUTES_PASS=38/38
VIEWPORTS_PASS=3/3
CONSOLE_STATUS=PASS (0 errors anonymous + authenticated)
FORM_STATUS=NOT_DEPLOYED (out of scope)
HUBSPOT_STATUS=BLOCKED_BY_GUARD (out of scope)
SMTP_STATUS=BLOCKED_BY_GUARD (out of scope)
CLOUDFLARE_STATUS=NOT_TOUCHED
FINAL_STATUS=LIVE_CONTACT_I18N_FOUNDATION_ACCEPTED
```
