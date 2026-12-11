import type { EmployeeUser } from "./auth";
import type { TaskChatMessage, TaskProject } from "./tasks";

export const TASK_REPORT_DESCRIPTION_MAX_LENGTH = 2000;

export const TASK_REPORT_REASONS = [
  ["ABUSIVE_LANGUAGE", "Abusive Language"],
  ["HARASSMENT", "Harassment or Bullying"],
  ["THREAT", "Threatening Behaviour"],
  ["DISCRIMINATION", "Hate or Discrimination"],
  ["INAPPROPRIATE_CONTENT", "Sexual or Inappropriate Content"],
  ["SPAM", "Spam"],
  ["CONFIDENTIAL_INFORMATION", "Privacy Violation"],
  ["OTHER", "Other"],
] as const;

export type TaskReportReason = (typeof TASK_REPORT_REASONS)[number][0];

export type TaskReportStatus =
  | "PENDING"
  | "UNDER_REVIEW"
  | "RESOLVED"
  | "DISMISSED"
  | "ESCALATED"
  | (string & {});

export type TaskReportType = "MESSAGE" | "USER" | (string & {});

export type TaskReportTarget =
  | {
      kind: "chat-message";
      chatId: number;
      taskId: number;
      taskCode?: string | null;
      taskTitle: string;
      senderName: string;
      employeeId?: number | null;
      timestamp?: string | null;
      messagePreview: string;
    }
  | {
      kind: "chat-user";
      chatId: number;
      taskId: number;
      taskCode?: string | null;
      taskTitle: string;
      senderName: string;
      employeeId?: number | null;
      timestamp?: string | null;
      messagePreview: string;
    }
  | {
      kind: "task-participant";
      taskId: number;
      taskCode?: string | null;
      taskTitle: string;
      employeeId: number;
      participantName: string;
      participantRole?: string | null;
    };

export type TaskReportSubmissionInput = {
  reason: TaskReportReason | null;
  description: string;
};

export type TaskReportPayload = {
  reason: TaskReportReason;
  description?: string;
};

export type TaskParticipantReportPayload = TaskReportPayload & {
  employeeId: number;
};

export type TaskReportValidationResult =
  | {
      isValid: true;
      payload: TaskReportPayload;
      errors: { reason?: string; description?: string };
    }
  | {
      isValid: false;
      payload: null;
      errors: { reason?: string; description?: string };
    };

export type TaskReportReceipt = {
  ok: boolean;
  reportId: number | null;
  reportReference: string | null;
  status: TaskReportStatus;
  isBlocked: boolean;
  alreadyReported: boolean;
  message: string;
};

export type TaskReportSummary = {
  id: number;
  reportReference: string;
  reportType: TaskReportType;
  reason: TaskReportReason | (string & {});
  status: TaskReportStatus;
  description?: string | null;
  taskId?: number | null;
  taskCode?: string | null;
  taskName?: string | null;
  reportedEmployeeId?: number | null;
  reportedEmployeeName?: string | null;
  messagePreview?: string | null;
  reviewRemarks?: string | null;
  createdAt?: string | null;
  updatedAt?: string | null;
  reviewedAt?: string | null;
  resolvedAt?: string | null;
};

export type TaskCommunicationSuspension = {
  id?: number | null;
  durationMinutes?: number | null;
  expiresAt?: string | null;
  remainingSeconds?: number | null;
  reason?: string | null;
  status?: string | null;
};

export type TaskCommunicationStatus = {
  taskId: number;
  serverTime: string;
  canSendMessage: boolean;
  canUploadAttachment: boolean;
  isSuspended: boolean;
  suspension: TaskCommunicationSuspension | null;
};

export type AnchoredTaskCommunicationStatus = {
  status: TaskCommunicationStatus;
  syncedAtMonotonicMs: number;
  expiresAtMonotonicMs: number | null;
};

export type ReportableTaskParticipant = {
  employeeId: number;
  name: string;
  roleLabel?: string | null;
};

function asRecord(value: unknown): Record<string, unknown> | undefined {
  return value != null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;
}

function asPositiveInt(value: unknown): number | null {
  if (typeof value === "number" && Number.isSafeInteger(value) && value > 0) {
    return value;
  }
  if (typeof value === "string" && /^\d+$/.test(value.trim())) {
    const parsed = Number(value.trim());
    if (Number.isSafeInteger(parsed) && parsed > 0) return parsed;
  }
  return null;
}

function asTrimmedString(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

export function getTaskReportReasonLabel(reason?: string | null): string {
  if (!reason) return "Other";
  const normalized = reason.trim().toUpperCase();
  const match = TASK_REPORT_REASONS.find(([code]) => code === normalized);
  if (match) return match[1];
  return reason
    .trim()
    .toLowerCase()
    .replace(/_/g, " ")
    .replace(/\b\w/g, (char) => char.toUpperCase());
}

export function getTaskReportTypeLabel(reportType?: string | null): string {
  const normalized = reportType?.trim().toUpperCase();
  if (normalized === "MESSAGE" || normalized === "CHAT_MESSAGE") {
    return "Message Report";
  }
  if (normalized === "USER" || normalized === "EMPLOYEE") {
    return "User Report";
  }
  return reportType?.trim() || "Task Report";
}

export function getTaskReportStatusDisplay(
  status?: string | null,
  isDark = false,
): {
  label: string;
  normalized: string;
  color: string;
  backgroundColor: string;
} {
  const normalized = (status ?? "PENDING").trim().toUpperCase();
  switch (normalized) {
    case "PENDING":
      return {
        label: "Pending",
        normalized,
        color: isDark ? "#FCD34D" : "#B45309",
        backgroundColor: isDark ? "rgba(245, 158, 11, 0.18)" : "#FEF3C7",
      };
    case "UNDER_REVIEW":
      return {
        label: "Under Review",
        normalized,
        color: isDark ? "#93C5FD" : "#1D4ED8",
        backgroundColor: isDark ? "rgba(59, 130, 246, 0.18)" : "#DBEAFE",
      };
    case "RESOLVED":
      return {
        label: "Resolved",
        normalized,
        color: isDark ? "#6EE7B7" : "#047857",
        backgroundColor: isDark ? "rgba(16, 185, 129, 0.18)" : "#D1FAE5",
      };
    case "DISMISSED":
      return {
        label: "Dismissed",
        normalized,
        color: isDark ? "#CBD5E1" : "#475569",
        backgroundColor: isDark ? "rgba(148, 163, 184, 0.18)" : "#E2E8F0",
      };
    case "ESCALATED":
      return {
        label: "Escalated",
        normalized,
        color: isDark ? "#FCA5A5" : "#B91C1C",
        backgroundColor: isDark ? "rgba(239, 68, 68, 0.18)" : "#FEE2E2",
      };
    default:
      return {
        label: normalized.replace(/_/g, " "),
        normalized,
        color: isDark ? "#CBD5E1" : "#475569",
        backgroundColor: isDark ? "rgba(148, 163, 184, 0.18)" : "#E2E8F0",
      };
  }
}

export function validateTaskReportInput(
  input: TaskReportSubmissionInput,
): TaskReportValidationResult {
  const errors: { reason?: string; description?: string } = {};

  if (!input.reason || !TASK_REPORT_REASONS.some(([code]) => code === input.reason)) {
    errors.reason = "Select a reason for your report.";
  }

  const trimmed = input.description.trim();
  if (input.description.length > TASK_REPORT_DESCRIPTION_MAX_LENGTH) {
    errors.description = `Details must be ${TASK_REPORT_DESCRIPTION_MAX_LENGTH} characters or fewer.`;
  } else if (input.reason === "OTHER" && trimmed.length === 0) {
    errors.description = "Please provide an explanation when selecting Other.";
  }

  if (errors.reason || errors.description || !input.reason) {
    return { isValid: false, payload: null, errors };
  }

  const payload: TaskReportPayload = {
    reason: input.reason,
    ...(trimmed ? { description: trimmed } : {}),
  };

  return { isValid: true, payload, errors: {} };
}

export function buildTaskParticipantReportPayload(
  employeeId: number,
  payload: TaskReportPayload,
): TaskParticipantReportPayload {
  if (!Number.isSafeInteger(employeeId) || employeeId <= 0) {
    throw new Error("A valid employee ID is required to report a participant.");
  }

  return {
    employeeId,
    reason: payload.reason,
    ...(payload.description ? { description: payload.description } : {}),
  };
}

export function parseTaskReportReceipt(raw: unknown): TaskReportReceipt {
  const record = asRecord(raw);
  if (!record) {
    throw new Error("Unexpected task report response.");
  }

  const inner = asRecord(record.data) ?? asRecord(record.report) ?? record;
  const alreadyReported =
    record.alreadyReported === true || inner.alreadyReported === true;
  const ok = record.ok === true || alreadyReported || asPositiveInt(inner.reportId ?? inner.id) != null;
  if (!ok) {
    throw new Error("Unexpected task report response.");
  }

  const reportReference =
    asTrimmedString(inner.reportReference) ??
    asTrimmedString(record.reportReference) ??
    asTrimmedString(inner.reference) ??
    null;

  const status =
    asTrimmedString(inner.status) ??
    asTrimmedString(record.status) ??
    "PENDING";

  const message =
    asTrimmedString(record.message) ??
    asTrimmedString(inner.message) ??
    (alreadyReported
      ? "You already have an open report."
      : "Report submitted successfully.");

  return {
    ok: true,
    reportId: asPositiveInt(inner.reportId ?? inner.id ?? record.reportId),
    reportReference,
    status,
    isBlocked: record.isBlocked === true || inner.isBlocked === true,
    alreadyReported,
    message,
  };
}

export function parseAlreadyReportedFromErrorData(
  status: number,
  data: unknown,
): TaskReportReceipt | null {
  if (status !== 409 && status !== 200 && status !== 201) return null;
  const record = asRecord(data);
  if (!record) return null;

  const inner = asRecord(record.data) ?? asRecord(record.report) ?? record;
  const code = extractApiErrorCode(status, data);
  const alreadyReported =
    record.alreadyReported === true ||
    inner.alreadyReported === true ||
    code === "ALREADY_REPORTED" ||
    code === "DUPLICATE_REPORT";

  if (!alreadyReported) return null;

  const reportReference =
    asTrimmedString(inner.reportReference) ??
    asTrimmedString(record.reportReference) ??
    asTrimmedString(inner.reference) ??
    null;

  const reportStatus =
    asTrimmedString(inner.status) ??
    asTrimmedString(record.status) ??
    "PENDING";

  return {
    ok: true,
    reportId: asPositiveInt(inner.reportId ?? inner.id ?? record.reportId),
    reportReference,
    status: reportStatus,
    isBlocked: false,
    alreadyReported: true,
    message:
      asTrimmedString(record.message) ??
      asTrimmedString(inner.message) ??
      "You already have an open report.",
  };
}

function normalizeTaskReportItem(raw: unknown): TaskReportSummary | null {
  const row = asRecord(raw);
  if (!row) return null;

  const id = asPositiveInt(row.id ?? row.reportId);
  if (!id) return null;

  const taskObj = asRecord(row.task) ?? asRecord(row.taskProject);
  const reportedObj =
    asRecord(row.reportedEmployee) ??
    asRecord(row.reportedUser) ??
    asRecord(row.targetEmployee);
  const chatObj = asRecord(row.chat) ?? asRecord(row.taskChat) ?? asRecord(row.message);

  const reportedFirstName = asTrimmedString(reportedObj?.employeeFirstName ?? reportedObj?.firstName);
  const reportedLastName = asTrimmedString(reportedObj?.employeeLastName ?? reportedObj?.lastName);
  const joinedReportedName = [reportedFirstName, reportedLastName].filter(Boolean).join(" ").trim() || null;

  const messagePreview =
    asTrimmedString(row.messagePreview) ??
    asTrimmedString(row.chatMessagePreview) ??
    asTrimmedString(row.reportedMessage) ??
    (chatObj && !chatObj.moderatedAt ? asTrimmedString(chatObj.message) : null) ??
    null;

  return {
    id,
    reportReference:
      asTrimmedString(row.reportReference) ??
      asTrimmedString(row.reference) ??
      `#${id}`,
    reportType: asTrimmedString(row.reportType) ?? "MESSAGE",
    reason: asTrimmedString(row.reason) ?? "OTHER",
    status: asTrimmedString(row.status) ?? "PENDING",
    description: asTrimmedString(row.description) ?? asTrimmedString(row.details),
    taskId: asPositiveInt(row.taskId ?? row.taskID ?? taskObj?.id),
    taskCode: asTrimmedString(row.taskCode ?? taskObj?.taskCode),
    taskName: asTrimmedString(
      row.taskName ?? row.taskTitle ?? taskObj?.taskName ?? taskObj?.title,
    ),
    reportedEmployeeId: asPositiveInt(
      row.reportedEmployeeId ?? row.reportedEmployeeID ?? reportedObj?.id,
    ),
    reportedEmployeeName:
      asTrimmedString(row.reportedEmployeeName ?? row.reportedUserName) ??
      joinedReportedName,
    messagePreview,
    reviewRemarks:
      asTrimmedString(row.reviewRemarks) ??
      asTrimmedString(row.remarks) ??
      asTrimmedString(row.resolutionNotes),
    createdAt: asTrimmedString(row.createdAt),
    updatedAt: asTrimmedString(row.updatedAt),
    reviewedAt: asTrimmedString(row.reviewedAt),
    resolvedAt: asTrimmedString(row.resolvedAt),
  };
}

export function normalizeMyTaskReportsResponse(raw: unknown): TaskReportSummary[] {
  const list = Array.isArray(raw)
    ? raw
    : (() => {
        const record = asRecord(raw);
        if (!record) return null;
        if (Array.isArray(record.items)) return record.items;
        if (Array.isArray(record.reports)) return record.reports;
        if (Array.isArray(record.data)) return record.data;
        const nested = asRecord(record.data);
        if (nested && Array.isArray(nested.items)) return nested.items;
        if (nested && Array.isArray(nested.reports)) return nested.reports;
        return null;
      })();

  if (!list) {
    throw new Error("Unexpected task reports list response.");
  }

  return list
    .map(normalizeTaskReportItem)
    .filter((item): item is TaskReportSummary => item !== null);
}

export function normalizeMyTaskReportDetailResponse(raw: unknown): TaskReportSummary {
  const record = asRecord(raw);
  const candidate =
    asRecord(record?.report) ??
    asRecord(record?.data) ??
    record;

  const parsed = normalizeTaskReportItem(candidate);
  if (!parsed) {
    throw new Error("Unexpected task report detail response.");
  }
  return parsed;
}

export function extractApiErrorCode(status: number, data: unknown): string {
  void status;
  const record = asRecord(data);
  if (!record) return "";
  const errorObj = asRecord(record.error);
  const messageObj = asRecord(record.message);
  const code =
    record.code ??
    record.errorCode ??
    errorObj?.code ??
    messageObj?.code;
  return typeof code === "string" ? code.trim().toUpperCase() : "";
}

export function isTaskCommunicationSuspendedError(
  status: number | undefined,
  data: unknown,
): boolean {
  return (
    status === 403 &&
    extractApiErrorCode(status, data) === "TASK_COMMUNICATION_SUSPENDED"
  );
}

export function isModeratedTaskChatMessage(
  message: Pick<
    TaskChatMessage,
    "moderatedAt" | "removedAt" | "isRemoved" | "isDeleted" | "moderationStatus"
  >,
): boolean {
  if (asTrimmedString(message.moderatedAt) || asTrimmedString(message.removedAt)) {
    return true;
  }
  if (message.isRemoved === true || message.isDeleted === true) {
    return true;
  }
  const modStatus = message.moderationStatus?.trim().toUpperCase();
  return modStatus === "REMOVED" || modStatus === "MODERATED" || modStatus === "DELETED";
}

export function sanitizeTaskChatMessage<T extends TaskChatMessage>(message: T): T {
  if (!isModeratedTaskChatMessage(message)) {
    return message;
  }

  const safeRemovedText =
    asTrimmedString(message.removedMessage) ??
    asTrimmedString(message.moderationMessage) ??
    "This message was removed by moderation.";

  // Discard any locally cached original text or attachment preview when moderatedAt is present.
  return {
    ...message,
    message: safeRemovedText,
    attachmentUrl: null,
  };
}

const NON_SYSTEM_MESSAGE_TYPES = new Set([
  "",
  "CHAT",
  "MESSAGE",
  "TEXT",
  "REMARK",
  "USER_MESSAGE",
  "ATTACHMENT",
]);

export function isSystemTaskChatMessage(message: TaskChatMessage): boolean {
  if (message.isSystemMessage === true || message.system === true) {
    return true;
  }

  const rawType = (
    message.messageType ??
    message.type ??
    message.eventType ??
    message.systemEvent ??
    ""
  )
    .trim()
    .toUpperCase();

  if (rawType && !NON_SYSTEM_MESSAGE_TYPES.has(rawType)) {
    return true;
  }

  const text = (message.message ?? "").trim();
  const sender = (message.senderName ?? "").trim().toLowerCase();

  if (sender === "system") {
    return true;
  }

  if (
    /^(?:📋\s*)?Task created\b/i.test(text) ||
    /\bhas been suspended from sending messages\b/i.test(text) ||
    /\bsuspension has been (?:revoked|lifted)\b/i.test(text) ||
    /^Site Mark (?:IN|OUT)\b/i.test(text) ||
    /^(?:Site (?:Check[- ]?In|Check[- ]?Out|Attendance)|Checked (?:in|out) at site)\b/i.test(
      text,
    ) ||
    /^(?:Task status (?:changed|updated)|Status (?:changed|updated) (?:from|to))\b/i.test(
      text,
    ) ||
    /\bupdated task status (?:from|to)\b/i.test(text) ||
    /\bchanged status from\b/i.test(text)
  ) {
    return true;
  }

  return false;
}

export function isTaskChatMessageReportable(
  message: TaskChatMessage,
  currentUser: Pick<EmployeeUser, "id"> & { employee?: { id?: number | null } | null },
  _task?: Pick<TaskProject, "createdByEmployeeID" | "assignments" | "engineerAssignments" | "participants"> | null,
): boolean {
  if (!Number.isSafeInteger(message.id) || message.id <= 0) {
    return false;
  }

  if (isModeratedTaskChatMessage(message) || isSystemTaskChatMessage(message)) {
    return false;
  }

  const myEmployeeId = asPositiveInt(currentUser.employee?.id);
  const myUserId = asPositiveInt(currentUser.id);
  const senderEmployeeId = asPositiveInt(
    message.employeeID ??
      message.employeeId ??
      message.senderEmployeeId ??
      message.senderEmployeeID,
  );
  const senderUserId = asPositiveInt(
    message.userID ??
      message.userId ??
      message.senderUserId ??
      message.senderUserID,
  );

  if (myEmployeeId != null && senderEmployeeId != null && senderEmployeeId === myEmployeeId) {
    return false;
  }

  if (myUserId != null && senderUserId != null && senderUserId === myUserId) {
    return false;
  }

  if (senderEmployeeId == null && senderUserId == null && !asTrimmedString(message.senderName)) {
    return false;
  }

  if (message.recipientEmployeeID != null) {
    return myEmployeeId != null && Number(message.recipientEmployeeID) === myEmployeeId;
  }

  return true;
}

export function extractReportableTaskParticipants(
  task: TaskProject | null | undefined,
  currentEmployeeId: number | null | undefined,
): ReportableTaskParticipant[] {
  if (!task) return [];

  const myId = asPositiveInt(currentEmployeeId);
  const map = new Map<number, ReportableTaskParticipant>();

  const add = (
    rawEmployeeId: unknown,
    nameParts: (string | null | undefined)[],
    roleLabel?: string | null,
  ) => {
    const employeeId = asPositiveInt(rawEmployeeId);
    if (!employeeId || (myId != null && employeeId === myId)) return;

    const cleanName = nameParts
      .map((part) => (typeof part === "string" ? part.trim() : ""))
      .filter(Boolean)
      .join(" ")
      .trim();

    const existing = map.get(employeeId);
    if (!existing) {
      map.set(employeeId, {
        employeeId,
        name: cleanName || `Employee #${employeeId}`,
        roleLabel: roleLabel?.trim() || null,
      });
    } else {
      if (existing.name.startsWith("Employee #") && cleanName) {
        existing.name = cleanName;
      }
      if (!existing.roleLabel && roleLabel?.trim()) {
        existing.roleLabel = roleLabel.trim();
      }
    }
  };

  for (const participant of task.participants ?? []) {
    add(
      participant.employeeId ?? participant.manageEmployeeID ?? participant.id,
      [
        participant.name,
        participant.fullName,
        participant.employeeFirstName,
        participant.employeeLastName,
      ],
      participant.role ?? participant.designation ?? null,
    );
  }

  add(
    task.createdByEmployeeID,
    [
      task.createdByEmployee?.employeeFirstName,
      task.createdByEmployee?.employeeLastName,
      task.createdByName,
    ],
    "Task Creator",
  );

  for (const assignment of task.assignments ?? []) {
    add(
      assignment.manageEmployeeID,
      [
        assignment.manageEmployee?.employeeFirstName,
        assignment.manageEmployee?.employeeLastName,
      ],
      "Assignee",
    );
  }

  for (const engineer of task.engineerAssignments ?? []) {
    add(
      engineer.manageEmployeeID ?? engineer.hrmsEmployeeId,
      [
        engineer.engineerName,
        engineer.firstName,
        engineer.lastName,
        engineer.engineerEmail,
        engineer.email,
      ],
      "Assigned Engineer",
    );
  }

  return [...map.values()].sort((a, b) => a.name.localeCompare(b.name));
}

export function parseTaskCommunicationStatus(
  raw: unknown,
  expectedTaskId: number,
  monotonicNowMs: number,
): AnchoredTaskCommunicationStatus | null {
  const root = asRecord(raw);
  if (!root) return null;

  const candidate = asRecord(root.communicationStatus) ?? asRecord(root.data) ?? root;
  const parsedTaskId = asPositiveInt(candidate.taskId ?? candidate.taskID) ?? expectedTaskId;
  if (parsedTaskId !== expectedTaskId) {
    return null;
  }

  const serverTime =
    asTrimmedString(candidate.serverTime) ?? new Date().toISOString();

  const suspensionRecord = asRecord(candidate.suspension);
  const isSuspended = candidate.isSuspended === true;
  const canSendMessage =
    typeof candidate.canSendMessage === "boolean"
      ? candidate.canSendMessage
      : !isSuspended;
  const canUploadAttachment =
    typeof candidate.canUploadAttachment === "boolean"
      ? candidate.canUploadAttachment
      : !isSuspended;

  const suspension: TaskCommunicationSuspension | null = suspensionRecord
    ? {
        id: asPositiveInt(suspensionRecord.id),
        durationMinutes:
          typeof suspensionRecord.durationMinutes === "number" &&
          Number.isFinite(suspensionRecord.durationMinutes)
            ? suspensionRecord.durationMinutes
            : null,
        expiresAt: asTrimmedString(suspensionRecord.expiresAt),
        remainingSeconds:
          typeof suspensionRecord.remainingSeconds === "number" &&
          Number.isFinite(suspensionRecord.remainingSeconds)
            ? Math.max(0, suspensionRecord.remainingSeconds)
            : null,
        reason: asTrimmedString(suspensionRecord.reason),
        status: asTrimmedString(suspensionRecord.status),
      }
    : null;

  let expiresAtMonotonicMs: number | null = null;
  if (isSuspended && suspension) {
    const serverMs = Date.parse(serverTime);
    const expiresMs = suspension.expiresAt ? Date.parse(suspension.expiresAt) : Number.NaN;
    if (Number.isFinite(serverMs) && Number.isFinite(expiresMs)) {
      expiresAtMonotonicMs = monotonicNowMs + Math.max(0, expiresMs - serverMs);
    } else if (typeof suspension.remainingSeconds === "number") {
      expiresAtMonotonicMs =
        monotonicNowMs + Math.max(0, suspension.remainingSeconds * 1000);
    }
  }

  return {
    status: {
      taskId: parsedTaskId,
      serverTime,
      canSendMessage,
      canUploadAttachment,
      isSuspended,
      suspension,
    },
    syncedAtMonotonicMs: monotonicNowMs,
    expiresAtMonotonicMs,
  };
}

export function getSuspensionRemainingMs(
  anchored: AnchoredTaskCommunicationStatus | null | undefined,
  monotonicNowMs: number,
): number {
  if (!anchored || !anchored.status.isSuspended || anchored.expiresAtMonotonicMs == null) {
    return 0;
  }

  return Math.max(0, anchored.expiresAtMonotonicMs - monotonicNowMs);
}

export function formatSuspensionCountdown(remainingMs: number): string {
  const totalSeconds = Math.max(0, Math.ceil(remainingMs / 1000));
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;

  const pad = (value: number) => String(value).padStart(2, "0");
  if (hours > 0) {
    return `${pad(hours)}:${pad(minutes)}:${pad(seconds)}`;
  }
  return `${pad(minutes)}:${pad(seconds)}`;
}
