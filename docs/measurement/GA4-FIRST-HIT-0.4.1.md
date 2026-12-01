# GA4 first hit and thank-you page_type — Measurement 0.4.1

Date: 2026-12-01. Scope: the `gcalls-measurement` plugin only (0.4.0 → 0.4.1). CRM 0.1.3 and React Shell
0.4.12 are unchanged. Built and tested locally and against production pages *in a test browser*, NOT deployed.

## 1. What production actually sent (measured before changing anything)

`wordpress/tests/measurement/first-hit/live-probe.mjs`: anonymous GET page loads on gcalls.co, Google's live
gtag.js, every collect hit recorded and **aborted** (nothing reached the property).

| Visit | `dl` sent | `dr` sent | `ep.page_type` |
|---|---|---|---|
| `/lien-he/?utm_source=…&utm_medium=…&foo=bar&cb=…` | full raw URL incl. `foo`, `cb` | — | **missing** |
| same, arriving from `bing.com/search?q=…&foo=…` | full raw URL | full raw Bing URL incl. query | **missing** |
| `/blog/` after a full navigation from the raw form URL | `/blog/` | **raw form URL** incl. `foo`, `cb` | **missing** |
| `/?cb=…` | `/?cb=…` raw | — | **missing** |

The served HTML was correct — `gtag('config', 'G-65Y73EJ71J', {page_location: <filtered>, page_type: 'contact'})`
— so none of it reached GA4.

## 2. The component responsible

The live Google tag for `G-65Y73EJ71J` is configured server-side. Its container fires the GA4 destination —
and that destination's automatic page_view — while it processes `gtag('js')` (event `gtm.init`). Anything
queued **after** `js` is processed after the page_view is already on the wire, and the on-page `config` is
then dropped as a duplicate. Proven offline with the property's own gtag.js (saved, sha256 `563b644d…`):

| Head commands | page_view `dl` / `dr` | `page_type` |
|---|---|---|
| `js`, `config{page_location, page_type}` (0.4.0) | raw / raw | — |
| `js`, `set{…}`, `config` | raw / raw | — |
| `config` before `js` | raw / raw | — |
| **`set{page_location, page_referrer}` before `js`** | **filtered / filtered** | — |
| `set{…, send_page_view:false}` before `js`, then `event page_view {page_type}` | filtered / filtered | **present, one page_view** |

A generic gtag.js (`G-ACCTEST000`, whose container waits for an on-page `config`) honours 0.4.0's config —
which is why every earlier fixture passed while production did not. Custom parameters are never sent from
`set`, so `page_type` must ride on an explicit page_view.

This also corrects MEASUREMENT-REGISTER §4 "CORRECTION": `set` there was tested before `config` but after
`js`. Before `js` it works.

**Thank-you `page_type=home`:** `/cam-on-dang-ky/` is a rewrite to a query var with no post, so WordPress
resolves it as the front page and `is_front_page()` is true; `Gcalls_Measurement::page_type()` checked that
first.

**Second raw-URL path found by the payload check:** Enhanced Measurement "form interactions" sends
`ep.form_destination` = the form's action URL. The lead form has no `action`, so it resolves to the current
URL with its full query (Google's own redaction masked `email`/`token`, not `utm_term=0912…` or `foo`).

## 3. Change (0.4.1)

- `print_head()` (ga4 mode), in this order, inline and **before** the async gtag.js tag:
  `set{page_location, page_referrer, send_page_view:false}` → `js` → `config{send_page_view:false}` →
  `event page_view {page_path, page_type}`. Exactly one page_view per document in both container kinds.
- `page_referrer()` / `clean_referrer()`: same site → origin + path + allowlisted campaign keys with safe
  values (the page_location rule); another site → origin only; non-web referrer (`android-app://…`) →
  scheme + host; unparseable → ''. Read from the Referer header (same referrer policy as `document.referrer`).
- `page_type()`: `/cam-on-dang-ky/` → `thank_you` (`not_found` when the route is off and 404s). JS
  `pageTypeFromPath()` carries the same path.
- JS: on an SPA route change, `set` the new page_location/page_referrer too, so later events (cta_click,
  scroll, form_*) report the current route, not the landing URL.
- JS: an action-less form gets `action` = path + allowlisted campaign keys at the first interaction
  (window capture, ahead of gtag's listeners). Forms that declare an action are never touched.
- `language` is no longer sent on the first page_view: gtag maps it to `ul` (it overwrote the browser
  language with the site locale). The SPA page_view and cta events still send it — pre-existing, left as is.

Unchanged: the campaign allowlist, the dataLayer context push, GTM mode, `should_emit()`, everything the CRM
receives (`buildAttribution()` lives in the Shell; the stored source is identical before/after, see §4).

## 4. Verification

See the handoff for the numbers; harness `wordpress/tests/measurement/first-hit/run.mjs`, preview on the real
pages `live-overlay.mjs`, production baseline `live-probe.mjs`.

## 5. Not fixed here (Google-side, owner)

- **"Collect user-provided data" with automatic detection is ON** in the Google tag (`__ogt_1p_data_v2`,
  auto email/phone/address). It reads form fields on the page. Recommend OFF unless Ads enhanced conversions
  are a decided plan.
- Enhanced Measurement "Form interactions" is ON; `form_start`/`form_submit` are noise for a lead form whose
  only valid conversion is `generate_lead`. Recommend OFF (0.4.1 makes its `form_destination` clean, it does
  not make the event useful).
- The tag's container has `enableHistoryEvents: true`; MEASUREMENT-REGISTER §0 records history page views as
  OFF. With 0.4.1 the SPA test still sees exactly one page_view per route, but the setting should be re-checked
  in Admin → Data streams → Enhanced measurement.
