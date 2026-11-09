# Gcalls measurement register

The single place that records how gcalls.co is measured. A later session should
be able to read this file and `CTA-REGISTRY.tsv` and verify the whole system
without re-deriving anything.

- **Last verified:** 2026-11-09
- **Performed by:** Claude (session `feature/gcalls-measurement-20261109`)
- **Status:** foundation built and tested locally. **Not deployed. Not live.**
  Blocked on owner input — see [Owner input required](#owner-input-required).

> **Never record in this file:** passwords, cookies, recovery codes, API tokens,
> Gmail app passwords, HubSpot tokens, or any lead data. GA4 and GTM IDs are
> configuration, not secrets, and belong here. Nothing else does.

## 1. Production

| | |
| --- | --- |
| Domain | https://gcalls.co |
| Hosting account | `fdmibjophosting` |
| Docroot | `/home/fdmibjophosting/public_html` |
| Database | `fdmibjophosting_gnext` |
| Table prefix | `Qyr_default` (per Site Health) |
| Public rendering | React Shell plugin (37 marketing routes) + `gcalls-theme` (blog and the rest) |
| SEO | Rank Math (`/sitemap_index.xml`) |
| i18n | Polylang, Vietnamese only today |

Values above are **as supplied in the task brief**; this session verified the
domain, the rendering split and the sitemap over HTTP, and did **not** have
shell or database access to confirm the account, docroot, database or prefix.

## 2. Google accounts and IDs

**None of this is decided yet.** This session had no browser tooling, so it
could not sign in to Google, audit the existing properties, or create anything.

| | |
| --- | --- |
| GA4 account | **UNKNOWN — owner to confirm** |
| GA4 property name | **UNKNOWN** |
| GA4 property ID | **UNKNOWN** |
| GA4 Measurement ID | **UNKNOWN** (`G-XXXXXXXXXX`) |
| GTM account | **UNKNOWN** |
| GTM container name | **UNKNOWN** |
| GTM container ID | **UNKNOWN** (`GTM-XXXXXXX`) |
| Published GTM version | none |

Target architecture, agreed in the brief:

```
gcalls.co  ->  GTM (one web container)  ->  GA4 (one property)
```

If a property must be created: name `Gcalls Production`, timezone Vietnam,
currency VND, web stream `https://gcalls.co` named `Gcalls Website Production`.
Do **not** create one before auditing what already exists — a duplicate
property splits history permanently.

## 3. Installation method

A dedicated plugin, `gcalls-measurement`, and nothing else.

| | |
| --- | --- |
| Path | `wordpress/wp-content/plugins/gcalls-measurement/` |
| Version | 0.1.0 |
| Branch | `feature/gcalls-measurement-20261109` |
| Deployed | **no** |

Why a separate plugin rather than the theme, `gcalls-core` or the React Shell:
measurement then has its own lifecycle and a one-click rollback (deactivate)
that cannot disturb a product release. The WordPress Theme Editor is never used.

### Where the container ID lives

One source of truth, resolved in this order:

1. `GCALLS_GTM_ID` constant in `wp-config.php` (pins the value; the settings
   field goes read-only);
2. the `gcalls_measurement_container_id` filter;
3. the `gcalls_measurement_container_id` option — what **Settings → Gcalls
   Measurement** writes. This is the normal case.

A container ID hard-coded anywhere else is a bug: that is how a site ends up
loading GTM twice.

**With no container ID configured the plugin emits nothing at all.** It is safe
to deploy before the Google side exists; it simply does nothing until configured.

### What it puts on the page

In `wp_head` at priority 1, in this order — the order matters, because the GA4
configuration tag usually fires first and would otherwise send a `page_view`
with the page variables missing:

1. `window.dataLayer = window.dataLayer || []`
2. one push of `{page_type, page_path, language}`
3. the GTM container snippet

Then the `<noscript>` iframe on `wp_body_open` (the theme fires it), and
`assets/js/gcalls-measurement.js` in the footer.

### Where it stays silent

wp-admin, wp-login, REST, AJAX, cron, WP-CLI, XML-RPC, feeds, robots,
trackbacks, post previews, the customizer, and logged-in users (an option,
default off, so editor traffic stays out of the data). 404 pages **do** emit —
traffic arriving on dead URLs from old links is exactly what the redirect work
needs to see. Override with the `gcalls_measurement_should_emit` filter, which
may only ever *remove* a surface.

## 4. dataLayer schema

Page variables, pushed once per page before GTM loads:

| Field | Example | Source |
| --- | --- | --- |
| `page_type` | `home`, `blog_post`, `contact`, `product_hub`, `pricing`, `not_found` | WordPress query, server-side |
| `page_path` | `/gcalls-plus-webphone/` | path only — **never** the query string |
| `language` | `vi` | Polylang, falling back to the site locale |

Event payload:

```js
window.dataLayer.push({
  event: "cta_click",
  cta_id: "home_hero_demo",
  cta_id_source: "authored",      // or "derived" — see below
  cta_text: "Đăng ký demo",
  cta_location: "home_hero",
  cta_destination: "/lien-he/",
  page_type: "home",
  page_path: "/",
  language: "vi"
});
```

### The PII rule

Every value is categorical and comes from the route or from a developer-authored
attribute. The script reads no form field, no input value, no cookie, no logged-in
identity and no query string. `page_path` is always `location.pathname`, so a
crafted `?email=` on an inbound link cannot reach GA4. `cta_destination` for an
external link is reduced to origin + path, so a third party's own tracking
parameters are not forwarded either. This is asserted by a guard, not by habit.

## 5. Event registry

| Event | Status | Notes |
| --- | --- | --- |
| `cta_click` | implemented, tested | only on controls tagged `data-gcalls-button` or carrying a `data-cta-id`; plain wayfinding links are deliberately not events |
| `phone_click` | implemented, tested | any `tel:` link |
| `messenger_click` | implemented, tested | `m.me` / `messenger.com` |
| `gcalls_virtual_page_view` | implemented, tested | SPA route changes only — see below |
| `form_open` / `form_start` / `form_submit` / `form_success` / `form_error` | **schema only, not implemented** | the lead form is a separate, undeployed lane; no fake submissions were created |

Form events use the same page variables plus `form_id` and, on error, a
categorical `error_type`. **Never** a field value.

### page_view, and why there is a virtual one

The 37 marketing routes are a React SPA (`createBrowserRouter`), so navigating
between them fires no document load and GA4 would record one page_view for an
entire session. The plugin therefore patches `pushState`/`replaceState` and
emits `gcalls_virtual_page_view` on real path changes only.

GTM's built-in **History Change** trigger is deliberately *not* used: it also
fires on hash changes, and most long pages here have in-page anchor links, which
would have inflated page_view badly. The script ignores hash-only and query-only
changes, and does not fire on initial load (the GA4 configuration tag already
sends that one).

**Required GTM configuration, or page_view will double-count:**

- GA4 configuration tag: *Send a page view event when this configuration loads* = **ON**
- GA4 event tag `page_view`, trigger = custom event `gcalls_virtual_page_view`,
  with `page_path` / `page_location` from the dataLayer
- Enhanced Measurement → **"Page changes based on browser history events" = OFF**

## 6. CTA registry

See `CTA-REGISTRY.tsv`. Today: 7 authored and in the built bundle, 3 derived and
tested, 5 still pending an authored id.

`cta_id` format: lowercase ASCII `snake_case`, `{page}_{section}_{action}`,
stable and never derived purely from visible text (copy changes; ids must not).

Identification has two tiers, and `cta_id_source` records which one fired, so the
annotation backlog is visible in the data itself:

1. **authored** — a `data-cta-id` attribute in the source. The only tier that
   survives a redesign untouched; where every CTA should end up.
2. **derived** — built from the route plus the existing lead-CTA query contract
   (`intent` / `source`). This is what makes the whole site report usefully
   before every call site is annotated.

**Why authored ids are mandatory on the home page:** almost every home CTA passes
the generic `source: 'consultation'`, so the derived tier gives the integration-band
demo button and the final-band demo button the *same* id. They are indistinguishable
without `data-cta-id`. That is why the seven home CTAs were annotated first.

## 7. Redirect registry

Full crawl on 2026-11-09: 220 sitemap URLs fetched, 272 unique internal link
targets status-checked.

- **404s found: none.** Every internal link resolves.
- 12 legacy URLs return a single-hop 301 to a 200 page. All healthy.

No "đăng ký dùng thử" / trial CTA exists anywhere in the current site. These
plausible legacy trial URLs were probed and **all return 404**:

```
/dung-thu/   /dang-ky-dung-thu/   /trial/   /free-trial/
/dang-ky/    /dang-ky-demo/       /demo/    /dang-ky-tu-van/   /gcalls-plus/
```

`/gcalls-plus/` is the most likely real one — the live page is
`/gcalls-plus-webphone/`. **No redirect was created**, because the brief says not
to guess a target when the old URL has several possible meanings. See
[Owner input required](#owner-input-required).

Agreed target shape once the URL is known:

```
/lien-he/?intent=demo&source=website
/lien-he/?intent=demo&source=website&product={product}    (when the product is unambiguous)
```

### Known defect — redirects drop UTMs

Measured 2026-11-09:

```
/gcalls-tich-hop-zendesk/?utm_source=facebook&...  ->  /tich-hop/zendesk/   (UTMs GONE)
/bang-gia/?utm_source=facebook&...                 ->  200                  (UTMs intact)
```

Any tagged campaign link pointing at a redirecting URL loses its attribution
entirely and lands as direct/organic. Until fixed, campaign links must point at
live URLs only. The fix belongs wherever the 301s are defined (Rank Math
redirections or server rules) — carry `$query_string` through. **Not attempted
this session:** it touches live redirect rules, which was out of scope.

## 8. UTM standard

`UTM-STANDARD.md` (rules) and `UTM-TEMPLATE.csv` (the builder, one row per
published link). Effective 2026-11-09. Existing Fanpage posts are not rewritten.

## 9. How to verify

### Guards in this repo

```bash
npm run test:measurement     # 21 checks: cta_id derivation, event coverage,
                             # SPA page_view de-duplication, PII scan
```

It loads the **shipped** plugin JS into a real Chrome against a fixture built
from the site's real markup (`class-react-shell-public-ui.php`), then asserts
what landed in `window.dataLayer`. It is the regression guard for every change
to the tracking script.

### GA4 Realtime

Analytics → **Reports → Realtime**. Open gcalls.co in a normal (not logged-in)
browser; the visit should appear within ~30s with `page_type` populated.

### GA4 DebugView

Analytics → **Admin → DebugView**. Populated by either GTM Preview mode or the
*Google Analytics Debugger* Chrome extension. Use it to confirm an event's name
and its `cta_id`, and that exactly one `page_view` arrives per route.

### GTM Preview / Tag Assistant

In the container, **Preview** → enter `https://gcalls.co` → Tag Assistant opens
the site in a debug window showing every tag, trigger and dataLayer push per
event. Click a CTA and confirm one `cta_click` with the expected `cta_id`.
**Never publish a container version until Preview is clean.**

### Quick manual checks

```bash
# GTM present exactly once
curl -s https://gcalls.co/ | grep -c 'googletagmanager.com/gtm.js'    # expect 1

# no second analytics library
curl -s https://gcalls.co/ | grep -cE 'gtag/js|analytics\.js|fbq\('   # expect 0
```

In the browser console: `dataLayer.filter(d => d.event === 'page_view')` — one
entry per route, never two.

## 10. Rollback

| Problem | Action |
| --- | --- |
| Bad tag / duplicate / wrong data | GTM → Versions → publish the previous version. Takes effect in seconds, no deploy. |
| Measurement must stop entirely | Clear the container ID in **Settings → Gcalls Measurement**. The plugin goes inert immediately and emits nothing. |
| Plugin-level fault | Deactivate `gcalls-measurement`. It owns no content and no database state beyond its two options. |
| Full removal | Deactivate, delete the plugin directory, delete options `gcalls_measurement_container_id` and `gcalls_measurement_track_logged_in`. |

No rollback step touches the React Shell, the theme, `gcalls-core`, the lead
form, the lead database, HubSpot or SMTP.

## 11. Verification performed on 2026-11-09

| Check | Result |
| --- | --- |
| Production analytics baseline | **No** GA4, GTM, Site Kit, Facebook Pixel, Clarity or Hotjar on any of 5 sampled routes — a clean slate, so no duplicate-tag risk |
| Active analytics plugins | none found in page source (only `gcalls-react-shell`, `gcalls-theme`, `polylang`) |
| Plugin under real PHP 8.3 / WP 7.1 (Playground fixture) | activates clean, **no** PHP notice, warning or fatal |
| Inert with no container ID | 0 bytes emitted — verified |
| Malformed container ID (`<script>alert(1)</script>`) | rejected, stored as empty — verified |
| With a valid ID | exactly **1** `gtm.js` and **1** `ns.html` per page — verified |
| dataLayer guard | 21/21 PASS |
| TypeScript | `tsc --noEmit` clean |
| Shell build | 7/7 authored `data-cta-id` present in the built bundle |
| Site crawl | 220 URLs, 272 internal links, 0 × 404 |
| Fixture hygiene | the shared `site71` fixture was restored to its pre-test state |

### Not verified, and why

- **Everything in GA4 and GTM** — no browser tooling in this session.
- **Realtime / DebugView** — require a published container.
- **The logged-in exclusion branch** — the Playground fixture would not hold an
  authenticated session for a drop-in request, so this path is reasoned and
  code-reviewed but not executed. Confirm it on staging before trusting it.
- **Anything live.** Nothing in this branch has been deployed.

## Owner input required

1. **Which Google account owns Gcalls analytics?** Needed before any audit; a
   property created under a personal account is a long-term liability.
2. **Does a GA4 property or GTM container already exist?** If so, which one is
   authoritative — creating a duplicate splits history permanently.
3. **What is the exact "đăng ký dùng thử" URL that returns 404?** It does not
   exist anywhere in the current site, so it is an external reference (a Fanpage
   post, an ad, or a search result). The URL itself, or a Search Console
   "Crawled — not found" export, is enough. `/gcalls-plus/` is the best guess
   but was deliberately not guessed at.
4. **Advertising signals / remarketing** — off unless explicitly approved.

## Next session

1. Resolve the four questions above.
2. Audit, then create or confirm the GA4 property and GTM container; record the
   IDs in §2.
3. Deploy `gcalls-measurement`, set the container ID, confirm exactly one
   `gtm.js` on a public page.
4. Build the GA4 tags in GTM per §5, including the three page_view settings.
5. Verify in Preview + DebugView, then publish and record the version in §2.
6. Fix the UTM-dropping redirects (§7) and annotate the 5 pending CTAs (§6).
