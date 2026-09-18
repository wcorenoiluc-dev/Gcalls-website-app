# Release record — Media / Mockup Editing

Content Studio 0.2.10 + React Shell 0.3.14, source commit `76e6c46`.

## Artifacts

| Package | SHA256 | Size | Files | Root |
|---|---|---|---|---|
| gcalls-content-studio-0.2.10-76e6c46.zip | `0ea48630a4260f0e588a86391c48aa8d8ee41059ff0a00c0a4fe69a763c9709a` | 74,389 | 17 (+5 dirs) | `gcalls-content-studio/` |
| gcalls-react-shell-0.3.14.zip | `a7468495dc147cfcd98a6df2555af6844a8e2d929307be34c579f60f0028e281` | 718,296 | 106 (+9 dirs) | `gcalls-react-shell/` |

Both reproduce byte-identically on a second build from the same clean commit.

## Rollback

| Package | SHA256 | Verified |
|---|---|---|
| gcalls-content-studio-0.2.9-17eef4b.zip | `83cc7e7cdb69ed9bef280b148ceace01dfcf09d3b9227083be118f99a7a1f70f` | recomputed, matches sidecar |
| gcalls-react-shell-0.3.13.zip | `0e3186fd102f106174eecbb829632c67451bfa3790f37b3d7a053b18b1d14ca6` | recomputed, matches sidecar |

## Superseded artifact — overwritten, and what was lost

An earlier React Shell 0.3.14 ZIP with SHA256 beginning `a4efd9d5…` was built before
this work and marked SUPERSEDED / DO NOT DEPLOY. It occupied
`wordpress/dist/gcalls-react-shell-0.3.14.zip` — the same unversioned path this
release's packager writes to — so building 0.3.14 again **overwrote it**, and its
bytes are gone. It was never deployed, and no record of it existed before this
file.

That overwrite should not have happened silently: the instruction was to keep it
marked and not overwrite it without first writing a release record. The practical
risk it carried (someone deploying the stale artifact) is now zero, because the
file at that path is the verified `a7468495…` build. The cost is that
`a4efd9d5…` can no longer be inspected or reproduced.

The packager names Shell ZIPs by version only, with no commit suffix — unlike the
Content Studio packager, which writes `…-0.2.10-76e6c46.zip`. Any future 0.3.14
build will overwrite this one too. Worth fixing before the next release.

## Slot metrics — two numbers, two definitions

Earlier reports used 54 and 55 interchangeably. They count different things and
both are correct:

| Metric | Value | Definition |
|---|---|---|
| `VISUAL_RENDER_SITES` | **54** | Component render sites wrapped in `EditableVisual`, as counted by `scripts/visual-render-site-inventory.mjs` |
| `MEDIA_SLOTS` | **55** | `type: "image"` fields declared in `content-manifest.json`, each with its six sibling keys |

`COUNT_DIFFERENCE = 1`, and the differing entry is exactly **`home/hero/heroImage`**.

It is a declared media slot with no counted render site because the home hero
stage renders `DashboardMain` plus four `Floating*` badges, and those five
components are deliberately excluded from the render-site census: the whole
stage is governed by that one legacy slot, so counting its internals would mean
five controls competing for one visual.

The slot is not unaudited. It is covered by the M7 structural sweep, by the
legacy cases `C1 legacy hero has no display-mode sibling` and `C1 legacy hero
renders natural, never cover`, and by the `legacy-home-recropped` negative
control.

Use `VISUAL_RENDER_SITES` when the question is "how many visuals can an editor
change on a page", and `MEDIA_SLOTS` when the question is "how many image
fields does the schema declare".
