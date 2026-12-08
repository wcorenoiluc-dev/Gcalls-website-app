# Shell 0.4.14 + 0.4.15 — 2026-12-09

Both releases went out through wp-admin, using "Upload plugin → Replace current".
- Branch: `hotfix/shell-0.4.14-robots`.
- Base: `feature/thank-you-redesign-task12` (live 0.4.13). Rebuilding it reproduced the live `main-Dou4M199.js` byte for byte.
- Artifacts: `Gcalls/shell-0.4.14-release-20261209/`.

| | commit | ZIP sha256 | bundle |
|---|---|---|---|
| rollback 0.4.13 | — | e2960026…0616 | main-Dou4M199.js |
| 0.4.14 | 2930ceb | d336eb75…53a2 | main-BDSNqh5e.js |
| 0.4.15 | b724500 | 702427c0…c8a5 | main-DW8shKzn.js |

## 0.4.14 — every route was de-indexed client-side

The `Seo.tsx` component rewrote meta robots to `noindex, nofollow` after hydration. This happened because `buildRobots()` is the standalone pre-launch guard, and the WordPress bundle is built without `VITE_ALLOW_INDEXING`.

Googlebot renders JavaScript, so it saw the rewritten tag:
- GSC reported "Excluded by 'noindex'" and the live test rejected the indexing request.
- curl showed a clean `index, follow`, because it does not run JavaScript.

Since 0.4.14, inside WordPress the Shell only ever adds a noindex, and only in two cases:
- Content Studio sets `seo.noindex`.
- The route declares its own robots value.

Guard: `scripts/robots-ownership-audit.mjs` loads real production HTML in headless Chrome, swaps in the built bundle, and compares the rendered robots with the server's.

| Run | Result |
|---|---|
| Live 0.4.13 bundle (negative control) | 0/7 |
| 0.4.14, live | 38/38 |
| 0.4.15, live | 53/53 |

## 0.4.15 — the 15 legacy integration pages are back

The owner decided:
- Copy: "giữ ý, viết an toàn" (keep the meaning, use the hedged register).
- Media: code-native mockups only. The 2022 screenshots are not used because of PII risk.

Pages: `/tich-hop/{bitrix24, freshsales, getfly, odoo, pipedrive, jira, kustomer, servicenow, nhanh-vn, pancake-pos, sapo-pos, tao-quan, infobip, sms-vietguys, google-data-studio}/`.

WordPress changes, made through REST in wp-admin:
- Pages 2114–2128 created, as children of 56, template full-width, Polylang vi (assigned automatically).
- Each page has `rank_math_title` and `rank_math_description` set through `rankmath/v1/updateMeta`. gcalls-core `content-pages.json` does not know these pages.
- Rank Math's page sitemap stayed at 38 entries after the REST inserts. A no-op Quick Edit on page 2114 (admin-ajax) invalidated it, and it went to 53.

The old URLs `/gcalls-tich-hop-*/` now 301 from the Shell, not from gcalls-core:
- The redirect runs at `template_redirect` priority −1, and only with scope=all.
- The query string is kept, so `utm_*` survive (verified with `?utm_source`).

Live verification:
- 15/15 old URLs return a 301 to the correct new page, with the query string.
- 15/15 new pages return 200, with `index` and the Rank Math title.
- The sitemap lists 53 pages.
- Rendered robots: 53/53.
- Header desktop gate: 519/519.
- `/tich-hop/` hub lists 20 platforms.

Known and not caused by this release: `npm run test:header` fails at tablet_768 ("desktop nav hidden"). It fails the same way on 0.4.14.

Fixed along the way: the routes.json, verify-shell and theme-nav parsers matched route keys with `[a-zA-Z]+`, so `bitrix24` was silently dropped. The cross-check in the generator used the same regex, so it could not catch it.
