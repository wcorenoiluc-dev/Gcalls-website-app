# Post-cutover P1: missing menu (React Shell 0.4.2) + authenticated Content Studio acceptance, 2026-11-02

## Phase A/B: snapshot and classification

The probe ran with Playwright on gcalls.co and on the demo. Paths were `/`, `/gcalls-plus-webphone/`, `/tich-hop/hubspot/`, `/blog/` and one post. Widths were 1440, 1024, 768 and 390.

- **Anonymous: production = demo, both correct.**
  - At 1440, 1024 and 768 the header is `fixed`, 65 px tall, at top 0, with 8 visible controls: logo, Sản phẩm, Giải pháp, Tích hợp, Theo ngành, Tài nguyên, Bảng giá, Đăng ký tư vấn.
  - At 390 it shows the logo plus the "Mở menu" button.
  - Same bundle (`main-Datn8SnI.js`), same manifest. There was no cache or asset mismatch.
- **Logged in, owner's Chrome, 1680 px:**
  - `#wpadminbar` is `fixed`, top 0, 32 px tall, z-index 99999, and `html` gets `margin-top: 32px`.
  - The React header is `fixed top-0 z-50`, so it sat **under** the admin bar. The bar covered the top half of the header, where the nav labels sit.
  - The body classes were `gcalls-react-shell customize-support`. There is **no `admin-bar` class**, because the Shell template does not emit WordPress's body class, so no CSS could compensate.

Classification: **C (hidden only when an admin is logged in)**. A, B, F, G and H were ruled out:
- the menu is in the DOM and its CSS is visible;
- the data is complete;
- HTML, JS and CSS are the same version;
- assets return 200.

The demo runs the same code (`05f9d29`). It has had the same defect since the Shell header has existed; every earlier audit ran anonymously.

## Phase C: root cause

**MENU_ROOT_CAUSE:**
- The React Shell `Header` (`fixed top-0`, z 50) and the `MobileMenu` drawer (`fixed inset-0`, z 60) took no account of the WordPress admin bar (`fixed`, 32/46 px, z 99999).
- For logged-in users the bar covered the header's controls. On mobile it **intercepted the hamburger click** (Playwright: "`<div id="wpadminbar">` intercepts pointer events").
- WordPress's usual CSS fix (`.admin-bar header{top:32px}`) has nothing to match, because the Shell does not print the `admin-bar` body class.
- The theme header used on posts (`#gcalls-header`) is unaffected: the theme template prints `body_class()` and the header already sits at top 32.

## Phase D: fix (source, not config)

- `src/components/navigation/useAdminBarOffset.ts` (new) returns the live bottom edge of `#wpadminbar`:
  - 32 px on desktop;
  - 46 px at ≤782 px;
  - shrinking to 0 as the bar scrolls away at ≤600 px, where it is `position:absolute`.
  - It is driven by scroll, resize, a ResizeObserver, and a MutationObserver, because the bar is printed after the app root.
  - It returns 0 when there is no bar, so anonymous rendering is unchanged.
- `Header.tsx` gets `style.top = adminBarOffset`. `MobileMenu.tsx` gets `top` on the drawer wrapper.
- `gcalls-react-shell.php`: 0.4.1 → **0.4.2** (header + constant).
- Regression guard `scripts/header-admin-bar-audit.mjs` (`npm run test:header-admin-bar`):
  - injects a bar reproducing WP's three layouts and checks with **hit tests**;
  - live 0.4.1: **29/34 fail**;
  - 0.4.2 locally and live: **35/35**;
  - the `--break=no-offset` control fires.
- Commit `f0270b0`. Typecheck clean. `build:wordpress` OK.
  - `content-manifest.json` and `routes.json` are byte-identical (manifest sha `ce40e4dc…`).
  - `verify:shell`: 38 routes, 82 chunks OK.
  - Existing `test:header` on the 0.4.2 build: **PASSED** (38 routes × 4 viewports, 0 failures, 32 menu hrefs, 0 broken).
- ZIP `wordpress/dist/gcalls-react-shell-0.4.2-f0270b0.zip`: 732,194 B, sha256 `7a6739ab41565488e8bcc0dfda0dcd7aeab1adc0cc888a37f20202a9555ded86`, 107 files, `unzip -t` OK.

**Deploy, 09:24:48 +07** (`~/gcalls-next-private/cutover.log`):
1. Uploaded the ZIP to `~/gcalls-next-private`. `sha256sum -c` OK.
2. Staged it outside the docroot.
3. `mv public_html/wp-content/plugins/gcalls-react-shell` → `~/gcalls-next-private/rollback-gcalls-react-shell-0.4.1`, then `mv` the staged 0.4.2 into place (dir 755, files 644).
4. `wp plugin list`: gcalls-react-shell active **0.4.2**. HTML immediately references `main-JVbIyJAS.js`.

Nothing was edited in place on production: no DB change, no minified-file edit.

**CACHE_LAYER:** none involved.
- There is no LiteSpeed page cache (no LSCache plugin or rules), so HTML served the new bundle on the first request.
- The gcalls.co apex is DNS-only, not Cloudflare-proxied.
- Assets are content-hashed. No purge was needed, and none was done.

**Rollback:** `mv` the plugin dir back from `~/gcalls-next-private/rollback-gcalls-react-shell-0.4.1`. The 0.4.1 ZIP `gcalls-react-shell-0.4.1-05f9d29.zip` is also kept in `wordpress/dist`.

## Phase E: menu acceptance

| Check | Result |
|---|---|
| Admin bar audit, live (1440/1024/768/390 × 4 paths, bar and no bar) | 35/35. Header below the bar, every header control hit-testable, drawer below the bar, drawer close button hit-testable, Escape closes, scroll lock released, header back at top 0 after the ≤600 px bar scrolls away, anonymous header top exactly 0 |
| Owner session, real Chrome, 1680 px | header top 32 = bar bottom, 8 controls, 0 covered. "Sản phẩm" dropdown opens on click with all items, Escape closes with focus back on the button. Post page (theme header) top 32, 0 covered, stays 32 after scroll |
| `test:header` (0.4.2 build) | PASSED. 6 groups, real pointer open, aria-expanded/controls, one panel at a time, outside click and Escape close, ArrowDown/Tab focus, panel not clipped, mobile drawer with 6 accordions, links ≥44 px, scroll lock only while open, no overflow, 32 hrefs OK |
| `test:header` against live gcalls.co (0.4.2) | **PASSED**: 38 routes × 4 viewports, 0 failures, 32 menu hrefs, 0 broken |
| Responsive sweep 38 × 3 (live, anonymous) | 114/114 HTTP 200 + React root, 0 broken images, 0 overflow, 0 failed/mixed/foreign-host requests. Only the pre-existing desktop `/` console 404 line, unchanged since the demo baseline |

## Phase F: Content Studio (owner session, read-only)

| Check | Result |
|---|---|
| Opens | `admin.php?page=gcalls-content-studio` loads, editor and preview render, no PHP warning or notice in the page |
| Routes | 38 (REST `gcalls/v1/content`, authenticated): content 16 / media 7 / review 15; 23 editable |
| Media slots | 78 (78 unique) in the authenticated manifest |
| Composite groups | 7 (`home.hero` 5 layers, `home.workFromAnywhere` 2, `gcallsPlus.hero` 3, `gcallsPlus.performance` 2, `crmIntegration.hero` 2, `hubspot.uiPreview` 2, `salesforce.uiPreview` 2), giving 7 wholes + 18 layers = 25, matching P2 |
| Homepage editor | 17 manifest sections, grouped under the consolidated block labels (Hero · Bộ giải pháp ×2 · Webphone ×8 · Tại sao chọn Gcalls · Lĩnh vực · Khách hàng · Đối tác · Blog · Liên hệ). The hero shows 6 image controls (whole + 5 layers) |
| Whole/child | The whole image is not set ("Đang sử dụng hình mô phỏng mặc định"), so the "Tùy chỉnh từng thành phần" children are present, which is correct for that state. **Toggling whole on/off was not exercised live**: it needs a media pick, and that risked a write. The behaviour is covered by the P2 composite suite (23/23). |
| Technical fields | 0 (`id` / `anchorId` / `n` / `key` / `slug` labels) |
| Unicode | Vietnamese renders correctly, 0 mojibake |
| Writes | 0: no save, no publish, no upload, no draft. Drafts across routes: 0. home v24, publishedRevision 1852, updatedAt 2026-10-03 unchanged. Anonymous publish returns 401 |
| Errors | `public_html/error_log` holds only 4 pre-cutover CLI lines ("Module dom already loaded", 07:28–07:33 from Phase 3 wp-cli). 0 new entries |

## Phase G: post-cutover state

- `guard-switches.txt` is present, mode 600, `mail http cron forms trackers`.
- `blog_public` is 1, meta robots `index, follow`, no X-Robots-Tag.
- Sitemap: 3 sub-sitemaps, 57/57 URLs return 200.
- URL map: 301 43/43 and 410 20/20; `/call-center/` → `/blog/`.
- customersuccess.vn: 200.
- Rollback: `public_html-old-20261102-080416` present. DBs `_74` and `_gnext` present. `~/gcalls-rollback-20261031-002029` present. Nothing deleted.

## Report

| Key | Value |
|---|---|
| MENU_ROOT_CAUSE | Fixed Shell header/drawer under the WP admin bar (z 99999) for logged-in users; no `admin-bar` body class for CSS to key on. Class C |
| MENU_FIX_TYPE | Source fix (React Shell), packaged and deployed as a plugin dir swap |
| FILES_CHANGED | `src/components/navigation/useAdminBarOffset.ts` (new), `Header.tsx`, `MobileMenu.tsx`, `gcalls-react-shell.php`, `scripts/header-admin-bar-audit.mjs` (new), `package.json` (script) |
| PLUGIN_VERSION_BEFORE_AFTER | gcalls-react-shell 0.4.1 → 0.4.2 (rollback dir kept) |
| CACHE_LAYER | none (no page cache, apex not proxied, hashed assets) |
| DESKTOP_MENU | PASS |
| MOBILE_MENU | PASS |
| AUTHENTICATED_MENU | PASS (was FAIL) |
| ANONYMOUS_MENU | PASS (unchanged, top 0) |
| KEYBOARD_ACCESSIBILITY | PASS (Escape returns focus, ArrowDown/Tab into panel, drawer focus and Escape) |
| ROUTES_PASS | 38/38 (114/114 HTTP 200 + root) |
| CONSOLE_STATUS | no new errors (1 pre-existing third-party 404 line on desktop `/`) |
| CONTENT_STUDIO_LOGIN | PASS (owner session) |
| CONTENT_STUDIO_ROUTES | 38 (16/7/15) |
| CONTENT_STUDIO_SLOTS | 78/78 |
| CONTENT_STUDIO_GROUPS | 7/7 |
| CONTENT_STUDIO_PREVIEW | PASS |
| CONTENT_STUDIO_WRITES | 0 |
| SEO_STATUS | production, unchanged |
| GUARD_STATUS | mail/http/cron/forms/trackers ON, noindex OFF |
| ROLLBACK_STATUS | site folder + `_74` + Shell 0.4.1 dir all kept |
| READY_FOR_BLOG_RECONCILIATION | YES |
| READY_FOR_FORM_INTEGRATION | YES |
| FINAL_STATUS | LIVE_UI_ACCEPTED_PENDING_CONTENT_AND_FORM |

Production writes in this lane: the Shell plugin dir swap plus the uploaded ZIP and rollback dir in `~/gcalls-next-private`. Nothing else.
