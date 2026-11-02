# Post-launch: blog reconciliation, form, HubSpot, Cloudflare (2026-11-02)

Target: https://gcalls.co (new site, live since 08:13 +07).
Every production step is timestamped in `~/gcalls-next-private/cutover.log` (`BLOG_BATCH1_START` … `BLOG_REPAIRED_DONE`). Per-post log: `~/gcalls-next-private/blog-audit/blog-publish.log`, `blog-repair.log`.

## Phase 0: baseline (read-only)

| Item | Value |
|---|---|
| WordPress / PHP | 7.1.3 / 8.3.36 |
| Plugins | Shell 0.4.2, Content Studio 0.3.0, Core 0.10.12, Rank Math 1.0.276, Elementor 4.2.3, UpdraftPlus 1.26.7; must-use: staging-guard, production-tweaks |
| Theme | gcalls-theme 0.8.8 |
| Homepage | Content Studio v24, rev 1852 |
| Posts before | 18 publish, 230 draft, 2 private |
| Pages | 38 publish, 2 draft |
| Sitemap | 57 URLs |
| Old URLs 404 | 163, all draft-dependent |
| Guard | `guard-switches.txt` 600 = `mail http cron forms trackers`; `blog_public` 1; canonical `https://gcalls.co/` |
| Quota | 5274 MB free |
| `error_log` | 4 pre-cutover CLI lines (unchanged at the end) |
| Rollback | `public_html-old-20261102-080416` + DB `_74` + `rollback-gcalls-react-shell-0.4.1` all present |

## Phase 1: real mobile authenticated menu

This used the owner's logged-in Chrome with a 390 px frame on live gcalls.co and the real WordPress admin bar, which is `absolute`, 46 px high. Clicks were real pointer clicks.

- The hamburger is the hit-test target, so the bar no longer covers it.
- Tapping it opens the drawer at top 46, just below the bar. Focus moves into the drawer and scroll is locked.
- The "Sản phẩm" accordion expands.
- Escape closes the drawer, focus returns to the hamburger, and the scroll lock is released.
- Scrolling down to 300/1200/600 puts the header at 0 (the bar has scrolled away). Scrolling back to 0 puts it at 46.
- Tapping "Gcalls Plus Webphone" navigates to `/gcalls-plus-webphone/` and closes the drawer.

Anonymous mobile and logged-in desktop are covered by the earlier live suites: admin-bar audit 35/35, `test:header` 38×4 PASS.

The drawer is full-screen, so there is no outside area to click; its close button is hit-testable.

**REAL_MOBILE_AUTH_MENU = PASS.** Limitation: this was a 390 px viewport in desktop Chrome, not a physical phone or touch emulation.

## Phases 2–6: blog reconciliation

**Audit.** `blog-audit.php` is read-only and ran with `wp eval-file`. It compared each draft with the legacy DB `_74` using a read-only `SELECT`; credentials were parsed in memory and never printed. All 163 old URLs map 1:1 to a draft. For every one of them:
- exact slug match;
- `post_date` equal to the legacy published date;
- valid `post_date_gmt`;
- single author;
- Rank Math description present;
- canonical defaulting to self;
- 0 spam.

The inventory is in `blog-reconciliation-2026-11-02/BLOG-URL-INVENTORY.tsv`.

**Root media finding.** 57 drafts embedded 241 `<img>` references (183 unique files) on `cdn.cdn.gcalls.co` (NXDOMAIN) or `cdn.gcalls.co` (TLS fails).
- The legacy DB holds the same `src`, so these images were already broken on the old site.
- Only 3 of the 183 files exist anywhere in the new uploads or the rollback copy.
- All of them are bare classic `<img>` tags with no alt and no caption.

**Repair (Phase 3 rule 4).** `blog-strip-dead-img.php` removed only those dead `<img>` tags, plus any anchors or paragraphs they left empty.
- It required the visible text to stay byte-identical, and refused the post otherwise.
- It kept a private backup (`blog-audit/backup/<id>.html`, 600) and a WordPress revision.
- Result: 53/53 repaired, 0 refused.
- `blog-fix-links.php` fixed 3 broken internal links (C group) under the same identical-text rule.

**Publish (Phase 5).** `blog-publish.php` uses `wp_update_post`, with batches of at most 20. Each post must be a draft. Slug, date, gmt, author, content hash, title, thumbnail, categories and tags are snapshotted before and re-read after. Any drift reverts that post to draft. After each batch, the Rank Math sitemap is regenerated (`wp rankmath sitemap generate`; its file cache does not invalidate under the cron guard). `blog-batch-verify.py` then checks each URL anonymously:
- 200;
- canonical self;
- robots index;
- single-post template;
- featured image present;
- every `<img>` returns 200;
- no dead CDN reference;
- listed in the sitemap.

| Batch | Posts | Source | Result |
|---|---|---|---|
| 1–5 | 20+20+20+20+11 | A | 91/91 PASS, 1094 imgs OK |
| 6–8 | 20+20+13 | B repaired (incl. draft 282) | 53/53 PASS |
| 9 | 3 | C link-fixed | 3/3 PASS |

**Total: 147 published, 0 reverted, 0 failures.** Published posts went from 18 to 165. Sitemap: 204 URLs, all 200.
- `/` and `/blog/` return 200 after every batch.
- The 38×3 responsive sweep is identical to baseline: 113/114, with the single pre-existing desktop `/` console 404.
- `error_log` still has 4 lines.

**Phase 4, draft 282.** It was class B: 2 dead CDN images, featured image OK. It was repaired and published in batch 8. `/mau-bang-danh-gia-nhan-vien-ban-hang-moi-nhat/` now returns 301 to `/mau-bang-danh-gia-nhan-vien-ban-hang/`, which returns 200 in 1 hop, with no loop and no chain.

**Remaining 16 URLs (still drafts, 404).** None were redirected to `/blog/`.
- **B ×10: media.**
  - 393, 394, 395, 396, 287: inline uploads are missing from the new site.
  - 198, 206, 252, 277: dead CDN images plus broken internal links.
  - 398: no featured image. The rules require an owner-approved fallback, and none is approved yet.
- **F ×6: owner decision.**
  - 314, 315, 323, 285: CTA hotline `0898xxx099`. Is it still the company hotline?
  - 292, 293: `bit.ly/3C8ST29`, destination unverified.

`MEDIA-BACKLOG.tsv` lists 63 rows: the 53 published posts whose lost inline images could be re-created, plus the 10 B drafts.

Side note: `default_pingback_flag` is 1 and `ping_sites` is set to pingomatic. Publishing queued pings, but `http` and `cron` are guarded, so nothing went out. Decide this before opening those guards.

## Phases 7–10: form / HubSpot (blocked, nothing changed on production)

- **Core lineage.** Live Core 0.10.12 is exactly commit `f27aeba` (sha of `gcalls-core.php` and `class-content-pages.php` match). That lineage has **no lead module**. The tested `class-leads.php` (`ec28b86`, `2ba4c5b`) exists only on this branch, whose Core header still reads 0.9.7. **Version 0.10.13 is already taken** by `8548f33` (logo release) on another lineage. Shipping a form needs an owner or release decision first: which base, and which version number (proposal: branch from `f27aeba`, port `class-leads.php` and add a disabled HubSpot adapter as Core 0.10.14).
- **HubSpot discovery** (read-only from `_74`; no secret printed):
  - legacy used the official HubSpot plugin (`leadin`) via OAuth;
  - portal **4178172**, hublet `na1`;
  - connected account is a former individual;
  - access token expired 2023-05-11;
  - refresh token present but owned by that former user, so per the rules it is **not reused**;
  - no embedded form GUID found;
  - no private-app token;
  - pipeline and owner unknown.
- The new site has no HubSpot or SMTP options. `admin_email` is a personal Gmail.
- The guard was not opened. No test lead was sent.

## Phase 11: Cloudflare

The Chrome profile is **not signed in** to Cloudflare (dash shows the login page); no credential was entered. Current behaviour:
- `https://www.gcalls.co/blog/?x=1` returns 301 to `https://gcalls.co/blog/?x=1` (1 hop, query kept);
- `http://www…` takes 2 hops (http→https www, then www→apex).

## Report

| Key | Value |
|---|---|
| REAL_MOBILE_AUTH_MENU | PASS |
| BLOG_URLS_TOTAL | 163 |
| READY_TO_PUBLISH | 91 initially; +53 after media repair; +3 after link fix |
| PUBLISHED_COUNT | 147 |
| MEDIA_BACKLOG | 63 (10 unpublished + 53 published with lost legacy images) |
| SEO_BACKLOG | 0 open C (3 fixed); internal links from published posts to the 16 remaining drafts still 404 |
| REDIRECT_COUNT | 0 new (43/43 existing 301 → 200, 1 hop) |
| GONE_410_COUNT | 0 new (20/20 still 410) |
| MANUAL_REVIEW_COUNT | 6 |
| REMAINING_404 | 16 (of 163) |
| DRAFT_282_STATUS | PUBLISHED; rule 301 → 200, 1 hop |
| GCALLS_CORE_VERSION | 0.10.12 (unchanged) |
| FORM_UI_STATUS | NOT_BUILT: blocked on Core lineage/version decision |
| FORM_API_STATUS | NOT_BUILT |
| HUBSPOT_CONFIG_STATUS | HUBSPOT_CONFIG_REQUIRED (portal 4178172 known; no valid owner-owned token / form GUID / pipeline / owner) |
| SMTP_STATUS | NOT_CONFIGURED (no sender, no app password) |
| GUARD_STATUS | unchanged: mail http cron forms trackers ON |
| LEAD_TEST_STATUS | NOT_RUN |
| CLOUDFLARE_REDIRECT | CLOUDFLARE_AUTH_REQUIRED (https www already 1×301 with path+query; http www 2 hops) |
| SITEMAP_STATUS | 204 URLs, 204 × 200, no drafts |
| CONTENT_STUDIO_STATUS | untouched (home v24) |
| ROLLBACK_STATUS | all kept (`public_html-old-*`, `_74`, Shell 0.4.1 dir, post backups + revisions) |
| READY_FOR_OWNER_ACCEPTANCE | blog: YES; form: NO |
| FINAL_STATUS | LIVE_CONTENT_RECONCILED_FORM_READY_PENDING_CREDENTIALS. Caveat: "form ready" is not true yet; the form is also blocked on the Core base/version decision |
