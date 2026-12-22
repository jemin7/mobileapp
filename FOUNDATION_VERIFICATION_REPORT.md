# EN-TimeHR Foundation Verification Report & Optimization Roadmap

**Project:** EN-TimeHR (`com.entimehr.app`)  
**Workspace:** `C:\HRMS`  
**Branch:** `optimization/enterprise-quality`  
**Checkpoint Chain:** `6676f1b` (Step 2) -> `e80242a` (Step 3A) -> `5f9fca9` (Step 3B) -> `704417f` (Step 3C) -> `dae4101` (Step 3D/3D.1) -> `13c0e06` (Step 3E/3E.1)  
**Verification Date:** 2026-12-22

---

## 1. Initial vs Current Baseline Comparison

| Metric                          | Initial Baseline (Step 2 / `6676f1b`)                                                                | Current Baseline (Step 3F / `13c0e06`)                                                                                            | Change                                                                                                   |
| ------------------------------- | ---------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| **Expo SDK**                    | `~58.1.4`                                                                                            | `~58.1.4`                                                                                                                         | Unchanged (compatible)                                                                                   |
| **React Native**                | `0.88.2`                                                                                             | `0.88.2`                                                                                                                          | Unchanged (New Arch + Hermes)                                                                            |
| **Direct runtime dependencies** | `46`                                                                                                 | `41`                                                                                                                              | `-5` (`1` unused removed; `2` nav packages moved to `devDependencies`; `2` consolidated)                 |
| **Development dependencies**    | `3`                                                                                                  | `10`                                                                                                                              | `+7` (moved nav dev deps + ESLint, Prettier, TanStack ESLint plugin)                                     |
| **Lockfile package entries**    | `732`                                                                                                | `926`                                                                                                                             | `+194` (down to `688` after Step 3B cleanup; `+238` from ESLint/Prettier tooling in Step 3D)             |
| **Security advisories**         | `9` npm audit findings (remediated to `0` in Step 3A / `e80242a`)                                    | `14` high findings (`1` underlying advisory: `plist@3.1.1` `CVE-2026-124078` / `GHSA-rwwr-mcmf-whxp`)                             | Original `9` Step 2 findings remediated in Step 3A (`0` at 3A–3C); subsequent build-time `plist` advisory documented as `SEC-001` |
| **TypeScript errors**           | `0` (`strict: true`)                                                                                 | `0` (`strict: true`)                                                                                                              | Maintained at `0`                                                                                        |
| **ESLint configuration**        | Missing                                                                                              | Configured (`eslint.config.js` flat config, ESLint `9.39.5`; unsupported-version warning observed)                                | Established                                                                                              |
| **ESLint findings**             | Not measured (no linter installed)                                                                   | `317` (`172` errors, `145` warnings across `86` of `157` files)                                                                   | Baseline captured in `.expo/eslint-baseline.json`                                                        |
| **Prettier configuration**      | Missing                                                                                              | Configured (`.prettierrc.json`, `.prettierignore`, `.editorconfig`, Prettier `3.10.3`)                                            | Established (`160` untouched baseline files pending format)                                              |
| **Android bundle export**       | Not measured in `6676f1b`                                                                            | Verified (`exit 0`, `18.97s`, `5,873,470` B / `5.60 MiB` `.hbc`, `2,286` modules, `64` assets, `16.28 MiB` total)                 | Verified & measured                                                                                      |
| **iOS bundle export**           | Not measured in `6676f1b`                                                                            | Verified (`exit 0`, `34.47s`, `5,856,244` B / `5.58 MiB` `.hbc`, `2,282` modules, `61` assets, `16.27 MiB` total)                 | Verified & measured                                                                                      |
| **Web bundle export**           | Not measured in `6676f1b`                                                                            | Verified (`exit 0`, `16.55s`, `43` JS bundles `3.54 MiB`, `61` static routes, `wa-sqlite.wasm` `626.2 KiB`, `16.38 MiB` total)    | Verified & measured                                                                                      |
| **Native reproducibility**      | Unverified (`android/` stale at `1.0.0`/`5`)                                                         | Verified in isolated workspace (`npm ci` + `expo-location` patch + `expo prebuild --platform android --no-install` + autolinking) | Android CNG verified                                                                                     |
| **Node.js standardization**     | Unpinned                                                                                             | Node `26.13.1` & npm `11.20.0` (`.nvmrc`, `packageManager`, `engines`, `eas.json` `node: "26.13.1"`)                              | Standardized                                                                                             |
| **Environment templates**       | Missing                                                                                              | `.env.example` created (`.env` gitignored; EAS `preview`/`production` aligned)                                                    | Established                                                                                              |
| **Release documentation**       | Missing                                                                                              | `DEVELOPMENT_STANDARDS.md`, `BUILD_AND_RELEASE_GUIDE.md`, `TECHNICAL_DEBT_REGISTER.md`, `FOUNDATION_VERIFICATION_REPORT.md`       | Established                                                                                              |

---

## 2. Foundation Improvements Completed (Steps 1–3F)

1. **Git Safety & Source Preservation (`6676f1b`, Step 2 -> Step 3F):**
   - Checkpointed pre-optimization source baseline at `6676f1bd677868d09f6c8c02480451985c79c2d7`.
   - Verified `git diff --stat 6676f1b..HEAD -- src modules patches assets google-services.json app.json tsconfig.json` is empty: **zero** unintended changes were introduced to application UI, routes, API clients, auth, attendance, notifications, SQLCipher, custom native modules, patches, assets, Firebase client config, or app identifiers.
2. **Dependency Security Remediation (`e80242a`, Step 3A):**
   - Remediated all `9` original npm audit findings present at Step 2 (`0` vulnerabilities verified at Step 3A/3B/3C checkpoints); a subsequent new build-time `plist@3.1.1` advisory (`14` high findings) is tracked as documented exception `SEC-001`.
   - Added targeted override `"@expo/fingerprint@0.22.0": { "minimatch": "11.0.20" }`, verified in Step 3F to remain necessary because `@expo/fingerprint@0.22.0` is still latest and declares `"minimatch": "^10.2.6"`.
3. **Dependency Cleanup (`5f9fca9`, Step 3B):**
   - Reduced direct runtime dependencies from `46` to `41` and lockfile entries from `732` to `688` prior to linter installation, preserving all Expo native module, config plugin, and `patches/expo-location+58.0.24.patch` requirements.
4. **Expo Configuration & Metro WebAssembly Support (`704417f`, Step 3C):**
   - Added [`metro.config.js`](metro.config.js) enabling `.wasm` asset resolution (`wa-sqlite.wasm`, `626.2 KiB` verified in Web export) and COEP/COOP development server headers (`Cross-Origin-Embedder-Policy: credentialless`, `Cross-Origin-Opener-Policy: same-origin`).
   - Verified `expo-doctor@latest` passes `20/20` checks.
5. **Code Quality Tooling & Git Hygiene (`dae4101`, Step 3D / 3D.1):**
   - Configured ESLint 9 flat config ([`eslint.config.js`](eslint.config.js)) with `eslint-config-expo`, React Hooks/Compiler rules, TypeScript ESLint, `@tanstack/eslint-plugin-query`, and `eslint-config-prettier` (noting the unsupported-version warning observed for ESLint `9.39.5`).
   - Configured Prettier ([`.prettierrc.json`](.prettierrc.json), [`.prettierignore`](.prettierignore)), editor defaults ([`.editorconfig`](.editorconfig)), LF normalization rules ([`.gitattributes`](.gitattributes)), and hardened [`.gitignore`](.gitignore) against secrets, signing keys, and SQLite exports.
   - Standardized developer commands in [`package.json`](package.json) (`typecheck`, `lint`, `format:check`, `check`, `deps:check`, `audit:security`, `audit:production`) and established [`DEVELOPMENT_STANDARDS.md`](DEVELOPMENT_STANDARDS.md) (explicitly prohibiting secrets/tokens in TanStack `queryKey`s).
6. **Build Reproducibility, Environment & Release Standardization (`13c0e06`, Step 3E / 3E.1):**
   - Created [`.nvmrc`](.nvmrc) (`26.13.1`), [`.env.example`](.env.example), and [`BUILD_AND_RELEASE_GUIDE.md`](BUILD_AND_RELEASE_GUIDE.md).
   - Updated [`package.json`](package.json) with `"packageManager": "npm@11.20.0"` and LTS `engines` (synchronized into [`package-lock.json`](package-lock.json) root metadata without altering dependency resolutions).
   - Standardized [`eas.json`](eas.json) across `development`, `preview`, and `production` profiles (`cli.version: ">= 28.2.0"`, `"node": "26.13.1"`, `"image": "sdk-58"`, `production.autoIncrement: false`, `appVersionSource: "local"`).
   - Documented mandatory pre-release version checks, Android production signing verification procedure (pending manual SHA-256 comparison against Google Play App Integrity), iOS platform gaps & pending `ITSAppUsesNonExemptEncryption` export compliance assessment, and the formal `plist@3.1.1` security exception.
7. **Technical Debt & Verification Baseline (Step 3F):**
   - Established machine-readable ESLint baseline (`.expo/eslint-baseline.json`), full Android/iOS/Web production export benchmarks, and structured [`TECHNICAL_DEBT_REGISTER.md`](TECHNICAL_DEBT_REGISTER.md).

---

## 3. Current Project Health Assessment

| Health Domain                    | Status                                               | Evidence-Backed Summary                                                                                                                                                                                                                                                                  |
| -------------------------------- | ---------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Development readiness**        | **Healthy**                                          | Clean isolated `npm ci`, `expo-location` patch applies cleanly, `expo-doctor` `20/20`, TypeScript `0` errors, `.nvmrc` and `.env.example` in place.                                                                                                                                      |
| **Dependency integrity**         | **Healthy (with 1 documented build-time exception)** | `npm ls --depth=0` & `--all` exit `0`, `expo install --check` passes; `14` high audit findings stem from a single build-time `plist@3.1.1` advisory (`GHSA-rwwr-mcmf-whxp`) with no CJS-compatible upstream patch yet.                                                                   |
| **Static code quality**          | **Baseline Established / Remediation Pending**       | `tsc --noEmit` passes (`0` errors); ESLint `9.39.5` (unsupported-version warning observed) captures `317` findings (`172` errors / `145` warnings across `86/157` files); `160` untouched files pending Prettier formatting.                                                                                                |
| **Build configuration**          | **Healthy (CNG Verified)**                           | Isolated Android prebuild + autolinking (`37` modules incl. `2` local modules) succeed; Android/iOS/Web exports succeed (`exit 0`, React Compiler active, `0` secret hits).                                                                                                              |
| **Application runtime security** | **Needs Targeted Hardening (Steps 4–8)**             | SQLCipher, SecureStore, and HTTPS transport controls are active, but P1/P2 gaps exist: potential cross-session API request replay (`SEC-003`), missing API timeouts/origin checks, `AuthProvider` callback/cleanup isolation, un-namespaced `hrmsServerTimeAnchorV1`, and tenant scoping in Query keys.                                                      |
| **Automated testing**            | **Missing (High Priority)**                          | `0` tests and no test runner (`5` prior test files totaling `1,853` lines deleted prior to Step 2: `3` API suites, `LiveClock.test.tsx`, `serverTime.test.ts`). Focused tests should begin in Step 4/5 alongside refactoring.                                                                                                                                          |
| **Android production readiness** | **Not Yet Verified**                                 | Exports and CNG prebuild verified; **not yet verified** due to pending manual EAS upload SHA-256 comparison vs Google Play App Integrity, 16 KB binary alignment check on compiled `.aab`, and release binary runtime verification.                                                                                                                       |
| **iOS production readiness**     | **Not Ready (Pending macOS Verification & Gaps)**    | JS export succeeds (`5.58 MiB`), but custom native modules (`hrms-monotonic-clock`, `hrms-download-manager`), push notifications, offline attendance, SQLCipher runtime, `PrivacyInfo.xcprivacy`, and `ITSAppUsesNonExemptEncryption` assessment are incomplete/unverified on macOS/iOS. |
| **Web runtime readiness**        | **Export Verified (Partial Feature Scope)**          | Static export builds (`43` bundles, `61` routes, `wa-sqlite.wasm` `626.2 KiB`); push listeners and native offline attendance SQLCipher storage are intentionally native-only.                                                                                                            |

---

## 4. Remaining Optimization Roadmap (Steps 4–14)

> **Testing Policy:** Introduce focused unit and integration regression tests during early security-critical refactoring phases (Steps 4–8) rather than postponing all test creation until Step 12.

### Step 4 — API Architecture Optimization

- **Scope:** Centralize request timeouts (`AbortController`) and caller `AbortSignal` composition in `src/api/client.ts`; apply unified auth handling across both `BACKEND_API_URL` and `MOBILE_API_URL` (with strict origin allowlisting); bind requests/refresh to session identity to prevent cross-session API request replay (`SEC-003`); separate safe idempotent GET retries from non-idempotent mutations; normalize `ApiError`; validate critical API responses; plan/execute migration off `expo-file-system/legacy`.
- **Acceptance Criteria:** Default timeouts enforced on JSON, upload, and download paths; no raw `token` threading required for normal authenticated requests; unit tests covering timeout, `401` single-flight refresh, session isolation, origin-scoped download auth, and error normalization pass.

### Step 5 — Authentication and Security

- **Scope:** Stabilize `AuthProvider` action references (`AUTH-001`), clear/scope `hrmsServerTimeAnchorV1` and all session storage on logout/account switch (`AUTH-002`), harden session-generation guards against stale async commits and cross-session API request replay (`SEC-003`), and sanitize production console logs (`SEC-002`).
- **Acceptance Criteria:** Account-switching and logout integration tests verify zero residual cache, anchor, or preference leakage, zero cross-session request replay, and zero stale-token overwrites.

### Step 6 — TanStack Query Optimization

- **Scope:** Introduce centralized query key factories scoped by `(companyId, userId, employeeId)` (never storing raw tokens in `queryKey`); eliminate all `65` `@tanstack/query/*` ESLint findings (`QUERY-001`..`QUERY-003`); await or intentionally `void` invalidations; audit persistence busters and `gcTime`.
- **Acceptance Criteria:** Zero `@tanstack/query/*` ESLint errors/warnings; verified tenant/account cache isolation; regression tests for multi-company/user switching and mutation invalidation.

### Step 7 — Offline Attendance Optimization

- **Scope:** Replace `Math.random()` event IDs with `Crypto.randomUUID()` (`ATT-001`), implement exponential backoff with reconnect reset (`ATT-002`), isolate `serverTime` anchors per employee/session (`ATT-003`), and harden duplicate-punch and reboot/tamper guards.
- **Acceptance Criteria:** Unit and queue-integration tests covering offline check-in -> check-out ordering, reboot detection, permanent vs transient rejections, backoff, and interrupted `SYNCING` recovery pass.

### Step 8 — Notification Optimization

- **Scope:** Fix cold-start/tapped notification deep linking in `_layout.tsx` (`NOTIF-002`), debounce Socket.IO reconnect invalidations (`NOTIF-003`), bound `handledNotificationIds`, and prepare cross-platform push registration structure (`NOTIF-001`).
- **Acceptance Criteria:** Verified notification routing across authorized/unauthorized modules, single debounced reconnect sync, and clean logout push deregistration.

### Step 9 — Application Architecture Modularization

- **Scope:** Decompose monolithic 1,000+ line screens (`approvals.tsx`, `calendar.tsx`, `task-remark.tsx`, `create-task.tsx`, etc.) into cohesive `src/features/<domain>/` modules separating UI, hooks, API calls, and pure logic (`ARCH-001`, `ARCH-002`).
- **Acceptance Criteria:** Reduced file/component complexity, clean separation of business logic, `typecheck` and targeted feature tests passing.

### Step 10 — UI and Runtime Performance

- **Scope:** Resolve all React Compiler/Hooks ESLint violations (`PERF-001`), eliminate unused Inter/icon font bundling (`PERF-002` — target reducing `10.29 MB` font footprint), optimize `login-logo.png`, and virtualize remaining unbounded lists (`PERF-003`).
- **Acceptance Criteria:** Zero `react-hooks/*` and `no-floating-promises` lint errors (`npm run check` trending cleanly toward `0`), measurably smaller production export font/asset footprint.

### Step 11 — Android and iOS Compatibility

- **Scope:** Complete macOS/Xcode/CocoaPods build verification (`IOS-001`), implement or formally scope iOS parity for custom native modules (`IOS-002`: `HrmsMonotonicClock`, `HrmsDownloadManager`), APNs push notifications (`NOTIF-001`), `PrivacyInfo.xcprivacy`, and Apple export compliance (`IOS-003`); verify Android 16 KB `.aab`/`.apk` alignment (`ANDROID-002`).
- **Acceptance Criteria:** Clean Android `.aab` (`llvm-readelf` 16 KB aligned) and verified iOS Simulator/TestFlight build with confirmed SQLCipher & notification behavior.

### Step 12 — Automated Testing and CI

- **Scope:** Formalize unit, integration, component, and native regression test suites (`TEST-001`) and automated CI quality/security gates (`TEST-002`: `typecheck`, `lint`, `format:check`, `deps:check`, `expo-doctor`, tests).
- **Acceptance Criteria:** CI pipeline enforces green `npm run check`, `deps:check`, and automated test suites on every PR.

### Step 13 — Performance Benchmarking

- **Scope:** Measure cold/warm startup, API latency handling, frame rendering, memory consumption, native APK/AAB/IPA sizes, and offline attendance sync throughput on real devices.
- **Acceptance Criteria:** Recorded reproducible device benchmark report comparing post-optimization builds against baseline metrics.

### Step 14 — Final Security and Production Review

- **Scope:** Final VAPT readiness review, Android Play Integrity upload-key verification (`ANDROID-001`), Apple export compliance (`IOS-003`), `plist` advisory reassessment (`SEC-001`), real-device QA sign-off, and store release approval.
- **Acceptance Criteria:** Zero open P0/P1 release blockers and formal production release sign-off.
