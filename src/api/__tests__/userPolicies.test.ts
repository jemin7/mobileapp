import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  GPS_POLICY_MISSING_CONFIG_MESSAGE,
  GPS_POLICY_REJECTED_MESSAGE,
  GPS_POLICY_UPDATED_MESSAGE,
  InvalidUserPolicyResponseError,
  PARTIAL_POLICY_FAILURE_MESSAGE,
  POLICY_VERSION_UPDATED_MESSAGE,
  PolicyVersionMismatchError,
  UnsupportedPolicyResponseTypeError,
  UserPolicyIdentityMismatchError,
  assertPolicyDetailVersionMatch,
  buildConsolidatedPolicyStatusPath,
  buildPolicyDetailPath,
  extractPublishedGpsAttendancePolicy,
  filterAndOrderApplicablePolicies,
  formatEffectiveDate,
  formatPolicyRespondedAt,
  getOutstandingPolicies,
  orchestrateGpsConsentAcceptance,
  orchestratePolicyAcceptance,
  parseGpsAttendanceStatusResponse,
  parsePolicyDetailResponse,
  resolveEmployeePolicyIdentity,
  resolveRequiredResponseAction,
  validatePolicyReceipt,
  validateUserPolicyStatusResponse,
  type PolicyDetailItem,
  type UserPolicyItem,
} from "../userPoliciesLogic.ts";

function makePolicy(overrides: Partial<UserPolicyItem> = {}): UserPolicyItem {
  return {
    policyId: 101,
    policyType: "USAGE",
    moduleName: "USER_USAGE",
    policyName: "Application Terms of Use & Acceptable Use Policy",
    version: "1.0",
    effectiveFrom: "2026-12-09T00:00:00.000Z",
    status: "PUBLISHED",
    responseStatus: "PENDING",
    requiresResponse: true,
    responseType: null,
    contentHtml: "<h1>Terms of Use</h1><p>Policy body</p>",
    ...overrides,
  };
}

describe("resolveEmployeePolicyIdentity", () => {
  it("uses Employee.id as actorId and companyID as companyId", () => {
    const result = resolveEmployeePolicyIdentity({
      id: 999, // Auth user ID must NOT be used as actorId
      companyID: 3,
      employee: {
        id: 25,
        employeeID: "EMP-0025", // Employee code must NOT be used as actorId
      },
    });

    assert.deepEqual(result, { ok: true, actorId: 25, companyId: 3 });
  });

  it("prefers activeCompanyID when present for multi-company context", () => {
    const result = resolveEmployeePolicyIdentity({
      id: 10,
      companyID: 3,
      activeCompanyID: 7,
      employee: { id: 25, employeeID: "EMP-25" },
    });

    assert.deepEqual(result, { ok: true, actorId: 25, companyId: 7 });
  });

  it("rejects missing employee primary id without falling back to user.id", () => {
    const result = resolveEmployeePolicyIdentity({
      id: 999,
      companyID: 3,
      employee: null,
    });

    assert.equal(result.ok, false);
    if (!result.ok) {
      assert.equal(result.reason, "MISSING_ACTOR_ID");
    }
  });

  it("rejects missing companyId", () => {
    const result = resolveEmployeePolicyIdentity({
      id: 999,
      companyID: null,
      employee: { id: 25, employeeID: "EMP-25" },
    });

    assert.equal(result.ok, false);
    if (!result.ok) {
      assert.equal(result.reason, "MISSING_COMPANY_ID");
    }
  });
});

describe("filterAndOrderApplicablePolicies", () => {
  it("excludes DRAFT, APPROVED, and non-user-policy modules, and sorts in recommended order", () => {
    const filtered = filterAndOrderApplicablePolicies([
      makePolicy({
        policyId: 103,
        moduleName: "USER_DATA_PRIVACY",
        policyName: "Employee Data Privacy Policy",
        status: "PUBLISHED",
      }),
      makePolicy({
        policyId: 104,
        moduleName: "USER_USAGE",
        status: "DRAFT",
      }),
      makePolicy({
        policyId: 105,
        moduleName: "USER_DATA_ACCESS",
        status: "APPROVED",
      }),
      makePolicy({
        policyId: 106,
        moduleName: "GPS_ATTENDANCE" as unknown as UserPolicyItem["moduleName"],
        status: "PUBLISHED",
      }),
      makePolicy({
        policyId: 102,
        moduleName: "USER_DATA_ACCESS",
        policyName: "Information Security Policy",
        status: "PUBLISHED",
      }),
      makePolicy({
        policyId: 101,
        moduleName: "USER_USAGE",
        policyName: "Application Terms of Use & Acceptable Use Policy",
        status: "PUBLISHED",
      }),
    ]);

    assert.deepEqual(
      filtered.map((p) => [p.moduleName, p.policyId]),
      [
        ["USER_USAGE", 101],
        ["USER_DATA_ACCESS", 102],
        ["USER_DATA_PRIVACY", 103],
      ],
    );
  });

  it("respects backend effectiveFrom resolution without filtering by device local clock", () => {
    const futureTimestamp = new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString();
    const filtered = filterAndOrderApplicablePolicies([
      makePolicy({
        policyId: 101,
        moduleName: "USER_USAGE",
        effectiveFrom: futureTimestamp,
        status: "PUBLISHED",
      }),
    ]);

    assert.equal(filtered.length, 1);
  });
});

describe("validateUserPolicyStatusResponse", () => {
  it("throws UserPolicyIdentityMismatchError when actorId or companyId differs", () => {
    assert.throws(
      () =>
        validateUserPolicyStatusResponse(
          {
            actorId: 26,
            companyId: 3,
            requiresAcceptance: false,
            summary: { totalApplicablePolicies: 0, accepted: 0, rejected: 0, acknowledged: 0, pending: 0 },
            data: [],
          },
          25,
          3,
        ),
      UserPolicyIdentityMismatchError,
    );

    assert.throws(
      () =>
        validateUserPolicyStatusResponse(
          {
            actorId: 25,
            companyId: 4,
            requiresAcceptance: false,
            summary: { totalApplicablePolicies: 0, accepted: 0, rejected: 0, acknowledged: 0, pending: 0 },
            data: [],
          },
          25,
          3,
        ),
      UserPolicyIdentityMismatchError,
    );
  });

  it("rejects invalid status responses when requiresAcceptance is not boolean or inconsistent", () => {
    assert.throws(
      () =>
        validateUserPolicyStatusResponse(
          {
            actorId: 25,
            companyId: 3,
            requiresAcceptance: "true",
            data: [],
          },
          25,
          3,
        ),
      InvalidUserPolicyResponseError,
    );

    assert.throws(
      () =>
        validateUserPolicyStatusResponse(
          {
            actorId: 25,
            companyId: 3,
            requiresAcceptance: true,
            data: [
              makePolicy({ status: "DRAFT", requiresResponse: true }),
            ],
          },
          25,
          3,
        ),
      InvalidUserPolicyResponseError,
    );
  });

  it("accepts empty applicable policy list when requiresAcceptance is false", () => {
    const validated = validateUserPolicyStatusResponse(
      {
        actorId: 25,
        companyId: 3,
        requiresAcceptance: false,
        summary: { totalApplicablePolicies: 0, accepted: 0, rejected: 0, acknowledged: 0, pending: 0 },
        data: [],
      },
      25,
      3,
    );

    assert.equal(validated.requiresAcceptance, false);
    assert.equal(validated.data.length, 0);
  });
});

describe("resolveRequiredResponseAction", () => {
  it("maps approve and acknowledge variants and safely rejects unknown response types", () => {
    assert.equal(resolveRequiredResponseAction(undefined), "approve");
    assert.equal(resolveRequiredResponseAction(null), "approve");
    assert.equal(resolveRequiredResponseAction("APPROVE"), "approve");
    assert.equal(resolveRequiredResponseAction("APPROVED"), "approve");
    assert.equal(resolveRequiredResponseAction("ACCEPT"), "approve");
    assert.equal(resolveRequiredResponseAction("ACCEPTED"), "approve");
    assert.equal(resolveRequiredResponseAction("ACCEPTANCE"), "approve");
    assert.equal(resolveRequiredResponseAction("ACKNOWLEDGE"), "acknowledge");
    assert.equal(resolveRequiredResponseAction("ACKNOWLEDGED"), "acknowledge");
    assert.equal(resolveRequiredResponseAction("acknowledgment"), "acknowledge");

    assert.throws(
      () => resolveRequiredResponseAction("UNKNOWN_ACTION"),
      UnsupportedPolicyResponseTypeError,
    );
  });
});

describe("orchestratePolicyAcceptance", () => {
  it("submits only outstanding policies and verifies consolidated status before completing", async () => {
    const p1 = makePolicy({
      policyId: 101,
      moduleName: "USER_USAGE",
      responseStatus: "ACCEPTED",
      requiresResponse: false,
    });
    const p2 = makePolicy({
      policyId: 102,
      moduleName: "USER_DATA_ACCESS",
      responseStatus: "ACCEPTED",
      requiresResponse: false,
    });
    const p3 = makePolicy({
      policyId: 103,
      moduleName: "USER_DATA_PRIVACY",
      responseStatus: "PENDING",
      requiresResponse: true,
    });

    const submitted: Array<{ moduleName: string; action: string; policyId: number; version: string }> = [];

    const result = await orchestratePolicyAcceptance([p1, p2, p3], {
      submitPolicy: async (policy, action) => {
        submitted.push({
          moduleName: policy.moduleName,
          action,
          policyId: policy.policyId,
          version: policy.version,
        });
        return {
          actorId: 25,
          companyId: 3,
          policyId: policy.policyId,
          version: policy.version,
          status: "ACCEPTED",
        };
      },
      fetchStatus: async () => ({
        actorId: 25,
        companyId: 3,
        requiresAcceptance: false,
        summary: { totalApplicablePolicies: 3, accepted: 3, rejected: 0, acknowledged: 0, pending: 0 },
        data: [
          p1,
          p2,
          { ...p3, responseStatus: "ACCEPTED", requiresResponse: false },
        ],
      }),
    });

    assert.equal(submitted.length, 1);
    assert.deepEqual(submitted[0], {
      moduleName: "USER_DATA_PRIVACY",
      action: "approve",
      policyId: 103,
      version: "1.0",
    });
    assert.equal(result.completed, true);
  });

  it("preserves partial successes and prompts retry only for remaining pending policy", async () => {
    const p1 = makePolicy({ policyId: 101, moduleName: "USER_USAGE", requiresResponse: true });
    const p2 = makePolicy({ policyId: 102, moduleName: "USER_DATA_ACCESS", requiresResponse: true });
    const p3 = makePolicy({ policyId: 103, moduleName: "USER_DATA_PRIVACY", requiresResponse: true });

    const firstPassSubmitted: string[] = [];
    const firstResult = await orchestratePolicyAcceptance([p1, p2, p3], {
      submitPolicy: async (policy) => {
        firstPassSubmitted.push(policy.moduleName);
        if (policy.moduleName === "USER_DATA_ACCESS") {
          throw new Error("500 server error");
        }
        return { actorId: 25, companyId: 3, policyId: policy.policyId, version: policy.version };
      },
      fetchStatus: async () => ({
        actorId: 25,
        companyId: 3,
        requiresAcceptance: true,
        summary: { totalApplicablePolicies: 3, accepted: 2, rejected: 0, acknowledged: 0, pending: 1 },
        data: [
          { ...p1, responseStatus: "ACCEPTED", requiresResponse: false },
          p2,
          { ...p3, responseStatus: "ACCEPTED", requiresResponse: false },
        ],
      }),
    });

    assert.deepEqual(firstPassSubmitted, ["USER_USAGE", "USER_DATA_ACCESS", "USER_DATA_PRIVACY"]);
    assert.equal(firstResult.completed, false);
    assert.equal(firstResult.versionChanged, false);
    assert.equal(firstResult.errorMessage, PARTIAL_POLICY_FAILURE_MESSAGE);
    assert.ok(firstResult.latestStatus);

    // Retry uses latestStatus.data and only submits USER_DATA_ACCESS
    const retrySubmitted: string[] = [];
    const retryResult = await orchestratePolicyAcceptance(firstResult.latestStatus.data, {
      submitPolicy: async (policy) => {
        retrySubmitted.push(policy.moduleName);
        return { actorId: 25, companyId: 3, policyId: policy.policyId, version: policy.version };
      },
      fetchStatus: async () => ({
        actorId: 25,
        companyId: 3,
        requiresAcceptance: false,
        summary: { totalApplicablePolicies: 3, accepted: 3, rejected: 0, acknowledged: 0, pending: 0 },
        data: [
          { ...p1, responseStatus: "ACCEPTED", requiresResponse: false },
          { ...p2, responseStatus: "ACCEPTED", requiresResponse: false },
          { ...p3, responseStatus: "ACCEPTED", requiresResponse: false },
        ],
      }),
    });

    assert.deepEqual(retrySubmitted, ["USER_DATA_ACCESS"]);
    assert.equal(retryResult.completed, true);
  });

  it("detects policy version changes during review and requires renewed confirmation", async () => {
    const p1 = makePolicy({ policyId: 101, moduleName: "USER_USAGE", version: "1.0", requiresResponse: true });
    const p1Updated = makePolicy({ policyId: 201, moduleName: "USER_USAGE", version: "1.1", requiresResponse: true });

    const result = await orchestratePolicyAcceptance([p1], {
      submitPolicy: async () => {
        const conflict = Object.assign(new Error("Conflict"), { status: 409 });
        throw conflict;
      },
      fetchStatus: async () => ({
        actorId: 25,
        companyId: 3,
        requiresAcceptance: true,
        summary: { totalApplicablePolicies: 1, accepted: 0, rejected: 0, acknowledged: 0, pending: 1 },
        data: [p1Updated],
      }),
    });

    assert.equal(result.completed, false);
    assert.equal(result.versionChanged, true);
    assert.equal(result.errorMessage, POLICY_VERSION_UPDATED_MESSAGE);
    assert.equal(result.latestStatus?.data[0].version, "1.1");
  });

  it("handles rejected policies with requiresResponse: true", () => {
    const rejected = makePolicy({
      policyId: 103,
      moduleName: "USER_DATA_PRIVACY",
      responseStatus: "REJECTED",
      requiresResponse: true,
    });
    assert.equal(getOutstandingPolicies([rejected]).length, 1);
  });
});

describe("validatePolicyReceipt and formatting", () => {
  it("validates actorId, companyId, policyId, and version on receipt", () => {
    const policy = makePolicy({ policyId: 101, version: "1.0" });
    assert.throws(
      () => validatePolicyReceipt({ actorId: 99, companyId: 3, policyId: 101, version: "1.0" }, policy, 25, 3),
      UserPolicyIdentityMismatchError,
    );
    assert.throws(
      () => validatePolicyReceipt({ actorId: 25, companyId: 3, policyId: 999, version: "1.0" }, policy, 25, 3),
      InvalidUserPolicyResponseError,
    );
  });

  it("formats effectiveFrom UTC date cleanly", () => {
    assert.equal(formatEffectiveDate("2026-12-09T00:00:00.000Z"), "09 Dec 2026");
  });

  it("formats respondedAt timestamp without fabricating missing values", () => {
    assert.equal(formatPolicyRespondedAt(null), "");
    assert.equal(formatPolicyRespondedAt(""), "");
    assert.equal(formatPolicyRespondedAt("not-a-date"), "");
    assert.ok(formatPolicyRespondedAt("2026-12-10T05:15:00.000Z").includes("2026"));
  });
});

describe("policy detail endpoints, parsing, and version checks", () => {
  it("builds dynamic includeContent=true paths for user policies and feature disclosures", () => {
    assert.equal(
      buildPolicyDetailPath("user_usage"),
      "/policy-responses/USER_USAGE/status/me?includeContent=true",
    );
    assert.equal(
      buildPolicyDetailPath("GPS_ATTENDANCE"),
      "/policy-responses/GPS_ATTENDANCE/status/me?includeContent=true",
    );
    assert.equal(
      buildConsolidatedPolicyStatusPath("USER_DATA_PRIVACY", 1, 7),
      "/user-policies/status/1/7?includeContent=true",
    );
    assert.equal(
      buildConsolidatedPolicyStatusPath("GPS_ATTENDANCE", 1, 7),
      "/feature-disclosures/status/1/7?includeContent=true",
    );
    assert.equal(
      buildConsolidatedPolicyStatusPath("SELFIE_ATTENDANCE", 1, 7),
      "/feature-disclosures/status/1/7?includeContent=true",
    );
  });

  it("parses individual status/me responses even when status holds ACCEPTED and respondedAt is set", () => {
    const detail = parsePolicyDetailResponse(
      {
        policyId: 101,
        policyType: "USAGE",
        moduleName: "USER_USAGE",
        policyName: "Application Terms of Use & Acceptable Use Policy",
        version: "1.0",
        effectiveFrom: "2026-12-09T00:00:00.000Z",
        actorId: 7,
        companyId: 1,
        status: "ACCEPTED",
        source: "MOBILE",
        respondedAt: "2026-12-10T05:15:00.000Z",
        contentHtml: "<h1>Terms</h1><p>Full live HTML</p>",
      },
      "USER_USAGE",
      7,
      1,
    );

    assert.equal(detail.policyId, 101);
    assert.equal(detail.responseStatus, "ACCEPTED");
    assert.equal(detail.requiresResponse, false);
    assert.equal(detail.respondedAt, "2026-12-10T05:15:00.000Z");
    assert.equal(detail.contentHtml, "<h1>Terms</h1><p>Full live HTML</p>");
  });

  it("parses consolidated responses with requiresAcceptance=false and requiresResponse=false", () => {
    const detail = parsePolicyDetailResponse(
      {
        actorId: 7,
        companyId: 1,
        requiresAcceptance: false,
        data: [
          {
            policyId: 103,
            policyType: "PRIVACY",
            moduleName: "USER_DATA_PRIVACY",
            policyName: "Employee Data Privacy Policy",
            version: "1.0",
            effectiveFrom: "2026-12-09T00:00:00.000Z",
            status: "PUBLISHED",
            responseType: "ACKNOWLEDGE",
            responseStatus: "ACKNOWLEDGED",
            requiresResponse: false,
            contentHtml: "<p>Privacy content</p>",
            respondedAt: "2026-12-10T05:20:00.000Z",
          },
        ],
      },
      "USER_DATA_PRIVACY",
      7,
      1,
      true,
    );

    assert.equal(detail.responseStatus, "ACKNOWLEDGED");
    assert.equal(detail.contentHtml, "<p>Privacy content</p>");
    assert.equal(detail.respondedAt, "2026-12-10T05:20:00.000Z");
  });

  it("rejects identity or version mismatches before displaying HTML", () => {
    assert.throws(
      () =>
        parsePolicyDetailResponse(
          {
            policyId: 101,
            moduleName: "USER_USAGE",
            version: "1.0",
            actorId: 99,
            companyId: 1,
            status: "ACCEPTED",
          },
          "USER_USAGE",
          7,
          1,
        ),
      UserPolicyIdentityMismatchError,
    );

    const detail = parsePolicyDetailResponse(
      {
        policyId: 102,
        moduleName: "USER_USAGE",
        version: "1.1",
        actorId: 7,
        companyId: 1,
        status: "PENDING",
        contentHtml: "<p>v1.1</p>",
      },
      "USER_USAGE",
      7,
      1,
    );

    assert.throws(
      () => assertPolicyDetailVersionMatch(detail, 101, "1.0"),
      PolicyVersionMismatchError,
    );
  });
});

function makeGpsPolicy(overrides: Partial<PolicyDetailItem> = {}): PolicyDetailItem {
  return {
    policyId: 201,
    policyType: "GPS_ATTENDANCE",
    moduleName: "GPS_ATTENDANCE",
    policyName: "GPS Attendance Disclosure & Feature Consent",
    version: "1.0",
    effectiveFrom: "2026-12-09T00:00:00.000Z",
    status: "PUBLISHED",
    responseType: "ACCEPT",
    responseStatus: "PENDING",
    requiresResponse: true,
    contentHtml: "<h1>GPS Attendance Disclosure</h1><p>Actual policy content.</p>",
    ...overrides,
  };
}

describe("parseGpsAttendanceStatusResponse", () => {
  it("filters only PUBLISHED GPS_ATTENDANCE and excludes SELFIE_ATTENDANCE, DRAFT, and APPROVED", () => {
    const decision = parseGpsAttendanceStatusResponse(
      {
        actorId: 2,
        companyId: 1,
        requiresAcceptance: true,
        data: [
          makeGpsPolicy({ policyId: 199, status: "DRAFT" }),
          makeGpsPolicy({ policyId: 200, status: "APPROVED" }),
          {
            policyId: 301,
            moduleName: "SELFIE_ATTENDANCE",
            policyName: "Selfie Disclosure",
            version: "1.0",
            effectiveFrom: "2026-12-09T00:00:00.000Z",
            status: "PUBLISHED",
            responseType: "ACCEPT",
            responseStatus: "PENDING",
            requiresResponse: true,
            contentHtml: "<p>Selfie</p>",
          },
          makeGpsPolicy({ policyId: 201 }),
        ],
      },
      2,
      1,
    );

    assert.equal(decision.status, "REQUIRES_CONSENT");
    assert.equal(decision.policy.policyId, 201);
    assert.equal(decision.policy.moduleName, "GPS_ATTENDANCE");
  });

  it("returns ACCEPTED when GPS_ATTENDANCE is accepted even if top-level requiresAcceptance is true for SELFIE_ATTENDANCE", () => {
    const decision = parseGpsAttendanceStatusResponse(
      {
        actorId: 2,
        companyId: 1,
        requiresAcceptance: true,
        data: [
          makeGpsPolicy({
            policyId: 201,
            responseType: "ACCEPT",
            responseStatus: "ACCEPTED",
            requiresResponse: false,
          }),
          {
            policyId: 301,
            moduleName: "SELFIE_ATTENDANCE",
            policyName: "Selfie Attendance Disclosure",
            version: "1.0",
            effectiveFrom: "2026-12-09T00:00:00.000Z",
            status: "PUBLISHED",
            responseType: "ACCEPT",
            responseStatus: "PENDING",
            requiresResponse: true,
            contentHtml: "<p>Selfie pending</p>",
          },
        ],
      },
      2,
      1,
    );

    assert.equal(decision.status, "ACCEPTED");
    assert.equal(decision.policy.policyId, 201);
  });

  it("throws configuration error if no PUBLISHED GPS_ATTENDANCE policy exists", () => {
    assert.throws(
      () =>
        parseGpsAttendanceStatusResponse(
          {
            actorId: 2,
            companyId: 1,
            requiresAcceptance: false,
            data: [
              makeGpsPolicy({ status: "DRAFT" }),
            ],
          },
          2,
          1,
        ),
      (error: unknown) =>
        error instanceof InvalidUserPolicyResponseError &&
        error.message === GPS_POLICY_MISSING_CONFIG_MESSAGE,
    );
  });

  it("rejects ACKNOWLEDGE or unsupported responseType for GPS consent", () => {
    assert.throws(
      () =>
        parseGpsAttendanceStatusResponse(
          {
            actorId: 2,
            companyId: 1,
            requiresAcceptance: true,
            data: [
              makeGpsPolicy({ responseType: "ACKNOWLEDGE" }),
            ],
          },
          2,
          1,
        ),
      UnsupportedPolicyResponseTypeError,
    );

    assert.throws(
      () =>
        parseGpsAttendanceStatusResponse(
          {
            actorId: 2,
            companyId: 1,
            requiresAcceptance: false,
            data: [
              makeGpsPolicy({
                responseType: "ACCEPT",
                responseStatus: "ACKNOWLEDGED",
                requiresResponse: false,
              }),
            ],
          },
          2,
          1,
        ),
      UnsupportedPolicyResponseTypeError,
    );
  });

  it("blocks GPS collection when policy is REJECTED with requiresResponse=false, and allows re-consent if requiresResponse=true", () => {
    assert.throws(
      () =>
        parseGpsAttendanceStatusResponse(
          {
            actorId: 2,
            companyId: 1,
            requiresAcceptance: false,
            data: [
              makeGpsPolicy({
                responseStatus: "REJECTED",
                requiresResponse: false,
              }),
            ],
          },
          2,
          1,
        ),
      (error: unknown) =>
        error instanceof InvalidUserPolicyResponseError &&
        error.message === GPS_POLICY_REJECTED_MESSAGE,
    );

    const retryable = parseGpsAttendanceStatusResponse(
      {
        actorId: 2,
        companyId: 1,
        requiresAcceptance: true,
        data: [
          makeGpsPolicy({
            responseStatus: "REJECTED",
            requiresResponse: true,
          }),
        ],
      },
      2,
      1,
    );
    assert.equal(retryable.status, "REQUIRES_CONSENT");
  });

  it("rejects actorId or companyId mismatch", () => {
    assert.throws(
      () =>
        parseGpsAttendanceStatusResponse(
          {
            actorId: 99,
            companyId: 1,
            requiresAcceptance: true,
            data: [makeGpsPolicy()],
          },
          2,
          1,
        ),
      UserPolicyIdentityMismatchError,
    );
  });
});

describe("orchestrateGpsConsentAcceptance", () => {
  it("submits approve and verifies GPS_ATTENDANCE acceptance", async () => {
    const reviewed = makeGpsPolicy();
    const calls: string[] = [];

    const result = await orchestrateGpsConsentAcceptance(reviewed, {
      submitPolicy: async (policy, action) => {
        calls.push(`POST:${policy.moduleName}:${action}:${policy.policyId}:${policy.version}`);
        return { policyId: policy.policyId, version: policy.version, status: "ACCEPTED" };
      },
      fetchStatus: async () => {
        calls.push("GET:status");
        return {
          status: "ACCEPTED",
          policy: makeGpsPolicy({
            responseStatus: "ACCEPTED",
            requiresResponse: false,
          }),
        };
      },
    });

    assert.equal(result.completed, true);
    assert.equal(result.versionChanged, false);
    assert.deepEqual(calls, ["POST:GPS_ATTENDANCE:approve:201:1.0", "GET:status"]);
  });

  it("treats POST timeout as completed if backend verification confirms the reviewed version is ACCEPTED", async () => {
    const reviewed = makeGpsPolicy();

    const result = await orchestrateGpsConsentAcceptance(reviewed, {
      submitPolicy: async () => {
        throw new Error("Submitting policy response timed out.");
      },
      fetchStatus: async () => ({
        status: "ACCEPTED",
        policy: makeGpsPolicy({
          responseStatus: "ACCEPTED",
          requiresResponse: false,
        }),
      }),
    });

    assert.equal(result.completed, true);
    assert.equal(result.versionChanged, false);
  });

  it("resets consent flow and surfaces updated policy when version changes (409 or newer effective version)", async () => {
    const reviewed = makeGpsPolicy({ policyId: 201, version: "1.0" });
    const updated = makeGpsPolicy({
      policyId: 202,
      version: "1.1",
      contentHtml: "<h1>Updated v1.1</h1>",
    });

    const result = await orchestrateGpsConsentAcceptance(reviewed, {
      submitPolicy: async () => {
        const conflict = new Error("Conflict") as Error & { status: number };
        conflict.status = 409;
        throw conflict;
      },
      fetchStatus: async () => ({
        status: "REQUIRES_CONSENT",
        policy: updated,
      }),
    });

    assert.equal(result.completed, false);
    assert.equal(result.versionChanged, true);
    assert.equal(result.policy?.policyId, 202);
    assert.equal(result.policy?.version, "1.1");
    assert.equal(result.errorMessage, GPS_POLICY_UPDATED_MESSAGE);
  });

  it("extractPublishedGpsAttendancePolicy returns null when no published GPS policy exists", () => {
    const missing = extractPublishedGpsAttendancePolicy(
      {
        actorId: 7,
        companyId: 1,
        requiresAcceptance: false,
        data: [
          {
            policyId: 301,
            moduleName: "SELFIE_ATTENDANCE",
            policyName: "Selfie Disclosure",
            version: "1.0",
            effectiveFrom: "2026-12-09T00:00:00.000Z",
            status: "PUBLISHED",
            responseStatus: "PENDING",
            requiresResponse: true,
          },
        ],
      },
      7,
      1,
    );

    assert.equal(missing, null);
  });
});
