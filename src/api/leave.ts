import { ApiError, apiRequest } from "./client";
import { readCursorPage } from "./cursorPage";

export class LeaveSubmissionUnconfirmedError extends Error {
  constructor() {
    super("Check your leave history before submitting again. Your request may already have been saved.");
    this.name = "LeaveSubmissionUnconfirmedError";
  }
}

export type LeaveStatus =
  | "Pending"
  | "Approved"
  | "Accepted"
  | "Partially Approved"
  | "Rejected"
  | "RevokePending"
  | "Revoked";

export type LeaveRequest = {
  id: number;
  type: string;
  fromDate: string;
  toDate: string;
  fromDateKey: string;
  toDateKey: string;
  dayStatuses?: unknown;
  days: string;
  status: LeaveStatus;
  purpose?: string | null;
};

export type LeaveBalance = Record<string, unknown> & {
  sick: number;
  casual: number;
  privileged: number;
  compOff: number | null;
  mtl: number;
  ptl: number;
  totalAvailable: number;
};

type RawLeaveApplication = {
  id: number;
  manageEmployeeID: number;
  appliedLeaveType: string;
  subject?: string | null;
  fromDate: string;
  toDate: string;
  purpose?: string | null;
  status: LeaveStatus | string;
  dayStatuses?: unknown;
};

export type CreateLeaveRequest = {
  subject: string;
  appliedLeaveType: string;
  fromDate: string;
  toDate: string;
  purpose: string;
};

function formatDateForDisplay(value: string) {
  const datePart = value.slice(0, 10);

  const match = datePart.match(/^(\d{4})-(\d{2})-(\d{2})$/);

  if (!match) {
    return value;
  }

  const [, year, month, day] = match;

  const date = new Date(Number(year), Number(month) - 1, Number(day));

  return date.toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

function calculateDays(fromDate: string, toDate: string) {
  const from = parseDateOnly(fromDate);
  const to = parseDateOnly(toDate);

  const difference = to.getTime() - from.getTime();

  const days = Math.floor(difference / 86_400_000) + 1;

  return `${Math.max(1, days)} ${days === 1 ? "day" : "days"}`;
}

function parseDateOnly(value: string) {
  const datePart = value.slice(0, 10);

  const [year, month, day] = datePart.split("-").map(Number);

  return new Date(year, month - 1, day);
}

export function mapLeaveRequest(item: RawLeaveApplication): LeaveRequest {
  return {
    id: item.id,
    type: item.appliedLeaveType || "Leave",
    fromDate: formatDateForDisplay(item.fromDate),
    toDate: formatDateForDisplay(item.toDate),
    fromDateKey: item.fromDate.slice(0, 10),
    toDateKey: item.toDate.slice(0, 10),
    dayStatuses: item.dayStatuses,
    days: calculateDays(item.fromDate, item.toDate),
    status: normalizeLeaveStatus(item.status),
    purpose: item.purpose ?? null,
  };
}

export function formatLeaveType(type: string) {
  const normalized = type.trim().toLowerCase();

  switch (normalized) {
    case "sick":
      return "Sick Leave";
    case "casual":
      return "Casual Leave";
    case "shortleave":
      return "Short Leave";
    case "lop":
      return "Loss of Pay";
    case "privileged":
      return "Privileged Leave";
    case "compoff":
    case "comp off":
      return "Comp Off";
    case "mtl":
      return "Maternity Leave";
    case "ptl":
      return "Paternity Leave";
    default:
      return type;
  }
}

function normalizeLeaveStatus(value: string): LeaveStatus {
  const supported: LeaveStatus[] = [
    "Pending",
    "Approved",
    "Accepted",
    "Partially Approved",
    "Rejected",
    "RevokePending",
    "Revoked",
  ];

  return supported.includes(value as LeaveStatus)
    ? (value as LeaveStatus)
    : "Pending";
}

export async function getLeaveRequestPage(
  employeeId: number,
  token: string,
  cursor: string | null,
  signal: AbortSignal,
) {
  const params = new URLSearchParams({ scope: "self", limit: "10" });
  if (cursor) params.set("cursor", cursor);
  const response = await apiRequest<unknown>(`/leave-application/employee/${employeeId}?${params}`, {
    token, signal, cache: "no-store",
  });
  const page = readCursorPage<RawLeaveApplication>(response);

  return {
    ...page,
    items: page.items.filter((item) => item.manageEmployeeID === employeeId).map(mapLeaveRequest),
  };
}

export async function getLeaveRequests(
  employeeId: number,
  token: string | null,
) {
  const response = await apiRequest<RawLeaveApplication[]>(
    `/leave-application/employee/${employeeId}`,
    {
      method: "GET",
      token,
    },
  );

  return response.map(mapLeaveRequest);
}

type Policy = {
  sickLeaveCount?: number | string | null;
  casualLeaveCount?: number | string | null;
  maternityLeaveCount?: number | string | null;
  paternityLeaveCount?: number | string | null;
};

type EmployeePolicyResponse = {
  leavePolicy?: Policy | null;
  empLeavePolicy?: {
    effectFrom?: string | null;
    leavePolicy?: Policy | null;
  }[];
};

export async function getEmployeeLeavePolicy(employeeId: number, token: string | null): Promise<Policy> {
  const employee = await apiRequest<EmployeePolicyResponse>(`/manage-emp/${employeeId}`, { token });
  return (
    employee.leavePolicy ??
    [...(employee.empLeavePolicy ?? [])].sort(
      (a, b) =>
        new Date(b.effectFrom ?? 0).getTime() -
        new Date(a.effectFrom ?? 0).getTime(),
    )[0]?.leavePolicy ??
    {}
  );
}

export async function getLeaveBalance(
  employeeId: number,
  token: string | null,
  loadPolicy = () => getEmployeeLeavePolicy(employeeId, token),
): Promise<LeaveBalance> {
  type UsageRecord = {
    sickUsed?: number | string | null;
    casualUsed?: number | string | null;
    privilegedUsed?: number | string | null;
    compOffUsed?: number | string | null;
    maternityUsed?: number | string | null;
    paternityUsed?: number | string | null;
  };

  const [usage, policy, privilegedResponse] = await Promise.all([
    apiRequest<UsageRecord>(`/emp-leave-balance/employee/${employeeId}`, {
      token,
    }),
    loadPolicy(),
    apiRequest<{ balance?: number | string | null }>(
      `/privileged-leave/balance/${employeeId}`,
      {
        token,
      },
    ).catch(() => null),
  ]);

  const numberValue = (value: unknown): number => {
    const number = Number(value);
    return Number.isFinite(number) ? number : 0;
  };

  const remaining = (entitled: unknown, used: unknown) =>
    Math.max(numberValue(entitled) - numberValue(used), 0);

  const sick = remaining(policy.sickLeaveCount, usage.sickUsed);
  const casual = remaining(policy.casualLeaveCount, usage.casualUsed);

  const privileged = Math.max(
    numberValue(privilegedResponse?.balance) -
      numberValue(usage.privilegedUsed),
    0,
  );

  // The current balance model has no Comp Off entitlement field.
  const compOff = null;

  const maternity = remaining(
    numberValue(policy.maternityLeaveCount) || 182,
    usage.maternityUsed,
  );

  const paternity = remaining(
    numberValue(policy.paternityLeaveCount) || 15,
    usage.paternityUsed,
  );

  return {
    sick,
    casual,
    privileged,
    compOff,
    mtl: maternity,
    ptl: paternity,
    totalAvailable: sick + casual + privileged,
  };
}

export async function getLeaveRequest(id: number, token: string | null) {
  return apiRequest<RawLeaveApplication>(`/leave-application/${id}`, {
    method: "GET",
    token,
  });
}

export async function createLeaveRequest(
  employeeId: number,
  data: CreateLeaveRequest,
  token: string,
) {
  const employee = await apiRequest<{
    id: number;
    companyID?: number | null;
    branchesID?: number | null;
    serviceProviderID?: number | null;
  }>(`/manage-emp/${employeeId}`, { token });

  const companyID = employee?.companyID;
  const branchesID = employee?.branchesID;
  if (
    employee?.id !== employeeId ||
    !companyID || !Number.isSafeInteger(companyID) || companyID < 1 ||
    !branchesID || !Number.isSafeInteger(branchesID) || branchesID < 1
  ) {
    throw new Error("Your current employee company or branch could not be verified.");
  }

  const request = await apiRequest<RawLeaveApplication>("/leave-application", {
    method: "POST",
    token,
    body: JSON.stringify({
      ...data,
      manageEmployeeID: employeeId,
      companyID,
      branchesID,
      serviceProviderID: employee.serviceProviderID ?? undefined,
      status: "Pending",
    }),
  }).catch((error: unknown) => {
    if (error instanceof ApiError && error.status >= 400 && error.status < 500 && error.status !== 408) {
      throw error;
    }
    throw new LeaveSubmissionUnconfirmedError();
  });

  if (!Number.isSafeInteger(request?.id) || request.id < 1 || request.manageEmployeeID !== employeeId) {
    throw new LeaveSubmissionUnconfirmedError();
  }

  return request;
}

export async function revokeLeaveRequest(
  id: number,
  revokedReason: string | undefined,
  token: string | null,
) {
  return apiRequest<RawLeaveApplication>(`/leave-application/revoke/${id}`, {
    method: "PATCH",
    token,
    body: JSON.stringify({
      revokedReason,
    }),
  });
}

export async function deleteLeaveRequest(id: number, token: string | null) {
  return apiRequest<void>(`/leave-application/${id}`, {
    method: "DELETE",
    token,
  });
}
