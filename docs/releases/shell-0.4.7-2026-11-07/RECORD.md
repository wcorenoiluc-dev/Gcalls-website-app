# React Shell 0.4.7 — site-wide contact, 6-language switcher, header fail-safe

Deployed to gcalls.co 2026-11-07 ~03:20 UTC (10:20 ICT) via wp-admin "Upload plugin → Replace current with uploaded".
Branch `hotfix/gcalls-react-shell-0.4.7` from live 0.4.4 lineage `01ef524`.
0.4.5 / 0.4.6 are the unreleased form lane and are not part of this release.

## Why

The owner reported a header showing only the logo (screenshot `image(20261106-233933).png`). That state did not reproduce in Browser 1 at any width, logged in or out.

Two proven gaps:
1. The language switcher rendered nothing while only `vi` was public.
2. There were no call or Messenger buttons on theme-rendered pages: blog posts, archives, search.

The 0.4.4 header also had no fail-safe. Injecting one stylesheet outside any `@layer` with `.hidden{display:none}` reproduced the screenshot exactly at 1440 px: logo, no menu, no hamburger, no switcher, no buttons. A slow or missing bundle left the header blank. This proves the mechanism can happen. It does not prove it is what happened on the owner's machine.

Historical check at 23:39:33 ICT on 2026-11-06 could not be done:
- live asset `Last-Modified` is normalised to 2020-01-01;
- this session has no cPanel/log access;
- `WP_DEBUG_LOG` is off.

## What changed

- Contact widget is one server-rendered implementation, printed in `wp_footer` on every public page. React's copy was removed, so it cannot render twice and does not depend on the bundle, Polylang, Content Studio, Core/forms or config.
- Language switcher is in the header at every width. VI is the current language. EN, TH, JA, KO and ZH show "Đang cập nhật" and are `aria-disabled` buttons with no href, so they add no URL, no hreflang and no sitemap entry. The PHP renders the same markup on theme pages and moves it into `#gcalls-header`.
- Header fail-safe:
  - the menu button shows whenever the desktop nav has no usable box (measured on layout, then via a ResizeObserver);
  - the nav and switcher sit in error boundaries;
  - a pre-mount header (logo, menu, switcher) is printed inside `#root`;
  - on theme pages a plugin fallback menu appears if the theme nav and theme toggle are both hidden.
- The header no longer transitions `top`, so it no longer slides out from under the admin bar on mount.
- `public-ui.json` is generated from the TS sources. The PHP fallback constants are checked by `scripts/i18n-contract.mjs`.

## Evidence (files in Gcalls/shell-0.4.7-release-20261107/)

| Gate | Result |
|---|---|
| Negative control, 0.4.4 fixture (`public-ui-audit --faults`) | 0/124, exit 1, 7 logo-only states detected |
| 0.4.7 fixture, anonymous / logged in (16 widths, 6 pages, 7 faults) | 124/124 · 124/124, 0 logo-only |
| i18n-contract · header-nav · header-admin-bar · CTA · verify:shell · php-lint | 41/41 · 38/38 · 35/35 · PASS · 38 routes/82 chunks · 0 problems |
| Build | 2 clean builds from fresh worktrees: ZIP sha256 `856d6de9…` identical, file tree identical |
| Secret scan / form-lane markers | 0 / 0 (`LeadForm` = same 4 files as live 0.4.4) |
| Live HTML | `main-B-Zk18z7.js` + `main-DJw7PcvH.css`, `public-ui.{css,js}?ver=0.4.7`; file hashes = build |
| Live server-side sweep (`live-public-ui-sweep.mjs`) | 220/220: sitemap 220, KEEP_200 173, theme-rendered 182, shell 38. One widget, tel + Messenger, switcher, 0 hreflang, 0 fatal, 0 `cdn.cdn`/`cdn.gcalls.co`/bit.ly/0898587099 |
| Live SEO (`vi-seo-baseline --diff`) | DIFFS 0. 220/220 200, canonical self 220, hreflang 0, 301 43/43, 410 20/20, hidden prefixes 404 |
| Live 38 routes × 3 viewports (anonymous) | 114/114 |
| Live anonymous, 6 pages (3 Shell + post/category/search) × 16 widths + 7 faults | 124/124, 0 logo-only |
| Browser 1 logged in (gcalls_owner, admin bar 32/46) | 75/75 (5 pages × 15 widths); real window 1680×938, DPR 2, zoom 1: full header; switcher keyboard/Escape/no-navigation PASS; hamburger 44×44 Escape + focus return PASS |
| Content Studio | content-manifest.json byte-identical; contract 78 slots / 7 groups, 0 orphan/missing; live admin loads, 38 routes, no draft |
| customersuccess.vn | 200 |

Cache: HTML is `no-store`, `WP_CACHE` is off, no page-cache plugin, `www` is Cloudflare DYNAMIC (301 only). New asset URLs, so nothing needed purging and nothing was purged.

## Rollback

`snapshot-live-0.4.4/gcalls-react-shell-0.4.4-rollback.zip` (sha256 `21f99ffd…`). Its `dist/manifest.json`, `content-manifest.json` and both entry assets are byte-identical to live 0.4.4. To roll back, upload it through the same wp-admin flow and replace. Kept. Do not delete.

## Merge into the form lane (do NOT deploy in this lane)

1. `git checkout feature/gcalls-lead-form-email-20261104 && git merge hotfix/gcalls-react-shell-0.4.7`
2. Expected conflicts:
   - `gcalls-react-shell.php`: version header and constant → set **0.4.8**;
   - `Header.tsx` / `MobileMenu.tsx` / `LanguageSwitcher.tsx`: keep 0.4.7's fail-safe and switcher, re-apply the form lane's CTA changes;
   - `SiteLayout.tsx`: keep FloatingContact removed.
3. Do not re-add React `FloatingContact`. Contact is now PHP (`class-react-shell-public-ui.php`).
4. Run `npm run build:wordpress`, `node scripts/public-ui-audit.mjs --faults` on a fixture, then `npm run test:lead-contract` and `npm run test:lead-ui`.
5. Release the form lane as Shell **0.4.8** (or the next unused number).
