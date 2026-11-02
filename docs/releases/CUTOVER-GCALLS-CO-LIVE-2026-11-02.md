# gcalls.co direct cutover: new site live, 2026-11-02 08:04–08:13 (+07)

The owner approved this cutover in chat on 2026-11-02 with no new backup, archive or snapshot. The source exists on the Mac and on the demo host. The previous records are CUTOVER-PHASE0/1/2-3.

## Timeline (server log `~/gcalls-next-private/cutover.log`)

| Time (+07) | Step |
|---|---|
| 08:04:16 | CUTOVER_START. `mv /home/fdmibjophosting/public_html` → `/home/fdmibjophosting/public_html-old-20261102-080416` |
| 08:04:16 | `mv /home/fdmibjophosting/gcalls-next` → `/home/fdmibjophosting/public_html` |
| 08:04:18 | `uapi LangPHP php_set_vhost_versions version=ea-php83 vhost=gcalls.co` returned status 1. cPanel wrote its own `AddHandler application/x-httpd-ea-php83` block. Web runs PHP 8.3.36 on LiteSpeed. OPcache reset and `X-LiteSpeed-Purge: *` were sent. |
| 08:04–08:12 | Acceptance ran behind maintenance. Public got 503 + Retry-After; the bypass was a cookie whose token is stored only as a sha256. |
| 08:12:05–08:12:08 | SEO switch |
| 08:13:13 | MAINTENANCE_OFF. The maintenance mu-plugin and page were removed. |

**Public downtime: 8 min 57 s**, all of it on a 503 maintenance page. There were no errors and no partial site.

## Pre-swap fixes found during prep

- **Permissions.** The extracted tree was 600/700 (12,889 files, 1,575 dirs), inherited from the demo umask. Swapping it in as-is would have returned **403 for the whole site**. It was normalised to 755/644 with `wp-config.php` at 600. `chgrp nobody` is not permitted for the user, so the docroot is 755. The old docroot was 750 `:nobody`.
- **customersuccess.vn.** `public_html/customersuccess.vn` (`.htaccess`, `cgi-bin`, `.well-known`) was copied with `cp -a` before the swap, and `diff -r` showed it identical. No old WordPress source was copied. `https://customersuccess.vn/` returned 200 before, during and after; it is served via Cloudflare from elsewhere.

## Acceptance (behind maintenance, real HTTPS)

| Check | Result |
|---|---|
| Versions | WP 7.1.3, PHP 8.3.36 (web, litespeed SAPI), CS 0.3.0, Shell 0.4.1, Core 0.10.12, Theme 0.8.8, Elementor 4.2.3, Rank Math 1.0.276 |
| `/` `/blog/` `/wp-login.php` | 200 / 200 / 200, ~0.2 s |
| wp-admin, profile.php, Content Studio admin | 302 → wp-login (correct when logged out). **Owner login not done**: the agent does not enter passwords. |
| Responsive sweep 38 × 3 (1440/768/390) | **113/114**. 114/114 HTTP 200 + React root. Broken images 0, horizontal overflow 0, failed same-origin requests 0, mixed-content requests 0, demo/Asher-host requests 0. The one cell flagged is a console "404" line on desktop `/` with no failed site request. It is identical to the demo baseline (`live-demo-audit-2026-10-30.json`), so it is not a migration defect. |
| Homepage blocks | `main` has **8** children |
| Media slots / composite groups | The deployed `content-manifest.json` is byte-identical to the repo (sha256 `ce40e4dc…ec60`): **78/78** image slots (78 unique), **7/7** groups (`home.hero`, `home.workFromAnywhere`, `gcallsPlus.hero`, `gcallsPlus.performance`, `crmIntegration.hero`, `hubspot.uiPreview`, `salesforce.uiPreview`). The editor-side 78/78 control count needs the owner's admin session. |
| Content Studio | `gcalls/v1/content/home` returned v24 (same as the P2 record). Other routes 200, 0 Asher URLs, 0 `u1ed` corruption. Anonymous publish returned **401**. |
| Unicode | Published content clean. Pre-existing bare `u1ed…` sits only in draft 359 and revision 1814 (the known CS Unicode incident). Neither is public. |
| Counts (unchanged) | page publish 38 / draft 2; post publish 18 / draft 230 / private 2; auto-draft and trash unchanged. **No draft was published.** |
| Errors | No new `error_log`, no `debug.log`, 0 5xx seen |
| Malware/nulled/trackers | Phase 3 scan clean. The tracker guard stays on. |

## SEO / URL

Five noindex layers were removed together:
- guard `noindex` switch;
- `blog_public` set to 1;
- `.htaccess` `Header always set X-Robots-Tag "noindex…"`, exactly 1 line deleted, 0 left;
- physical demo `robots.txt` (`Disallow: /`) replaced;
- Rank Math then emits `index, follow`.

Rewrite rules were flushed and 13 transients cleared.

| Check | Result |
|---|---|
| Meta robots | `index, follow, max-snippet:-1, max-video-preview:-1, max-image-preview:large` |
| X-Robots-Tag header | none |
| Canonical | self, `https://gcalls.co/…`, on the 5 routes checked |
| OG / schema | og:locale, type, title, description, url `https://gcalls.co/`, site_name; 1 JSON-LD block |
| robots.txt | `Disallow: /wp-admin/`, `Allow: admin-ajax.php`, `Sitemap: https://gcalls.co/sitemap_index.xml` |
| Sitemap | post/page/category: **57 URLs** (18 posts + 38 pages + `/category/uncategorized/`). **57/57 return 200.** 0 drafts, 0 Asher, 0 spam/test. Fetched with GET only; Search Console not submitted. |
| URL map | `docs/releases/url-map-2026-10-30.tsv`, 268 rows. `gcalls_redirect_map` went from 42 (2×301 + 40×410) to **84** after adding 42 new 301s. Dry-run and apply both gave 84 stored, 0 skipped, 0 conflicts. |
| 301 | **43/43** return 301 to the mapped destination, each 1 hop to a 200. No loops, no chains. |
| 410 | **20/20** |
| 200 (KEEP_200) | **10/10** published URLs return 200. **163 return 404 because each depends on "publish draft id N"**. Not done, per the owner rule "không publish các bài đang draft". |
| Other classes | MANUAL_REVIEW 21, CREATE_PAGE 5 and REMOVE_FROM_PLAN 6 return 404 and remain owner decisions |
| WP 404 guessing | `/call-center/` was being sent by `redirect_guess_404_permalink` to an unrelated post, the wrong intent recorded in the map. New mu-plugin `gcalls-production-tweaks.php` turns guessing off, so legacy URLs follow only the explicit map. `/call-center/` now goes to `/blog/`. |
| Known residual | The pre-existing rule `/mau-bang-danh-gia-nhan-vien-ban-hang-moi-nhat/` 301s to `/mau-bang-danh-gia-nhan-vien-ban-hang/`, which is draft 282 (404). It resolves when the owner publishes 282. |
| www / http | apex `http` → `https` takes 1 hop. `http://www` → `https://www` → apex takes **2 hops**: www is Cloudflare-proxied and its "Always Use HTTPS" fires before origin. This is an owner Cloudflare setting (a www→apex Redirect Rule makes it 1 hop). |

## Form

The shipped bundle has no `VITE_LEAD_API_URL`. LeadForm therefore returns `NOT_CONFIGURED` with the copy "Biểu mẫu hiện chưa được kết nối hệ thống tiếp nhận. Vui lòng liên hệ Gcalls qua email hoặc hotline." It never shows a fake success and nothing is sent. The real phone (`tel:+842873025469`) and email are on the site.
- Guard switches still on: `mail http cron forms trackers`. These block wp_mail, outbound HTTP except own hosts, WP-cron and Action Scheduler, HubSpot/form POSTs, and tracker scripts.
- **FORM_PENDING_GCALLS_CORE_HUBSPOT.** The next lane is the Gcalls Core form + HubSpot. Re-enable `cron` and `http` with it (system cron, since DISABLE_WP_CRON is true).

## Cleanup (Phase 7)

The manifest with path, sha256, size and reason is at `~/gcalls-next-private/cleanup-manifest-20261102.txt` (600). About **1.26 GB** was removed:
- `~/gcalls-next-incoming`: the 2 source archives + SHA256SUMS. Before deletion, Mac `shasum -c` gave 2/2 OK and the demo `sha256sum` matched `c0770f6b…` / `ba06f6da…`. The 9 MB parts were already deleted in Phase 2.
- `~/gcalls-next-quarantine`: stray `gcalls-core-live-0108.zip`, `wp-config.demo.php`, `wp-admin-error_log`, 4 Rank Math XML caches, demo robots.txt.
- Temp files in `~/gcalls-next-private`: `db.env` (deleted after `wp db query` returned 1 and wp-login returned 200), merge-map.php, redirects-301.json, the maintenance plugin/page copies, the guard source copy. `import.sql` and `mkcfg.php` were already deleted in Phase 3.
- `public_html-old-20261102-080416/.git` (1.1 GB).

Free quota went from 4,102 to 5,302 MB.

Kept:
- `public_html-old-20261102-080416` (runtime intact);
- DB `fdmibjophosting_74` (never written);
- DB `fdmibjophosting_gnext`;
- `~/gcalls-rollback-20261031-002029/`;
- `~/gcalls-next-private/{cutover.log,guard.log,guard-switches.txt,wp,cleanup-manifest}`.

**Do not delete `guard-switches.txt`**: the guard fails closed and would turn noindex back on.

## Rollback (ready, untested by design)

```
# maintenance: re-create the flag only if the maintenance mu-plugin is restored; otherwise go straight to:
TS=$(date +%Y%m%d-%H%M%S)
mv /home/fdmibjophosting/public_html /home/fdmibjophosting/public_html-failed-$TS
mv /home/fdmibjophosting/public_html-old-20261102-080416 /home/fdmibjophosting/public_html
uapi LangPHP php_set_vhost_versions version=inherit vhost=gcalls.co   # original: system_default (ea-php73) → CloudLinux selector 7.4
curl -sI https://gcalls.co/   # old WP 6.4.3 + DB _74, untouched
```

The old `.htaccess` has no ea-php83 handler, so the selector's 7.4 applies again. The old `.user.ini` (wordfence prepend) is valid again once the folder is back at `public_html`.

ELIGIBLE_FOR_DELETION_AFTER_24H = YES for `public_html-old-20261102-080416` and DB `_74`. Nothing is deleted automatically.

## Report

| Key | Value |
|---|---|
| CUTOVER_START | 2026-11-02 08:04:16 +07 |
| CUTOVER_END | 2026-11-02 08:13:13 +07 |
| DOWNTIME | 8 min 57 s (503 maintenance page) |
| OLD_DOCROOT | /home/fdmibjophosting/public_html-old-20261102-080416 |
| NEW_DOCROOT | /home/fdmibjophosting/public_html (was gcalls-next) |
| OLD_DATABASE | fdmibjophosting_74 (untouched) |
| NEW_DATABASE | fdmibjophosting_gnext |
| PHP_VERSION | 8.3.36 (ea-php83, gcalls.co vhost only) |
| ROUTES_PASS | 38/38 (114/114 HTTP 200 + root; 113/114 cells, 1 pre-existing third-party console line) |
| HOMEPAGE_BLOCKS | 8 |
| CONTENT_STUDIO_STATUS | Active 0.3.0, content served (home v24), writes 401 anon; editor UI pending owner login |
| MEDIA_SLOTS | 78/78 (deployed manifest = repo) |
| COMPOSITE_GROUPS | 7/7 |
| SEO_STATUS | PRODUCTION (index,follow; canonical self; OG + schema; no X-Robots) |
| SITEMAP_STATUS | 57 URLs, 57/57 200, 0 draft/Asher/spam |
| URL_200_COUNT | 10/10 published (163 KEEP_200 pending draft publish) |
| URL_301_COUNT | 43/43 |
| URL_410_COUNT | 20/20 |
| FORM_STATUS | FORM_PENDING_GCALLS_CORE_HUBSPOT (honest NOT_CONFIGURED state, nothing sent) |
| CUSTOMERSUCCESS_STATUS | 200 before/during/after; nested folder preserved (identical) |
| REMOVED_TRANSFER_FILES | incoming archives + SHA256SUMS, quarantine (9 files), temp helpers + db.env, old .git |
| REMOVED_BYTES | ≈1,257,808,628 |
| ROLLBACK_FOLDER | /home/fdmibjophosting/public_html-old-20261102-080416 |
| ROLLBACK_READY | YES |
| PUBLIC_SITE_STATUS | LIVE |
| FINAL_STATUS | NEW_GCALLS_LIVE_PENDING_FORM_INTEGRATION |
