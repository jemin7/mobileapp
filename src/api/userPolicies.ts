import { ApiError, apiRequest } from "./client";
import {
  InvalidUserPolicyResponseError,
  PolicyVersionMismatchError,
  UnsupportedPolicyResponseTypeError,
  UserPolicyIdentityMismatchError,
  assertPolicyDetailVersionMatch,
  buildConsolidatedPolicyStatusPath,
  buildPolicyDetailPath,
  extractPublishedGpsAttendancePolicy,
  filterAndOrderApplicablePolicies,
  orchestrateGpsConsentAcceptance,
  orchestratePolicyAcceptance,
  parseGpsAttendanceStatusResponse,
  parsePolicyDetailResponse,
  resolveRequiredResponseAction,
  validatePolicyReceipt,
  validateUserPolicyStatusResponse,
  type GpsAttendanceConsentDecision,
  type PolicyDetailItem,
  type SubmitGpsConsentResult,
  type SubmitOutstandingPoliciesResult,
  type UserPolicyItem,
  type UserPolicyReceipt,
  type UserPolicyRequiredAction,
  type UserPolicyStatusResponse,
} from "./userPoliciesLogic";

export * from "./userPoliciesLogic";

const POLICY_REQUEST_TIMEOUT_MS = 15_000;

function withRequestTimeout(externalSignal?: AbortSignal): {
  signal: AbortSignal;
  cleanup: () => void;
  didTimeout: () => boolean;
} {
  const controller = new AbortController();
  let timedOut = false;

  const onExternalAbort = () => {
    controller.abort(externalSignal?.reason);
  };

  if (externalSignal) {
    if (externalSignal.aborted) {
      controller.abort(externalSignal.reason);
    } else {
      externalSignal.addEventListener("abort", onExternalAbort, { once: true });
    }
  }

  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort(new Error("Policy request timed out."));
  }, POLICY_REQUEST_TIMEOUT_MS);

  return {
    signal: controller.signal,
    didTimeout: () => timedOut,
    cleanup: () => {
      clearTimeout(timer);
      externalSignal?.removeEventListener("abort", onExternalAbort);
    },
  };
}

export function isPolicyNetworkError(error: unknown): boolean {
  return error instanceof TypeError;
}

export function formatUserPolicyError(error: unknown): string {
  if (error instanceof UserPolicyIdentityMismatchError) {
    return "Your employee or company context changed. Please sign in again.";
  }

  if (error instanceof UnsupportedPolicyResponseTypeError) {
    return "This policy requires an unsupported response type. Please contact HR support.";
  }

  if (error instanceof PolicyVersionMismatchError) {
    return error.message;
  }

  if (error instanceof InvalidUserPolicyResponseError) {
    return "Unable to verify user policies due to an invalid server response. Please try again.";
  }

  if (error instanceof ApiError) {
    if (/^subscription[ _]expired\.?$/i.test(error.message.trim())) {
      return "Ask your company administrator to renew the subscription, then try again.";
    }
    if (error.status === 401) {
      return "Your session has expired. Please sign in again.";
    }
    if (error.status === 403) {
      return "You are not authorized to access this policy.";
    }
    if (error.status === 404) {
      return "This policy is unavailable right now. Please try again.";
    }
    if (error.status === 409) {
      return "Policy versions were updated while reviewing. Refreshing the latest policies.";
    }
    if (error.status >= 500) {
      return "The policy server is temporarily unavailable. Please try again.";
    }
    return error.message || `Policy request failed (${error.status}).`;
  }

  if (error instanceof TypeError) {
    return "Connect to the internet to check your user policies and continue.";
  }

  if (error instanceof Error) {
    if (error.name === "AbortError" || /timed out/i.test(error.message)) {
      return "The policy request timed out. Please try again.";
    }
    return error.message || "Couldn’t verify user policies. Please try again.";
  }

  return "Couldn’t verify user policies. Please try again.";
}

export function formatGpsConsentError(error: unknown): string {
  if (error instanceof UserPolicyIdentityMismatchError) {
    return "Your employee or company context changed. Please sign in again.";
  }

  if (error instanceof UnsupportedPolicyResponseTypeError) {
    return "This GPS attendance disclosure requires an unsupported response type. Please contact HR support.";
  }

  if (error instanceof PolicyVersionMismatchError) {
    return error.message;
  }

  if (error instanceof InvalidUserPolicyResponseError) {
    return (
      error.message ||
      "Unable to verify GPS attendance disclosure due to an invalid server response. Please try again."
    );
  }

  if (error instanceof ApiError) {
    if (/^subscription[ _]expired\.?$/i.test(error.message.trim())) {
      return "Ask your company administrator to renew the subscription, then try again.";
    }
    if (error.status === 401) {
      return "Your session has expired. Please sign in again.";
    }
    if (error.status === 403) {
      return "You are not authorized to access the GPS attendance disclosure.";
    }
    if (error.status === 404) {
      return "The GPS attendance disclosure is unavailable right now. Please try again.";
    }
    if (error.status === 409) {
      return "GPS attendance disclosure versions were updated while reviewing. Refreshing the latest policy.";
    }
    if (error.status >= 500) {
      return "The GPS attendance disclosure server is temporarily unavailable. Please try again.";
    }
    return error.message || `GPS disclosure request failed (${error.status}).`;
  }

  if (error instanceof TypeError) {
    return "Connect to the internet to check your GPS attendance disclosure and continue.";
  }

  if (error instanceof Error) {
    if (error.name === "AbortError" || /timed out/i.test(error.message)) {
      return "The GPS attendance disclosure request timed out. Please try again.";
    }
    return error.message || "Couldn’t verify GPS attendance disclosure. Please try again.";
  }

  return "Couldn’t verify GPS attendance disclosure. Please try again.";
}

export async function getUserPoliciesStatus(
  companyId: number,
  actorId: number,
  token: string | null,
  signal?: AbortSignal,
): Promise<UserPolicyStatusResponse> {
  const timeout = withRequestTimeout(signal);
  try {
    const response = await apiRequest<unknown>(
      `/user-policies/status/${companyId}/${actorId}`,
      {
        method: "GET",
        token,
        signal: timeout.signal,
        cache: "no-store",
      },
    );

    const validated = validateUserPolicyStatusResponse(response, actorId, companyId);

    if (__DEV__) {
      console.info(
        "[USER_POLICY] Status loaded",
        JSON.stringify({
          actorId: validated.actorId,
          companyId: validated.companyId,
          requiresAcceptance: validated.requiresAcceptance,
          policies: validated.data.map((p) => ({
            policyId: p.policyId,
            moduleName: p.moduleName,
            version: p.version,
            status: p.status,
            responseStatus: p.responseStatus,
            requiresResponse: p.requiresResponse,
            responseType: p.responseType ?? null,
            contentHtmlLength: p.contentHtml.length,
          })),
        }),
      );
    }
    return validated;
  } catch (error) {
    if (timeout.didTimeout()) {
      throw new Error("The policy status request timed out. Please try again.");
    }
    throw error;
  } finally {
    timeout.cleanup();
  }
}

function summarizeResponseKeys(value: unknown): unknown {
  if (!value || typeof value !== "object") return typeof value;
  if (Array.isArray(value)) return `Array(${value.length})`;
  return Object.keys(value as Record<string, unknown>);
}

function isRejectedIncludeContentQueryError(error: unknown): boolean {
  return (
    error instanceof ApiError &&
    error.status === 400 &&
    /includeContent/i.test(error.message)
  );
}

export async function getPolicyDetail(params: {
  moduleName: string;
  token: string | null;
  companyId?: number | null;
  actorId?: number | null;
  expectedPolicyId?: number | null;
  expectedVersion?: string | null;
  signal?: AbortSignal;
}): Promise<PolicyDetailItem> {
  const {
    moduleName,
    token,
    companyId = null,
    actorId = null,
    expectedPolicyId = null,
    expectedVersion = null,
    signal,
  } = params;

  const normalizedModule = moduleName.trim().toUpperCase();
  if (!normalizedModule) {
    throw new InvalidUserPolicyResponseError("Policy module name is missing.");
  }

  if (!token) {
    throw new ApiError(401, "Authentication required.");
  }

  const primaryPath = buildPolicyDetailPath(normalizedModule);
  const plainStatusMePath = `/policy-responses/${encodeURIComponent(normalizedModule)}/status/me`;
  let primaryDetail: PolicyDetailItem | null = null;
  let primaryRejectedIncludeContent = false;

  const fetchStatusMe = async (path: string): Promise<PolicyDetailItem> => {
    const timeout = withRequestTimeout(signal);
    try {
      const rawPrimary = await apiRequest<unknown>(path, {
        method: "GET",
        token,
        signal: timeout.signal,
        cache: "no-store",
      });

      const parsed = parsePolicyDetailResponse(
        rawPrimary,
        normalizedModule,
        actorId,
        companyId,
        false,
      );

      assertPolicyDetailVersionMatch(
        parsed,
        expectedPolicyId,
        expectedVersion,
      );

      if (__DEV__) {
        console.info(
          "[USER_POLICY] Detail response",
          JSON.stringify({
            path,
            httpStatus: 200,
            keys: summarizeResponseKeys(rawPrimary),
            policyId: parsed.policyId,
            moduleName: parsed.moduleName,
            version: parsed.version,
            responseStatus: parsed.responseStatus,
            hasRespondedAt: Boolean(parsed.respondedAt),
            contentHtmlLength: parsed.contentHtml.length,
          }),
        );
      }

      return parsed;
    } catch (error) {
      if (timeout.didTimeout()) {
        throw new Error("The policy detail request timed out. Please try again.");
      }
      throw error;
    } finally {
      timeout.cleanup();
    }
  };

  try {
    primaryDetail = await fetchStatusMe(primaryPath);
    if (primaryDetail.contentHtml.trim()) {
      return primaryDetail;
    }
  } catch (error) {
    if (
      signal?.aborted ||
      error instanceof UserPolicyIdentityMismatchError ||
      error instanceof PolicyVersionMismatchError
    ) {
      throw error;
    }

    if (error instanceof ApiError) {
      if (__DEV__) {
        console.info(
          "[USER_POLICY] Detail request error",
          JSON.stringify({
            path: primaryPath,
            httpStatus: error.status,
            message: error.message,
          }),
        );
      }

      if (isRejectedIncludeContentQueryError(error)) {
        primaryRejectedIncludeContent = true;
        try {
          primaryDetail = await fetchStatusMe(plainStatusMePath);
          if (primaryDetail.contentHtml.trim()) {
            return primaryDetail;
          }
        } catch (plainError) {
          if (
            signal?.aborted ||
            plainError instanceof UserPolicyIdentityMismatchError ||
            plainError instanceof PolicyVersionMismatchError
          ) {
            throw plainError;
          }
          if (!(plainError instanceof ApiError) || plainError.status !== 404) {
            throw plainError;
          }
        }
      } else if (error.status !== 404 || companyId == null || actorId == null) {
        // Do not silently hide 401/403/500 authorization or server failures on status/me.
        throw error;
      }
    } else {
      throw error;
    }
  }

  // Alternative consolidated endpoint ONLY when status/me did not return contentHtml (or returned 404).
  if (companyId == null || actorId == null) {
    if (primaryDetail) {
      return primaryDetail;
    }
    throw new InvalidUserPolicyResponseError("Policy identity is unavailable.");
  }

  const altPath = buildConsolidatedPolicyStatusPath(
    normalizedModule,
    companyId,
    actorId,
  );
  const altTimeout = withRequestTimeout(signal);
  try {
    let rawAlt: unknown;
    try {
      rawAlt = await apiRequest<unknown>(altPath, {
        method: "GET",
        token,
        signal: altTimeout.signal,
        cache: "no-store",
      });
    } catch (altQueryError) {
      if (!isRejectedIncludeContentQueryError(altQueryError)) {
        throw altQueryError;
      }
      const plainAltPath = altPath.replace(/\?includeContent=true$/, "");
      rawAlt = await apiRequest<unknown>(plainAltPath, {
        method: "GET",
        token,
        signal: altTimeout.signal,
        cache: "no-store",
      });
    }

    const altDetail = parsePolicyDetailResponse(
      rawAlt,
      normalizedModule,
      actorId,
      companyId,
      true,
    );

    assertPolicyDetailVersionMatch(
      altDetail,
      expectedPolicyId ?? primaryDetail?.policyId ?? null,
      expectedVersion ?? primaryDetail?.version ?? null,
    );

    if (__DEV__) {
      console.info(
        "[USER_POLICY] Detail alternative response",
        JSON.stringify({
          path: altPath,
          httpStatus: 200,
          keys: summarizeResponseKeys(rawAlt),
          policyId: altDetail.policyId,
          moduleName: altDetail.moduleName,
          version: altDetail.version,
          responseStatus: altDetail.responseStatus,
          contentHtmlLength: altDetail.contentHtml.length,
        }),
      );
    }

    if (!primaryDetail) {
      return altDetail;
    }

    return {
      ...altDetail,
      ...primaryDetail,
      contentHtml: altDetail.contentHtml.trim()
        ? altDetail.contentHtml
        : primaryDetail.contentHtml,
      respondedAt: primaryDetail.respondedAt ?? altDetail.respondedAt,
      source: primaryDetail.source ?? altDetail.source,
    };
  } catch (altError) {
    if (altTimeout.didTimeout()) {
      if (primaryDetail) {
        return primaryDetail;
      }
      throw new Error("The policy detail request timed out. Please try again.");
    }
    if (
      signal?.aborted ||
      altError instanceof UserPolicyIdentityMismatchError ||
      altError instanceof PolicyVersionMismatchError
    ) {
      throw altError;
    }

    if (__DEV__) {
      console.info(
        "[USER_POLICY] Detail alternative error",
        JSON.stringify({
          path: altPath,
          httpStatus: altError instanceof ApiError ? altError.status : null,
          message: altError instanceof Error ? altError.message : String(altError),
          primaryRejectedIncludeContent,
        }),
      );
    }

    if (primaryDetail) {
      // Primary status/me returned 200 with metadata; return it so detail screen shows
      // metadata + "Policy content is currently unavailable. Please try again later."
      return primaryDetail;
    }

    throw altError;
  } finally {
    altTimeout.cleanup();
  }
}

export type EmployeePolicyListResponse = {
  actorId: number;
  companyId: number;
  total: number;
  data: UserPolicyItem[];
};

async function getEmployeePolicyCategoryList(
  category: "approved" | "pending" | "rejected" | "acknowledged",
  companyId: number,
  actorId: number,
  token: string | null,
  signal?: AbortSignal,
): Promise<EmployeePolicyListResponse> {
  const timeout = withRequestTimeout(signal);
  try {
    const raw = await apiRequest<unknown>(
      `/user-policies/${category}/${companyId}/${actorId}`,
      {
        method: "GET",
        token,
        signal: timeout.signal,
        cache: "no-store",
      },
    );

    if (!raw || typeof raw !== "object") {
      throw new InvalidUserPolicyResponseError("Invalid policy list response.");
    }

    const record = raw as Record<string, unknown>;
    if (record.actorId !== actorId || record.companyId !== companyId) {
      throw new UserPolicyIdentityMismatchError();
    }

    const items = Array.isArray(record.data)
      ? filterAndOrderApplicablePolicies(record.data)
      : [];

    return {
      actorId,
      companyId,
      total: typeof record.total === "number" ? record.total : items.length,
      data: items,
    };
  } finally {
    timeout.cleanup();
  }
}

export function getApprovedUserPolicies(
  companyId: number,
  actorId: number,
  token: string | null,
  signal?: AbortSignal,
) {
  return getEmployeePolicyCategoryList("approved", companyId, actorId, token, signal);
}

export function getPendingUserPolicies(
  companyId: number,
  actorId: number,
  token: string | null,
  signal?: AbortSignal,
) {
  return getEmployeePolicyCategoryList("pending", companyId, actorId, token, signal);
}

export function getRejectedUserPolicies(
  companyId: number,
  actorId: number,
  token: string | null,
  signal?: AbortSignal,
) {
  return getEmployeePolicyCategoryList("rejected", companyId, actorId, token, signal);
}

export function getAcknowledgedUserPolicies(
  companyId: number,
  actorId: number,
  token: string | null,
  signal?: AbortSignal,
) {
  return getEmployeePolicyCategoryList("acknowledged", companyId, actorId, token, signal);
}

export async function submitUserPolicyResponse(
  policy: Pick<
    PolicyDetailItem,
    "policyId" | "moduleName" | "version" | "status" | "responseType"
  >,
  action: UserPolicyRequiredAction,
  expectedActorId: number,
  expectedCompanyId: number,
  token: string | null,
  signal?: AbortSignal,
): Promise<UserPolicyReceipt | null> {
  if (policy.status !== "PUBLISHED") {
    throw new InvalidUserPolicyResponseError("Cannot accept an unpublished policy.");
  }

  const path = `/policy-responses/${policy.moduleName}/${action}`;
  const payload = {
    policyId: policy.policyId,
    version: policy.version,
  };

  if (__DEV__) {
    console.info(
      "[USER_POLICY] Submitting response",
      JSON.stringify({
        path,
        responseType: policy.responseType ?? null,
        body: payload,
      }),
    );
  }

  const timeout = withRequestTimeout(signal);
  try {
    const response = await apiRequest<unknown>(
      path,
      {
        method: "POST",
        token,
        signal: timeout.signal,
        body: JSON.stringify(payload),
      },
    );

    const receipt = validatePolicyReceipt(
      response,
      policy,
      expectedActorId,
      expectedCompanyId,
    );

    if (__DEV__) {
      console.info(
        "[USER_POLICY] Response saved",
        JSON.stringify({
          path,
          receipt,
        }),
      );
    }

    return receipt;
  } catch (error) {
    if (timeout.didTimeout()) {
      throw new Error("Submitting policy response timed out.");
    }
    throw error;
  } finally {
    timeout.cleanup();
  }
}

/**
 * Only call on explicit employee rejection where permitted by policy rules.
 * Never call automatically on modal close, back press, or network error.
 */
export async function rejectUserPolicy(
  policy: Pick<PolicyDetailItem, "policyId" | "moduleName" | "version">,
  expectedActorId: number,
  expectedCompanyId: number,
  token: string | null,
  signal?: AbortSignal,
): Promise<UserPolicyReceipt | null> {
  const timeout = withRequestTimeout(signal);
  try {
    const response = await apiRequest<unknown>(
      `/policy-responses/${policy.moduleName}/reject`,
      {
        method: "POST",
        token,
        signal: timeout.signal,
        body: JSON.stringify({
          policyId: policy.policyId,
          version: policy.version,
        }),
      },
    );

    return validatePolicyReceipt(
      response,
      policy,
      expectedActorId,
      expectedCompanyId,
    );
  } finally {
    timeout.cleanup();
  }
}

export async function submitOutstandingUserPolicies(params: {
  policies: readonly UserPolicyItem[];
  actorId: number;
  companyId: number;
  token: string | null;
}): Promise<SubmitOutstandingPoliciesResult> {
  const { policies, actorId, companyId, token } = params;

  return orchestratePolicyAcceptance(policies, {
    submitPolicy: (policy, action) =>
      submitUserPolicyResponse(
        policy,
        action,
        actorId,
        companyId,
        token,
      ),
    fetchStatus: () => getUserPoliciesStatus(companyId, actorId, token),
  });
}

export async function getPublishedGpsAttendancePolicy(
  companyId: number,
  actorId: number,
  token: string | null,
  signal?: AbortSignal,
): Promise<PolicyDetailItem | null> {
  const path = `/feature-disclosures/status/${companyId}/${actorId}`;
  const timeout = withRequestTimeout(signal);

  try {
    const raw = await apiRequest<unknown>(path, {
      method: "GET",
      token,
      signal: timeout.signal,
      cache: "no-store",
    });

    return extractPublishedGpsAttendancePolicy(raw, actorId, companyId);
  } catch (error) {
    if (timeout.didTimeout()) {
      throw new Error("The GPS policy status request timed out. Please try again.");
    }
    throw error;
  } finally {
    timeout.cleanup();
  }
}

async function fetchGpsAttendanceConsentDecision(params: {
  companyId: number;
  actorId: number;
  token: string | null;
  signal?: AbortSignal;
}): Promise<GpsAttendanceConsentDecision> {
  const { companyId, actorId, token, signal } = params;
  const path = `/feature-disclosures/status/${companyId}/${actorId}`;
  const timeout = withRequestTimeout(signal);

  try {
    const raw = await apiRequest<unknown>(path, {
      method: "GET",
      token,
      signal: timeout.signal,
      cache: "no-store",
    });

    if (__DEV__) {
      const rawRecord =
        raw && typeof raw === "object" && !Array.isArray(raw)
          ? (raw as Record<string, unknown>)
          : null;
      const rawData = rawRecord && Array.isArray(rawRecord.data) ? rawRecord.data : null;
      console.info(
        "[GPS_POLICY] Raw status response",
        JSON.stringify({
          path,
          expectedActorId: actorId,
          expectedCompanyId: companyId,
          keys: summarizeResponseKeys(raw),
          actorId: rawRecord?.actorId ?? null,
          companyId: rawRecord?.companyId ?? null,
          requiresAcceptance: rawRecord?.requiresAcceptance ?? null,
          dataCount: rawData ? rawData.length : null,
          items: rawData
            ? rawData.map((entry) => {
                if (!entry || typeof entry !== "object") return typeof entry;
                const item = entry as Record<string, unknown>;
                return {
                  keys: Object.keys(item),
                  policyId: item.policyId ?? null,
                  moduleName: item.moduleName ?? null,
                  status: item.status ?? null,
                  version: item.version ?? null,
                  effectiveFrom: item.effectiveFrom ?? null,
                  responseType: item.responseType ?? null,
                  responseStatus: item.responseStatus ?? null,
                  requiresResponse: item.requiresResponse ?? null,
                  contentHtmlLength:
                    typeof item.contentHtml === "string" ? item.contentHtml.length : 0,
                };
              })
            : null,
        }),
      );
    }

    const decision = parseGpsAttendanceStatusResponse(raw, actorId, companyId);

    if (__DEV__) {
      console.info(
        "[GPS_POLICY] Status loaded",
        JSON.stringify({
          path,
          actorId,
          companyId,
          status: decision.status,
          policyId: decision.policy.policyId,
          version: decision.policy.version,
          responseType: decision.policy.responseType ?? null,
          responseStatus: decision.policy.responseStatus,
          requiresResponse: decision.policy.requiresResponse,
          contentHtmlLength: decision.policy.contentHtml.length,
        }),
      );
    }

    return decision;
  } catch (error) {
    if (timeout.didTimeout()) {
      throw new Error("The GPS policy status request timed out. Please try again.");
    }
    throw error;
  } finally {
    timeout.cleanup();
  }
}

async function ensureGpsPolicyHtmlIfRequired(
  decision: GpsAttendanceConsentDecision,
  params: {
    companyId: number;
    actorId: number;
    token: string | null;
    signal?: AbortSignal;
  },
): Promise<GpsAttendanceConsentDecision> {
  if (decision.status !== "REQUIRES_CONSENT" || decision.policy.contentHtml.trim()) {
    return decision;
  }

  try {
    const detail = await getPolicyDetail({
      moduleName: "GPS_ATTENDANCE",
      token: params.token,
      companyId: params.companyId,
      actorId: params.actorId,
      expectedPolicyId: decision.policy.policyId,
      expectedVersion: decision.policy.version,
      signal: params.signal,
    });

    if (detail.contentHtml.trim()) {
      return {
        ...decision,
        policy: {
          ...decision.policy,
          contentHtml: detail.contentHtml,
        },
      };
    }
  } catch (error) {
    if (
      params.signal?.aborted ||
      error instanceof UserPolicyIdentityMismatchError ||
      error instanceof PolicyVersionMismatchError
    ) {
      throw error;
    }
  }

  throw new InvalidUserPolicyResponseError(
    "GPS Attendance Disclosure policy content is currently unavailable. Please contact HR support.",
  );
}

export async function checkGpsAttendanceConsentStatus(params: {
  companyId: number;
  actorId: number;
  token: string | null;
  signal?: AbortSignal;
}): Promise<GpsAttendanceConsentDecision> {
  const decision = await fetchGpsAttendanceConsentDecision(params);
  return ensureGpsPolicyHtmlIfRequired(decision, params);
}

export async function submitAndVerifyGpsAttendanceConsent(params: {
  policy: PolicyDetailItem;
  actorId: number;
  companyId: number;
  token: string | null;
  signal?: AbortSignal;
}): Promise<SubmitGpsConsentResult> {
  const { policy, actorId, companyId, token, signal } = params;

  return orchestrateGpsConsentAcceptance(policy, {
    submitPolicy: (targetPolicy, action) =>
      submitUserPolicyResponse(
        targetPolicy,
        action,
        actorId,
        companyId,
        token,
        signal,
      ),
    fetchStatus: async () => {
      const decision = await fetchGpsAttendanceConsentDecision({
        companyId,
        actorId,
        token,
        signal,
      });
      return ensureGpsPolicyHtmlIfRequired(decision, {
        companyId,
        actorId,
        token,
        signal,
      });
    },
  });
}

export { resolveRequiredResponseAction };
