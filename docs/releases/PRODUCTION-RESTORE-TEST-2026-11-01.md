# Production restore test — gcalls.co backup → gcalls.ashernguyenxuanthuy.com (2026-11-01, 21:15–22:00 +07)

Continues `PRODUCTION-BACKUP-2026-10-31.md` (Phase 1 preflight). Scripts and the guard used are in `prod-restore-2026-11-01/` (no credentials in any of them).

**gcalls.co / production WordPress / production DB: not contacted.** Writes happened only on the demo host: the rehearsal docroot + rehearsal DB `xvfjmtpchosting_uanthuycom_1`, and `~/gcalls-private-backups/` (700).

## Phase 1 re-check (owner deleted the temp FTP account)

FTP list (read-only): **Total 1** — `xvfjmtpchosting` → `/home/xvfjmtpchosting`, active. Temp account `…_gcallsprivate2` gone → PASS. All other Phase 1 checks were already PASS at 21:03 (3 files, exact sizes, `sha256sum -c` 2 × OK, 700/600, no webroot copies, space, demo source backups).

## Phase 2 — restore

| Step | What | Evidence |
|---|---|---|
| Extract | production tar → `prod-restore/` (private), `EXIT=0`, 3.1 GB | `tar.log` |
| Findings in the tree | `.htaccess` + `.user.ini` `auto_prepend_file=/home/fdmibjophosting/public_html/wordfence-waf.php` (would fatal every request on another host); `.git` 1.1 GB; `wp-content/maintenance.php`, `debug.log`, many `error_log` | |
| prep (staging only) | wp-config: only the 4 DB_* statements swapped from the rehearsal config (`build-config.php`, nothing printed) + `DISABLE_WP_CRON`, `WP_HTTP_BLOCK_EXTERNAL`, `WP_ACCESSIBLE_HOSTS`, `AUTOMATIC_UPDATER_DISABLED`, `WP_ENVIRONMENT_TYPE=staging`; guard mu-plugin installed; prepend path rewritten to rehearsal path (0 prod paths left); `.htaccess` guard block prepended; `robots.txt` Disallow; `.git` moved aside (kept in `prod-restore/git-aside`); `php -l` (7.4) clean on guard + config | `prep.log` |
| SQL | import copy `import.sql` = dump minus line 1 `/*M!999999\- enable the sandbox mode */` (5581 → 5580 lines). **Original `.sql.gz` untouched** (hash re-verified after). No `DEFINER`, no `USE`/`CREATE DATABASE`. | |
| Snapshot before overwrite | `rehearsal-before-prod-20261101-213103/`: rehearsal DB export (19 tables) `8edd8cfa…` + docroot tar `090e2c6c…` + the docroot itself moved (not deleted). Docroot then **locked** (`RewriteRule ^ - [F]`, verified HTTP 403). | `lock.log` |
| DB | guard `SELECT DATABASE()` = `…_uanthuycom_1` and docroot locked → `wp db reset` + `wp db import` (PHP 7.4 CLI, `--skip-plugins --skip-themes`): **167/167 tables** | `db.log` |
| search-replace | `--all-tables-with-prefix --skip-columns=guid --precise`, dry-run first; lookalike-host check (`//gcalls.co[a-z0-9-]`) = 0. Dry-run = real: `//www.gcalls.co` 147, `//gcalls.co` 35 340, `\/\/gcalls.co` 3 550, `%2F%2Fgcalls.co` 72, `/home/fdmibjophosting/public_html` 96 320. No raw SQL. | `sr-dry.log`, `sr-run.log` |
| PHP | panel PHP selector: rehearsal domain 8.3 → **7.4**; web reports **7.4.33** (= production) | |
| Go-live | pre-checks (guard, config, `.htaccess` guard, lock, `home`=rehearsal) → move tree in, `.htaccess` last. 21:41:01 | `golive.log` |
| Fix during acceptance | Browser showed beacons to `traffic1s.com` / `s1.what-on.com` and the `button.gcalls.co` widget → added to the guard's strip list, `wp litespeed-purge all`; re-check 0 | |

Residual `//gcalls.co` after SR (non-rendering only): `posts.guid` (by design), 365 `wpil_*` postmeta (Link Whisper objects — class not loaded, skipped, not raw-edited), options `elementor_log`, `ithemes-updater-cache`. 2 527 serialized objects skipped in total (Wpil_Model_Link 2442, Elementor logger 84, AccountDataFactory 1).

## Guard (`gcalls-rehearsal-guard.php`, unconditional, rehearsal only)

Own pluggable `wp_mail()` (+ `pre_wp_mail`, PHPMailer recipients cleared) · `pre_http_request` allows only the rehearsal host · `DOING_CRON` exits, Action Scheduler async runner off · runtime-off `leadin`, `fluent-smtp`, `mailster*`, `fast-indexing-api` (DB option untouched; none were active on production anyway) · CF7 `wpcf7_spam`/`wpcf7_skip_mail`, Gravity Forms spam + notifications off · noindex (`blog_public` 0, `wp_robots`, `wpseo_robots`, header, robots.txt) · CSP `connect-src 'self'; form-action 'self'` · front-end strip of GTM/GA/HubSpot/Meta/Clarity/Hotjar/traffic1s/what-on/button.gcalls.co scripts. Log: `~/gcalls-private-backups/prod-restore-guard.log` (outside webroot).

## Acceptance

| Area | Result |
|---|---|
| Tables / prefix | 167, prefix `wprz_` (+7 non-wprz tables that were in the dump); engines MyISAM 163 / InnoDB 3 / MEMORY 1 = dump |
| Posts | post publish **191**, draft 70, private 2, auto-draft 1; page publish **61**; attachment **2450**; CF7 forms 6; nav items 90; elementor_library 77 |
| Totals | posts 4210, postmeta 59 033, users **19**, usermeta 803, terms 377, options 1254, comments 29; category 26, post_tag 260 — matches the production facts recorded 2026-10-30 (191/61/2450/26/260) |
| Integrity across SR | full `counts.sh` output identical before/after search-replace, incl. MD5 of all ID+title+slug `970588475631…` |
| Users / roles | 2 administrator, 17 subscriber |
| Media | 2450/2450 attachment files present. Featured images: 296 targets, 14 point to attachment IDs that do not exist in the DB (pre-existing dangling data in production, not a restore loss); 0 missing files |
| Unicode | Vietnamese titles/content round-trip (DB, HTML `<title>`, H1, Yoast meta) |
| Yoast | 3232 indexables, 213 `_yoast_wpseo_title`, 268 metadesc; post pages emit title/description/og:* on the rehearsal host; robots `noindex, nofollow` |
| URLs | Yoast sitemap = **268 URLs** (same count as production's indexed sitemap) → **268/268 HTTP 200**, 0 fatal, 0 production-host refs, 0 `src="http://"`, 0 trackers. Unknown URL → 404 |
| Homepage ×3 | 200; H1 OK; no horizontal overflow and 0 broken images at 1440 / 579 / 300 px (iframe; window resize unavailable) |
| wp-admin | `/wp-admin/profile.php` → 302 to `wp-login.php` (200). **Logged-in profile.php not verified** (needs an owner login; the agent does not enter passwords) |
| Forms | CF7 form renders on 56/56 sitemap pages; submission blocked (filters at max priority, verified). No real submission sent |
| Outbound | probes: `wp_mail` false, HubSpot/Google HTTP → `gcalls_rehearsal_blocked`. Guard log: 12 HTTP blocked (api.wordpress.org 4, brainstormforce 4, wpmet 1, areama 1 + 2 probes), 1 mail (probe), **0 cron runs**. Browser after fix: only rehearsal host + Typekit fonts + static font GETs from gcalls.co (see below) |
| Fatal / maintenance | 0 fatal on 268 URLs; no new `error_log`/`debug.log` since go-live; "maintenance" hit on home = theme CSS class only; no `.maintenance` |
| Hardening probes | 403: `wp-cron.php`, `xmlrpc.php`, `/.git/HEAD`, `wp-config.php`, `error_log`, `wp-content/debug.log`, `.user.ini`, `wordfence-waf.php` |

## Known residuals (not blockers for rollback)

1. **Static CSS caches reference `https://gcalls.co`** (OMGF/Elementor/theme font URLs baked into generated CSS on disk). Rehearsal browsers fetch 13 fonts from production (read-only GETs) and icon fonts render as squares there (cross-origin). On production itself these URLs are same-host → no impact for a rollback.
2. **`/wp-json/wp/v2/users` is public (200)** — production behaviour, user enumeration; for the H task list.
3. 14 dangling `_thumbnail_id` values in production data.
4. Link Whisper / Elementor-log serialized objects keep production URLs (admin-only data).

## Recovery of the previous rehearsal

Fully recoverable from `rehearsal-before-prod-20261101-213103/` (docroot as moved + tar `090e2c6c…`, DB `8edd8cfa…`), or from `gcalls-source-demo-*-20261030-231725.*` (hashes re-verified 22:00). Note the domain is now on PHP 7.4; the demo-copy rehearsal needs 8.3.

## Report

| Field | Value |
|---|---|
| TEMP_FTP_REMOVED | YES (list shows only `xvfjmtpchosting`) |
| PRODUCTION_BACKUP_VERIFIED_ON_DEMO | YES (2 × OK) |
| RESTORE_TARGET | gcalls.ashernguyenxuanthuy.com, DB `xvfjmtpchosting_uanthuycom_1` |
| PRODUCTION_TOUCHED | NO |
| PHP | 7.4.33 (web) / 7.4.33 CLI |
| GUARD_BEFORE_FIRST_REQUEST | YES (docroot locked 403 until the guarded tree moved in) |
| SANDBOX_LINE_STRIPPED | YES (import copy only) |
| SEARCH_REPLACE | dry-run = run, 0 raw SQL |
| DB_IMPORT | 167/167 |
| URLS | 268/268 200 |
| MEDIA_FILES | 2450/2450 |
| USERS | 19 (2 admin) |
| UNICODE / YOAST / NOINDEX | PASS / PASS / PASS |
| OUTBOUND (mail/cron/HubSpot/trackers) | BLOCKED, verified |
| ADMIN_LOGIN | NOT VERIFIED — owner step |
| ROLLBACK_READY | YES for data + files restorability; owner wp-admin login outstanding |
| FINAL_STATUS | **RESTORE_ACCEPTED_PENDING_OWNER_ADMIN_LOGIN** → becomes PRODUCTION_ROLLBACK_READY once the owner confirms `/wp-admin/profile.php` loads after login |
