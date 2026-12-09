import { apiRequest } from "./client";

const endpoint = "/emp-attendance-regularise";

export const regularisationStatuses = [
  { value: "PRESENT", label: "Present" },
  { value: "ABSENT", label: "Absent" },
  { value: "LATE_MARK", label: "Late Mark" },
  { value: "HALF_DAY", label: "Half day" },
  { value: "SL", label: "Sick leave (SL)" },
  { value: "CL", label: "Casual leave (CL)" },
  { value: "PL", label: "Privilege leave (PL)" },
  { value: "LOP", label: "Loss of pay (LOP)" },
  { value: "WEEKOFF", label: "Weekly Off" },
] as const;

type RequestedStatus = (typeof regularisationStatuses)[number]["value"];

const equivalentStatuses: Record<string, RequestedStatus> = {
  FULLDAY: "PRESENT",
  FULL_DAY: "PRESENT",
  HALFDAY: "HALF_DAY",
  LATE: "LATE_MARK",
  WEEK_OFF: "WEEKOFF",
  SICK_LEAVE: "SL",
  CASUAL_LEAVE: "CL",
  PRIVILEGE_LEAVE: "PL",
  PRIVILEGED_LEAVE: "PL",
  LOSS_OF_PAY: "LOP",
};

export function regularisationStatusKey(status: string) {
  const key = status.replace(/\s*\(regularized\)$/i, "").trim().toUpperCase().replace(/[^A-Z0-9]+/g, "_");
  return equivalentStatuses[key] ?? key;
}

type AttendanceStatus = {
  actualStatus: string;
  checkInTime: string | null;
  checkOutTime: string | null;
  isRegularized: boolean;
};

type EmployeeContext = {
  id: number;
  companyID: number;
  branchesID?: number | null;
  branches?: { branchName?: string | null } | null;
  serviceProviderID?: number | null;
};

export async function getRegularisationEmployee(employeeId: number, token: string, signal: AbortSignal) {
  const employee = await apiRequest<EmployeeContext>(`/manage-emp/${employeeId}`, { token, signal });
  if (employee?.id !== employeeId || !Number.isSafeInteger(employee.companyID) || employee.companyID <= 0) {
    throw new Error("The employee’s company details are unavailable.");
  }

  return {
    id: employee.id,
    companyID: employee.companyID,
    branchesID: employee.branchesID,
    branchName: employee.branches?.branchName,
    serviceProviderID: employee.serviceProviderID,
  };
}

export async function getRegularisationAttendance(employeeId: number, date: string, token: string, signal: AbortSignal) {
  const params = new URLSearchParams({ employeeId: String(employeeId), date });
  const attendance = await apiRequest<AttendanceStatus>(`${endpoint}/fetch-status?${params}`, { token, signal });
  if (typeof attendance?.actualStatus !== "string" || !attendance.actualStatus.trim()) {
    throw new Error("The server could not determine the attendance status.");
  }
  return attendance;
}

export async function submitRegularisation(
  employee: Awaited<ReturnType<typeof getRegularisationEmployee>>,
  attendance: AttendanceStatus,
  date: string,
  requestedStatus: RequestedStatus,
  reason: string,
  remarks: string,
  token: string,
) {
  const day = new Intl.DateTimeFormat("en-US", { weekday: "long", timeZone: "UTC" })
    .format(new Date(`${date}T12:00:00Z`));

  return apiRequest<{ status?: string }>(endpoint, {
    method: "POST",
    token,
    body: JSON.stringify({
      manageEmployeeID: employee.id,
      companyID: employee.companyID,
      branchesID: employee.branchesID ?? undefined,
      serviceProviderID: employee.serviceProviderID ?? undefined,
      attendanceDate: date,
      day,
      actualStatus: attendance.actualStatus.replace(/\s*\(regularized\)$/i, ""),
      checkInTime: attendance.checkInTime ?? undefined,
      checkOutTime: attendance.checkOutTime ?? undefined,
      requestedStatus,
      reason: reason.trim(),
      remarks: remarks.trim() || null,
      overtimeApplicable: false,
      otMealApply: false,
    }),
  });
}
