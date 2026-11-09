# Gcalls UTM standard

Effective 2026-11-09. Applies to every link that points at gcalls.co from
anywhere Gcalls controls the link: Fanpage posts, LinkedIn, paid social, email,
partner placements, QR codes, printed collateral.

Existing Fanpage posts are **not** rewritten. This standard governs links
published from today onward.

## Why this exists

GA4 groups acquisition on `source` / `medium` *exactly as written*. `Facebook`,
`facebook` and `FaceBook` are three different channels in every report, and one
inconsistent post permanently splits a campaign's numbers — the data cannot be
repaired afterwards, only re-collected. The rules below exist to make that
impossible, not to be tidy.

## Rules that apply to every parameter

| Rule | Why |
| --- | --- |
| lowercase only | GA4 is case-sensitive; `Facebook` ≠ `facebook`. |
| ASCII only, no Vietnamese diacritics | Diacritics are percent-encoded in URLs and arrive in reports as `%C4%91...`. |
| `snake_case`, never spaces or `-` | A space becomes `%20` or `+` and splits the value. |
| one agreed value per channel, forever | See above: changing it later splits the history. |
| **never** a name, email, phone, or anything a person typed | UTM values are stored in GA4 and visible to everyone with report access. This is the hard rule. |

`utm_term` is optional and used for paid only. `utm_content` is what makes two
creatives in the same campaign comparable — fill it in.

## Channel templates

### Facebook — organic

```
utm_source=facebook
utm_medium=organic_social
utm_campaign=202611_gcalls_content
utm_content={post_slug}_{format}_{cta}
```

### LinkedIn — organic

```
utm_source=linkedin
utm_medium=organic_social
utm_campaign=202611_gcalls_content
utm_content={post_slug}_{format}_{cta}
```

### Facebook — paid

```
utm_source=facebook
utm_medium=paid_social
utm_campaign={yyyymm}_{campaign_name}_{objective}
utm_content={creative_name}_{format}_{cta}
utm_term={audience_or_keyword}
```

### Email

```
utm_source={email_platform_or_list}
utm_medium=email
utm_campaign={yyyymm}_{campaign_name}
utm_content={email_section}_{cta}
```

## Campaign naming

```
{yyyymm}_{product_or_topic}_{objective}
```

Examples:

```
202611_webphone_demo
202611_qc_bot_awareness
202611_customer_service_leads
```

`objective` is one of: `demo`, `leads`, `awareness`, `traffic`, `retention`.

## Placeholder vocabulary

| Placeholder | Means | Example |
| --- | --- | --- |
| `{post_slug}` | short slug of the post, not its full title | `tong_dai_ao_la_gi` |
| `{format}` | `image`, `video`, `carousel`, `reel`, `text`, `link` | `carousel` |
| `{cta}` | the button's intent, matching the CTA vocabulary | `demo`, `consultation`, `pricing` |
| `{creative_name}` | stable creative identifier | `webphone_hero_v2` |
| `{audience_or_keyword}` | paid targeting label | `smb_retargeting` |
| `{email_section}` | where in the email | `header`, `body`, `footer`, `ps` |

## Worked example

Destination:

```
https://gcalls.co/gcalls-plus-webphone/
```

Final URL for a November organic Facebook carousel whose button says
"Đăng ký demo":

```
https://gcalls.co/gcalls-plus-webphone/?utm_source=facebook&utm_medium=organic_social&utm_campaign=202611_gcalls_content&utm_content=webphone_gioi_thieu_carousel_demo
```

## Rules of use

1. Tag only links **into gcalls.co**. Never put UTMs on internal links between
   pages of the site — the visitor's original campaign is overwritten and the
   lead is attributed to the website itself.
2. Build the link in `UTM-TEMPLATE.csv`, then copy the `final_url`. Do not hand-
   type UTMs into a post.
3. One row per published link, with an owner and a date, so a number in a
   report can always be traced back to the post that produced it.
4. **Always point at the live, final URL — never at a URL that redirects.**
   Measured 2026-11-09: the site's existing 301s drop the query string, so a
   tagged link to a legacy URL arrives at the destination with **no UTMs at
   all** and the visit is attributed to direct/organic instead of the campaign.

   ```
   /gcalls-tich-hop-zendesk/?utm_source=facebook&...   ->  /tich-hop/zendesk/
                                                            (UTMs gone)
   /bang-gia/?utm_source=facebook&...                  ->  200, UTMs intact
   ```

   This is tracked as a defect in `MEASUREMENT-REGISTER.md` (known gaps). Until
   it is fixed, a tagged link to a redirecting URL silently loses its campaign.
   `page-sitemap.xml` lists the live URLs.
