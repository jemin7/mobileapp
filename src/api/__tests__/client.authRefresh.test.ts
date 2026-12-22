import assert from "node:assert/strict";
import { beforeEach, describe, it } from "node:test";

import { ApiError, apiRequest, configureMobileAuth, renewMobileAccessToken } from "../client.ts";
import {
  createDeferred,
  installFetchSequence,
  jsonResponse,
  resetApiTestEnvironment,
} from "../../__tests__/setup/test-env.ts";

void describe("API Client — Token Refresh & Single-Flight Auth (§11D)", () => {
  beforeEach(() => {
    resetApiTestEnvironment();
  });

  void it("refreshes access token once on 401 and replays GET request with new token", async () => {
    let activeToken = "empA-token-1";
    let refreshCount = 0;
    let expiredCount = 0;

    configureMobileAuth({
      getAccessToken: () => activeToken,
      refresh: async () => {
        refreshCount += 1;
        activeToken = "empA-token-2";
        return activeToken;
      },
      onSessionExpired: async () => {
        expiredCount += 1;
      },
    });

    const { calls } = installFetchSequence([
      () => jsonResponse({ message: "Unauthorized" }, { status: 401 }),
      () => jsonResponse({ employeeCode: "E001" }, { status: 200 }),
    ]);

    const result = await apiRequest<{ employeeCode: string }>("/api/mobile/v1/profile");

    assert.deepEqual(result, { employeeCode: "E001" });
    assert.equal(refreshCount, 1);
    assert.equal(expiredCount, 0);
    assert.equal(calls.length, 2);
    assert.equal(new Headers(calls[0]?.init?.headers).get("Authorization"), "Bearer empA-token-1");
    assert.equal(new Headers(calls[1]?.init?.headers).get("Authorization"), "Bearer empA-token-2");
  });

  void it("shares one single-flight refresh operation across concurrent 401 responses", async () => {
    let activeToken = "token-v1";
    let refreshCalls = 0;
    const refreshStarted = createDeferred<void>();
    const refreshDeferred = createDeferred<string>();

    configureMobileAuth({
      getAccessToken: () => activeToken,
      refresh: () => {
        refreshCalls += 1;
        refreshStarted.resolve();
        return refreshDeferred.promise;
      },
      onSessionExpired: async () => {},
    });

    const { calls } = installFetchSequence([
      () => jsonResponse({ message: "Expired" }, { status: 401 }),
      () => jsonResponse({ message: "Expired" }, { status: 401 }),
      () => jsonResponse({ feed: "a" }, { status: 200 }),
      () => jsonResponse({ feed: "b" }, { status: 200 }),
    ]);

    const reqA = apiRequest<{ feed: string }>("/leave/balance");
    const reqB = apiRequest<{ feed: string }>("/holidays");

    // Wait until shared refresh starts, then yield microtasks so the second 401 also coalesces
    await refreshStarted.promise;
    await Promise.resolve();
    await Promise.resolve();
    assert.equal(refreshCalls, 1);

    activeToken = "token-v2";
    refreshDeferred.resolve("token-v2");

    const [resA, resB] = await Promise.all([reqA, reqB]);
    assert.deepEqual(resA, { feed: "a" });
    assert.deepEqual(resB, { feed: "b" });
    assert.equal(refreshCalls, 1);
    assert.equal(calls.length, 4);
    assert.equal(new Headers(calls[2]?.init?.headers).get("Authorization"), "Bearer token-v2");
    assert.equal(new Headers(calls[3]?.init?.headers).get("Authorization"), "Bearer token-v2");
  });

  void it("calls onSessionExpired when refresh fails with ApiError(401), but not on transient 5xx failure", async () => {
    let expiredCalls = 0;

    configureMobileAuth({
      getAccessToken: () => "token-v1",
      refresh: async () => {
        throw new ApiError(503, "Auth server temporarily unavailable");
      },
      onSessionExpired: async () => {
        expiredCalls += 1;
      },
    });

    installFetchSequence([() => jsonResponse({ message: "Unauthorized" }, { status: 401 })]);

    await assert.rejects(
      () => apiRequest("/leave/balance"),
      (err: unknown) => err instanceof ApiError && err.status === 503,
    );
    assert.equal(expiredCalls, 0);

    configureMobileAuth({
      getAccessToken: () => "token-v1",
      refresh: async () => {
        throw new ApiError(401, "Refresh token revoked");
      },
      onSessionExpired: async () => {
        expiredCalls += 1;
      },
    });

    installFetchSequence([() => jsonResponse({ message: "Unauthorized" }, { status: 401 })]);

    await assert.rejects(
      () => apiRequest("/leave/balance"),
      (err: unknown) => err instanceof ApiError && err.status === 401,
    );
    assert.equal(expiredCalls, 1);
  });

  void it("does not retry when refresh returns an unchanged token and stops after one retry on repeated 401", async () => {
    let activeToken = "same-token";

    configureMobileAuth({
      getAccessToken: () => activeToken,
      refresh: async () => activeToken,
      onSessionExpired: async () => {},
    });

    const unchangedCalls = installFetchSequence([
      () => jsonResponse({ message: "Unauthorized" }, { status: 401 }),
    ]);

    await assert.rejects(
      () => apiRequest("/tasks"),
      (err: unknown) => err instanceof ApiError && err.status === 401,
    );
    assert.equal(unchangedCalls.calls.length, 1);

    configureMobileAuth({
      getAccessToken: () => activeToken,
      refresh: async () => {
        activeToken = "rotated-token";
        return activeToken;
      },
      onSessionExpired: async () => {},
    });

    const repeatedCalls = installFetchSequence([
      () => jsonResponse({ message: "Unauthorized 1" }, { status: 401 }),
      () => jsonResponse({ message: "Unauthorized 2" }, { status: 401 }),
    ]);

    await assert.rejects(
      () => apiRequest("/tasks"),
      (err: unknown) =>
        err instanceof ApiError && err.status === 401 && err.message === "Unauthorized 2",
    );
    assert.equal(repeatedCalls.calls.length, 2);
  });

  void it("does not trigger refresh for skipAuth requests or requests without a token", async () => {
    let refreshCalls = 0;

    configureMobileAuth({
      getAccessToken: () => "some-token",
      refresh: async () => {
        refreshCalls += 1;
        return "unused";
      },
      onSessionExpired: async () => {},
    });

    installFetchSequence([() => jsonResponse({ message: "Invalid credentials" }, { status: 401 })]);

    await assert.rejects(
      () => apiRequest("/api/mobile/v1/auth/login", { method: "POST", skipAuth: true }),
      (err: unknown) => err instanceof ApiError && err.status === 401,
    );
    assert.equal(refreshCalls, 0);

    configureMobileAuth({
      getAccessToken: () => null,
      refresh: async () => {
        refreshCalls += 1;
        return "unused";
      },
      onSessionExpired: async () => {},
    });

    installFetchSequence([() => jsonResponse({ message: "No token" }, { status: 401 })]);
    await assert.rejects(
      () => apiRequest("/tasks"),
      (err: unknown) => err instanceof ApiError && err.status === 401,
    );
    assert.equal(refreshCalls, 0);
  });

  void it("supports renewMobileAccessToken directly and returns null when unconfigured", async () => {
    assert.equal(await renewMobileAccessToken(), null);

    let activeToken = "socket-v1";
    let refreshCalls = 0;
    configureMobileAuth({
      getAccessToken: () => activeToken,
      refresh: async () => {
        refreshCalls += 1;
        activeToken = "socket-v2";
        return activeToken;
      },
      onSessionExpired: async () => {},
    });

    const renewed = await renewMobileAccessToken("socket-v1");
    assert.equal(renewed, "socket-v2");
    assert.equal(refreshCalls, 1);

    // Calling again with stale failedToken returns newer latestToken without extra refresh
    const alreadyUpdated = await renewMobileAccessToken("socket-v1");
    assert.equal(alreadyUpdated, "socket-v2");
    assert.equal(refreshCalls, 1);
  });
});
