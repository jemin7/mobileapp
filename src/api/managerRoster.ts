import { apiRequest } from "./client";
import { readCursorPage } from "./cursorPage";

export type ManagerRosterDayType = "WORK" | "WEEKLY_OFF" | "LEAVE";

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

type RosterDirectoryEmployee = Omit<ManagerRosterEmployee, "rosterEmployeeID" | "days"> & {
  isDeleted?: boolean | null;
  lifecycleStatus?: string | null;
};

const reporteeRosterPath = "/emp-manager-scope/reportee-roster";

export type ManagerRosterAssignmentPayload = {
  employeeID: number;
  fromDate: string;
  toDate: string;
  dayType: Exclude<ManagerRosterDayType, "LEAVE">;
  workShiftID?: number;
};

export async function getRosterWorkShifts(
  companyId: number,
  token: string,
  signal?: AbortSignal,
): Promise<ManagerRosterShift[]> {
  const query = new URLSearchParams({ companyID: String(companyId) });
  const response = await apiRequest<ManagerRosterShift[] | ManagerRosterShift[][]>(
    `/work-shift?${query.toString()}`,
    { token, signal },
  );

  if (!Array.isArray(response)) {
    throw new Error("The work shift endpoint returned an unsupported response format.");
  }

  const shifts = response.flat();
  if (shifts.some((shift) => !shift || !Number.isSafeInteger(shift.id))) {
    throw new Error("The work shift endpoint returned an invalid shift.");
  }

  return shifts.filter(
    (shift) => shift.companyID === companyId && shift.isActive === "1" && shift.isRotating === true,
  );
}

export async function getEmployeeWorkShift(
  employeeId: number,
  token: string | null,
  signal?: AbortSignal,
) {
  const employee = await apiRequest<{
    companyID?: number | null;
    workShiftID?: number | null;
    workShift?: ManagerRosterShift | null;
  }>(`/manage-emp/${employeeId}`, { token, signal });

  if (employee.workShift?.workShiftDay || !employee.workShiftID) {
    return employee.workShift ?? null;
  }

  const query = new URLSearchParams(
    employee.companyID ? { companyID: String(employee.companyID) } : undefined,
  );
  const shifts = await apiRequest<ManagerRosterShift[] | ManagerRosterShift[][]>(
    `/work-shift?${query.toString()}`,
    { token, signal },
  );
  const assignedShift = shifts.flat().find((shift) => shift.id === employee.workShiftID);

  if (!assignedShift) {
    throw new Error("The employee's assigned work shift could not be loaded.");
  }

  return assignedShift;
}

export async function getEmployeeRosterDays(
  employeeId: number,
  token: string | null,
  signal?: AbortSignal,
) {
  const days = await apiRequest<ManagerRosterDay[]>(
    `/roster-days/by-employee/${employeeId}`,
    { method: "GET", token, signal },
  );

  if (!Array.isArray(days)) {
    throw new Error("The server returned an invalid roster.");
  }

  return days;
}

export async function getReporteeRosterPage(
  token: string,
  fromDate: string,
  toDate: string,
  search: string,
  cursor: string | null,
  signal?: AbortSignal,
) {
  const query = new URLSearchParams({ limit: "10", fromDate, toDate });
  if (search) query.set("search", search);
  if (cursor) query.set("cursor", cursor);

  const response = await apiRequest<unknown>(`${reporteeRosterPath}?${query}`, {
    token, signal, cache: "no-store",
  });
  const page = readCursorPage<RosterDirectoryEmployee & {
    assignments: { id: number; days: ManagerRosterDay[] }[];
  }>(response);

  return {
    ...page,
    items: page.items.filter(isActiveRosterEmployee).map(({ assignments, ...employee }): ManagerRosterEmployee => ({
      ...employee,
      rosterEmployeeID: assignments[0]?.id ?? null,
      days: assignments.flatMap(({ days }) => days),
    })),
  };
}

function isActiveRosterEmployee(employee: RosterDirectoryEmployee) {
  const status = employee.lifecycleStatus?.trim().toUpperCase();
  return !employee.isDeleted && (!status || status === "ACTIVE");
}

export async function getReporteeRosterDays(employeeId: number, token: string, signal?: AbortSignal) {
  const result = await apiRequest<{ id: number; employeeID: number; days: ManagerRosterDay[] } | null>(
    `${reporteeRosterPath}/employee/${employeeId}`,
    { token, signal },
  );
  if (result === null) return null;
  if (result?.employeeID !== employeeId || !Array.isArray(result.days)) {
    throw new Error("The server returned an invalid employee roster.");
  }
  return result;
}

export async function assignManagerRoster(
  payload: ManagerRosterAssignmentPayload,
  token: string | null,
) {
  return apiRequest<ManagerRosterDay[]>(`${reporteeRosterPath}/bulk`, {
    method: "POST",
    token,
    body: JSON.stringify(payload),
  });
}

export async function deleteManagerRosterAssignment(
  assignmentId: number,
  token: string | null,
) {
  return apiRequest<unknown>(`${reporteeRosterPath}/day/${assignmentId}`, {
    method: "DELETE",
    token,
  });
}
