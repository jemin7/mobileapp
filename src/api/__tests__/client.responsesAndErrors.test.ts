import assert from "node:assert/strict";
import { beforeEach, describe, it } from "node:test";

import {
  ApiError,
  apiRequest,
  formatReadableErrorReason,
  isModuleAccessDeniedError,
} from "../client.ts";
import {
  emptyResponse,
  installFetchSequence,
  jsonResponse,
  resetApiTestEnvironment,
  textResponse,
} from "../../__tests__/setup/test-env.ts";

void describe("API Client — Response Parsing & Error Handling (§11C)", () => {
  beforeEach(() => {
    resetApiTestEnvironment();
  });

  void it("parses standard application/json and +json responses", async () => {
    installFetchSequence([
      () => jsonResponse({ items: [1, 2], total: 2 }),
      () =>
        new Response(JSON.stringify({ detail: "custom-json" }), {
          status: 200,
          headers: { "content-type": "application/vnd.hrms+json" },
        }),
    ]);

    const first = await apiRequest<{ items: number[]; total: number }>("/tasks", {
      skipAuth: true,
    });
    const second = await apiRequest<{ detail: string }>("/tasks/summary", { skipAuth: true });

    assert.deepEqual(first, { items: [1, 2], total: 2 });
    assert.deepEqual(second, { detail: "custom-json" });
  });

  void it("returns null for empty 200 responses and HTTP 204 No Content", async () => {
    installFetchSequence([
      () => new Response("", { status: 200, headers: { "content-type": "application/json" } }),
      () => emptyResponse({ status: 204 }),
    ]);

    const empty200 = await apiRequest<null>("/ping", { skipAuth: true });
    const noContent = await apiRequest<null>("/calendar-todos/1", {
      method: "DELETE",
      skipAuth: true,
    });

    assert.equal(empty200, null);
    assert.equal(noContent, null);
  });

  void it("throws ApiError(502) when a 2xx JSON response contains invalid JSON or a 2xx response returns HTML", async () => {
    installFetchSequence([
      () =>
        new Response("{bad-json", {
          status: 200,
          headers: { "content-type": "application/json" },
        }),
      () =>
        new Response("<!DOCTYPE html><html><body>Gateway</body></html>", {
          status: 200,
          headers: { "content-type": "text/html; charset=utf-8" },
        }),
    ]);

    await assert.rejects(
      () => apiRequest("/leave/summary", { skipAuth: true }),
      (error: unknown) =>
        error instanceof ApiError &&
        error.status === 502 &&
        error.message === "The API returned invalid JSON.",
    );

    await assert.rejects(
      () => apiRequest("/leave/summary", { skipAuth: true }),
      (error: unknown) =>
        error instanceof ApiError &&
        error.status === 502 &&
        error.message === "The API returned a web page instead of data.",
    );
  });

  void it("extracts string, array, and fallback error messages into ApiError with status and data", async () => {
    installFetchSequence([
      () => jsonResponse({ message: "Invalid leave date", code: "BAD_DATES" }, { status: 400 }),
      () =>
        jsonResponse(
          { message: ["From date is required", "", "Reason is required"] },
          { status: 422 },
        ),
      () => jsonResponse({ error: "Internal" }, { status: 500 }),
      () => textResponse("Service unavailable", { status: 503 }),
    ]);

    await assert.rejects(
      () => apiRequest("/leave/apply", { method: "POST", skipAuth: true }),
      (error: unknown) =>
        error instanceof ApiError &&
        error.status === 400 &&
        error.message === "Invalid leave date" &&
        typeof error.data === "object" &&
        error.data !== null,
    );

    await assert.rejects(
      () => apiRequest("/leave/apply", { method: "POST", skipAuth: true }),
      (error: unknown) =>
        error instanceof ApiError &&
        error.status === 422 &&
        error.message === "From date is required, Reason is required",
    );

    await assert.rejects(
      () => apiRequest("/leave/apply", { method: "POST", skipAuth: true }),
      (error: unknown) =>
        error instanceof ApiError &&
        error.status === 500 &&
        error.message === "Request failed with status 500.",
    );

    await assert.rejects(
      () => apiRequest("/leave/apply", { method: "POST", skipAuth: true }),
      (error: unknown) =>
        error instanceof ApiError &&
        error.status === 503 &&
        error.message === "Request failed with status 503." &&
        error.data === "Service unavailable",
    );
  });

  void it("detects MODULE_ACCESS_DENIED errors strictly on 403 responses", () => {
    assert.equal(
      isModuleAccessDeniedError(new ApiError(403, "MODULE_ACCESS_DENIED: disabled")),
      true,
    );
    assert.equal(
      isModuleAccessDeniedError(
        new ApiError(403, "Forbidden", { message: "module_access_denied" }),
      ),
      true,
    );
    assert.equal(isModuleAccessDeniedError(new ApiError(401, "MODULE_ACCESS_DENIED")), false);
    assert.equal(isModuleAccessDeniedError(new ApiError(403, "Insufficient role")), false);
    assert.equal(isModuleAccessDeniedError(new Error("MODULE_ACCESS_DENIED")), false);
  });

  void it("formats readable user messages for ApiError statuses and network failures", () => {
    assert.equal(
      formatReadableErrorReason(new ApiError(403, "MODULE_ACCESS_DENIED")),
      "This module is not enabled for your account.",
    );
    assert.equal(
      formatReadableErrorReason(new ApiError(401, "Token invalid")),
      "Your session expired. Please sign in again.",
    );
    assert.equal(
      formatReadableErrorReason(new ApiError(403, "  ")),
      "You do not have permission to access this data.",
    );
    assert.equal(
      formatReadableErrorReason(new ApiError(500, "Prisma stack trace")),
      "The server could not load this information right now. Please try again later.",
    );
    assert.equal(
      formatReadableErrorReason(new ApiError(404, "Holiday calendar not found")),
      "Holiday calendar not found",
    );
    assert.equal(
      formatReadableErrorReason(new TypeError("Network request failed")),
      "Please check your internet connection and try again.",
    );
    assert.equal(
      formatReadableErrorReason(new Error("Request timed out")),
      "Please check your internet connection and try again.",
    );
    assert.equal(formatReadableErrorReason("unknown", "Custom fallback"), "Custom fallback");
  });
});
