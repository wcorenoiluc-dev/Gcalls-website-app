# Gcalls React Shell 0.4.7 — build manifest

- Branch: hotfix/gcalls-react-shell-0.4.7 (from live 0.4.4 lineage 01ef524)
- Commits: 0b8f7ec (tests, fail on 0.4.4) → ff31e34 (feature) → 5fcd234 (admin-bar transition fix)
- NOT included: 0.4.5 / 0.4.6 (form lane, unreleased; 1bc8746/c0869bf)
- Built: twice, each from a fresh detached worktree at 5fcd234 + npm ci + npm run build:wordpress + package:react-shell
- ZIP sha256 (build 1 == build 2): 856d6de97e925b6a34cafe1448c004f48c1b638437546cf8850d418390c336e5
- File tree identical across builds: yes (build1.tree.sha256 == build2.tree.sha256)
- Entry assets: dist/assets/main-B-Zk18z7.js, dist/assets/main-DJw7PcvH.css (live before: main-VOnWeAmy.js, main--4grI9Im.css)
- New plugin files: assets/public-ui.css, assets/public-ui.js, includes/class-react-shell-public-ui.php, public-ui.json
- Secret scan: 0 hits. Form-lane markers (leads endpoint, interest_product, duplicate-phone, ConsultationForm): 0
- Rollback: snapshot-live-0.4.4/gcalls-react-shell-0.4.4-rollback.zip — dist/manifest.json, content-manifest.json and both entry assets byte-identical to live (sha256 in snapshot-live-0.4.4/SHA256SUMS)
