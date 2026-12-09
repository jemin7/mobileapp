import { ApiError, apiRequest } from "./client";
import { getManagerDirectReportees, type TeamAttendanceMember } from "./team";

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
  departmentName: string | null;
  designationName: string | null;
  inTime: string | null;
  outTime: string | null;
  statusType: string;
  statusLabel: string;
  statusDisplay: string;
  isLateArrival: boolean;
  hasPunches: boolean;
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

  return {
    id: member.id,
    employeeFirstName: member.employeeFirstName ?? "",
    employeeLastName: member.employeeLastName ?? "",
    departmentName: member.departmentName ?? null,
    designationName: member.designation ?? null,
    inTime,
    outTime,
    statusType,
    statusLabel,
    statusDisplay: statusLabel,
    isLateArrival,
    hasPunches,
  };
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