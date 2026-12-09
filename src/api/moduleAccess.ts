import { apiRequest } from "./client";

export type MobileModule =
  | "ATTENDANCE"
  | "GEO_MARKING_ATTENDANCE"
  | "GEO_ROUTE_ATTENDANCE"
  | "OVERTIME"
  | "NOTICE"
  | "REIMBURSEMENT"
  | "PAYROLL"
  | "CHAT"
  | "TASK"
  | "SITE_VISIT_TASK";

export type EmployeeModulePermission = {
  moduleKey: string;
  canView: boolean;
  canCreate: boolean;
  canEdit: boolean;
  canDelete: boolean;
};

export type EmployeeModuleAccess = {
  manageEmployeeId: number;
  companyId: number | null;
  hasExplicitPermissions: boolean;
  isCompanyOwner: boolean;
  ownerTitle: string | null;
  name: string;
  permissions: EmployeeModulePermission[];
  hasAnyCompanyAccess: boolean;
};

export async function getMobileSettings(token: string | null) {
  const settings = await apiRequest<{ mobileModules: MobileModule[] }>("/subscription/mobile-settings", {
    method: "GET",
    cache: "no-store",
    token,
  });

  if (!settings || !Array.isArray(settings.mobileModules) ||
      settings.mobileModules.some((module) => typeof module !== "string")) {
    throw new Error("The server returned invalid mobile settings.");
  }

  return settings;
}

export function getEmployeeModuleAccess(token: string | null) {
  return apiRequest<EmployeeModuleAccess>("/employee-permissions/me", {
    method: "GET",
    token,
  });
}
