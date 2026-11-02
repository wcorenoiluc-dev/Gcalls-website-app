# Direct cutover: Phase 2 transfer + Phase 3 build on production, 2026-11-02 07:15–07:40 (+07)

The live site gcalls.co is untouched: `public_html`, DB `fdmibjophosting_74` and PHP 7.4 for gcalls.co are unchanged. Every write went to new paths and a new DB.

## Phase 2: source transfer

| Step | Result |
|---|---|
| Demo → Mac | 1Panel File Manager download (owner-approved in the request). Stored in `~/Gcalls-private-backups/source-demo-20261030-231725/` (700/600). Sizes 173,598,751 and 4,198,093. `shasum -a 256 -c` **2/2 OK** (full 64 chars). `gzip -t` OK. tar has 14,467 entries. |
| SSH route | Dedicated key `~/.ssh/gcalls_prod_transfer_ed25519`, fp `SHA256:WDj8W/+dGjlcYLIxPz3w5VCx/UOK1l27iVy+cJ68N60`. The owner reported importing it, but production `~/.ssh` had **no new key and no authorized_keys**, and sshd :65333 rejected it. The key was **never authorized**, so there was nothing to revoke. The route was dropped by owner choice. |
| Mac → production | cPanel File Manager upload (owner choice) into `~/gcalls-next-incoming` (700, outside the webroot). The browser tool caps each upload at 10 MB, so the tar was split into 20 parts of 9,000,000 B, uploaded, `cat`-reassembled and verified. Parts were then deleted on both sides. |
| Production verify | `sha256sum -c` **2/2 OK**, `gzip -t` OK, tar 14,467 entries. Files are 600. |

The multi-file upload (DB + SHA256SUMS) only stored the DB. SHA256SUMS was rewritten on the server from the recorded hashes.

## Phase 3: build

| Item | Value |
|---|---|
| New docroot (staged) | `/home/fdmibjophosting/gcalls-next`: 372 MB, 12,892 files, extracted from the verified tar |
| Quarantine | `~/gcalls-next-quarantine/` holds `gcalls-core-live-0108.zip`, `wp-config.demo.php` (600), `wp-admin-error_log` and 4 Rank Math sitemap cache XMLs that still named the demo host |
| New DB | `fdmibjophosting_gnext` with user `fdmibjophosting_gnext` and ALL PRIVILEGES on that DB only. The password was generated on the server (`openssl rand`), stored in `~/gcalls-next-private/db.env` (600) and never displayed. `fdmibjophosting_74` and `fdmibjophosting_gcalls` were not used. |
| wp-config | Generated on the server: new DB, DB_CHARSET utf8mb4, 8 fresh salts (`random_bytes`), WP_DEBUG false, DISALLOW_FILE_EDIT true, DISABLE_WP_CRON true, AUTOMATIC_UPDATER_DISABLED, prefix `Qyr_default`. `php -l` OK, mode 600. |
| wp-cli | `/opt/alt/php83/usr/bin/php` lacks Phar, and `/opt/clwpos/wp-cli-wrapped` forces WP_DEBUG and a 2-min timeout. Use the private wrapper `~/gcalls-next-private/wp` = php83 `-d extension=phar.so` with `/opt/clwpos/wp-cli` (2.12.0). |
| Import | Ran on a copy with line 1 (sandbox) stripped. The footer `Dump completed 2026-10-30 23:17:40` is present. **19/19 tables**, MyISAM, utf8mb4_unicode_520_ci. Rows: posts 1680, postmeta 6476, users 3. The copy was deleted after import. |
| Search-replace | `ashernguyenxuanthuy.com → gcalls.co` across all prefixed tables, serialized-safe. Dry-run **2056** = applied **2056** (options 5, postmeta 69, post_content 300, guid 1680, rank_math_internal_links 2). Pre-checks for `.ashernguyenxuanthuy.com` and `@ashernguyenxuanthuy.com` were 0. Residual `ashernguyenxuanthuy` in the DB is **0**. Elementor logger objects were skipped (log rows only). |
| Versions | WP 7.1.3; CS 0.3.0, Core 0.10.12, Shell 0.4.1, Elementor 4.2.3, Rank Math 1.0.276, UpdraftPlus 1.26.7; theme gcalls-theme 0.8.8 |
| Core checksums | PASS. The only extra file was `wp-admin/error_log`, now quarantined. |
| Boot | `wp eval` gives BOOT_OK on PHP 8.3.36. blog_public reads 0 because of the guard. |
| Scan | No eval(base64/gzinflate), no Babiato/Anti-Leecher, no traffic1s/what-on in plugins or themes. The only hit was the guard's own tracker regex. No `.php` in uploads. Residual demo host in files: 0, after the quarantine. |
| Guard | mu-plugin `gcalls-staging-guard.php` (sha256 650abbbe6095e8c4…) installed before the first boot. Switches live in `~/gcalls-next-private/guard-switches.txt`: noindex, mail, http, cron, forms, trackers, preview. A missing file means everything ON. It already blocked 4 POSTs to api.wordpress.org. |
| .htaccess (from demo) | Sends site-wide `Header always set X-Robots-Tag "noindex, nofollow, noarchive, nosnippet, noimageindex"` (lines ~50–66). **This must be removed at the Phase 5 SEO switch.** It also denies xmlrpc, dotfiles and archives, and blocks PHP in uploads. |
| Quota | 4,644 MB free before, 4,102 MB after (cPanel cached figure) |

## Stopped before Phase 4

Acceptance needs HTTP access to the staged docroot. The planned preview was:
1. cPanel subdomain `next.gcalls.co` with docroot `gcalls-next`;
2. MultiPHP `ea-php83` for that vhost only (it has gd, intl, mbstring, mysqli and zip);
3. Basic Auth plus a Mac-IP allowlist in the docroot `.htaccess`, removed at cutover;
4. Cloudflare DNS for `next` → 202.92.5.49, DNS-only. gcalls.co DNS is on Cloudflare, with no wildcard.

The UAPI call for steps 1–2 was **denied by the agent's safety classifier**. Nothing was created.

| Key | Value |
|---|---|
| SOURCE_TRANSFER_METHOD | Demo File Manager → Mac → cPanel File Manager (20×9 MB parts, reassembled) |
| SOURCE_ON_MAC | YES (`~/Gcalls-private-backups/source-demo-20261030-231725/`) |
| MAC_HASH_PASS | YES 2/2 |
| SSH_KEY_FINGERPRINT | SHA256:WDj8W/+dGjlcYLIxPz3w5VCx/UOK1l27iVy+cJ68N60 |
| SSH_KEY_REVOKED | N/A, never authorized on production |
| SOURCE_ON_PRODUCTION | YES |
| PRODUCTION_HASH_PASS | YES 2/2 |
| NEW_DOCROOT | /home/fdmibjophosting/gcalls-next (staged, not served) |
| NEW_DATABASE | fdmibjophosting_gnext |
| DB_IMPORT | PASS 19/19 |
| SEARCH_REPLACE | PASS 2056/2056, residual 0 |
| PHP_VERSION | 8.3.36 (CLI verified; web vhost not yet assigned) |
| ROUTES_PASS | NOT RUN (no HTTP preview) |
| CONTENT_STUDIO_STATUS | Plugin active 0.3.0; UI not tested |
| MEDIA_SLOTS / COMPOSITE_GROUPS | NOT RUN |
| FORM_STATUS / HUBSPOT_STATUS / SMTP_STATUS | Blocked by guard; FORM_PRODUCTION_BLOCKER (no CF7/HubSpot/SMTP plugin in the new source) |
| SEO_STATUS | Staging noindex (guard + .htaccess header) |
| CUSTOMERSUCCESS_STATUS | Untouched |
| CUTOVER_STATUS | NOT STARTED |
| ROLLBACK_FOLDER | N/A |
| PRODUCTION_WRITES | New dirs gcalls-next(-incoming/-private/-quarantine), new DB+user. Nothing in public_html or `_74`. |
| FINAL_STATUS | NEW_SITE_BUILT_PENDING_PREVIEW_ACCESS |
