# React Shell 0.4.11 — header 1024px + privacy page in the Shell layout

Status 2026-12-01: **DEPLOYED to gcalls.co ~09:30 +07 (owner-approved).** See "Deploy record" below.
Base: Shell 0.4.10 as live (`feature/gcalls-crm-0.1.0`, which carries the CRM form), not the old
`hotfix/gcalls-react-shell-0.4.9` header lineage. CRM 0.1.2, API, guard, DB, policy text and CRM config are untouched.

## Root cause (measured on production, Shell 0.4.10, 2026-11-30)

Headless Chrome at exact CSS viewports, zoom 1, anonymous:
- The desktop nav switched on at `(min-width: 48rem)` = 768px **at a 16px root font**. Being rem, a browser
  with a larger default text size (or zoom that shrinks the CSS viewport below 768) gets the menu button on a
  wide screen. That button was the `lucide-ellipsis` (three dots).
- The button is also forced when the nav has no box or throws (fail-safe from 0.4.7) — kept.
- 768–1179px: all six groups rendered but wrapped (nav 56px tall instead of 36px).
- `/chinh-sach-bao-mat/` was not a Shell route, so it rendered with the theme's `#gcalls-header` and footer.

## Change

| Area | 0.4.11 |
|---|---|
| Breakpoint | `(min-width: 1024px)` in px (React header, DesktopNav, MobileMenu, no-JS boot header CSS) |
| 1024–1279 | link padding `px-2`, container `px-6`, CTA `px-4`, `whitespace-nowrap`; ≥1280 unchanged |
| Below 1024 | hamburger (`lucide-menu`, 3 bars); CTA still shown 768–1023 |
| Fail-safe | unchanged: nav fault → menu button at any width; no-JS `<details>` menu below 1024 |
| Privacy page | PHP serves `/chinh-sach-bao-mat/` through the Shell document only if it is a published, non-password page at that exact permalink and scope = all; text read from the DB each request (`wp_kses_post`), also printed as plain HTML for no-JS. React renders it in `SiteLayout` (shared header/footer), centred `max-width: 920px`, 20px side padding on mobile, left-aligned, table scrolls alone. Title/robots/canonical stay Rank Math's. routes.json unchanged (38); any other unknown path is still the 404 page. |

## Package

`wordpress/dist/gcalls-react-shell-0.4.11.zip` — sha256 `da347b2a0f2c67f5cf6b5a81190a68bdcaf347c133dca862fd211e9642adf73a`
(112 files, `package:react-shell` @ 37e27f6). Copy + evidence: `Gcalls/GCALLS-CRM-RECOVERY-20261126/task-5-shell-0.4.11/`.

## Tests (all from the release ZIPs, real WordPress 7.1.5 / PHP 8.3 Playground)

- CRM storage-only acceptance with CRM 0.1.2 + Shell 0.4.11: **67/67** (form, consent, dedupe, DB failure, permissions, no PII, no outbound).
- `wordpress/tests/shell-0.4.11/visual.mjs`: **418/418** — `/`, `/lien-he/`, `/chinh-sach-bao-mat/` × 390/768/1024/1280/1440 ×
  anonymous + admin bar: menu mode, six groups on ONE line + CTA ≥1024, hamburger <1024, language switcher, no page
  overflow, footer, Call/Messenger, header below the admin bar, form + unticked consent + link `/chinh-sach-bao-mat/` `_blank`,
  policy = WordPress text (approved HTML sha 22c9a996…), title, date 30/11/2026, centred block, padding, table scroll, GA4
  dataLayer (anonymous; logged-in gets no tag, as production). Plus: no-JS fallback header + text, nav-fault fail-safe at
  1280, root font 20px keeps desktop at 1280, hamburger panel lists all groups + CTA, unknown path still 404.
- `test:header` 38/38, `test:header-admin-bar` 35/35, `test:cta` PASS, `test:measurement` PASS, `tsc -b` 0, `wp:lint` 0.
  `eslint src` reports 1 pre-existing error in `useAdminBarOffset.ts` (untouched; same on 0.4.10).
- No lead was submitted on production.

Screenshots: `task-5-shell-0.4.11/evidence-visual/screenshots/` (37 files; `*.full.png` = full policy page).

## Deploy (after owner approval only)

1. Snapshot `wp-content/plugins/gcalls-react-shell` (tar + SHA256) outside webroot.
2. wp-admin → Plugins → Upload `gcalls-react-shell-0.4.11.zip` → Replace current. Nothing else changes.
3. Check: `/chinh-sach-bao-mat/` 200 with Shell header/footer and the same text; `/lien-he/` form `enabled:true`, consent
   link; 38 routes 200; widths 390/1024/1440.

## Rollback

Upload `gcalls-react-shell-0.4.10.zip` (sha256 `ecbe0503…`, = live now) with Replace current. The privacy page then
renders with the theme again; its content is untouched either way.

## Deploy record (2026-12-01)

- Pre-check: live `Version: 0.4.10`, bundle `main-BlXqTzmp.js`. Snapshot outside webroot:
  `~/gcalls-next-private/snapshots/pre-shell-0411-20261201-022948/gcalls-react-shell-0.4.10.tgz` (sha256sum -c OK).
- wp-admin upload of `gcalls-react-shell-0.4.11.zip` (sha256 da347b2a…, 756032 bytes) → Replace current → "cập nhật thành công".
- Installed tree = ZIP tree (sorted per-file sha256 → `88c897af…`, 112 files both sides). Shell 0.4.11 active, CRM 0.1.2 active.
- Live check `wordpress/tests/shell-0.4.11/live.mjs` (read-only, GA collect aborted, no form submit): **213/213 PASS**;
  38 routes + privacy 200; leads GET 404, health 401. Owner Chrome (1665 CSS px, DPR 2, root 16px, admin bar):
  desktop mode, header top 32, privacy block 373/373 px margins, width 920, no overflow.
- CRM after deploy unchanged: leads 1, submissions 1, jobs 0, CRM cron 0, public_form 1, other flags 0.
- Evidence: `task-5-shell-0.4.11/evidence-live-after-deploy/`, `LIVE-OUTPUT.txt`.
