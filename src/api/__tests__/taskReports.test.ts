import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  TASK_REPORT_DESCRIPTION_MAX_LENGTH,
  TASK_REPORT_REASONS,
  buildTaskParticipantReportPayload,
  extractReportableTaskParticipants,
  formatSuspensionCountdown,
  getSuspensionRemainingMs,
  getTaskReportReasonLabel,
  getTaskReportStatusDisplay,
  isModeratedTaskChatMessage,
  isTaskChatMessageReportable,
  isTaskCommunicationSuspendedError,
  normalizeMyTaskReportDetailResponse,
  normalizeMyTaskReportsResponse,
  parseAlreadyReportedFromErrorData,
  parseTaskCommunicationStatus,
  parseTaskReportReceipt,
  sanitizeTaskChatMessage,
  validateTaskReportInput,
} from "../taskReportsLogic.ts";

describe("TASK_REPORT_REASONS", () => {
  it("matches exact web labels and enum codes", () => {
    assert.deepEqual(TASK_REPORT_REASONS, [
      ["ABUSIVE_LANGUAGE", "Abusive Language"],
      ["HARASSMENT", "Harassment or Bullying"],
      ["THREAT", "Threatening Behaviour"],
      ["DISCRIMINATION", "Hate or Discrimination"],
      ["INAPPROPRIATE_CONTENT", "Sexual or Inappropriate Content"],
      ["SPAM", "Spam"],
      ["CONFIDENTIAL_INFORMATION", "Privacy Violation"],
      ["OTHER", "Other"],
    ]);
  });
});

describe("validateTaskReportInput & participant payload", () => {
  it("requires a reason and allows optional details up to 2000 characters", () => {
    const missing = validateTaskReportInput({ reason: null, description: "abc" });
    assert.equal(missing.isValid, false);

    const validOptional = validateTaskReportInput({
      reason: "HARASSMENT",
      description: "   ",
    });
    assert.equal(validOptional.isValid, true);
    assert.deepEqual(validOptional.payload, { reason: "HARASSMENT" });

    const tooLong = validateTaskReportInput({
      reason: "SPAM",
      description: "x".repeat(TASK_REPORT_DESCRIPTION_MAX_LENGTH + 1),
    });
    assert.equal(tooLong.isValid, false);
  });

  it("requires nonblank explanation when OTHER is selected", () => {
    const blankOther = validateTaskReportInput({
      reason: "OTHER",
      description: "   \n  ",
    });
    assert.equal(blankOther.isValid, false);
    assert.ok(blankOther.errors.description);

    const validOther = validateTaskReportInput({
      reason: "OTHER",
      description: "  Repeated off-topic messages  ",
    });
    assert.equal(validOther.isValid, true);
    assert.deepEqual(validOther.payload, {
      reason: "OTHER",
      description: "Repeated off-topic messages",
    });
  });

  it("builds participant report payload with numeric employeeId only", () => {
    const payload = buildTaskParticipantReportPayload(22, {
      reason: "THREAT",
      description: "Detail",
    });
    assert.deepEqual(payload, {
      employeeId: 22,
      reason: "THREAT",
      description: "Detail",
    });
    assert.throws(() =>
      buildTaskParticipantReportPayload(0, { reason: "SPAM" }),
    );
  });
});

describe("report receipts and duplicate handling", () => {
  it("parses normal submission receipt with reference", () => {
    const receipt = parseTaskReportReceipt({
      ok: true,
      reportId: 101,
      reportReference: "TR-2026-0101",
      status: "PENDING",
      isBlocked: false,
      message: "Report submitted successfully",
    });
    assert.equal(receipt.alreadyReported, false);
    assert.equal(receipt.reportReference, "TR-2026-0101");
    assert.equal(receipt.status, "PENDING");
  });

  it("handles alreadyReported on 200 or 409 payloads", () => {
    const duplicateOk = parseTaskReportReceipt({
      ok: true,
      alreadyReported: true,
      reportId: 88,
      reportReference: "TR-2026-0088",
      status: "UNDER_REVIEW",
    });
    assert.equal(duplicateOk.alreadyReported, true);
    assert.equal(duplicateOk.reportReference, "TR-2026-0088");
    assert.equal(duplicateOk.status, "UNDER_REVIEW");

    const duplicate409 = parseAlreadyReportedFromErrorData(409, {
      alreadyReported: true,
      reportReference: "TR-2026-0088",
      status: "PENDING",
    });
    assert.ok(duplicate409);
    assert.equal(duplicate409?.alreadyReported, true);
    assert.equal(duplicate409?.reportReference, "TR-2026-0088");
  });
});

describe("My Task Reports normalization & status badges", () => {
  it("normalizes /me list and detail responses including ESCALATED", () => {
    const items = normalizeMyTaskReportsResponse({
      items: [
        {
          id: 10,
          reportReference: "TR-10",
          reportType: "MESSAGE",
          reason: "CONFIDENTIAL_INFORMATION",
          status: "ESCALATED",
          taskId: 4,
          taskCode: "TSK-04",
          taskName: "Site audit",
          createdAt: "2026-12-10T10:00:00.000Z",
        },
      ],
    });
    assert.equal(items.length, 1);
    assert.equal(items[0].reportReference, "TR-10");
    assert.equal(getTaskReportReasonLabel(items[0].reason), "Privacy Violation");
    assert.equal(getTaskReportStatusDisplay("ESCALATED").label, "Escalated");
    assert.equal(getTaskReportStatusDisplay("UNDER_REVIEW").label, "Under Review");
    assert.equal(getTaskReportStatusDisplay("RESOLVED").label, "Resolved");
    assert.equal(getTaskReportStatusDisplay("DISMISSED").label, "Dismissed");

    const detail = normalizeMyTaskReportDetailResponse({
      data: {
        id: 10,
        reportReference: "TR-10",
        reportType: "USER",
        reason: "HARASSMENT",
        status: "RESOLVED",
        reviewRemarks: "Handled by HR",
      },
    });
    assert.equal(detail.status, "RESOLVED");
    assert.equal(detail.reviewRemarks, "Handled by HR");
  });
});

describe("message eligibility and moderated message sanitization", () => {
  const me = { id: 500, employee: { id: 25 } };
  const task = {
    createdByEmployeeID: 10,
    assignments: [{ manageEmployeeID: 25 }, { manageEmployeeID: 30 }],
  };

  it("hides menu on own messages, removed messages, and system messages", () => {
    assert.equal(
      isTaskChatMessageReportable(
        {
          id: 1,
          taskID: 7,
          employeeID: 25,
          message: "My own message",
          createdAt: "2026-12-10T10:00:00Z",
        },
        me,
        task,
      ),
      false,
    );

    assert.equal(
      isTaskChatMessageReportable(
        {
          id: 2,
          taskID: 7,
          employeeID: 30,
          message: "Removed text",
          moderatedAt: "2026-12-10T10:05:00Z",
          createdAt: "2026-12-10T10:00:00Z",
        },
        me,
        task,
      ),
      false,
    );

    assert.equal(
      isTaskChatMessageReportable(
        {
          id: 3,
          taskID: 7,
          employeeID: 30,
          message: "Site Mark IN at 10:00 AM\nCoordinates: 12.9, 77.5",
          createdAt: "2026-12-10T10:00:00Z",
        },
        me,
        task,
      ),
      false,
    );

    assert.equal(
      isTaskChatMessageReportable(
        {
          id: 4,
          taskID: 7,
          employeeID: 30,
          message: "Task status changed from Open to Work in Progress",
          createdAt: "2026-12-10T10:00:00Z",
        },
        me,
        task,
      ),
      false,
    );

    assert.equal(
      isTaskChatMessageReportable(
        {
          id: 5,
          taskID: 7,
          employeeID: 30,
          message: "Normal peer message",
          createdAt: "2026-12-10T10:00:00Z",
        },
        me,
        task,
      ),
      true,
    );

    assert.equal(
      isTaskChatMessageReportable(
        {
          id: 6,
          taskID: 7,
          userId: 901,
          senderName: "wanda",
          message: "hellooo",
          createdAt: "2026-12-10T10:00:00Z",
        },
        me,
        { createdByEmployeeID: 10, assignments: [{ manageEmployeeID: 30 }] },
      ),
      true,
    );

    assert.equal(
      isTaskChatMessageReportable(
        {
          id: 7,
          taskID: 7,
          employeeID: 10,
          senderName: "System",
          message: "wanda has been suspended from sending messages and attachments in this task for 5 minutes.",
          createdAt: "2026-12-10T10:00:00Z",
        },
        me,
        task,
      ),
      false,
    );

    assert.equal(
      isTaskChatMessageReportable(
        {
          id: 8,
          taskID: 7,
          senderName: "System",
          message: "📋 Task created\nCode: TASK-0004",
          createdAt: "2026-12-10T10:00:00Z",
        },
        me,
        task,
      ),
      false,
    );
  });

  it("discards cached original text and attachmentUrl when moderatedAt is present", () => {
    const moderated = sanitizeTaskChatMessage({
      id: 9,
      taskID: 7,
      employeeID: 30,
      message: "Original offensive text",
      attachmentUrl: "/task-projects/7/chat-attachments/secret.jpg",
      moderatedAt: "2026-12-10T11:00:00Z",
      createdAt: "2026-12-10T10:00:00Z",
    });

    assert.equal(isModeratedTaskChatMessage(moderated), true);
    assert.equal(moderated.attachmentUrl, null);
    assert.notEqual(moderated.message, "Original offensive text");
  });
});

describe("extractReportableTaskParticipants", () => {
  it("deduplicates participants by numeric employee DB ID and excludes self", () => {
    const participants = extractReportableTaskParticipants(
      {
        id: 7,
        createdByEmployeeID: 10,
        createdByName: "Alice Lead",
        assignments: [
          {
            manageEmployeeID: 25,
            manageEmployee: { employeeFirstName: "Self", employeeLastName: "User" },
          },
          {
            manageEmployeeID: 30,
            manageEmployee: { employeeFirstName: "Bob", employeeLastName: "Peer" },
          },
        ],
        engineerAssignments: [
          { manageEmployeeID: 30, engineerName: "Bob Peer" },
          { manageEmployeeID: 42, firstName: "Cara", lastName: "Eng" },
        ],
      },
      25,
    );

    assert.deepEqual(
      participants.map((p) => p.employeeId),
      [10, 30, 42],
    );
  });
});

describe("monotonic communication status & TASK_COMMUNICATION_SUSPENDED", () => {
  it("scopes to taskId and computes countdown with monotonic clock", () => {
    const wrongTask = parseTaskCommunicationStatus(
      {
        taskId: 99,
        serverTime: "2026-12-10T10:00:00.000Z",
        canSendMessage: false,
        canUploadAttachment: false,
        isSuspended: true,
        suspension: {
          durationMinutes: 5,
          expiresAt: "2026-12-10T10:05:00.000Z",
          remainingSeconds: 300,
        },
      },
      7,
      10_000,
    );
    assert.equal(wrongTask, null);

    const anchored = parseTaskCommunicationStatus(
      {
        taskId: 7,
        serverTime: "2026-12-10T10:00:00.000Z",
        canSendMessage: false,
        canUploadAttachment: false,
        isSuspended: true,
        suspension: {
          durationMinutes: 5,
          expiresAt: "2026-12-10T10:05:00.000Z",
          remainingSeconds: 300,
        },
      },
      7,
      10_000,
    );
    assert.ok(anchored);
    assert.equal(getSuspensionRemainingMs(anchored, 10_000), 300_000);
    assert.equal(getSuspensionRemainingMs(anchored, 130_000), 180_000);
    assert.equal(formatSuspensionCountdown(180_000), "03:00");
    assert.equal(getSuspensionRemainingMs(anchored, 315_000), 0);
  });

  it("detects 403 TASK_COMMUNICATION_SUSPENDED without matching 401", () => {
    assert.equal(
      isTaskCommunicationSuspendedError(403, {
        code: "TASK_COMMUNICATION_SUSPENDED",
        message: "Suspended for 5 minutes.",
      }),
      true,
    );
    assert.equal(
      isTaskCommunicationSuspendedError(401, {
        code: "TASK_COMMUNICATION_SUSPENDED",
      }),
      false,
    );
  });
});
