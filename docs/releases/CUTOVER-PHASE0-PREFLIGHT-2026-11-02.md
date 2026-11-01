# Direct cutover gcalls.co: Phase 0 preflight (read-only), 2026-11-02

Scope: read-only. 0 writes on production (no file, config, DB, PHP, addon or account change).
Method: cPanel UAPI GET calls from the logged-in session, plus read-only cPanel Terminal commands (`ls`, `du`, `grep` excluding passwords, `sha256sum -c`, `--version`). Anonymous curl from the Mac.

## Production facts

| Item | Value |
|---|---|
| Account | `fdmibjophosting` on `turboweb-102303.000nethost.com` (cPanel 138.0.19, jupiter) |
| Main domain | `gcalls.co` (aliases www, mail), SSL active, A = 202.92.5.49 |
| Docroot | `/home/fdmibjophosting/public_html` |
| Database / prefix | `fdmibjophosting_74` / `wprz_` (DB_HOST localhost) |
| WordPress | 6.4.3 |
| PHP (web) | CloudLinux selector user-level **7.4.33** (`alt-php74`, php-cgi). The vhost MultiPHP value is `ea-php73` "system default", and the selector overrides it. |
| PHP CLI | 7.4.33 (`php`). `/opt/alt/php83/usr/bin/php` = **8.3.36** |
| PHP versions offered | alt-php 4.4–8.5 and ea-php 5.1–8.5. **8.3 is available in both families.** |
| Per-domain PHP | Possible via MultiPHP (set the vhost to `ea-php83`, which bypasses the user-level selector). The other option is switching the selector to 8.3 account-wide. |
| MariaDB | 10.5.29 |
| WP-CLI | Not on PATH. `/opt/clwpos/wp-cli` (CloudLinux AccelerateWP) = **WP-CLI 2.12.0** is available system-wide, so nothing needs downloading. `~/.wp-toolkit` is empty, and the WP Toolkit feature is not exposed. |
| Other DBs | `_34`, `_62`, `_74` (440 MB), `_96`, `_wp57795`, `_wp913`, and **`fdmibjophosting_gcalls` (empty, 4 KB, has 1 user)**: pre-existing, origin unknown, not to be reused without owner OK |
| FTP | Only the main account plus a logs account. No sub-accounts. |
| SSH | Feature enabled, port **65333 reachable from the Mac** (TCP). Port 22 closed. No key was tested. |

## Space

| Item | Value |
|---|---|
| Quota | 15,360 MB |
| Used | 10,715.8 MB (includes ~887 MB MySQL) |
| Free | **4,644 MB** |
| Inodes | 106,219 used, no limit |
| public_html | 3.1 G: `.git` **1.1 G**, wp-content 1.5 G (uploads 1003 M, plugins 382 M, debug.log 28 M) |
| Rollback folder | 2.1 G |
| Other | lscache 771 M; tmp 939 M (analog 864 M); mail 24 M |
| Estimate for new site | tar 174 MB + extracted ≈0.3–0.5 GB (mostly images, not measured) + new DB <0.1 GB + final old-DB snapshot ≈60 MB, which comes to **≈0.8 GB**. With the 2 GB reserve, about 2.8 GB is needed against 4.6 GB free. **PASS, but tight** if a second copy is ever needed. |

## Rollback backups (unchanged)

`~/gcalls-rollback-20261031-002029/` (dir 700, files 600, outside the webroot):
- `gcalls-co-db-20261031-002029.sql.gz` 56,198,713 B: `sha256sum -c` **OK**
- `gcalls-co-files-20261031-002029.tar.gz` 2,196,353,026 B: `sha256sum -c` **OK**

The Mac copy in `~/Gcalls-private-backups/production-20261031-002029/` has the same sizes.

## customersuccess.vn

- The addon domain exists. servername `customersuccessvn.gcalls.co`, docroot **`/home/fdmibjophosting/public_html/customersuccess.vn`** (nested), PHP selector default.
- The docroot contains only `.htaccess` (279 B: a cPanel ea-php73 handler block), an empty `cgi-bin/` and `.well-known/`. **There is no site here.**
- DNS points to Cloudflare (172.67.186.31 / 104.21.76.31), not 202.92.5.49. `https://customersuccess.vn/` returns 200 (24 KB, `server: cloudflare`), so it is served from elsewhere.
- Risk if `public_html` is renamed: the live customersuccess.vn site is unaffected. The addon's configured path vanishes, which matters only for AutoSSL/.well-known validation.
- Proposed plan (not applied): before the swap, copy the 3 items into `gcalls-next/customersuccess.vn/` so the path still exists after the rename. Optional, and needs owner OK: change the addon docroot to `/home/fdmibjophosting/customersuccess.vn`.

## New site source

| Item | Value |
|---|---|
| Archive | `gcalls-source-demo-files-20261030-231725.tar.gz` 173,598,751 B `c0770f6b…8f49`; `gcalls-source-demo-db-20261030-231725.sql.gz` 4,198,093 B `ba06f6da…74ff1` |
| Location | **Demo host only** (`~/gcalls-private-backups`, xvfjmtpchosting). It is not on the Mac and not on production. Hashes were last verified 2026-11-01 22:00, not re-verified this turn (demo panel not logged in). |
| Contents | WP 7.1.3, CS 0.3.0, Shell 0.4.1, Core 0.10.12, Theme 0.8.8 (REHEARSAL-RESTORE-2026-10-30). Excludes updraft, cache and error_log. |
| Freshness | The demo is live now with the Shell bundle `main-Datn8SnI.js`, which is byte-name-identical to `gcalls-react-shell-0.4.1-05f9d29.zip`, and Theme 0.8.8. The newest public post, page and media are all from ≤2026-09-12. **Content Studio edits and drafts after 2026-10-30 23:17 cannot be seen anonymously**, so the owner must confirm there were none, or the source must be repackaged. |
| Not yet checked | gzip/tar integrity on production, and the malware/secret sweep of the archive. Both are Phase 1, once the archive is on production. |

## Transfer path

| Option | State |
|---|---|
| SSH/SFTP (Mac → prod :65333) | Port open. Needs the owner to import a public key in cPanel → SSH Access (a new credential, so not done in Phase 0). Then `scp -P 65333` into `~/gcalls-next-incoming/` (outside the webroot). |
| Same-provider internal copy | Both hosts are on `*.000nethost.com`. Support did an internal demo copy on 2026-11-01. Ask for a demo→prod copy into `/home/fdmibjophosting/gcalls-next-incoming/`. |
| FTP | Only the main account (whole home). A private-root sub-account would be a new credential. Demo-side FTP cannot be rooted privately. |
| File Manager upload | Not measured. A browser upload of 174 MB would first require a Mac copy, and there isn't one. |
| Terminal pull from an authenticated private source | Production can reach demo FTP :21, but the demo FTP roots are webroot-only, which the owner rule forbids. |

## MariaDB compatibility

The source has 19 tables and 63 text columns, all `utf8mb4_unicode_520_ci`, which MariaDB 10.5 supports. The source dump comes from 11.4: **strip the first line `/*M!999999\- enable the sandbox mode */`** before importing. No engine conversion is expected (InnoDB).

## Additional findings (not blockers for the swap)

- `public_html/.git` is 1.1 G. `/.git/HEAD` returns 403 and `wp-content/debug.log` returns 406, so neither is publicly readable right now. Both leave with the legacy folder.
- The legacy `.user.ini` sets `auto_prepend_file` to the absolute path `/home/fdmibjophosting/public_html/wordfence-waf.php`. After the swap it sits in the rollback folder and stays valid only once that folder is renamed back. The new docroot must not inherit it.
- Earlier records still apply to a direct cutover and stay owner decisions:
  - production content and URLs missing on the new site (url-map: 43×301, 20×410, 21 manual);
  - CF7, HubSpot and SMTP not configured on the demo;
  - Rank Math noindex/staging settings on the demo.

## Result

| Key | Value |
|---|---|
| CPANEL_AUTH | OK (owner session, tab in Claude group) |
| PRODUCTION_ACCOUNT | fdmibjophosting / gcalls.co |
| PRODUCTION_DOCROOT | /home/fdmibjophosting/public_html |
| PRODUCTION_DATABASE | fdmibjophosting_74 |
| PRODUCTION_PREFIX | wprz_ |
| PRODUCTION_PHP | 7.4.33 (CloudLinux selector, user-level) |
| PHP_83_AVAILABLE | YES (alt-php83 8.3.36 + ea-php83; per-vhost via MultiPHP) |
| WPCLI_STATUS | AVAILABLE at /opt/clwpos/wp-cli 2.12.0 (not on PATH) |
| QUOTA_TOTAL | 15,360 MB |
| SPACE_USED | 10,716 MB |
| SPACE_FREE | 4,644 MB (need ≈2.8 GB incl. 2 GB reserve) |
| INODES | 106,219 / unlimited |
| ROLLBACK_BACKUP_STATUS | PRESENT, sha256 2×OK, outside webroot, untouched |
| CUSTOMERSUCCESS_DOCROOT | /home/fdmibjophosting/public_html/customersuccess.vn (empty shell; live site served via Cloudflare elsewhere) |
| CUSTOMERSUCCESS_RISK | LOW (copy 3 items into new docroot before swap; optional docroot move needs owner OK) |
| NEW_SOURCE_ARCHIVE | gcalls-source-demo-{files,db}-20261030-231725 (on demo host only) |
| NEW_SOURCE_FRESHNESS | CODE CURRENT (Shell 0.4.1 bundle matches live demo); CS/draft edits after 2026-10-30 23:17 UNVERIFIED |
| NEW_SOURCE_SIZE | 173,598,751 B + 4,198,093 B |
| SAFE_TRANSFER_METHOD | NOT ESTABLISHED (candidates: SSH key via cPanel → scp :65333, or provider internal copy) |
| MARIADB_COMPATIBILITY | PASS (utf8mb4_unicode_520_ci; strip sandbox line) |
| BLOCKERS | 1) source archive not on production and no approved private transfer path; 2) owner confirmation that no CS edits happened on demo after 2026-10-30 23:17 (else repackage) |
| READY_FOR_PHASE_1 | NO |
| FINAL_STATUS | PHASE0_DONE_BLOCKED_SOURCE_TRANSFER |
