import assert from "node:assert/strict";
import { beforeEach, describe, it } from "node:test";

import {
  ApiError,
  apiDownloadFile,
  apiDownloadWithAuth,
  apiRequest,
  apiUploadFile,
  configureMobileAuth,
  RequestCancelledError,
} from "../client.ts";
import {
  getMockState,
  installFetchSequence,
  resetApiTestEnvironment,
  setMockCacheDirectory,
  setMockPlatformOS,
  TEST_BACKEND_API_URL,
  TEST_MOBILE_API_URL,
} from "../../__tests__/setup/test-env.ts";

void describe("API Client — Cancellation & File Handling (§11F, §11H)", () => {
  beforeEach(() => {
    resetApiTestEnvironment();
  });

  void it("rejects immediately with RequestCancelledError when AbortSignal aborts an in-flight fetch request", async () => {
    const controller = new AbortController();

    globalThis.fetch = (_input, init) =>
      new Promise<Response>((_resolve, reject) => {
        const signal = init?.signal;
        if (signal?.aborted) {
          reject(new DOMException("The operation was aborted.", "AbortError"));
          return;
        }
        signal?.addEventListener(
          "abort",
          () => {
            reject(new DOMException("The operation was aborted.", "AbortError"));
          },
          { once: true },
        );
      });

    const pending = apiRequest("/leave/balance", {
      skipAuth: true,
      signal: controller.signal,
    });
    controller.abort();

    await assert.rejects(
      () => pending,
      (error: unknown) => error instanceof RequestCancelledError,
    );
  });

  void it("validates BACKEND_API_URL origin in apiDownloadWithAuth and omits auth for untrusted external URLs", async () => {
    const downloadCalls: {
      uri: string;
      destinationUri: string;
      options?: { headers?: Record<string, string> };
    }[] = [];

    configureMobileAuth({
      getAccessToken: () => "secret-download-token",
      refresh: async () => "secret-download-token-2",
      onSessionExpired: async () => {},
    });

    getMockState().fileSystem.downloadAsync = async (uri, destinationUri, options) => {
      downloadCalls.push({ uri, destinationUri, options });
      return {
        uri: destinationUri,
        status: 200,
        headers: { "content-type": "image/jpeg" },
        mimeType: "image/jpeg",
      };
    };

    await apiDownloadWithAuth(
      `${TEST_BACKEND_API_URL}/uploads/receipts/r1.jpg`,
      "file:///mock-cache/r1.jpg",
      null,
      "image/*",
      { noStore: true },
    );

    await apiDownloadWithAuth(
      "https://external-cdn.example.invalid/public/avatar.png",
      "file:///mock-cache/avatar.png",
      "explicit-should-not-leak",
      "image/*",
    );

    assert.equal(downloadCalls.length, 2);
    assert.equal(downloadCalls[0]?.options?.headers?.Authorization, "Bearer secret-download-token");
    assert.equal(downloadCalls[0]?.options?.headers?.["Cache-Control"], "no-store");
    assert.equal(downloadCalls[0]?.options?.headers?.Pragma, "no-cache");
    assert.equal(downloadCalls[1]?.options?.headers?.Authorization, undefined);
  });

  void it("cleans up 401 response file on retry and uses operation-owned URI without moveAsync in apiDownloadWithAuth", async () => {
    let token = "dl-token-1";
    let attempts = 0;
    const files = new Map<string, string>([
      ["file:///mock-cache/payslip.pdf", "unrelated-existing-file"],
    ]);
    const deletedUris: string[] = [];
    const seenUris: string[] = [];
    let moveCalls = 0;

    configureMobileAuth({
      getAccessToken: () => token,
      refresh: async () => {
        token = "dl-token-2";
        return token;
      },
      onSessionExpired: async () => {},
    });

    getMockState().fileSystem.getInfoAsync = async (uri) => ({ exists: files.has(uri) });
    getMockState().fileSystem.downloadAsync = async (_uri, operationUri) => {
      attempts += 1;
      seenUris.push(operationUri);
      files.set(operationUri, attempts === 1 ? "unauthorized-401-body" : "valid-pdf-bytes");
      return {
        uri: operationUri,
        status: attempts === 1 ? 401 : 200,
        headers: {},
        mimeType: "application/pdf",
      };
    };
    getMockState().fileSystem.deleteAsync = async (uri) => {
      deletedUris.push(uri);
      files.delete(uri);
    };
    getMockState().fileSystem.moveAsync = async () => {
      moveCalls += 1;
    };

    const result = await apiDownloadWithAuth(
      `${TEST_BACKEND_API_URL}/payout/1/pdf`,
      "file:///mock-cache/payslip.pdf",
      null,
    );

    assert.equal(result.status, 200);
    assert.equal(moveCalls, 0);
    assert.notEqual(result.uri, "file:///mock-cache/payslip.pdf");
    assert.notEqual(seenUris[0], seenUris[1]);
    assert.equal(result.uri, seenUris[1]);
    assert.match(result.uri, /^file:\/\/\/mock-cache\/[0-9a-f-]+-\d+-payslip\.pdf$/);
    assert.equal(attempts, 2);
    assert.deepEqual(deletedUris, [seenUris[0]]);
    assert.equal(files.get("file:///mock-cache/payslip.pdf"), "unrelated-existing-file");
    assert.equal(files.get(result.uri), "valid-pdf-bytes");
  });

  void it("sanitizes filenames, cleans up on HTTP errors and invalid MIME in apiDownloadFile, and succeeds on valid PDF", async () => {
    const deletedUris: string[] = [];
    const seenDestinations: string[] = [];
    let mode: "error-json" | "html-mime" | "valid-pdf" = "error-json";

    getMockState().fileSystem.downloadAsync = async (
      _uri,
      destinationUri,
    ): Promise<{
      uri: string;
      status: number;
      headers: Record<string, string>;
      mimeType: string | null;
    }> => {
      seenDestinations.push(destinationUri);
      if (mode === "error-json") {
        return {
          uri: destinationUri,
          status: 404,
          headers: { "content-type": "application/json" },
          mimeType: "application/json",
        };
      }
      if (mode === "html-mime") {
        return {
          uri: destinationUri,
          status: 200,
          headers: { "content-type": "text/html; charset=utf-8" },
          mimeType: "text/html",
        };
      }
      return {
        uri: destinationUri,
        status: 200,
        headers: { "Content-Type": "application/pdf" },
        mimeType: null,
      };
    };
    getMockState().fileSystem.readAsStringAsync = async () =>
      JSON.stringify({ message: "Payslip not published yet" });
    getMockState().fileSystem.deleteAsync = async (uri) => {
      deletedUris.push(uri);
    };

    await assert.rejects(
      () => apiDownloadFile("/payout/9/pdf", "March Payslip (2026)!.pdf", "tok-pdf"),
      (err: unknown) =>
        err instanceof ApiError &&
        err.status === 404 &&
        err.message === "Payslip not published yet",
    );
    assert.match(seenDestinations[0] ?? "", /March-Payslip--2026--\.pdf$/);
    assert.equal(deletedUris.length, 1);

    mode = "html-mime";
    await assert.rejects(
      () => apiDownloadFile("/payout/9/pdf", "payslip.pdf", "tok-pdf"),
      (err: unknown) =>
        err instanceof ApiError &&
        err.status === 502 &&
        err.message === "The server did not return a valid PDF document.",
    );
    assert.equal(deletedUris.length, 2);

    mode = "valid-pdf";
    const uri = await apiDownloadFile("payout/9/pdf", "payslip.pdf", "tok-pdf");
    assert.match(uri, /^file:\/\/\/mock-cache\/[0-9a-f-]+-\d+-payslip\.pdf$/);

    setMockCacheDirectory(null);
    await assert.rejects(
      () => apiDownloadFile("/payout/9/pdf", "payslip.pdf", "tok-pdf"),
      /local file directory is unavailable/,
    );
  });

  void it("uploads multipart files on native via FileSystem.uploadAsync and on web via fetch FormData", async () => {
    const uploadCalls: { url: string; fileUri: string; fileName?: string; mimeType?: string }[] =
      [];

    setMockPlatformOS("android");
    getMockState().fileSystem.uploadAsync = async (url, fileUri, options) => {
      uploadCalls.push({
        url,
        fileUri,
        mimeType: options?.mimeType,
      });
      return {
        status: 201,
        body: JSON.stringify({ fileUrl: "/uploads/selfies/s1.jpg" }),
        headers: {},
      };
    };

    const nativeResult = await apiUploadFile<{ fileUrl: string }>(
      "/api/mobile/v1/attendance/selfie",
      "file:///tmp/my:selfie?.jpg",
      {
        token: "native-tok",
        mimeType: "image/jpeg",
        fieldName: "selfie",
      },
    );
    assert.deepEqual(nativeResult, { fileUrl: "/uploads/selfies/s1.jpg" });
    assert.equal(uploadCalls[0]?.url, `${TEST_MOBILE_API_URL}/api/mobile/v1/attendance/selfie`);

    setMockPlatformOS("web");
    const { calls } = installFetchSequence([
      () => new Response(new Blob(["abc"], { type: "image/png" }), { status: 200 }),
      () =>
        new Response(JSON.stringify({ fileUrl: "/uploads/receipts/r1.png" }), {
          status: 201,
          headers: { "content-type": "application/json" },
        }),
    ]);

    const webResult = await apiUploadFile<{ fileUrl: string }>(
      "reimbursement/upload",
      "blob:https://app.test.invalid/123",
      {
        token: "web-tok",
        fileName: "receipt<1>.png",
      },
    );
    assert.deepEqual(webResult, { fileUrl: "/uploads/receipts/r1.png" });
    assert.equal(calls.length, 2);
    assert.equal(calls[1]?.url, `${TEST_BACKEND_API_URL}/reimbursement/upload`);
    assert.equal(new Headers(calls[1]?.init?.headers).get("Authorization"), "Bearer web-tok");
  });
});
