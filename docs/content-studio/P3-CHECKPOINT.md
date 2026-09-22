# P3 checkpoint — fixture ownership and exact child preservation

Nothing here is packaged or deployed. Production is still Content Studio
0.2.12 / React Shell 0.3.14. Versions are deliberately not bumped (see
`P2-RELEASE-PLAN.md`).

Code under test: `19a660c`. Later commits change only the test runner,
artifacts and this file — no plugin, theme, Shell or `src/` file.

## 1. Port ownership

**Root cause.** `test:media-groups` defaulted to `--port=9777` — the demo's
port. It booted a second server there, wrote that PID over the demo's
pidfile, and `teardown.sh`, whose port also defaulted to 9777, killed the
demo. Run on another port, teardown stopped nothing and left an orphan. And
the per-boot marker lived in the shared `mu-plugins` dir, so any second boot
rewrote the running fixture's identity and its teardown deleted it.

**Fix.**
- `boot.sh` refuses a busy port (exit 3) and mounts its marker into its own
  instance only (`.run/marker-<port>/`).
- `teardown.sh <port> [pid]` — port required; refuses a pidfile naming
  another PID (exit 4) or a process that is not the fixture server on that
  port (exit 5). No pattern matching, no `pgrep`.
- `scripts/lib/owned-fixture.mjs` — allocates from 9800–9899 (never 9777 or
  9600), records the PID it booted, tears down exactly that PID on exit,
  uncaught error and SIGINT/SIGTERM/SIGHUP.
- `scripts/run-fixture-suites.mjs` — every suite that writes content runs on
  a fresh fixture of its own. A single long-lived Playground crashed with a
  PHP-WASM `memory access out of bounds` after a few hundred page loads;
  that crash is also what stopped the demo the first time.

**Controls** (`npm run test:fixture-ownership`, 14/14, INERT 0): busy demo
port refused by `boot.sh` and by the helper; demo keeps PID, pidfile and
marker; wrong owner PID refused; foreign-process pidfile refused; port
required; the **pre-fix teardown kills a decoy** in a sandbox (mutation) and
the fixed one refuses it; owned fixture gone after exit, throw and SIGINT;
allocator never picks 9777/9600/busy; no orphan in 9800–9899 afterwards.

## 2. Child values across the whole-image cycle

**Root cause.** Not the whole-image logic. `loadPage()` builds
`state.values[section] = defaults ⊕ published ⊕ draft` so the form can show
every field, and `saveDirtySections()` sent that whole object as the draft.
The first save of any section therefore wrote every default the stored row
lacked — `…Decorative: false` on layers that never had the key. The server's
`Schema::sanitize` keeps a missing key missing; the materialisation was
entirely client-side.

**Fix** (narrowest point, `admin-editor.js`): `draftPayload()` sends the keys
the stored row already has plus the keys the editor actually changed
(`state.touched`, set by `setSectionValue`). A section with no stored row is
still sent whole, because it is being created and `required` is enforced on
the payload. After a save/publish the in-memory draft/published copies are
the payload, not the merged view. No schema change, no migration, no render
change; legacy rows gain no keys unless the editor edits them.

**Proof** (`npm run test:child-preservation`, on an owned fixture): all 7
groups, through the real editor — WP media modal to pick the whole image,
children out of the DOM *and* the tab order (400-press Tab walk), live
preview renders `whole`, publish via the modal; fresh editor; "Quay về hình
mô phỏng mặc định"; children back immediately, preview renders `layers`;
publish; fresh editor; every child row compared as serialized JSON with key
presence (image id, alt, decorative presence/value, display mode, focal X/Y,
visual mode). The seed deliberately leaves `Decorative` absent on one child
and focal absent on another. Then one child is re-picked via the modal and
only its image key may change; the public page must render `layers` with
the new image.

Result: **154/154, groups 7/7, byte-identical 21/21.**
Control `--break=materialize-defaults` (restores the old editor payload for
the editor's own saves only): fires — `heroImageDecorative:false`
materialised, 3 byte-identity failures.

## 3. Gates at 19a660c

| Gate | Result |
|---|---|
| media:contract --check | 78 slots (78 wired), 7 groups |
| test:media-gates | PASS — 0 orphan / missing / duplicate / inert, 0 PostVisual overrides |
| test:media-groups (own port, PHP layer) | 86/86 |
| test:content-schema | 185/185 |
| test:media-manifest / test:media-contract / test:media-ui | PASS / 23/23 / 96/96 |
| media matrix | 62/62 |
| composite UI | 23/23 |
| child preservation | 154/154, 7/7, 21/21 byte-identical; control fires |
| fixture routes | 38/38 |
| preview UI | 424/424 |
| Unicode round-trip | 83/83 |
| responsive sweep 38 routes × 1440/768/390 | 114/114 — 0 broken images, 0 overflow, 0 console errors, 0 failed requests; overflow control fires |
| media responsive, 6 routes × 8 viewports, seeded | 225/225 |
| fixture ownership controls | 14/14, INERT 0 |
| typecheck / build | PASS |
| PHP lint (PHP 8.3 via php-wasm, token_get_all TOKEN_PARSE) | 15/15 files; broken-file control fails |
| ESLint, changed files | 0 errors |
| ESLint, whole repo | **1 pre-existing error**, `scripts/build-product-media-manifest.mjs:20` (parse error, last touched in `19076d3`, unchanged here) |

Two sweep attempts were voided by the host suspending
(`net::ERR_NETWORK_IO_SUSPENDED`, one run's wall clock at 6.3 h); both
suites were re-run clean on fresh fixtures. No threshold was changed.

## 4. Not done here

No ZIP, no upload, no deploy, no production write. The demo fixture on
:9777 is left running for manual acceptance.
