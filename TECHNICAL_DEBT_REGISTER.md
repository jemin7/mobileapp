# EN-TimeHR Technical Debt Register

**Repository:** `C:\HRMS`

**Branch:** `optimization/enterprise-quality`

**Baseline Commit:** `08bf65a` (`docs: finalize foundation verification and technical debt register`)

**Audit Date:** 2026-12-22 (Updated in Step 4A with verified API assessment & test references)

---

## Classification & Priority Legend

- **Priorities:**
  - **P0:** Critical security vulnerability, active data exposure/loss, or severe production outage.
  - **P1:** High-priority correctness, security hardening, or release-blocking verification gap.
  - **P2:** Important reliability, maintainability, architecture, or performance improvement.
  - **P3:** General cleanup, optional improvement, or low-risk technical debt.
- **Finding Types:**
  - **Confirmed defect** | **Potential risk requiring investigation** | **Missing verification** | **Technical debt** | **Optional improvement** | **Documented security exception**

---

## Summary Matrix

| ID            | Category         | Issue                                                                                                                         | Source Evidence                                                                                                           | Priority | Impact                                                                            | Planned Phase          | Status                                                                       |
| ------------- | ---------------- | ----------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- | -------- | --------------------------------------------------------------------------------- | ---------------------- | ---------------------------------------------------------------------------- |
| `SEC-001`     | Security         | Build-time `plist@3.1.1` advisory (`CVE-2026-124078` / `GHSA-rwwr-mcmf-whxp`)                                                 | `package-lock.json`, `npm audit` (14 findings; post-Step 3A)                                                              | P2       | Build-time CLI recursion DoS risk; unverified runtime impact                      | Pre-release / Upstream | Documented security exception                                                |
| `SEC-002`     | Security         | Production `console.warn` / `__DEV__` socket diagnostics logging URIs/messages                                                | `src/components/HomeHeader.tsx:69`, `src/app/(tabs)/profile.tsx:209`                                                      | P2       | Potential leakage of internal URLs or error details in device logs                | Step 5                 | Potential risk requiring investigation                                       |
| `SEC-003`     | Security         | Cross-session API request replay & stale `onSessionExpired` after logout or account switch                                    | `src/api/client.ts:143-166, 185-196`, `src/api/__tests__/known-defects/client.knownDefects.defect.ts`                     | P1       | In-flight request from Employee A hitting `401` replays with Employee B token     | Step 4C & Step 5       | Confirmed defect (test-reproduced)                                           |
| `API-001`     | API architecture | Missing default request timeouts & cancellation (incl. during `401` refresh) in `apiRequest` / uploads / downloads            | `src/api/client.ts`, `src/api/transport/`, `src/api/__tests__/client.transportTimeoutsAndCancellation.test.ts`            | P1       | Automated timeouts & cancellation implemented; native device verification pending | Step 4B                | Automated fix verified (mocked); native physical-device verification pending |
| `API-002`     | API architecture | Non-idempotent mutation retry after `401`, missing backoff, `MOBILE_API_URL` download auth & handler-token gaps               | `src/api/client.ts:241-247, 340-346, 376, 425-432`, `src/api/__tests__/known-defects/client.knownDefects.defect.ts`       | P2       | Potential duplicate `POST` writes; failed auth downloads against `MOBILE_API_URL` | Step 4C & Step 4E      | Confirmed defect (test-reproduced)                                           |
| `API-003`     | API architecture | Unchecked `data as T`, upload/download HTML & empty-MIME bypass, `http://` URL passthrough, `..` filename, `legacy` FS        | `src/api/client.ts:2, 8, 18, 266, 331-338, 439, 478-485`, `src/api/__tests__/known-defects/client.knownDefects.defect.ts` | P2       | Malformed/HTML payload acceptance, cleartext URLs, `expo-file-system/legacy` debt | Step 4D & Step 4E      | Confirmed defect / Technical debt                                            |
| `AUTH-001`    | Authentication   | `AuthContext` `useMemo` omits `signIn` / `signOut` / `changeTemporaryPassword` callbacks                                      | `src/auth/AuthProvider.tsx:401-412`                                                                                       | P2       | Stale closures in consumers depending on auth action references                   | Step 5                 | Confirmed defect                                                             |
| `AUTH-002`    | Authentication   | `signIn` / `signOut` async cleanup leaves `hrmsServerTimeAnchorV1` and unguarded non-cancelable windows                       | `src/auth/AuthProvider.tsx:263-292, 338-399`, `src/location/serverTime.ts:6`                                              | P1       | Potential cross-account leftover anchor state; error-prone logout cleanup         | Step 5                 | Potential risk requiring investigation                                       |
| `AUTH-003`    | Authentication   | Uncentralized token threading across hooks (`accessToken` passed manually instead of client)                                  | `src/hooks/useAttendance.ts`, `src/hooks/useReimbursement.ts`                                                             | P2       | Token staleness across backgrounded requests and 56 Query lint errors             | Step 5 / Step 6        | Technical debt                                                               |
| `QUERY-001`   | TanStack Query   | Missing `companyId` / tenant scope in attendance, holiday, weekly-off, profile, and reimbursement keys                        | `src/hooks/useAttendance.ts:20,57,126,141`, `src/hooks/useHolidays.ts:10`, `src/hooks/useEmployeeProfile.ts:15`           | P1       | Cross-company cache collision for multi-company admin/switched accounts           | Step 6                 | Potential risk requiring investigation                                       |
| `QUERY-002`   | TanStack Query   | `56` `@tanstack/query/exhaustive-deps` errors (`accessToken` inside `queryFn`) + `5` rest-destructuring + `1` unstable-deps   | `.expo/eslint-baseline.json`, `src/hooks/leaveQueryOptions.ts`, `src/hooks/managerQueryOptions.ts`                        | P2       | Stale cache behavior and React Compiler / hook re-subscription issues             | Step 6                 | Technical debt                                                               |
| `QUERY-003`   | TanStack Query   | Unawaited `invalidateQueries` / `removeQueries` promises and overly broad invalidation prefixes                               | `src/hooks/useReimbursement.ts:69-189`, `src/hooks/useAttendance.ts:169-185`                                              | P2       | Unhandled promise rejections and redundant refetches across screens               | Step 6                 | Technical debt                                                               |
| `ATT-001`     | Attendance       | Non-cryptographic `generateClientEventId()` (`Date.now()` + `Math.random()`)                                                  | `src/location/attendanceQueue.ts:138-140`                                                                                 | P2       | Weak event ID entropy and collision risk for offline idempotency keys             | Step 7                 | Technical debt                                                               |
| `ATT-002`     | Attendance       | Unbounded 30s retry polling on transient sync errors without exponential backoff or max retry alert                           | `src/location/attendanceQueue.ts:346-356`, `src/location/useLocationSyncLifecycle.ts:127-140`                             | P2       | Repeated battery/network drain when server returns persistent 5xx errors          | Step 7                 | Technical debt                                                               |
| `ATT-003`     | Attendance       | Shared un-namespaced `hrmsServerTimeAnchorV1` key and iOS offline punch rejection                                             | `src/location/serverTime.ts:6,97`, `src/components/AttendanceHero.tsx:469-480`                                            | P1       | Account switch invalidates/shares anchor; iOS users blocked from offline punch    | Step 7 / Step 11       | Confirmed defect                                                             |
| `NOTIF-001`   | Notifications    | Push registration and listeners strictly gated to Android (`Platform.OS !== "android"`)                                       | `src/app/_layout.tsx:99`, `src/notifications/mobilePushRegistration.ts:92,130`                                            | P1       | Zero iOS push notification capability or APNs lifecycle handling                  | Step 8 / Step 11       | Confirmed defect                                                             |
| `NOTIF-002`   | Notifications    | Notification tap handler in `_layout.tsx` always routes to `/(tabs)` + unbounded `handledNotificationIds` `Set`               | `src/app/_layout.tsx:152,175`                                                                                             | P2       | Poor deep-linking UX on cold/background push taps; minor memory growth            | Step 8                 | Confirmed defect                                                             |
| `NOTIF-003`   | Notifications    | Broad `["notifications"]` invalidation on every Socket.IO `connect` and unbounded event history array                         | `src/notifications/useMobileNotifications.tsx:433-438, 495-507`                                                           | P2       | Unnecessary feed refetches on reconnects                                          | Step 8                 | Technical debt                                                               |
| `ARCH-001`    | Architecture     | Monolithic screen/logic files (`10` files over `1,100` lines; `approvals.tsx` at `2,453` lines)                               | `src/app/(tabs)/approvals.tsx`, `src/app/(tabs)/calendar.tsx`, `src/app/task-remark.tsx`                                  | P2       | High cognitive load, tight UI/API coupling, slow compile/review cycles            | Step 9                 | Technical debt                                                               |
| `ARCH-002`    | Architecture     | Direct `apiRequest` / business logic embedded in UI components rather than feature services/hooks                             | `src/components/AttendanceHero.tsx`, `src/app/request-account-data-deletion.tsx`                                          | P2       | Difficult unit testing and code reuse across screens                              | Step 9                 | Technical debt                                                               |
| `PERF-001`    | Performance      | `68` `react-hooks/refs`, `29` `set-state-in-effect`, `2` `purity`, `1` `immutability` errors blocking React Compiler          | `.expo/eslint-baseline.json`, `src/components/TaskReportDialog.tsx` (`28` errors)                                         | P2       | Degraded React Compiler auto-memoization and redundant render cascades            | Step 10                | Technical debt                                                               |
| `PERF-002`    | Performance      | `10.29 MB` (`9.82 MiB`) bundled `.ttf` fonts (`18` Inter + `19` icon fonts) + `878 KB` `login-logo.png`                       | `expo export` output (`metadata.json`), `src/app/_layout.tsx:346-353`                                                     | P2       | Inflated binary/export size (`16.28 MiB` export) and slower startup/asset unpack  | Step 10                | Technical debt                                                               |
| `PERF-003`    | Performance      | Long interactive lists rendered with `ScrollView` + `.map()` on large screens (`approvals`, `leave`, `reimbursement`)         | `src/app/(tabs)/approvals.tsx`, `src/app/(tabs)/leave.tsx`                                                                | P3       | Higher memory footprint when list item counts grow                                | Step 10                | Optional improvement                                                         |
| `ANDROID-001` | Android          | Pending manual verification of EAS upload certificate SHA-256 vs Google Play App Integrity                                    | `BUILD_AND_RELEASE_GUIDE.md` §4.2, `eas.json`                                                                             | P1       | Risk of Play Console upload rejection if remote upload key drifts                 | Pre-release            | Missing verification                                                         |
| `ANDROID-002` | Android          | Native `.aab` / `.apk` 16 KB ELF page-size alignment (`zipalign -c -P 16` / `llvm-readelf`) not yet run on built artifact     | `node_modules/expo-sqlite/android/build.gradle`, `BUILD_AND_RELEASE_GUIDE.md` §4.3                                        | P2       | Play Store 16 KB compatibility unverified on final compiled binary                | Step 11 / Step 14      | Missing verification                                                         |
| `IOS-001`     | iOS              | Zero macOS/Xcode/CocoaPods build, `ExpoSQLite` (`SQLCIPHER_CRYPTO_CC`), or physical iOS runtime verification                  | `BUILD_AND_RELEASE_GUIDE.md` §5.1, `eas.json`                                                                             | P1       | Unknown iOS build/runtime failures (Windows host limitation)                      | Step 11                | Missing verification                                                         |
| `IOS-002`     | iOS              | Android-only custom Expo modules (`hrms-monotonic-clock`, `hrms-download-manager`) excluded from iOS autolinking              | `modules/*/expo-module.config.json`, `npx expo-modules-autolinking resolve -p ios`                                        | P1       | Missing iOS trusted-clock parity and public download manager behavior             | Step 11                | Confirmed defect                                                             |
| `IOS-003`     | iOS              | Pending `ITSAppUsesNonExemptEncryption` export compliance assessment & `PrivacyInfo.xcprivacy` audit                          | `app.json:14`, `BUILD_AND_RELEASE_GUIDE.md` §5.1                                                                          | P1       | App Store Connect / TestFlight submission blocker for SQLCipher app               | Step 11 / Step 14      | Missing verification                                                         |
| `TEST-001`    | Testing          | Incomplete automated test coverage (`client.ts` API & transport regression suites added; auth/attendance/UI suites pending)   | `package.json`, `src/api/__tests__/`, `API_ARCHITECTURE_ASSESSMENT.md` §11                                                | P1       | Regression gaps remain outside API logic/client until Steps 4F–12                 | Step 4–12              | In progress (partial API setup)                                              |
| `TEST-002`    | Testing          | No CI pipeline enforcing `typecheck`, `lint`, `format:check`, `deps:check`, or test gates                                     | `DEVELOPMENT_STANDARDS.md` §12                                                                                            | P2       | Regressions can enter `optimization/enterprise-quality` undetected                | Step 12                | Technical debt                                                               |
| `BUILD-001`   | Build & release  | `eas.json` uses maintained `sdk-58` alias and `eas build` cloud execution has not been verified post-Step 3E                  | `eas.json`, `BUILD_AND_RELEASE_GUIDE.md` §1                                                                               | P2       | Cloud runner image shifts over time unless build logs are recorded per release    | Pre-release            | Missing verification                                                         |
| `BUILD-002`   | Build & release  | Ignored local `android/` directory holds stale `versionCode 5` / `1.0.0` vs `app.json` `versionCode 9` / `1.0.1`              | `android/app/build.gradle:95-96`, `app.json:6,19`                                                                         | P3       | Local Gradle builds produce wrong version until `expo prebuild --clean` is run    | Developer workflow     | Technical debt                                                               |
| `QUALITY-001` | Code quality     | `317` ESLint findings (`172` errors, `145` warnings) across `86` of `157` files (`eslint@9.39.5` unsupported-version warning) | `.expo/eslint-baseline.json`                                                                                              | P2       | `npm run lint` and `npm run check` fail until baseline findings are remediated    | Step 4–10              | Technical debt                                                               |
| `QUALITY-002` | Code quality     | `160` files fail `npm run format:check` (Prettier baseline)                                                                   | `npm run format:check`                                                                                                    | P3       | Diff noise and formatting inconsistency until phased remediation                  | Step 4–10              | Technical debt                                                               |
| `QUALITY-003` | Code quality     | `tsconfig.json` lacks `noUncheckedIndexedAccess`, `noUnusedLocals`, and `noUnusedParameters`                                  | `tsconfig.json`, `DEVELOPMENT_STANDARDS.md` §4                                                                            | P3       | Unchecked array/map indexing (`46` baseline diagnostics)                          | Step 9 / Step 10       | Optional improvement                                                         |

---

## Detailed Issue Records

### Security

#### `SEC-001` — Build-Time `plist@3.1.1` Security Advisory (`CVE-2026-124078` / `GHSA-rwwr-mcmf-whxp`)

- **Affected Files / Configuration:** `package-lock.json` (`@expo/config-plugins@58.0.14 -> xcode@4.0.0 -> simple-plist@1.3.1 -> plist@3.1.1`), `BUILD_AND_RELEASE_GUIDE.md` §6.2.
- **Classification:** Documented security exception.
- **Current Behavior:** `npm audit` and `npm audit --omit=dev` report 14 high-severity entries tracing to `plist@3.1.1` (`GHSA-rwwr-mcmf-whxp` / `CVE-2026-124078`). The original `9` npm audit findings present at Step 2 (`6676f1b`) were remediated to `0` in Step 3A (`e80242a`), and this `plist` advisory emerged subsequently. Follow-up `CVE-2026-148718` affects `plist` `5.0.1`–`5.1.1`, with `5.1.2` as the first version outside that range.
- **Expected Behavior:** Zero high/critical advisories in the dependency tree once upstream CJS-compatible packages (`simple-plist`, `xcode`, `@expo/config-plugins`) support a patched `plist`.
- **Evidence:** `npm audit --json`, `npm view plist simple-plist xcode @expo/config-plugins version` (`6.0.1`, `1.3.1`, `4.0.0`, `58.0.14`).
- **Business Impact:** Audit noise on CI/developer checks until upstream remediation ships.
- **Security Impact:** Build-time CLI tooling only (CWE-674 uncontrolled recursion on malicious binary/XML plist input); not bundled into Android, iOS, or Web runtime JS bundles.
- **Proposed Remediation:** Keep unforced; monitor upstream releases of `simple-plist`, `xcode`, and `@expo/config-plugins` and upgrade cleanly once compatible.
- **Dependencies:** Upstream Expo/Xcode/simple-plist maintainers.
- **Regression Risks:** Forcing `plist >= 5.0.0` via `overrides` risks `ERR_REQUIRE_ESM` or `<data>` `Uint8Array` vs `Buffer` breaks during `expo prebuild`.
- **Required Acceptance Tests:** `npm run audit:production` returning 0 vulnerabilities + isolated `expo prebuild --platform ios` plist parsing smoke test.
- **Responsible Role:** Mobile Release / Platform Engineering (`jemindevloper`).
- **Planned Phase:** Pre-release reassessment (deadline `2027-01-21` or next production release).

#### `SEC-002` — Unsanitized `console.warn` Diagnostic Output Across UI/Hooks

- **Affected Files / Configuration:** `src/components/HomeHeader.tsx:69`, `src/app/(tabs)/profile.tsx:209`, `src/notifications/useMobileNotifications.tsx:491`, `src/location/attendanceSync.ts:155,159`.
- **Classification:** Potential risk requiring investigation.
- **Current Behavior:** While `src/location/diagnosticLog.ts` implements regex/key redaction, multiple UI components log raw `photoUri` strings or error payloads directly via `console.warn` in production builds.
- **Expected Behavior:** Centralized safe logger stripping URIs, employee identifiers, and raw HTTP/socket payloads in production builds.
- **Evidence:** `studio_grep` across `src/` identified `HomeHeader.tsx:69` and `profile.tsx:209` logging `photoUri` and native error events.
- **Business Impact:** Low immediate disruption; compliance/audit hygiene issue.
- **Security Impact:** Potential leakage of internal API file URLs or employee profile endpoints into Android `logcat`.
- **Proposed Remediation:** Replace ad-hoc `console.*` calls with a gated/redacting logger utility.
- **Dependencies:** None.
- **Regression Risks:** Loss of local debugging visibility if `__DEV__` logging is suppressed carelessly.
- **Required Acceptance Tests:** Unit test asserting PII/URL/token redaction in logger helper; lint rule or check against raw `console.log`.
- **Responsible Role:** Mobile Security / Application Engineer.
- **Planned Phase:** Step 5 — Authentication and Security.

#### `SEC-003` — Cross-Session API Request Replay & Stale Session Callbacks After Logout or Account Switch

- **Affected Files / Configuration:** `src/api/client.ts:143-166` (`refreshAfterUnauthorized`), `src/api/client.ts:185-196` (`renewMobileAccessToken`), `src/api/client.ts:241-247` (`apiRequest`), `src/api/client.ts:340-346` (`apiUploadFile`), `src/api/client.ts:395-407` (`apiDownloadWithAuth`), `src/auth/AuthProvider.tsx`.
- **Classification:** Confirmed defect (reproduced by deterministic mocked tests in Step 4A).
- **Current Behavior:** `refreshAfterUnauthorized(failedToken)` compares `handlers.getAccessToken()` against `failedToken`. When Employee A's in-flight `apiRequest`, `apiUploadFile`, or `apiDownloadWithAuth` returns HTTP `401` after account switch to Employee B, `latestToken !== failedToken` returns Employee B's token and replays Employee A's request under Employee B's identity. Additionally, `refreshPromise` is not session-generation-scoped and `onSessionExpired()` can fire after account switch.
- **Expected Behavior:** Bind every authenticated request and refresh promise to an immutable session identity / session generation counter captured at request start; abort/reject stale-session `401` retries and session-expiration callbacks whenever the active session generation changes.
- **Evidence:** Direct code inspection (`src/api/client.ts:143-166`) and failing known-defect reproduction tests in `src/api/__tests__/known-defects/client.knownDefects.defect.ts` (`3` `[SEC-003]` tests).
- **Business Impact:** Cross-user action attribution or incorrect data access if account switch occurs during slow/stalled network requests.
- **Security Impact:** P1 cross-session identity confusion / request replay vulnerability on shared devices or multi-account switches.
- **Proposed Remediation:** Implement session-generation-bound request tracking and session-scoped single-flight refresh in `src/api/client.ts` (Step 4C) coordinated with `AuthProvider` session lifecycle guards (Step 5).
- **Dependencies:** `AUTH-002`, `API-002`.
- **Regression Risks:** Legitimate concurrent requests during normal token refresh must still share one refresh promise within the same session generation.
- **Required Acceptance Tests:** Existing `[SEC-003]` tests in `src/api/__tests__/known-defects/client.knownDefects.defect.ts` passing in Step 4C/5.
- **Responsible Role:** Mobile Security / API Architecture Engineer.
- **Planned Phase:** Step 4C & Step 5.

---

### API Architecture

#### `API-001` — Missing Default Request Timeouts & Cancellation Support in Centralized Client

- **Affected Files / Configuration:** `src/api/client.ts`, `src/api/auth.ts`, `src/api/accountDeletionRequests.ts`, `src/api/transport/` (`transportErrors.ts`, `requestDeadline.ts`, `fetchTransport.ts`), download consumers (`src/components/ChatImagePreview.tsx`, `src/components/ReimbursementReceiptPreview.tsx`, `src/app/task-remark.tsx`, `src/app/(tabs)/payout.tsx`).
- **Classification:** Partially remediated (automated mocked tests passing in Step 4B–4B.2; native physical-device verification pending).
- **Previous Behavior:** `apiRequest` forwarded `options.signal` only when explicitly provided and could stall while awaiting `refreshAfterUnauthorized`; `apiUploadFile`, `apiDownloadWithAuth`, and `apiDownloadFile` accepted no `AbortSignal` and applied no default timeout.
- **Current Behavior (Step 4B–4B.2):** Centralized timeout policy (`API_TIMEOUT_DEFAULTS`: `30,000 ms` JSON, `15,000 ms` auth/refresh, `120,000 ms` upload/download; `MAX_TIMEOUT_MS = 2_147_483_647 ms` integer cap) composed with optional caller `AbortSignal` via monotonic `createRequestDeadline` (`performance.now()`, timer-lag boundary checks, listener/timer cleanup, `raceWithAbort` on refresh and `onSessionExpired` callbacks, plus sync-throw protection in `getOrStartSharedRefresh()`). `executeFetchText` races `response.text()` and cancels unread streams; `src/api/auth.ts` specifies `15,000 ms` `authMs`; Web `apiUploadFile` aborts file-read & upload `fetch`; Native `apiUploadFile` uses `FileSystem.createUploadTask().cancelAsync()`; Native `apiDownloadWithAuth`/`apiDownloadFile` use `FileSystem.createDownloadResumable().cancelAsync()`, allocate collision-free operation-owned URIs (`<randomUUID>-<seq>-<name>`) checked with bounded `FileSystem.getInfoAsync` and in-process `reservedOperationUris` (eliminating `FileSystem.moveAsync` and destination locks completely), preserve intact HTTP `401` response files until refresh resolution, apply bounded JS waits around uninterruptible FS ops + non-blocking cleanup of both `operationUri` and late `result.uri` on post-abort completion, and align all download consumers to clean/use the returned `result.uri`.
- **Expected Behavior:** Deterministic bounded request/transfer timeouts and caller cancellation verified both in automated unit/mock suites and on real Android & iOS devices.
- **Evidence:** `114/114` passing `npm run test` (including `36` transport/timeout/cancellation/ownership tests + stateful `Map<string, string>` filesystem race/collision coverage and `3` promoted `[API-001]` tests in `src/api/__tests__/client.transportTimeoutsAndCancellation.test.ts`), plus `expo-file-system@58.0.18` `FileSystemLegacyModule.kt` / `.swift` native module source inspection confirming `cancelAsync()` invokes OkHttp `Call.cancel()` and iOS `URLSessionTask.cancel()`, while `getInfoAsync`/`deleteAsync`/`readAsStringAsync` are uninterruptible `AsyncFunction` calls.
- **Remaining Gap:** Physical-device verification of `createDownloadResumable().cancelAsync()`, `FileSystem.getInfoAsync()`, real Android OkHttp / iOS `URLSession` mid-transfer cancellation, real Android/iOS filesystem behavior, slow-network large-file behavior, and background upload/download behavior remains pending until Step 11; underlying uninterruptible `FileSystem` promises may briefly continue in background after caller timeout until bounded cleanup runs. Full removal of `expo-file-system/legacy` imports waits for Step 4E (`API-003`), and `SEC-003` session-generation isolation remains deferred to Step 4C.
- **Required Acceptance Tests:** Promoted `[API-001]` + Step 4B.1/4B.2 unit/mock tests passing in `npm run test` (satisfied) + Step 11 physical Android/iOS network cancellation and filesystem smoke tests.
- **Responsible Role:** Senior React Native Engineer.
- **Planned Phase:** Step 4B + Step 4B.1 (implemented; physical device verification in Step 11).

#### `API-002` — Unbounded Mutation Retry on `401` and Origin-Limited `apiDownloadWithAuth`

- **Affected Files / Configuration:** `src/api/client.ts:241-247, 340-346, 376, 425-432`, `src/api/attendance.ts:486`.
- **Classification:** Confirmed defect (reproduced by test).
- **Current Behavior:** `apiRequest` and `apiUploadFile` replay any `401` request (including non-idempotent `POST` attendance punches and multipart uploads) after token refresh; `apiDownloadWithAuth` attaches auth tokens only when `origin === BACKEND_API_URL` (excluding `MOBILE_API_URL`); `apiDownloadFile` checks caller `token` parameter instead of `mobileAuthHandlers.getAccessToken()`.
- **Expected Behavior:** Centralized token resolution across both `BACKEND_API_URL` and `MOBILE_API_URL`, safe idempotency/retry semantics (GET-only or verified idempotency), and backend confirmation of pre-handler `401` guarantees.
- **Evidence:** `src/api/client.ts` inspection, endpoint audit (`API_ARCHITECTURE_ASSESSMENT.md` §7), and `2` failing `[API-002]` tests in `src/api/__tests__/known-defects/client.knownDefects.defect.ts`.
- **Business Impact:** Duplicate transaction risk on replayed `POST` writes; failed auth downloads against `MOBILE_API_URL`.
- **Security Impact:** Token handling splits between `mobileAuthHandlers` and legacy `token` argument.
- **Proposed Remediation:** Restrict `401` auto-replay to safe idempotent operations (Step 4C) and unify strict trusted-origin auth across both API origins (Step 4E).
- **Dependencies:** `AUTH-003`, backend idempotency confirmation (`API_ARCHITECTURE_ASSESSMENT.md` §12).
- **Regression Risks:** Breaking third-party pre-signed CDN downloads if `Authorization` header is sent to external origins (must keep strict origin allowlist).
- **Required Acceptance Tests:** `[API-002]` tests in `client.knownDefects.defect.ts` passing in Steps 4C & 4E.
- **Responsible Role:** Senior React Native Engineer.
- **Planned Phase:** Step 4C & Step 4E.

#### `API-003` — Unchecked `data as T`, Response/File Validation Gaps & `expo-file-system/legacy` Coupling

- **Affected Files / Configuration:** `src/api/client.ts:2, 8, 18, 253-266, 297, 331-338, 361, 439, 478-485`, `src/api/reimbursement.ts:2`, `src/app/(tabs)/payout.tsx:5`, `src/app/task-remark.tsx:6`, `src/components/ChatImagePreview.tsx:3`, `src/utils/payslipPdf.ts:3`.
- **Classification:** Confirmed defect / Technical debt.
- **Current Behavior:** Parsed JSON responses use unchecked `data as T` casts; `apiUploadFile` silently accepts `200 OK` HTML responses; `apiDownloadFile` skips PDF MIME verification when `content-type` is empty and preserves `..` traversal sequences in filenames; `resolveBackendFileUrl`/`resolveMobileFileUrl` pass through cleartext `http://` URLs; `formatReadableErrorReason` exposes raw server/internal `Error` messages; and 6 files depend on `expo-file-system/legacy`.
- **Expected Behavior:** Boundary validation/type guards on critical payloads, HTML/MIME validation across all transports, HTTPS-only production file URLs, strict filename sanitization, normalized error model preserving `ApiError.status`, and modern `expo-file-system` APIs.
- **Evidence:** `src/api/client.ts` inspection, `API_ARCHITECTURE_ASSESSMENT.md` §§8–9, and `2` failing `[API-003]` tests in `src/api/__tests__/known-defects/client.knownDefects.defect.ts`.
- **Business Impact:** Silent crashes or unexpected HTML rendering; SDK deprecation debt.
- **Security Impact:** Unvalidated payloads, cleartext file URLs, and raw server messages surfaced in UI alerts/logs.
- **Proposed Remediation:** Normalize errors and boundary validation in Step 4D; harden file origin/MIME/filename validation and migrate `expo-file-system/legacy` in Step 4E.
- **Dependencies:** None.
- **Regression Risks:** File URI / multipart upload behavior differences between Android content URIs and iOS file URIs.
- **Required Acceptance Tests:** `[API-003]` tests in `client.knownDefects.defect.ts` passing in Steps 4D & 4E + Android/Web verification.
- **Responsible Role:** Senior React Native Engineer.
- **Planned Phase:** Step 4D & Step 4E.

---

### Authentication & Session

#### `AUTH-001` — Unstable Auth Action References in `AuthContext` `useMemo`

- **Affected Files / Configuration:** `src/auth/AuthProvider.tsx:263-412`.
- **Classification:** Confirmed defect.
- **Current Behavior:** `value = useMemo(..., [user, accessToken, isLoading, initialAccessCheckFinished])` excludes `signIn`, `signOut`, and `changeTemporaryPassword` (which are recreated each render and close over render-scoped `user`).
- **Expected Behavior:** Memoize auth actions with `useCallback` or store mutable state in refs so consumers receive stable, non-stale function references.
- **Evidence:** `src/auth/AuthProvider.tsx:401-412`.
- **Business Impact:** Consumers placing `signOut` in `useEffect` dependencies may either skip updates or trigger stale-closure behavior during logout.
- **Security Impact:** Stale `user` closure in `signOut` could clean up the wrong employee's `AsyncStorage` keys (`im-read-${employeeId}`, `im-archived-${employeeId}`) if invoked from an outdated callback.
- **Proposed Remediation:** Stabilize `signIn`, `signOut`, and `changeTemporaryPassword` via `useCallback` and ref-backed latest-user access.
- **Dependencies:** None.
- **Regression Risks:** Account switch / logout cleanup regressions.
- **Required Acceptance Tests:** AuthProvider integration tests covering rapid login -> logout -> login transitions across different employees.
- **Responsible Role:** Mobile Security / Auth Engineer.
- **Planned Phase:** Step 5 — Authentication and Security.

#### `AUTH-002` — Incomplete Logout Cleanup (`hrmsServerTimeAnchorV1`) & Async Race Window

- **Affected Files / Configuration:** `src/auth/AuthProvider.tsx:263-292, 338-399`, `src/location/serverTime.ts:6`.
- **Classification:** Potential risk requiring investigation.
- **Current Behavior:** `signOut()` clears SecureStore keys, `queryClient`, persisted SQLCipher query cache, and selected `AsyncStorage` notification/chat keys, but does **not** remove `SERVER_TIME_ANCHOR_KEY` (`hrmsServerTimeAnchorV1`). Additionally, `signIn` clears previous caches asynchronously after `loginApi` resolves.
- **Expected Behavior:** Clear all session-derived local anchors cleanly on logout/account switch and isolate async cache clearing so superseded sessions cannot write back.
- **Evidence:** Direct comparison of `AuthProvider.tsx:356-393` and `serverTime.ts:6, 97`.
- **Business Impact:** Minimal if `getTrustedPunchTime` rejects mismatched JWT `employeeId` claim, but leaves stale storage artifacts across users on shared devices.
- **Security Impact:** Defense-in-depth gap on shared-device account transitions.
- **Proposed Remediation:** Clear/scope `SERVER_TIME_ANCHOR_KEY` on logout/account change and verify session-generation guards around all async state commits.
- **Dependencies:** `ATT-003`.
- **Regression Risks:** Forcing unnecessary online server-time re-sync if cleared during non-logout token refresh (clear only on logout/account change).
- **Required Acceptance Tests:** Account-switch test verifying complete cleanup of persisted cache, notification keys, and server-time anchor.
- **Responsible Role:** Mobile Security / Auth Engineer.
- **Planned Phase:** Step 5 — Authentication and Security.

#### `AUTH-003` — Manual `accessToken` Parameter Threading Across Hooks & API Functions

- **Affected Files / Configuration:** `src/hooks/useAttendance.ts`, `src/hooks/useReimbursement.ts`, `src/hooks/leaveQueryOptions.ts`, `src/hooks/managerQueryOptions.ts`, and `~20` other hook/screen files.
- **Classification:** Technical debt.
- **Current Behavior:** Hooks read `accessToken` from `useAuth()` and pass it as a function argument to API helpers even though `apiRequest` already pulls the latest token from `mobileAuthHandlers.getAccessToken()`.
- **Expected Behavior:** Centralize credential injection inside `src/api/client.ts` (`apiRequest` / `apiDownloadFile`), keying hooks strictly on non-secret user/tenant identity.
- **Evidence:** `56` `@tanstack/query/exhaustive-deps` errors in `.expo/eslint-baseline.json` driven primarily by `accessToken` / `token` captured in `queryFn` closures.
- **Business Impact:** Higher boilerplate and recurring ESLint errors across query hooks.
- **Security Impact:** Increases risk of accidental token inclusion in `queryKey` if developers attempt quick lint fixes (explicitly prohibited by `DEVELOPMENT_STANDARDS.md` §7).
- **Proposed Remediation:** Refactor API helpers and query hooks to rely on centralized client auth handlers rather than raw token arguments.
- **Dependencies:** Step 4 (`API-002`) and Step 5 (`AUTH-001`).
- **Regression Risks:** Unauthenticated calls firing before `configureMobileAuth` or during `changeTemporaryPassword` (which uses a temporary token).
- **Required Acceptance Tests:** Integration tests covering authenticated API calls, temporary-password flow, and token refresh without passing `accessToken` to `queryFn`.
- **Responsible Role:** Senior React Native Engineer.
- **Planned Phase:** Step 5 / Step 6.

---

### TanStack Query

#### `QUERY-001` — Missing Tenant / Company Scoping in Several Query & Invalidation Keys

- **Affected Files / Configuration:** `src/hooks/useAttendance.ts:20, 57, 126, 141, 169-185`, `src/hooks/useHolidays.ts:10`, `src/hooks/useEmployeeProfile.ts:15`, `src/hooks/useReimbursement.ts:29, 44, 69`, `src/app/_layout.tsx:55-62`.
- **Classification:** Potential risk requiring investigation.
- **Current Behavior:** `useHolidays` keys on `["holidays", user?.id]`; attendance and reimbursement hooks key on `employeeId` without `companyID` / `activeCompanyID`; `persistedQueryKeys` in `_layout.tsx` sets `gcTime` on root prefixes (`["holidays"]`, etc.), and mutations invalidate broad prefixes (`["attendance", "today"]`, `["reimbursement", "list"]`).
- **Expected Behavior:** Standardized query key factory scoping every user/tenant query by `(companyId, userId, employeeId)` (never raw tokens) and targeting scoped invalidations.
- **Evidence:** Direct inspection of `src/hooks/*.ts` and `src/app/_layout.tsx`.
- **Business Impact:** Potential stale UI data when switching companies/accounts.
- **Security Impact:** Risk of cross-tenant cache visibility if an account switches active company without clearing `queryClient`.
- **Proposed Remediation:** Introduce a centralized query key factory in Step 6 incorporating `(companyId, userId, employeeId)` (and never secrets/tokens).
- **Dependencies:** `AUTH-003`.
- **Regression Risks:** Cache misses or missed invalidations if mutation `onSuccess` keys do not match query key factory prefixes.
- **Required Acceptance Tests:** Unit/integration tests verifying distinct cache entries across two `companyId`s and clean invalidation on mutations.
- **Responsible Role:** Senior React Native Engineer.
- **Planned Phase:** Step 6 — TanStack Query Optimization.

#### `QUERY-002` — ESLint TanStack Query Violations (`56` Exhaustive Deps, `5` Rest Destructuring, `3` Property Order, `1` Unstable Deps)

- **Affected Files / Configuration:** `.expo/eslint-baseline.json`, `src/hooks/leaveQueryOptions.ts`, `src/hooks/managerQueryOptions.ts`, `src/hooks/useTasks.ts`, `src/app/(tabs)/calendar.tsx`.
- **Classification:** Technical debt.
- **Current Behavior:** `65` total `@tanstack/query/*` ESLint findings exist in the baseline.
- **Expected Behavior:** Zero `@tanstack/query/*` lint errors/warnings using centralized auth and explicit non-secret query keys (never putting `accessToken` in `queryKey`).
- **Evidence:** `.expo/eslint-baseline.json` rule aggregation.
- **Business Impact:** Degraded cache predictability and React Compiler compatibility warnings (`no-rest-destructuring`, `no-unstable-deps`).
- **Security Impact:** Risk of developers adding tokens to `queryKey` if `DEVELOPMENT_STANDARDS.md` §7 is not followed during remediation.
- **Proposed Remediation:** Remove raw token args from `queryFn` (`AUTH-003`), add non-secret parameters to `queryKey`, destructure specific query fields, and fix `useInfiniteQuery` property order.
- **Dependencies:** `AUTH-003`, `QUERY-001`.
- **Regression Risks:** Infinite query pagination regressions when refactoring `leaveQueryOptions` / `managerQueryOptions`.
- **Required Acceptance Tests:** `npm run lint` passing all `@tanstack/query/*` rules + pagination hook unit tests.
- **Responsible Role:** Senior React Native Engineer.
- **Planned Phase:** Step 6 — TanStack Query Optimization.

#### `QUERY-003` — Unawaited Query Invalidations (`no-floating-promises`)

- **Affected Files / Configuration:** `src/hooks/useReimbursement.ts:69, 93-95, 108-109, 130-132, 149-151, 168-170, 187-189`, plus `5` additional sites (`12` total `@typescript-eslint/no-floating-promises` warnings).
- **Classification:** Technical debt.
- **Current Behavior:** `queryClient.invalidateQueries(...)` and `removeQueries(...)` are called without `await` or `void`.
- **Expected Behavior:** Either `await` invalidation when caller expects refreshed data before resolving mutation, or prefix intentional background refetches with `void` and `.catch(...)`.
- **Evidence:** `.expo/eslint-baseline.json` and `src/hooks/useReimbursement.ts`.
- **Business Impact:** Lists may temporarily show stale status right after mutation navigation resolves.
- **Security Impact:** None.
- **Proposed Remediation:** Standardize mutation `onSuccess` invalidation handling across all hooks.
- **Dependencies:** `QUERY-001`.
- **Regression Risks:** Slower UI feedback if slow background refetches are awaited inside `onSuccess` unnecessarily.
- **Required Acceptance Tests:** Mutation hook tests verifying list/detail invalidation timing.
- **Responsible Role:** Senior React Native Engineer.
- **Planned Phase:** Step 6 — TanStack Query Optimization.

---

### Offline Attendance

#### `ATT-001` — Weak `generateClientEventId()` PRNG in Offline Attendance Queue

- **Affected Files / Configuration:** `src/location/attendanceQueue.ts:138-140`.
- **Classification:** Technical debt.
- **Current Behavior:** Generates `clientEventId` via `${Date.now()}-${Math.random().toString(36).slice(2, 12)}`.
- **Expected Behavior:** Use `Crypto.randomUUID()` from `expo-crypto` (already installed and used in `mobilePushRegistration.ts`).
- **Evidence:** `src/location/attendanceQueue.ts:138-140`.
- **Business Impact:** Very low collision probability, but non-standard for financial/HR idempotency keys.
- **Security Impact:** Predictable client event IDs if inspected or replayed.
- **Proposed Remediation:** Replace with `Crypto.randomUUID()`.
- **Dependencies:** Verify backend `clientEventId` length/format limit accepts 36-char UUIDs.
- **Regression Risks:** Backend column length or regex validation rejecting UUID hyphens if strict.
- **Required Acceptance Tests:** Unit test for `saveAttendanceEvent` + backend compatibility check.
- **Responsible Role:** Senior React Native Engineer.
- **Planned Phase:** Step 7 — Offline Attendance Optimization.

#### `ATT-002` — Unbounded 30s Retry Loop Without Exponential Backoff on Transient Sync Errors

- **Affected Files / Configuration:** `src/location/attendanceQueue.ts:346-356`, `src/location/useLocationSyncLifecycle.ts:127-140`.
- **Classification:** Technical debt.
- **Current Behavior:** Transient errors increment `attempts` indefinitely while `useLocationSyncLifecycle` triggers `syncPendingAttendanceEvents` every 30s in the foreground.
- **Expected Behavior:** Apply bounded exponential backoff with jitter per queued event, surface clear UI warning after prolonged failure, and keep unsynchronized punches safely preserved.
- **Evidence:** `src/location/useLocationSyncLifecycle.ts:132` (`30000` ms interval) and `attendanceSync.ts:156-162`.
- **Business Impact:** Repeated failed HTTP calls and battery drain during prolonged backend downtime.
- **Security Impact:** None.
- **Proposed Remediation:** Add `nextRetryAt` / backoff calculation in queue metadata while preserving insertion-order FIFO for check-in -> check-out dependencies.
- **Dependencies:** `ATT-001`.
- **Regression Risks:** Delayed sync when connectivity recovers if backoff isn't reset on `NetInfo` reconnect transitions.
- **Required Acceptance Tests:** Unit tests covering backoff progression, `NetInfo` reconnect reset, and FIFO check-in/check-out ordering.
- **Responsible Role:** Senior React Native Engineer.
- **Planned Phase:** Step 7 — Offline Attendance Optimization.

#### `ATT-003` — Un-Namespaced `hrmsServerTimeAnchorV1` Storage & iOS Offline Punch Exclusion

- **Affected Files / Configuration:** `src/location/serverTime.ts:6, 97`, `src/location/useLocationSyncLifecycle.ts:73`, `src/components/AttendanceHero.tsx:469-480`.
- **Classification:** Confirmed defect.
- **Current Behavior:** `SERVER_TIME_ANCHOR_KEY` is stored globally in `AsyncStorage` without `employeeId` scoping (only checked inside `getTrustedPunchTime(employeeId)`), and iOS explicitly rejects offline punches because `HrmsMonotonicClock` (`getBootCount()`) is Android-only.
- **Expected Behavior:** Scope/clean server-time anchors cleanly per session/employee and evaluate/implement an iOS trusted-time & offline queue strategy (`sysctl` `kern.boottime` / Swift Expo module or documented online-only policy).
- **Evidence:** Direct inspection of `serverTime.ts`, `useLocationSyncLifecycle.ts:73`, and `AttendanceHero.tsx:469-480`.
- **Business Impact:** Account switching forces anchor errors; iOS field employees cannot check in/out without active internet.
- **Security Impact:** Trusted-time enforcement prevents client wall-clock spoofing on Android (`bootCount` + signed JWT `timeProof`), which currently has no iOS equivalent.
- **Proposed Remediation:** Scope anchor key/cleanup in Step 5/7 and implement Swift `HrmsMonotonicClock` + `useLocationSyncLifecycle` parity in Step 11 (if iOS offline attendance is required).
- **Dependencies:** `AUTH-002`, `IOS-002`.
- **Regression Risks:** Clock-spoofing risk if iOS uses JS `performance.now()` without native monotonic/boottime boot verification.
- **Required Acceptance Tests:** Unit tests for anchor isolation + reboot invalidation tests on Android and iOS.
- **Responsible Role:** Mobile Platform / Native Engineer.
- **Planned Phase:** Step 7 (Android) / Step 11 (iOS parity).

---

### Notifications

#### `NOTIF-001` — Push Token Registration & Listeners Strictly Gated to Android

- **Affected Files / Configuration:** `src/app/_layout.tsx:99`, `src/notifications/mobilePushRegistration.ts:92, 130`.
- **Classification:** Confirmed defect.
- **Current Behavior:** `if (Platform.OS !== "android") return;` disables notification channel setup, permission prompt, APNs device token retrieval, registration (`POST /push-notifications/mobile/register`), and logout deregistration on iOS.
- **Expected Behavior:** Cross-platform push support (`platform: "ios"` / APNs token registration and deregistration) once APNs keys/entitlements are provisioned, or explicit product sign-off if iOS push is deferred.
- **Evidence:** Direct inspection of `_layout.tsx:99` and `mobilePushRegistration.ts:92, 130`.
- **Business Impact:** iOS users receive zero remote push notifications when app is backgrounded/closed.
- **Security Impact:** None directly (missing deregistration isn't triggered since iOS never registers).
- **Proposed Remediation:** Extend `mobilePushRegistration.ts` with `Platform.OS` branching (`android` FCM vs `ios` APNs) and verify backend `/push-notifications/mobile/register` payload support.
- **Dependencies:** Apple Developer APNs key & iOS build environment (`IOS-001`).
- **Regression Risks:** Permission prompt timing regressions on iOS if triggered before auth completes.
- **Required Acceptance Tests:** iOS TestFlight push receipt, tap navigation, and logout deregistration tests.
- **Responsible Role:** Mobile Platform Engineer.
- **Planned Phase:** Step 8 / Step 11.

#### `NOTIF-002` — Cold/Tapped Notification Navigation Hardcoded to `/(tabs)` & Unbounded `handledNotificationIds`

- **Affected Files / Configuration:** `src/app/_layout.tsx:152, 175`.
- **Classification:** Confirmed defect.
- **Current Behavior:** Tapping any OS push notification navigates statically to `"/(tabs)"` instead of resolving deep links via `getNotificationTargetRoute` (like `useNotificationNavigation.ts`), and `handledNotificationIds` `Set` never prunes old IDs.
- **Expected Behavior:** Route tapped push notifications to the relevant screen (respecting auth, role, and company module permissions) and bound/LRU-cap processed notification IDs.
- **Evidence:** `_layout.tsx:152-186` vs `useNotificationNavigation.ts:47-63`.
- **Business Impact:** Users tapping task/leave/approval notifications land on the generic dashboard instead of the target item.
- **Security Impact:** Must verify module/tenant authorization before deep-linking (already modeled in `useNotificationNavigation.ts`).
- **Proposed Remediation:** Reuse shared notification route resolution safely inside `_layout.tsx` once auth & policy gates clear.
- **Dependencies:** `AUTH-001`.
- **Regression Risks:** Deep-link navigation before `Stack.Protected` guards settle on cold start.
- **Required Acceptance Tests:** Cold-start and background notification tap tests across permitted and denied modules.
- **Responsible Role:** Senior React Native Engineer.
- **Planned Phase:** Step 8 — Notification Optimization.

#### `NOTIF-003` — Broad `["notifications"]` Invalidation on Every Socket Reconnect

- **Affected Files / Configuration:** `src/notifications/useMobileNotifications.tsx:433-438, 495-507`.
- **Classification:** Technical debt.
- **Current Behavior:** `socket.on("connect")` triggers `queryClient.invalidateQueries({ queryKey: ["notifications"], refetchType: "all" })`, refetching all mounted and background notification queries on every transient socket reconnect.
- **Expected Behavior:** Scope invalidation to active company/user feed keys and debounce rapid reconnect bursts.
- **Evidence:** `src/notifications/useMobileNotifications.tsx:433-507`.
- **Business Impact:** Extra backend API load during flaky mobile network transitions.
- **Security Impact:** None.
- **Proposed Remediation:** Debounce connect-triggered invalidation and target `feedQueryKey` (`notificationTimelineKey(companyId, userId)`).
- **Dependencies:** `QUERY-001`.
- **Regression Risks:** Missed unread badge updates if feed invalidation is overly throttled.
- **Required Acceptance Tests:** Socket reconnect burst test verifying single debounced feed refresh.
- **Responsible Role:** Senior React Native Engineer.
- **Planned Phase:** Step 8 — Notification Optimization.

---

### Application Architecture

#### `ARCH-001` — Monolithic Screen & Logic Files (`>1,000` Lines)

- **Affected Files / Configuration:** `src/app/(tabs)/approvals.tsx` (2,453 lines), `src/app/(tabs)/calendar.tsx` (2,274), `src/app/task-remark.tsx` (2,069), `src/app/request-account-data-deletion.tsx` (1,990), `src/app/create-task.tsx` (1,539), `src/app/edit-reimbursement.tsx` (1,357), `src/components/AttendanceHero.tsx` (1,233), `src/app/(tabs)/manager-roster.tsx` (1,216), `src/app/new-reimbursement.tsx` (1,186), `src/api/userPoliciesLogic.ts` (1,105), `src/app/(tabs)/payout.tsx` (1,081), `src/app/(tabs)/tasks.tsx` (1,045).
- **Classification:** Technical debt.
- **Current Behavior:** 12 files exceed 1,000 lines (and 34 files exceed 500 lines), mixing modal state, API orchestration, date pickers, validation, and styles in single files.
- **Expected Behavior:** Feature-based modules (`src/features/<domain>/`) separating pure domain logic, custom hooks, sub-components, and route screens.
- **Evidence:** Line-count inventory across `src/` (`src/app/(tabs)/approvals.tsx` = 2,453 lines).
- **Business Impact:** Slower onboarding, higher merge-conflict rate, difficult targeted testing.
- **Security Impact:** Complex state machines increase risk of missed authorization/loading guards.
- **Proposed Remediation:** Incremental decomposition by feature domain (`approvals`, `calendar`, `tasks`, `attendance`, `reimbursement`) after API/Auth/Query/Attendance fixes stabilize.
- **Dependencies:** Steps 4–8.
- **Regression Risks:** UI layout/navigation regressions if decomposed without snapshot/component tests.
- **Required Acceptance Tests:** Typecheck, lint, route smoke checks, and extracted pure logic unit tests.
- **Responsible Role:** Software Architect / Senior React Native Engineer.
- **Planned Phase:** Step 9 — Application Architecture Modularization.

#### `ARCH-002` — Business Logic & Storage Calls Embedded Directly in Screen/Component Trees

- **Affected Files / Configuration:** `src/components/AttendanceHero.tsx`, `src/app/request-account-data-deletion.tsx`, `src/app/task-remark.tsx`, `src/components/TaskReportDialog.tsx`.
- **Classification:** Technical debt.
- **Current Behavior:** Components directly coordinate `NetInfo`, `SecureStore`/`AsyncStorage`, `FileSystem`, location permissions, and multi-step mutations inline.
- **Expected Behavior:** Extract testable hooks/controllers with pure business-logic helpers decoupled from React Native UI views.
- **Evidence:** Inspection of `AttendanceHero.tsx` (1,233 lines) and `TaskReportDialog.tsx` (`28` ESLint ref errors).
- **Business Impact:** Hard to unit-test business rules without mocking full Expo Router and React Native trees.
- **Security Impact:** Consent/policy checks duplicated across UI paths.
- **Proposed Remediation:** Extract domain hooks (`useAttendancePunchController`, `useAccountDeletionFlow`) alongside pure validators.
- **Dependencies:** `ARCH-001`.
- **Regression Risks:** Subtle timing shifts between modal visibility and async mutation state.
- **Required Acceptance Tests:** Hook/controller tests + E2E/component tests for attendance punch and consent flows.
- **Responsible Role:** Senior React Native Engineer.
- **Planned Phase:** Step 9 — Application Architecture Modularization.

---

### Performance

#### `PERF-001` — React Compiler & Hooks Anti-Patterns (`112` Lint Findings)

- **Affected Files / Configuration:** `.expo/eslint-baseline.json`, `src/components/TaskReportDialog.tsx` (`28` `react-hooks/refs` errors), `src/app/(tabs)/index.tsx` (`11` errors), `src/app/(tabs)/payout.tsx` (`7` errors), `src/components/HomeNavigationDrawer.tsx` (`7` errors).
- **Classification:** Technical debt.
- **Current Behavior:** `68` `react-hooks/refs` (reading/writing `ref.current` during render), `29` `react-hooks/set-state-in-effect`, `12` `react-hooks/exhaustive-deps`, `2` `react-hooks/purity`, and `1` `react-hooks/immutability` violations.
- **Expected Behavior:** Components comply with React Compiler rules so automatic memoization optimizes all views cleanly without skipped optimizations or double-render effects.
- **Evidence:** `.expo/eslint-baseline.json` generated via `eslint . --format json`.
- **Business Impact:** Unnecessary re-renders, effect cascades, and suboptimal responsiveness on mid-tier Android devices.
- **Security Impact:** None.
- **Proposed Remediation:** Refactor render-time ref reads/writes to state or event/effect handlers, replace derived `useEffect` state syncs with render-time derivation, and fix impure render calls.
- **Dependencies:** Steps 6–9 (avoid refactoring large files twice).
- **Regression Risks:** Modal animation/form state timing changes when moving `ref.current` reads.
- **Required Acceptance Tests:** `npm run lint` (0 React Compiler/Hooks errors) + interactive render tests on `TaskReportDialog`, `HomeNavigationDrawer`, and tabs.
- **Responsible Role:** Senior React Native Performance Engineer.
- **Planned Phase:** Step 10 — UI and Runtime Performance.

#### `PERF-002` — Heavy Font Asset Footprint (`10.29 MB`) & Unoptimized Login Image (`878 KB`)

- **Affected Files / Configuration:** `src/app/_layout.tsx:346-353`, `node_modules/@expo-google-fonts/inter`, `node_modules/@expo/vector-icons`, `assets/images/login-logo.png` (`878 KB`).
- **Classification:** Technical debt.
- **Current Behavior:** Production exports bundle all `18` Inter `.ttf` weights/italics (`6.22 MB` / `5.93 MiB`) and all `19` `@expo/vector-icons` `.ttf` icon packs (`4.08 MB` / `3.89 MiB`)—`10.29 MB` (`9.82 MiB`) out of `16.28 MiB` total native export size—plus `878 KB` `login-logo.png`, even though `_layout.tsx` loads only 6 Inter weights (`Regular`..`Black`) and the app uses a small subset of icon families.
- **Expected Behavior:** Import only the 6 used `@expo-google-fonts/inter/<weight>` subpaths (instead of the package root barrel that pulls all 18 files), audit/prune unused icon font families if feasible, and compress `login-logo.png`.
- **Evidence:** `expo export` `metadata.json` asset inventory (`37` `.ttf` files totaling `10,294,436` bytes across Android, iOS, and Web).
- **Business Impact:** Inflated APK/AAB/IPA/Web download size and cold-start asset unpacking time.
- **Security Impact:** None.
- **Proposed Remediation:** Switch `_layout.tsx` imports from `@expo-google-fonts/inter` root to specific weight subpath imports, verify vector icon families actually used (`grep`), and losslessly optimize `login-logo.png`.
- **Dependencies:** Step 3C/3F asset measurements as baseline.
- **Regression Risks:** Missing font weight/italic or missing glyph at runtime if an actively referenced font/icon pack is dropped.
- **Required Acceptance Tests:** Export asset inventory verification + visual smoke test across all tabs/icons/auth screens.
- **Responsible Role:** Senior React Native Performance Engineer.
- **Planned Phase:** Step 10 — UI and Runtime Performance.

#### `PERF-003` — Non-Virtualized `ScrollView` Lists on Data-Heavy Screens

- **Affected Files / Configuration:** `src/app/(tabs)/approvals.tsx`, `src/app/(tabs)/leave.tsx`, `src/app/(tabs)/reimbursement.tsx`, `src/app/(tabs)/loan.tsx`, `src/app/(tabs)/my-reportees.tsx`.
- **Classification:** Optional improvement.
- **Current Behavior:** While `attendance.tsx`, `tasks.tsx`, `payout.tsx`, `notifications.tsx`, and `my-team/[category].tsx` use `FlatList`, several history/approval screens render arrays inside `ScrollView`.
- **Expected Behavior:** Use `FlatList` (or `FlashList` if warranted in Step 10) for potentially unbounded employee/manager datasets.
- **Evidence:** `studio_grep` inventory of `ScrollView` vs `FlatList` usage across `src/app/`.
- **Business Impact:** Noticeable frame drops only for managers/tenants with large approval or request backlogs.
- **Security Impact:** None.
- **Proposed Remediation:** Convert unbounded list sections during Step 9/10 modularization.
- **Dependencies:** `ARCH-001`.
- **Regression Risks:** Nested `ScrollView` / keyboard-avoidance scroll conflicts.
- **Required Acceptance Tests:** Scroll performance benchmark with 100+ mock records.
- **Responsible Role:** Senior React Native Performance Engineer.
- **Planned Phase:** Step 10 — UI and Runtime Performance.

---

### Android

#### `ANDROID-001` — Pending Verification of EAS Upload Key vs Google Play Console App Integrity

- **Affected Files / Configuration:** `eas.json` (`credentialsSource: "remote"`), `BUILD_AND_RELEASE_GUIDE.md` §4.2.
- **Classification:** Missing verification.
- **Current Behavior:** Local inspection confirmed only `android/app/debug.keystore` exists locally and EAS manages remote Android credentials, but the EAS upload certificate SHA-256 fingerprint has not yet been manually compared against **Google Play Console -> App integrity -> App signing -> Upload key certificate**.
- **Expected Behavior:** Verified SHA-256 match recorded prior to cutting the next production `.aab` release.
- **Evidence:** Local keystore scan and `BUILD_AND_RELEASE_GUIDE.md` §4.2 audit.
- **Business Impact:** Google Play Console rejects `.aab` uploads if the upload certificate does not match; halting release prevents broken submission workflows.
- **Security Impact:** Ensures upload-key integrity and prevents accidental debug-signed release distribution.
- **Proposed Remediation:** Execute the read-only verification procedure in `BUILD_AND_RELEASE_GUIDE.md` §4.2.
- **Dependencies:** Read-only access to EAS Credentials UI/CLI and Google Play Console.
- **Regression Risks:** None (read-only verification).
- **Required Acceptance Tests:** Documented SHA-256 fingerprint match between EAS production keystore, Google Play Upload key certificate, and built `.aab` signature.
- **Responsible Role:** Release Manager / DevOps.
- **Planned Phase:** Pre-release gate (before next Android production upload).

#### `ANDROID-002` — Pending Binary 16 KB Page-Size Alignment Verification on Built `.aab`/`.apk`

- **Affected Files / Configuration:** `node_modules/expo-sqlite/android/build.gradle` (`-DANDROID_SUPPORT_FLEXIBLE_PAGE_SIZES=ON`), `android/gradle.properties` (`expo.useLegacyPackaging=false`), `BUILD_AND_RELEASE_GUIDE.md` §4.3.
- **Classification:** Missing verification.
- **Current Behavior:** Source Gradle/NDK (`27.1.12297006`) flags support 16 KB page sizes, but no compiled production `.aab`/`.apk` has yet been inspected with `llvm-readelf -l` or `zipalign -c -P 16`.
- **Expected Behavior:** Verified 16 KB ELF alignment across all `arm64-v8a`/`x86_64` `.so` libraries (including `libsqlcipher`/SQLite) in the release artifact.
- **Evidence:** `expo-sqlite/android/build.gradle` and `libs.versions.toml` inspection; no local `.aab`/`.apk` compiled during foundation phase.
- **Business Impact:** Google Play requires 16 KB page-size compatibility on target Android API 35+/36+ devices.
- **Security Impact:** None.
- **Proposed Remediation:** Inspect the next EAS `preview`/`production` binary using `llvm-readelf` and `zipalign -c -P 16`.
- **Dependencies:** Next EAS Android build artifact.
- **Regression Risks:** None (verification only).
- **Required Acceptance Tests:** Zero unaligned `LOAD` segments (`< 0x4000`) reported on release `.so` binaries.
- **Responsible Role:** Android Release Engineer.
- **Planned Phase:** Step 11 / Step 14.

---

### iOS

#### `IOS-001` — Unverified macOS / Xcode / CocoaPods / SQLCipher Runtime Build

- **Affected Files / Configuration:** `eas.json`, `app.json:10-16`, `node_modules/expo-sqlite/ios/ExpoSQLite.podspec`.
- **Classification:** Missing verification.
- **Current Behavior:** Because development runs on Windows (`win32-x64`), `expo prebuild --platform ios`, `pod install`, Xcode compilation, `SQLCIPHER_CRYPTO_CC` runtime encryption, and TestFlight/device testing have never been executed.
- **Expected Behavior:** Verified iOS archive build, SQLCipher encrypted read/write verification, and real-device/Simulator smoke test.
- **Evidence:** Windows host environment; `eas build:list --limit 5` shows only Android builds historically.
- **Business Impact:** Cannot ship an iOS build until verified on macOS/EAS iOS infrastructure.
- **Security Impact:** Encrypted local storage (`queryCachePersister.ts`, `expo-secure-store`) unverified on iOS runtime.
- **Proposed Remediation:** Run iOS prebuild + CocoaPods + Xcode build via macOS or EAS `preview`/`development` profile after addressing `IOS-002` and `IOS-003`.
- **Dependencies:** `IOS-002`, `IOS-003`, Apple Developer credentials.
- **Regression Risks:** CocoaPods / New Architecture / Swift bridging compile errors on first iOS build.
- **Required Acceptance Tests:** Clean EAS iOS build + SQLCipher open/query/persist verification on iOS Simulator/device.
- **Responsible Role:** Mobile iOS / Release Engineer.
- **Planned Phase:** Step 11 — Android and iOS Compatibility.

#### `IOS-002` — Android-Only Custom Modules (`hrms-monotonic-clock`, `hrms-download-manager`)

- **Affected Files / Configuration:** `modules/hrms-monotonic-clock/expo-module.config.json` (`"platforms": ["android"]`), `modules/hrms-download-manager/expo-module.config.json` (`"platforms": ["android"]`), `src/components/AttendanceHero.tsx:469-480`.
- **Classification:** Confirmed defect.
- **Current Behavior:** `npx expo-modules-autolinking resolve -p ios` omits both local modules. iOS falls back to online-only attendance (`ATT-003`) and `expo-sharing` for files.
- **Expected Behavior:** Either implement iOS Swift equivalents (e.g., `HrmsMonotonicClock` via Darwin `sysctl` `kern.boottime` / `ProcessInfo.systemUptime` + `Files`/Documents export) or formally scope iOS feature parity in product specs.
- **Evidence:** `expo-modules-autolinking resolve -p ios` output (36 packages vs 37+2 custom on Android) and `expo-module.config.json`.
- **Business Impact:** Feature disparity between Android and iOS employees (no offline attendance or direct file save on iOS).
- **Security Impact:** Trusted-clock integrity cannot rely on JS `performance.now()` fallback (`getBootCount()` returns `-1`).
- **Proposed Remediation:** Implement Swift Expo modules (`ios/` targets) or finalize platform-parity contract in Step 11.
- **Dependencies:** `IOS-001`, `ATT-003`.
- **Regression Risks:** Divergent boot-counter semantics across iOS reboots vs Android `Settings.Global.BOOT_COUNT`.
- **Required Acceptance Tests:** iOS autolinking resolves custom module(s) + native unit/device tests across device reboot.
- **Responsible Role:** Mobile Native Engineer (Swift / Kotlin).
- **Planned Phase:** Step 11 — Android and iOS Compatibility.

#### `IOS-003` — Pending Apple Encryption Export Compliance (`ITSAppUsesNonExemptEncryption`) & `PrivacyInfo.xcprivacy` Audit

- **Affected Files / Configuration:** `app.json:14` (`"ITSAppUsesNonExemptEncryption": false`), `BUILD_AND_RELEASE_GUIDE.md` §5.1.
- **Classification:** Missing verification.
- **Current Behavior:** `app.json` declares `ITSAppUsesNonExemptEncryption: false`, which is an Apple App Store export compliance declaration (not a security control), while the app uses SQLCipher (`useSQLCipher: true`). Additionally, no macOS Xcode archive audit of `PrivacyInfo.xcprivacy` manifests has been run.
- **Expected Behavior:** Formal legal/technical assessment of SQLCipher export classification and complete App Store Connect `PrivacyInfo.xcprivacy` required-reason API review prior to TestFlight/App Store distribution.
- **Evidence:** `app.json:14` and `expo-sqlite` SQLCipher configuration.
- **Business Impact:** App Store Connect compliance hold or rejection during review if misdeclared or missing privacy reasons.
- **Security Impact:** Regulatory/export compliance (distinct from runtime security).
- **Proposed Remediation:** Complete export compliance review and macOS Xcode privacy report inspection before iOS release; update `app.json` only after compliance sign-off.
- **Dependencies:** `IOS-001`.
- **Regression Risks:** None to runtime code; submission delay if omitted.
- **Required Acceptance Tests:** Signed-off Apple export compliance determination + clean Xcode Privacy Report validation.
- **Responsible Role:** Release Manager / Legal Compliance.
- **Planned Phase:** Step 11 / Step 14.

---

### Automated Testing

#### `TEST-001` — Incomplete Automated Test Suite & Framework Coverage

- **Affected Files / Configuration:** `package.json`, `tsconfig.test.json`, `src/__tests__/setup/`, `src/api/__tests__/`, `API_ARCHITECTURE_ASSESSMENT.md` §11 (`5` historical test files totaling `1,853` lines deleted before Step 2 `6676f1b`).
- **Classification:** Confirmed defect (partially addressed in Step 4A; remains open until full coverage).
- **Current Behavior:** Step 4A established a zero-vulnerability Node.js `v26.13.1` `node:test` harness (`@types/node` devDependency), restored the `3` API logic test files (`52` passing tests), and added `26` passing `client.ts` regression tests. Step 4B + Step 4B.1–4B.2 added `36` transport/timeout/cancellation/download-ownership regression tests (including `3` promoted `[API-001]` tests and stateful `Map<string, string>` filesystem race/collision tests) bringing `npm run test` to `114` passing tests across `32` suites, with `7` remaining failing known-defect tests (`SEC-003`, `API-002`, `API-003`) in `client.knownDefects.defect.ts`. However, UI component tests (`LiveClock.test.tsx`), `serverTime.test.ts`, auth/query integration tests, and offline attendance queue tests are not yet implemented.
- **Expected Behavior:** Automated test harness covering API, auth, TanStack Query, offline attendance, and UI components, with all known-defect tests resolved.
- **Evidence:** `npm run test` (`114/114` passing across `32` suites), `npm run test:known-defects` (`7` remaining failing reproductions across `3` suites), and `API_ARCHITECTURE_ASSESSMENT.md` §11.
- **Business Impact:** Regression risk persists in UI, auth, query, and offline attendance flows until Steps 4F–12.
- **Security Impact:** Auth, tenant isolation, and offline attendance tampering guards still require automated test coverage.
- **Proposed Remediation:** Resolve the remaining `7` API known-defect tests across Steps 4C–4F, restore `serverTime.test.ts` in Step 7, restore `LiveClock.test.tsx` / RNTL component tests in Steps 10–12 (evaluating `jest-expo` once upstream `jsdom`/`test-exclude` audit findings are clean), and enforce CI gates in Step 12.
- **Dependencies:** Steps 4B–11.
- **Regression Risks:** UI/RNTL runner setup requires clean Expo SDK 58 + React 19.3 compatibility without introducing npm audit vulnerabilities.
- **Required Acceptance Tests:** `npm run test` passing across API, auth, query, attendance, and component suites with `0` known-defect failures.
- **Responsible Role:** QA / Software Architect.
- **Planned Phase:** Incremental from Step 4A–11, completed in Step 12.

#### `TEST-002` — Missing Automated CI Quality & Security Gates

- **Affected Files / Configuration:** `.github/` (absent), `DEVELOPMENT_STANDARDS.md` §12.
- **Classification:** Technical debt.
- **Current Behavior:** `typecheck`, `lint`, `format:check`, `deps:check`, `expo-doctor`, and exports are run manually only.
- **Expected Behavior:** CI workflow gating PRs/merges on `typecheck`, `deps:check`, `expo-doctor`, tests, and (once remediated) `lint` and `format:check`.
- **Evidence:** Repository root inspection (no `.github/workflows/`).
- **Business Impact:** Manual effort required to prevent baseline regressions.
- **Security Impact:** Automated `npm audit --omit=dev` and secret checks not enforced on PRs.
- **Proposed Remediation:** Configure CI checks in Step 12 after Steps 4–10 resolve existing lint/test baselines.
- **Dependencies:** `TEST-001`, `QUALITY-001`.
- **Regression Risks:** Blocking developer PRs if enabled before existing lint/format baseline is cleaned.
- **Required Acceptance Tests:** Green CI workflow run on PR targeting `optimization/enterprise-quality`.
- **Responsible Role:** DevOps / Release Engineer.
- **Planned Phase:** Step 12 — Automated Testing and CI.

---

### Build & Release

#### `BUILD-001` — `eas.json` Uses `sdk-58` Image Alias & Cloud Builds Post-Step 3E Unexecuted

- **Affected Files / Configuration:** `eas.json`, `BUILD_AND_RELEASE_GUIDE.md` §1.
- **Classification:** Missing verification.
- **Current Behavior:** `eas.json` pins `node: "26.13.1"` and `image: "sdk-58"` across all profiles and passes `eas config`, but `sdk-58` is a maintained alias (not immutable) and no cloud build has been executed since Step 3E standardized `eas.json`.
- **Expected Behavior:** Record exact resolved image, Node.js, npm, JDK, NDK, Xcode, and CocoaPods versions from the EAS build log on the next preview/production cloud build.
- **Evidence:** `eas.json` and `BUILD_AND_RELEASE_GUIDE.md` §1.
- **Business Impact:** Minor drift risk across Expo runner maintenance updates if versions are not logged per release.
- **Security Impact:** None directly.
- **Proposed Remediation:** Capture resolved environment versions in release notes on every EAS cloud build.
- **Dependencies:** Next authorized EAS build.
- **Regression Risks:** None.
- **Required Acceptance Tests:** Successful `eas build` log archive verifying Node `26.13.1` and SDK 58 runner tooling.
- **Responsible Role:** Release Manager / DevOps.
- **Planned Phase:** Next authorized preview/production build.

#### `BUILD-002` — Ignored Local `android/` Directory Holds Stale Version (`1.0.0` / `5`)

- **Affected Files / Configuration:** `android/app/build.gradle:95-96` (`versionCode 5`, `versionName "1.0.0"`), `app.json:6, 19` (`version: "1.0.1"`, `versionCode: 9`).
- **Classification:** Technical debt.
- **Current Behavior:** Local gitignored `android/` reflects an earlier prebuild state; isolated clean prebuild confirmed `app.json` accurately generates `versionCode 9` / `versionName "1.0.1"`.
- **Expected Behavior:** Regenerate local `android/` cleanly when native config/version updates justify it before running local Gradle builds.
- **Evidence:** `android/app/build.gradle` vs isolated `expo prebuild --platform android` diff.
- **Business Impact:** Local APK builds from stale `android/` carry outdated version metadata.
- **Security Impact:** None (release builds run cleanly via EAS CNG).
- **Proposed Remediation:** Follow `BUILD_AND_RELEASE_GUIDE.md` §3.2 rules when running local native builds.
- **Dependencies:** None.
- **Regression Risks:** Accidental loss of untracked `android/local.properties` if `--clean` is run without checking.
- **Required Acceptance Tests:** Local Gradle build checks after controlled `expo prebuild --platform android --clean` when next needed.
- **Responsible Role:** Android Developer.
- **Planned Phase:** Developer workflow (as needed).

---

### Code Quality

#### `QUALITY-001` — `317` Baseline ESLint Findings (`172` Errors, `145` Warnings)

- **Affected Files / Configuration:** `.expo/eslint-baseline.json` (`86` of `157` files affected; top hotspots: `TaskReportDialog.tsx` `28`, `approvals.tsx` `17`, `index.tsx` `15`, `useReimbursement.ts` `14`, `userPoliciesLogic.ts` `11`, `calendar.tsx` `10`).
- **Classification:** Technical debt.
- **Current Behavior:** `68` `react-hooks/refs`, `66` `no-unsafe-type-assertion`, `56` `@tanstack/query/exhaustive-deps`, `29` `set-state-in-effect`, `18` `no-unnecessary-type-assertion`, `12` `react-hooks/exhaustive-deps`, `12` `no-floating-promises`, `11` `no-explicit-any`, plus `45` smaller findings. An unsupported-version warning was also observed for ESLint `9.39.5`.
- **Expected Behavior:** Zero ESLint errors and minimal/zero warnings so `npm run check` passes cleanly.
- **Evidence:** `.expo/eslint-baseline.json`.
- **Business Impact:** `npm run lint` and `npm run check` currently exit `1`, blocking strict automated lint gates.
- **Security Impact:** Includes unsafe type casts (`77` combined `any` / unsafe assertions) and floating promises.
- **Proposed Remediation:** Remediate progressively across Steps 4–10 alongside targeted domain refactorings (never via rule suppression).
- **Dependencies:** Steps 4–10.
- **Regression Risks:** Behavioral regressions if `set-state-in-effect` or `refs` fixes alter render timing without tests.
- **Required Acceptance Tests:** `npm run lint` exiting `0`.
- **Responsible Role:** Software Quality / Application Engineers.
- **Planned Phase:** Steps 4–10.

#### `QUALITY-002` — `160` Unformatted Files (`npm run format:check` Exit `1`)

- **Affected Files / Configuration:** `160` project files (`src/`, `tsconfig.json`, etc.).
- **Classification:** Technical debt.
- **Current Behavior:** Existing source files predate `.prettierrc.json` (Step 3D); Step 3D–3F and Step 4B/4B.2 API, transport, test, and documentation files are Prettier-compliant (untouched lines of large pre-existing `.tsx` UI consumer files keep their baseline formatting until Step 9/10).
- **Expected Behavior:** All tracked files formatted consistently via Prettier (`npm run format:check` exit `0`).
- **Evidence:** `npm run format:check` output.
- **Business Impact:** Noise in diffs if mixed with functional changes.
- **Security Impact:** None.
- **Proposed Remediation:** Format files as they are modified in Steps 4–10, or execute a dedicated formatting commit once functional refactors stabilize.
- **Dependencies:** None.
- **Regression Risks:** Git blame noise if applied indiscriminately mid-refactor.
- **Required Acceptance Tests:** `npm run format:check` exiting `0`.
- **Responsible Role:** Application Engineers.
- **Planned Phase:** Steps 4–10 (or dedicated cleanup commit).

#### `QUALITY-003` — Stricter TypeScript Compiler Options Deferred

- **Affected Files / Configuration:** `tsconfig.json`, `DEVELOPMENT_STANDARDS.md` §4.
- **Classification:** Optional improvement.
- **Current Behavior:** `"strict": true` passes with `0` errors, while `noUncheckedIndexedAccess`, `noUnusedLocals`, and `noUnusedParameters` remain disabled (`46` and `10` baseline diagnostics measured in Step 3D).
- **Expected Behavior:** Enable stricter compiler flags once existing code-quality and modularization phases complete.
- **Evidence:** `tsconfig.json` and `DEVELOPMENT_STANDARDS.md` §4.
- **Business Impact:** Occasional unchecked array indexing edge cases (`arr[0]` assumed non-undefined).
- **Security Impact:** None directly.
- **Proposed Remediation:** Enable progressively in `tsconfig.json` during Step 9/10 cleanup.
- **Dependencies:** `QUALITY-001`.
- **Regression Risks:** Minor type annotation churn across 46+ index accesses.
- **Required Acceptance Tests:** `npm run typecheck` exiting `0` with strict flags enabled.
- **Responsible Role:** TypeScript / Application Engineers.
- **Planned Phase:** Step 9 / Step 10.
