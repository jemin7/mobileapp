import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { useAuth } from "../auth/AuthProvider";
import { useManagerScope } from "./useManagerScope";
import { useManagerTeamDirectory } from "./useManagerTeamDirectory";
import type { TeamAttendanceMember } from "../api/team";

import {
  getManagerRoster,
  assignManagerRoster,
  deleteManagerRosterAssignment,
  type ManagerRosterAssignmentPayload,
  type ManagerRosterEmployee,
} from "../api/managerRoster";

export function useManagerRoster(fromDate: string, toDate: string) {
  const { user, accessToken } = useAuth();
  const employeeId = user?.employee?.id ?? user?.id ?? null;

  const {
    data: scope,
    hasReportees: scopeHasReportees,
    isLoading: isScopeLoading,
    isError: isScopeError,
    refetch: refetchScope,
  } = useManagerScope();

  const team = useManagerTeamDirectory();
  const reportees = new Map<number, TeamAttendanceMember>();

  for (const reportee of scope?.reportees ?? []) {
    if (reportee.id !== employeeId) reportees.set(reportee.id, reportee);
  }
  for (const member of team.members) {
    if (member.id !== employeeId) reportees.set(member.id, member);
  }

  const reporteeIds = [...new Set([
    ...(scope?.reporteeIds ?? []),
    ...(scope?.directReporteeIds ?? []),
    ...reportees.keys(),
  ])].filter((id) => id !== employeeId).sort((a, b) => a - b);
  const hasReportees = scopeHasReportees || reporteeIds.length > 0;
  const queryClient = useQueryClient();

  const rosterQuery = useQuery({
    queryKey: ["manager-roster", employeeId, fromDate, toDate, reporteeIds],

    queryFn: () => {
      if (!accessToken) {
        throw new Error("Your session has expired. Please log in again.");
      }

      return getManagerRoster(fromDate, toDate, accessToken, reporteeIds);
    },

    enabled: Boolean(
      employeeId && accessToken && hasReportees && !team.isLoading && fromDate && toDate,
    ),

    staleTime: 30_000,
    retry: 1,
  });

  const assignMutation = useMutation({
    mutationFn: (payload: ManagerRosterAssignmentPayload) => {
      if (!accessToken) {
        throw new Error("Your session has expired. Please log in again.");
      }

      return assignManagerRoster(payload, accessToken);
    },

    onSuccess: async () => {
      await queryClient.invalidateQueries({
        queryKey: ["manager-roster", employeeId],
      });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (assignmentId: number) => {
      if (!accessToken) {
        throw new Error("Your session has expired. Please log in again.");
      }

      return deleteManagerRosterAssignment(assignmentId, accessToken);
    },

    onSuccess: async () => {
      await queryClient.invalidateQueries({
        queryKey: ["manager-roster", employeeId],
      });
    },
  });

  const roster = rosterQuery.data;
  const employees = new Map(roster?.employees.map((employee) => [employee.id, employee]));

  for (const member of reportees.values()) {
    if (employees.has(member.id)) continue;

    const employee: ManagerRosterEmployee = {
      id: member.id,
      employeeID: member.employeeID ?? null,
      employeeFirstName: member.employeeFirstName ?? null,
      employeeLastName: member.employeeLastName ?? null,
      serviceProviderID: null,
      companyID: null,
      branchesID: null,
      departmentNameID: null,
      designationID: null,
      allowRotatingShift: false,
      departments: member.departmentName ? { departmentName: member.departmentName } : null,
      designations: member.designation ? { designation: member.designation } : null,
      rosterEmployeeID: null,
      days: [],
    };
    employees.set(member.id, employee);
  }

  return {
    data: roster ? { ...roster, employees: [...employees.values()] } : null,
    hasReportees,
    isScopeLoading: isScopeLoading || team.isLoading,
    isScopeError: isScopeError && !hasReportees,
    isLoading: rosterQuery.isLoading,
    isError: rosterQuery.isError,
    error: rosterQuery.error,
    isFetching: rosterQuery.isFetching || team.isRefetching,
    refetch: () =>
      Promise.all([
        refetchScope(),
        team.refetch(),
        ...(hasReportees ? [rosterQuery.refetch()] : []),
      ]),
    assignMutation,
    deleteMutation,
  };
}
