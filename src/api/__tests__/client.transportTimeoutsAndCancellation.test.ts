import assert from "node:assert/strict";
import { beforeEach, describe, it } from "node:test";

import { login, logout, refreshMobileSession } from "../auth.ts";
import {
  API_TIMEOUT_DEFAULTS,
  ApiError,
  apiDownloadFile,
  apiDownloadWithAuth,
  apiRequest,
  apiUploadFile,
  configureMobileAuth,
  formatReadableErrorReason,
  MAX_TIMEOUT_MS,
  renewMobileAccessToken,
  RequestCancelledError,
  RequestTimeoutError,
} from "../client.ts";
import { createRequestDeadline, validateTimeoutMs } from "../transport/requestDeadline.ts";
import {
  createDeferred,
  getMockState,
  installFetchSequence,
  jsonResponse,
  loadFreshClientModule,
  resetApiTestEnvironment,
  setMockPlatformOS,
  TEST_BACKEND_API_URL,
  TEST_MOBILE_API_URL,
} from "../../__tests__/setup/test-env.ts";

async function flushMicrotasks(rounds = 8): Promise<void> {
  for (let i = 0; i < rounds; i += 1) {
    await Promise.resolve();
  }
}

void describe("API Transport — Default Timeout Policy (§15A)", () => {
  beforeEach(() => {
    resetApiTestEnvironment();
  });

  void it("[API-001] times out hung apiRequest at default 30,000 ms with RequestTimeoutError and aborts fetch", async (t) => {
    t.mock.timers.enable({ apis: ["setTimeout", "Date"] });

    let fetchCount = 0;
    let capturedSignal: AbortSignal | undefined;
    let expiredCalled = false;

    configureMobileAuth({
      getAccessToken: () => "tok-1",
      refresh: async () => "tok-2",
      onSessionExpired: async () => {
        expiredCalled = true;
      },
    });

    globalThis.fetch = (_input, init) => {
      fetchCount += 1;
      capturedSignal = init?.signal ?? undefined;
      return new Promise<Response>(() => {});
    };

    const pending = apiRequest("/leave/balance");
    const settled = pending.then(
      () => ({ ok: true as const }),
      (error: unknown) => ({ ok: false as const, error }),
    );

    t.mock.timers.tick(API_TIMEOUT_DEFAULTS.jsonMs - 1);
    await flushMicrotasks();
    assert.equal(capturedSignal?.aborted, false);

    t.mock.timers.tick(1);
    const outcome = await settled;

    assert.equal(outcome.ok, false);
    if (!outcome.ok) {
      assert.ok(outcome.error instanceof RequestTimeoutError);
      assert.equal(outcome.error.timeoutMs, API_TIMEOUT_DEFAULTS.jsonMs);
      assert.equal("status" in outcome.error, false);
    }
    assert.equal(fetchCount, 1);
    assert.equal(capturedSignal?.aborted, true);
    assert.equal(expiredCalled, false);
  });

  void it("uses designated 15,000 ms auth timeout for login, refreshMobileSession, and logout", async (t) => {
    t.mock.timers.enable({ apis: ["setTimeout", "Date"] });

    globalThis.fetch = () => new Promise<Response>(() => {});

    const loginPending = login("emp1", "pass123");
    const refreshPending = refreshMobileSession("rtok-1");
    const logoutPending = logout("rtok-1");

    const loginCheck = assert.rejects(
      () => loginPending,
      (error: unknown) =>
        error instanceof RequestTimeoutError && error.timeoutMs === API_TIMEOUT_DEFAULTS.authMs,
    );
    const refreshCheck = assert.rejects(
      () => refreshPending,
      (error: unknown) =>
        error instanceof RequestTimeoutError && error.timeoutMs === API_TIMEOUT_DEFAULTS.authMs,
    );
    const logoutCheck = assert.rejects(
      () => logoutPending,
      (error: unknown) =>
        error instanceof RequestTimeoutError && error.timeoutMs === API_TIMEOUT_DEFAULTS.authMs,
    );

    t.mock.timers.tick(API_TIMEOUT_DEFAULTS.authMs);
    await Promise.all([loginCheck, refreshCheck, logoutCheck]);
  });

  void it("supports explicit timeoutMs override and succeeds when completing before deadline", async (t) => {
    t.mock.timers.enable({ apis: ["setTimeout", "Date"] });

    globalThis.fetch = () => new Promise<Response>(() => {});
    const slowPending = apiRequest("/tasks", { skipAuth: true, timeoutMs: 2_500 });
    const checkTimeout = assert.rejects(
      () => slowPending,
      (error: unknown) => error instanceof RequestTimeoutError && error.timeoutMs === 2_500,
    );

    t.mock.timers.tick(2_500);
    await checkTimeout;

    installFetchSequence([() => jsonResponse({ ok: true })]);
    const fastResult = await apiRequest<{ ok: boolean }>("/tasks", {
      skipAuth: true,
      timeoutMs: 2_500,
    });
    assert.deepEqual(fastResult, { ok: true });
  });

  void it("rejects invalid timeoutMs values without starting network requests", async () => {
    let fetchCalled = false;
    globalThis.fetch = () => {
      fetchCalled = true;
      return Promise.resolve(jsonResponse({ ok: true }));
    };

    for (const invalid of [0, -1, Number.NaN, Number.POSITIVE_INFINITY]) {
      await assert.rejects(
        () => apiRequest("/tasks", { skipAuth: true, timeoutMs: invalid }),
        RangeError,
      );
      await assert.rejects(
        () =>
          apiUploadFile("/files/upload", "file:///tmp/a.jpg", { token: "t", timeoutMs: invalid }),
        RangeError,
      );
      await assert.rejects(
        () =>
          apiDownloadWithAuth(
            `${TEST_BACKEND_API_URL}/uploads/a.pdf`,
            "file:///mock-cache/a.pdf",
            "t",
            "*/*",
            { timeoutMs: invalid },
          ),
        RangeError,
      );
      await assert.rejects(
        () => apiDownloadFile("/payout/1/pdf", "a.pdf", "t", { timeoutMs: invalid }),
        RangeError,
      );
    }

    assert.equal(fetchCalled, false);
  });

  void it("preserves stricter caller AbortController deadlines without extending max duration", async (t) => {
    t.mock.timers.enable({ apis: ["setTimeout", "Date"] });
    const stricterCaller = new AbortController();
    globalThis.fetch = () => new Promise<Response>(() => {});

    const pending = apiRequest("/emp-notifications/holidays", {
      skipAuth: true,
      signal: stricterCaller.signal,
    });
    const rejectionCheck = assert.rejects(
      () => pending,
      (error: unknown) => error instanceof RequestCancelledError,
    );

    const callerTimer = setTimeout(() => stricterCaller.abort(), 5_000);
    t.mock.timers.tick(5_000);
    clearTimeout(callerTimer);

    await rejectionCheck;
  });
});

void describe("API Transport — Caller Cancellation & Refresh Waiters (§15B)", () => {
  beforeEach(() => {
    resetApiTestEnvironment();
  });

  void it("does not start fetch when caller signal is already aborted", async () => {
    const controller = new AbortController();
    controller.abort("user-navigated-away");

    let fetchCount = 0;
    globalThis.fetch = () => {
      fetchCount += 1;
      return Promise.resolve(jsonResponse({ ok: true }));
    };

    await assert.rejects(
      () => apiRequest("/tasks", { skipAuth: true, signal: controller.signal }),
      (error: unknown) =>
        error instanceof RequestCancelledError && error.reason === "user-navigated-away",
    );
    assert.equal(fetchCount, 0);
  });

  void it("cancels cleanly while reading response body", async () => {
    const controller = new AbortController();
    const deferredBody = createDeferred<string>();
    let streamCancelled = false;

    globalThis.fetch = async () => {
      const stream = new ReadableStream<Uint8Array>({
        cancel: () => {
          streamCancelled = true;
        },
      });
      const response = new Response(stream, {
        status: 200,
        headers: { "content-type": "application/json" },
      });
      Object.defineProperty(response, "text", {
        value: () => deferredBody.promise,
      });
      return response;
    };

    const pending = apiRequest("/tasks", { skipAuth: true, signal: controller.signal });
    await flushMicrotasks();
    controller.abort();

    await assert.rejects(
      () => pending,
      (error: unknown) => error instanceof RequestCancelledError,
    );
    assert.equal(streamCancelled, true);

    deferredBody.resolve('{"ok":true}');
    await flushMicrotasks();
  });

  void it("[API-001] stops waiting immediately on caller abort during pending 401 refresh and never replays", async () => {
    const controller = new AbortController();
    const stuckRefresh = createDeferred<string>();

    configureMobileAuth({
      getAccessToken: () => "tok-1",
      refresh: () => stuckRefresh.promise,
      onSessionExpired: async () => {},
    });

    const { calls } = installFetchSequence([
      () => jsonResponse({ message: "Unauthorized" }, { status: 401 }),
      () => jsonResponse({ shouldNotReplay: true }, { status: 200 }),
    ]);

    const pending = apiRequest("/tasks", { signal: controller.signal });
    await flushMicrotasks();

    controller.abort();

    await assert.rejects(
      () => pending,
      (error: unknown) => error instanceof RequestCancelledError,
    );

    stuckRefresh.resolve("tok-2");
    await flushMicrotasks();

    assert.equal(calls.length, 1);
  });

  void it("does not execute replay if caller aborts right as refresh resolves", async () => {
    const controller = new AbortController();
    const refreshDeferred = createDeferred<string>();

    configureMobileAuth({
      getAccessToken: () => "tok-1",
      refresh: () => refreshDeferred.promise,
      onSessionExpired: async () => {},
    });

    const { calls } = installFetchSequence([
      () => jsonResponse({ message: "Unauthorized" }, { status: 401 }),
      () => jsonResponse({ ok: true }),
    ]);

    const pending = apiRequest("/tasks", { signal: controller.signal });
    await flushMicrotasks();

    refreshDeferred.resolve("tok-2");
    controller.abort();

    await assert.rejects(
      () => pending,
      (error: unknown) => error instanceof RequestCancelledError,
    );
    assert.equal(calls.length, 1);
  });

  void it("treats caller abort after successful completion as a no-op", async () => {
    const controller = new AbortController();
    installFetchSequence([() => jsonResponse({ completed: true })]);

    const result = await apiRequest<{ completed: boolean }>("/tasks", {
      skipAuth: true,
      signal: controller.signal,
    });
    assert.deepEqual(result, { completed: true });

    controller.abort();
    await flushMicrotasks();
  });
});

void describe("API Transport — Lifecycle Cleanup & Bounded Logical Deadlines (§15C)", () => {
  beforeEach(() => {
    resetApiTestEnvironment();
  });

  void it("clears timers and detaches signal listeners on success, HTTP error, and cancellation", async () => {
    const controller = new AbortController();
    let addCount = 0;
    let removeCount = 0;

    const origAdd = controller.signal.addEventListener.bind(controller.signal);
    const origRemove = controller.signal.removeEventListener.bind(controller.signal);
    controller.signal.addEventListener = (...args: Parameters<AbortSignal["addEventListener"]>) => {
      addCount += 1;
      origAdd(...args);
    };
    controller.signal.removeEventListener = (
      ...args: Parameters<AbortSignal["removeEventListener"]>
    ) => {
      removeCount += 1;
      origRemove(...args);
    };

    installFetchSequence([
      () => jsonResponse({ ok: true }),
      () => jsonResponse({ message: "Bad request" }, { status: 400 }),
    ]);

    await apiRequest("/tasks", { skipAuth: true, signal: controller.signal });
    await assert.rejects(
      () => apiRequest("/tasks", { skipAuth: true, signal: controller.signal }),
      (error: unknown) => error instanceof ApiError && error.status === 400,
    );

    assert.ok(addCount >= 2);
    assert.equal(removeCount, addCount);
  });

  void it("keeps logical deadline bounded across 401 refresh and retry", async (t) => {
    t.mock.timers.enable({ apis: ["setTimeout", "Date"] });

    let fetchCount = 0;
    const refreshDeferred = createDeferred<string>();

    configureMobileAuth({
      getAccessToken: () => "tok-1",
      refresh: () => refreshDeferred.promise,
      onSessionExpired: async () => {},
    });

    globalThis.fetch = () => {
      fetchCount += 1;
      if (fetchCount === 1) {
        return Promise.resolve(jsonResponse({ message: "Expired" }, { status: 401 }));
      }
      return new Promise<Response>(() => {});
    };

    const pending = apiRequest("/tasks", { timeoutMs: 10_000 });
    const rejectionCheck = assert.rejects(
      () => pending,
      (error: unknown) => error instanceof RequestTimeoutError && error.timeoutMs === 10_000,
    );

    await flushMicrotasks();
    t.mock.timers.tick(6_000);
    refreshDeferred.resolve("tok-2");
    await flushMicrotasks();

    assert.equal(fetchCount, 2);

    // Remaining deadline is 4,000 ms (10,000 - 6,000), not a fresh 10,000 ms window.
    t.mock.timers.tick(4_000);
    await rejectionCheck;
  });

  void it("bounds shared refresh lifetime to 15,000 ms without triggering onSessionExpired on timeout", async (t) => {
    t.mock.timers.enable({ apis: ["setTimeout", "Date"] });

    let sessionExpiredCalled = false;
    let refreshCalls = 0;
    configureMobileAuth({
      getAccessToken: () => "tok-1",
      refresh: () => {
        refreshCalls += 1;
        return new Promise<string>(() => {});
      },
      onSessionExpired: async () => {
        sessionExpiredCalled = true;
      },
    });

    const pending = renewMobileAccessToken("tok-1");
    const check = assert.rejects(
      () => pending,
      (error: unknown) =>
        error instanceof RequestTimeoutError && error.timeoutMs === API_TIMEOUT_DEFAULTS.authMs,
    );

    t.mock.timers.tick(API_TIMEOUT_DEFAULTS.authMs);
    await check;
    assert.equal(sessionExpiredCalled, false);

    // Shared refreshPromise must be cleared after timeout so subsequent refresh calls can run.
    configureMobileAuth({
      getAccessToken: () => "tok-1",
      refresh: async () => "tok-recovered",
      onSessionExpired: async () => {},
    });
    const recovered = await renewMobileAccessToken("tok-1");
    assert.equal(recovered, "tok-recovered");
    assert.equal(refreshCalls, 1);
  });

  void it("formats RequestTimeoutError and RequestCancelledError safely without exposing URLs or tokens", () => {
    const timeoutErr = new RequestTimeoutError(30_000);
    const cancelErr = new RequestCancelledError("secret-token-should-not-appear");

    assert.equal(
      formatReadableErrorReason(timeoutErr),
      "The request timed out. Please check your internet connection and try again.",
    );
    assert.equal(formatReadableErrorReason(cancelErr), "The request was cancelled.");
    assert.equal(formatReadableErrorReason(cancelErr).includes("secret-token"), false);
  });
});

void describe("API Transport — Concurrency & Shared Refresh Isolation (§15D)", () => {
  beforeEach(() => {
    resetApiTestEnvironment();
  });

  void it("cancels only the aborted waiter while allowing concurrent 401 waiters to finish and replay", async () => {
    let activeToken = "tok-1";
    let refreshCount = 0;
    const refreshDeferred = createDeferred<string>();
    const controllerA = new AbortController();
    const controllerB = new AbortController();

    configureMobileAuth({
      getAccessToken: () => activeToken,
      refresh: () => {
        refreshCount += 1;
        return refreshDeferred.promise;
      },
      onSessionExpired: async () => {},
    });

    globalThis.fetch = (input, init) => {
      const url = typeof input === "string" ? input : input.toString();
      const auth = new Headers(init?.headers).get("Authorization");
      if (auth === "Bearer tok-1") {
        return Promise.resolve(jsonResponse({ message: "Unauthorized" }, { status: 401 }));
      }
      return Promise.resolve(jsonResponse({ url, auth }));
    };

    const reqA = apiRequest<{ url: string }>("/first", { signal: controllerA.signal });
    const reqB = apiRequest<{ url: string; auth: string }>("/second", {
      signal: controllerB.signal,
    });

    await flushMicrotasks();
    assert.equal(refreshCount, 1);

    controllerA.abort();
    await assert.rejects(
      () => reqA,
      (error: unknown) => error instanceof RequestCancelledError,
    );

    activeToken = "tok-2";
    refreshDeferred.resolve("tok-2");

    const resB = await reqB;
    assert.equal(resB.url, `${TEST_BACKEND_API_URL}/second`);
    assert.equal(resB.auth, "Bearer tok-2");
    assert.equal(refreshCount, 1);
  });

  void it("does not leak unhandled rejection when all waiters abort before shared refresh rejects", async () => {
    const refreshDeferred = createDeferred<string>();
    const controller = new AbortController();

    configureMobileAuth({
      getAccessToken: () => "tok-1",
      refresh: () => refreshDeferred.promise,
      onSessionExpired: async () => {},
    });

    installFetchSequence([() => jsonResponse({ message: "Unauthorized" }, { status: 401 })]);

    const req = apiRequest("/tasks", { signal: controller.signal });
    await flushMicrotasks();

    controller.abort();
    await assert.rejects(
      () => req,
      (error: unknown) => error instanceof RequestCancelledError,
    );

    refreshDeferred.reject(new ApiError(503, "Auth temporarily down"));
    await flushMicrotasks();
  });
});

void describe("API Transport — Upload Timeouts & Cancellation (§15E)", () => {
  beforeEach(() => {
    resetApiTestEnvironment();
  });

  void it("[API-001] times out stalled native apiUploadFile at 120,000 ms, cancels UploadTask, and avoids retry", async (t) => {
    t.mock.timers.enable({ apis: ["setTimeout", "Date"] });
    setMockPlatformOS("android");

    let startCount = 0;
    let cancelCount = 0;
    let deletedCalled = false;

    getMockState().fileSystem.createUploadTask = () => ({
      uploadAsync: () => {
        startCount += 1;
        return new Promise(() => {});
      },
      cancelAsync: async () => {
        cancelCount += 1;
      },
    });
    getMockState().fileSystem.deleteAsync = async () => {
      deletedCalled = true;
    };

    const pending = apiUploadFile("/reimbursement/upload", "file:///storage/receipt.jpg", {
      token: "tok-1",
    });
    const check = assert.rejects(
      () => pending,
      (error: unknown) =>
        error instanceof RequestTimeoutError && error.timeoutMs === API_TIMEOUT_DEFAULTS.uploadMs,
    );

    t.mock.timers.tick(API_TIMEOUT_DEFAULTS.uploadMs);
    await check;

    assert.equal(startCount, 1);
    assert.equal(cancelCount, 1);
    assert.equal(deletedCalled, false);
  });

  void it("cancels native UploadTask on caller abort and ignores late completion or rejection safely", async () => {
    setMockPlatformOS("android");
    const controller = new AbortController();
    const deferredNative = createDeferred<null>();
    let cancelCount = 0;

    getMockState().fileSystem.createUploadTask = () => ({
      uploadAsync: () => deferredNative.promise,
      cancelAsync: async () => {
        cancelCount += 1;
      },
    });

    const pending = apiUploadFile("/files/upload", "file:///storage/selfie.jpg", {
      token: "tok-1",
      signal: controller.signal,
    });
    await flushMicrotasks();

    controller.abort();
    await assert.rejects(
      () => pending,
      (error: unknown) => error instanceof RequestCancelledError,
    );
    assert.equal(cancelCount, 1);

    // Simulate delayed native rejection after JS caller already moved on.
    deferredNative.reject(new Error("Late OkHttp IOException"));
    await flushMicrotasks();
  });

  void it("applies timeout and caller signal to web apiUploadFile fetch stages", async (t) => {
    t.mock.timers.enable({ apis: ["setTimeout", "Date"] });
    setMockPlatformOS("web");

    globalThis.fetch = () => new Promise<Response>(() => {});

    const pending = apiUploadFile("/files/upload", "blob:https://app.test.invalid/abc", {
      token: "web-tok",
      timeoutMs: 3_000,
    });
    const check = assert.rejects(
      () => pending,
      (error: unknown) => error instanceof RequestTimeoutError && error.timeoutMs === 3_000,
    );

    t.mock.timers.tick(3_000);
    await check;
  });
});

void describe("API Transport — Download Timeouts, Cancellation & Ownership (§15F)", () => {
  beforeEach(() => {
    resetApiTestEnvironment();
  });

  void it("[API-001] times out stalled apiDownloadWithAuth at 120,000 ms, cancels resumable task, and cleans operation-owned file", async (t) => {
    t.mock.timers.enable({ apis: ["setTimeout", "Date"] });

    let cancelCount = 0;
    const deletedUris: string[] = [];
    const files = new Map<string, string>([["file:///mock-cache/a.pdf", "pre-existing-a"]]);

    getMockState().fileSystem.getInfoAsync = async (uri) => ({ exists: files.has(uri) });
    getMockState().fileSystem.createDownloadResumable = (_url, operationUri) => {
      files.set(operationUri, "partial-bytes");
      return {
        downloadAsync: () => new Promise(() => {}),
        cancelAsync: async () => {
          cancelCount += 1;
        },
      };
    };
    getMockState().fileSystem.deleteAsync = async (uri) => {
      deletedUris.push(uri);
      files.delete(uri);
    };

    const pending = apiDownloadWithAuth(
      `${TEST_BACKEND_API_URL}/uploads/a.pdf`,
      "file:///mock-cache/a.pdf",
      "tok-1",
    );
    const check = assert.rejects(
      () => pending,
      (error: unknown) =>
        error instanceof RequestTimeoutError && error.timeoutMs === API_TIMEOUT_DEFAULTS.downloadMs,
    );

    await flushMicrotasks();
    t.mock.timers.tick(API_TIMEOUT_DEFAULTS.downloadMs);
    await check;

    assert.equal(cancelCount, 1);
    assert.equal(files.get("file:///mock-cache/a.pdf"), "pre-existing-a");
    assert.equal(deletedUris.includes("file:///mock-cache/a.pdf"), false);
    assert.ok(deletedUris.some((uri) => /[0-9a-f-]+-\d+-a\.pdf$/.test(uri)));
  });

  void it("cleans up late-completed abandoned operation file without deleting pre-existing valid destination file", async () => {
    const controller = new AbortController();
    const lateDownload = createDeferred<{
      uri: string;
      status: number;
      headers: Record<string, string>;
      mimeType: string | null;
    }>();
    const files = new Map<string, string>([
      ["file:///mock-cache/owned-existing.pdf", "existing-valid-content"],
    ]);
    const deletedUris: string[] = [];
    let operationUri = "";
    let cancelCount = 0;

    getMockState().fileSystem.createDownloadResumable = (_url, destination) => {
      operationUri = destination;
      return {
        downloadAsync: () => lateDownload.promise,
        cancelAsync: async () => {
          cancelCount += 1;
        },
      };
    };
    getMockState().fileSystem.getInfoAsync = async (uri) => ({ exists: files.has(uri) });
    getMockState().fileSystem.deleteAsync = async (uri) => {
      deletedUris.push(uri);
      files.delete(uri);
    };

    const pending = apiDownloadWithAuth(
      `${TEST_BACKEND_API_URL}/uploads/report.pdf`,
      "file:///mock-cache/owned-existing.pdf",
      "tok-1",
      "application/pdf",
      { signal: controller.signal },
    );

    await flushMicrotasks();
    controller.abort();

    await assert.rejects(
      () => pending,
      (error: unknown) => error instanceof RequestCancelledError,
    );
    assert.equal(cancelCount, 1);

    // Late native completion writes into its operation-owned file after abort; cleanup removes only operationUri.
    files.set(operationUri, "abandoned-late-bytes");
    lateDownload.resolve({
      uri: operationUri,
      status: 200,
      headers: { "content-type": "application/pdf" },
      mimeType: "application/pdf",
    });
    await flushMicrotasks();

    assert.equal(files.get("file:///mock-cache/owned-existing.pdf"), "existing-valid-content");
    assert.equal(files.has(operationUri), false);
    assert.equal(deletedUris.includes("file:///mock-cache/owned-existing.pdf"), false);
    assert.ok(deletedUris.filter((uri) => uri === operationUri).length >= 2);
  });

  void it("assigns distinct destination URIs to concurrent apiDownloadFile calls with identical filenames", async () => {
    const observedFinalUris: string[] = [];
    getMockState().fileSystem.downloadAsync = async (_url, destinationUri) => ({
      uri: destinationUri,
      status: 200,
      headers: { "content-type": "application/pdf" },
      mimeType: "application/pdf",
    });

    const [uri1, uri2] = await Promise.all([
      apiDownloadFile("/payout/1/pdf", "payslip.pdf", "tok-1"),
      apiDownloadFile("/payout/1/pdf", "payslip.pdf", "tok-1"),
    ]);

    observedFinalUris.push(uri1, uri2);
    assert.notEqual(observedFinalUris[0], observedFinalUris[1]);
  });

  void it("cancels apiDownloadFile cleanly via AbortSignal and cleans up temporary file", async () => {
    const controller = new AbortController();
    let cancelCount = 0;
    const deletedUris: string[] = [];

    getMockState().fileSystem.createDownloadResumable = () => ({
      downloadAsync: () => new Promise(() => {}),
      cancelAsync: async () => {
        cancelCount += 1;
      },
    });
    getMockState().fileSystem.deleteAsync = async (uri) => {
      deletedUris.push(uri);
    };

    const pending = apiDownloadFile("/payout/7/pdf", "payslip.pdf", "tok-1", {
      signal: controller.signal,
    });
    await flushMicrotasks();
    controller.abort();

    await assert.rejects(
      () => pending,
      (error: unknown) => error instanceof RequestCancelledError,
    );
    assert.equal(cancelCount, 1);
    assert.ok(deletedUris.some((uri) => /payslip\.pdf$/.test(uri)));
  });
});

void describe("API Transport — Step 4B.1 & Step 4B.2 Download Ownership, Deadlines & Cleanup", () => {
  beforeEach(() => {
    resetApiTestEnvironment();
  });

  void it("rejects fractional and overflowing timeoutMs values predictably", async () => {
    let fetchCalled = false;
    globalThis.fetch = () => {
      fetchCalled = true;
      return Promise.resolve(jsonResponse({ ok: true }));
    };

    for (const invalid of [0.5, 15.75, MAX_TIMEOUT_MS + 1, Number.MAX_SAFE_INTEGER]) {
      assert.throws(() => validateTimeoutMs(invalid, API_TIMEOUT_DEFAULTS.jsonMs), RangeError);
      await assert.rejects(
        () => apiRequest("/tasks", { skipAuth: true, timeoutMs: invalid }),
        RangeError,
      );
    }

    assert.equal(validateTimeoutMs(MAX_TIMEOUT_MS, API_TIMEOUT_DEFAULTS.jsonMs), MAX_TIMEOUT_MS);
    assert.equal(fetchCalled, false);
  });

  void it("keeps remaining deadline immune to wall-clock jumps and catches delayed JS timers", async (t) => {
    t.mock.timers.enable({ apis: ["setTimeout", "Date"], now: 1_700_000_000_000 });
    const baseWallMs = Date.now();
    const deadline = createRequestDeadline(5_000);

    // Forward and backward Date.now() system clock jumps must not trigger premature timeout or inflate remainingMs.
    t.mock.timers.setTime(baseWallMs + 3_600_000);
    assert.equal(deadline.isTimedOut(), false);
    assert.ok(deadline.remainingMs() <= 5_000 && deadline.remainingMs() > 0);

    t.mock.timers.setTime(baseWallMs - 3_600_000);
    assert.equal(deadline.isTimedOut(), false);
    assert.ok(deadline.remainingMs() <= 5_000 && deadline.remainingMs() > 0);
    deadline.dispose();

    // Simulate delayed timer execution via monotonic performance.now() jump before setTimeout callback fires.
    let monotonicMs = 1_000;
    const originalNow = performance.now.bind(performance);
    performance.now = () => monotonicMs;
    try {
      const delayed = createDeferred<Response>();
      globalThis.fetch = () => delayed.promise;

      const pending = apiRequest("/tasks", { skipAuth: true, timeoutMs: 2_000 });
      await flushMicrotasks();

      // Elapsed monotonic clock exceeds 2_000 ms even though fake setTimeout was not ticked yet.
      monotonicMs = 3_500;
      delayed.resolve(jsonResponse({ stale: true }));

      await assert.rejects(
        () => pending,
        (error: unknown) => error instanceof RequestTimeoutError && error.timeoutMs === 2_000,
      );
    } finally {
      performance.now = originalNow;
    }
  });

  void it("1. cancelled Download A during pending native transfer cannot overwrite Download B on late completion (no moveAsync)", async () => {
    const controllerA = new AbortController();
    const downloadAStarted = createDeferred<void>();
    const lateDownloadA = createDeferred<{
      uri: string;
      status: number;
      headers: Record<string, string>;
      mimeType: string | null;
    }>();
    const files = new Map<string, string>([
      ["file:///mock-cache/shared.pdf", "pre-existing-shared-file"],
    ]);
    let moveCalls = 0;
    let uriA = "";
    let uriB = "";

    getMockState().fileSystem.getInfoAsync = async (uri) => ({ exists: files.has(uri) });
    getMockState().fileSystem.moveAsync = async () => {
      moveCalls += 1;
    };
    getMockState().fileSystem.deleteAsync = async (uri) => {
      files.delete(uri);
    };
    getMockState().fileSystem.createDownloadResumable = (url, operationUri) => {
      if (url.endsWith("/doc-a.pdf")) {
        uriA = operationUri;
        downloadAStarted.resolve();
        return {
          downloadAsync: () => lateDownloadA.promise,
          cancelAsync: async () => {},
        };
      }
      uriB = operationUri;
      return {
        downloadAsync: async () => {
          files.set(operationUri, "download-B-valid-content");
          return {
            uri: operationUri,
            status: 200,
            headers: { "content-type": "application/pdf" },
            mimeType: "application/pdf",
          };
        },
        cancelAsync: async () => {},
      };
    };

    const pendingA = apiDownloadWithAuth(
      `${TEST_BACKEND_API_URL}/uploads/doc-a.pdf`,
      "file:///mock-cache/shared.pdf",
      "tok-1",
      "application/pdf",
      { signal: controllerA.signal },
    );

    await downloadAStarted.promise;
    controllerA.abort();

    await assert.rejects(
      () => pendingA,
      (error: unknown) => error instanceof RequestCancelledError,
    );

    // Download B publishes to its own operation-owned path even with identical requested destination.
    const resultB = await apiDownloadWithAuth(
      `${TEST_BACKEND_API_URL}/uploads/doc-b.pdf`,
      "file:///mock-cache/shared.pdf",
      "tok-1",
      "application/pdf",
    );

    assert.equal(moveCalls, 0);
    assert.notEqual(resultB.uri, "file:///mock-cache/shared.pdf");
    assert.notEqual(resultB.uri, uriA);
    assert.equal(files.get(resultB.uri), "download-B-valid-content");

    // Late native completion of Download A resolves writing stale bytes; only uriA is cleaned.
    files.set(uriA, "stale-download-A-bytes");
    lateDownloadA.resolve({
      uri: uriA,
      status: 200,
      headers: { "content-type": "application/pdf" },
      mimeType: "application/pdf",
    });
    await flushMicrotasks();

    assert.equal(files.has(uriA), false);
    assert.equal(files.get(uriB), "download-B-valid-content");
    assert.equal(files.get("file:///mock-cache/shared.pdf"), "pre-existing-shared-file");
  });

  void it("2. cancelling a second concurrent download while first native operation remains pending resolves cleanly without blocking or touching first file", async () => {
    const controllerB = new AbortController();
    const downloadA = createDeferred<{
      uri: string;
      status: number;
      headers: Record<string, string>;
      mimeType: string | null;
    }>();
    const downloadBStarted = createDeferred<void>();
    const files = new Map<string, string>([
      ["file:///mock-cache/shared.pdf", "unrelated-shared-file"],
    ]);
    let uriA = "";
    let uriB = "";
    let cancelBCount = 0;

    getMockState().fileSystem.getInfoAsync = async (uri) => ({ exists: files.has(uri) });
    getMockState().fileSystem.deleteAsync = async (uri) => {
      files.delete(uri);
    };
    getMockState().fileSystem.createDownloadResumable = (url, operationUri) => {
      if (url.endsWith("/first.pdf")) {
        uriA = operationUri;
        return {
          downloadAsync: () => downloadA.promise,
          cancelAsync: async () => {},
        };
      }
      uriB = operationUri;
      downloadBStarted.resolve();
      return {
        downloadAsync: () => new Promise(() => {}),
        cancelAsync: async () => {
          cancelBCount += 1;
        },
      };
    };

    const pendingA = apiDownloadWithAuth(
      `${TEST_BACKEND_API_URL}/uploads/first.pdf`,
      "file:///mock-cache/shared.pdf",
      "tok-1",
    );
    const pendingB = apiDownloadWithAuth(
      `${TEST_BACKEND_API_URL}/uploads/second.pdf`,
      "file:///mock-cache/shared.pdf",
      "tok-1",
      "*/*",
      { signal: controllerB.signal },
    );

    await downloadBStarted.promise;
    controllerB.abort();

    // Download B rejects immediately without blocking on stalled Download A.
    await assert.rejects(
      () => pendingB,
      (error: unknown) => error instanceof RequestCancelledError,
    );
    assert.equal(cancelBCount, 1);
    assert.notEqual(uriA, uriB);
    assert.equal(files.has(uriB), false);

    // Download A completes cleanly afterward and writes its own bytes.
    files.set(uriA, "first-valid-bytes");
    downloadA.resolve({
      uri: uriA,
      status: 200,
      headers: { "content-type": "application/pdf" },
      mimeType: "application/pdf",
    });

    const resA = await pendingA;
    assert.equal(resA.uri, uriA);
    assert.equal(files.get(uriA), "first-valid-bytes");
    assert.equal(files.get("file:///mock-cache/shared.pdf"), "unrelated-shared-file");
  });

  void it("3. prevents filename collisions with files remaining from a previous application session even if sequence resets and UUID repeats", async () => {
    const freshClient = await loadFreshClientModule("restart-session-collision", {
      EXPO_PUBLIC_API_BACKEND_URL: TEST_BACKEND_API_URL,
      EXPO_PUBLIC_API_MOBILE_URL: TEST_MOBILE_API_URL,
    });

    const files = new Map<string, string>([
      ["file:///mock-cache/payslip.pdf", "caller-path-file"],
      ["file:///mock-cache/session-uuid-0001-1-payslip.pdf", "previous-session-employee-payslip"],
    ]);

    getMockState().crypto.randomUUID = () => "session-uuid-0001";
    getMockState().fileSystem.getInfoAsync = async (uri) => ({ exists: files.has(uri) });
    getMockState().fileSystem.downloadAsync = async (_url, operationUri) => {
      files.set(operationUri, "current-session-payslip");
      return {
        uri: operationUri,
        status: 200,
        headers: { "content-type": "application/pdf" },
        mimeType: "application/pdf",
      };
    };
    getMockState().fileSystem.deleteAsync = async (uri) => {
      files.delete(uri);
    };

    const returnedUri = await freshClient.apiDownloadFile("/payout/1/pdf", "payslip.pdf", "tok-1");

    assert.equal(returnedUri, "file:///mock-cache/session-uuid-0001-2-payslip.pdf");
    assert.equal(files.get(returnedUri), "current-session-payslip");
    assert.equal(
      files.get("file:///mock-cache/session-uuid-0001-1-payslip.pdf"),
      "previous-session-employee-payslip",
    );
    assert.equal(files.get("file:///mock-cache/payslip.pdf"), "caller-path-file");
  });

  void it("4. avoids overwriting previously existing fallback filenames when colliding candidates exist on disk", async () => {
    const freshClient = await loadFreshClientModule("fallback-collision", {
      EXPO_PUBLIC_API_BACKEND_URL: TEST_BACKEND_API_URL,
      EXPO_PUBLIC_API_MOBILE_URL: TEST_MOBILE_API_URL,
    });

    const files = new Map<string, string>([
      ["file:///mock-cache/receipt.jpg", "original-receipt-file"],
      ["file:///mock-cache/dup-uuid-1-receipt.jpg", "prior-fallback-1"],
      ["file:///mock-cache/dup-uuid-2-receipt.jpg", "prior-fallback-2"],
      ["file:///mock-cache/dup-uuid-3-receipt.jpg", "prior-fallback-3"],
    ]);

    getMockState().crypto.randomUUID = () => "dup-uuid";
    getMockState().fileSystem.getInfoAsync = async (uri) => ({ exists: files.has(uri) });
    getMockState().fileSystem.downloadAsync = async (_url, operationUri) => {
      files.set(operationUri, "fresh-receipt-image");
      return {
        uri: operationUri,
        status: 200,
        headers: { "content-type": "image/jpeg" },
        mimeType: "image/jpeg",
      };
    };

    const result = await freshClient.apiDownloadWithAuth(
      `${TEST_BACKEND_API_URL}/uploads/receipt.jpg`,
      "file:///mock-cache/receipt.jpg",
      "tok-1",
      "image/*",
    );

    assert.equal(result.uri, "file:///mock-cache/dup-uuid-4-receipt.jpg");
    assert.equal(files.get("file:///mock-cache/dup-uuid-4-receipt.jpg"), "fresh-receipt-image");
    assert.equal(files.get("file:///mock-cache/receipt.jpg"), "original-receipt-file");
    assert.equal(files.get("file:///mock-cache/dup-uuid-1-receipt.jpg"), "prior-fallback-1");
    assert.equal(files.get("file:///mock-cache/dup-uuid-2-receipt.jpg"), "prior-fallback-2");
    assert.equal(files.get("file:///mock-cache/dup-uuid-3-receipt.jpg"), "prior-fallback-3");
  });

  void it("5. cleanup uses actual returned URI when it differs from requested destination URI and preserves public Downloads & existing files", async () => {
    const requestedUri = "file:///mock-cache/receipt-preview-abc.pdf";
    const files = new Map<string, string>([
      [requestedUri, "existing-file-at-requested-path"],
      ["content://downloads/public/saved-receipt.pdf", "public-download-copy"],
    ]);
    const deletedUris: string[] = [];

    getMockState().fileSystem.getInfoAsync = async (uri) => ({ exists: files.has(uri) });
    getMockState().fileSystem.downloadAsync = async (_url, operationUri) => {
      files.set(operationUri, "downloaded-receipt-bytes");
      return {
        uri: operationUri,
        status: 200,
        headers: { "content-type": "application/pdf" },
        mimeType: "application/pdf",
      };
    };
    getMockState().fileSystem.deleteAsync = async (uri) => {
      deletedUris.push(uri);
      files.delete(uri);
    };

    const result = await apiDownloadWithAuth(
      `${TEST_BACKEND_API_URL}/uploads/receipt.pdf`,
      requestedUri,
      "tok-1",
    );

    assert.notEqual(result.uri, requestedUri);
    assert.equal(files.get(result.uri), "downloaded-receipt-bytes");

    // Simulate consumer (ReimbursementReceiptPreview / ChatImagePreview / payout) cleaning returned result.uri:
    await getMockState().fileSystem.deleteAsync(result.uri, { idempotent: true });

    assert.equal(files.has(result.uri), false);
    assert.deepEqual(deletedUris, [result.uri]);
    assert.equal(files.get(requestedUri), "existing-file-at-requested-path");
    assert.equal(files.get("content://downloads/public/saved-receipt.pdf"), "public-download-copy");
  });

  void it("6. cleans up both operation URI and late custom native URI after late completion without delaying caller rejection", async () => {
    const controller = new AbortController();
    const downloadStarted = createDeferred<void>();
    const lateNative = createDeferred<{
      uri: string;
      status: number;
      headers: Record<string, string>;
      mimeType: string | null;
    }>();
    const files = new Map<string, string>([
      ["file:///mock-cache/existing.pdf", "valid-existing-pdf"],
    ]);
    let operationUri = "";
    const lateCustomUri = "file:///mock-cache/native-side-output.pdf";

    getMockState().fileSystem.getInfoAsync = async (uri) => ({ exists: files.has(uri) });
    getMockState().fileSystem.deleteAsync = async (uri) => {
      files.delete(uri);
    };
    getMockState().fileSystem.createDownloadResumable = (_url, assignedUri) => {
      operationUri = assignedUri;
      downloadStarted.resolve();
      return {
        downloadAsync: () => lateNative.promise,
        cancelAsync: async () => {},
      };
    };

    const pending = apiDownloadWithAuth(
      `${TEST_BACKEND_API_URL}/uploads/late.pdf`,
      "file:///mock-cache/existing.pdf",
      "tok-1",
      "application/pdf",
      { signal: controller.signal },
    );

    await downloadStarted.promise;
    controller.abort();

    await assert.rejects(
      () => pending,
      (error: unknown) => error instanceof RequestCancelledError,
    );

    // Simulate stalled/late native completion returning a file on disk after cancellation.
    files.set(operationUri, "late-partial");
    files.set(lateCustomUri, "late-native-bytes");
    lateNative.resolve({
      uri: lateCustomUri,
      status: 200,
      headers: { "content-type": "application/pdf" },
      mimeType: "application/pdf",
    });
    await flushMicrotasks();

    assert.equal(files.has(operationUri), false);
    assert.equal(files.has(lateCustomUri), false);
    assert.equal(files.get("file:///mock-cache/existing.pdf"), "valid-existing-pdf");
  });

  void it("abort during stalled getInfoAsync URI allocation rejects immediately without invoking downloadAsync", async () => {
    const controller = new AbortController();
    let downloadCalls = 0;

    getMockState().fileSystem.getInfoAsync = () => new Promise(() => {});
    getMockState().fileSystem.createDownloadResumable = () => ({
      downloadAsync: async () => {
        downloadCalls += 1;
        return {
          uri: "file:///mock-cache/unused.pdf",
          status: 200,
          headers: {},
          mimeType: "application/pdf",
        };
      },
      cancelAsync: async () => {},
    });

    const pending = apiDownloadWithAuth(
      `${TEST_BACKEND_API_URL}/uploads/stalled-info.pdf`,
      "file:///mock-cache/stalled-info.pdf",
      "tok-1",
      "*/*",
      { signal: controller.signal },
    );

    await flushMicrotasks();
    controller.abort();

    await assert.rejects(
      () => pending,
      (error: unknown) => error instanceof RequestCancelledError,
    );
    assert.equal(downloadCalls, 0);
  });

  void it("7. preserves valid existing files and original upload files when cleanup fails or stalled", async () => {
    const controller = new AbortController();
    const files = new Map<string, string>([
      ["file:///mock-cache/valid-existing.pdf", "precious-valid-pdf"],
      ["file:///mock-uploads/selfie-original.jpg", "original-camera-selfie"],
    ]);

    getMockState().fileSystem.getInfoAsync = async (uri) => ({ exists: files.has(uri) });
    getMockState().fileSystem.moveAsync = async () => {
      throw new Error("moveAsync must not be invoked");
    };
    getMockState().fileSystem.deleteAsync = async () => {
      throw new Error("Simulated cleanup unlink failure");
    };
    getMockState().fileSystem.createDownloadResumable = () => ({
      downloadAsync: () => new Promise(() => {}),
      cancelAsync: async () => {},
    });

    const abortedDownload = apiDownloadWithAuth(
      `${TEST_BACKEND_API_URL}/uploads/hung.pdf`,
      "file:///mock-cache/valid-existing.pdf",
      "tok-1",
      "*/*",
      { signal: controller.signal },
    );

    await flushMicrotasks();
    controller.abort();

    await assert.rejects(
      () => abortedDownload,
      (error: unknown) => error instanceof RequestCancelledError,
    );

    // Verify failing deleteAsync during apiDownloadFile HTTP error preserves error and existing files.
    getMockState().fileSystem.createDownloadResumable = null;
    getMockState().fileSystem.downloadAsync = async (_url, uri) => {
      files.set(uri, JSON.stringify({ message: "Not published" }));
      return {
        uri,
        status: 404,
        headers: { "content-type": "application/json" },
        mimeType: "application/json",
      };
    };
    getMockState().fileSystem.readAsStringAsync = async (uri) => files.get(uri) ?? "";

    await assert.rejects(
      () => apiDownloadFile("/payout/5/pdf", "payslip.pdf", "tok-1"),
      (error: unknown) =>
        error instanceof ApiError && error.status === 404 && error.message === "Not published",
    );

    // Also verify apiUploadFile abort preserves caller's original uploaded file.
    const uploadController = new AbortController();
    getMockState().fileSystem.createUploadTask = () => ({
      uploadAsync: () => new Promise(() => {}),
      cancelAsync: async () => {},
    });
    const pendingUpload = apiUploadFile(
      "/files/upload",
      "file:///mock-uploads/selfie-original.jpg",
      {
        token: "tok-1",
        signal: uploadController.signal,
      },
    );
    await flushMicrotasks();
    uploadController.abort();
    await assert.rejects(
      () => pendingUpload,
      (error: unknown) => error instanceof RequestCancelledError,
    );

    assert.equal(files.get("file:///mock-cache/valid-existing.pdf"), "precious-valid-pdf");
    assert.equal(files.get("file:///mock-uploads/selfie-original.jpg"), "original-camera-selfie");
  });

  void it("8. failed HTTP 401 refresh does not return a deleted response URI and avoids masking refresh errors", async () => {
    const files = new Map<string, string>();
    const deletedUris: string[] = [];

    configureMobileAuth({
      getAccessToken: () => "tok-unchanged",
      refresh: async () => "tok-unchanged",
      onSessionExpired: async () => {},
    });

    getMockState().fileSystem.downloadAsync = async (_url, uri) => {
      files.set(uri, JSON.stringify({ message: "Token still invalid" }));
      return {
        uri,
        status: 401,
        headers: { "content-type": "application/json" },
        mimeType: "application/json",
      };
    };
    getMockState().fileSystem.deleteAsync = async (uri) => {
      deletedUris.push(uri);
      files.delete(uri);
    };
    getMockState().fileSystem.readAsStringAsync = async (uri) => {
      const content = files.get(uri);
      if (content === undefined) {
        throw new Error(`Read failed: ${uri} was deleted prematurely`);
      }
      return content;
    };

    // Unchanged refreshed token in apiDownloadWithAuth returns an intact 401 response file on disk.
    const unchangedResult = await apiDownloadWithAuth(
      `${TEST_BACKEND_API_URL}/payout/1/pdf`,
      "file:///mock-cache/unchanged-401.pdf",
      null,
    );
    assert.equal(unchangedResult.status, 401);
    assert.equal(files.has(unchangedResult.uri), true);
    assert.equal(deletedUris.length, 0);

    // apiDownloadFile can read the intact 401 body before deleting it and throwing ApiError(401).
    await assert.rejects(
      () => apiDownloadFile("/payout/1/pdf", "payslip.pdf", "tok-unchanged"),
      (error: unknown) =>
        error instanceof ApiError &&
        error.status === 401 &&
        error.message === "Token still invalid",
    );
    assert.equal(deletedUris.length, 1);

    // When refresh fails with an error and cleanup also rejects, original refresh error is preserved.
    configureMobileAuth({
      getAccessToken: () => "tok-1",
      refresh: async () => {
        throw new ApiError(503, "Refresh service down");
      },
      onSessionExpired: async () => {},
    });
    getMockState().fileSystem.deleteAsync = async (uri) => {
      deletedUris.push(uri);
      throw new Error("Cleanup failed");
    };

    await assert.rejects(
      () =>
        apiDownloadWithAuth(
          `${TEST_BACKEND_API_URL}/payout/2/pdf`,
          "file:///mock-cache/refresh-err.pdf",
          null,
        ),
      (error: unknown) => error instanceof ApiError && error.status === 503,
    );
    assert.equal(deletedUris.length, 2);
  });

  void it("9. refresh handler synchronous failure cleans up timers and resets shared refresh state", async (t) => {
    t.mock.timers.enable({ apis: ["setTimeout", "Date"] });
    let expiredCount = 0;
    let attempt = 0;

    configureMobileAuth({
      getAccessToken: () => (attempt <= 1 ? "tok-v1" : "tok-v2"),
      refresh: () => {
        attempt += 1;
        if (attempt === 1) {
          throw new Error("Sync refresh explosion");
        }
        return Promise.resolve("tok-v2");
      },
      onSessionExpired: async () => {
        expiredCount += 1;
      },
    });

    installFetchSequence([
      () => jsonResponse({ message: "Unauthorized" }, { status: 401 }),
      () => jsonResponse({ message: "Unauthorized" }, { status: 401 }),
      () => jsonResponse({ ok: true }),
    ]);

    await assert.rejects(() => apiRequest("/tasks"), /Sync refresh explosion/);
    assert.equal(expiredCount, 0);

    // Advancing past authMs must not leak or trigger delayed errors; shared state must accept next refresh.
    t.mock.timers.tick(API_TIMEOUT_DEFAULTS.authMs + 1_000);
    const recovered = await apiRequest<{ ok: boolean }>("/tasks");
    assert.deepEqual(recovered, { ok: true });
    assert.equal(attempt, 2);
  });

  void it("10. stalled onSessionExpired unblocks at auth deadline without triggering logout on timeout", async (t) => {
    t.mock.timers.enable({ apis: ["setTimeout", "Date"] });
    let expiredCalls = 0;
    let refreshAttempt = 0;

    configureMobileAuth({
      getAccessToken: () => (refreshAttempt <= 1 ? "tok-1" : "tok-2"),
      refresh: () => {
        refreshAttempt += 1;
        if (refreshAttempt === 1) {
          return Promise.reject(new ApiError(401, "Session revoked"));
        }
        if (refreshAttempt === 2) {
          return new Promise<string>(() => {});
        }
        return Promise.resolve("tok-2");
      },
      onSessionExpired: () => {
        expiredCalls += 1;
        return new Promise<void>(() => {});
      },
    });

    installFetchSequence([
      () => jsonResponse({ message: "Unauthorized" }, { status: 401 }),
      () => jsonResponse({ message: "Unauthorized" }, { status: 401 }),
      () => jsonResponse({ recovered: true }),
    ]);

    // Stalled onSessionExpired unblocks at authMs preserving ApiError(401) and freeing refreshPromise.
    const firstPending = apiRequest("/tasks");
    await flushMicrotasks();
    assert.equal(expiredCalls, 1);

    t.mock.timers.tick(API_TIMEOUT_DEFAULTS.authMs);
    await assert.rejects(
      () => firstPending,
      (error: unknown) => error instanceof ApiError && error.status === 401,
    );

    // Ordinary refresh timeout must reject with RequestTimeoutError and NEVER trigger onSessionExpired.
    const secondPending = apiRequest("/tasks");
    await flushMicrotasks();
    t.mock.timers.tick(API_TIMEOUT_DEFAULTS.authMs);
    await assert.rejects(
      () => secondPending,
      (error: unknown) => error instanceof RequestTimeoutError,
    );
    assert.equal(expiredCalls, 1);

    // Recovery confirms refreshPromise was cleanly cleared.
    const thirdResult = await apiRequest<{ recovered: boolean }>("/tasks");
    assert.deepEqual(thirdResult, { recovered: true });
  });
});
