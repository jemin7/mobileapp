import { apiRequest } from "./client";

const TEAM_REQUESTS_PATH = "/overtime-policy/requests";

export type OvertimeRequest = {
  id: number;
  companyID: number;
  employeeID: number;
  workDate: string;
  plannedStart?: string | null;
  plannedEnd?: string | null;
  requestedMinutes?: number | null;
  status: string;
  source?: string | null;
  changeRequestStatus?: string | null;
  createdAt?: string | null;
  updatedAt?: string | null;
  employee?: {
    employeeID?: string | null;
    employeeFirstName?: string | null;
    employeeLastName?: string | null;
    branches?: { branchName?: string | null } | null;
    departments?: { departmentName?: string | null } | null;
    designations?: { designation?: string | null } | null;
    workShift?: { workShiftName?: string | null; isFlexible?: boolean } | null;
  } | null;
  overtimePolicy?: { allowManagerOverwrite?: boolean } | null;
  calculation?: {
    systemMinutes?: number | null;
    requiredNormalMinutes?: number | null;
    normalCompletion?: string | null;
    shiftKind?: string | null;
    payableMinutes?: number | null;
  } | null;
};

export type OvertimeDecision =
  | { action: "approve"; minutes?: number; remark?: string }
  | { action: "reject"; reason: string }
  | { action: "change-decision"; approve: boolean; reason?: string };

export async function getTeamOvertimeRequests(token: string, signal?: AbortSignal) {
  const response = await apiRequest<{ requests: OvertimeRequest[]; history: OvertimeRequest[] } | []>(
    `${TEAM_REQUESTS_PATH}/team`,
    { token, signal },
  );

  if (Array.isArray(response) && response.length === 0) {
    return { requests: [], history: [] };
  }

  if (response && "requests" in response && Array.isArray(response.requests) && Array.isArray(response.history)) {
    return response;
  }

  throw new Error("The overtime approvals response could not be read.");
}

export function decideTeamOvertimeRequest(id: number, decision: OvertimeDecision, token: string) {
  const { action, ...body } = decision;
  return apiRequest<OvertimeRequest>(`${TEAM_REQUESTS_PATH}/${id}/${action}`, {
    method: "POST",
    token,
    body: JSON.stringify(body),
  });
}

export function getOvertimeSystemMinutes(request: OvertimeRequest) {
  return request.calculation?.systemMinutes ?? request.requestedMinutes ?? 0;
}
