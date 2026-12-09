import { queryOptions } from "@tanstack/react-query";
import { getEmployeeModuleAccess } from "../api/moduleAccess";
import { getManagerDirectReportees, getManagerScope } from "../api/team";

export function managerScopeOptions(employeeId: number | null, token: string | null) {
  return queryOptions({
    queryKey: ["manager-scope", employeeId] as const,
    queryFn: () => {
      if (!employeeId || !token) throw new Error("Employee information is unavailable.");
      return getManagerScope(token);
    },
    staleTime: 60_000,
    retry: 1,
  });
}

export function employeeModuleAccessOptions(
  employeeId: number | null,
  companyId: number | null | undefined,
  token: string | null,
) {
  return queryOptions({
    queryKey: ["employee-module-access", employeeId, companyId] as const,
    queryFn: () => {
      if (!employeeId || !token) throw new Error("Employee information is unavailable.");
      return getEmployeeModuleAccess(token);
    },
    staleTime: 60_000,
    retry: 1,
  });
}

export function directReporteeStatusOptions(employeeId: number | null, token: string | null) {
  return queryOptions({
    queryKey: ["manager-direct-reportees", employeeId] as const,
    queryFn: async () => {
      if (!employeeId || !token) throw new Error("Employee information is unavailable.");
      const reportees = await getManagerDirectReportees(token);
      return reportees.filter((employee) => employee.id !== employeeId);
    },
    staleTime: 30_000,
    retry: 1,
  });
}
