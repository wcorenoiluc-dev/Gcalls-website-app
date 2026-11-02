# Direct cutover: Phase 1 source freeze, 2026-11-02 ~07:00–07:20 (+07)

No production writes. Demo writes were limited to a Phase-1 temp dir (`~/gcalls-private-backups/p1-tmp-20261102`, 52 MB peak), and it has been removed.

## Demo state

- Quota is 86% (17.17 / 20 GB) both before and after. It is below 95%, so there was no SIGSTOP.
- p6/p7 chain (PID 3758457) and rt2 (3893526, 3901133, 3901134 wp-cli, 3901135) were **already stopped (STAT T)** by the legacy-clean stream. They were left untouched.
- The panel's main-domain label now reads `daisuyeuthuong.com` for account `xvfjmtpchosting`. To be confirmed by the owner.
- Panel Terminal kept being terminated server-side for ~10 min. It recovered on a later retry.

## Archive integrity (demo)

| File | Size | sha256 |
|---|---|---|
| gcalls-source-demo-files-20261030-231725.tar.gz | 173,598,751 | c0770f6b0c92e705fa1748b52c9ad57d5e522985356099c0638c874591d68f49 |
| gcalls-source-demo-db-20261030-231725.sql.gz | 4,198,093 | ba06f6daed59ebc9b7e9e7cb269dac72c54e46154b1a1effeff5f6f2dbc74ff1 |

Both match REHEARSAL-RESTORE-2026-10-30.

## Files: archive vs live docroot `~/domains/ashernguyenxuanthuy.com`

Method: stream the tar and walk the docroot, comparing path, size and SHA-256. The tar's exclusions (updraft, cache, error_log) were applied to the live side.
- Archive has 12,893 files and the docroot has 12,896. **CHG 0.**
- ADD 4: `wp-content/uploads/elementor/css/{base-desktop,base-mobile,post-13,post-6}.css`. These are regenerable Elementor CSS cache.
- REM 1: `wp-admin/error_log`. It is a log and is not needed.
- Gcalls plugins, theme, Shell dist and core are **byte-identical**. There is no `mu-plugins` dir on the demo.

## Versions (wp-cli on demo)

WP 7.1.3. Plugins: gcalls-content-studio 0.3.0, gcalls-core 0.10.12, gcalls-react-shell 0.4.1, elementor 4.2.3, seo-by-rank-math 1.0.276, updraftplus 1.26.7, all active. Theme gcalls-theme 0.8.8.
- Tables: 19, all prefix `Qyr_default`, engine MyISAM, collation utf8mb4_unicode_520_ci. **No foreign or temporary prefix.**
- `wp-content/plugins/gcalls-core-live-0108.zip` sits inside plugins/ and ships in the archive. It is a stray ZIP, to be removed from the new docroot in Phase 3.

## DB: archive vs fresh dump

The fresh dump was made with `wp db export --single-transaction --quick --default-character-set=utf8mb4`. The comparison is per table and per row, keyed on the first column.
- posts 1680→1680, users 3→3, usermeta, comments, terms, termmeta, term_taxonomy, term_relationships, rank_math_* and actionscheduler_*: **0 add / 0 rem / 0 chg**.
- options 352→358: add 15 / rem 9 / chg 5. **All of them** are `_site_transient_*`, `_transient_*elementor*`, `elementor_atomic_cache_validity__*`, `_elementor_*_meta/data` or `action_scheduler_lock_*`. No `gcalls_*` or Content Studio option.
- postmeta 6476→6480: add 4, which are `_elementor_css`, `_elementor_page_assets` and `_elementor_element_cache` for posts 6 and 13. These are regenerable caches.

Gotchas found:
1. The first fresh dump used `SET NAMES utf8`, which is wp-cli's default. That produced **6 false "changed" posts** (294, 295, 643, 644, 1540, 1541) from 4-byte characters. Always pass `--default-character-set=utf8mb4`.
2. The dumps put one row per line, so a hash of only the `INSERT INTO` lines reports "0 diff" falsely. Compare rows instead.
3. `--skip-extended-insert` changes the layout, so the row parser reads 0 rows. Keep the archive's layout.

## Decision

The source content is unchanged, so **SOURCE_PACKAGE_MODE = REUSE_VERIFIED_PAIR**: the original files archive and the original DB archive, with no new dump and no incremental archive. A new dump would only add transient and cache churn plus a new artifact on a demo already at 86%. It can be re-dumped in ~10 s if needed.

Import notes for Phase 3:
- strip line 1 `/*M!999999\- enable the sandbox mode */` on a copy;
- drop the transient and Elementor cache rows after import, or let them regenerate;
- remove `gcalls-core-live-0108.zip` from plugins/.

## Transfer (Phase 2): not started

- Production has no `~/gcalls-next-incoming`, and `~/.ssh` has no `authorized_keys`.
- Route A: the owner asks the provider for an internal copy.
- Route B: a dedicated key was created on the Mac, `~/.ssh/gcalls_prod_transfer_ed25519`. Public key fingerprint `SHA256:WDj8W/+dGjlcYLIxPz3w5VCx/UOK1l27iVy+cJ68N60`. The owner imports the `.pub` in cPanel → SSH Access → Import Key → Authorize. Route B also needs a demo→Mac leg: either the same key on the demo panel's "Quản Lý SSH", or a File Manager download, which is asked first.

| Key | Value |
|---|---|
| SOURCE_FILES_CHANGED | NO (0 changed; +4 regenerable Elementor CSS, −1 error_log) |
| SOURCE_DB_CHANGED | NO (content); transients/Elementor caches only |
| SOURCE_PACKAGE_MODE | REUSE_VERIFIED_PAIR |
| NEW_DB_DUMP | NONE (comparison dump deleted) |
| INCREMENTAL_ARCHIVE | NONE |
| SOURCE_SHA256 | c0770f6b…8f49 (files), ba06f6da…74ff1 (db) |
| TRANSFER_METHOD | PENDING OWNER (A provider copy / B SSH key import) |
| SOURCE_ON_PRODUCTION | NO |
| PRODUCTION_HASH_PASS | N/A |
| DEMO_QUOTA_BEFORE | 86% (17.17 GB) |
| DEMO_QUOTA_AFTER | 86% (p1 temp 52 MB removed) |
| SAFE_CLEANUP_CANDIDATES | Not listed yet (gate: production hash PASS + verified Mac copy) |
| PRODUCTION_STAGING_STATUS | NOT BUILT |
| ROUTES_PASS | N/A |
| READY_FOR_PHASE_5 | NO |
| FINAL_STATUS | SOURCE_FROZEN_PENDING_TRANSFER |
