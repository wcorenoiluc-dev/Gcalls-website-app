# Gcalls measurement register

The single place that records how gcalls.co is measured. A later session should
be able to read this file and `CTA-REGISTRY.tsv` and verify the whole system
without re-deriving anything.

- **Last verified:** 2026-11-19 (0.3.0)
- **Performed by:** Claude (session `feature/gcalls-measurement-20261109`)
- **Status:** built and tested locally in both delivery modes. **Not deployed.
  Not live.** The only missing input is a Google ID — see
  [Connect it](#connect-it) and [Owner input required](#owner-input-required).

> **Never record in this file:** passwords, cookies, recovery codes, API tokens,
> Gmail app passwords, HubSpot tokens, or any lead data. GA4 and GTM IDs are
> configuration, not secrets, and belong here. Nothing else does.

## Connect it

Three steps, about five minutes, no SSH and no developer needed. The plugin does
nothing at all until step 3, so steps 1 and 2 are safe on their own.

1. **Install.** wp-admin -> Plugins -> Add New -> Upload Plugin ->
   `gcalls-measurement-0.2.0.zip` -> Install -> Activate.
   Nothing changes on the site yet: with no ID the plugin emits zero bytes.
2. **Get an ID** from whichever route you want:
   - *Fastest* — GA4 -> Admin -> Data streams -> the gcalls.co web stream ->
     copy the **Measurement ID** (`G-XXXXXXXXXX`).
   - *More flexible* — Tag Manager -> copy the **container ID** (`GTM-XXXXXXX`).
     You then build the GA4 tag inside the container per [section 5](#5-event-registry).
3. **Paste it** into Settings -> Gcalls Measurement, in **one** field only, and save.
   For gcalls.co the decided value is the GA4 field: **`G-65Y73EJ71J`**, with the
   GTM field left empty. (`GTM-MCGXVX7` exists but its container is empty — §2.)

Then two GA4-side settings that the plugin cannot do for you:

4. **Admin -> Data streams -> gcalls.co -> Enhanced measurement** -> turn **OFF**
   "Page changes based on browser history events", or SPA navigations are counted
   twice and in-page anchor clicks are counted as page views.
5. **Admin -> Data streams -> gcalls.co -> Redact data** -> turn on email
   redaction and add `email`, `phone`, `tel`, `mail`, `name`, `token` as query
   parameters to redact. This is the only place PII in a URL can be stopped —
   see the CORRECTION in §4.

Fill in only one field. If both are filled, Tag Manager wins and the GA4 field is
ignored — deliberately, because loading both sends two page views for every page.
The settings screen says so when it happens.

To switch measurement off again, clear the field. That is the whole rollback.

**Verify within a minute:** open gcalls.co in a normal (not logged-in) browser,
then GA4 -> Reports -> Realtime. The visit should appear with `page_type` set.
Click the hero CTA and a `cta_click` with `cta_id = home_hero_demo` should follow.

## 0. Live status — 2026-11-24

GA4 is **live and receiving** on gcalls.co.

| | |
| --- | --- |
| Mode | `ga4` (gtag.js direct, no container) |
| Measurement ID | `G-65Y73EJ71J` |
| Property | Gcalls - GA4, `a133186917/p374754611` |
| Data stream | "Gcalls Website", id `16374330037` — the only stream on the property |
| Enhanced measurement | on, but **"Page changes based on browser history events" is OFF** — required, see §5 |
| First verified | 2026-11-21, `page_view` in Realtime |

### What had actually been wrong (2026-11-21)

The plugin was installed, active and correct, and the Settings page said
"active — sending straight to GA4". No `collect` request was ever made, because
the cutover mu-plugin `gcalls-staging-guard.php` still had its `trackers` switch
on and rewrote every matching `<script>` into `<!-- staging: tracker removed -->`
— *between this plugin's own opening and closing HTML comments*, so the block
looked present in the page source. Fixed by deleting the `trackers` line from
`~/gcalls-next-private/guard-switches.txt` (that file is one switch PER LINE).

Two things to carry forward:

- **A settings page is not evidence.** Read the anonymous HTML.
- **A logged-in browser sees no tag at all**, by design (`should_emit()` excludes
  `is_user_logged_in()`), and `wordpress_logged_in` is HttpOnly so
  `document.cookie` cannot see it. Look for `admin-bar-js` in the page instead.
  Verifying in the owner's normal Chrome always looks like a failure.

The guard's `trackers` switch also gated HubSpot, Facebook Pixel, Clarity,
Hotjar, DoubleClick and two unexplained domains (`trafficls.com`,
`what-on.com`). None was being suppressed on five sampled routes — exactly two
stripped tags per page, both ours — so removing the switch released nothing. But
the net is gone now and a future injection would ship silently; a guard that
blocks everything except `G-65Y73EJ71J` is the open follow-up.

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

**None of this is decided yet.** Neither session had browser tooling, so Google
could not be signed in to, audited, or changed. The plugin is ready for either
ID the moment one exists.

| | |
| --- | --- |
| GA4 account | **UNKNOWN — owner to confirm** |
| GA4 property name | **UNKNOWN** |
| GA4 property ID | **UNKNOWN** |
| GA4 Measurement ID | `G-65Y73EJ71J` — supplied by the owner 2026-11-19; format valid; confirmed live (gtag.js initialises it) |
| GTM account | **UNKNOWN** (owner has access; not visible to this session) |
| GTM container name | **UNKNOWN** |
| GTM container ID | `GTM-MCGXVX7` — supplied by the owner 2026-11-19, format valid |
| Published GTM version | **3 — published but EMPTY. See the audit below.** |

### Audit of GTM-MCGXVX7 (2026-11-19)

A published container is public, so its contents can be read without signing in:

```bash
curl -s 'https://www.googletagmanager.com/gtm.js?id=GTM-MCGXVX7'
```

HTTP 200, 334,746 bytes, container version 3 — so the container is real and has
a published version. Parsing its `resource` object:

| | |
| --- | --- |
| `tags` | **0** |
| `rules` (trigger wiring) | **0** |
| `predicates` | **0** |
| `macros` (variables) | 5 — `__u` ×3, `__f`, `__e`, which are GTM's own built-ins |
| GA4 Measurement IDs inside | **none** |
| Google Ads / Floodlight / UA / other destinations | none |

**Verdict: the container is published but completely unconfigured.** Pointing the
plugin at it would load GTM successfully on every page and send **nothing** to
GA4 — the site would look connected and collect no data. That is the worst
failure mode available here, because it is silent.

It is also not currently installed anywhere: production carries no GTM snippet
(§11), so nothing is measuring gcalls.co today.

**Consequence for the mode decision.** The rule was: use direct GA4 unless GTM is
already the officially managed measurement path. An empty container with no tags
and no triggers is not a managed measurement path, so **direct GA4 is the correct
choice for this connection** — it needs only a Measurement ID and starts
collecting immediately. `GTM-MCGXVX7` can be configured later and switched to in
one field, with no report or custom dimension rebuilt (§3).

Either way a GA4 Measurement ID (`G-…`) is still required: a container ID is a
transport, not a destination.

Two supported architectures. The brief prefers the first; the second exists
because the brief allows "GA4 **or** GTM" and it is the fastest route to live data:

```
preferred:  gcalls.co  ->  GTM (one web container)  ->  GA4 (one property)
quickest:   gcalls.co  ->  gtag.js                  ->  GA4 (one property)
```

Switching later is one field: paste the container ID, clear the GA4 ID. The
dataLayer and every `cta_id` are identical in both modes, so no report or
custom dimension has to be rebuilt.

If a property must be created: name `Gcalls Production`, timezone Vietnam,
currency VND, web stream `https://gcalls.co` named `Gcalls Website Production`.
Do **not** create one before auditing what already exists — a duplicate
property splits history permanently.

## 3. Installation method

A dedicated plugin, `gcalls-measurement`, and nothing else.

| | |
| --- | --- |
| Path | `wordpress/wp-content/plugins/gcalls-measurement/` |
| Version | 0.3.0 |
| Installable ZIP | `~/Desktop/Gcalls/measurement-release-20261119/gcalls-measurement-0.3.0.zip` |
| ZIP SHA-256 | `5897071a1e4685c5f2e7877af563cb46c995f90f2618e97c0a2ee1ee879abc0a` (built at commit `1c0ab5c`) |
| Built by | `scripts/package-measurement.sh` — never hand-zipped (see §12) |
| Superseded | 0.2.0 moved to `superseded/` with `WHY-SUPERSEDED.txt`; do not install |
| Branch | `feature/gcalls-measurement-20261109` |
| Deployed | **no** |

Why a separate plugin rather than the theme, `gcalls-core` or the React Shell:
measurement then has its own lifecycle and a one-click rollback (deactivate)
that cannot disturb a product release. The WordPress Theme Editor is never used.

### Where the IDs live

One source of truth per ID, resolved in this order:

1. a constant in `wp-config.php` — `GCALLS_GTM_ID` or `GCALLS_GA4_ID` (pins the
   value; the settings field goes read-only);
2. the `gcalls_measurement_container_id` / `gcalls_measurement_ga4_id` filter;
3. the option of the same name — what **Settings → Gcalls Measurement** writes.
   This is the normal case.

An ID hard-coded anywhere else is a bug: that is how a site ends up loading a
tag twice.

### One mode, never two

`Gcalls_Measurement_Settings::mode()` is the only thing the rest of the plugin
asks:

| Configured | Mode | What the page gets |
| --- | --- | --- |
| a container ID | `gtm` | the GTM snippet + the `<noscript>` iframe |
| only a GA4 ID | `ga4` | `gtag.js` + one `gtag('config', …)` |
| neither | *(inert)* | nothing at all |

GTM wins when both are set, and the GA4 ID is then ignored rather than also
loaded — verified, not assumed. Loading both is the classic way to double-count
every page view: gtag.js sends one and the container's GA4 tag another, and the
resulting session and bounce figures are wrong in a way no report makes obvious.

**With no ID configured the plugin emits nothing at all.** It is safe to deploy
before the Google side exists; it simply does nothing until configured.

### What it puts on the page

In `wp_head` at priority 1, in this order — the order matters, because the GA4
configuration tag usually fires first and would otherwise send a `page_view`
with the page variables missing:

1. `window.dataLayer = window.dataLayer || []`
2. one push of `{page_type, page_path, language}`
3. the GTM container snippet, **or** `gtag.js` plus its `config` call

In `ga4` mode the `config` call passes `page_location` **explicitly**, rebuilt
from the resolved path. Left to itself gtag sends `document.location.href`,
which carries the query string — so an inbound link with `?email=` in it would
put that address into GA4. Overriding it is what keeps the PII rule true in this
mode too.

Then, in `gtm` mode only, the `<noscript>` iframe on `wp_body_open` (the theme
fires it — gtag.js has no no-JS fallback, so it is a GTM-only concern), and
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

Every value is categorical and comes from the route, from a developer-authored
attribute, or from an allowlisted campaign parameter. The script reads no form
field, no input value, no cookie and no logged-in identity. `page_path` is always
the path alone. `cta_destination` for an external link is reduced to origin +
path, so a third party's own tracking parameters are not forwarded either.

The query string is **not** blanket-stripped — see below. This is asserted by a
guard that is mutation-tested, not by habit.

### Campaign parameters: an allowlist, not a blanket strip

0.2.0 set the `page_location` it passes to a bare path. That looked safe and was
in fact a worse bug, because **GA4 derives campaign attribution from
`page_location`**: every paid and campaign visit would have been filed as
direct/organic, silently, because the events still arrived.

0.3.0 keeps the campaign keys and drops everything else:

| Kept (`Gcalls_Measurement::CAMPAIGN_PARAMS`) | Why |
| --- | --- |
| `utm_source` `utm_medium` `utm_campaign` `utm_term` `utm_content` `utm_id` `utm_source_platform` `utm_creative_format` `utm_marketing_tactic` | manual tagging — what `UTM-STANDARD.md` produces |
| `gclid` `gclsrc` `dclid` `gbraid` `wbraid` `gad_source` `srsltid` | Google Ads / Shopping auto-tagging click ids |
| `_gl` | cross-domain linker; dropping it splits one visitor's session in two |

Two layers: the **key** must be on the list, and the **value** must pass
`is_safe_param_value()` (≤100 chars, no control characters, nothing shaped like
an email address or a phone number). A failing value is dropped whole rather
than cleaned, because a half-redacted campaign value is not worth keeping and
silently altering one would corrupt the attribution it exists to carry.

`page_path` stays path-only, so GA4's page reports stay clean. The list lives in
PHP and is handed to the front-end script, so client-side navigation filters on
the same keys; the guard asserts the two cannot drift.

### SECOND CORRECTION (2026-12-01, Measurement 0.4.1) — `dl` CAN be controlled

The section below concluded that no plugin can control `dl`. That was true only of
the orderings it tried: every `set`/`config` there was queued AFTER `gtag('js')`.
This property's Google tag sends its page_view while processing `js`, so only what
is `set` BEFORE `js` reaches that hit. 0.4.1 sets the filtered `page_location`
and `page_referrer` (plus `send_page_view:false`) before `js` and sends one
explicit page_view carrying `page_type`. Production measurement, offline proof,
fixture and live-page overlay results: `GA4-FIRST-HIT-0.4.1.md`. The GA4-side
redaction below stays on as a second layer.

### CORRECTION — what the allowlist does NOT do

Earlier revisions of this file claimed the PII rule meant a crafted `?email=`
"cannot reach GA4". **That claim was wrong, and it was wrong because it had only
ever been tested against a stubbed `gtag`.** Measured on 2026-11-19 against
Google's real gtag.js (§11):

> Every hit carries a `dl` (document location) parameter, and `dl` is the
> **browser's actual URL including the entire query string**. The
> `page_location` passed to `gtag('config', …)` is **ignored** for it.

So on a visit to `gcalls.co/?email=someone@example.com`, that address **does**
reach GA4 in `dl`. This is not a plugin defect and no plugin can fix it:

- `gtag('config', ID, {page_location})` — ignored (verified)
- `gtag('set', {page_location})` before config — ignored (verified)
- `page_location` on an explicit `gtag('event', …)` — honoured, but the automatic
  page_view still fires separately with the raw URL (verified)

The textbook Google snippet behaves identically, so this is gtag.js behaviour,
not something about how this plugin initialises it.

**What the allowlist is still worth:** it governs the `page_location` *event
parameter* the plugin sends — which is honoured on the events the plugin raises
itself — and it is what makes campaign attribution survive instead of being
stripped. It is an attribution fix with a PII benefit, not a PII guarantee.

### Required GA4-side mitigation (the actual fix)

Because `dl` cannot be controlled from the page, PII in URLs has to be handled
where the data lands:

1. **Admin → Data streams → gcalls.co → Redact data.** Turn on **email
   redaction**, and add query parameters to redact: `email`, `phone`, `tel`,
   `mail`, `name`, `token`. GA4 then strips them from `page_location`,
   `page_referrer` and `page_path` **before storage**, and it applies to every
   event including the automatic and Enhanced Measurement ones the plugin does
   not raise.
2. **Never put personal data in a gcalls.co URL.** `UTM-STANDARD.md` already
   forbids it for campaign links; the same rule has to hold for any link the
   product or a partner generates.

Until step 1 is on, treat "no PII in GA4" as **not satisfied**.

### page_referrer

For the first page view gtag sends the real `document.referrer`, which is what
referral attribution needs — untouched on purpose. **Superseded in 0.4.1:** the
raw value carried the previous page's full query (same site) or a search
engine's query (other site). It is now `set` before `js`: same site → path +
allowlisted campaign keys; other site → origin only (enough for referral
attribution, which works by host).

For SPA page views the script sets `page_referrer` explicitly to the route just
left. Without it gtag reuses the ORIGINAL document referrer for every virtual
page view, so each in-app navigation looks like a fresh arrival from outside and
the landing page never shows as the entrance. That value goes through the same
allowlist.

## 5. Event registry

| Event | Status | Notes |
| --- | --- | --- |
| `cta_click` | implemented, tested | only on controls tagged `data-gcalls-button` or carrying a `data-cta-id`; plain wayfinding links are deliberately not events |
| `phone_click` | implemented, tested | any `tel:` link |
| `messenger_click` | implemented, tested | `m.me` / `messenger.com` |
| `gcalls_virtual_page_view` | implemented, tested | `gtm` mode: SPA route changes only — see below |
| `page_view` (SPA) | implemented, tested | `ga4` mode: sent via `gtag('event','page_view')` on route change |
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

#### In `ga4` mode there is nothing to configure

`gtag('config', …)` sends the first page_view and the script sends one
`gtag('event','page_view')` per route change. Verified: 2 route changes → exactly
2 page_views, with the hash and query-only changes correctly ignored.

One GA4 setting still matters: **Admin → Data streams → Enhanced measurement →
"Page changes based on browser history events" = OFF.** Leave it on and GA4 adds
its own page_view per history event, which double-counts and also counts hash
jumps.

#### In `gtm` mode, configure the container like this — or page_view double-counts

- GA4 configuration tag: *Send a page view event when this configuration loads* = **ON**
- GA4 event tag `page_view`, trigger = custom event `gcalls_virtual_page_view`,
  with `page_path` / `page_location` from the dataLayer
- Enhanced Measurement → **"Page changes based on browser history events" = OFF**

#### How an event reaches GA4

A dataLayer push is the event under GTM, but gtag.js transmits only what is
handed to `gtag('event', …)`. So in `ga4` mode the script does both: it pushes to
the dataLayer (which keeps the browser console a truthful record) and makes the
gtag call. That is one event taking one transport each — **not** two sends. The
guard asserts the count exactly: 6 clicks + 2 page_views = 8 gtag events, and
zero gtag calls in `gtm` mode.

### Custom dimensions

`page_type`, `language`, `cta_id`, `cta_location` and `cta_id_source` are sent as
event parameters. GA4 collects them immediately but **cannot group reports on
them until each is registered** as a custom dimension (Admin → Custom
definitions → Create custom dimension, scope *Event*, matching the parameter name
exactly). Until then the events arrive and are counted, but a report cannot break
them down by CTA. This applies to both modes.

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

### The derivation, as rebuilt on 2026-11-24

The first production inventory showed the derived tier was not good enough to
report on. Walking all 37 routes in a real browser and letting the shipped
script identify every control: **343 measured anchors produced 46 distinct
`cta_id`s, 32 of which covered more than one button.** `pricing_body_click`
stood for thirteen different buttons on /bang-gia/; `page_body_click` for the
CTAs of nine separate marketing pages.

Two causes, both now fixed:

- **Scope was `page_type`.** That vocabulary is coarse on purpose — nine
  marketing pages all report as `page`, every /nganh/ child as `industry` —
  which is right for grouping a report and wrong for naming a control. Scope is
  now the route (`/nganh/bao-hiem/` -> `nganh_bao_hiem`), and the action is the
  destination (`uoc_tinh_chi_phi`) instead of the constant `click`.
- **The lead `source` outranked the section.** A page's hero CTA and its closing
  band carry the *same* `source`, so `source` could never separate them. Section
  now wins, and `section[aria-labelledby]` counts as a section — the
  content-driven pages label their landmarks that way and give them no `id`,
  so the whole "bối cảnh triển khai" band had been falling through to `source`.

Measured on the live DOM, same 37 routes: **46 -> 141 distinct ids, 27 -> 2
colliding ids.** The last two were closed with authored ids (the four pricing
plan cards, the three home product sections) and `data-cta-section="final"` on
`FinalCtaBand`, one attribute that covers nineteen pages.

Precedence, highest first: authored `data-cta-id` -> `data-cta-section` ->
`section[data-section|id|aria-labelledby]` -> lead `source` -> `body`.

**Global chrome is deliberately NOT route-scoped.** A header or contact-dock CTA
keeps one id site-wide (`header_consultation`, `floating_phone`) and is
separated by `page_path`; scoping it per route would fragment one figure into
thirty-seven rows. The two contact docks (desktop and mobile) share an id on
purpose — they are one button at two breakpoints.

**This renames existing ids.** Derived ids carry `cta_id_source: "derived"`, GA4
had three days of data when it changed, and the old ids were not usable anyway.

### Verifying on production: two traps that both look like "nothing was sent"

**1. GA4 answers 204 to hits it then throws away.** Its bot filter matches on
the User Agent, cannot be turned off, and headless Chrome announces itself as
`HeadlessChrome`. A probe left on the default UA gets a perfect 204 for every
hit and never appears in a single report — four `cta_click` probes returned
`204, 204, 204` while Realtime showed *No data available*. Overriding the UA to
a normal desktop Chrome made the same probe show up as `cta_click 6` in
Realtime within a minute. A response code is not delivery.

**2. A logged-in browser gets no tag at all.** `should_emit()` excludes
`is_user_logged_in()`, and `wordpress_logged_in` is HttpOnly, so
`document.cookie` cannot see it. Check for `admin-bar-js` in the page. Verifying
in the owner's own Chrome always looks like total failure.

The two tools split the job because one cannot do both:

| | `npm run test:cta-inventory` | `npm run test:wire` |
| --- | --- | --- |
| What it answers | what every control on the site would send | what one control actually sent |
| Hits sent | none — every collect request is aborted | one page view plus the clicks up to the target |
| Reads | the dataLayer | the request URL **and POST body**, plus the response code |
| Why not merged | aborting the first request destroys gtag's transport, so a blocked run cannot judge the wire | clicking 351 controls unblocked would fabricate 351 events |

`docs/measurement/CTA-REGISTRY.tsv` is **generated** by the inventory, not
hand-written. The hand-written one was wrong in both directions — it listed ids
that were never deployed and said nothing about the derived ids carrying the
other ~330 controls. Regenerate it after any release that touches a CTA.

### The lead: an attempt and a result are different events

`lead_submit_click` means the visitor pressed the button. It is not a
conversion: validation may reject the form, the request may fail, the guard may
refuse it.

`generate_lead` is the only event that may be marked as a conversion. It is
emitted from exactly one place — a `gcalls:lead-submitted` DOM event the form
dispatches **after the server confirms the lead was stored** — and is
deduplicated by `detail.leadId`, so a retry, a double submit or a remount cannot
produce a second conversion. The measurement layer does not try to infer the
save itself: a 200 is not a save, and a submit is not a 200.

Its `detail` is read field by field (`formId`, `intent`, `source`), never
spread, so a form's own name/email/phone fields cannot reach GA4. The guard
proves this: the fixture form holds a real-looking email and phone and
dispatches a detail smuggling a third, and spreading the detail trips four
checks.

**Nothing of this fires today.** No form on gcalls.co dispatches the event yet —
the lead form is still behind the `forms` guard switch, untouched. The contract
ships first so the form has something to call, and so a conversion can never be
wired to a button press by mistake.

**GA4 Enhanced Measurement "Form interactions" is ON** and sends its own
`form_start` / `form_submit`. Those fire on *submission*, not on a confirmed
save, so neither may be used as the lead conversion. Turn them off once
`generate_lead` is live.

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
npm run test:measurement     # both modes: cta_id derivation, event coverage,
                             # SPA page_view de-duplication, GA4 transport
                             # counts, campaign-parameter allowlist, PII scan
```

It loads the **shipped** plugin JS into a real Chrome against a fixture built
from the site's real markup (`class-react-shell-public-ui.php`), then asserts
what landed in `window.dataLayer`. It is the regression guard for every change
to the tracking script.

It stubs `gtag`, so it cannot see what GA4 receives. The payload guard (0.4.1) can:

```bash
node wordpress/tests/measurement/first-hit/run.mjs --scratch <new dir> --evidence <dir> \
  --crm-zip <zip> --shell-zip <zip> --measurement <plugin dir|zip> \
  --gtag-js <saved gtag/js?id=G-65Y73EJ71J> --ga4-id G-65Y73EJ71J
```

Real WordPress (Playground), real form, the property's own gtag.js served locally,
every collect hit read and aborted. **Always use the property's gtag.js, not a
generic one** — a generic library honours on-page `config` and passed 0.4.0, whose
config production silently ignored.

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
# exactly one tag, whichever mode is live
curl -s https://gcalls.co/ | grep -c 'googletagmanager.com/gtm.js'  # gtm mode: 1, ga4 mode: 0
curl -s https://gcalls.co/ | grep -c 'gtag/js?id=G-'                # ga4 mode: 1, gtm mode: 0

# never both, and no stray second library
curl -s https://gcalls.co/ | grep -cE 'analytics\.js|fbq\('        # expect 0
```

In the browser console: `dataLayer.filter(d => d.event === 'page_view')` — one
entry per route, never two.

## 10. Rollback

| Problem | Action |
| --- | --- |
| Bad tag / duplicate / wrong data (`gtm` mode) | GTM → Versions → publish the previous version. Takes effect in seconds, no deploy. |
| Measurement must stop entirely | Clear both ID fields in **Settings → Gcalls Measurement**. The plugin goes inert immediately and emits nothing. |
| Want to move from direct GA4 to GTM (or back) | Paste the container ID and clear the GA4 ID. One field each way; the dataLayer and every `cta_id` are unchanged, so nothing has to be rebuilt. |
| Plugin-level fault | Deactivate `gcalls-measurement`. It owns no content and no database state beyond its two options. |
| Full removal | Deactivate, delete the plugin directory, delete options `gcalls_measurement_container_id`, `gcalls_measurement_ga4_id` and `gcalls_measurement_track_logged_in`. |

No rollback step touches the React Shell, the theme, `gcalls-core`, the lead
form, the lead database, HubSpot or SMTP.

## 11. Verification performed

### 2026-11-09 — foundation

| Check | Result |
| --- | --- |
| Production analytics baseline | **No** GA4, GTM, Site Kit, Facebook Pixel, Clarity or Hotjar on any of 5 sampled routes — a clean slate, so no duplicate-tag risk |
| Active analytics plugins | none found in page source (only `gcalls-react-shell`, `gcalls-theme`, `polylang`) |
| Plugin under real PHP 8.3 / WP 7.1 (Playground fixture) | activates clean, **no** PHP notice, warning or fatal |
| Inert with no container ID | 0 bytes emitted |
| Malformed container ID (`<script>alert(1)</script>`) | rejected, stored as empty |
| With a valid ID | exactly **1** `gtm.js` and **1** `ns.html` per page |
| TypeScript | `tsc --noEmit` clean |
| Shell build | 7/7 authored `data-cta-id` present in the built bundle |
| Site crawl | 220 URLs, 272 internal links, 0 × 404 |
| Fixture hygiene | the shared `site71` fixture was restored to its pre-test state |

### 2026-11-19 — direct GA4 mode (0.2.0)

| Check | Result |
| --- | --- |
| Production re-checked | still **zero** analytics of any kind; live bundle unchanged (`main-B-Zk18z7.js`) — nothing was deployed in the intervening 10 days, so no double-count risk |
| `ga4` mode under real PHP | `gtag/js?id=G-…` loads exactly **1×**; `gtm.js` **0×**; `<noscript>` **0×** |
| `gtm` mode under real PHP | `gtm.js` **1×**; `gtag/js` **0×**; `<noscript>` **1×** |
| **Both** IDs set | GTM wins, `gtag/js` **0×** — the double-count path is closed, verified not assumed |
| Malformed GA4 ID (`<script>alert(1)</script>`) | rejected, mode falls back to inert |
| Both IDs empty | 0 bytes emitted, no plugin marker in the HTML |
| Emitted `page_location` | absolute and **query-free** (`http://host/`), not `location.href` |
| PHP log | no notice, warning or fatal |
| dataLayer / GA4 guard | **45/45 PASS** across both modes |
| Installable ZIP | 9 files, 16 KB, sha256 recorded |
| Fixture hygiene | `site71` restored again (plugin removed, options deleted, `active_plugins` cleaned) |

### 2026-11-19 — attribution fix (0.3.0)

Production re-audited from scratch first, not taken from the handover:

| Check | Result |
| --- | --- |
| 5 public routes, case-sensitive ID scan | **zero** `G-…` / `GTM-…`, zero Google/Facebook/Clarity/Hotjar hosts, zero `gtag(`/`fbq(`/`dataLayer` |
| external script hosts on the homepage | **none** — all 3 scripts are self-hosted |
| all 3 live JS bundles (840 KB `main`, `public-ui`, `navigation`) | no embedded ID, host or analytics function |
| plugins visible in source | only `gcalls-react-shell`, `polylang` |
| handed-over ZIP vs committed source | **DRIFT FOUND** — code identical, but `README.md` differed: the 0.2.0 ZIP was zipped before the docs were rewritten, so it claimed a version whose files it did not all contain. Superseded, and `scripts/package-measurement.sh` now refuses hand-built artifacts. |
| full SHA-256 of the 0.2.0 ZIP | `1ca651d50d096ee9efed84187a63f793f0f709af08fd6e4cb38cacd8238bae61` (prefix-only hashes are not verification) |

The attribution fix, under real PHP 8.3 / WP 7.1 with a genuine campaign landing
URL carrying crafted PII
(`?utm_source=facebook&utm_medium=organic_social&utm_campaign=202611_gcalls_content&gclid=…&email=someone%40example.com&phone=0912345678&session=abc&utm_term=bob%40example.com`):

| Check | Result |
| --- | --- |
| `utm_source` / `utm_medium` / `utm_campaign` / `gclid` | **kept** — attribution survives |
| `?email=` / `?phone=` / `?session=` | dropped (key not on the allowlist) |
| `utm_term=bob@example.com` | dropped (allowlisted key, unsafe value) |
| `@` or `%40` anywhere in `page_location` | none |
| `page_path` | still `/` — page reports stay clean |
| allowlist reaching the browser | all 17 keys present in `window.gcallsMeasurement.campaignParams` |
| GTM mode with the same URL | `gtm.js` 1×, `gtag/js` 0×, no email in the page — unaffected |
| PHP log | no notice, warning or fatal |
| dataLayer / GA4 guard | **ALL PASS**, both modes |
| **Mutation test of the new gates** | forwarding every parameter → **7** independent checks fail; stripping the query entirely (the 0.2.0 bug) → **3** fail. The gates are armed, not decorative. |
| Two stale gates removed | "page_location carries no query string" and the blanket "no query string" PII check asserted the OLD, broken contract and passed only because that pass had no landing query. Replaced with allowlist-based checks. |
| PII scan hardened | now decodes percent-encoding (`someone%40example.com` is still an email) and covers the campaign-landing pass too |
| Fixture hygiene | `site71` restored; only other lanes' pre-existing helpers remain |

### 2026-11-19 — real-gtag payload probe (G-65Y73EJ71J)

`scripts/measurement-live-payload-probe.mjs`. Google's **real** gtag.js, the real
Measurement ID, the plugin's real emitted head taken from a configured WordPress,
and the shipped tracking script — with every non-allowlisted host aborted so the
payloads could be read without being delivered. Captured payloads (synthetic test
values redacted): `evidence-local-payloads.json`.

| Observation | Result |
| --- | --- |
| gtag.js initialises the ID | yes — `google_tag_manager['G-65Y73EJ71J']` exists, so the stream is live |
| the id on the wire | `tid=G-65Y73EJ71J` on every hit |
| only one Google tag script loads | yes — one `gtag/js`, no `gtm.js`, no second id |
| campaign params reach GA4 | **yes** — `utm_source`, `utm_medium`, `utm_campaign`, `gclid` all present. The 0.3.0 attribution fix works against real gtag. |
| `dl` contains the raw query string | **yes — including `email=`, `phone=`, `session=`.** The `page_location` override is ignored for `dl`. See the CORRECTION in §4. |
| two collection endpoints per event | `analytics.google.com/g/collect` **and** `www.google.com/g/collect` — this is GA4's normal redundant transport, one logical event, **not** a double count |
| Enhanced Measurement is ON | `en=scroll` events observed — so GA4 is adding automatic events whose payloads the plugin does not control |
| advertising / Google Signals active | `stats.g.doubleclick.net/g/collect` and `www.google.com.vn/ads/ga-audiences` fired. **Needs an owner decision** — the brief says not to enable advertising signals or remarketing without approval, and they appear to be on. |

Three `page_location` mechanisms were tested in isolation to be sure the plugin
was not at fault; the textbook Google snippet behaves identically. Details in §4.

#### Test hits that did reach the property — disclosure

The first version of this probe used a **denylist** (`--host-resolver-rules` for
`*google-analytics.com`). GA4 in this configuration posts to
`analytics.google.com`, which that pattern does not match, so roughly **5–9 test
hits were delivered to G-65Y73EJ71J** before the probe was rebuilt fail-closed.

- They are recognisable by hostname `127.0.0.1` and `page_title = "payload probe"`.
- Events: `page_view`, `cta_click`, `scroll`.
- They contain the **synthetic** values `someone@example.com` / `0912345678` /
  `bob@example.com` in `dl`. No real personal data.
- Harmless but visible in Realtime and in reports for that window.

To keep them out of reports: **Admin → Data filters → Internal traffic**, define
`127.0.0.1` as internal, and leave the Internal Traffic filter **Active**. GA4
cannot delete already-collected hits selectively.

The probe is now allowlist-based: only the local server and
`www.googletagmanager.com` are reachable, everything else is aborted, and it
fails if any non-allowlisted request completes.

### Not verified, and why

- **Everything in GA4 and GTM** — no browser tooling in any session so far: no
  wp-admin sign-in, no Google sign-in, no Realtime, no DebugView, no Tag
  Assistant. Every claim above is from HTTP responses, a real PHP/WP boot, and a
  real Chrome running the shipped script.
- **The live install.** The plugin has never run on gcalls.co.
- **Realtime / DebugView / Tag Assistant** — require a real property and ID.
- **Production.** The plugin has never run on gcalls.co; no production request
  has been observed. The payload probe above ran against a local fixture.
- **GA4 reports.** No session has had GA4 access, so nothing has been confirmed
  inside Realtime, DebugView or any report.
- **The logged-in exclusion branch** — the Playground fixture would not hold an
  authenticated session for a drop-in request, so this path is reasoned and
  code-reviewed but not executed. Confirm it on staging before trusting it.
- **Anything live.** Nothing in this branch has been deployed.

## Owner input required

1. **A Google ID — this is the only thing standing between the site and live
   data.** Either a GA4 Measurement ID (`G-XXXXXXXXXX`) or a GTM container ID
   (`GTM-XXXXXXX`). See [Connect it](#connect-it).
2. **Which Google account owns Gcalls analytics?** A property created under a
   personal account is a long-term liability.
3. **Does a GA4 property or GTM container already exist?** If so, which one is
   authoritative — creating a duplicate splits history permanently.
4. **What is the exact "đăng ký dùng thử" URL that returns 404?** It does not
   exist anywhere in the current site, so it is an external reference (a Fanpage
   post, an ad, or a search result). The URL itself, or a Search Console
   "Crawled — not found" export, is enough. `/gcalls-plus/` is the best guess
   but was deliberately not guessed at.
5. **Advertising signals / remarketing** — off unless explicitly approved.

## Next session

1. Get one ID (question 1) and record it in §2.
2. Install the ZIP, paste the ID, confirm exactly one tag on a public page with
   the curl checks in §9.
3. Confirm GA4 Realtime receives `page_view` and one `cta_click` with the right
   `cta_id`; in `gtm` mode verify in Preview/DebugView before publishing.
4. Register the custom dimensions in §5, or reports cannot group by `cta_id`.
5. Fix the UTM-dropping redirects (§7) — it silently destroys campaign
   attribution and is independent of everything above.
6. Annotate the 5 pending CTAs (§6), then re-run `npm run test:measurement`.

## 12. Packaging

Build the installable ZIP only with:

```bash
./scripts/package-measurement.sh
```

It refuses to run if the plugin directory has uncommitted changes, refuses if the
plugin header and the version constant disagree, names the ZIP after the declared
version, writes a **full** SHA-256 beside it, and then unzips the result and
diffs it against the source tree before reporting success.

This exists because 0.2.0 was hand-zipped and shipped a stale README, so the
artifact did not match the version it claimed. Record the full hash — a prefix
like `1ca651d5…` identifies nothing.

One caveat, measured rather than assumed: repeat runs on the same working tree
give a byte-identical ZIP, but `zip` stores file mtimes, so a `git checkout` of
identical content produces a different hash. The hash identifies **one build**,
not the version — always quote the `SHA256SUMS-<version>.txt` written beside the
artifact actually being shipped.
