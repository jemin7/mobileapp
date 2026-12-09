import { apiRequest } from "./client";
import { hasEmployeeMobileAccess, isCompanyAdmin, type EmployeeUser } from "./auth";

export type MobileAppPolicy = {
  id: number;
  moduleName: string;
  logicalModuleKey?: string;
  moduleKey?: string;
  versionName: string;
  description?: string | null;
  bodyHtml: string;
};

const employeePolicyPath = "/mobile-app-policies/employee";
const featurePolicies = {
  GPS_CONSENT: "GPS attendance disclosure",
  CHAT_CONSENT: "Chat & Acceptable Use Policy",
  PRIVACY_NOTICE: "Employee Data Privacy Notice",
} as const;

type FeaturePolicyKey = keyof typeof featurePolicies;

function policyKey(policy: { logicalModuleKey?: string; moduleKey?: string }) {
  return (policy.logicalModuleKey ?? policy.moduleKey)?.trim().toUpperCase();
}

const accessAgreementRoles = new Set(["HR_ADMIN", "PAYROLL_ADMIN", "COMPANY_ADMIN"]);

export function canViewAccessAgreement(user: EmployeeUser | null) {
  if (!hasEmployeeMobileAccess(user)) return false;
  if (isCompanyAdmin(user)) return true;

  const normalizeRole = (value?: string) => value?.trim().toUpperCase().replace(/[\s-]+/g, "_") ?? "";
  return accessAgreementRoles.has(normalizeRole(user.role)) ||
    accessAgreementRoles.has(normalizeRole(user.employee?.designation));
}

export function isAccessAgreementPolicy(policy: MobileAppPolicy) {
  return policyKey(policy) === "ACCESS_AGREEMENT";
}

export function isFeatureConsentPolicy(policy: MobileAppPolicy) {
  const key = policyKey(policy);
  return key != null && Object.hasOwn(featurePolicies, key);
}

export async function getFeatureConsent(
  key: FeaturePolicyKey,
  token: string,
  signal?: AbortSignal,
) {
  const status = await apiRequest<{ logicalModuleKey?: string; isAgree: boolean }[]>(
    `${employeePolicyPath}/status`,
    { token, signal, cache: "no-store" },
  );
  const match = (policy: { logicalModuleKey?: string; moduleKey?: string }) => policyKey(policy) === key;
  const current = Array.isArray(status) ? status.find(match) : undefined;
  if (current?.isAgree === true) return null;
  if (!current || current.isAgree !== false) {
    throw new Error(`${featurePolicies[key]} is unavailable. Ask your company administrator to check it.`);
  }

  const pending = await getPendingMobilePolicies(token, signal);
  const consent = pending.find(match);
  if (!consent) throw new Error(`Couldn’t verify the ${featurePolicies[key]}. Please try again.`);
  return consent;
}

export function getGpsAttendanceConsent(token: string) {
  return getFeatureConsent("GPS_CONSENT", token);
}

export function getPendingMobilePolicies(token: string, signal?: AbortSignal) {
  return getMobilePolicies(`${employeePolicyPath}/pending`, token, signal);
}

export function getActiveMobilePolicies(token: string, signal?: AbortSignal) {
  return getMobilePolicies("/mobile-app-policies/active", token, signal);
}

async function getMobilePolicies(
  path: string,
  token: string,
  signal?: AbortSignal,
): Promise<MobileAppPolicy[]> {
  const policies = await apiRequest<MobileAppPolicy[]>(path, {
    token,
    signal,
    cache: "no-store",
  });

  if (
    !Array.isArray(policies) ||
    policies.some(
      (policy) =>
        !policy ||
        !Number.isSafeInteger(policy.id) ||
        policy.id <= 0 ||
        typeof policy.moduleName !== "string" ||
        typeof policy.versionName !== "string" ||
        typeof policy.bodyHtml !== "string" ||
        !policy.bodyHtml.trim(),
    )
  ) {
    throw new Error("The server did not return a valid agreement.");
  }

  return policies;
}

export async function agreeToMobilePolicy(policyId: number, token: string) {
  const receipt = await apiRequest<{ mobileAppPolicyId: number; isAgree: boolean }>(
    `${employeePolicyPath}/agree`,
    {
      method: "POST",
      token,
      body: JSON.stringify({ mobileAppPolicyId: policyId, isAgree: true }),
    },
  );

  if (receipt?.mobileAppPolicyId !== policyId || receipt.isAgree !== true) {
    throw new Error("The server did not confirm the agreement.");
  }
}
