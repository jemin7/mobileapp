import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { useManagerTeamDirectory } from "./useManagerTeamDirectory";
import {
  getManagerTeamLateArrivals,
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

  const today = getTodayDateKey();

  const lateEmployeeIds = new Set(lateQuery.data ?? []);
  const members = useMemo(() => {
    const leaveByEmployee = new Map<number, string>();

    for (const application of leaveQuery.data ?? []) {
      const leaveType = getApprovedLeaveTypeToday(application, today);

      if (leaveType && !leaveByEmployee.has(application.manageEmployeeID)) {
        leaveByEmployee.set(application.manageEmployeeID, leaveType);
      }
    }

    return team.members.map((member) => {
      const leaveType = leaveByEmployee.get(member.id) ?? null;

      return {
        ...member,
        isOnLeaveToday: member.isOnLeaveToday === true || Boolean(leaveType),
        leaveType,
        isLateArrival: member.isLateArrival === true || lateEmployeeIds.has(member.id),
      };
    });
  }, [team.members, leaveQuery.data, lateQuery.data, today]);

  const refetch = () =>
    Promise.all([
      team.refetch(),
      leaveQuery.refetch(),
      lateQuery.refetch(),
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
