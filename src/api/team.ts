import { ApiError, apiRequest } from "./client";
import { readCursorPage } from "./cursorPage";

export type TeamMember = {
  id: number;
  employeeID?: string | null;
  employeeFirstName?: string | null;
  employeeLastName?: string | null;
};

export type ManagerScopeResponse = {
  employeeId: number;
  reporteeIds: number[];
  directReporteeIds: number[];
  hasReportees: boolean;
  canUseTeamAttendance?: boolean;
  reportees: TeamMember[];
};

export type TeamAttendanceMember = {
  id: number;
  employeeID?: string | null;
  employeeFirstName?: string | null;
  employeeLastName?: string | null;
  employeePhotoUrl?: string | null;

  email?: string | null;
  departmentName?: string | null;
  designation?: string | null;
  joiningDate?: string | null;

  checkInTime?: string | null;
  checkOutTime?: string | null;

  isCheckedIn?: boolean;
  isAbsentToday?: boolean;

  statusLabel?: string | null;

  isOnLeaveToday?: boolean;
  isLateArrival?: boolean;
};

async function fetchTeamCursorPage(
  path: "team-today-status" | "reportees-today-status",
  token: string,
  search: string,
  cursor: string | null,
  signal: AbortSignal,
) {
  const params = new URLSearchParams({ limit: "10" });
  if (path === "team-today-status") params.set("scope", "team");
  if (search) params.set("search", search);
  if (cursor) params.set("cursor", cursor);
  return readCursorPage<TeamAttendanceMember>(
    await apiRequest<unknown>(`/emp-manager-scope/${path}?${params}`, {
      token,
      signal,
      cache: "no-store",
    }),
  );
}

export async function getTeamMemberPage(
  scope: "team" | "reportees",
  token: string,
  search: string,
  cursor: string | null,
  signal: AbortSignal,
) {
  const path = scope === "reportees" ? "reportees-today-status" : "team-today-status";
  return fetchTeamCursorPage(path, token, search, cursor, signal);
}

type DirectReporteesResponse = {
  reportees?: TeamAttendanceMember[];
  items?: TeamAttendanceMember[];
};

type NestedTeamResponse = {
  members?: TeamAttendanceMember[];
  items?: TeamAttendanceMember[];
};

export function getManagerScope(token: string | null) {
  return apiRequest<ManagerScopeResponse>("/emp-manager-scope/reportees", {
    method: "GET",
    token,
  });
}

/**
 * Loads all active employees in the caller's My Team scope
 * (company-wide for Company Admin, assigned departments for Department Head).
 */
export async function getManagerTeamMembers(
  token: string | null,
): Promise<TeamAttendanceMember[]> {
  const response = await apiRequest<NestedTeamResponse>(
    "/emp-manager-scope/team-today-status?scope=team",
    {
      method: "GET",
      token,
    },
  );

  const membersById = new Map<number, TeamAttendanceMember>();
  const allMembers = response.members ?? response.items ?? [];

  for (const member of allMembers) {
    if (!Number.isFinite(member.id) || member.id <= 0) {
      continue;
    }

    const existing = membersById.get(member.id);

    membersById.set(member.id, {
      ...existing,
      ...member,

      employeeID: member.employeeID ?? existing?.employeeID,
      employeeFirstName:
        member.employeeFirstName ?? existing?.employeeFirstName,
      employeeLastName: member.employeeLastName ?? existing?.employeeLastName,

      employeePhotoUrl: member.employeePhotoUrl ?? existing?.employeePhotoUrl,

      email: member.email ?? existing?.email,
      departmentName: member.departmentName ?? existing?.departmentName,
      designation: member.designation ?? existing?.designation,
      joiningDate: member.joiningDate ?? existing?.joiningDate,
      checkInTime: member.checkInTime ?? existing?.checkInTime,
      checkOutTime: member.checkOutTime ?? existing?.checkOutTime,

      statusLabel: member.statusLabel ?? existing?.statusLabel,
      isCheckedIn: member.isCheckedIn ?? existing?.isCheckedIn,
      isAbsentToday: member.isAbsentToday ?? existing?.isAbsentToday,
      isOnLeaveToday: member.isOnLeaveToday ?? existing?.isOnLeaveToday,
      isLateArrival: member.isLateArrival ?? existing?.isLateArrival,
    });
  }

  return [...membersById.values()].sort((a, b) => {
    const departmentA = a.departmentName ?? "";
    const departmentB = b.departmentName ?? "";

    const departmentCompare = departmentA.localeCompare(departmentB);

    if (departmentCompare !== 0) {
      return departmentCompare;
    }

    const nameA =
      `${a.employeeFirstName ?? ""} ${a.employeeLastName ?? ""}`.trim();

    const nameB =
      `${b.employeeFirstName ?? ""} ${b.employeeLastName ?? ""}`.trim();

    return nameA.localeCompare(nameB);
  });
}

export async function getManagerDirectReportees(
  token: string | null,
): Promise<TeamAttendanceMember[]> {
  const response = await apiRequest<DirectReporteesResponse>(
    "/emp-manager-scope/reportees-today-status",
    {
      method: "GET",
      token,
    },
  );

  return response.reportees ?? response.items ?? [];
}

export type TeamLeaveApplication = {
  id: number;
  manageEmployeeID: number;
  appliedLeaveType?: string | null;
  fromDate: string;
  toDate: string;
  status: string;
  purpose?: string | null;
  dayStatuses?: unknown;
};

export async function getManagerTeamLeaveApplications(
  employeeId: number,
  token: string | null,
): Promise<TeamLeaveApplication[]> {
  return apiRequest<TeamLeaveApplication[]>(
    `/leave-application/employee/${employeeId}`,
    {
      method: "GET",
      token,
    },
  );
}

export async function getManagerTeamLateArrivals(
  token: string | null,
): Promise<number[]> {
  try {
    const response = await apiRequest<{ date: string; employeeIds: number[] }>(
      "/dashboard-overview/manager-late-arrivals",
      { token },
    );
    return response.employeeIds ?? [];
  } catch (error) {
    // Directory results still render when this optional summary is unavailable.
    if (error instanceof ApiError && [404, 405].includes(error.status)) return [];
    throw error;
  }
}
