# Production backup — gcalls.co, 2026-10-31 (00:20–00:35 +07)

Writes to production WordPress: **0**. Specifically:
- PHP not upgraded;
- WordPress, plugins and themes not updated;
- no write request to WordPress;
- nothing deleted on production.

Hosting-level file writes on production were limited to `~/gcalls-rollback-20261031-002029/`, which is mode 700 and sits outside `public_html`.

**FINAL_STATUS = PRODUCTION_BACKUP_VERIFIED_OFFHOST_MAC.** The target was PRODUCTION_ROLLBACK_READY. It is **not** reached yet because two things are missing:
- copy #2 on the demo hosting is only partial (DB archive only, as of 2026-10-31 05:41);
- the restore test has not run.

Both depend on owner steps, listed at the end.

## P0 — identity (read-only: cPanel UAPI + Terminal)

| | |
|---|---|
| cPanel | `turboweb-102303.000nethost.com:2083`, account `fdmibjophosting`, cPanel 138.0.19 |
| Main domain | **gcalls.co** → `/home/fdmibjophosting/public_html` |
| Other domain | addon `customersuccess.vn` → `public_html/customersuccess.vn` (4 KB, nested inside the gcalls.co docroot) |
| Database | `fdmibjophosting_74` (from wp-config; ≈440 MB). **Prefix `wprz_`**. 167 tables: 163 MyISAM, 3 InnoDB, 1 MEMORY. |
| Other DBs on account | `_34`, `_62`, `_96` (115 MB), `_gcalls` (empty), `_wp57795` (30 MB), `_wp913` (254 MB). None of them is used by gcalls.co. |
| WordPress | 6.4.3 |
| PHP | vhost `ea-php73` in MultiPHP. CLI and runtime report **7.4.33** (CloudLinux selector). Not changed. |
| MariaDB | 10.5.29 |
| Sizes | public_html 3.1 GB (.git 1.1 GB, wp-content 1.5 GB: uploads 1003 MB, plugins 382 MB, themes 25 MB). Outside the docroot: tmp 942 MB, lscache 764 MB, mail 24 MB. |
| Quota | 8.57 / 15 GB before the backup; **10.73 / 15 GB** after it |

Observed but not touched (logged for the H task list):
- `wp-content/debug.log`
- `wp-content/maintenance/` and `maintenance.php`
- `wp-content/backuply/`
- `public_html/.git` (1.1 GB)
- `.htaccess.bk`

## Backup

| Artifact | Bytes | SHA-256 |
|---|---|---|
| `gcalls-co-db-20261031-002029.sql.gz` | 56,198,713 | `ad031f6a06f10d3e91e927a27fe6906f16ac15de2d4fa8243b0d1ef0f84409be` |
| `gcalls-co-files-20261031-002029.tar.gz` | 2,196,353,026 | `ed7a1fb2e781ead01a4dc789cd47d74e5867534e36274656f3a3f4eec085e1e6` |

**DB dump**
- Tool: `mysqldump --lock-tables --quick --routines --triggers --hex-blob --default-character-set=utf8mb4`. `--lock-tables` gives the MyISAM tables a consistent snapshot; the read lock lasted about 9 s and never blocked reads.
- Credentials: a temporary `[client]` file (mode 600) was built from wp-config by `mkcnf.php` and deleted right after the dump. No password was printed.
- Checks: exit 0, stderr empty, `gzip -t` OK. The dump has a header and the footer `Dump completed on 2026-10-31 0:21:53`. All 167 `CREATE TABLE` statements are present, including posts, postmeta, options, users, usermeta, terms and yoast_indexable.
- An earlier `--single-transaction` dump of the same DB was overwritten by this one, because `--single-transaction` does not give consistency for MyISAM.

**Files**
- Tool: `nice -n 19 ionice -c3 tar -czf … public_html`, i.e. the whole docroot, including `.git` and `customersuccess.vn`.
- Checks: `gzip -t` OK, **52,334 entries**. The archive contains .htaccess, wp-config.php, wp-admin, wp-includes/version.php, plugins, themes, uploads, .git/HEAD and customersuccess.vn.

| Copy | Location | Verified |
|---|---|---|
| Production (original) | `/home/fdmibjophosting/gcalls-rollback-20261031-002029/` (700, with SHA256SUMS) | source |
| **#1 Mac** | `~/Gcalls-private-backups/production-20261031-002029/` (700/600) | `shasum -a 256 -c SHA256SUMS` → **both OK** |
| #2 demo hosting | `~/gcalls-private-backups/production-20261031-002029/` | **PARTIAL (2026-10-31 05:41)** — only `gcalls-co-db-20261031-002029.sql.gz` arrived (56,198,713 B, size matches). `SHA256SUMS` and the 2.2 GB files tarball are still missing, so `sha256sum -c` has not run. |

**Full Account Backup: DEFERRED (quota risk).** After the archives were made, about 4.3 GB of quota is free. A cPanel full backup covers the whole home directory, which now includes the 2.2 GB rollback folder, plus 7 DBs, tmp and lscache. That would most likely exceed the 15 GB quota, and a full quota on this account breaks MySQL, sessions and uploads for gcalls.co. It can be run after copies #1 and #2 are verified and the restore test passes, once the on-host rollback folder may be removed, or after a quota increase.

**Production compatibility note.** The dump begins with `/*M!999999\- enable the sandbox mode */`, which even the 10.5.29 client emits. Restoring onto production 10.5 itself is fine. The same line in a *demo* dump must be stripped before importing into 10.5.

## Why copy #2 and the restore test stopped

- **No direct copy path.** SSH is closed in both directions between the hosts (demo :22 refused; production :22 refused). The browser upload tool is limited to 10 MB.
- **FTP 21 from production → demo is open.** A demo FTP account needs a password, which only the owner may create and type.
- **Restore-test host decided (owner, 2026-10-31):** the test runs **on `gcalls.ashernguyenxuanthuy.com` itself**, overwriting the current rehearsal site, instead of a separate `old-gcalls` subdomain. No new DNS record is needed. The rehearsal site is recoverable from `gcalls-source-demo-{files,db}-20261030-231725.*` in the same backups folder.

## Owner steps → then the agent continues

1. **Check free space on the demo** (panel Terminal: `df -h ~`, or the panel quota view). The missing archive is 2.2 GB; allow ≥ 2.5 GB.
2. **Production cPanel Terminal:** resend the two missing files, with resume enabled so a 2.2 GB transfer can be retried without starting over:
   ```
   cd ~/gcalls-rollback-20261031-002029 && curl --ssl --ftp-pasv -C - --user <FTP_USER> -T "{SHA256SUMS,gcalls-co-files-20261031-002029.tar.gz}" ftp://onehost-wphn032504.000nethost.com/
   ```
3. Tell the agent. The agent then:
   - verifies SHA-256 on the demo (`sha256sum -c SHA256SUMS`, expects 2 × OK);
   - confirms the current rehearsal site is recoverable (already covered by `gcalls-source-demo-*-20261030-231725.*`);
   - restores production onto `gcalls.ashernguyenxuanthuy.com` (PHP 7.4 to match production; noindex; mail, cron and HubSpot guard), **stripping the `/*M!999999\- enable the sandbox mode */` line** before importing;
   - runs search-replace with a dry-run first, then acceptance.

## Report

| Field | Value |
|---|---|
| PRODUCTION_CPANEL_AUTH | YES |
| PRODUCTION_FOUND | YES (gcalls.co = main domain) |
| PRODUCTION_DOCUMENT_ROOT | /home/fdmibjophosting/public_html |
| PRODUCTION_DATABASE | fdmibjophosting_74, prefix wprz_ |
| PRODUCTION_PHP | 7.4.33 (vhost ea-php73), unchanged |
| PRODUCTION_WORDPRESS | 6.4.3 |
| PRODUCTION_MARIADB | 10.5.29 |
| PRODUCTION_SIZE | files 3.1 GB, DB ≈440 MB |
| FULL_ACCOUNT_BACKUP | DEFERRED, quota risk |
| FILE_ARCHIVE | gcalls-co-files-20261031-002029.tar.gz, verified |
| SQL_DUMP | gcalls-co-db-20261031-002029.sql.gz, verified |
| OFFHOST_COPY_MAC | YES, SHA-256 match |
| OFFHOST_COPY_DEMO | PARTIAL — DB archive only; files tarball + SHA256SUMS missing |
| BACKUP_IN_PUBLIC_WEBROOT | NO |
| RESTORE_TEST | NOT_RUN (needs the files tarball on the demo); target = gcalls.ashernguyenxuanthuy.com, overwriting rehearsal (owner decision 2026-10-31) |
| PRODUCTION_WRITES | 0 to WordPress/DB; files only in ~/gcalls-rollback-20261031-002029 |
| ROLLBACK_READY | NO, until the restore test passes |
| FINAL_STATUS | PRODUCTION_BACKUP_VERIFIED_OFFHOST_MAC |

## Pre-restore verification — 2026-11-01 20:29 +07 (read-only, demo panel Terminal)

Trigger: the owner relayed that hosting had internally moved `SHA256SUMS` and `gcalls-co-files-20261031-002029.tar.gz` into the private folder. **That claim does not hold on the server.** Nothing was written, extracted, imported or overwritten.

| Check | Result |
|---|---|
| 1. Backups in any webroot (`~/public_html`, `~/domains/*`) | **0** — PASS |
| 2a. `gcalls-co-db-20261031-002029.sql.gz` | present, 600 in 700 dir, **56,198,713 B** — PASS |
| 2b. `gcalls-co-files-20261031-002029.tar.gz` | **MISSING.** `find ~` (all filesystems) for `gcalls-co-*`/`SHA256SUMS*` → only the SQL. `find ~ -size +1G` → **0 files**. `du -sh ~` = 1.9 GB total, so a 2.2 GB archive cannot be anywhere in the home. |
| 3. `sha256sum -c SHA256SUMS` | **NOT RUN** — `SHA256SUMS` missing |
| 4. Space | Panel quota **1.75 / 20 GB** (≈18.2 GB free); disk `/dev/sda4` 832 GB free. Estimated restore need ≈ 2.2 (archive) + 3.1 (extract) + 3.1 (docroot copy, or ≈2.0 without `.git`) + ≈1 GB DB ≈ **9.4 GB** → would PASS once the archive exists |
| 5. Demo source backups | db `ba06f6da…dbc74ff1`, files `c0770f6b…c0638c874591d68f49` — **both match H1**; `gzip -t` OK; tar lists **14,467** entries — PASS |
| 6–7. Restore + acceptance | **NOT STARTED** (gate 2b/3 failed) |

Private folder contents (unchanged): `production-20261031-002029/` holds only the SQL; `gcalls-private-backups/` still holds the source-demo pair, `rehearsal-guard.php`, `restore-tmp/`, `rehearsal-fastinstall/`.

Reminder for the restore once the archive arrives: the production tar will replace the rehearsal docroot, which drops `wp-content/mu-plugins/rehearsal-guard.php`; re-install it from `gcalls-private-backups/rehearsal-guard.php` (and extend it for production's FluentSMTP/leadin/CF7) **before** the first web request to the restored site.

**FINAL_STATUS = BLOCKED_PRODUCTION_FILES_ARCHIVE_NOT_ON_DEMO.** ROLLBACK_READY = NO. Rehearsal site and gcalls.co untouched.

## Phase 1 preflight — 2026-11-01 21:03 +07 (demo panel Terminal + FTP list)

The owner reported the upload complete. The archive has now arrived.

| Check | Result |
|---|---|
| 1. Folder `/home/xvfjmtpchosting/gcalls-private-backups/production-20261031-002029/` | present, **700** — PASS |
| 2. Three files | `SHA256SUMS` (207 B), DB, files tar — all present — PASS |
| 3. Sizes | DB **56,198,713** B, files **2,196,353,026** B — exact — PASS |
| 4. `sha256sum -c SHA256SUMS` | **2 × OK**; hashes `ad031f6a…f84409be` / `ed7a1fb2…085e1e6` match the Backup table above — PASS |
| 5a. Modes | Arrived as **644** on the tar and `SHA256SUMS` (inside a 700 dir, so not exposed). Tightened with `chmod 600` (the only write of the run); now 700/600/600/600 — PASS after fix |
| 5b. Backups in `~/public_html` or `~/domains/*` | 0 — PASS |
| 5c. Space | home 3.9 GB used / 20 GB panel quota → ≈16 GB free vs ≈9.4 GB needed — PASS |
| 5d. Demo source backups | `ba06f6da…dbc74ff1` / `c0770f6b…c0638c874591d68f49` match H1; `gzip -t` OK (tar listed 14,467 entries at 20:29) — PASS |
| 6. FTP accounts (read-only, `/domain/ftp-account`) | **FAIL.** Total 2: `xvfjmtpchosting_gcallsprivate2` → **`/home/xvfjmtpchosting`** (whole home), created 01-11-2026 20:40:50, **active**; and system `xvfjmtpchosting` → `/home/xvfjmtpchosting`, active (OK). |

**Why this is a stop, not a formality:** the temporary account is rooted at the entire home directory, not just the private folder. Its credentials can read `gcalls-private-backups/` (production DB + files with wp-config and salts), the demo and rehearsal docroots, and their `wp-config.php` files. The agent did not delete or edit it, as instructed.

Phase 2 (restore) **NOT STARTED**. Rehearsal site, demo and gcalls.co untouched.

**FINAL_STATUS = BLOCKED_TEMP_FTP_ACCOUNT_STILL_ACTIVE.** ROLLBACK_READY = NO. Backup side is fully verified, so Phase 2 can start as soon as the owner removes `xvfjmtpchosting_gcallsprivate2` (and a re-read of the FTP list shows only `xvfjmtpchosting`).
