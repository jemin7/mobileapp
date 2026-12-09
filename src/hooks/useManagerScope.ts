import { useQuery } from "@tanstack/react-query";

import { isCompanyAdmin } from "../api/auth";
import { employeeModuleAccessOptions, managerScopeOptions } from "./managerQueryOptions";
import { useAuth } from "../auth/AuthProvider";

export function useManagerScope(enabled = true) {
  const { user, accessToken } = useAuth();

  const employeeId = user?.employee?.id ?? user?.id ?? null;

  const managerScopeQuery = useQuery({
    ...managerScopeOptions(employeeId, accessToken),
    enabled: Boolean(enabled && employeeId && accessToken),
  });

  return {
    data: managerScopeQuery.data ?? null,

    hasReportees: managerScopeQuery.data?.hasReportees === true,

    canUseTeamAttendance: managerScopeQuery.data?.canUseTeamAttendance === true,

    isLoading: managerScopeQuery.isLoading,

    isError: managerScopeQuery.isError,

    error: managerScopeQuery.error,

    refetch: managerScopeQuery.refetch,
  };
}

export function useEmployeeModuleAccess(enabled = true) {
  const { user, accessToken } = useAuth();
  const employeeId = user?.employee?.id ?? null;

  const accessQuery = useQuery({
    ...employeeModuleAccessOptions(employeeId, user?.companyID, accessToken),
    enabled: Boolean(enabled && employeeId && accessToken),
  });

  return {
    data: accessQuery.data ?? null,
    isCompanyOwner: accessQuery.data?.isCompanyOwner === true || isCompanyAdmin(user),
    isLoading: accessQuery.isLoading,
    isError: accessQuery.isError,
    error: accessQuery.error,
    refetch: accessQuery.refetch,
  };
}
