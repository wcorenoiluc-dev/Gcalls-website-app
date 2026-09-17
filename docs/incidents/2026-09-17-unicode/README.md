# 2026-09-17 — the homepage published `Tu1ed5ng u0110u00e0i u1ea2o`

## What people saw

The public homepage H1 read:

```
Tu1ed5ng u0110u00e0i u1ea2o Tu00edch Hu1ee3p CRM - Bu1ee9t Phu00e1 Doanh Su1ed1 test Cho Đội Sales & CSKH
```

The description and both CTA labels were mangled the same way. It was not a font
problem and not a screenshot artifact: the corrupted text was stored, published,
and rendered faithfully by React Shell 0.3.12, which was doing its job correctly
on bad data.

## Root cause

`wp_update_post()` and `update_post_meta()` both call `wp_unslash()` on what they
are given. They are written for `$_POST` data, which arrives slashed.

`wp_json_encode()` escapes every non-ASCII character as `\uXXXX`.

`Store` handed the unslashed output of the second straight into the first, so the
backslash was stripped and `ổ` was stored as `u1ed5`. On read, `json_decode()`
saw a plain letter `u` followed by digits, and "Tổng Đài" came back as
"Tu1ed5ng u0110u00e0i".

Everything upstream was correct — the form, `state.values`, the request body,
`get_json_params()`, `Schema::sanitize()` all held proper UTF-8. The loss happened
at exactly one step, on the way into the database.

Confirmed by reproduction on the Playground fixture: a single draft save of
`Tổng Đài Ảo Tích Hợp CRM – Bứt Phá “Doanh Số” 100% 🚀` came back as
`Tu1ed5ng u0110u00e0i u1ea2o Tu00edch Hu1ee3p CRM u2013 Bu1ee9t Phu00e1 u201cDoanh Su1ed1u201d 100% ud83dude80`.
Em dashes, curly quotes and emoji all decayed identically; pure ASCII survived,
which is what made it look like a font issue.

`gcalls-core` already had this right for `_elementor_data` (`wp_slash( $encoded )`).
Content Studio's store did not.

### Why it had never happened before

All nine editable routes still carried their source-controlled defaults. Nobody
had saved non-ASCII content through Content Studio until 2026-09-17, so the bug
had never had an opportunity to fire. The first real Vietnamese edit broke the
homepage.

## Fix

- `Store::encode_for_db()` — the single place content is encoded for storage,
  wrapping `wp_json_encode()` in `wp_slash()`. All four write sites go through it
  so a new one cannot silently reintroduce the bug.
- `Mojibake` — a server-side guard that refuses to store or publish text showing
  corruption signatures, and that flags leftover QA text for confirmation.
- `scripts/cs-unicode-roundtrip.mjs` — compares code points at every stage from
  form to public DOM, with six negative controls.

## What was in revision #1814

`revision-1814.json` in this directory is the read-only artifact.

Decoding the corruption and comparing every field against
`DEFAULT_HERO_CONTENT` gives:

| Field | Group | Finding |
|---|---|---|
| `heading` | — | identical to the default |
| `description` | — | identical to the default |
| `primaryCtaLabel` | — | identical to the default |
| `secondaryCtaLabel` | — | identical to the default |
| `disclaimerText` | — | identical to the default |
| `checklist` | — | identical to the default |
| `badgeText`, `enabled`, `heroImage*`, `*CtaUrl` | — | identical to the default |
| `headingHighlight` | **B** | the default plus a trailing `" test"` |

**Group A (intentional content changes) is empty.** Every field in #1814 is
byte-identical to the shipped default once the encoding damage is undone, except
`headingHighlight`, which is the default with a QA suffix appended.

So there is nothing of the editor's intended content to restore. The session that
produced #1814 was a QA test of the editor, not a content change. Removing the
`hero` override — which is what the recovery did — already restores everything
that was meant to be there.

Group C (ambiguous) is empty: no field required guessing, because every decoded
string matched a known default exactly. Fourteen fields matching by chance is not
a plausible outcome, so the decode is trustworthy.

## Recovery

There was no good revision to restore: `wp_get_post_revisions()` returned exactly
one revision for the route, #1814, the corrupted one. Versions 1–3 left no
retained revisions.

Recovery used the official `POST /content/home/restore-defaults {section:"hero"}`,
which REMOVES the section override so the shell falls through to its
source-controlled defaults. That path never re-enters the corrupting save code,
which is why it was safe to run while the bug was still live. New revision #1817.

`home-corrupted-served.html` is the served HTML captured before recovery.
