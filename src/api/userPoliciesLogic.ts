export const USER_POLICY_MODULES = [
  "USER_USAGE",
  "USER_DATA_ACCESS",
  "USER_DATA_PRIVACY",
] as const;

export const FEATURE_DISCLOSURE_MODULES = [
  "GPS_ATTENDANCE",
  "SELFIE_ATTENDANCE",
] as const;

export type UserPolicyModuleName = (typeof USER_POLICY_MODULES)[number];
export type FeatureDisclosureModuleName = (typeof FEATURE_DISCLOSURE_MODULES)[number];
export type AnyPolicyModuleName =
  | UserPolicyModuleName
  | FeatureDisclosureModuleName
  | (string & {});

export type UserPolicyLifecycleStatus = "DRAFT" | "APPROVED" | "PUBLISHED" | string;
export type UserPolicyResponseStatus = "ACCEPTED" | "PENDING" | "REJECTED" | "ACKNOWLEDGED" | string;
export type UserPolicyRequiredAction = "approve" | "acknowledge";

export type UserPolicyItem = {
  policyId: number;
  policyType?: string;
  moduleName: UserPolicyModuleName;
  policyName: string;
  version: string;
  effectiveFrom: string;
  status: UserPolicyLifecycleStatus;
  responseStatus: UserPolicyResponseStatus;
  requiresResponse: boolean;
  responseType?: string | null;
  contentHtml: string;
  source?: string | null;
  respondedAt?: string | null;
};

export type PolicyDetailItem = Omit<UserPolicyItem, "moduleName"> & {
  moduleName: AnyPolicyModuleName;
};

export type UserPolicySummary = {
  totalApplicablePolicies: number;
  accepted: number;
  rejected: number;
  acknowledged: number;
  pending: number;
};

export type UserPolicyStatusResponse = {
  actorId: number;
  companyId: number;
  requiresAcceptance: boolean;
  summary: UserPolicySummary;
  data: UserPolicyItem[];
};

export type UserPolicyReceipt = {
  policyId?: number;
  policyType?: string;
  moduleName?: string;
  policyName?: string;
  version?: string;
  effectiveFrom?: string;
  actorId?: number;
  companyId?: number;
  status?: string;
  source?: string;
  respondedAt?: string;
};

export type EmployeeIdentityUserLike = {
  id: number;
  type?: string;
  role?: string;
  isCompanyOwner?: boolean;
  companyID?: number | null;
  activeCompanyID?: number | null;
  employee?: {
    id?: number | null;
    employeeID?: string | null;
    designation?: string | null;
  } | null;
};

export type ResolvedEmployeeIdentity =
  | { ok: true; actorId: number; companyId: number }
  | { ok: false; reason: "MISSING_ACTOR_ID" | "MISSING_COMPANY_ID"; message: string };

export class UserPolicyIdentityMismatchError extends Error {
  constructor(message = "Employee or company policy identity mismatch.") {
    super(message);
    this.name = "UserPolicyIdentityMismatchError";
  }
}

export class InvalidUserPolicyResponseError extends Error {
  constructor(message = "Invalid policy status response.") {
    super(message);
    this.name = "InvalidUserPolicyResponseError";
  }
}

export class UnsupportedPolicyResponseTypeError extends Error {
  constructor(responseType: string) {
    super(`Unsupported policy response type: ${responseType}`);
    this.name = "UnsupportedPolicyResponseTypeError";
  }
}

export class PolicyVersionMismatchError extends Error {
  returnedVersion?: string;
  expectedVersion?: string;

  constructor(
    message = "The returned policy version does not match the selected version.",
    returnedVersion?: string,
    expectedVersion?: string,
  ) {
    super(message);
    this.name = "PolicyVersionMismatchError";
    this.returnedVersion = returnedVersion;
    this.expectedVersion = expectedVersion;
  }
}

export const POLICY_CONTENT_UNAVAILABLE_MESSAGE =
  "Policy content is currently unavailable. Please try again later.";

export const PARTIAL_POLICY_FAILURE_MESSAGE =
  "Some policy responses could not be saved. Please try again to complete your agreement.";

export const POLICY_VERSION_UPDATED_MESSAGE =
  "Policy versions have been updated. Please review the current policies and confirm again.";

function isPositiveSafeInteger(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value > 0;
}

export function isUserPolicyModule(moduleName: unknown): moduleName is UserPolicyModuleName {
  return (
    typeof moduleName === "string" &&
    (USER_POLICY_MODULES as readonly string[]).includes(moduleName.trim())
  );
}

export function isFeatureDisclosureModule(
  moduleName: unknown,
): moduleName is FeatureDisclosureModuleName {
  return (
    typeof moduleName === "string" &&
    (FEATURE_DISCLOSURE_MODULES as readonly string[]).includes(
      moduleName.trim().toUpperCase(),
    )
  );
}

export function buildPolicyDetailPath(moduleName: string): string {
  const normalized = moduleName.trim().toUpperCase();
  return `/policy-responses/${encodeURIComponent(normalized)}/status/me?includeContent=true`;
}

export function buildConsolidatedPolicyStatusPath(
  moduleName: string,
  companyId: number,
  actorId: number,
): string {
  if (isFeatureDisclosureModule(moduleName)) {
    return `/feature-disclosures/status/${companyId}/${actorId}?includeContent=true`;
  }
  return `/user-policies/status/${companyId}/${actorId}?includeContent=true`;
}

/**
 * Resolves the authenticated employee's primary Employee.id (actorId) and companyId.
 * Never falls back to User.id or Employee.employeeID (employee code).
 */
export function resolveEmployeePolicyIdentity(
  user: EmployeeIdentityUserLike | null | undefined,
): ResolvedEmployeeIdentity {
  const actorId = user?.employee?.id;
  if (!isPositiveSafeInteger(actorId)) {
    return {
      ok: false,
      reason: "MISSING_ACTOR_ID",
      message: "Employee profile ID is missing from your session. Please sign in again.",
    };
  }

  const companyId = user?.activeCompanyID ?? user?.companyID;
  if (!isPositiveSafeInteger(companyId)) {
    return {
      ok: false,
      reason: "MISSING_COMPANY_ID",
      message: "Company context is missing from your session. Please sign in again.",
    };
  }

  return {
    ok: true,
    actorId,
    companyId,
  };
}

/**
 * Maps backend responseType values to /approve or /acknowledge.
 * Rejects unknown non-empty values safely rather than assuming acceptance.
 */
export function resolveRequiredResponseAction(
  responseType?: string | null,
): UserPolicyRequiredAction {
  if (responseType == null || responseType.trim() === "") {
    return "approve";
  }

  const normalized = responseType.trim().toUpperCase().replace(/[\s-]+/g, "_");

  if (
    normalized === "APPROVE" ||
    normalized === "APPROVED" ||
    normalized === "ACCEPT" ||
    normalized === "ACCEPTED" ||
    normalized === "ACCEPTANCE" ||
    normalized === "AGREE" ||
    normalized === "APPROVAL"
  ) {
    return "approve";
  }

  if (
    normalized === "ACKNOWLEDGE" ||
    normalized === "ACKNOWLEDGED" ||
    normalized === "ACKNOWLEDGMENT" ||
    normalized === "ACKNOWLEDGEMENT"
  ) {
    return "acknowledge";
  }

  throw new UnsupportedPolicyResponseTypeError(responseType);
}

function normalizeSummary(
  rawSummary: unknown,
  policies: UserPolicyItem[],
): UserPolicySummary {
  if (rawSummary && typeof rawSummary === "object") {
    const s = rawSummary as Record<string, unknown>;
    if (
      typeof s.totalApplicablePolicies === "number" &&
      typeof s.accepted === "number" &&
      typeof s.rejected === "number" &&
      typeof s.acknowledged === "number" &&
      typeof s.pending === "number"
    ) {
      return {
        totalApplicablePolicies: s.totalApplicablePolicies,
        accepted: s.accepted,
        rejected: s.rejected,
        acknowledged: s.acknowledged,
        pending: s.pending,
      };
    }
  }

  return {
    totalApplicablePolicies: policies.length,
    accepted: policies.filter((p) => p.responseStatus === "ACCEPTED").length,
    rejected: policies.filter((p) => p.responseStatus === "REJECTED").length,
    acknowledged: policies.filter((p) => p.responseStatus === "ACKNOWLEDGED").length,
    pending: policies.filter((p) => p.responseStatus === "PENDING").length,
  };
}

/**
 * Filters to published, allowlisted User Policy modules with valid identifiers and
 * orders them as USER_USAGE -> USER_DATA_ACCESS -> USER_DATA_PRIVACY.
 * Does not override the backend's business timezone or effectiveFrom applicability.
 */
export function filterAndOrderApplicablePolicies(rawItems: unknown[]): UserPolicyItem[] {
  const validItems: UserPolicyItem[] = [];

  for (const item of rawItems) {
    if (!item || typeof item !== "object") continue;
    const record = item as Record<string, unknown>;

    const moduleName = typeof record.moduleName === "string" ? record.moduleName.trim() : "";
    if (!isUserPolicyModule(moduleName)) continue;

    const status = typeof record.status === "string" ? record.status.trim().toUpperCase() : "";
    if (status !== "PUBLISHED") continue;

    const policyId = record.policyId;
    if (!isPositiveSafeInteger(policyId)) continue;

    const version = typeof record.version === "string" ? record.version.trim() : "";
    if (!version) continue;

    const effectiveFrom =
      typeof record.effectiveFrom === "string" ? record.effectiveFrom.trim() : "";
    if (!effectiveFrom || Number.isNaN(Date.parse(effectiveFrom))) continue;

    const policyName =
      typeof record.policyName === "string" && record.policyName.trim()
        ? record.policyName.trim()
        : moduleName;

    const responseStatus =
      typeof record.responseStatus === "string" && record.responseStatus.trim()
        ? record.responseStatus.trim().toUpperCase()
        : "PENDING";

    const requiresResponse = record.requiresResponse === true;
    const contentHtml = typeof record.contentHtml === "string" ? record.contentHtml : "";
    const responseType =
      typeof record.responseType === "string"
        ? record.responseType
        : record.responseType == null
          ? null
          : String(record.responseType);
    const source =
      typeof record.source === "string" && record.source.trim()
        ? record.source.trim()
        : null;
    const respondedAt =
      typeof record.respondedAt === "string" && record.respondedAt.trim()
        ? record.respondedAt.trim()
        : null;

    validItems.push({
      policyId,
      policyType: typeof record.policyType === "string" ? record.policyType : undefined,
      moduleName,
      policyName,
      version,
      effectiveFrom,
      status,
      responseStatus,
      requiresResponse,
      responseType,
      contentHtml,
      ...(source ? { source } : {}),
      ...(respondedAt ? { respondedAt } : {}),
    });
  }

  return validItems.sort(
    (a, b) => USER_POLICY_MODULES.indexOf(a.moduleName) - USER_POLICY_MODULES.indexOf(b.moduleName),
  );
}

export function validateUserPolicyStatusResponse(
  raw: unknown,
  expectedActorId: number,
  expectedCompanyId: number,
): UserPolicyStatusResponse {
  if (!raw || typeof raw !== "object") {
    throw new InvalidUserPolicyResponseError("Invalid policy status response.");
  }

  const record = raw as Record<string, unknown>;

  if (
    !isPositiveSafeInteger(record.actorId) ||
    !isPositiveSafeInteger(record.companyId)
  ) {
    throw new InvalidUserPolicyResponseError("Policy status response is missing employee or company identity.");
  }

  if (record.actorId !== expectedActorId || record.companyId !== expectedCompanyId) {
    throw new UserPolicyIdentityMismatchError(
      `Policy identity mismatch (expected company ${expectedCompanyId} / actor ${expectedActorId}).`,
    );
  }

  if (typeof record.requiresAcceptance !== "boolean") {
    throw new InvalidUserPolicyResponseError("Invalid policy status response.");
  }

  if (!Array.isArray(record.data)) {
    throw new InvalidUserPolicyResponseError("Policy status response is missing policy list.");
  }

  const policies = filterAndOrderApplicablePolicies(record.data);

  if (
    record.requiresAcceptance === true &&
    !policies.some((policy) => policy.requiresResponse === true)
  ) {
    throw new InvalidUserPolicyResponseError(
      "Policy status indicates acceptance is required, but no actionable published user policies were returned.",
    );
  }

  return {
    actorId: record.actorId,
    companyId: record.companyId,
    requiresAcceptance: record.requiresAcceptance,
    summary: normalizeSummary(record.summary, policies),
    data: policies,
  };
}

export function getOutstandingPolicies(policies: readonly UserPolicyItem[]): UserPolicyItem[] {
  return policies.filter(
    (policy) =>
      policy.requiresResponse === true &&
      policy.status === "PUBLISHED" &&
      isUserPolicyModule(policy.moduleName),
  );
}

export function getPolicyVersionSignature(policies: readonly UserPolicyItem[]): string {
  return policies
    .map((policy) => `${policy.moduleName}:${policy.policyId}:${policy.version}`)
    .join("|");
}

export function validatePolicyReceipt(
  receipt: unknown,
  policy: Pick<PolicyDetailItem, "policyId" | "version">,
  expectedActorId: number,
  expectedCompanyId: number,
): UserPolicyReceipt | null {
  if (receipt == null || receipt === "") return null;
  if (typeof receipt !== "object") return null;

  const r = receipt as Record<string, unknown>;

  if (r.actorId != null && r.actorId !== expectedActorId) {
    throw new UserPolicyIdentityMismatchError("Policy response actor mismatch.");
  }
  if (r.companyId != null && r.companyId !== expectedCompanyId) {
    throw new UserPolicyIdentityMismatchError("Policy response company mismatch.");
  }
  if (r.policyId != null && r.policyId !== policy.policyId) {
    throw new InvalidUserPolicyResponseError("Policy response ID mismatch.");
  }
  if (r.version != null && String(r.version) !== policy.version) {
    throw new InvalidUserPolicyResponseError("Policy response version mismatch.");
  }

  return r as UserPolicyReceipt;
}

export function formatEffectiveDate(value: string): string {
  const trimmed = value.trim();
  if (!trimmed) return "";

  const parsed = new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) return trimmed;

  return new Intl.DateTimeFormat("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  }).format(parsed);
}

export function formatPolicyRespondedAt(value?: string | null): string {
  const trimmed = typeof value === "string" ? value.trim() : "";
  if (!trimmed) return "";

  const parsed = new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) return "";

  return new Intl.DateTimeFormat("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(parsed);
}

const RESPONSE_STATUS_TOKENS = new Set([
  "ACCEPTED",
  "ACKNOWLEDGED",
  "PENDING",
  "REJECTED",
]);

export function extractPolicyHtmlFromRecord(value: unknown, depth = 0): string {
  if (!value || typeof value !== "object" || depth > 2) {
    return "";
  }

  const record = value as Record<string, unknown>;
  for (const key of ["contentHtml", "bodyHtml", "htmlContent", "content", "html"]) {
    const candidate = record[key];
    if (typeof candidate === "string" && candidate.trim()) {
      return candidate;
    }
  }

  for (const nestedKey of ["policy", "result"]) {
    const nested = extractPolicyHtmlFromRecord(record[nestedKey], depth + 1);
    if (nested) {
      return nested;
    }
  }

  return "";
}

function assertIdentityMatches(
  actorIdValue: unknown,
  companyIdValue: unknown,
  expectedActorId?: number | null,
  expectedCompanyId?: number | null,
) {
  if (
    expectedActorId != null &&
    actorIdValue != null &&
    actorIdValue !== expectedActorId
  ) {
    throw new UserPolicyIdentityMismatchError(
      `Policy identity mismatch (expected actor ${expectedActorId}).`,
    );
  }
  if (
    expectedCompanyId != null &&
    companyIdValue != null &&
    companyIdValue !== expectedCompanyId
  ) {
    throw new UserPolicyIdentityMismatchError(
      `Policy identity mismatch (expected company ${expectedCompanyId}).`,
    );
  }
}

function parseSinglePolicyDetailRecord(
  rawItem: unknown,
  requestedModule: string,
  expectedActorId?: number | null,
  expectedCompanyId?: number | null,
  requirePublishedLifecycle = false,
): PolicyDetailItem | null {
  if (!rawItem || typeof rawItem !== "object") return null;
  const record = rawItem as Record<string, unknown>;

  assertIdentityMatches(
    record.actorId,
    record.companyId,
    expectedActorId,
    expectedCompanyId,
  );

  const normalizedRequested = requestedModule.trim().toUpperCase();
  const rawModule =
    typeof record.moduleName === "string" ? record.moduleName.trim().toUpperCase() : "";
  if (rawModule && rawModule !== normalizedRequested) {
    return null;
  }

  const policyId = record.policyId;
  if (!isPositiveSafeInteger(policyId)) return null;

  const version = typeof record.version === "string" ? record.version.trim() : "";
  if (!version) return null;

  const rawStatus =
    typeof record.status === "string" ? record.status.trim().toUpperCase() : "";
  const rawResponseStatus =
    typeof record.responseStatus === "string"
      ? record.responseStatus.trim().toUpperCase()
      : "";

  const isStatusResponseToken = RESPONSE_STATUS_TOKENS.has(rawStatus);
  if (requirePublishedLifecycle && rawStatus && rawStatus !== "PUBLISHED" && !isStatusResponseToken) {
    return null;
  }

  const responseStatus =
    rawResponseStatus || (isStatusResponseToken ? rawStatus : "PENDING");
  const lifecycleStatus =
    isStatusResponseToken && !rawResponseStatus ? "PUBLISHED" : rawStatus || "PUBLISHED";

  const effectiveFrom =
    typeof record.effectiveFrom === "string" ? record.effectiveFrom.trim() : "";
  const policyName =
    typeof record.policyName === "string" && record.policyName.trim()
      ? record.policyName.trim()
      : normalizedRequested;

  const requiresResponse =
    typeof record.requiresResponse === "boolean"
      ? record.requiresResponse
      : responseStatus === "PENDING" || responseStatus === "REJECTED";

  const responseType =
    typeof record.responseType === "string"
      ? record.responseType
      : record.responseType == null
        ? null
        : String(record.responseType);

  const source =
    typeof record.source === "string" && record.source.trim()
      ? record.source.trim()
      : null;
  const respondedAt =
    typeof record.respondedAt === "string" && record.respondedAt.trim()
      ? record.respondedAt.trim()
      : null;

  const contentHtml = extractPolicyHtmlFromRecord(record);

  return {
    policyId,
    policyType: typeof record.policyType === "string" ? record.policyType : undefined,
    moduleName: rawModule || normalizedRequested,
    policyName,
    version,
    effectiveFrom,
    status: lifecycleStatus,
    responseStatus,
    requiresResponse,
    responseType,
    contentHtml,
    ...(source ? { source } : {}),
    ...(respondedAt ? { respondedAt } : {}),
  };
}

export function parsePolicyDetailResponse(
  raw: unknown,
  requestedModule: string,
  expectedActorId?: number | null,
  expectedCompanyId?: number | null,
  requirePublishedLifecycle = false,
): PolicyDetailItem {
  if (!raw || typeof raw !== "object") {
    throw new InvalidUserPolicyResponseError("Invalid policy detail response.");
  }

  const envelope = raw as Record<string, unknown>;
  assertIdentityMatches(
    envelope.actorId,
    envelope.companyId,
    expectedActorId,
    expectedCompanyId,
  );

  const normalizedModule = requestedModule.trim().toUpperCase();

  if (Array.isArray(envelope.data)) {
    for (const item of envelope.data) {
      const parsed = parseSinglePolicyDetailRecord(
        item,
        normalizedModule,
        expectedActorId,
        expectedCompanyId,
        requirePublishedLifecycle,
      );
      if (parsed) {
        return parsed;
      }
    }
    throw new InvalidUserPolicyResponseError(
      `Policy ${normalizedModule} was not found in the policy response.`,
    );
  }

  for (const candidate of [envelope, envelope.data, envelope.policy, envelope.result]) {
    const parsed = parseSinglePolicyDetailRecord(
      candidate,
      normalizedModule,
      expectedActorId,
      expectedCompanyId,
      requirePublishedLifecycle,
    );
    if (parsed) {
      return parsed;
    }
  }

  throw new InvalidUserPolicyResponseError("Invalid policy detail response.");
}

export function assertPolicyDetailVersionMatch(
  detail: PolicyDetailItem,
  expectedPolicyId?: number | null,
  expectedVersion?: string | null,
): void {
  if (
    expectedPolicyId != null &&
    isPositiveSafeInteger(expectedPolicyId) &&
    detail.policyId !== expectedPolicyId
  ) {
    throw new PolicyVersionMismatchError(
      `The returned policy (ID ${detail.policyId}, v${detail.version}) does not match the selected version${expectedVersion ? ` (v${expectedVersion})` : ""}. Please refresh the policy list to view the current version.`,
      detail.version,
      expectedVersion ?? undefined,
    );
  }

  const normalizedExpectedVersion =
    typeof expectedVersion === "string" ? expectedVersion.trim() : "";
  if (normalizedExpectedVersion && detail.version !== normalizedExpectedVersion) {
    throw new PolicyVersionMismatchError(
      `The returned policy version (v${detail.version}) does not match the selected version (v${normalizedExpectedVersion}). Please refresh the policy list to view the current version.`,
      detail.version,
      normalizedExpectedVersion,
    );
  }
}

export type SubmitPolicyTransport = {
  submitPolicy: (
    policy: UserPolicyItem,
    action: UserPolicyRequiredAction,
  ) => Promise<UserPolicyReceipt | null>;
  fetchStatus: () => Promise<UserPolicyStatusResponse>;
};

export type SubmitOutstandingPoliciesResult =
  | {
      completed: true;
      latestStatus: UserPolicyStatusResponse;
      versionChanged: false;
      errorMessage: "";
    }
  | {
      completed: false;
      latestStatus: UserPolicyStatusResponse | null;
      versionChanged: boolean;
      errorMessage: string;
    };

function isConflictError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "status" in error &&
    (error as { status?: unknown }).status === 409
  );
}

function hasVersionChanged(
  previousPolicies: readonly UserPolicyItem[],
  nextPolicies: readonly UserPolicyItem[],
): boolean {
  const previousMap = new Map(
    previousPolicies.map((policy) => [
      policy.moduleName,
      `${policy.policyId}:${policy.version}`,
    ]),
  );

  if (previousMap.size !== nextPolicies.length) {
    return true;
  }

  for (const policy of nextPolicies) {
    if (previousMap.get(policy.moduleName) !== `${policy.policyId}:${policy.version}`) {
      return true;
    }
  }

  return false;
}

export async function orchestratePolicyAcceptance(
  reviewedPolicies: readonly UserPolicyItem[],
  transport: SubmitPolicyTransport,
): Promise<SubmitOutstandingPoliciesResult> {
  const outstanding = getOutstandingPolicies(reviewedPolicies);

  const settled = await Promise.allSettled(
    outstanding.map((policy) =>
      Promise.resolve().then(() => {
        const action = resolveRequiredResponseAction(policy.responseType);
        return transport.submitPolicy(policy, action);
      }),
    ),
  );

  const rejectedReasons = settled
    .filter((item): item is PromiseRejectedResult => item.status === "rejected")
    .map((item) => item.reason);

  const hadConflict = rejectedReasons.some(isConflictError);
  const identityMismatch = rejectedReasons.find(
    (reason) => reason instanceof UserPolicyIdentityMismatchError,
  );
  const unsupportedResponseType = rejectedReasons.find(
    (reason) => reason instanceof UnsupportedPolicyResponseTypeError,
  );

  if (identityMismatch) {
    return {
      completed: false,
      latestStatus: null,
      versionChanged: false,
      errorMessage: identityMismatch.message,
    };
  }

  let latestStatus: UserPolicyStatusResponse;
  try {
    latestStatus = await transport.fetchStatus();
  } catch (verifyError) {
    const firstSubmitError = rejectedReasons[0];
    const message =
      verifyError instanceof Error
        ? verifyError.message
        : firstSubmitError instanceof Error
          ? firstSubmitError.message
          : PARTIAL_POLICY_FAILURE_MESSAGE;

    return {
      completed: false,
      latestStatus: null,
      versionChanged: false,
      errorMessage: message,
    };
  }

  if (latestStatus.requiresAcceptance === false) {
    return {
      completed: true,
      latestStatus,
      versionChanged: false,
      errorMessage: "",
    };
  }

  const versionChanged =
    hadConflict || hasVersionChanged(reviewedPolicies, latestStatus.data);

  if (versionChanged) {
    return {
      completed: false,
      latestStatus,
      versionChanged: true,
      errorMessage: POLICY_VERSION_UPDATED_MESSAGE,
    };
  }

  if (unsupportedResponseType instanceof UnsupportedPolicyResponseTypeError) {
    return {
      completed: false,
      latestStatus,
      versionChanged: false,
      errorMessage: unsupportedResponseType.message,
    };
  }

  return {
    completed: false,
    latestStatus,
    versionChanged: false,
    errorMessage: PARTIAL_POLICY_FAILURE_MESSAGE,
  };
}

export type GpsAttendanceConsentDecision =
  | { status: "ACCEPTED"; policy: PolicyDetailItem }
  | { status: "REQUIRES_CONSENT"; policy: PolicyDetailItem };

export type SubmitGpsConsentTransport = {
  submitPolicy: (
    policy: PolicyDetailItem,
    action: UserPolicyRequiredAction,
  ) => Promise<UserPolicyReceipt | null>;
  fetchStatus: () => Promise<GpsAttendanceConsentDecision>;
};

export type SubmitGpsConsentResult =
  | {
      completed: true;
      policy: PolicyDetailItem;
      versionChanged: false;
      errorMessage: "";
    }
  | {
      completed: false;
      policy: PolicyDetailItem | null;
      versionChanged: boolean;
      errorMessage: string;
    };

export const GPS_POLICY_MISSING_CONFIG_MESSAGE =
  "GPS Attendance Disclosure policy is not published for your company. Please contact HR support.";

export const GPS_POLICY_REJECTED_MESSAGE =
  "GPS Attendance Disclosure consent was rejected. GPS attendance cannot proceed until consent is permitted and accepted.";

export const GPS_POLICY_UPDATED_MESSAGE =
  "The GPS Attendance Disclosure policy was updated. Please review the current version and confirm again.";

export function extractPublishedGpsAttendancePolicy(
  raw: unknown,
  expectedActorId: number,
  expectedCompanyId: number,
): PolicyDetailItem | null {
  if (!raw || typeof raw !== "object") {
    throw new InvalidUserPolicyResponseError("Invalid feature disclosure status response.");
  }

  const record = raw as Record<string, unknown>;

  if (
    !isPositiveSafeInteger(record.actorId) ||
    !isPositiveSafeInteger(record.companyId)
  ) {
    throw new InvalidUserPolicyResponseError(
      "Feature disclosure status response is missing employee or company identity.",
    );
  }

  if (record.actorId !== expectedActorId || record.companyId !== expectedCompanyId) {
    throw new UserPolicyIdentityMismatchError(
      `Policy identity mismatch (expected company ${expectedCompanyId} / actor ${expectedActorId}).`,
    );
  }

  if (!Array.isArray(record.data)) {
    throw new InvalidUserPolicyResponseError(
      "Feature disclosure status response is missing policy list.",
    );
  }

  const candidates: Array<{ policy: PolicyDetailItem; isExplicitActive: boolean }> = [];

  for (const item of record.data) {
    if (!item || typeof item !== "object") continue;
    const itemRecord = item as Record<string, unknown>;

    const moduleName =
      typeof itemRecord.moduleName === "string"
        ? itemRecord.moduleName.trim().toUpperCase()
        : "";
    if (moduleName !== "GPS_ATTENDANCE") continue;

    const status =
      typeof itemRecord.status === "string"
        ? itemRecord.status.trim().toUpperCase()
        : "";
    if (status !== "PUBLISHED") continue;

    const parsed = parseSinglePolicyDetailRecord(
      itemRecord,
      "GPS_ATTENDANCE",
      expectedActorId,
      expectedCompanyId,
      true,
    );
    if (!parsed || !parsed.effectiveFrom || Number.isNaN(Date.parse(parsed.effectiveFrom))) {
      continue;
    }

    const isExplicitActive =
      itemRecord.isActive === true || itemRecord.isCurrent === true;
    candidates.push({ policy: parsed, isExplicitActive });
  }

  if (candidates.length === 0) {
    return null;
  }

  return candidates.find((c) => c.isExplicitActive)?.policy ?? candidates[0].policy;
}

export function parseGpsAttendanceStatusResponse(
  raw: unknown,
  expectedActorId: number,
  expectedCompanyId: number,
): GpsAttendanceConsentDecision {
  const selected = extractPublishedGpsAttendancePolicy(
    raw,
    expectedActorId,
    expectedCompanyId,
  );

  if (!selected) {
    throw new InvalidUserPolicyResponseError(GPS_POLICY_MISSING_CONFIG_MESSAGE);
  }

  const action = resolveRequiredResponseAction(selected.responseType);
  if (action !== "approve") {
    throw new UnsupportedPolicyResponseTypeError(selected.responseType ?? "UNKNOWN");
  }

  if (selected.responseStatus === "ACKNOWLEDGED") {
    throw new UnsupportedPolicyResponseTypeError("ACKNOWLEDGED");
  }

  if (selected.responseStatus === "ACCEPTED" && selected.requiresResponse === false) {
    return { status: "ACCEPTED", policy: selected };
  }

  if (selected.responseStatus === "REJECTED" && selected.requiresResponse === false) {
    throw new InvalidUserPolicyResponseError(GPS_POLICY_REJECTED_MESSAGE);
  }

  return { status: "REQUIRES_CONSENT", policy: selected };
}

export async function orchestrateGpsConsentAcceptance(
  reviewedPolicy: PolicyDetailItem,
  transport: SubmitGpsConsentTransport,
): Promise<SubmitGpsConsentResult> {
  if (reviewedPolicy.moduleName !== "GPS_ATTENDANCE" || reviewedPolicy.status !== "PUBLISHED") {
    return {
      completed: false,
      policy: reviewedPolicy,
      versionChanged: false,
      errorMessage: GPS_POLICY_MISSING_CONFIG_MESSAGE,
    };
  }

  let action: UserPolicyRequiredAction;
  try {
    action = resolveRequiredResponseAction(reviewedPolicy.responseType);
  } catch (error) {
    return {
      completed: false,
      policy: reviewedPolicy,
      versionChanged: false,
      errorMessage:
        error instanceof Error ? error.message : "Unsupported policy response type.",
    };
  }

  if (action !== "approve") {
    return {
      completed: false,
      policy: reviewedPolicy,
      versionChanged: false,
      errorMessage: `Unsupported policy response type: ${reviewedPolicy.responseType ?? action}`,
    };
  }

  let submitError: unknown = null;
  try {
    await transport.submitPolicy(reviewedPolicy, action);
  } catch (error) {
    submitError = error;
  }

  if (
    submitError instanceof UserPolicyIdentityMismatchError ||
    submitError instanceof UnsupportedPolicyResponseTypeError
  ) {
    return {
      completed: false,
      policy: null,
      versionChanged: false,
      errorMessage: submitError.message,
    };
  }

  let verified: GpsAttendanceConsentDecision;
  try {
    verified = await transport.fetchStatus();
  } catch (verifyError) {
    const primaryFailure = submitError ?? verifyError;
    return {
      completed: false,
      policy: null,
      versionChanged: false,
      errorMessage:
        primaryFailure instanceof Error
          ? primaryFailure.message
          : "Unable to verify GPS attendance consent. Please try again.",
    };
  }

  const sameVersion =
    verified.policy.policyId === reviewedPolicy.policyId &&
    verified.policy.version === reviewedPolicy.version;

  if (verified.status === "ACCEPTED" && sameVersion) {
    return {
      completed: true,
      policy: verified.policy,
      versionChanged: false,
      errorMessage: "",
    };
  }

  const hadConflict = isConflictError(submitError);
  if (hadConflict || !sameVersion) {
    return {
      completed: false,
      policy: verified.policy,
      versionChanged: true,
      errorMessage: GPS_POLICY_UPDATED_MESSAGE,
    };
  }

  return {
    completed: false,
    policy: verified.policy,
    versionChanged: false,
    errorMessage:
      submitError instanceof Error && submitError.message
        ? submitError.message
        : "GPS attendance consent could not be confirmed. Please try again.",
  };
}
