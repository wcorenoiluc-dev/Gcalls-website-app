# Defect — the site's 301 redirects drop campaign parameters

- **Found:** 2026-11-09. **Re-measured:** 2026-11-19, unchanged.
- **Severity:** high for marketing attribution, zero for site function.
- **Status:** OPEN. Not fixed — see [Why this was not fixed](#why-this-was-not-fixed).
- **Independent of GA4.** It will corrupt attribution whether the site is
  measured by gtag.js, by GTM, or by anything else.

## What happens

Every legacy URL on the site answers with a single-hop 301 to a live page — and
throws the query string away. A campaign link to a legacy URL therefore arrives
at the destination with **no UTMs and no `gclid`**, and GA4 files the visit as
direct/organic. The click is counted; the campaign that paid for it is not.

Nothing is broken on screen, which is why this can run for months unnoticed.

## Evidence

Measured with
`?utm_source=facebook&utm_medium=organic_social&utm_campaign=202611_gcalls_content&gclid=TESTCLICK123`
appended to each source URL. `UTM kept` reads the `Location:` header.

| source_url | status | target_url | UTM kept |
| --- | --- | --- | --- |
| `/gcalls-tich-hop-zendesk/` | 301 | `/tich-hop/zendesk/` | NO |
| `/gcalls-tich-hop-salesforce/` | 301 | `/tich-hop/salesforce/` | NO |
| `/gcalls-tich-hop-pancake-pos/` | 301 | `/tong-dai-tich-hop-pos/` | NO |
| `/giai-phap-tich-hop/` | 301 | `/tich-hop/` | NO |
| `/gia-giai-phap-phan-mem-tong-dai-gcalls/` | 301 | `/bang-gia/` | NO |
| `/gcalls-tu-van-giai-phap-tong-dai/` | 301 | `/lien-he/` | NO |
| `/gcalls-va-cau-chuyen-thanh-cong/` | 301 | `/tai-nguyen/case-studies/` | NO |
| `/ho-so-dang-ky-dau-so-quoc-te/` | 301 | `/ho-so-yeu-cau-dang-ky-dau-so-quoc-te/` | NO |
| `/cham-diem-cuoc-goi-thu-cong-va-ho-tro-bang-ai/` | 301 | `/cham-diem-cuoc-goi-bang-ai-va-thu-cong/` | NO |
| `/doanh-nghiep-can-gi-khi-goi-ra-thi-truong-nuoc-ngoai/` | 301 | `/dieu-kien-khi-goi-ra-thi-truong-nuoc-ngoai/` | NO |
| `/voicebot-ivr-va-tong-dai-tu-dong-khac-nhau-the-nao/` | 301 | `/tong-dai-tu-dong-ivr-voicebot/` | NO |

11 of 11 affected. The control proves the destinations themselves are fine:

```
/bang-gia/?utm_source=facebook&...   ->  200, 0 hops, UTMs intact
```

So the loss is caused by the redirect, not by the destination or by any caching
layer.

## Why it matters now

`UTM-STANDARD.md` went live on 2026-11-09. Any link built to that standard that
points at a legacy URL — an old Fanpage post, an ad still in rotation, a partner
placement, a printed QR code — loses its campaign on arrival. The measurement
plugin cannot compensate: by the time the browser reaches the destination the
parameters no longer exist. This is strictly upstream of GA4.

## Likely cause

Not yet confirmed, and deliberately not guessed at. The responses carry no
`X-Redirect-By` header, so the mechanism was not identifiable from outside. The
two candidates, in order of likelihood:

1. **Rank Math → Redirections.** Rank Math is installed (it serves
   `/sitemap_index.xml`). Its redirection module has historically redirected to
   the stored destination verbatim, dropping the incoming query unless the rule
   is written to carry it.
2. **A server rule** (`.htaccess` / nginx) with a `RewriteRule` lacking the `QSA`
   flag, or a `redirect` without `$query_string`.

Confirming this needs wp-admin or the hosting panel: check
**Rank Math → Redirections** first; if the rules are not there, check the
docroot's `.htaccess`.

## Proposed fix

Fix the rule, not the links — there is no way to know which old URLs are still
being linked to from outside.

- **If Rank Math:** for each rule prefer a destination that preserves the query.
  Rank Math has no global "pass query string" switch, so if the module cannot be
  made to carry it, move these 11 to a server rule instead.
- **If Apache:** add the `QSA` flag.

  ```apache
  RewriteRule ^gcalls-tich-hop-zendesk/?$ /tich-hop/zendesk/ [R=301,L,QSA]
  ```

- **If nginx:** append the query explicitly.

  ```nginx
  location = /gcalls-tich-hop-zendesk/ {
      return 301 /tich-hop/zendesk/$is_args$args;
  }
  ```

Keep them single-hop and 301. Do not chain them through another redirect.

## How to verify the fix

```bash
curl -s -o /dev/null -w '%{http_code} %{redirect_url}\n' \
  'https://gcalls.co/gcalls-tich-hop-zendesk/?utm_source=facebook&gclid=TEST123'
# PASS: 301 https://gcalls.co/tich-hop/zendesk/?utm_source=facebook&gclid=TEST123
# FAIL: 301 https://gcalls.co/tich-hop/zendesk/
```

Re-run across all 11 source URLs in the table. A fix that works for one rule
does not prove the others, because each may be defined separately.

## Why this was not fixed

No wp-admin, hosting-panel or SSH access in any session so far, so neither the
cause could be confirmed nor the rule changed. And the brief is explicit about
not guessing: writing a redirect rule without seeing the existing ones risks
duplicating a rule, creating a loop, or overriding a deliberate 410. Confirming
the mechanism is step one and needs panel access.

## Related, separate, still open

The reported "đăng ký dùng thử" 404 is a **different** item and remains
unresolved: no trial CTA exists anywhere in the current site (220 URLs, 272
internal links crawled, zero 404s), so it is an external reference. No redirect
was invented for it. The exact URL, or a Search Console "Crawled — currently not
found" export, is what unblocks it. `/gcalls-plus/` 404s while the live page is
`/gcalls-plus-webphone/` — the most plausible candidate, deliberately not acted on.
