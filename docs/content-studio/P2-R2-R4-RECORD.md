# P2 release — R2–R4 record: bumped, packaged, NOT deployed

Owner approval 2026-10-23: R2–R4, no deploy. Nothing was uploaded, activated or
rolled back; production was only read.

> **SUPERSEDED_NOT_DEPLOYED (2026-10-24).** The 992bbfd packages below carry a
> Shell in which 21 editable url fields have no effect. They are kept as
> evidence and must not be deployed. See `P2-URL-AUDIT-RECORD.md` for the fix,
> the re-run R1 and the replacement packages.

| | |
|---|---|
| Content Studio | 0.2.12 → **0.3.0** (d72173a) |
| React Shell | 0.3.14 → **0.4.0** (d72173a) |
| Theme / Core | unchanged: 0.8.8 / production's 0.10.12. The fixture's Core 0.9.7 is not a package or a rollback |
| Packaged from | **992bbfd** (d72173a + R1 artifacts; no file under `wordpress/wp-content` or `src` differs) |

## Child preservation — resolved

At 34882ac one of three runs timed out waiting for the UI publish confirmation on
`gcallsPlus.performance`. Stored data in that run was byte-identical (21/21). Every
rerun since then on a clean, provenance-stamped fixture has passed, so the failure is
classified **UI_TEST_TIMEOUT**, not a data fault. No harness change was needed, so no
assertion, timeout or case was touched.

| Run | Commit | WP | Result |
|---|---|---|---|
| repeat 1, repeat 2 | 34882ac | 7.1.1 | 154/154, byte-identical 21/21 |
| targeted rerun `gcallsPlus.performance` | 1c6e14f | 7.1.1 | 22/22 |
| R1 after bump | d72173a | 7.1.1 | **154/154 · groups 7/7 · byte-identical 21/21** |
| 7.1.3 subset | d72173a | 7.1.3 | **154/154 · groups 7/7 · byte-identical 21/21** |
| package smoke (plugins from the ZIPs) | 992bbfd | 7.1.1 | see R4 |

Each group runs the full sequence: whole chosen in UI → children not focusable or in
tab order → publish → whole stored → every child row byte-identical → remove → child
controls return immediately → publish → fresh editor shows every child control → after
the cycle every child row byte-identical, presence included → one child picked → only
that key changed. The `materialize-defaults` control fires on both versions.

## WordPress version — FIXTURE_VERSION_LIMITATION

Production runs 7.1.3 on real PHP and MariaDB. The fixture defaults to 7.1.1, and
`GCALLS_FIXTURE_WP=7.1.3` (f68b764) boots production's version.

- **On 7.1.3, PASS:** media groups 86/86, text-orphan 0, dotted render 31/31, responsive
  sweep 38×3, fixture routes 38/38, preview UI, Unicode, child preservation plus control,
  media responsive, fixture ownership 14/14.
- **On 7.1.3, not runnable:** media matrix and composite UI end with
  `curl: (52) Empty reply from server`. That is php-wasm's heap failure in Playground
  1.0.29 (sqlite close, "memory access out of bounds"), bisected in R1. Both suites
  pass on 7.1.1 (62/62, 23/23).
- **API evidence:** 16 core files differ between 7.1.1 and 7.1.3. The changed functions
  are export_wp, wp_get_image_alttext, WP_Http::make_absolute_url, WP_oEmbed::__construct,
  WP_Query::get_posts (comment feed), wp_transition_post_status (status validation),
  the REST posts sticky permission checks, get_page_template / locate_template /
  wp_set_template_globals (path validation, new `_wp_is_template_path_allowed`).
- **Effect on our code:** CS, Shell and Theme call none of these directly and hook none
  of them. The theme uses static template-part names, and the Shell includes its
  template by absolute path on `template_redirect`. Only paths containing `..` are
  affected by the new check, and none of ours do.

## R2 — bump

Headers and constants agree: CS `Version: 0.3.0` / `VERSION = '0.3.0'`, Shell
`Version: 0.4.0` / `GCALLS_REACT_SHELL_VERSION = '0.4.0'`. Suites read their expected
versions from the headers (014e124), so none are hard-coded.

Full R1 rerun at d72173a: every gate passes.
- build and tree clean; typecheck; PHP lint 71/0; manifest, media contract and dotted
  registry up to date.
- 5 disk gates; dotted contract 34/34 with 8/8 controls; media groups 86/86 with 8/8
  controls.
- text-orphan 0 with 4/4 controls; dotted render 31/31 with control.
- 10 fixture suites; fixture ownership 14/14, INERT 0.
- ESLint: still only the pre-existing error at `scripts/build-product-media-manifest.mjs:20`.

Every artifact carries sourceCommit d72173a and sourceDirty false. The fixture-backed
ones also show matchesSource true with CS 0.3.0, Shell 0.4.0, and WP 7.1.1 (or 7.1.3
off-repo). The committed artifacts are in 992bbfd.

## R3 — rollback ZIPs (verified, not exercised)

| ZIP | Size | SHA256 (= sidecar) | Check |
|---|---|---|---|
| gcalls-content-studio-0.2.12-e4794e0.zip | 77 497 | d9cb2eb48f05e288e94973d25937cfcb114da2a328d69a78fcd2ddec343efcfb | single root, header 0.2.12, 17 files byte-identical to e4794e0, PHP lint clean |
| gcalls-react-shell-0.3.14.zip | 718 296 | a7468495dc147cfcd98a6df2555af6844a8e2d929307be34c579f60f0028e281 | single root, header and define 0.3.14, 9 source files byte-identical to 982d432, dist self-consistent (86 referenced, 0 missing), PHP lint clean |

Neither contains source maps, logs, env files or tests.

## R4 — packages

Build A ran in the repo. Build B ran in a separate detached worktree at 992bbfd with its
own `npm ci --offline` and `build:wordpress`. Both trees were clean after building, and
the ZIPs are **byte-identical**.

| ZIP (`wordpress/dist/`) | Size | Files | SHA256 (= sidecar, A = B) |
|---|---|---|---|
| gcalls-content-studio-0.3.0-992bbfd.zip | 82 942 | 17 | b8bee0749e93156515e0c9a095c90ec24f109ac1ebee812eafcd928e2793f024 |
| gcalls-react-shell-0.4.0-992bbfd.zip | 732 149 | 107 | 194f952ca46ad2e94142fe443afa0a46c1c40962c6928826e935318b1331309a |

Content checks:
- Each ZIP has a single root directory, passes `unzip -t`, and uses a fixed mtime.
- Headers read 0.3.0 and 0.4.0.
- Tracked files are byte-identical to 992bbfd (17/17 and 9/9).
- The Shell dist equals both builds' dist; verify-shell-build passes before and after
  zipping; zip-selfcheck reports 87 referenced, 0 missing.
- The dist contains the dotted expansion, with the prototype guard in `main-*.js`.
- None found: `.map` files, `sourceMappingURL`, logs, env files, test/fixture files,
  `-results.json`, sqlite, `.git`, key or token patterns, local paths, fixture hosts.
- New names; nothing was overwritten. Copies of A and B are off-repo in
  `offrepo-p2-release/r4-packages-992bbfd/`.

### Package smoke test (from the extracted ZIPs)

Every suite ran on a fresh owned fixture (WP 7.1.1) whose CS and Shell were mounted from
the directories extracted from the two ZIPs above, made read-only for the run. The
process's mount arguments are recorded per suite. The trees hash identically before and
after (cs `c9cd703af43a3256`, shell `df975b9a0ff22e89`). Fixture identity: CS 0.3.0 and
Shell 0.4.0; artifacts at 992bbfd, sourceDirty false, matchesSource true.

| Suite | Result |
|---|---|
| fixture routes | 38/38 |
| dotted render, end to end | 31/31 |
| text-orphan | 0 orphans / consumers / duplicates / inconclusive |
| preview UI | PASS (38 routes) |
| Unicode round-trip | 83/83 |
| child preservation | **154/154 · groups 7/7 · byte-identical 21/21** |
| media matrix | 62/62 |
| composite UI | 23/23 |
| **deploy-order interim**: CS 0.3.0 (new ZIP) + Shell 0.3.14 (rollback ZIP) | 9/9: 38 routes 200 with React root, CS admin boots, no Shell-version notice, manifest v2 38 routes / 16 editable, content 200, no page errors |

The first media matrix attempt crashed php-wasm (sqlite finalize, "memory access out of
bounds"). The smoke wrapper had added one identity request before the suite. That is
the same extra-request trigger found in R1, so the request was removed and both p2-harness
suites were rerun as is: 62/62 and 23/23. No suite, assertion or timeout was changed.
Logs are off-repo in `offrepo-p2-release/r4-smoke-992bbfd{,-2}/`.

## Production

Re-read 2026-10-23T18:13Z, GET only:
- CS 0.2.12, Shell 0.3.14, Core 0.10.12, Theme 0.8.8.
- Manifest, content-list and 38-route table hashes equal R0. Drafts 0.
- Public routes 38/38 return 200, all on pluginVersion 0.3.14.

No POST was sent to production during R2–R4.
