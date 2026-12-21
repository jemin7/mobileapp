import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { useManagerTeamDirectory } from "./useManagerTeamDirectory";
import {
  applyOffDutyStatusToTeamMember,
  getCompanyBranchDirectory,
  getManagerActiveShiftTeamMembers,
  getManagerTeamLateArrivals,
  getMissingEmployeeBranches,
  getTeamMemberBranch,
  type TeamAttendanceMember,
  type TeamLeaveApplication,
} from "../api/team";
import { useAuth } from "../auth/AuthProvider";
import { employeeLeaveRequestsOptions } from "./leaveQueryOptions";

function getTodayDateKey() {
  const today = new Date();
  const year = today.getFullYear();
  const month = String(today.getMonth() + 1).padStart(2, "0");
  const day = String(today.getDate()).padStart(2, "0");

  return `${year}-${month}-${day}`;
}

function getApprovedLeaveTypeToday(
  application: TeamLeaveApplication,
  today: string,
): string | null {
  const status = application.status.trim().toLowerCase();

  if (!["approved", "accepted", "partially approved"].includes(status)) {
    return null;
  }

  let dayStatuses: unknown = application.dayStatuses;

  if (typeof dayStatuses === "string") {
    try {
      dayStatuses = JSON.parse(dayStatuses);
    } catch {
      dayStatuses = null;
    }
  }

  if (Array.isArray(dayStatuses) && dayStatuses.length > 0) {
    const todayEntry = dayStatuses.find((day) => {
      if (!day || typeof day !== "object") return false;

      const record = day as {
        date?: unknown;
        status?: unknown;
      };

      return (
        typeof record.date === "string" && record.date.slice(0, 10) === today
      );
    }) as { status?: unknown } | undefined;

    const approvedDayStatus =
      typeof todayEntry?.status === "string" ? todayEntry.status.trim() : "";

    return approvedDayStatus || null;
  }

  const fromDate = application.fromDate?.slice(0, 10);
  const toDate = application.toDate?.slice(0, 10);

  if (fromDate && toDate && fromDate <= today && today <= toDate) {
    return application.appliedLeaveType?.trim() || "Leave";
  }

  return null;
}

export function useManagerTeamMembers() {
  const { user, accessToken } = useAuth();

  const employeeId = user?.employee?.id ?? user?.id ?? null;

  const team = useManagerTeamDirectory();

  const leaveQuery = useQuery({
    ...employeeLeaveRequestsOptions(employeeId, accessToken),
    enabled: Boolean(employeeId && accessToken),
  });

  const lateQuery = useQuery({
    queryKey: ["manager-team-late-arrivals", employeeId],

    queryFn: () => {
      if (!employeeId || !accessToken) {
        throw new Error("Employee information is unavailable.");
      }

      return getManagerTeamLateArrivals(accessToken);
    },

    enabled: Boolean(employeeId && accessToken),

    staleTime: 30 * 1000,

    retry: 1,
  });

  const onDutyQuery = useManagerOnDutyTeam();
  const today = getTodayDateKey();

  const lateEmployeeIds = new Set(lateQuery.data ?? []);
  const members = useMemo(() => {
    const leaveByEmployee = new Map<number, string>();
    const onDutyIds = onDutyQuery.data?.hasMemberList
      ? new Set(onDutyQuery.data.members.map((member) => member.id))
      : null;

    for (const application of leaveQuery.data ?? []) {
      const leaveType = getApprovedLeaveTypeToday(application, today);

      if (leaveType && !leaveByEmployee.has(application.manageEmployeeID)) {
        leaveByEmployee.set(application.manageEmployeeID, leaveType);
      }
    }

    return team.members.map((member) => {
      const leaveType = leaveByEmployee.get(member.id) ?? null;

      return applyOffDutyStatusToTeamMember(
        {
          ...member,
          isOnLeaveToday: member.isOnLeaveToday === true || Boolean(leaveType),
          leaveType,
          isLateArrival: member.isLateArrival === true || lateEmployeeIds.has(member.id),
        },
        onDutyIds,
      );
    });
  }, [team.members, leaveQuery.data, lateQuery.data, onDutyQuery.data, today]);

  const refetch = () =>
    Promise.all([
      team.refetch(),
      leaveQuery.refetch(),
      lateQuery.refetch(),
      onDutyQuery.refetch(),
    ]);

  return {
    totalEmployees: members.length,
    onLeaveToday: members.filter((member) => member.isOnLeaveToday === true)
      .length,
    attendanceAlerts: members.filter((member) => member.isLateArrival === true)
      .length,
    members,

    presentToday: members.filter(
      (member) =>
        member.statusLabel === "Checked in" ||
        member.statusLabel === "Checked out",
    ).length,

    absentToday: members.filter((member) => member.isAbsentToday === true)
      .length,

    isLoading: team.isLoading,
    isError: team.isError && !team.members.length,
    error: team.error,

    isRefetching:
      team.isRefetching || leaveQuery.isRefetching || lateQuery.isRefetching,
    refetch,
  };
}

export function useManagerOnDutyTeam() {
  const { user, accessToken } = useAuth();
  const employeeId = user?.employee?.id ?? user?.id ?? null;

  return useQuery({
    queryKey: ["manager-on-duty-team", employeeId],

    queryFn: async ({ signal }) => {
      if (!employeeId || !accessToken) {
        throw new Error("Employee information is unavailable.");
      }

      const { members, total, hasMemberList } = await getManagerActiveShiftTeamMembers(
        accessToken,
        signal,
      );
      const filtered = members.filter((employee) => employee.id !== user?.employee?.id);

      return {
        count: total ?? filtered.length,
        members: filtered,
        hasMemberList,
      };
    },

    enabled: Boolean(employeeId && accessToken),

    staleTime: 30 * 1000,

    retry: 1,
  });
}

export function useTeamBranchLookup(
  members: TeamAttendanceMember[],
  enabled = true,
) {
  const { user, accessToken } = useAuth();
  const companyId = user?.activeCompanyID ?? user?.companyID ?? null;

  const directoryQuery = useQuery({
    queryKey: ["company-branch-directory", companyId],
    queryFn: ({ signal }) => {
      if (!accessToken) {
        throw new Error("Sign in to load branches.");
      }
      return getCompanyBranchDirectory(accessToken, companyId, signal);
    },
    enabled: Boolean(accessToken && enabled),
    staleTime: 5 * 60_000,
    retry: 1,
  });

  const missingIds = useMemo(() => {
    if (!directoryQuery.isFetched) return [];
    const branchNameById = directoryQuery.data?.branchNameById ?? {};
    const employeeBranchById = directoryQuery.data?.employeeBranchById ?? {};
    const ids: number[] = [];

    for (const member of members) {
      const explicitName =
        member.branchName?.trim() ||
        member.branch?.trim() ||
        member.branches?.branchName?.trim() ||
        "";
      if (explicitName) continue;
      if (employeeBranchById[member.id]) continue;
      if (member.branchesID && branchNameById[member.branchesID]) continue;
      ids.push(member.id);
    }

    return [...new Set(ids)].sort((a, b) => a - b);
  }, [directoryQuery.isFetched, directoryQuery.data, members]);

  const missingIdsKey = missingIds.join(",");

  const fallbackQuery = useQuery({
    queryKey: ["employee-branches-fallback", companyId, missingIdsKey],
    queryFn: ({ signal }) => {
      if (!accessToken) {
        throw new Error("Sign in to load employee branches.");
      }
      return getMissingEmployeeBranches(
        missingIds,
        directoryQuery.data?.branchNameById ?? {},
        accessToken,
        signal,
      );
    },
    enabled: Boolean(accessToken && enabled && directoryQuery.isFetched && missingIds.length > 0),
    staleTime: 5 * 60_000,
    retry: 1,
  });

  const branchOptions = useMemo(() => {
    const options = new Set<string>(directoryQuery.data?.branchOptions ?? []);
    const branchNameById = directoryQuery.data?.branchNameById ?? {};
    const employeeBranchById = directoryQuery.data?.employeeBranchById ?? {};
    const fallbackById = fallbackQuery.data ?? {};

    for (const member of members) {
      const resolved =
        employeeBranchById[member.id] ||
        fallbackById[member.id] ||
        (member.branchesID ? branchNameById[member.branchesID] : undefined) ||
        getTeamMemberBranch(member);
      if (resolved) {
        options.add(resolved);
      }
    }

    return [...options].sort((a, b) => a.localeCompare(b));
  }, [directoryQuery.data, fallbackQuery.data, members]);

  const enrichMembers = useMemo(() => {
    const branchNameById = directoryQuery.data?.branchNameById ?? {};
    const employeeBranchById = directoryQuery.data?.employeeBranchById ?? {};
    const fallbackById = fallbackQuery.data ?? {};

    return (list: TeamAttendanceMember[]) =>
      list.map((member) => {
        const resolved =
          member.branchName?.trim() ||
          member.branch?.trim() ||
          member.branches?.branchName?.trim() ||
          employeeBranchById[member.id] ||
          fallbackById[member.id] ||
          (member.branchesID ? branchNameById[member.branchesID] : undefined) ||
          null;

        if (!resolved || resolved === member.branchName) {
          return member;
        }
        return {
          ...member,
          branchName: resolved,
        };
      });
  }, [directoryQuery.data, fallbackQuery.data]);

  return {
    branchOptions,
    enrichMembers,
    isLoading:
      directoryQuery.isLoading ||
      (missingIds.length > 0 && fallbackQuery.isLoading),
    refetch: () =>
      Promise.all([
        directoryQuery.refetch({ cancelRefetch: false }),
        missingIds.length > 0
          ? fallbackQuery.refetch({ cancelRefetch: false })
          : Promise.resolve(),
      ]),
  };
}
