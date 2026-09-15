# Content Studio 0.2.2 — modal button hotfix

**Status: DEPLOYED and LIVE-VERIFIED on ashernguyenxuanthuy.com (2026-09-16).**

## The defect

The "Cập nhật website" modal button rendered with no visible label. Measured on the
live install *before* changing anything:

| | value |
|---|---|
| text node | present — `"Cập nhật website"` |
| `color` | `rgb(255, 255, 255)` |
| `background-color` | `rgba(0, 0, 0, 0)` |
| `border-color` | `rgb(255, 255, 255)` |
| contrast | **1.00:1** |
| `--gcs-brand` on `<body>` | `""` |

So it was **not** a missing text node — it was a white label on the white modal.

## Root cause

`modal()` in `assets/js/admin-editor.js` appends its backdrop to `document.body`,
i.e. **outside `#gcalls-cs-root`**. The design tokens were declared only on that root,
so inside every modal `background: var(--gcs-brand)` was invalid at computed-value
time and fell back to `transparent`, while `border-color` fell back to `currentColor`
(`#fff`).

Six controls shared the affected primitive:

1. publish confirm — `Cập nhật website`
2. discard-draft confirm — `Huỷ bản nháp`
3. revision-restore confirm — `Khôi phục và cập nhật website`
4. per-revision restore — `Khôi phục bản này`
5. link insert — `Chèn`
6. unsaved-changes guard — `Rời trang`

## The fix

- Tokens declared on **both** `.gcalls-cs-root` and `body.gcalls-cs-screen`. The body
  class is added by an `admin_body_class` filter **only on Content Studio screens** —
  never site-wide wp-admin, and never a bare `button` selector.
- A single `.gcs-btn-brand` primitive pins a white label in **every** state: default,
  `:link`/`:visited`, `:hover`, `:focus`, `:focus-visible`, `:active`, `[aria-busy]`
  and `:disabled`. `-webkit-text-fill-color` is pinned too so an admin colour scheme
  cannot repaint it.
- Every `var()` carries a literal fallback, so a missing token can never again produce
  an invisible label.
- `:focus` is ringed as well as `:focus-visible`: `modal()` focuses its primary
  programmatically, which Chrome does not treat as `:focus-visible`.
- Disabled keeps a readable **5.91:1** white label instead of core's 2.17:1 grey. It
  needs `!important` only because WordPress core's own disabled rule is `!important`.
- 44px interaction targets on the action surfaces. Inline repeater micro-controls
  (`gcs-move`, row delete) stay WP-native **on purpose** — adjacent 44px hit areas
  there would overlap and steal each other's clicks.
- The publish button keeps a visible label while busy (`Đang cập nhật…`) and carries
  `aria-busy`, instead of becoming an empty purple slab. `modal()` now refuses to
  render a button with an empty label.

## Regression guard

`npm run test:cs-buttons` → `wordpress/scripts/content-studio-button-audit.mjs`

Boots the real `admin-editor.js` + `admin.css` in a WordPress-admin-shaped fixture
(WP core button rules vendored, same `--wp-sim` philosophy as
`scripts/cta-contrast-audit.mjs`), stubs the REST layer, opens every modal, and probes
every visible control in **normal / hover / focus / loading / disabled**.

- **1448 control-states across 5 surfaces.**
- Fails on empty accessible name, no visible text node, invisible label, contrast
  < 4.5:1, target < 44px on an action surface, modal overflow, or Escape not closing.
- **Verified to FAIL when the 0.2.1 cascade is restored** (1:1 on every modal primary)
  and to PASS with the fix. That negative control is the point of the test.
- **No publish is ever performed** — the confirm button is never clicked.

WordPress core's native disabled styling (#a7aaad on #f6f7f7 = 2.17:1) is exempt from
the AA check: WCAG 1.4.3 excludes disabled controls, and repainting it would mean
overriding wp-admin globally, which this hotfix is explicitly not allowed to do. The
plugin's **own** disabled brand buttons are still held to AA.

## Release

| | |
|---|---|
| ZIP | `gcalls-content-studio-0.2.2-300fe95.zip` |
| sha256 | `a5db44f3cb9a242464ce85418bc76e4ef333d8ea23cee5645d6fe5a573489caa` |
| size | 51279 bytes, 15 files, single root |
| reproducible | packaged twice, byte-identical |
| rollback | `gcalls-content-studio-0.2.1-81a00c6.zip` (checksum verified) |

## Live verification (real modal, not a replica)

- Content Studio **0.2.2 active**; React Shell 0.3.8; Core 0.10.12.
- `body.gcalls-cs-screen` present; `--gcs-brand` resolves to `#673ab7` on `<body>`.
- Modal title `Cập nhật website`.
- Primary: label visible, accessible name matches, white on `#4a2391` = **10.82:1**,
  44px tall, does not overflow the modal.
- Cancel: **5.61:1**, 44px.
- Tab order: `Huỷ` → `Cập nhật website`.
- Escape closes the modal. Cancel closes it with **0 publish requests fired**.
- Focus moves into the modal on open and returns to the opener on close.

No content was published and nothing on the public site changed — this release only
touches the wp-admin editor UI.
