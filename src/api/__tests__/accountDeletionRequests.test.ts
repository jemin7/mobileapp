import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  canCancelDeletionRequest,
  findActiveDeletionRequest,
  formatActiveDeletionRequestMessage,
  formatDeletionHttpStatusError,
  getDeletionStatusDisplay,
  isActiveDeletionStatus,
  normalizePaginatedDeletionResponse,
  normalizeSingleDeletionResponse,
  resolveDeletionPlatform,
  validateDeletionRequestForm,
} from "../accountDeletionRequestsLogic.ts";

describe("resolveDeletionPlatform", () => {
  it("maps android and ios correctly and returns null for unsupported OS", () => {
    assert.equal(resolveDeletionPlatform("android"), "ANDROID");
    assert.equal(resolveDeletionPlatform("ios"), "IOS");
    assert.equal(resolveDeletionPlatform("web"), null);
    assert.equal(resolveDeletionPlatform("windows"), null);
  });
});

describe("validateDeletionRequestForm", () => {
  it("builds exact DTO without unsupported fields and omits empty phone", () => {
    const result = validateDeletionRequestForm({
      fullName: "  Banner Employee  ",
      registeredEmail: "banner@company.com",
      organization: "Acme Corp",
      phone: "   ",
      deletionRequestType: "DELETE_ACCOUNT",
      platform: "ANDROID",
      issueDescription: "  Please remove my mobile account.  ",
    });

    assert.equal(result.isValid, true);
    assert.deepEqual(result.errors, {});
    assert.deepEqual(result.dto, {
      fullName: "Banner Employee",
      registeredEmail: "banner@company.com",
      organization: "Acme Corp",
      deletionRequestType: "DELETE_ACCOUNT",
      platform: "ANDROID",
      issueDescription: "Please remove my mobile account.",
    });
    assert.equal("phone" in (result.dto ?? {}), false);
    assert.equal("actorId" in (result.dto ?? {}), false);
    assert.equal("companyId" in (result.dto ?? {}), false);
  });

  it("includes trimmed phone string when provided", () => {
    const result = validateDeletionRequestForm({
      fullName: "Banner Employee",
      registeredEmail: "banner@company.com",
      organization: "Acme Corp",
      phone: " +91 9876543210 ",
      deletionRequestType: "DELETE_BOTH",
      platform: "IOS",
      issueDescription: "Remove account and data",
    });

    assert.equal(result.isValid, true);
    assert.equal(result.dto?.phone, "+91 9876543210");
  });

  it("rejects empty whitespace issueDescription, missing type, missing email, and invalid phone", () => {
    const result = validateDeletionRequestForm({
      fullName: "",
      registeredEmail: "",
      organization: "",
      phone: "abc",
      deletionRequestType: null,
      platform: null,
      issueDescription: "   \n  ",
    });

    assert.equal(result.isValid, false);
    assert.equal(result.dto, null);
    assert.ok(result.errors.fullName);
    assert.ok(result.errors.registeredEmail);
    assert.ok(result.errors.organization);
    assert.ok(result.errors.phone);
    assert.ok(result.errors.deletionRequestType);
    assert.ok(result.errors.platform);
    assert.ok(result.errors.issueDescription);
  });
});

describe("response normalization and sanitization", () => {
  it("strips administrative fields and preserves employee-facing fields", () => {
    const normalized = normalizeSingleDeletionResponse({
      success: true,
      message: "Submitted",
      data: {
        id: 12,
        requestNumber: "ADR-2026-000012",
        actorId: 7,
        companyId: 1,
        fullName: "Sample Employee",
        registeredEmail: "employee@company.com",
        organization: "Sample Company",
        deletionRequestType: "DELETE_PERSONAL_DATA",
        platform: "ANDROID",
        issueDescription: "Remove profile data",
        status: "PENDING",
        emailStatus: "FAILED",
        emailError: "SMTP internal detail must not leak",
        remarks: "Admin remark must not leak",
        createdAt: "2026-12-10T07:37:00.000Z",
      },
    });

    assert.equal(normalized.data.id, 12);
    assert.equal(normalized.data.requestNumber, "ADR-2026-000012");
    assert.equal(normalized.data.emailStatus, "FAILED");
    assert.equal("emailError" in normalized.data, false);
    assert.equal("remarks" in normalized.data, false);
  });

  it("normalizes paginated /me envelopes including empty lists", () => {
    const empty = normalizePaginatedDeletionResponse(
      { success: true, data: [], meta: { page: 1, limit: 20, total: 0, totalPages: 0 } },
      1,
      20,
    );
    assert.equal(empty.items.length, 0);
    assert.equal(empty.hasNextPage, false);

    const paged = normalizePaginatedDeletionResponse(
      {
        data: {
          items: [
            {
              id: 5,
              requestNumber: "ADR-2026-000005",
              fullName: "Banner",
              registeredEmail: "banner@company.com",
              organization: "Entime",
              deletionRequestType: "DELETE_ACCOUNT",
              platform: "ANDROID",
              status: "UNDER_REVIEW",
              createdAt: "2026-12-10T07:00:00.000Z",
            },
          ],
          page: 1,
          limit: 20,
          total: 25,
          totalPages: 2,
          hasNextPage: true,
        },
      },
      1,
      20,
    );
    assert.equal(paged.items.length, 1);
    assert.equal(paged.hasNextPage, true);
    assert.equal(paged.total, 25);
  });
});

describe("status rules and error formatting", () => {
  it("allows cancellation strictly for PENDING status", () => {
    assert.equal(canCancelDeletionRequest("PENDING"), true);
    assert.equal(canCancelDeletionRequest("UNDER_REVIEW"), false);
    assert.equal(canCancelDeletionRequest("IN_PROGRESS"), false);
    assert.equal(canCancelDeletionRequest("COMPLETED"), false);
    assert.equal(canCancelDeletionRequest("REJECTED"), false);
    assert.equal(canCancelDeletionRequest("CANCELLED"), false);
  });

  it("blocks new submissions while PENDING/UNDER_REVIEW/IN_PROGRESS and allows after COMPLETED/REJECTED/CANCELLED", () => {
    assert.equal(isActiveDeletionStatus("PENDING"), true);
    assert.equal(isActiveDeletionStatus("UNDER_REVIEW"), true);
    assert.equal(isActiveDeletionStatus("IN_PROGRESS"), true);
    assert.equal(isActiveDeletionStatus("COMPLETED"), false);
    assert.equal(isActiveDeletionStatus("REJECTED"), false);
    assert.equal(isActiveDeletionStatus("CANCELLED"), false);

    const completedRecord = {
      id: 1,
      requestNumber: "ADR-2026-000001",
      fullName: "Banner",
      registeredEmail: "banner@company.com",
      organization: "Entime",
      deletionRequestType: "DELETE_ACCOUNT",
      platform: "ANDROID",
      status: "COMPLETED",
      createdAt: "2026-12-09T07:00:00.000Z",
    };
    const cancelledRecord = { ...completedRecord, id: 2, requestNumber: "ADR-2026-000002", status: "CANCELLED" };
    const pendingRecord = { ...completedRecord, id: 3, requestNumber: "ADR-2026-000003", status: "PENDING" };

    assert.equal(findActiveDeletionRequest([completedRecord, cancelledRecord]), null);
    assert.equal(findActiveDeletionRequest([completedRecord, pendingRecord])?.id, 3);
    assert.match(formatActiveDeletionRequestMessage(pendingRecord), /cancel the pending request first/i);
  });

  it("maps status badges and HTTP errors cleanly", () => {
    const colors = {
      warning: "#D97706",
      warningBackground: "#FFF4E5",
      primary: "#5B4BDB",
      primaryLight: "#EEECFF",
      success: "#16A34A",
      successBackground: "#EAF8F0",
      danger: "#EF4444",
      dangerBackground: "#FEE2E2",
      textSecondary: "#6B7280",
      surfaceSecondary: "#F3F4F6",
    };

    assert.equal(getDeletionStatusDisplay("PENDING", colors).label, "Pending");
    assert.equal(getDeletionStatusDisplay("UNDER_REVIEW", colors).label, "Under Review");
    assert.equal(getDeletionStatusDisplay("IN_PROGRESS", colors).label, "In Progress");
    assert.equal(getDeletionStatusDisplay("COMPLETED", colors).label, "Completed");
    assert.equal(getDeletionStatusDisplay("REJECTED", colors).label, "Rejected");
    assert.equal(getDeletionStatusDisplay("CANCELLED", colors).label, "Cancelled");

    assert.match(formatDeletionHttpStatusError(401), /session has expired/i);
    assert.match(formatDeletionHttpStatusError(429), /too many requests/i);
    assert.match(formatDeletionHttpStatusError(500, "Prisma stack"), /temporarily unable/i);
  });
});
