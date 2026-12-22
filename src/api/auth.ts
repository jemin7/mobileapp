import { API_TIMEOUT_DEFAULTS, apiRequest } from "./client";
export type EmployeeUser = {
  id: number;
  username: string;
  role: string;
  type: string;
  mustChangePassword?: boolean;
  isCompanyOwner?: boolean;
  ownerTitle?: string | null;

  employee?: {
    id: number;
    employeeID: string;
    firstName?: string;
    lastName?: string;
    email?: string;
    phone?: string;
    department?: string;
    designation?: string;
    company?: string;
    branch?: string;
    allowCreateTaskOnMobile?: boolean;
    pwaShowLeaveBalance?: boolean;
    pwaShowLoanAdvances?: boolean;
  };

  serviceProviderID?: number | null;
  companyID?: number | null;
  activeCompanyID?: number;
  company?: { companyName: string };
  branchesID?: number | null;
};

export function isCompanyAdmin(user: EmployeeUser | null | undefined): boolean {
  if (!user) return false;
  if (user.isCompanyOwner === true) return true;
  const role = user.role
    ?.trim()
    .toUpperCase()
    .replace(/[\s-]+/g, "_");
  return role === "COMPANY_ADMIN" || role === "COMPANY_OWNER" || role === "MULTI_COMPANY_ADMIN";
}

export function isMobileAdminAccount(user: EmployeeUser | null | undefined): boolean {
  return user?.type?.toLowerCase() === "user" && isCompanyAdmin(user);
}

export function hasEmployeeMobileAccess(
  user: EmployeeUser | null | undefined,
): user is EmployeeUser {
  if (!user) return false;
  if (user.type?.toLowerCase() === "employee") return true;

  const employeeId = user.employee?.id;
  return (
    isMobileAdminAccount(user) &&
    typeof employeeId === "number" &&
    Number.isSafeInteger(employeeId) &&
    employeeId > 0
  );
}

export type MobileTokenResponse = {
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
};

export type LoginResponse = MobileTokenResponse & {
  user: EmployeeUser;
};
export type ForgotPasswordResponse = {
  message: string;
  resetToken: string;
  maskedEmail?: string;
};

export type VerifyForgotPasswordResponse = {
  message?: string;
};

export async function login(username: string, password: string): Promise<LoginResponse> {
  return apiRequest<LoginResponse>("/api/mobile/v1/auth/login", {
    method: "POST",
    timeoutMs: API_TIMEOUT_DEFAULTS.authMs,
    body: JSON.stringify({
      username,
      password,
    }),
  });
}

export async function refreshMobileSession(
  refreshToken: string,
  signal?: AbortSignal,
): Promise<MobileTokenResponse> {
  return apiRequest<MobileTokenResponse>("/api/mobile/v1/auth/refresh", {
    method: "POST",
    timeoutMs: API_TIMEOUT_DEFAULTS.authMs,
    body: JSON.stringify({ refreshToken }),
    signal,
    skipAuth: true,
  });
}

export async function forgotPassword(emailOrMobile: string) {
  return apiRequest<ForgotPasswordResponse>("/api/mobile/v1/auth/forgot-password", {
    method: "POST",
    timeoutMs: API_TIMEOUT_DEFAULTS.authMs,
    body: JSON.stringify({
      emailOrMobile,
    }),
  });
}

export async function verifyForgotPassword(data: {
  resetToken: string;
  otp: string;
  newPassword: string;
  confirmPassword: string;
}) {
  return apiRequest<VerifyForgotPasswordResponse>("/api/mobile/v1/auth/forgot-password/verify", {
    method: "POST",
    timeoutMs: API_TIMEOUT_DEFAULTS.authMs,
    body: JSON.stringify(data),
  });
}

export async function changeEmployeePassword(
  employeeId: number,
  oldPassword: string,
  newPassword: string,
  token: string,
): Promise<void> {
  await apiRequest(`/manage-emp/${employeeId}/change-password`, {
    method: "POST",
    timeoutMs: API_TIMEOUT_DEFAULTS.authMs,
    token,
    body: JSON.stringify({ oldPassword, newPassword }),
  });
}

export async function logout(refreshToken: string | null) {
  if (!refreshToken) return;

  await apiRequest<{ ok: boolean }>("/api/mobile/v1/auth/logout", {
    method: "POST",
    timeoutMs: API_TIMEOUT_DEFAULTS.authMs,
    body: JSON.stringify({ refreshToken }),
    skipAuth: true,
  });
}
