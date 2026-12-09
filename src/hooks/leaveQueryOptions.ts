import { queryOptions } from "@tanstack/react-query";
import { getEmployeeLeavePolicy } from "../api/leave";
import { getTeamLeaveApprovals } from "../api/approvals";

export function employeeLeavePolicyOptions(employeeId: number, token: string | null) {
  return queryOptions({
    queryKey: ["leave", "policy", employeeId] as const,
    queryFn: () => getEmployeeLeavePolicy(employeeId, token),
    staleTime: 10 * 60_000,
    gcTime: 20 * 60_000,
  });
}

export function employeeLeaveRequestsOptions(employeeId: number | null, token: string | null) {
  return queryOptions({
    queryKey: ["leave", "requests", employeeId] as const,
    queryFn: () => {
      if (!employeeId || !token) throw new Error("Employee information is unavailable.");
      return getTeamLeaveApprovals(employeeId, token);
    },
    staleTime: 30_000,
    retry: 1,
  });
}
