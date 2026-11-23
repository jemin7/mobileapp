import { apiRequest } from "./client";

export type MobileAppPolicy = {
  id: number;
  moduleName: string;
  versionName: string;
  description?: string | null;
  bodyHtml: string;
};

const employeePolicyPath = "/mobile-app-policies/employee";

export async function getPendingMobilePolicies(
  token: string,
  signal?: AbortSignal,
): Promise<MobileAppPolicy[]> {
  const policies = await apiRequest<MobileAppPolicy[]>(`${employeePolicyPath}/pending`, {
    token,
    signal,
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
