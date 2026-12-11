import { getMonotonicTimeMs } from "../location/monotonicClock";
import { ApiError, apiRequest } from "./client";
import {
  buildTaskParticipantReportPayload,
  extractApiErrorCode,
  isTaskCommunicationSuspendedError,
  normalizeMyTaskReportDetailResponse,
  normalizeMyTaskReportsResponse,
  parseAlreadyReportedFromErrorData,
  parseTaskCommunicationStatus,
  parseTaskReportReceipt,
  validateTaskReportInput,
  type AnchoredTaskCommunicationStatus,
  type TaskReportReceipt,
  type TaskReportSubmissionInput,
  type TaskReportSummary,
  type TaskReportTarget,
} from "./taskReportsLogic";

const TASK_REPORTS_BASE_PATH = "/employee-memo/task-reports";

export function formatTaskReportError(error: unknown): string {
  if (error instanceof ApiError) {
    if (isTaskCommunicationSuspendedError(error.status, error.data)) {
      return error.message || "Your messaging access is temporarily suspended for this task.";
    }

    const code = extractApiErrorCode(error.status, error.data);
    if (code === "DESCRIPTION_REQUIRED") {
      return "Please provide an explanation when selecting Other.";
    }
    if (code === "INVALID_REASON") {
      return "Select a valid report reason.";
    }
    if (code === "CANNOT_REPORT_SELF") {
      return "You cannot report yourself or your own message.";
    }
    if (code === "SYSTEM_MESSAGE_NOT_REPORTABLE" || code === "MESSAGE_REMOVED") {
      return error.message || "This message cannot be reported.";
    }

    switch (error.status) {
      case 400:
        return error.message || "Check the report details and try again.";
      case 401:
        return "Your session has expired. Sign in again.";
      case 403:
        return error.message || "You do not have permission to perform this action.";
      case 404:
        return "This task, participant, or message is no longer available.";
      case 409:
        return error.message || "A report for this item already exists.";
      case 429:
        return "Too many requests. Please wait a moment and try again.";
      default:
        return error.message || "Unable to submit report right now. Try again later.";
    }
  }

  if (error instanceof Error && error.message.trim()) {
    return error.message;
  }

  return "Check your connection and try again.";
}

export async function submitTaskReport(
  target: TaskReportTarget,
  input: TaskReportSubmissionInput,
  token: string,
): Promise<TaskReportReceipt> {
  const validation = validateTaskReportInput(input);
  if (!validation.isValid) {
    throw new Error(
      validation.errors.reason ??
        validation.errors.description ??
        "Check the report details and try again.",
    );
  }

  let path: string;
  let body: string;

  if (target.kind === "chat-message") {
    path = `${TASK_REPORTS_BASE_PATH}/chats/${target.chatId}/message`;
    body = JSON.stringify(validation.payload);
  } else if (target.kind === "chat-user") {
    path = `${TASK_REPORTS_BASE_PATH}/chats/${target.chatId}/user`;
    body = JSON.stringify(validation.payload);
  } else {
    path = `${TASK_REPORTS_BASE_PATH}/tasks/${target.taskId}/user`;
    body = JSON.stringify(
      buildTaskParticipantReportPayload(target.employeeId, validation.payload),
    );
  }

  try {
    const response = await apiRequest<unknown>(path, {
      method: "POST",
      token,
      body,
    });
    return parseTaskReportReceipt(response);
  } catch (error) {
    if (error instanceof ApiError) {
      const duplicate = parseAlreadyReportedFromErrorData(error.status, error.data);
      if (duplicate) {
        return duplicate;
      }
    }
    throw error;
  }
}

export async function getMyTaskReports(
  token: string,
  signal?: AbortSignal,
): Promise<TaskReportSummary[]> {
  const response = await apiRequest<unknown>(`${TASK_REPORTS_BASE_PATH}/me`, {
    method: "GET",
    token,
    signal,
    cache: "no-store",
  });
  return normalizeMyTaskReportsResponse(response);
}

export async function getMyTaskReportDetail(
  reportId: number,
  token: string,
  signal?: AbortSignal,
): Promise<TaskReportSummary> {
  const response = await apiRequest<unknown>(`${TASK_REPORTS_BASE_PATH}/me/${reportId}`, {
    method: "GET",
    token,
    signal,
    cache: "no-store",
  });
  return normalizeMyTaskReportDetailResponse(response);
}

export async function getTaskCommunicationStatus(
  taskId: number,
  token: string,
  signal?: AbortSignal,
): Promise<AnchoredTaskCommunicationStatus> {
  const response = await apiRequest<unknown>(
    `${TASK_REPORTS_BASE_PATH}/tasks/${taskId}/communication-status`,
    {
      method: "GET",
      token,
      signal,
      cache: "no-store",
    },
  );
  const monotonicNowMs = getMonotonicTimeMs();
  const parsed = parseTaskCommunicationStatus(response, taskId, monotonicNowMs);
  if (!parsed) {
    throw new ApiError(502, "Unexpected task communication status response.");
  }
  return parsed;
}
