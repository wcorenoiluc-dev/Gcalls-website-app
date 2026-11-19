# Configuring GTM-MCGXVX7 for GA4

Only needed if measurement goes through Tag Manager. If the plugin is set to
direct GA4 mode instead, none of this applies and nothing here has to be built.

**State as audited 2026-11-19:** the container is published (version 3) but
contains **0 tags, 0 triggers, 0 variables of its own**. Everything below has to
be created. Until it is, pointing the plugin at this container collects nothing.

**You need a GA4 Measurement ID (`G-…`) before starting.** The container is the
transport; GA4 is the destination.

---

## 0. Prerequisite in GA4, not GTM

**Admin → Data streams → the gcalls.co web stream → Enhanced measurement →
turn OFF "Page changes based on browser history events".**

Do this first. The site is a single-page app and the plugin sends its own
page_view per route change. Left on, GA4 adds a second one per navigation *and*
fires on in-page anchor clicks, of which the long pages have many. The result is
inflated page_view and session counts that cannot be cleaned up afterwards.

---

## 1. Variables

GTM → Variables → **User-Defined Variables** → New. All are *Data Layer
Variable* type, Version 2, with the Data Layer Variable Name exactly as shown.

| Variable name | Data Layer Variable Name |
| --- | --- |
| `dlv - cta_id` | `cta_id` |
| `dlv - cta_text` | `cta_text` |
| `dlv - cta_location` | `cta_location` |
| `dlv - cta_destination` | `cta_destination` |
| `dlv - cta_id_source` | `cta_id_source` |
| `dlv - page_type` | `page_type` |
| `dlv - page_path` | `page_path` |
| `dlv - language` | `language` |

Plus one **Constant** variable, so the ID lives in one place:

| Variable name | Type | Value |
| --- | --- | --- |
| `GA4 Measurement ID` | Constant | your `G-…` |

---

## 2. Triggers

GTM → Triggers → New → **Custom Event**. Event name must match exactly
(no regex).

| Trigger name | Event name |
| --- | --- |
| `ce - cta_click` | `cta_click` |
| `ce - phone_click` | `phone_click` |
| `ce - messenger_click` | `messenger_click` |
| `ce - virtual_page_view` | `gcalls_virtual_page_view` |

Do **not** create a History Change trigger. The plugin emits
`gcalls_virtual_page_view` deliberately so that hash and query-only changes are
excluded; a History Change trigger fires on those too and would double-count.

---

## 3. Tags

### 3.1 GA4 Configuration — `GA4 - Configuration`

- Tag type: **Google Tag** (Google tag ID = `{{GA4 Measurement ID}}`)
- Trigger: **All Pages**
- Configuration settings — add these so every hit carries the page context:

| Field | Value |
| --- | --- |
| `page_type` | `{{dlv - page_type}}` |
| `language` | `{{dlv - language}}` |

Leave the page view on load **enabled** — that is the one page_view for the
initial document.

Do not set `page_location` here. The plugin already passes a value that keeps
campaign parameters and drops everything else; overriding it in GTM would either
reintroduce the full query string (and with it any `?email=`) or strip the
campaign and break attribution.

### 3.2 `GA4 - page_view (SPA)`

- Tag type: **GA4 Event**, Measurement ID `{{GA4 Measurement ID}}`
- Event name: `page_view`
- Event parameters: `page_path` = `{{dlv - page_path}}`, `page_type` =
  `{{dlv - page_type}}`, `language` = `{{dlv - language}}`
- Trigger: `ce - virtual_page_view`

### 3.3 `GA4 - cta_click`

- Tag type: **GA4 Event**, Measurement ID `{{GA4 Measurement ID}}`
- Event name: `cta_click`
- Event parameters:

| Parameter | Value |
| --- | --- |
| `cta_id` | `{{dlv - cta_id}}` |
| `cta_text` | `{{dlv - cta_text}}` |
| `cta_location` | `{{dlv - cta_location}}` |
| `cta_destination` | `{{dlv - cta_destination}}` |
| `cta_id_source` | `{{dlv - cta_id_source}}` |
| `page_type` | `{{dlv - page_type}}` |

- Trigger: `ce - cta_click`

### 3.4 `GA4 - phone_click` and `GA4 - messenger_click`

Same as 3.3 but event name `phone_click` / `messenger_click` and trigger
`ce - phone_click` / `ce - messenger_click`.

---

## 4. Custom dimensions in GA4

GA4 collects the parameters immediately but **cannot group reports on them**
until each is registered. GA4 → Admin → Custom definitions → Create custom
dimension, scope **Event**, parameter name matching exactly:

`cta_id`, `cta_location`, `cta_id_source`, `page_type`, `language`

Skip this and `cta_click` still counts, but no report can break it down by which
CTA was clicked — which is the entire point of `cta_id`.

---

## 5. Verify before publishing

In GTM press **Preview**, enter `https://gcalls.co`, and in Tag Assistant check:

1. On the initial load: `GA4 - Configuration` fires **once**. No other GA4 tag fires.
2. Click the hero CTA: `GA4 - cta_click` fires **once**, and the dataLayer shows
   `cta_id = home_hero_demo`.
3. Click the floating phone button: `GA4 - phone_click` fires once with
   `cta_id = floating_phone`.
4. Navigate to another page via the menu: `GA4 - page_view (SPA)` fires **once**.
5. Click an in-page anchor link, then change the hash: **no** page_view tag fires.
6. Open a URL with `?utm_source=facebook&utm_medium=organic_social`: the
   `page_location` sent still contains those parameters.
7. Open a URL with `?email=someone@example.com`: that parameter appears **nowhere**
   in any outgoing request.

In GA4 → Admin → **DebugView** confirm the same events arrive with the right
names and `cta_id`, and that page_view appears exactly once per route.

**Publish only when all seven are clean.** If something is wrong, fix it in the
workspace — an unpublished workspace affects nobody.

---

## 6. Rollback

- Container-level: GTM → Versions → publish the previous version. Seconds, no deploy.
- Site-level: clear the container ID in **Settings → Gcalls Measurement**. The
  plugin goes inert and emits nothing.

Verify a site-level rollback took effect:

```bash
curl -s https://gcalls.co/ | grep -c 'googletagmanager.com/gtm.js'   # expect 0
```

---

## Note

Unlike the rest of this folder, nothing in this file has been executed or
verified by the session that wrote it — it describes work inside the Tag Manager
and GA4 UIs, which no session so far has had access to. Treat §5 as the gate that
proves it, not §1–§4 as a guarantee.
