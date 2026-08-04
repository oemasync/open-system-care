# OSC — Open System Care · Roadmap

> _Last verified: 2026-08-04 · Status updated against live repo + CI + local build/tests._
> An open-source alternative to Advanced SystemCare (Electron + TypeScript + React + Tailwind).

---

## 🎯 Current Position (verified 2026-08-04)

| Area | Status | Notes (verified) |
| ---- | ------ | ---------------- |
| **Feature scope** | 89 items defined, 83 implemented (93%) | 6 "Very Hard" items outstanding — see `docs/production-attack-plan-phase3.md` |
| **Core modules** | ⚠️ Present | Dashboard, Clean, Optimize, Protect, Speed Up, Toolbox, Settings — `src/components/modules/` |
| **Electron services** | ⚠️ Present (21 services) | `electron/services/*.ts` — scanner, optimizer, health, privacy, update, etc. |
| **Type-check** | ✅ PASS | `npx tsc --noEmit` → exit 0 |
| **Lint** | ✅ PASS | `npx eslint src` → clean |
| **Unit tests** | ⚠️ PARTIAL | 5 files pass (healthScore 13, junkFileScanner 9, privacySweep 25, systemMetrics 9, utils 29 = 85 tests). **`ramOptimizer.test.ts` HANGS** → suite never completes |
| **CI / GitHub Actions** | 🔴 RED | **ALL 8 runs since Feb 2026 failed**, every one at the same step: "Run tests with coverage" (vitest hang). Repo was renamed `open-system-cleaner` → `open-system-care`. |
| **Releases / tags** | ❌ NONE | `git tag` empty, no GitHub Releases despite "Ready for beta" claims |
| **Code signing** | ❌ Not implemented | Known production blocker (`docs/production-attack-plan-phase3.md`) |
| **Test coverage** | ~15% vs 40% target | `docs/phase3-progress-summary.md`; CI coverage step never completes |
| **Open issue** | #1 open | GitRoll scan: 4 bugs, 132 code smells (mostly addressed by May–Jul cleanup commits) |

---

## ✅ Done (verified in `main`)

- 83/89 feature items across all six modules (`docs/osc-ui-features.md`, `docs/feature-implementation-guide.md`)
- Full UI module tree, dark/light themes, Zustand stores, Recharts, Framer Motion
- 21 Electron services incl. safety features (undo manager, registry backup, audit logger, circuit breaker, worker pool)
- Phase 3 infra: Vitest configured, multi-platform packaging targets, electron-updater, icons, user docs
- Standard repo infra (May 2026): CHANGELOG, CONTRIBUTING, SECURITY, Makefile
- Code-quality pass (May–Jul 2026): removed `:any`/`:unknown` → eliminated fixable ones, prettier/eslint fixes, GitRoll bugs (duplicate conditional, async Promise executor, a11y, conditional hook) addressed
- Build config for Windows (MSI/NSIS/portable), macOS (DMG x64+arm64), Linux (AppImage/DEB/RPM/Snap/Flatpak)

---

## 🔴 Immediate Blockers (do first)

### B1 · Fix the test-suite hang — turn CI green
- **Symptom:** `ramOptimizer.test.ts` hangs at the `optimize()` describe block; `vitest run` never returns; all CI runs red.
- **Root cause (eta):** the `optimize()` tests invoke the real `si.processes()` / `execAsync("kill -9 …")` / `sudo tee /proc/sys/vm/drop_caches` against the host, and the `process.terminate` mocking is missing/incomplete — so tests block on real process operations.
- **Fix:** mock `systeminformation` + `child_process` in `__tests__/ramOptimizer.test.ts` (mirror `junkFileScanner.test.ts`/`systemMetrics.test.ts` which pass). Add a `testTimeout` / bail so a hang fails fast instead of blocking forever.
- **Definition of done:** `npm run test:coverage` completes in < 2 min on CI, all checks green.

### B2 · Point the release config at the real repo
- `package.json → build.publish` still has placeholder `owner: "yourusername"`, `repo: "osc-system-care"`.
- **Fix:** set `owner: "omiinaya"`, `repo: "open-system-care"`. (Matches the rename.)
- CI publish step also references an external update server (`AWS_ACCESS_KEY_ID` etc.) that isn't wired — either configure or drop.

### B3 · Replace deprecated GitHub Actions
- `actions/create-release@v1` and `actions/upload-release-asset@v1` are deprecated (Node 20 deprecation warnings already firing).
- **Fix:** use the `softprops/action-gh-release` composite or the native `gh release create` step.

---

## 🗺️ Roadmap

### Phase 4 — Stabilization (next sprint)
- [x] Code-quality cleanup (May–Jul 2026, mostly done)
- [ ] **B1** — fix test hang → CI green
- [ ] **B2** — correct `build.publish` owner/repo
- [ ] **B3** — modernize release Actions
- [ ] Close GitRoll issue #1 once re-scan passes
- [ ] Implement the 6 remaining "Very Hard" features (or explicitly descope)

### Phase 5 — Beta release `v1.0.0-beta.1`
- [ ] Green CI on `main` and every PR
- [ ] Raise unit coverage ≥ 40% (target 60%+)
- [ ] Tag `v1.0.0-beta.1` → publish all platform artifacts via Actions
- [ ] Generate update metadata via electron-updater
- [ ] Beta-test on Windows 10/11, macOS, Linux (see `BETA_RELEASE_STATUS.md` focus areas)

### Phase 6 — Production hardening (pre-`v1.0.0`)
- [ ] **Code signing** (Windows Authenticode EV + macOS notarization) — the declared blocker
- [ ] Security audit + telemetry (opt-in) per Phase 3E list
- [ ] 2–4 weeks beta feedback cycle; fix triaged issues
- [ ] Performance profiling (memory leaks, CPU under load)

### Phase 7 — v1.0.0 & beyond
- [ ] Release `v1.0.0` (tagged, signed, notarized)
- [ ] Community: CONTRIBUTING-first contributions, plugin system
- [ ] Nice-to-haves (per README): AI optimization suggestions, cloud backup/sync, i18n, advanced analytics

---

## 📚 Reference docs
- `docs/production-attack-plan-phase3.md` — feature gaps (89-item breakdown, 83 done)
- `docs/phase3-progress-summary.md` — testing/docs/packaging/update infra status
- `docs/osc-ui-features.md` — full feature walkthrough
- `BETA_RELEASE_STATUS.md` — beta release contents + focus areas (Feb, partly stale)
- `README.md` — architecture + future enhancements