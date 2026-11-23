import { apiRequest } from "./client";

export type ManagerRosterDayType = "WORK" | "WEEKLY_OFF" | "LEAVE";

export type ManagerRosterLeaveType =
  | "CASUAL"
  | "SICK"
  | "PL"
  | "COMP_OFF"
  | "LOP";

export type ManagerRosterShift = {
  id: number;
  companyID: number | null;
  branchesID: number | null;
  workShiftName: string | null;
  isActive: string | null;
  isRotating: boolean | null;
  isFlexible: boolean | null;
  workShiftDay?: {
    id: number;
    weekDay: string | null;
    shiftType: string | null;
    startTime: string | null;
    endTime: string | null;
    weeklyOff: boolean | null;
    totalMinutes: number | null;
  }[];
};

export type ManagerRosterDay = {
  id: number;
  rosterEmployeeID: number;
  workDate: string;
  workShiftID: number | null;
  dayType: ManagerRosterDayType;
  leaveType: string | null;
  isLocked: boolean;
  workShift: ManagerRosterShift | null;
};

export type ManagerRosterEmployee = {
  id: number;
  employeeID: string | null;
  employeeFirstName: string | null;
  employeeLastName: string | null;
  serviceProviderID: number | null;
  companyID: number | null;
  branchesID: number | null;
  departmentNameID: number | null;
  designationID: number | null;
  allowRotatingShift: boolean;
  departments: {
    departmentName: string | null;
  } | null;
  designations: {
    designation: string | null;
  } | null;
  rosterEmployeeID: number | null;
  days: ManagerRosterDay[];
};

export type ManagerRosterResponse = {
  fromDate: string;
  toDate: string;
  employees: ManagerRosterEmployee[];
  shifts: ManagerRosterShift[];
};

export type ManagerRosterAssignmentPayload = {
  employeeID: number;
  fromDate: string;
  toDate: string;
  dayType: ManagerRosterDayType;
  workShiftID?: number;
  leaveType?: ManagerRosterLeaveType;
};

export async function getEmployeeRosterDays(employeeId: number, token: string | null) {
  const days = await apiRequest<ManagerRosterDay[]>(
    `/roster-days/by-employee/${employeeId}`,
    { method: "GET", token },
  );

  if (!Array.isArray(days)) {
    throw new Error("The server returned an invalid roster.");
  }

  return days;
}

export async function getManagerRoster(
  fromDate: string,
  toDate: string,
  token: string | null,
  reporteeIds: number[],
): Promise<ManagerRosterResponse> {
  const query = new URLSearchParams({ fromDate, toDate });
  const roster = await apiRequest<ManagerRosterResponse | ManagerRosterEmployee[]>(
    `/rosters?${query.toString()}`,
    { method: "GET", token },
  );

  const allowedIds = new Set(reporteeIds);

  if (!Array.isArray(roster) && Array.isArray(roster?.employees) && Array.isArray(roster.shifts)) {
    return {
      ...roster,
      employees: roster.employees.filter((employee) => allowedIds.has(employee.id)),
    };
  }

  if (Array.isArray(roster) && roster.every((employee) => Array.isArray(employee?.days))) {
    const employees = roster.filter((employee) => allowedIds.has(employee.id));
    const shifts = new Map<number, ManagerRosterShift>();

    for (const employee of employees) {
      for (const day of employee.days) {
        if (day.workShift) shifts.set(day.workShift.id, day.workShift);
      }
    }

    return { fromDate, toDate, employees, shifts: [...shifts.values()] };
  }

  throw new Error("The roster endpoint returned an unsupported response format.");
}

export async function assignManagerRoster(
  payload: ManagerRosterAssignmentPayload,
  token: string | null,
) {
  return apiRequest<{
    employeeID: number;
    assignedDays: number;
    dayType: ManagerRosterDayType;
  }>("/manager-roster/assignments", {
    method: "POST",
    token,
    body: JSON.stringify(payload),
  });
}

export async function deleteManagerRosterAssignment(
  assignmentId: number,
  token: string | null,
) {
  return apiRequest<{
    success: boolean;
    message: string;
  }>(`/manager-roster/assignments/${assignmentId}`, {
    method: "DELETE",
    token,
  });
}
