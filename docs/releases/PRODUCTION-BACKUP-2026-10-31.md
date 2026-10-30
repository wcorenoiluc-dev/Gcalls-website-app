# Production backup — gcalls.co, 2026-10-31 (00:20–00:35 +07)

Writes to production WordPress: **0**. Specifically:
- PHP not upgraded;
- WordPress, plugins and themes not updated;
- no write request to WordPress;
- nothing deleted on production.

Hosting-level file writes on production were limited to `~/gcalls-rollback-20261031-002029/`, which is mode 700 and sits outside `public_html`.

**FINAL_STATUS = PRODUCTION_BACKUP_VERIFIED_OFFHOST_MAC.** The target was PRODUCTION_ROLLBACK_READY. It is **not** reached yet because two things are missing:
- copy #2 is not yet on the demo hosting;
- the restore test at `old-gcalls` has not run.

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
| #2 demo hosting | target `~/gcalls-private-backups/production-20261031-002029/` (700, created, still empty) | **PENDING** |

**Full Account Backup: DEFERRED (quota risk).** After the archives were made, about 4.3 GB of quota is free. A cPanel full backup covers the whole home directory, which now includes the 2.2 GB rollback folder, plus 7 DBs, tmp and lscache. That would most likely exceed the 15 GB quota, and a full quota on this account breaks MySQL, sessions and uploads for gcalls.co. It can be run after copies #1 and #2 are verified and the restore test passes, once the on-host rollback folder may be removed, or after a quota increase.

**Production compatibility note.** The dump begins with `/*M!999999\- enable the sandbox mode */`, which even the 10.5.29 client emits. Restoring onto production 10.5 itself is fine. The same line in a *demo* dump must be stripped before importing into 10.5.

## Why copy #2 and the restore test stopped

- **No direct copy path.** SSH is closed in both directions between the hosts (demo :22 refused; production :22 refused). The browser upload tool is limited to 10 MB.
- **FTP 21 from production → demo is open.** A demo FTP account needs a password, which only the owner may create and type.
- **`old-gcalls.ashernguyenxuanthuy.com` has no DNS record.** `gcalls.` is an explicit A record, not a wildcard. DNS is on inet.vn (ns1–3.inet.vn), so the owner must add `old-gcalls A 103.75.184.31`.

## Owner steps → then the agent continues

1. **inet.vn:** add the A record `old-gcalls.ashernguyenxuanthuy.com → 103.75.184.31`.
2. **Demo panel → "Tài khoản FTP":** create an FTP account whose directory is `gcalls-private-backups/production-20261031-002029`, and choose its password yourself.
3. **Production cPanel Terminal** (the tab in the Claude group): run the command below. curl asks for the FTP password, and you type it.
   ```
   cd ~/gcalls-rollback-20261031-002029 && curl --ssl --user <FTP_USER> -T "{SHA256SUMS,gcalls-co-db-20261031-002029.sql.gz,gcalls-co-files-20261031-002029.tar.gz}" ftp://onehost-wphn032504.000nethost.com/
   ```
4. Tell the agent. The agent then:
   - verifies SHA-256 on the demo;
   - creates `old-gcalls` (separate root, DB and user; PHP 7.4 to match production; SSL; noindex; mail, cron and HubSpot guard);
   - restores, runs search-replace with a dry-run first, and runs acceptance.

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
| OFFHOST_COPY_DEMO | PENDING (owner FTP step) |
| BACKUP_IN_PUBLIC_WEBROOT | NO |
| RESTORE_TEST | NOT_RUN (needs copy #2 + DNS) |
| PRODUCTION_WRITES | 0 to WordPress/DB; files only in ~/gcalls-rollback-20261031-002029 |
| ROLLBACK_READY | NO, until the restore test passes |
| FINAL_STATUS | PRODUCTION_BACKUP_VERIFIED_OFFHOST_MAC |
