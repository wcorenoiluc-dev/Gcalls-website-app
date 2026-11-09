# gcalls-measurement

Loads Google Tag Manager on public pages of gcalls.co and emits a PII-free
dataLayer (CTA, phone, Messenger, SPA page_view).

**Inert until configured.** With no container ID it emits nothing, so it is safe
to deploy before the Google side exists.

Configure at **Settings → Gcalls Measurement**, or pin the value with
`define( 'GCALLS_GTM_ID', 'GTM-XXXXXXX' );` in `wp-config.php`.

Authoritative documentation — architecture, dataLayer schema, CTA and event
registries, required GTM configuration, verification steps and rollback:

    docs/measurement/MEASUREMENT-REGISTER.md

Regression guard for the tracking script:

    npm run test:measurement
