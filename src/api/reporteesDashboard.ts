import { ApiError, apiRequest } from "./client";
import {
  getManagerActiveShiftReportees,
  getManagerDirectReportees,
  getTeamMemberBranch,
  getTeamMemberDepartment,
  getTeamMemberDesignation,
  type TeamAttendanceMember,
} from "./team";
import { resolveLastPunchTimestamp, toComparableTimestamp } from "../utils/punchTime";

export type ReporteeDashboardSummary = {
  total: number;
  present: number;
  absent: number;
  lateMark: number;
  halfDay: number;
  noCheckout: number;
  onLeave: number;
  weekOff: number;
  holiday: number;
  ot: number;
  regularized: number;
};

export type ReporteeDashboardEmployee = {
  id: number;
  employeeFirstName: string;
  employeeLastName: string;
  employeePhotoUrl?: string | null;
  branchName?: string | null;
  departmentName: string | null;
  designationName: string | null;
  inTime: string | null;
  outTime: string | null;
  latestPunchTime?: string | null;
  lastPunchTime?: string | null;
  statusType: string;
  statusLabel: string;
  statusDisplay: string;
  isLateArrival: boolean;
  hasPunches: boolean;
  isCheckedIn?: boolean;
  livePresence?: string | null;
};

export type ReporteeDashboardResponse = {
  date: string;
  summary: ReporteeDashboardSummary;
  statusCounts: Record<string, number>;
  employees: ReporteeDashboardEmployee[];
};

export async function getManagerDirectReporteesDashboard(
  token: string | null,
  loadDirectReportees = () => getManagerDirectReportees(token),
  ownEmployeeId?: number,
): Promise<ReporteeDashboardResponse> {
  try {
    const dashboard = await apiRequest<ReporteeDashboardResponse>(
      "/dashboard-overview/manager-direct-reportees-today",
      { method: "GET", token },
    );
    const employees = dashboard.employees.filter((employee) => employee.id !== ownEmployeeId);
    return employees.length === dashboard.employees.length
      ? dashboard
      : { date: dashboard.date, employees, ...summarizeReportees(employees) };
  } catch (error) {
    if (!(error instanceof ApiError) || error.status === 401) throw error;
  }

  const reportees = (await loadDirectReportees()).filter((employee) => employee.id !== ownEmployeeId);
  const employees = reportees.map(toReporteeDashboardEmployee);

  const today = new Date();
  const date = [
    today.getFullYear(),
    String(today.getMonth() + 1).padStart(2, "0"),
    String(today.getDate()).padStart(2, "0"),
  ].join("-");

  return { date, employees, ...summarizeReportees(employees) };
}

export type OnDutyReporteesSummary = {
  count: number;
  employees: ReporteeDashboardEmployee[];
  hasMemberList: boolean;
};

export async function getManagerOnDutyReportees(
  token: string | null,
  ownEmployeeId?: number,
  signal?: AbortSignal,
): Promise<OnDutyReporteesSummary> {
  const { members, total, hasMemberList } = await getManagerActiveShiftReportees(token, signal);
  const filtered = members.filter((employee) => employee.id !== ownEmployeeId);
  const employees = filtered.map(toReporteeDashboardEmployee);

  return {
    count: total ?? employees.length,
    employees,
    hasMemberList,
  };
}

export function applyOffDutyStatusToReportee(
  employee: ReporteeDashboardEmployee,
  onDutyIds: Set<number> | null,
): ReporteeDashboardEmployee {
  if (!onDutyIds || onDutyIds.has(employee.id)) {
    return employee;
  }

  if (employee.hasPunches || employee.isCheckedIn) {
    return employee;
  }

  const status = employee.statusType.trim().toUpperCase();
  if (
    [
      "PRESENT",
      "OT",
      "LATE_MARK",
      "SINGLE_PUNCH",
      "LEAVE",
      "WEEK_OFF",
      "HOLIDAY",
      "REGULARIZATION",
      "CHECKED_IN",
      "CHECKED_OUT",
    ].includes(status)
  ) {
    return employee;
  }

  const display = (employee.statusDisplay || employee.statusLabel || "")
    .trim()
    .toLowerCase()
    .replace(/[-_]/g, " ");
  if (
    ["on leave", "weekly off", "week off", "holiday", "present", "checked in", "checked out"].includes(
      display,
    )
  ) {
    return employee;
  }

  return {
    ...employee,
    statusType: "OFF_DUTY",
    statusLabel: "Off Duty",
    statusDisplay: "Off Duty",
  };
}

export function isReporteeAbsent(employee: ReporteeDashboardEmployee): boolean {
  const status = employee.statusType.trim().toUpperCase();
  return status === "ABSENT" || (status === "HALF_DAY" && !employee.hasPunches);
}

export function toReporteeDashboardEmployee(member: TeamAttendanceMember): ReporteeDashboardEmployee {
  const inTime = member.checkInTime ?? null;
  const outTime = member.checkOutTime ?? null;
  const hasPunches = Boolean(inTime || outTime || member.isCheckedIn);
  const statusLabel = member.statusLabel?.trim() || "Status unavailable";
  const status = statusLabel.toLowerCase();
  const isLateArrival = member.isLateArrival === true || /late/.test(status);

  let statusType = "UNKNOWN";
  if (member.isOnLeaveToday || status === "on leave") statusType = "LEAVE";
  else if (member.isAbsentToday || status === "absent") statusType = "ABSENT";
  else if (status === "missed checkout" || status === "single punch") statusType = "SINGLE_PUNCH";
  else if (isLateArrival) statusType = "LATE_MARK";
  else if (hasPunches) statusType = "PRESENT";
  else if (status === "holiday") statusType = "HOLIDAY";
  else if (status === "week off" || status === "weekly off") statusType = "WEEK_OFF";
  else if (status === "half day") statusType = "HALF_DAY";

  const lastPunchTime = resolveLastPunchTimestamp(member);

  return {
    id: member.id,
    employeeFirstName: member.employeeFirstName ?? "",
    employeeLastName: member.employeeLastName ?? "",
    employeePhotoUrl: member.employeePhotoUrl ?? null,
    branchName: getTeamMemberBranch(member),
    departmentName: getTeamMemberDepartment(member),
    designationName: getTeamMemberDesignation(member),
    inTime,
    outTime,
    latestPunchTime: member.latestPunchTime ?? null,
    lastPunchTime,
    statusType,
    statusLabel,
    statusDisplay: statusLabel,
    isLateArrival,
    hasPunches,
    isCheckedIn: member.isCheckedIn,
    livePresence: member.livePresence ?? null,
  };
}

export function isReporteeLiveIn(employee: ReporteeDashboardEmployee): boolean {
  const presence = employee.livePresence?.trim().toUpperCase();
  if (presence === "IN" || presence === "CHECKED_IN" || presence === "LIVE_IN") return true;
  if (presence === "OUT" || presence === "CHECKED_OUT" || presence === "LIVE_OUT") return false;

  const statusLabel = (employee.statusLabel || employee.statusDisplay || "").trim().toLowerCase();
  const statusType = employee.statusType.trim().toUpperCase();
  if (statusLabel === "checked in" || statusType === "CHECKED_IN") return true;
  if (statusLabel === "checked out" || statusType === "CHECKED_OUT") return false;

  if (typeof employee.isCheckedIn === "boolean") {
    return employee.isCheckedIn;
  }

  const hasIn = Boolean(employee.inTime?.trim());
  const hasOut = Boolean(employee.outTime?.trim());
  if (!hasIn && !hasOut) return false;
  if (hasIn && !hasOut) return true;

  if (hasOut && employee.latestPunchTime?.trim()) {
    return toComparableTimestamp(employee.latestPunchTime) > toComparableTimestamp(employee.outTime);
  }

  return false;
}

export function isReporteeLiveOut(employee: ReporteeDashboardEmployee): boolean {
  if (isReporteeLiveIn(employee)) return false;

  const presence = employee.livePresence?.trim().toUpperCase();
  if (presence === "OUT" || presence === "CHECKED_OUT" || presence === "LIVE_OUT") return true;

  const statusLabel = (employee.statusLabel || employee.statusDisplay || "").trim().toLowerCase();
  const statusType = employee.statusType.trim().toUpperCase();
  if (statusLabel === "checked out" || statusType === "CHECKED_OUT") return true;

  return Boolean(employee.outTime?.trim());
}

function summarizeReportees(employees: ReporteeDashboardEmployee[]) {
  const statusCounts: Record<string, number> = {};
  for (const employee of employees) {
    const status = employee.statusType.trim().toUpperCase();
    statusCounts[status] = (statusCounts[status] ?? 0) + 1;
  }

  return {
    statusCounts,
    summary: {
      total: employees.length,
      present: employees.filter((employee) => {
        const status = employee.statusType.trim().toUpperCase();
        if (["PRESENT", "OT", "LATE_MARK", "SINGLE_PUNCH"].includes(status)) return true;
        return employee.hasPunches && !["HALF_DAY", "ABSENT", "LEAVE", "WEEK_OFF", "HOLIDAY"].includes(status);
      }).length,
      absent: (statusCounts.ABSENT ?? 0) + employees.filter(
        (employee) => employee.statusType.trim().toUpperCase() === "HALF_DAY" && !employee.hasPunches,
      ).length,
      lateMark: statusCounts.LATE_MARK ?? 0,
      halfDay: statusCounts.HALF_DAY ?? 0,
      noCheckout: statusCounts.SINGLE_PUNCH ?? 0,
      onLeave: statusCounts.LEAVE ?? 0,
      weekOff: statusCounts.WEEK_OFF ?? 0,
      holiday: statusCounts.HOLIDAY ?? 0,
      ot: statusCounts.OT ?? 0,
      regularized: statusCounts.REGULARIZATION ?? 0,
    },
  };
}