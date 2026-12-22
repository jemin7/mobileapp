import assert from "node:assert/strict";
import { beforeEach, describe, it } from "node:test";

import {
  ApiError,
  BACKEND_API_URL,
  MOBILE_API_URL,
  apiRequest,
  configureMobileAuth,
  getMobileNotificationsSocketConfig,
  resolveBackendFileUrl,
  resolveMobileFileUrl,
} from "../client.ts";
import {
  installFetchSequence,
  jsonResponse,
  loadFreshClientModule,
  resetApiTestEnvironment,
  TEST_BACKEND_API_URL,
  TEST_MOBILE_API_URL,
} from "../../__tests__/setup/test-env.ts";

void describe("API Client — Base URL Routing & URL Helpers (§11A)", () => {
  beforeEach(() => {
    resetApiTestEnvironment();
  });

  void it("exposes normalized test base URLs without trailing slashes and builds socket config", () => {
    assert.equal(BACKEND_API_URL, TEST_BACKEND_API_URL);
    assert.equal(MOBILE_API_URL, TEST_MOBILE_API_URL);
    assert.deepEqual(getMobileNotificationsSocketConfig(), {
      serverUrl: TEST_MOBILE_API_URL,
      path: "/api/mobile/v1/notifications/socket.io",
    });
  });

  void it("routes attendance, profile, and auth mobile prefixes to MOBILE_API_URL and others to BACKEND_API_URL", async () => {
    const { calls } = installFetchSequence([
      () => jsonResponse({ ok: 1 }),
      () => jsonResponse({ ok: 2 }),
      () => jsonResponse({ ok: 3 }),
      () => jsonResponse({ ok: 4 }),
      () => jsonResponse({ ok: 5 }),
      () => jsonResponse({ ok: 6 }),
    ]);

    await apiRequest("/api/mobile/v1/attendance/today", { skipAuth: true });
    await apiRequest("/api/mobile/v1/profile?include=meta", { skipAuth: true });
    await apiRequest("/api/mobile/v1/auth/login", { method: "POST", skipAuth: true });
    await apiRequest("/api/mobile/v1/notifications/unread-count", { skipAuth: true });
    await apiRequest("/leave/my-requests", { skipAuth: true });
    await apiRequest("/api/mobile/v1/attendance-extra", { skipAuth: true });

    assert.equal(calls[0]?.url, `${TEST_MOBILE_API_URL}/api/mobile/v1/attendance/today`);
    assert.equal(calls[1]?.url, `${TEST_MOBILE_API_URL}/api/mobile/v1/profile?include=meta`);
    assert.equal(calls[2]?.url, `${TEST_MOBILE_API_URL}/api/mobile/v1/auth/login`);
    assert.equal(calls[3]?.url, `${TEST_BACKEND_API_URL}/api/mobile/v1/notifications/unread-count`);
    assert.equal(calls[4]?.url, `${TEST_BACKEND_API_URL}/leave/my-requests`);
    assert.equal(calls[5]?.url, `${TEST_BACKEND_API_URL}/api/mobile/v1/attendance-extra`);
  });

  void it("normalizes trailing slashes and preserves base path prefixes for API and Socket.IO", async () => {
    const fresh = await loadFreshClientModule("prefix-normalization", {
      EXPO_PUBLIC_API_BACKEND_URL: "https://core.example.invalid/api-gw///",
      EXPO_PUBLIC_API_MOBILE_URL: "https://mobile.example.invalid/v2/sub///",
    });

    assert.equal(fresh.BACKEND_API_URL, "https://core.example.invalid/api-gw");
    assert.equal(fresh.MOBILE_API_URL, "https://mobile.example.invalid/v2/sub");
    assert.deepEqual(fresh.getMobileNotificationsSocketConfig(), {
      serverUrl: "https://mobile.example.invalid",
      path: "/v2/sub/api/mobile/v1/notifications/socket.io",
    });

    const { calls } = installFetchSequence([
      () => jsonResponse({ ok: true }),
      () => jsonResponse({ ok: true }),
    ]);

    await fresh.apiRequest("/api/mobile/v1/profile/me", { skipAuth: true });
    await fresh.apiRequest("/holidays?year=2026", { skipAuth: true });

    assert.equal(calls[0]?.url, "https://mobile.example.invalid/v2/sub/api/mobile/v1/profile/me");
    assert.equal(calls[1]?.url, "https://core.example.invalid/api-gw/holidays?year=2026");
  });

  void it("resolves backend and mobile file URLs for relative, prefixed, absolute, and empty inputs", async () => {
    assert.equal(resolveBackendFileUrl(undefined), "");
    assert.equal(resolveBackendFileUrl("   "), "");
    assert.equal(
      resolveBackendFileUrl("https://cdn.example.invalid/photo.png"),
      "https://cdn.example.invalid/photo.png",
    );
    assert.equal(
      resolveBackendFileUrl("/backend/uploads/a.png"),
      `${TEST_BACKEND_API_URL}/uploads/a.png`,
    );
    assert.equal(
      resolveBackendFileUrl("backend/uploads/b.png"),
      `${TEST_BACKEND_API_URL}/uploads/b.png`,
    );
    assert.equal(resolveBackendFileUrl("uploads/c.png"), `${TEST_BACKEND_API_URL}/uploads/c.png`);

    assert.equal(
      resolveMobileFileUrl("/mobile/selfies/s1.jpg"),
      `${TEST_MOBILE_API_URL}/selfies/s1.jpg`,
    );
    assert.equal(
      resolveMobileFileUrl("mobile/selfies/s2.jpg"),
      `${TEST_MOBILE_API_URL}/selfies/s2.jpg`,
    );
    assert.equal(resolveMobileFileUrl("selfies/s3.jpg"), `${TEST_MOBILE_API_URL}/selfies/s3.jpg`);

    const missing = await loadFreshClientModule("missing-file-env", {});
    assert.equal(missing.resolveBackendFileUrl("/uploads/a.png"), "");
    assert.equal(missing.resolveMobileFileUrl("/selfies/s1.jpg"), "");
  });

  void it("throws clear configuration errors when required API environment variables are missing", async () => {
    const missing = await loadFreshClientModule("missing-api-env", {});

    await assert.rejects(
      () => missing.apiRequest("/leave/balance", { skipAuth: true }),
      /EXPO_PUBLIC_API_BACKEND_URL is not configured\./,
    );
    await assert.rejects(
      () => missing.apiRequest("/api/mobile/v1/auth/login", { method: "POST", skipAuth: true }),
      /EXPO_PUBLIC_API_MOBILE_URL is not configured\./,
    );
    assert.throws(
      () => missing.getMobileNotificationsSocketConfig(),
      /EXPO_PUBLIC_API_MOBILE_URL is not configured\./,
    );
    await assert.rejects(
      () => missing.apiDownloadFile("/payout/1/pdf", "payslip.pdf", "tok-1"),
      /EXPO_PUBLIC_API_BACKEND_URL is not configured\./,
    );
  });
});

void describe("API Client — Request Construction (§11B)", () => {
  beforeEach(() => {
    resetApiTestEnvironment();
  });

  void it("preserves HTTP method, injects JSON and Bearer headers, and merges caller headers", async () => {
    configureMobileAuth({
      getAccessToken: () => "token-from-handler",
      refresh: async () => "token-refreshed",
      onSessionExpired: async () => {},
    });

    const { calls } = installFetchSequence([() => jsonResponse({ id: 10 })]);

    await apiRequest("/calendar-todos/10", {
      method: "PATCH",
      headers: {
        "X-Custom-Header": "custom-value",
      },
      body: JSON.stringify({ completed: true }),
    });

    assert.equal(calls.length, 1);
    assert.equal(calls[0]?.init?.method, "PATCH");
    const sentHeaders = new Headers(calls[0]?.init?.headers);
    assert.equal(sentHeaders.get("Accept"), "application/json");
    assert.equal(sentHeaders.get("Content-Type"), "application/json");
    assert.equal(sentHeaders.get("Authorization"), "Bearer token-from-handler");
    assert.equal(sentHeaders.get("X-Custom-Header"), "custom-value");
    assert.equal(calls[0]?.init?.body, JSON.stringify({ completed: true }));
  });

  void it("omits Content-Type for FormData bodies and omits Authorization when skipAuth is true", async () => {
    configureMobileAuth({
      getAccessToken: () => "active-secret-token",
      refresh: async () => "unused",
      onSessionExpired: async () => {},
    });

    const { calls } = installFetchSequence([() => jsonResponse({ uploaded: true })]);
    const form = new FormData();
    form.append("note", "receipt");

    await apiRequest("/api/mobile/v1/attendance/punch", {
      method: "POST",
      body: form,
      skipAuth: true,
    });

    const sentHeaders = new Headers(calls[0]?.init?.headers);
    assert.equal(sentHeaders.get("Accept"), "application/json");
    assert.equal(sentHeaders.get("Content-Type"), null);
    assert.equal(sentHeaders.get("Authorization"), null);
  });

  void it("uses explicit token when mobileAuthHandlers is null, and prefers mobileAuthHandlers when configured", async () => {
    const { calls } = installFetchSequence([
      () => jsonResponse({ mode: "explicit" }),
      () => jsonResponse({ mode: "handler" }),
    ]);

    await apiRequest("/api/mobile/v1/auth/change-password", {
      method: "POST",
      token: "temp-token-123",
    });

    configureMobileAuth({
      getAccessToken: () => "handler-token-456",
      refresh: async () => "handler-token-789",
      onSessionExpired: async () => {},
    });

    await apiRequest("/api/mobile/v1/profile", {
      token: "ignored-explicit-token",
    });

    assert.equal(
      new Headers(calls[0]?.init?.headers).get("Authorization"),
      "Bearer temp-token-123",
    );
    assert.equal(
      new Headers(calls[1]?.init?.headers).get("Authorization"),
      "Bearer handler-token-456",
    );
  });

  void it("composes caller AbortSignal into fetch and omits custom client options from fetch init", async () => {
    const controller = new AbortController();
    const { calls } = installFetchSequence([
      () => jsonResponse({ ok: true }),
      () => jsonResponse({ ok: true }),
    ]);

    await apiRequest("/leave/types", {
      skipAuth: true,
      token: "unused",
      timeoutMs: 5_000,
      signal: controller.signal,
    });

    const firstInit = calls[0]?.init;
    assert.ok(firstInit);
    assert.ok(firstInit.signal instanceof AbortSignal);
    assert.equal(firstInit.signal.aborted, false);
    assert.equal(Reflect.has(firstInit, "timeoutMs"), false);
    assert.equal(Reflect.has(firstInit, "token"), false);
    assert.equal(Reflect.has(firstInit, "skipAuth"), false);

    let capturedSignal: AbortSignal | undefined;
    globalThis.fetch = (_input, init) => {
      capturedSignal = init?.signal ?? undefined;
      return new Promise<Response>(() => {});
    };

    const inFlight = apiRequest("/leave/types", {
      skipAuth: true,
      signal: controller.signal,
    });
    controller.abort();

    await assert.rejects(() => inFlight);
    assert.equal(capturedSignal?.aborted, true);
    assert.ok(ApiError);
  });
});
