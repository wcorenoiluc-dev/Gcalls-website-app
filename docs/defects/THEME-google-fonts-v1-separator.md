# gcalls-theme: Google Fonts URL uses v1 syntax against the v2 endpoint

**Status:** open · **Component:** gcalls-theme 0.8.8 · **Found:** 2026-09-18
**Not fixed here:** out of scope for the Content Studio 0.2.12 release.

## What

`wordpress/wp-content/themes/gcalls-theme/inc/assets.php:25` builds the web-font
URL with `|` between families:

```php
'family' => 'Open+Sans:wght@400;500;600;700;800|DM+Mono:wght@400;500'
```

`|` is Google Fonts **v1** syntax. The endpoint is **css2** (v2), which requires a
repeated `&family=` parameter. The request is malformed and fails.

## Evidence

On production the page issues two font requests: the theme's malformed one, which
failed with 503, and the Shell's own `@import` in `main-*.css`, which uses the
correct `&family=` form and returned 200. So the visible fonts come from the
Shell, and the theme's request fails on every page load.

On the release fixture (networking disabled) it surfaces as 114 identical failures
across 38 routes — which is how it was noticed, though it is not a fixture
artifact: the URL is wrong regardless of connectivity.

## Impact

Low but real: one failed request per page load, and the theme's intended font
declaration never applies. Nothing is visually broken today because the Shell
loads the same two families correctly.

## Fix

```php
// v2 takes repeated family parameters, not a pipe-separated list.
$url = add_query_arg(
    array( 'display' => 'swap' ),
    'https://fonts.googleapis.com/css2?family=Open+Sans:wght@400;500;600;700;800&family=DM+Mono:wght@400;500'
);
```

Needs a theme release (0.8.9), which this release is explicitly not permitted to
make. The route sweep now reports external-host failures separately from the
product's own, so this stays visible without drowning the assertion it was
polluting.
