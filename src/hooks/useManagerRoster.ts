import { queryOptions, useInfiniteQuery, useMutation, useQuery, useQueryClient, type InfiniteData } from "@tanstack/react-query";

import { useAuth } from "../auth/AuthProvider";
import type { CursorPage } from "../api/cursorPage";
import {
  assignManagerRoster,
  deleteManagerRosterAssignment,
  getReporteeRosterDays,
  getReporteeRosterPage,
  getRosterWorkShifts,
  type ManagerRosterAssignmentPayload,
  type ManagerRosterEmployee,
} from "../api/managerRoster";
import { employeeLeaveRequestsOptions } from "./leaveQueryOptions";
import { useManagerScope } from "./useManagerScope";

function reporteeDaysOptions(managerId: number | null, employeeId: number, token: string) {
  return queryOptions({
    queryKey: ["manager-roster", managerId, "days", employeeId] as const,
    queryFn: ({ signal }) => getReporteeRosterDays(employeeId, token, signal),
    staleTime: 30_000,
  });
}

export function useManagerRoster(loadWorkShifts: boolean, range: { from: string; to: string }, search: string) {
  const { user, accessToken } = useAuth();
  const managerId = user?.employee?.id ?? user?.id ?? null;
  const queryClient = useQueryClient();
  const { data: managerScope } = useManagerScope();
  const totalEmployees = managerScope?.directReporteeIds
    ? new Set(managerScope.directReporteeIds.filter((id) => id !== managerId)).size
    : undefined;

  const rosterKey = ["manager-roster", managerId, "pages", range.from, range.to, search] as const;
  type RosterPage = CursorPage<ManagerRosterEmployee>;
  const directory = useInfiniteQuery<RosterPage, Error, InfiniteData<RosterPage, string | null>, typeof rosterKey, string | null>({
    queryKey: rosterKey,
    initialPageParam: null as string | null,
    getNextPageParam: (page) => page.nextCursor ?? undefined,
    queryFn: ({ pageParam, signal }) => {
      if (!accessToken) throw new Error("Sign in to view your reportee roster.");
      return getReporteeRosterPage(accessToken, range.from, range.to, search, pageParam, signal);
    },
    enabled: Boolean(managerId && accessToken),
    staleTime: 30_000,
  });

  const reportees = [...new Map(
    (directory.data?.pages ?? []).flatMap((page) => page.items.map((employee) => [employee.id, employee] as const)),
  ).values()].filter((employee) => employee.id !== managerId);
  const directReporteeIds = new Set(reportees.map((employee) => employee.id));
  const companyId = user?.companyID;
  const workShifts = useQuery({
    queryKey: ["roster-work-shifts", companyId, managerId],
    queryFn: ({ signal }) => {
      if (!accessToken || !companyId) {
        throw new Error("Your company could not be identified for work shifts.");
      }

      return getRosterWorkShifts(companyId, accessToken, signal);
    },
    enabled: Boolean(loadWorkShifts && accessToken && directReporteeIds.size),
    staleTime: 5 * 60_000,
  });

  const assignMutation = useMutation({
    mutationFn: (payload: ManagerRosterAssignmentPayload) => {
      if (!accessToken) throw new Error("Sign in to assign rosters.");
      if (!directReporteeIds.has(payload.employeeID)) {
        throw new Error("You can assign rosters for your direct reportees.");
      }
      return assignManagerRoster(payload, accessToken);
    },
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: ["manager-roster", managerId] }),
  });

  const deleteMutation = useMutation({
    mutationFn: (assignmentId: number) => {
      if (!accessToken) throw new Error("Sign in to remove roster assignments.");
      return deleteManagerRosterAssignment(assignmentId, accessToken);
    },
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: ["manager-roster", managerId] }),
  });

  async function checkAssignmentConflicts(
    employees: typeof reportees,
    fromDate: string,
    toDate: string,
  ) {
    if (!accessToken || !managerId) throw new Error("Sign in to assign rosters.");

    const [leave, ...rosters] = await Promise.all([
      queryClient.fetchQuery({ ...employeeLeaveRequestsOptions(managerId, accessToken), staleTime: 0 }),
      ...employees.map((employee) => queryClient.fetchQuery({
        ...reporteeDaysOptions(managerId, employee.id, accessToken),
        staleTime: 0,
      })),
    ]);

    for (const [index, employee] of employees.entries()) {
      const name = [employee.employeeFirstName, employee.employeeLastName].filter(Boolean).join(" ") || employee.employeeID || `Employee #${employee.id}`;
      const existing = rosters[index]?.days.find((day) => {
        const date = day.workDate.slice(0, 10);
        return fromDate <= date && date <= toDate;
      });
      if (existing) {
        throw new Error(`${name} already has an assignment on ${existing.workDate.slice(0, 10)}. Remove it before assigning a new roster.`);
      }

      const approvedLeave = leave.some((request) => {
        if (request.manageEmployeeID !== employee.id || request.status.trim().toLowerCase() !== "approved") {
          return false;
        }

        let entries: unknown = request.dayStatuses;
        if (typeof entries === "string") {
          try {
            entries = JSON.parse(entries);
          } catch {
            entries = null;
          }
        }
        if (Array.isArray(entries) && entries.length > 0) {
          return entries.some((entry) => {
            const date = typeof entry?.date === "string" ? entry.date.slice(0, 10) : "";
            return fromDate <= date && date <= toDate;
          });
        }

        return request.fromDate.slice(0, 10) <= toDate && request.toDate.slice(0, 10) >= fromDate;
      });
      if (approvedLeave) {
        throw new Error(`${name} has approved leave in the selected date range.`);
      }
    }
  }

  const refreshRoster = async () => {
    if (!managerId || !accessToken) return;
    const existing = queryClient.getQueryData<InfiniteData<RosterPage, string | null>>(rosterKey);
    if (existing && existing.pages.length > 1) {
      queryClient.setQueryData<InfiniteData<RosterPage, string | null>>(rosterKey, {
        pages: existing.pages.slice(0, 1),
        pageParams: existing.pageParams.slice(0, 1),
      });
    }
    await directory.refetch({ cancelRefetch: false });
  };

  return {
    employees: reportees,
    totalEmployees,
    hasMore: directory.hasNextPage,
    loadMore: () => {
      if (directory.hasNextPage && !directory.isFetching) {
        void directory.fetchNextPage({ cancelRefetch: false });
      }
    },
    directReporteeIds,
    workShifts,
    isLoading: directory.isLoading,
    isError: directory.isError,
    error: directory.error,
    isFetchingMore: directory.isFetchingNextPage,
    isFetchMoreError: directory.isFetchNextPageError,
    isRefreshing: directory.isRefetching,
    refetch: refreshRoster,
    checkAssignmentConflicts,
    assignMutation,
    deleteMutation,
  };
}
