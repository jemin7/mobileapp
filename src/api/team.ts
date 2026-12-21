import { ApiError, apiRequest } from "./client";
import { readCursorPage } from "./cursorPage";
import { toComparableTimestamp } from "../utils/punchTime";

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
  branch?: string | null;
  branchName?: string | null;
  branchesID?: number | null;
  branches?: { branchName?: string | null } | null;
  department?: string | null;
  departmentName?: string | null;
  departments?: { departmentName?: string | null } | null;
  designation?: string | null;
  designationName?: string | null;
  designations?: { designation?: string | null } | null;
  joiningDate?: string | null;

  checkInTime?: string | null;
  checkOutTime?: string | null;
  latestPunchTime?: string | null;

  isCheckedIn?: boolean;
  isAbsentToday?: boolean;

  statusLabel?: string | null;
  livePresence?: string | null;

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
      branch: member.branch ?? existing?.branch,
      branchName:
        member.branchName ??
        member.branch ??
        member.branches?.branchName ??
        existing?.branchName ??
        existing?.branch ??
        existing?.branches?.branchName,
      branchesID: member.branchesID ?? existing?.branchesID,
      branches: member.branches ?? existing?.branches,
      department: member.department ?? existing?.department,
      departmentName:
        member.departmentName ??
        member.department ??
        member.departments?.departmentName ??
        existing?.departmentName ??
        existing?.department ??
        existing?.departments?.departmentName,
      departments: member.departments ?? existing?.departments,
      designation:
        member.designation ??
        member.designationName ??
        member.designations?.designation ??
        existing?.designation ??
        existing?.designationName ??
        existing?.designations?.designation,
      designationName:
        member.designationName ??
        member.designation ??
        member.designations?.designation ??
        existing?.designationName ??
        existing?.designation ??
        existing?.designations?.designation,
      designations: member.designations ?? existing?.designations,
      joiningDate: member.joiningDate ?? existing?.joiningDate,
      checkInTime: member.checkInTime ?? existing?.checkInTime,
      checkOutTime: member.checkOutTime ?? existing?.checkOutTime,
      latestPunchTime: member.latestPunchTime ?? existing?.latestPunchTime,

      statusLabel: member.statusLabel ?? existing?.statusLabel,
      livePresence: member.livePresence ?? existing?.livePresence,
      isCheckedIn: member.isCheckedIn ?? existing?.isCheckedIn,
      isAbsentToday: member.isAbsentToday ?? existing?.isAbsentToday,
      isOnLeaveToday: member.isOnLeaveToday ?? existing?.isOnLeaveToday,
      isLateArrival: member.isLateArrival ?? existing?.isLateArrival,
    });
  }

  return [...membersById.values()].sort((a, b) => {
    const departmentA = a.departmentName ?? a.department ?? "";
    const departmentB = b.departmentName ?? b.department ?? "";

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

type ActiveShiftMembersResponse = DirectReporteesResponse &
  NestedTeamResponse & {
    employees?: TeamAttendanceMember[];
    data?: TeamAttendanceMember[];
    total?: number;
    count?: number;
    hasMore?: boolean;
    nextCursor?: string | null;
  };

function extractActiveShiftMembers(response: unknown): TeamAttendanceMember[] | null {
  if (Array.isArray(response)) {
    return response as TeamAttendanceMember[];
  }
  if (!response || typeof response !== "object") {
    return null;
  }
  const obj = response as ActiveShiftMembersResponse;
  if (Array.isArray(obj.members)) return obj.members;
  if (Array.isArray(obj.reportees)) return obj.reportees;
  if (Array.isArray(obj.items)) return obj.items;
  if (Array.isArray(obj.employees)) return obj.employees;
  if (Array.isArray(obj.data)) return obj.data;
  return null;
}

async function getManagerActiveShiftMembers(
  path: "team-today-status" | "reportees-today-status",
  token: string | null,
  signal?: AbortSignal,
): Promise<{ members: TeamAttendanceMember[]; total?: number; hasMemberList: boolean }> {
  const membersById = new Map<number, TeamAttendanceMember>();
  let cursor: string | null = null;
  let hasExplicitList = false;
  let totalFromResponse: number | undefined;

  for (let page = 0; page < 20; page += 1) {
    const params = new URLSearchParams({ activeShift: "1" });
    if (path === "team-today-status") {
      params.set("scope", "team");
    }
    if (cursor) {
      params.set("cursor", cursor);
    }

    const response = await apiRequest<unknown>(
      `/emp-manager-scope/${path}?${params.toString()}`,
      {
        method: "GET",
        token,
        signal,
        cache: "no-store",
      },
    );

    const list = extractActiveShiftMembers(response);
    if (list) {
      hasExplicitList = true;
      for (const member of list) {
        if (member && Number.isFinite(member.id) && member.id > 0) {
          membersById.set(member.id, member);
        }
      }
    }

    if (response && typeof response === "object" && !Array.isArray(response)) {
      const obj = response as ActiveShiftMembersResponse;
      if (totalFromResponse === undefined) {
        if (typeof obj.total === "number" && Number.isFinite(obj.total)) {
          totalFromResponse = obj.total;
        } else if (typeof obj.count === "number" && Number.isFinite(obj.count)) {
          totalFromResponse = obj.count;
        }
      }

      if (obj.hasMore === true && typeof obj.nextCursor === "string" && obj.nextCursor) {
        cursor = obj.nextCursor;
        continue;
      }
    }

    break;
  }

  return {
    members: [...membersById.values()],
    total: hasExplicitList ? undefined : totalFromResponse,
    hasMemberList: hasExplicitList,
  };
}

export function getManagerActiveShiftReportees(
  token: string | null,
  signal?: AbortSignal,
): Promise<{ members: TeamAttendanceMember[]; total?: number; hasMemberList: boolean }> {
  return getManagerActiveShiftMembers("reportees-today-status", token, signal);
}

export function getManagerActiveShiftTeamMembers(
  token: string | null,
  signal?: AbortSignal,
): Promise<{ members: TeamAttendanceMember[]; total?: number; hasMemberList: boolean }> {
  return getManagerActiveShiftMembers("team-today-status", token, signal);
}

export function applyOffDutyStatusToTeamMember<T extends TeamAttendanceMember>(
  member: T,
  onDutyIds: Set<number> | null,
): T {
  if (!onDutyIds || onDutyIds.has(member.id)) {
    return member;
  }

  if (member.isOnLeaveToday === true || member.isCheckedIn === true) {
    return member;
  }

  if (
    member.checkInTime?.trim() ||
    member.checkOutTime?.trim() ||
    member.latestPunchTime?.trim()
  ) {
    return member;
  }

  const label = (member.statusLabel ?? "").trim().toLowerCase().replace(/[-_]/g, " ");
  if (
    ["on leave", "weekly off", "week off", "holiday", "present", "checked in", "checked out"].includes(
      label,
    )
  ) {
    return member;
  }

  return {
    ...member,
    isAbsentToday: false,
    statusLabel: "Off Duty",
  };
}

export type EmployeeListFilters = {
  branch: string | null;
  department: string | null;
  designation: string | null;
};

export const EMPTY_EMPLOYEE_FILTERS: EmployeeListFilters = {
  branch: null,
  department: null,
  designation: null,
};

export function hasActiveEmployeeFilters(filters: EmployeeListFilters): boolean {
  return Boolean(filters.branch || filters.department || filters.designation);
}

export function getTeamMemberBranch(
  member: Pick<TeamAttendanceMember, "branch" | "branchName" | "branches" | "branchesID">,
): string | null {
  const named =
    member.branchName?.trim() ||
    member.branch?.trim() ||
    member.branches?.branchName?.trim() ||
    "";
  if (named) return named;
  if (
    typeof member.branchesID === "number" &&
    Number.isFinite(member.branchesID) &&
    member.branchesID > 0
  ) {
    return `Branch #${member.branchesID}`;
  }
  return null;
}

export function getTeamMemberDepartment(
  member: Pick<TeamAttendanceMember, "department" | "departmentName" | "departments">,
): string | null {
  const value =
    member.departmentName?.trim() ||
    member.department?.trim() ||
    member.departments?.departmentName?.trim() ||
    "";
  return value || null;
}

export function getTeamMemberDesignation(
  member: Pick<TeamAttendanceMember, "designation" | "designationName" | "designations">,
): string | null {
  const value =
    member.designation?.trim() ||
    member.designationName?.trim() ||
    member.designations?.designation?.trim() ||
    "";
  return value || null;
}

export function collectEmployeeFilterOptions(members: TeamAttendanceMember[]) {
  const branches = new Set<string>();
  const departments = new Set<string>();
  const designations = new Set<string>();

  for (const member of members) {
    const branch = getTeamMemberBranch(member);
    if (branch) branches.add(branch);

    const department = getTeamMemberDepartment(member);
    if (department) departments.add(department);

    const designation = getTeamMemberDesignation(member);
    if (designation) designations.add(designation);
  }

  const sortAlpha = (values: Set<string>) =>
    [...values].sort((a, b) => a.localeCompare(b));

  return {
    branches: sortAlpha(branches),
    departments: sortAlpha(departments),
    designations: sortAlpha(designations),
  };
}

export function matchesEmployeeFilters(
  member: TeamAttendanceMember,
  filters: EmployeeListFilters,
  searchQuery = "",
): boolean {
  if (filters.branch && getTeamMemberBranch(member) !== filters.branch) {
    return false;
  }
  if (
    filters.department &&
    getTeamMemberDepartment(member) !== filters.department
  ) {
    return false;
  }
  if (
    filters.designation &&
    getTeamMemberDesignation(member) !== filters.designation
  ) {
    return false;
  }

  const query = searchQuery.trim().toLowerCase();
  if (!query) return true;

  const fullName = [member.employeeFirstName, member.employeeLastName]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();
  const employeeCode = (member.employeeID ?? "").toLowerCase();
  const email = (member.email ?? "").toLowerCase();
  const branch = (getTeamMemberBranch(member) ?? "").toLowerCase();
  const department = (getTeamMemberDepartment(member) ?? "").toLowerCase();
  const designation = (getTeamMemberDesignation(member) ?? "").toLowerCase();

  return (
    fullName.includes(query) ||
    employeeCode.includes(query) ||
    email.includes(query) ||
    branch.includes(query) ||
    department.includes(query) ||
    designation.includes(query)
  );
}

export type StatusSortableEmployee = {
  id: number;
  employeeID?: string | null;
  employeeFirstName?: string | null;
  employeeLastName?: string | null;
  statusLabel?: string | null;
  statusDisplay?: string | null;
  statusType?: string | null;
  isOnLeaveToday?: boolean;
  isAbsentToday?: boolean;
  isCheckedIn?: boolean;
  livePresence?: string | null;
  checkInTime?: string | null;
  checkOutTime?: string | null;
  inTime?: string | null;
  outTime?: string | null;
  latestPunchTime?: string | null;
};

export function getAttendanceStatusPriority(employee: StatusSortableEmployee): number {
  const statusType = (employee.statusType ?? "").trim().toUpperCase();
  const label = (employee.statusDisplay ?? employee.statusLabel ?? "")
    .trim()
    .toLowerCase()
    .replace(/[-_]+/g, " ");

  // 6. Off duty
  if (statusType === "OFF_DUTY" || label === "off duty") {
    return 5;
  }

  // 4. On leave
  if (
    employee.isOnLeaveToday === true ||
    statusType === "LEAVE" ||
    label === "on leave" ||
    label === "leave"
  ) {
    return 3;
  }

  // 3. Half day
  if (statusType === "HALF_DAY" || label === "half day") {
    return 2;
  }

  // 5. Absent
  if (
    employee.isAbsentToday === true ||
    statusType === "ABSENT" ||
    label === "absent"
  ) {
    return 4;
  }

  // 1. Checked in / 2. Checked out
  const presence = (employee.livePresence ?? "").trim().toUpperCase();
  if (presence === "IN" || presence === "CHECKED_IN" || presence === "LIVE_IN") {
    return 0;
  }
  if (presence === "OUT" || presence === "CHECKED_OUT" || presence === "LIVE_OUT") {
    return 1;
  }

  if (statusType === "CHECKED_IN" || label === "checked in") {
    return 0;
  }
  if (statusType === "CHECKED_OUT" || label === "checked out") {
    return 1;
  }

  if (employee.isCheckedIn === true) {
    return 0;
  }

  const inTime = employee.inTime ?? employee.checkInTime ?? null;
  const outTime = employee.outTime ?? employee.checkOutTime ?? null;
  const hasIn = Boolean(inTime?.trim());
  const hasOut = Boolean(outTime?.trim());

  if (hasIn && !hasOut) {
    return 0;
  }
  if (hasOut) {
    if (
      employee.latestPunchTime?.trim() &&
      toComparableTimestamp(employee.latestPunchTime) > toComparableTimestamp(outTime)
    ) {
      return 0;
    }
    return 1;
  }

  if (
    statusType === "PRESENT" ||
    statusType === "OT" ||
    statusType === "LATE_MARK" ||
    statusType === "SINGLE_PUNCH" ||
    label === "present" ||
    label === "late arrival"
  ) {
    return 0;
  }

  return 6;
}

function getSortableEmployeeName(employee: StatusSortableEmployee): string {
  return (
    [employee.employeeFirstName, employee.employeeLastName]
      .filter(Boolean)
      .join(" ")
      .trim() ||
    employee.employeeID ||
    ""
  );
}

export function sortEmployeesByStatusPriority<T extends StatusSortableEmployee>(
  employees: readonly T[],
): T[] {
  return [...employees].sort((a, b) => {
    const rankDiff =
      getAttendanceStatusPriority(a) - getAttendanceStatusPriority(b);
    if (rankDiff !== 0) {
      return rankDiff;
    }
    const nameDiff = getSortableEmployeeName(a).localeCompare(
      getSortableEmployeeName(b),
    );
    if (nameDiff !== 0) {
      return nameDiff;
    }
    return a.id - b.id;
  });
}

type RawBranchRecord = {
  id?: number;
  branchName?: string | null;
  name?: string | null;
  companyID?: number | null;
};

type RawEmployeeBranchRecord = {
  id?: number;
  companyID?: number | null;
  branchesID?: number | null;
  branch?: string | null;
  branchName?: string | null;
  branches?: { id?: number; branchName?: string | null; name?: string | null } | null;
};

function extractArrayPayload<T>(raw: unknown): T[] {
  if (Array.isArray(raw)) {
    return raw.flat() as T[];
  }
  if (!raw || typeof raw !== "object") {
    return [];
  }
  const obj = raw as Record<string, unknown>;
  for (const key of ["items", "data", "branches", "employees", "results"]) {
    if (Array.isArray(obj[key])) {
      return (obj[key] as unknown[]).flat() as T[];
    }
  }
  return [];
}

function readRawBranchLabel(record: RawBranchRecord): string | null {
  const name = record.branchName?.trim() || record.name?.trim() || "";
  return name || null;
}

export type CompanyBranchDirectory = {
  branchOptions: string[];
  branchNameById: Record<number, string>;
  employeeBranchById: Record<number, string>;
};

export async function getCompanyBranchDirectory(
  token: string,
  companyId?: number | null,
  signal?: AbortSignal,
): Promise<CompanyBranchDirectory> {
  const branchNameById: Record<number, string> = {};
  const branchSet = new Set<string>();
  const employeeBranchById: Record<number, string> = {};

  const loadBranches = async (path: string) => {
    try {
      const raw = await apiRequest<unknown>(path, { token, signal });
      return extractArrayPayload<RawBranchRecord>(raw);
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) throw error;
      return null;
    }
  };

  let rawBranches =
    companyId != null && companyId > 0
      ? await loadBranches(`/branches?companyID=${companyId}`)
      : null;
  if (!rawBranches || rawBranches.length === 0) {
    rawBranches = (await loadBranches("/branches")) ?? [];
  }

  for (const branch of rawBranches) {
    if (
      companyId != null &&
      companyId > 0 &&
      branch.companyID != null &&
      branch.companyID !== companyId
    ) {
      continue;
    }
    const label = readRawBranchLabel(branch);
    if (!label) continue;
    branchSet.add(label);
    if (typeof branch.id === "number" && Number.isFinite(branch.id) && branch.id > 0) {
      branchNameById[branch.id] = label;
    }
  }

  const loadEmployees = async (path: string) => {
    try {
      const raw = await apiRequest<unknown>(path, { token, signal });
      return extractArrayPayload<RawEmployeeBranchRecord>(raw);
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) throw error;
      return null;
    }
  };

  let rawEmployees =
    companyId != null && companyId > 0
      ? await loadEmployees(`/manage-emp?companyID=${companyId}`)
      : null;
  if (!rawEmployees || rawEmployees.length === 0) {
    rawEmployees = (await loadEmployees("/manage-emp")) ?? [];
  }

  for (const emp of rawEmployees) {
    if (
      companyId != null &&
      companyId > 0 &&
      emp.companyID != null &&
      emp.companyID !== companyId
    ) {
      continue;
    }
    if (typeof emp.id !== "number" || !Number.isFinite(emp.id) || emp.id <= 0) {
      continue;
    }

    const mappedBranch =
      emp.branches?.branchName?.trim() ||
      emp.branches?.name?.trim() ||
      emp.branchName?.trim() ||
      emp.branch?.trim() ||
      (typeof emp.branchesID === "number" ? branchNameById[emp.branchesID] : undefined) ||
      "";

    if (mappedBranch) {
      employeeBranchById[emp.id] = mappedBranch;
      branchSet.add(mappedBranch);
      if (typeof emp.branchesID === "number" && emp.branchesID > 0 && !branchNameById[emp.branchesID]) {
        branchNameById[emp.branchesID] = mappedBranch;
      }
    }
  }

  return {
    branchOptions: [...branchSet].sort((a, b) => a.localeCompare(b)),
    branchNameById,
    employeeBranchById,
  };
}

export async function getMissingEmployeeBranches(
  employeeIds: number[],
  branchNameById: Record<number, string>,
  token: string,
  signal?: AbortSignal,
): Promise<Record<number, string>> {
  const result: Record<number, string> = {};
  const uniqueIds = [...new Set(employeeIds.filter((id) => Number.isFinite(id) && id > 0))];
  const batchSize = 6;

  for (let index = 0; index < uniqueIds.length; index += batchSize) {
    if (signal?.aborted) break;
    const batch = uniqueIds.slice(index, index + batchSize);
    const responses = await Promise.allSettled(
      batch.map((id) =>
        apiRequest<RawEmployeeBranchRecord>(`/manage-emp/${id}`, { token, signal }),
      ),
    );

    for (let offset = 0; offset < responses.length; offset += 1) {
      const settled = responses[offset];
      if (settled.status !== "fulfilled") {
        if (settled.reason instanceof ApiError && settled.reason.status === 401) {
          throw settled.reason;
        }
        continue;
      }
      const emp = settled.value;
      const empId = emp?.id ?? batch[offset];
      const branchLabel =
        emp?.branches?.branchName?.trim() ||
        emp?.branches?.name?.trim() ||
        emp?.branchName?.trim() ||
        emp?.branch?.trim() ||
        (typeof emp?.branchesID === "number" ? branchNameById[emp.branchesID] : undefined) ||
        (typeof emp?.branchesID === "number" && emp.branchesID > 0
          ? `Branch #${emp.branchesID}`
          : "");

      if (branchLabel) {
        result[empId] = branchLabel;
      }
    }
  }

  return result;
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
