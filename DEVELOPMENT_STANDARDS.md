# EN-TimeHR Engineering & Development Standards

This document defines the baseline engineering, code quality, formatting, security, and release standards for **EN-TimeHR** (`C:\HRMS`).

## 1. Development Environment Requirements

- **Node.js:** `26.13.1` Active LTS (pinned in [`.nvmrc`](.nvmrc) and [`eas.json`](eas.json); [`package.json`](package.json) `engines.node`: `^22.13.0 || ^24.3.0 || ^26.0.0`)
- **npm:** `11.20.0` (`packageManager: "npm@11.20.0"`, `engines.npm: ">=10.9.0"`; always use `npm.cmd` and `npx.cmd` in Windows PowerShell without weakening execution policies). Note that `packageManager` and `engines` are advisory metadata by default and do not automatically enforce exact installed tool versions.
- **Framework Stack:** Expo SDK `~58.1.4`, React Native `0.88.2` (New Architecture + Hermes), React `19.3.0`, React Compiler (`experiments.reactCompiler: true`), Expo Router `~58.1.1`
- **Language:** TypeScript `~6.0.3` (`strict: true`)
- **State & Persistence:** TanStack Query v5, `expo-sqlite` (`useSQLCipher: true`), `expo-secure-store`
- **EAS CLI:** `>= 28.2.0` (configured in [`eas.json`](eas.json))
- **Environment Template & Release Docs:** [`.env.example`](.env.example), [`BUILD_AND_RELEASE_GUIDE.md`](BUILD_AND_RELEASE_GUIDE.md)

## 2. Git Branch & Commit Conventions

- Work on dedicated feature or optimization branches (e.g., `optimization/enterprise-quality`); never commit directly to protected release branches.
- Keep commits atomic, scoped to one logical change, and descriptive (e.g., `chore: ...`, `fix: ...`, `feat: ...`, `refactor: ...`).
- Line endings are standardized via `.gitattributes` (LF in index and working tree for source/config/native/patch files; CRLF only for `.bat`/`.cmd` scripts; binary files marked `binary`). Do not run repository-wide line-ending normalizations without an approved dedicated task.
- Never commit generated native build directories (`android/`, `ios/`, `.expo/`, `dist/`, `web-build/`) or local diagnostic backups.

## 3. Dependency Installation Standards

- Install or update Expo-related packages using `npx expo install <package>` (on Windows: `npx.cmd expo install <package>`) so versions align with Expo SDK 58's bundled native modules.
- Use `npm ci` (`npm.cmd ci`) for clean installs on developer machines and CI so `package-lock.json` is respected verbatim and `patch-package` runs deterministically.
- Commit both `package.json` and `package-lock.json` together whenever dependencies change.
- Validate SDK compatibility after every change with `npm run deps:check` (`expo install --check`) and `npx expo-doctor@latest`.
- Never downgrade TypeScript (`~6.0.3`) or Expo SDK (`~58.1.4`) to work around third-party tooling incompatibilities.

## 4. TypeScript Conventions

- `tsconfig.json` extends `expo/tsconfig.base` with `"strict": true` (`noImplicitAny`, `strictNullChecks`, `useUnknownInCatchVariables`, etc.).
- Avoid `any` (`@typescript-eslint/no-explicit-any`); use `unknown` and explicit runtime type guards instead.
- Avoid unsafe or redundant type assertions (`@typescript-eslint/no-unsafe-type-assertion`, `@typescript-eslint/no-unnecessary-type-assertion`). Validate external API payloads at boundaries rather than casting.
- Do not use `@ts-ignore` or `@ts-nocheck`. If a suppression is genuinely unavoidable, use `@ts-expect-error` with an inline explanation (`@typescript-eslint/ban-ts-comment`).
- **Planned stricter TypeScript roadmap:** Once existing findings are resolved, evaluate enabling `noUncheckedIndexedAccess`, `noUnusedLocals`, and `noUnusedParameters` in `tsconfig.json` (measured at 46 and 10 baseline diagnostics respectively).

## 5. React Hooks Best Practices

- Strictly obey `react-hooks/rules-of-hooks` (never call hooks conditionally, inside loops, or after early returns).
- Keep `react-hooks/exhaustive-deps` accurate rather than disabling warnings; extract stable callbacks or move derived state out of effects.
- Avoid synchronous `setState` cascades inside `useEffect` (`react-hooks/set-state-in-effect`); compute derived values during render or update state in event/async callbacks.
- Always clean up subscriptions, timers, `AppState`/`NetInfo` listeners, and `AbortController` instances on unmount.

## 6. React Compiler Considerations

- React Compiler (`experiments.reactCompiler: true` in `app.json`) is enabled and enforced statically by `eslint-plugin-react-hooks` v7:
  - **Component purity (`react-hooks/purity`):** Keep render pure. Do not call impure functions such as `Date.now()` or `Math.random()` directly during render to compute UI or sort references.
  - **Ref access (`react-hooks/refs`):** Do not read or write `ref.current` during render; access refs only inside effects or event handlers.
  - **Immutability (`react-hooks/immutability`):** Never mutate props, state, hook arguments, or frozen values during render or inside compiler-tracked closures.

## 7. TanStack Query Conventions

- Enforced via `@tanstack/eslint-plugin-query`:
  - **Never store secrets in query keys:** Never include raw `accessToken` values, refresh tokens, passwords, or secrets in `queryKey` arrays (query keys may be persisted via `@tanstack/react-query-persist-client`, serialized, or inspected in devtools).
  - **Scope keys with stable non-secret identity:** Use stable `companyId`, `userId`, `employeeId`, authorization/role scope, and resource filters in `queryKey` where applicable to prevent cross-tenant and cross-account cached data exposure.
  - **Centralized API client credentials:** Manage authentication credentials through the centralized API client (`src/api/client.ts`) rather than threading raw tokens through `queryKey`; satisfy `@tanstack/query/exhaustive-deps` by keying on stable identity/scope and reading credentials from the centralized client.
  - **Session transitions & in-flight requests:** Cancel in-flight queries (`queryClient.cancelQueries`) and invalidate or clear account-scoped caches (`queryClient.clear()` / `removeQueries()`) on logout, account switching, and authorization changes, ensuring stale responses from superseded sessions cannot overwrite active state.
  - **Stable `QueryClient` (`@tanstack/query/stable-query-client`):** Instantiate `QueryClient` once outside components (as in `src/app/_layout.tsx`).
  - **Valid query functions (`@tanstack/query/no-void-query-fn`):** Always return a defined promise/value from `queryFn`.
  - **Unstable dependencies (`@tanstack/query/no-unstable-deps`):** Destructure specific fields from `useQuery` / `useMutation` instead of placing the whole result object in `useCallback` or `useEffect` dependencies.
  - **Explicit invalidations:** Await or explicitly prefix `void` on `queryClient.invalidateQueries(...)` / `removeQueries(...)` so promise behavior is intentional.

## 8. API & Async Error-Handling Standards

- Handle all promises explicitly (`@typescript-eslint/no-floating-promises`, `@typescript-eslint/no-misused-promises`); use `await`, `.catch(...)`, or intentional `void` where appropriate.
- Never use `async` executors inside `new Promise(...)` (`no-async-promise-executor`).
- Always throw `Error` instances or typed `ApiError` subclasses (`@typescript-eslint/only-throw-error`).
- Enforce explicit timeouts and `AbortSignal` propagation for network requests (e.g., `AbortController` cleanup), and map HTTP/network errors into safe user-facing messages without exposing internal URLs or raw exceptions.

## 9. Code Formatting Rules

- Formatting is standardized via `.prettierrc.json`:
  - Semicolons: `true`
  - Double quotes: `true` (`"singleQuote": false`)
  - Trailing commas: `"all"`
  - Indentation: 2 spaces (`tabWidth: 2`, `useTabs: false`)
  - Print width: `100`
  - Line endings: `"lf"`
- `.editorconfig` aligns editor defaults (UTF-8, LF, 2 spaces, trailing-whitespace trimming except Markdown and `.patch` files, CRLF for `.bat`/`.cmd`).
- `eslint-config-prettier` is placed last in `eslint.config.js` so ESLint never conflicts with Prettier.
- Do not run repository-wide `npm run format` on unrelated files during focused bug-fix PRs; check formatting with `npm run format:check` and format only files you touch.

## 10. Secure Handling of Credentials

- `.gitignore` excludes local environment files (`.env`, `.env.*` while preserving `*.example`), signing keys/certificates (`*.jks`, `*.keystore`, `*.p8`, `*.pem`, `*.key`, `*.p12`, `*.pfx`, `*.mobileprovision`, `*.provisionprofile`), EAS/service credentials (`credentials.json`, `eas-credentials*.json`, `service-account*.json`, `firebase-adminsdk*.json`), `.npmrc`, and SQLite database exports (`*.db`, `*.sqlite*`).
- `google-services.json` is Firebase client configuration (non-secret) and remains tracked for Android builds; never confuse it with private Firebase Admin SDK service accounts.
- Store auth tokens, session secrets, and SQLCipher keys only in `expo-secure-store` or encrypted SQLCipher databases—never in plaintext `AsyncStorage`, source code, or git-tracked JSON files.

## 11. Rules Against Logging Sensitive Employee Data

- Never log (`console.log`, `console.warn`, `console.error`, or diagnostic logs in `src/location/diagnosticLog.ts`) any of the following:
  - Access tokens, refresh tokens, passwords, temporary passwords, or OTPs
  - SQLCipher encryption keys or raw local database dumps
  - Employee PII, compensation/payslip amounts, bank details, reimbursement receipts, or precise GPS coordinates/street addresses in production diagnostic output
- Redact or summarize identifiers (counts, HTTP status codes, anonymized error codes) when recording diagnostics.

## 12. Required Validation Before Commits

Run the following quality checks locally before committing changes (Git hooks / CI enforcement are intentionally deferred until the existing lint/format baseline is remediated):

```powershell
npm.cmd run typecheck
npm.cmd run lint
npm.cmd run format:check
npm.cmd run deps:check
```

Combined gate (fails on any TypeScript, ESLint, or Prettier error):

```powershell
npm.cmd run check
```

Security and Expo health checks:

```powershell
npm.cmd run audit:security
npm.cmd run audit:production
npx.cmd expo-doctor@latest
```

On macOS/Linux, omit `.cmd` (e.g., `npm run check`, `npx expo-doctor@latest`).

## 13. Rules for Adding Dependencies

- Before adding a package, confirm:
  1. No existing dependency already provides the capability.
  2. It supports Expo SDK 58, React Native New Architecture, Hermes, and React 19.3.0.
  3. It introduces zero unresolved critical/high runtime security vulnerabilities (`npm run audit:production`).
  4. Development-only tools (linters, formatters, type packages) are added exclusively to `devDependencies`.
- Avoid unmaintained packages, broad overrides that hide insecure transitive dependencies without verification, and web-only libraries bundled into native targets unnecessarily.

## 14. Native Module & Dependency Patch Precautions

- Custom local Expo modules live under `modules/hrms-download-manager` and `modules/hrms-monotonic-clock`. Any change to their native Kotlin/Gradle/Swift/TypeScript interfaces requires verifying autolinking (`npx expo-modules-autolinking resolve`) and Android/iOS builds.
- `patches/expo-location+58.0.24.patch` is applied automatically via `postinstall: "patch-package"`:
  - Keep `.patch` files strictly LF (`*.patch text eol=lf` in `.gitattributes`).
  - Never upgrade `expo-location` without re-auditing, re-generating, and testing the patch against clean `npm ci`.
  - Confirm clean installation in an isolated workspace before merging dependency updates.

## 15. Production Release Safeguards

- Preserve application identity (`com.entimehr.app`, `scheme: "hrms"`, EAS `projectId`), versioning strategy (`eas.json`), and store signing configurations unless performing an explicit release bump.
- Keep transport and release security controls active in `app.json`:
  - `usesCleartextTraffic: false` (Android) and `NSAllowsArbitraryLoads: false` (iOS)
  - `enableMinifyInReleaseBuilds: true` (Android)
  - Minimal required Android `permissions` and explicit `blockedPermissions`
  - `useSQLCipher: true` for `expo-sqlite`
- Before any release build, follow [`BUILD_AND_RELEASE_GUIDE.md`](BUILD_AND_RELEASE_GUIDE.md) and verify clean Hermes production exports for Android and iOS (`npx expo export --platform android --platform ios`) and static web export (`npx expo export --platform web`).
