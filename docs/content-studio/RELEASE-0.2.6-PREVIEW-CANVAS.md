# Content Studio 0.2.6 — preview canvas + page states (Release 1)

**Status: DEPLOYED and LIVE-VERIFIED on ashernguyenxuanthuy.com, 2026-09-16.**

Scope: E1 (preview canvas) and E2 (page-state UI) only. React Shell stays at
0.3.8, Core at 0.10.12. No content was published.

## Three defects found by LIVE verification, not by the local guard

Each was deployed, caught in live acceptance, fixed, and re-deployed. The guard
gap is recorded in each case because that is the reusable lesson.

| Ver | Defect | Guard gap |
|---|---|---|
| 0.2.3 | Frame pinned at the 30000px clamp. `measuredHeight()` read the document while the frame was already as tall as the previous measurement, so `100vh` sections resolved against the grown frame and every pass returned more. Live: 18730px at a 900px viewport read as 47827px once the frame hit 30000. | Fixture used `setContent` + a cross-origin iframe, so the measurement path never ran. Now served over real HTTP, same-origin. |
| 0.2.4 | Mobile → Desktop left the desktop frame at the clamp. `applyViewport()` measured BEFORE assigning the new width, so it measured the previous viewport's layout. | Fixture preview was six `min-height:100vh` sections — height depended on viewport height only, nothing reflowed. Now also contains reflowing prose. |
| 0.2.5 | Mobile 390 truncated at 30000px. The home route is genuinely 37902px tall at that width, so the clamp cut the last 21%. | Not a test gap — the clamp was sized for a runaway that no longer exists. Raised to 80000. |

Negative controls for the first two are run and recorded in the commits:
measure-in-place → heights `[30000 ×5]`; measure-before-width → `direct 6497 vs
via-mobile 9517`. Both fixes applied → 45/45.

## Live acceptance (0.2.6)

Preview column available width 625px.

| Viewport | Logical | Height | Scale | Canvas | H-overflow |
|---|---|---|---|---|---|
| Desktop 1440 | **1440** | 18730 | 0.434 (=625/1440) | 625 | **0** |
| Tablet 768 | **768** | 27521 | 0.8138 (=625/768) | 625 | **0** |
| Mobile 390 | **390** | **37902** (full, unclamped) | 1.0 | 390 | **0** |

Zoom presets at Desktop: Fit 0.434 / 0 overflow · 50% 0.5 / 95 · 75% 0.75 / 455
· 100% 1.0 / 815. Overflow above Fit is intended — those are explicit zooms.

Switch independence: desktop reached directly 18730px, reached via mobile
18726px (Δ4px, normal layout variance). Before the fix this was 30000 vs 18730.

Fullscreen: available width 1658px, scale capped at **1.0** (never magnifies),
logical width still 1440, 0 overflow, whole header from logo to the
"Đăng ký tư vấn" CTA visible. Escape exits, `aria-pressed` and the label toggle,
focus returns to the toggle, and the iframe is the **same DOM node** — it is not
re-parented, so the preview never reloads and unsaved edits survive.

Toolbar: Desktop 1440 · Tablet 768 · Mobile 390 · Fit · 50% · 75% · 100% ·
Toàn màn hình · Refresh Preview · Mở tab mới.

## E2 — page states

All **29** non-editable routes now read **"Chưa cấu hình chỉnh sửa"**; the old
"Đang kiểm tra giao diện" appears nowhere. This is with React Shell still at
0.3.8 — the manifest is STILL sending the legacy string, so this confirms the
`statusLabelOf()` normaliser works and Release 1 needed no shell release.

The panel states the page renders normally in public, that this is not a
permissions or display fault, and offers **Xem trang** and **Xem preview**. The
misleading empty editor ("Trang này chưa khai báo section nào") is gone.
"Thiết lập từ template" is correctly absent — it is gated on a
`templateBuilder` capability the server does not advertise, because the
Template Builder does not exist yet.

Editable routes unchanged at **9**; review routes **29**.

## Button regression (0.2.2 fix still holding)

Action bar — Lưu bản nháp 5.61:1 · **Cập nhật website 7.33:1** · Hoàn tác 5.61 ·
Huỷ bản nháp 5.61 · Mở trang công khai 5.61; all 44px.
Publish modal — title "Cập nhật website"; primary label visible at 7.33:1, 44px,
accessible name matches; tab order Huỷ → Cập nhật website; Escape closes; focus
returns to the opener; **0 write requests fired**.

## No content changed

Content meta before and after acceptance: `Sửa: gcalls_owner · 9/15/2026,
6:50:57 PM | Xuất bản: — · — | v2` — identical. Public home returns 200 with the
same React Shell asset hash (`main-GaQSqH68.css`) as before the deploy.

## Release

| | |
|---|---|
| ZIP | `gcalls-content-studio-0.2.6-3144ad8.zip` |
| sha256 | `385fc8b71d86867bccaa682583db3c8abe5809f5707154e3bf0ec3da59e3ff3f` |
| size | 55972 bytes, 15 files, single root `gcalls-content-studio/` |
| reproducible | packaged twice, byte-identical |
| rollback | `gcalls-content-studio-0.2.2-300fe95.zip` (sha256 `a5db44f3…`, verified byte-identical to the build that was live before this release) |

Superseded and no longer live: 0.2.3, 0.2.4, 0.2.5.
