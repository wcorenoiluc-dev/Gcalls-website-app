# CHECKPOINT — paused by owner (2026-11-02 ~16:50 ICT)

FINAL_STATUS = PAUSED_BY_OWNER_SAFE_CHECKPOINT

## Where it stopped
Phase 6 (acceptance) — the live read-only audit batch was stopped mid-run (no writes).
No write operation was in flight; the last write was the Shell 0.4.4 deploy (completed 16:45:12).

## Done (live on gcalls.co)
- Phase 0 snapshot `~/gcalls-next-private/snapshots/pre-i18n-contact-20261102-124020`.
- Phase 1 plugin directory fixed (GUARD_BLOCK → narrow wordpress.org allowlist in
  `mu-plugins/gcalls-staging-guard.php`; backup `gcalls-staging-guard.php.pre-wporg`); guard-test 14/14.
- Phase 2 floating contact — Shell 0.4.3 (commit 9c90a58), live audit 234/0, CTA 38×3 pass.
- Phase 3 Polylang 3.9.1 (wordpress.org, 544/544 checksums), 6 languages, only vi public,
  mu-plugin `gcalls-i18n-guard.php` v3 (sha c759beab…); snapshot `pre-polylang-20261102-140625`.
- Phase 4 Shell 0.4.4 (commit ef6d84b, ZIP sha 21f99ffd…) — switcher inert, REST lang param.
- Phase 5 SEO live: 220/220, canonical 220, hreflang 0, og:alternate 0, 43×301, 20×410, DIFFS 0.

## Not finished
- Phase 6 full live re-run on 0.4.4 (widget, header, admin-bar, blog, vi-seo, CTA) — stopped.
  Already verified on 0.4.4: site 200s, fatal 0, guard-test 14/14, guard-switches unchanged,
  media backlog 0, Content Studio manifest 38 pages / 78 image slots, header DOM = 0.4.3 (114 pairs).
- Owner: Messenger test on desktop while logged in to Facebook.
- RECORD.md final numbers + final report keys.

## State at pause
- Plugins: Core 0.10.12, Content Studio 0.3.0, React Shell 0.4.4, Polylang 3.9.1, Rank Math 1.0.276.
- No maintenance file, no `stage-*` dirs, error_log 4 lines / 0 fatal.
- Server processes: only the cPanel terminal bash + lsphp (system). Local: none of this lane's
  jobs remain; Playground fixture :9861 stopped.
- Repo commit: see `git log -1` (this checkpoint commit, on top of ef6d84b), branch
  feature/international-industries-resources-content, not pushed.

## Rollbacks available (server, outside webroot unless noted)
- Shell: `~/gcalls-next-private/rollback-gcalls-react-shell-0.4.3`, `-0.4.2`, `-0.4.1`
  (swap: `mv ~/public_html/wp-content/plugins/gcalls-react-shell <aside> && mv <rollback> ~/public_html/wp-content/plugins/gcalls-react-shell`).
- i18n guard: `~/gcalls-next-private/p3/gcalls-i18n-guard.php.v1|v2-live|v3`.
- Polylang off: `$W plugin deactivate polylang` (languages stay as terms; guard is inert without Polylang);
  full DB restore point `snapshots/pre-polylang-20261102-140625/gnext.sql.gz`.
- Staging guard: `~/gcalls-next-private/gcalls-staging-guard.php.pre-wporg`.
- Cutover rollback `~/public_html-old-20261102-080416` + DB `_74` (untouched).

## Resume (exact commands)
```
cd /Users/macos/Desktop/Gcalls/App/Gcalls-website-app
S=<scratchpad>   # baseline before Polylang: vi-seo-before.json (copy kept beside this file)
node scripts/contact-widget-audit.mjs --base https://gcalls.co
node scripts/header-nav-audit.mjs --base https://gcalls.co
node scripts/header-admin-bar-audit.mjs --base=https://gcalls.co
node scripts/blog-archive-audit.mjs --base https://gcalls.co --live
node scripts/vi-seo-baseline.mjs --base https://gcalls.co --out /tmp/vi-seo-now.json --diff docs/releases/i18n-contact-2026-11-02/vi-seo-before.json
node scripts/cta-contrast-audit.mjs --base https://gcalls.co --out /tmp/cta-live.json
node scripts/i18n-contract.mjs && node scripts/i18n-manifest.mjs --check
```
Server (cPanel terminal): `P=~/gcalls-next-private; W=$P/wp; $W eval-file $P/blog-audit/guard-test.php`
