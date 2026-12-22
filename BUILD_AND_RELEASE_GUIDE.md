# EN-TimeHR Build and Release Guide

This guide defines the standardized, reproducible build, environment, signing, and release procedures for **EN-TimeHR** (`com.entimehr.app`, Expo SDK 58).

## 1. Standardized Toolchain & Build Infrastructure

| Component           | Standardized Target                                                                              | Configuration / Notes                                                                                                                              |
| ------------------- | ------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Node.js**         | `26.13.1` (Active LTS)                                                                           | [`.nvmrc`](.nvmrc), [`eas.json`](eas.json) (`build.*.node`), [`package.json`](package.json) (`engines.node: "^22.13.0 \|\| ^24.3.0 \|\| ^26.0.0"`) |
| **npm**             | `11.20.0` (`engines.npm: ">=10.9.0"`)                                                            | [`package.json`](package.json) (`packageManager: "npm@11.20.0"`), lockfile `package-lock.json` (`lockfileVersion: 3`)                              |
| **Expo SDK / RN**   | Expo `~58.1.4`, React Native `0.88.2`, React `19.3.0`                                            | [`package.json`](package.json)                                                                                                                     |
| **EAS CLI**         | `>= 28.2.0`                                                                                      | [`eas.json`](eas.json) (`cli.version`)                                                                                                             |
| **EAS Cloud Image** | `sdk-58` alias (currently `ubuntu-26.04-jdk-17-ndk-r27b-sdk-58` / `macos-tahoe-26.6-xcode-27.1`) | [`eas.json`](eas.json) (`build.*.android.image`, `build.*.ios.image`)                                                                              |
| **Android Native**  | JDK `17`, `compileSdk 37`, `targetSdk 36`, `minSdk 24`, NDK `27.1.12297006`, AGP `9.2.1`         | Generated via Expo Prebuild (CNG)                                                                                                                  |

> **Advisory Tool Metadata Note:** `packageManager` and `engines` in [`package.json`](package.json) are advisory metadata by default and do **not** automatically enforce the exact installed Node.js or npm version (for example, `engine-strict` defaults to `false` and Node.js 26 does not bundle Corepack). Verify active versions explicitly via `node -v` and `npm.cmd -v`.

> **EAS Image Alias & Verification Note:** `sdk-58` in [`eas.json`](eas.json) is a maintained Expo build image alias, **not** an immutable VM snapshot. Always record the actual resolved build image, Node.js, npm, JDK, NDK, Xcode, and CocoaPods versions from the EAS build log for every production release. Passing `eas.cmd config` validates only local profile/schema resolution and does **not** verify EAS cloud builds.

> **Windows PowerShell Note:** Always run `npm.cmd`, `npx.cmd`, and `eas.cmd` in Windows PowerShell rather than weakening PowerShell execution policies. On macOS/Linux, omit `.cmd`.

---

## 2. Development Setup

### 2.1 Clean Dependency Installation

Always use `npm ci` (not `npm install`) for clean local setups, CI, and release verification so exact `package-lock.json` resolutions are restored and `postinstall` (`patch-package`) applies [`patches/expo-location+58.0.24.patch`](patches/expo-location+58.0.24.patch):

```powershell
# Ensure Node.js matches .nvmrc (26.13.1) and npm matches packageManager (11.20.0)
node -v
npm.cmd -v

# Clean deterministic install + patch verification
npm.cmd ci
```

Expected `postinstall` output includes:

```text
patch-package 8.0.1
Applying patches...
expo-location@58.0.24 ✔
```

### 2.2 Environment Variables (`.env.example` -> `.env`)

Copy [`.env.example`](.env.example) to `.env` for local development (`.env` is excluded by [`.gitignore`](.gitignore)):

| Variable                      | Purpose                                                                   | Defined In                                              |
| ----------------------------- | ------------------------------------------------------------------------- | ------------------------------------------------------- |
| `EXPO_PUBLIC_API_MOBILE_URL`  | Base HTTPS URL for `/api/mobile/v1/(attendance\|profile\|auth)` endpoints | Local `.env`, EAS `preview` & `production` environments |
| `EXPO_PUBLIC_API_BACKEND_URL` | Base HTTPS URL for all other backend API routes and uploaded asset URLs   | Local `.env`, EAS `preview` & `production` environments |

**Critical Security Rules for Environment Variables:**

1. Any `EXPO_PUBLIC_*` variable is **inlined into client JavaScript bundles at build time** (`src/api/client.ts`). Never store secrets, signing passwords, SQLCipher keys, API private tokens, or service-account JSON in `.env` or `EXPO_PUBLIC_*` variables.
2. Production builds enforce `usesCleartextTraffic: false` (Android) and `NSAllowsArbitraryLoads: false` (iOS). Both URLs **must** use valid `https://` endpoints in production.
3. Cloud builds load `EXPO_PUBLIC_API_BACKEND_URL` and `EXPO_PUBLIC_API_MOBILE_URL` from the EAS environment specified by each profile (`preview` or `production`).

### 2.3 Pre-Build Quality & Health Gates

Run these checks before cutting any build or committing changes:

```powershell
npm.cmd run check
npm.cmd run deps:check
npx.cmd expo-doctor@latest
```

Verify static JS/Hermes production bundles locally without touching native directories:

```powershell
npx.cmd expo export --platform android --platform ios
npx.cmd expo export --platform web
```

---

## 3. Continuous Native Generation (CNG) & Versioning Policy

### 3.1 Why `android/` and `ios/` Are Excluded From Git

- [`.gitignore`](.gitignore) excludes `/android` and `/ios`. Native projects are generated reproducibly by Expo Prebuild from [`app.json`](app.json), Expo config plugins, [`modules/`](modules/), [`patches/`](patches/), and [`google-services.json`](google-services.json).
- Custom native code belongs **only** inside [`modules/hrms-download-manager`](modules/hrms-download-manager) and [`modules/hrms-monotonic-clock`](modules/hrms-monotonic-clock) or Expo config plugins—never as unrecorded manual edits inside `android/` or `ios/`.
- Verify autolinking anytime native modules change:

```powershell
npx.cmd expo-modules-autolinking resolve -p android
```

### 3.2 Native Project Regeneration Rules

- Do **not** run `expo prebuild --clean` before every local Gradle build.
- Execute clean regeneration (`npx.cmd expo prebuild --platform <platform> --clean`) **only** when relevant native configuration or dependency changes justify it (such as changes to [`app.json`](app.json) native fields, permissions, versions, Expo config plugins, [`modules/`](modules/), or native package upgrades).
- **Pre-Regeneration Checklist:** Before running any clean regeneration, verify that:
  1. All required native modifications are captured reproducibly in [`app.json`](app.json), config plugins, [`modules/`](modules/), or [`patches/`](patches/).
  2. Any necessary local untracked files (such as `android/local.properties` or local development configs) are backed up or safely preserved.

### 3.3 Versioning Strategy (`eas.json` & `app.json`)

[`eas.json`](eas.json) uses `"appVersionSource": "local"`, making [`app.json`](app.json) the authoritative version source:

| Profile       | Distribution | Environment  | `autoIncrement` | Notes                                                                                        |
| ------------- | ------------ | ------------ | --------------- | -------------------------------------------------------------------------------------------- |
| `development` | `internal`   | `preview`    | `false`         | Expo Dev Client build                                                                        |
| `preview`     | `internal`   | `preview`    | `true`          | Builds internal APK; increments local `versionCode` in [`app.json`](app.json) on EAS run     |
| `production`  | `store`      | `production` | `false`         | Explicit manual version control; prevents unintended `app.json` mutation during store builds |

**Mandatory Checks Before Every Production Build:**

1. **Android `versionCode`:** Verify the highest `versionCode` already uploaded across **all** Google Play Console tracks (Internal testing, Closed testing, Open testing, and Production), and assign a new production `versionCode` strictly higher than that value.
2. **Marketing `versionName`:** Verify `expo.version` (`versionName`) in [`app.json`](app.json) matches the intended marketing release.
3. **iOS `buildNumber`:** Verify the highest `buildNumber` previously uploaded to App Store Connect, and explicitly manage `expo.ios.buildNumber` in [`app.json`](app.json) (mandatory because `production.autoIncrement` is `false`).
4. **No Reuse:** Never reuse a `versionCode` or `buildNumber` that was already uploaded to Google Play or App Store Connect—and never discard a local version increment if the associated build has already been uploaded to an app store.
5. **Post-Build Verification:** Verify the effective version name and version/build code inside the generated release artifact (`.aab` / `.ipa`) before uploading.

---

## 4. Android Build, Signing & Verification Procedures

### 4.1 EAS Cloud Builds (Recommended)

1. **Inspect EAS authentication and local profile resolution (read-only):**

   ```powershell
   eas.cmd whoami
   eas.cmd config -p android --profile preview
   eas.cmd config -p android --profile production
   ```

2. **Development Client (internal testing with dev menu):**

   ```powershell
   eas.cmd build --platform android --profile development
   ```

3. **Preview APK (internal QA distribution):**

   ```powershell
   eas.cmd build --platform android --profile preview
   ```

   - Uses `environment: "preview"` and `buildType: "apk"`.
   - Note: `autoIncrement: true` increments local [`app.json`](app.json) `versionCode` under `appVersionSource: "local"`. Commit version updates when builds are distributed/archived; never discard an increment corresponding to an uploaded build.

4. **Production AAB (Google Play Store release):**

   ```powershell
   eas.cmd build --platform android --profile production
   ```

   - Builds an Android App Bundle (`.aab`) with `environment: "production"`, `enableMinifyInReleaseBuilds: true` (R8), `usesCleartextTraffic: false`, and `expo.sqlite.useSQLCipher: true`.
   - Uses `credentialsSource: "remote"` (EAS-managed Android upload keystore).
   - Record the resolved EAS build image, Node.js, npm, JDK, and NDK versions from the EAS build log in the release record.

### 4.2 Production Signing Verification Procedure (Pending)

> **Current Status: PENDING.** Production Android upload-key fingerprint parity against Google Play Console has **not** yet been verified and must be completed manually before the next production release.

Follow this read-only manual procedure before uploading any production `.aab` to Google Play:

1. **Inspect EAS Android Credentials (Read-Only):**
   - Run `eas.cmd credentials -p android`, select the `production` build profile, and view the active Android Keystore metadata **without** generating, downloading, replacing, or rotating any keystore.
2. **Record the EAS Upload Certificate Fingerprint:**
   - Copy the **SHA-256 fingerprint** of the active EAS upload keystore certificate.
3. **Inspect Google Play App Integrity:**
   - Open **Google Play Console -> App integrity -> App signing**.
   - Distinguish between the two certificates shown:
     - **App signing key certificate:** Held and rotated by Google Play to re-sign APKs delivered to end users.
     - **Upload key certificate:** Registered with Google Play to authenticate `.aab` uploads signed by EAS Build.
4. **Compare Upload Fingerprints:**
   - Compare the EAS upload certificate **SHA-256 fingerprint** directly against Google Play's registered **Upload key certificate** SHA-256 fingerprint.
   - **Stop release preparation immediately** if the fingerprints do not match; do not rotate or replace keys without formal release-engineering authorization.
5. **Verify the Built Production Artifact:**
   - Before uploading the downloaded `.aab`, inspect its embedded signature (for example, `keytool -printcert -jarfile <app-release.aab>` or `jarsigner -verify -verbose -certs <app-release.aab>`) and confirm the SHA-256 fingerprint matches the registered upload certificate (and never matches `debug.keystore`).

### 4.3 Local Android Development & Debug Signing Guardrails

- Local debug/dev builds:

  ```powershell
  # Run `npx.cmd expo prebuild --platform android --clean` ONLY if native config/dependencies changed
  npx.cmd expo run:android
  ```

- **Debug Keystore Guardrail:** Expo prebuild initializes `android/app/build.gradle` with `buildTypes.release.signingConfig signingConfigs.debug` (`android/app/debug.keystore`, alias `androiddebugkey`, SHA-256 `FA:C6:17:45:DC:09:03:78:6F:B9:ED:E6:2A:96:2B:39:9F:73:48:F0:BB:6F:89:9B:83:32:66:75:91:03:3B:9C`).
  - **Never** distribute or upload a release APK/AAB signed with `debug.keystore`.
  - Never commit `.jks`, `.keystore` (other than standard `debug.keystore` excluded from release), `credentials.json`, or Firebase Admin SDK service accounts into Git.
  - Keep [`google-services.json`](google-services.json) tracked cleanly for Firebase client routing config (non-secret; never confuse with private service accounts).

### 4.4 Google Play 16 KB Page-Size Alignment Verification

Expo SDK 58 / React Native `0.88.2` configures NDK `27.1.12297006`, `expo-sqlite` CMake `-DANDROID_SUPPORT_FLEXIBLE_PAGE_SIZES=ON`, and `expo.useLegacyPackaging=false` (uncompressed JNI libraries). Before submitting a production AAB/APK to Google Play:

1. Verify ELF `LOAD` segment alignment (`>= 0x4000` / 16384 bytes) on `arm64-v8a` and `x86_64` `.so` libraries extracted from the built artifact using NDK `llvm-readelf -l <lib>.so` or Android Studio APK Analyzer.
2. Verify APK zip alignment (for distributed APKs) using Android SDK `build-tools`: `zipalign -c -P 16 -v 4 <app-release.apk>`.

---

## 5. iOS Build Procedures, Encryption Compliance & Platform Gaps

### 5.1 Current iOS Readiness Status (Pending Verification)

Local development runs on Windows (`win32-x64`), so **no macOS Xcode build, CocoaPods install, Simulator test, or physical iOS TestFlight verification has been executed**. Before any iOS TestFlight or App Store release:

1. **Android-Only Custom Native Modules ([`modules/`](modules/)):**
   - [`modules/hrms-monotonic-clock`](modules/hrms-monotonic-clock) (`platforms: ["android"]`): On iOS, `getBootCount()` falls back to `-1` and `getMonotonicTimeMs()` falls back to JS `performance.now()` / `Date.now()` (`src/location/monotonicClock.ts`).
   - [`modules/hrms-download-manager`](modules/hrms-download-manager) (`platforms: ["android"]`): `saveFileToPublicDownloads` is Android-only; iOS receipt/payslip exports rely on `expo-sharing` share sheets (`src/utils/payslipPdf.ts`, `src/components/ReimbursementReceiptPreview.tsx`).
2. **Android-Gated Background Sync & Push Registration:**
   - `src/location/useLocationSyncLifecycle.ts` skips background location synchronization when `Platform.OS !== "android"`.
   - `src/notifications/mobilePushRegistration.ts` and `src/app/_layout.tsx` gate push token registration to `Platform.OS === "android"`. APNs credentials/entitlements (`expo-notifications`) have not been provisioned or tested on iOS.
   - `src/components/AttendanceHero.tsx` uses Android-specific trusted-time/location flows that diverge on iOS.
3. **Unverified iOS SQLCipher & Privacy Manifest (`PrivacyInfo.xcprivacy`):**
   - `expo-sqlite` (`useSQLCipher: true`) compiles vendored SQLCipher with `-DSQLCIPHER_CRYPTO_CC` (CommonCrypto) via CocoaPods (`ExpoSQLite.podspec`), which has not been runtime-tested on iOS.
   - Audit all `PrivacyInfo.xcprivacy` manifests (including required-reason APIs) in a macOS/Xcode archive build before App Store Connect submission.
4. **Apple Export Compliance Assessment (Pending iOS Release Requirement):**
   - `ITSAppUsesNonExemptEncryption` in [`app.json`](app.json) is an **Apple App Store export compliance declaration**, **not** a security control.
   - Because EN-TimeHR uses SQLCipher (`useSQLCipher: true`) in addition to standard HTTPS/TLS transport, the appropriate `ITSAppUsesNonExemptEncryption` declaration (and any required Apple/regulatory encryption documentation) **must** be formally assessed before TestFlight or App Store distribution.
   - Its existing value (`false` in [`app.json`](app.json)) is intentionally left unmodified during this build-standardization phase and remains a **pending iOS release requirement**.

### 5.2 iOS Build Commands (EAS Cloud or macOS)

1. **Inspect effective local iOS profile resolution:**

   ```powershell
   eas.cmd config -p ios --profile production
   ```

2. **EAS Cloud iOS Builds (`sdk-58` alias -> currently `macos-tahoe-26.6-xcode-27.1`):**

   ```powershell
   eas.cmd build --platform ios --profile development
   eas.cmd build --platform ios --profile preview
   eas.cmd build --platform ios --profile production
   ```

   - Requires Apple Developer Program membership, Bundle ID `com.entimehr.app`, EAS-managed Apple Distribution Certificate + Provisioning Profile (`credentialsSource: "remote"`), explicit `ios.buildNumber` management in [`app.json`](app.json), and APNs key if iOS push notifications are enabled.
   - Record the resolved macOS, Xcode, CocoaPods, Node.js, and npm versions from the EAS build log for every production release.

---

## 6. Release Security Checklist & Documented Exceptions

### 6.1 Pre-Release Security & Compliance Verification

- [ ] `git status --short` is clean; no `.env`, keystores, or credentials files are staged or tracked.
- [ ] `npm.cmd run check`, `npm.cmd run deps:check`, and `npx.cmd expo-doctor@latest` pass.
- [ ] `npx.cmd expo export --platform android --platform ios` and `npx.cmd expo export --platform web` succeed cleanly.
- [ ] [`app.json`](app.json) preserves security controls: `usesCleartextTraffic: false`, `enableMinifyInReleaseBuilds: true`, `NSAllowsArbitraryLoads: false`, `useSQLCipher: true`, and least-privilege `permissions` / `blockedPermissions`.
- [ ] Production environment variables (`EXPO_PUBLIC_API_BACKEND_URL`, `EXPO_PUBLIC_API_MOBILE_URL`) point to HTTPS production endpoints and contain zero secrets.
- [ ] Mandatory version checks completed (highest uploaded Android `versionCode` across all Play tracks, `versionName`, iOS `buildNumber`, and effective version verification in generated artifacts).
- [ ] **Pending:** Android production signing verification completed (EAS upload certificate SHA-256 matches Google Play App Integrity **Upload key certificate**, and `.aab` signature verified before upload).
- [ ] **Pending (iOS):** `ITSAppUsesNonExemptEncryption` export compliance assessment completed for SQLCipher prior to TestFlight / App Store distribution.

### 6.2 Documented Security Exception: `plist` Advisory (`CVE-2026-124078` / `GHSA-rwwr-mcmf-whxp`)

| Field                     | Detail                                                                                                                                                                                                                                                                                                                                                                                         |
| ------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Package & Chain**       | `plist@3.1.1` via `@expo/config-plugins@58.0.14` -> `xcode@4.0.0` -> `simple-plist@1.3.1` -> `plist@3.1.1` (14 `npm audit` findings)                                                                                                                                                                                                                                                           |
| **Advisories**            | `CVE-2026-124078` (`GHSA-rwwr-mcmf-whxp`) affects the currently installed `plist@3.1.1`. Follow-up `CVE-2026-148718` affects `plist` versions `5.0.1` through `5.1.1`; version `5.1.2` is the first version outside that follow-up range.                                                                                                                                                      |
| **Why Not Overridden**    | `plist >= 5.0.0` transitions to ESM and changes `<data>` parsing return types (`Uint8Array` vs `Buffer`). Compatibility with existing parent packages (`simple-plist@1.3.1`, `xcode@4.0.0`, `@expo/config-plugins@58.0.14`) remains unverified/incompatible for CommonJS callers, and those parent packages remain at their latest published versions. Do **not** force a dependency override. |
| **Actual Exposure**       | **Build-time CLI tooling only.** `plist` is never bundled into Android, iOS, or Web runtime JS bundles; it runs only during `expo prebuild` / EAS config-plugin execution on trusted local/generated `.plist` files.                                                                                                                                                                           |
| **Responsible Owner**     | EN-TimeHR Mobile Release / Platform Engineering (`jemindevloper`)                                                                                                                                                                                                                                                                                                                              |
| **Mitigation**            | Never process untrusted external `.plist` XML with Expo CLI or prebuild tooling.                                                                                                                                                                                                                                                                                                               |
| **Review Deadline**       | `2027-01-21` (30 days) or prior to the next production release, whichever occurs first.                                                                                                                                                                                                                                                                                                        |
| **Pre-Release Reassess.** | Mandatory before every release: run `npm view simple-plist version`, `npm view xcode version`, and `npm view @expo/config-plugins version` and upgrade once a compatible upstream fix is released.                                                                                                                                                                                             |

---

## 7. Troubleshooting

| Symptom                                                                    | Root Cause                                                                       | Resolution                                                                                                                                          |
| -------------------------------------------------------------------------- | -------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| `eas : ... cannot be loaded because running scripts is disabled`           | PowerShell blocks `.ps1` shims under default execution policy                    | Use `eas.cmd`, `npm.cmd`, and `npx.cmd` instead of bare commands.                                                                                   |
| Local `android/app/build.gradle` shows stale `versionCode` / `versionName` | Ignored `android/` directory was generated before [`app.json`](app.json) changed | Preserve local untracked files if needed, verify reproducibility, then run `npx.cmd expo prebuild --platform android --clean`.                      |
| `patch-package` fails applying `expo-location+58.0.24.patch`               | Wrong `expo-location` version or CRLF line endings introduced in `.patch`        | Restore clean `package-lock.json` and patch (LF enforced in `.gitattributes`), then run `npm.cmd ci`.                                               |
| Runtime error `EXPO_PUBLIC_API_* is not configured`                        | Missing `.env` locally or missing EAS environment variables                      | Copy [`.env.example`](.env.example) to `.env` locally, or verify EAS `preview` / `production` env vars.                                             |
| `eas build --profile preview` modifies [`app.json`](app.json) locally      | `cli.appVersionSource: "local"` + `preview.autoIncrement: true`                  | Commit the updated [`app.json`](app.json) version bump whenever the associated build is uploaded/shared; never discard uploaded version increments. |
