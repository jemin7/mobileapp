import assert from "node:assert/strict";
import { beforeEach, describe, it } from "node:test";

import {
  ApiError,
  apiDownloadFile,
  apiDownloadWithAuth,
  apiRequest,
  apiUploadFile,
  configureMobileAuth,
  resolveBackendFileUrl,
} from "../../client.ts";
import {
  createDeferred,
  getMockState,
  installFetchSequence,
  jsonResponse,
  resetApiTestEnvironment,
  TEST_MOBILE_API_URL,
} from "../../../__tests__/setup/test-env.ts";

/**
 * KNOWN-DEFECT REPRODUCTION SUITE (Step 4A)
 *
 * These tests intentionally assert the REQUIRED secure/reliable target behavior for
 * unresolved defects documented in TECHNICAL_DEBT_REGISTER.md and
 * API_ARCHITECTURE_ASSESSMENT.md. They are expected to FAIL against the unmodified
 * Step 4A baseline implementation and become passing regression tests as Steps 4B-4E
 * and Step 5 are completed.
 */

void describe("Known Defects — SEC-003: Cross-Session Replay & Session Isolation (Target: Steps 4C & 5)", () => {
  beforeEach(() => {
    resetApiTestEnvironment();
  });

  void it("[SEC-003] prevents Employee A's in-flight apiRequest from replaying with Employee B's token on 401", async () => {
    let activeEmployeeToken = "employee-A-token";
    const empARequestStarted = createDeferred<void>();
    const empAResponseReady = createDeferred<Response>();

    configureMobileAuth({
      getAccessToken: () => activeEmployeeToken,
      refresh: async () => activeEmployeeToken,
      onSessionExpired: async () => {},
    });

    const { calls } = installFetchSequence([
      () => {
        empARequestStarted.resolve();
        return empAResponseReady.promise;
      },
      () => jsonResponse({ leakedAs: "employee-B" }, { status: 200 }),
    ]);

    const empAPromise = apiRequest("/leave/my-requests");
    await empARequestStarted.promise;

    // Account switch occurs while Employee A's HTTP call is still in flight
    activeEmployeeToken = "employee-B-token";

    // Employee A's stale socket now resolves with 401 Unauthorized
    empAResponseReady.resolve(jsonResponse({ message: "Unauthorized" }, { status: 401 }));

    await empAPromise.catch(() => undefined);

    assert.equal(
      calls.length,
      1,
      "Expected stale Employee A request NOT to be replayed under Employee B's token",
    );
  });

  void it("[SEC-003] prevents Employee A's in-flight apiUploadFile and apiDownloadWithAuth from replaying under Employee B", async () => {
    let activeEmployeeToken = "employee-A-token";
    const uploadDeferred = createDeferred<{
      status: number;
      body: string;
      headers: Record<string, string>;
    }>();
    const uploadTokens: string[] = [];

    configureMobileAuth({
      getAccessToken: () => activeEmployeeToken,
      refresh: async () => activeEmployeeToken,
      onSessionExpired: async () => {},
    });

    getMockState().fileSystem.uploadAsync = async (_url, _fileUri, options) => {
      uploadTokens.push(options?.headers?.Authorization ?? "");
      if (uploadTokens.length === 1) {
        return uploadDeferred.promise;
      }
      return { status: 200, body: JSON.stringify({ ok: true }), headers: {} };
    };

    const uploadPromise = apiUploadFile("/reimbursement/upload", "file:///tmp/r.jpg", {
      token: null,
    });
    activeEmployeeToken = "employee-B-token";
    uploadDeferred.resolve({
      status: 401,
      body: JSON.stringify({ message: "Unauthorized" }),
      headers: {},
    });
    await uploadPromise.catch(() => undefined);

    assert.equal(
      uploadTokens.length,
      1,
      "Expected stale Employee A upload NOT to replay under Employee B",
    );

    // Same cross-session replay check for apiDownloadWithAuth
    activeEmployeeToken = "employee-A-dl";
    const downloadDeferred = createDeferred<{
      uri: string;
      status: number;
      headers: Record<string, string>;
      mimeType: string | null;
    }>();
    const downloadTokens: string[] = [];

    getMockState().fileSystem.downloadAsync = async (_url, destinationUri, options) => {
      downloadTokens.push(options?.headers?.Authorization ?? "");
      if (downloadTokens.length === 1) {
        return downloadDeferred.promise;
      }
      return { uri: destinationUri, status: 200, headers: {}, mimeType: "application/pdf" };
    };

    const dlPromise = apiDownloadWithAuth(
      "https://backend.test.entimehr.invalid/payout/1/pdf",
      "file:///mock-cache/p.pdf",
      null,
    );
    activeEmployeeToken = "employee-B-dl";
    downloadDeferred.resolve({
      uri: "file:///mock-cache/p.pdf",
      status: 401,
      headers: {},
      mimeType: "application/json",
    });
    await dlPromise.catch(() => undefined);

    assert.equal(
      downloadTokens.length,
      1,
      "Expected stale Employee A download NOT to replay under Employee B",
    );
  });

  void it("[SEC-003] prevents stale session 401 refresh failure from triggering onSessionExpired after switching to Employee B", async () => {
    let activeSession = "session-A";
    let activeToken = "empA-token";
    let expiredForActiveSession = false;
    const refreshDeferred = createDeferred<string>();

    configureMobileAuth({
      getAccessToken: () => activeToken,
      refresh: () => refreshDeferred.promise,
      onSessionExpired: async () => {
        if (activeSession === "session-B") {
          expiredForActiveSession = true;
        }
      },
    });

    installFetchSequence([() => jsonResponse({ message: "Unauthorized" }, { status: 401 })]);

    const staleRequest = apiRequest("/tasks");
    await Promise.resolve();
    await Promise.resolve();

    // User switches to Employee B while Employee A's refresh is still pending
    activeSession = "session-B";
    activeToken = "empB-token";

    // Employee A's refresh fails with 401
    refreshDeferred.reject(new ApiError(401, "Employee A refresh token revoked"));
    await staleRequest.catch(() => undefined);

    assert.equal(
      expiredForActiveSession,
      false,
      "Stale refresh failure from Employee A must not expire Employee B's active session",
    );
  });
});

void describe("Known Defects — API-001: Timeouts & Cancellation Propagation (Target: Step 4B)", () => {
  beforeEach(() => {
    resetApiTestEnvironment();
  });

  void it("[API-001] enforces a default request timeout so hung apiRequest calls do not stall indefinitely", async (t) => {
    t.mock.timers.enable({ apis: ["setTimeout"] });
    globalThis.fetch = () => new Promise<Response>(() => {});

    let settled: unknown = "STILL_PENDING";
    void apiRequest("/leave/balance", { skipAuth: true }).then(
      (res) => {
        settled = res;
      },
      (err) => {
        settled = err;
      },
    );

    t.mock.timers.tick(60_000);
    await Promise.resolve();
    await Promise.resolve();

    assert.notEqual(
      settled,
      "STILL_PENDING",
      "Expected apiRequest without caller AbortSignal to time out within 60s",
    );
  });

  void it("[API-001] enforces default timeouts on stalled apiUploadFile and apiDownloadWithAuth calls", async (t) => {
    t.mock.timers.enable({ apis: ["setTimeout"] });
    getMockState().fileSystem.uploadAsync = () => new Promise(() => {});
    getMockState().fileSystem.downloadAsync = () => new Promise(() => {});

    let uploadSettled: unknown = "STILL_PENDING";
    void apiUploadFile("/reimbursement/upload", "file:///tmp/a.jpg", { token: "tok" }).then(
      (res) => {
        uploadSettled = res;
      },
      (err) => {
        uploadSettled = err;
      },
    );

    let downloadSettled: unknown = "STILL_PENDING";
    void apiDownloadWithAuth(
      "https://backend.test.entimehr.invalid/uploads/a.pdf",
      "file:///mock-cache/a.pdf",
      "tok",
    ).then(
      (res) => {
        downloadSettled = res;
      },
      (err) => {
        downloadSettled = err;
      },
    );

    t.mock.timers.tick(120_000);
    await Promise.resolve();
    await Promise.resolve();

    assert.notEqual(uploadSettled, "STILL_PENDING", "Expected stalled upload to time out");
    assert.notEqual(downloadSettled, "STILL_PENDING", "Expected stalled download to time out");
  });

  void it("[API-001] aborts immediately when caller AbortSignal fires while 401 token refresh is still pending", async () => {
    const controller = new AbortController();
    const stuckRefresh = createDeferred<string>();

    configureMobileAuth({
      getAccessToken: () => "tok-1",
      refresh: () => stuckRefresh.promise,
      onSessionExpired: async () => {},
    });

    installFetchSequence([() => jsonResponse({ message: "Unauthorized" }, { status: 401 })]);

    let outcome: unknown = "STILL_WAITING_FOR_REFRESH";
    void apiRequest("/tasks", { signal: controller.signal }).then(
      (v) => {
        outcome = v;
      },
      (e) => {
        outcome = e;
      },
    );

    await Promise.resolve();
    await Promise.resolve();
    controller.abort();
    await Promise.resolve();
    await Promise.resolve();

    assert.notEqual(
      outcome,
      "STILL_WAITING_FOR_REFRESH",
      "Expected caller abort during pending refresh to reject immediately without waiting for refresh",
    );
  });
});

void describe("Known Defects — API-002: Mutation Replay Safety & Mobile Download Auth (Target: Steps 4C & 4E)", () => {
  beforeEach(() => {
    resetApiTestEnvironment();
  });

  void it("[API-002] does not auto-replay non-idempotent POST attendance punch or upload mutations after 401", async () => {
    let token = "punch-tok-1";
    configureMobileAuth({
      getAccessToken: () => token,
      refresh: async () => {
        token = "punch-tok-2";
        return token;
      },
      onSessionExpired: async () => {},
    });

    const { calls } = installFetchSequence([
      () => jsonResponse({ message: "Unauthorized" }, { status: 401 }),
      () => jsonResponse({ id: 99, status: "DUPLICATE_RISK" }, { status: 201 }),
    ]);

    await apiRequest("/api/mobile/v1/attendance/punch", {
      method: "POST",
      body: JSON.stringify({ punchType: "CHECK_IN" }),
    }).catch(() => undefined);

    assert.equal(
      calls.length,
      1,
      "Non-idempotent POST /attendance/punch must not auto-replay on 401 without idempotency guarantee",
    );

    let uploadAttempts = 0;
    getMockState().fileSystem.uploadAsync = async () => {
      uploadAttempts += 1;
      return { status: 401, body: JSON.stringify({ message: "Unauthorized" }), headers: {} };
    };
    await apiUploadFile("/reimbursement/upload", "file:///tmp/r.jpg", { token: null }).catch(
      () => undefined,
    );
    assert.equal(
      uploadAttempts,
      1,
      "Non-idempotent multipart POST upload must not auto-replay on 401 without idempotency guarantee",
    );
  });

  void it("[API-002] injects Authorization header for MOBILE_API_URL in apiDownloadWithAuth and uses mobileAuthHandlers in apiDownloadFile", async () => {
    const seenAuthHeaders: (string | undefined)[] = [];

    configureMobileAuth({
      getAccessToken: () => "mobile-handler-token",
      refresh: async () => "mobile-handler-token-2",
      onSessionExpired: async () => {},
    });

    getMockState().fileSystem.downloadAsync = async (_uri, destinationUri, options) => {
      seenAuthHeaders.push(options?.headers?.Authorization);
      return {
        uri: destinationUri,
        status: 200,
        headers: { "content-type": "application/pdf" },
        mimeType: "application/pdf",
      };
    };

    await apiDownloadWithAuth(
      `${TEST_MOBILE_API_URL}/api/mobile/v1/attendance/selfie/42`,
      "file:///mock-cache/selfie.jpg",
      null,
    );

    assert.equal(
      seenAuthHeaders[0],
      "Bearer mobile-handler-token",
      "Expected MOBILE_API_URL to be treated as a trusted API origin for download auth",
    );

    const downloadedUri = await apiDownloadFile("/payout/1/pdf", "payslip.pdf", null);
    assert.ok(downloadedUri);
  });
});

void describe("Known Defects — API-003: File Validation, HTTP URL Policy & Upload Response Validation (Target: Steps 4D & 4E)", () => {
  beforeEach(() => {
    resetApiTestEnvironment();
  });

  void it("[API-003] rejects PDF downloads when server omits content-type/mimeType and strips parent traversal from filenames", async () => {
    const destinations: string[] = [];

    getMockState().fileSystem.downloadAsync = async (_uri, destinationUri) => {
      destinations.push(destinationUri);
      return {
        uri: destinationUri,
        status: 200,
        headers: {},
        mimeType: null,
      };
    };

    await assert.rejects(
      () => apiDownloadFile("/payout/1/pdf", "../../etc/passwd.pdf", "tok-1"),
      (err: unknown) => err instanceof ApiError && err.status === 502,
      "Expected missing Content-Type on PDF download to be rejected",
    );

    assert.equal(
      destinations[0]?.includes(".."),
      false,
      "Expected filename sanitizer to strip '..' traversal segments",
    );
  });

  void it("[API-003] rejects cleartext http:// file URLs and rejects 200 HTML responses in apiUploadFile", async () => {
    assert.equal(
      resolveBackendFileUrl("http://insecure.example.invalid/uploads/a.pdf"),
      "",
      "Expected cleartext http:// absolute file URLs to be blocked",
    );

    getMockState().fileSystem.uploadAsync = async () => ({
      status: 200,
      body: "<!DOCTYPE html><html><body>Proxy Login</body></html>",
      headers: {},
    });

    await assert.rejects(
      () => apiUploadFile("/reimbursement/upload", "file:///tmp/r.jpg", { token: "tok-1" }),
      (err: unknown) => err instanceof ApiError && err.status === 502,
      "Expected 200 HTML response in apiUploadFile to throw ApiError(502)",
    );
  });
});
