# Security forensics — production restore on gcalls.ashernguyenxuanthuy.com (2026-11-01, 22:15–23:10 +07)

Supersedes the status in `PRODUCTION-RESTORE-TEST-2026-11-01.md`.

**FINAL_STATUS = SECURITY_REVIEW_REQUIRED · ROLLBACK_READY = NO · CLEAN_ROLLBACK_PACKAGE = NOT BUILT**

Scope: read-only scans of the rehearsal copy. gcalls.co was not contacted, no production password was used, the two original archives are untouched (`sha256sum -c` → 2 × OK at 22:22). Scripts: `prod-restore-2026-11-01/{common,s0,s1,s2,s2b}.sh`. Guard still active (mail, cron, HTTP, CF7/GF, HubSpot/leadin, FluentSMTP).

## S0 — forensic snapshot

`~/gcalls-private-backups/forensic-20261101-222208/` (700, files 600):

| File | sha256 |
|---|---|
| rehearsal-db-pre-clean.sql.gz (55.8 MB) | `11e61c7bfa239fa03a4bb68fac1e8291b215509e61cddd98b6f09cacd2471ee5` |
| rehearsal-files-pre-clean.tar.gz (1.13 GB) | `084d7cde2cd5c845fc3722c5f4a97d49246270d24263759ae54dc14cafbca640` |
| inventory.tsv.gz (mode/owner/size/mtime/path) | `50127ddc881544fa03b231f058e0cde7f195dc2b696bdfc9f0898ee367a35ad5` |

Also saved: plugins (54), themes (5), mu/drop-ins, users (19), session tokens (12 users), cron (28), Action Scheduler, sitemap URLs (268), symlinks (0), world-writable (0), hidden (46).

## S1 — source

| Component | Result | Class |
|---|---|---|
| WP core 6.4.3 | `verify-checksums --include-root`: **0 modified core files**. 27 extra: old-version leftovers (`wp-includes/random_compat/*`, `blocks/navigation/view-modal*.js`, `images/wlw/*`), logs (`error_log` ×4), `.htaccess.bk`, `.user.ini`, `wordfence-waf.php`, `wp-admin/php.ini` (memory=256MB), `.ftpquota`, `robots.txt` (rehearsal), `customersuccess.vn/` (cPanel addon-domain leftover: `.htaccess` php73 handler + cgi-bin + .well-known) | CLEAN / EXPECTED |
| 29 wp.org plugins | checksums OK | CLEAN |
| contact-form-7, litespeed-cache | only `error_log` added | EXPECTED |
| unyson 2.7.26 | 50 files added (`framework/extensions/backups/*`) not in the wp.org build | INCONCLUSIVE |
| mailster-gmail (inactive) | 476 files missing | INCONCLUSIVE |
| **translatepress-multilingual 2.2.9** | 5 files differ from wp.org: license forced `valid` +50 years, `read-me.md` "LEECHERS PLEASE DO NOT RESELL…", `index.php` "Credited By BABIATO-FORUM" | **MALICIOUS-RISK (nulled)** |
| **essential-addons-elementor 5.1.3, translatepress-business 1.1.5, wordfence-1 7.11.4, wordpress-seo-premium 18.7** | Babiato/Anti-Leecher markers in plugin files | **MALICIOUS-RISK (nulled)** |
| 18 premium plugins without checksum source: ar-contactus 2.2.4, elementor-pro 3.14.0, elementskit 3.5.0, essential-addons-elementor 5.1.3, fixed-toc 3.1.26, gravityforms 2.6.7, highwaypro 1.5.5, host-google-fonts-pro 3.7.6, link-whisper-premium 2.0.5, mailster 3.2.4, powerpack-elements 2.9.12, radiantthemes-addons 1.5.0, radiantthemes-custom-post-type 1.2.3, translatepress-business 1.1.5, unlimited-elements-for-elementor-premium 1.5.60, wordfence-1 7.11.4, wordpress-seo-premium 18.7, wp-schema-pro 2.7.3 | no byte-level reference available | **INCONCLUSIVE** |
| theme applounge 1.2.0 (active, premium) | no reference | **INCONCLUSIVE** |
| Webshell / obfuscation signatures (eval+decode, `$_POST` callables, FilesMan/WSO/b374k, `/e` preg, hex eval) | 0 hits | CLEAN |
| Executable files in uploads | 43 = stock `index.php` "silence" files, protective `.htaccess` (deny/no-exec), `uploads/redux/*.php` (120-byte `Redux_Customizer_Control_*` stubs, 2022) | EXPECTED |
| PHP disguised as images | 0 | CLEAN |
| Long base64 blobs | 1 = `wflogs/config-transient.php` (Wordfence) | EXPECTED |
| Drop-ins | `maintenance.php` (WP Maintenance Mode generated 503 page; inert without `.maintenance`) | EXPECTED |
| PHP modified since 2026-08 | only Wordfence `wflogs/*`, gtranslate `url_addon/*` (2026-09-05, gtranslate passed checksums), rehearsal config/guard | EXPECTED |

## S2 — database (167 tables, 1 340 504 rows)

| Finding | Detail | Class |
|---|---|---|
| Spam categories (5) | 382 `pin-up-azerbaijan`, 384 `казино`, 387 `vulkan-vegas-de-login`, 388 `mostbet-ozbekistonda`, 389 `mostbet-ru-serg` — count 0, empty description, newest term IDs; archive pages return **200** with spam title/schema/feed (no UA cloaking); Yoast indexables 3572/3591/3605; also in `rewrite_rules` | MALICIOUS |
| TranslatePress string tables | `trp_original_strings` IDs **20993–28160** contain 3 109 casino/betting strings (Pin-Up Azerbaijan, mostbet, 1xbet, Russian/Azerbaijani gambling copy); ~2 830 per dictionary (en_us, ja, ko_kr, th, zh_cn). Spam pages were rendered through the site at some point; no matching posts exist now | MALICIOUS (residue) |
| Posts | 0 posts/pages with gambling keywords in any status | CLEAN |
| traffic1s.com | "traffic-countdown-1s" HTML widget + `traffic1s.com/js/site.js` in **142 `_elementor_data`** rows (incl. revisions); `what-on` + `button.gcalls.co` in custom-css-js post 15973 (admingcalls, 2023-04-20) | SUSPICIOUS (traffic-exchange script; owner decision) |
| button.gcalls.co | Gcalls click-to-call widget | EXPECTED |
| Mailster | 22 spam subscribers (casino e-mail addresses) | SPAM DATA |
| Link Whisper | 54 target-keyword rows, 1 click row with gambling terms | SPAM DATA |
| Admins | 2: `lyhoang2490` (2022-05-23), `admingcalls` (2022-09-16); 17 subscribers; capability keys 19/19 | no anomaly found (owner to confirm) |
| Application passwords | 0 | CLEAN |
| Session tokens | 12 users hold sessions | to invalidate |
| WPCode | 5 stock library snippets (2023-08-08: disable comments/XML-RPC, remove version); plugin no longer installed | EXPECTED |
| `ihaf_insert_header` | 442 bytes (insert-headers-and-footers) | review in S3 |
| Cron / Action Scheduler | 28 events, stock hooks; 39 pending `googlesitekit_cron_update_remote_features` | EXPECTED |
| Sitemap | 268 URLs → 268/268 with 0 gambling/traffic1s keywords in rendered HTML | CLEAN |

## Why S3–S5 were not executed

S3 requires replacing each plugin/theme with a verified clean package and dropping any that cannot be verified. 19 active components (18 premium plugins + the applounge theme) have no reference, and 5 are confirmed nulled Babiato builds. Removing them breaks the Elementor-built site; keeping them makes a "clean" package impossible. Per the brief: **SECURITY_REVIEW_REQUIRED, no claim that any backup is clean**.

## Decisions needed from the owner

1. Licensed vendor ZIPs (exact versions above, or current versions) for the premium plugins + applounge theme — or approval to remove/replace specific ones (e.g. Yoast Premium → Yoast free, TranslatePress Business → free, Wordfence nulled → Wordfence free from wp.org).
2. traffic1s.com countdown widget (142 Elementor rows) and post 15973: remove or keep.
3. Confirm both administrator accounts are legitimate.
4. Google Search Console export of the spam URLs Google has indexed for gcalls.co (needed for the 410 map; the rehearsal can only see the 5 category slugs).

Production note (not acted on): because the same nulled plugins run on gcalls.co, the infection vector is likely still present there. Rotating all production admin passwords and salts is advisable regardless of the rollback.
