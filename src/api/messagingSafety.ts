import { ApiError, apiRequest } from "./client";

const basePath = "/employee-memo/safety";

export const REPORT_REASONS = [
  ["HARASSMENT", "Harassment"],
  ["BULLYING", "Bullying"],
  ["ABUSIVE_LANGUAGE", "Abusive Language"],
  ["SEXUAL_HARASSMENT", "Sexual Harassment"],
  ["INAPPROPRIATE_CONTENT", "Inappropriate Content"],
  ["HATE_SPEECH", "Hate Speech"],
  ["DISCRIMINATION", "Discrimination"],
  ["THREAT", "Threat"],
  ["SPAM", "Spam"],
  ["FRAUD", "Fraud"],
  ["CONFIDENTIAL_INFORMATION", "Confidential Information"],
  ["OTHER", "Other"],
] as const;

export type ReportReason = (typeof REPORT_REASONS)[number][0];

export type ReportTarget =
  | { type: "user"; employeeId: number; name: string }
  | ({ type: "message"; employeeId: number; name: string; preview: string } & (
    { memoId: number; taskChatId?: never } | { taskChatId: number; memoId?: never }
  ));

type ReportInput = { reason: ReportReason; description?: string; alsoBlock: boolean };

export type BlockStatus = {
  employeeId: number;
  isBlockedByMe: boolean;
  canSendMessage: boolean;
};

export type BlockedEmployee = {
  id: number;
  blockedEmployeeId: number;
  blockedAt?: string | null;
  employee?: {
    employeeID?: string | null;
    employeeFirstName?: string | null;
    employeeLastName?: string | null;
  } | null;
};

export type SubmittedReport = {
  id: number;
  reportReference?: string | null;
  reportType: string;
  reason: string;
  status: string;
  createdAt?: string | null;
  resolvedAt?: string | null;
};

type ReportReceipt = { ok: true; reportReference?: string | null; isBlocked?: boolean };

function asRecord(value: unknown): Record<string, unknown> | undefined {
  return value != null && typeof value === "object" ? value as Record<string, unknown> : undefined;
}

function isId(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value > 0;
}

function invalidResponse() {
  return new ApiError(502, "Unexpected messaging safety response.");
}

export async function getBlockStatus(employeeId: number, token: string, signal?: AbortSignal) {
  const result = asRecord(await apiRequest<unknown>(`${basePath}/block-status/${employeeId}`, {
    token, signal, cache: "no-store",
  }));
  if (result?.employeeId !== employeeId || typeof result.isBlockedByMe !== "boolean" ||
      typeof result.canSendMessage !== "boolean") {
    throw invalidResponse();
  }
  return { employeeId, isBlockedByMe: result.isBlockedByMe, canSendMessage: result.canSendMessage };
}

export function setEmployeeBlocked(employeeId: number, blocked: boolean, token: string) {
  return apiRequest<unknown>(blocked ? `${basePath}/block` : `${basePath}/block/${employeeId}`, {
    method: blocked ? "POST" : "DELETE",
    token,
    body: blocked ? JSON.stringify({ employeeId }) : undefined,
  });
}

export async function getBlockedEmployees(token: string, signal?: AbortSignal) {
  const result = await apiRequest<unknown>(`${basePath}/blocked-users`, { token, signal, cache: "no-store" });
  if (!Array.isArray(result) || !result.every((row) => isId(row?.id) && isId(row?.blockedEmployeeId))) {
    throw invalidResponse();
  }
  return result as BlockedEmployee[];
}

export async function getMyReports(token: string, signal?: AbortSignal) {
  const result = await apiRequest<unknown>(`${basePath}/my-reports`, { token, signal, cache: "no-store" });
  if (!Array.isArray(result) || !result.every((row) =>
    isId(row?.id) && typeof row.reportType === "string" &&
    typeof row.reason === "string" && typeof row.status === "string",
  )) {
    throw invalidResponse();
  }
  return result as SubmittedReport[];
}

export async function submitSafetyReport(target: ReportTarget, input: ReportInput, token: string) {
  const payload = target.type === "user"
    ? { employeeId: target.employeeId }
    : target.taskChatId !== undefined
      ? { taskChatId: target.taskChatId }
      : { memoId: target.memoId };
  const result = asRecord(await apiRequest<unknown>(`${basePath}/report/${target.type}`, {
    method: "POST",
    token,
    body: JSON.stringify({ ...payload, ...input }),
  }));
  if (result?.ok !== true) throw invalidResponse();

  const receipt: ReportReceipt = {
    ok: true,
    reportReference: typeof result.reportReference === "string" ? result.reportReference : undefined,
    isBlocked: result.isBlocked === true,
  };
  return receipt;
}

function errorCode(error: ApiError): string {
  const data = asRecord(error.data);
  const code = data?.code ?? data?.errorCode ?? asRecord(data?.error)?.code ?? asRecord(data?.message)?.code;
  return typeof code === "string" ? code.toUpperCase() : "";
}

export function isMessagingRestriction(error: unknown) {
  if (!(error instanceof ApiError) || (error.status !== 403 && error.status !== 409)) return false;
  const code = errorCode(error);
  return /(?:^|_)(?:BLOCKED|BLOCK_RESTRICTION)(?:_|$)/.test(code) ||
    ["MEMO_COMMUNICATION_UNAVAILABLE", "COMMUNICATION_UNAVAILABLE", "DIRECT_MESSAGE_RESTRICTED", "MESSAGING_NOT_ALLOWED", "EMPLOYEE_BLOCK_EXISTS"].includes(code);
}

export function safetyErrorMessage(error: unknown) {
  if (!(error instanceof ApiError)) return "Check your connection and try again.";

  const code = errorCode(error);
  if (code === "DESCRIPTION_REQUIRED") return "Enter additional details for this report.";
  if (code === "INVALID_REASON") return "Select a valid report reason.";

  switch (error.status) {
    case 400: return "Check the details you entered and try again.";
    case 401: return "Your session has expired. Sign in again.";
    case 403: return "You don’t have permission to complete this action.";
    case 404: return "This employee or message is unavailable.";
    case 409: return "This action was already taken or conflicts with a recent change.";
    case 429: return "Too many requests. Wait a moment and try again.";
    default: return "The server couldn’t complete this request. Try again later.";
  }
}
