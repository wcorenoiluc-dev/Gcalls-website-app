# gcalls-measurement

Connects gcalls.co to GA4 and emits a PII-free dataLayer (CTA, phone, Messenger,
SPA page_view).

**Inert until configured.** With no ID it emits nothing, so installing and
activating it changes nothing on the site.

## Connect it

Settings → **Gcalls Measurement**, and fill in exactly ONE field:

| Field | When to use it |
| --- | --- |
| GA4 Measurement ID (`G-XXXXXXXXXX`) | quickest — data flows immediately, no container to build |
| GTM container ID (`GTM-XXXXXXX`) | more flexible — build the GA4 tag inside the container |

Filling both is not an error, but Tag Manager wins and the GA4 ID is ignored:
loading both would send two page views for every page. Clear both fields to
switch measurement off — that is the whole rollback.

IDs can also be pinned in `wp-config.php`, which makes the field read-only:

```php
define( 'GCALLS_GA4_ID', 'G-XXXXXXXXXX' );   // or
define( 'GCALLS_GTM_ID', 'GTM-XXXXXXX' );
```

## Documentation

Architecture, dataLayer schema, CTA and event registries, the required GA4/GTM
settings, verification steps and rollback:

    docs/measurement/MEASUREMENT-REGISTER.md

Regression guard for the tracking script (45 checks, both modes):

    npm run test:measurement

## Campaign parameters

`page_location` keeps the campaign keys (`utm_*`, Google click ids, `_gl`) and
drops everything else — GA4 reads attribution out of that value, so a bare path
would file every campaign visit as direct/organic. Values that look like an email
address or a phone number are dropped even under a legitimate key.

The list is `Gcalls_Measurement::CAMPAIGN_PARAMS`, and it is handed to the
front-end script so client-side navigations filter identically.

`page_referrer` follows the same rule (0.4.1): a same-site referrer keeps its
path and the allowlisted campaign keys only; another site's referrer is reduced
to its origin. Both are `set` before `gtag('js')`, because the GA4 Google tag
for this property sends its page_view while processing `js` and ignores any
`config` queued after it. The page_view itself is sent explicitly, once, with
`page_type` (`thank_you` on `/cam-on-dang-ky/`). Verification:
`wordpress/tests/measurement/first-hit/run.mjs` with the property's real gtag.js.
