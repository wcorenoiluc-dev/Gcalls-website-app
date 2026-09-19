# P2 — the render rollout

Status: **all 78 slots wired in source, demo fixture running. Nothing deployed.**

## Terminology

| Term | Meaning |
|---|---|
| `CONTRACT_REQUIRED_SLOTS` | slots `mediaContract.ts` declares (generated from the P0 render graph) |
| `WIRED_IN_CURRENT_SOURCE` | declared in the manifest **and** read by a render consumer in this tree |
| `PLANNED_NOT_WIRED` | named by the contract, no consumer yet |
| `DECLARED_IN_MANIFEST` | image fields in `content-manifest.json` |
| `MATCHED_RENDER_CONSUMERS` | slots a component provably reads |
| `LIVE_AVAILABLE_SLOTS` | what the **deployed** Shell offers — not measurable from here |
| `DEPLOYED_VERSION` | none. P2 has not been packaged or released. |

"Shipped" is not used for anything in this tree.

## Why 78 and 7, not 80 and 9

P0 keyed composite groups by route+section. A section can draw several
unrelated pictures, and three did:

- `home.workFromAnywhere` — a dialpad/softphone stage, plus a full-width agent
  dashboard in a later block. Scoped to the stage; `statusVisual` is a single slot.
- `crmIntegration.capabilities` — three separate feature rows. **No stage**, so
  no whole slot.
- `internationalCalling.cachTrienKhai` — two visuals in two different sections
  (inbound, outbound). **No stage**; they became `inbound.visual` and `outbound.visual`.

A whole-group control on any of those would blank two or three unrelated
pictures at once, which is the `INERT_CONTROLS 0` gate's whole subject. Two
whole slots were therefore withdrawn: 80 − 2 = **78**, 9 − 2 = **7**.

`home.hero.heroImage` was also mis-modelled as a whole slot. It renders *inside*
the main-dashboard wrapper with the four floats around it and always has, so it
is the **main-dashboard layer**. Its storage key is unchanged; only its label
now says what it is.

## Home hero — six slots

| Slot | Label | Kind |
|---|---|---|
| `stageVisual` | Toàn bộ cụm hero | whole |
| `heroImage` | Dashboard chính | layer (legacy key, 0.2.9 shape) |
| `incomingCallCard` | Thẻ cuộc gọi đến | layer |
| `recordingCard` | Thẻ ghi âm khách hàng | layer |
| `kpiCard` | Thẻ KPI | layer |
| `dialPad` | Bàn phím gọi | layer |

## Gcalls Plus hero — four slots

`visual` is the whole (it already replaced the entire workspace mockup before
P2, so its meaning is unchanged), over `contactListPanel`,
`callWorkspacePanel` and `rightRailPanel`. `WebphoneWorkspaceMockup` was split
into three named panel components so each is a real fallback owner; the
markup and its responsive classes are unchanged, so the contact list is still
`hidden sm:flex` and no desktop panel is forced onto a phone.

## The Content Studio composite UI

Two governed blocks, read from the manifest's declared groups, never from field
order:

- **Thay toàn bộ cụm** — the whole slot.
- **Tùy chỉnh từng thành phần** — the layer slots.

While a **usable** whole image is active the child controls are **not
rendered**: absent from the DOM, the tab order and the accessibility tree, with
a note saying their values are stored and return when the whole image is
removed. Not disabled — 0.2.11 shipped a focusable control that changed
nothing, and disabling would repeat it. "Usable" is the server's answer:
a `missing`, `blocked` or `unsupported_mime` attachment renders the layers, so
its controls stay.

## Media-only routes

Seven routes carry `capability: "media"` and declare media fields **only**. A
non-media field on such a route fails the **build**, and `Schema::sanitize()`
narrows the schema to media keys before reading a value, so copy sent there is
never sanitized, defaulted or stored. Badge: `CÓ THỂ CHỈNH ẢNH`.

Blog `PostVisual` remains WordPress-owned — `DYNAMIC_POSTVISUAL_OVERRIDES 0` is
checked against each section's declared `dynamic` names, not a hard-coded list.

## Running it

```
npm run media:contract -- --check   # contract is current
npm run test:media-gates            # the coverage gates
npm run test:media-groups           # contract + resolver + real PHP
node scripts/media-matrix-ap.mjs --base=<fixture>   # A–P + responsive
```

Controls: `--break=whole-ignored` (matrix) and the eight on `test:media-groups`.
Each plants a defect in what the system is **given**, never in an expectation.

Fixture: `wordpress/fixture/boot.sh [port]`, default 9777. **Never :9600.**
