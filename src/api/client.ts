import { randomUUID } from "expo-crypto";
import { Platform } from "react-native";
import * as FileSystem from "expo-file-system/legacy";

import { executeFetchText } from "./transport/fetchTransport";
import {
  API_TIMEOUT_DEFAULTS,
  createRequestDeadline,
  MAX_TIMEOUT_MS,
  type RequestDeadline,
} from "./transport/requestDeadline";
import {
  isRequestCancelledError,
  isRequestTimeoutError,
  RequestCancelledError,
  RequestTimeoutError,
} from "./transport/transportErrors";

export {
  API_TIMEOUT_DEFAULTS,
  isRequestCancelledError,
  isRequestTimeoutError,
  MAX_TIMEOUT_MS,
  RequestCancelledError,
  RequestTimeoutError,
};

export const MOBILE_API_URL = (process.env.EXPO_PUBLIC_API_MOBILE_URL ?? "").replace(/\/+$/, "");
export const BACKEND_API_URL = (process.env.EXPO_PUBLIC_API_BACKEND_URL ?? "").replace(/\/+$/, "");

const MAX_URI_ALLOCATION_ATTEMPTS = 32;
let transferSequence = 0;
const reservedOperationUris = new Set<string>();

function nextTransferId(): number {
  transferSequence += 1;
  return transferSequence;
}

function createOperationOwnedCandidateUri(destinationUri: string): string {
  const opUuid = randomUUID();
  const opSeq = nextTransferId();
  const slashIndex = destinationUri.lastIndexOf("/");

  if (slashIndex >= 0) {
    const dir = destinationUri.slice(0, slashIndex + 1);
    const name = destinationUri.slice(slashIndex + 1) || "download";
    return `${dir}${opUuid}-${opSeq}-${name}`;
  }

  return `${opUuid}-${opSeq}-${destinationUri || "download"}`;
}

async function allocateOperationOwnedUri(
  destinationUri: string,
  deadline: RequestDeadline,
): Promise<string> {
  for (let attempt = 0; attempt < MAX_URI_ALLOCATION_ATTEMPTS; attempt += 1) {
    deadline.throwIfAborted();
    const candidate = createOperationOwnedCandidateUri(destinationUri);

    if (reservedOperationUris.has(candidate)) {
      continue;
    }

    reservedOperationUris.add(candidate);

    try {
      const info = await deadline.raceWithAbort(FileSystem.getInfoAsync(candidate));
      deadline.throwIfAborted();

      if (!info.exists) {
        return candidate;
      }

      // Existing file remains untouched; release in-process reservation and try next candidate.
      reservedOperationUris.delete(candidate);
    } catch (error) {
      reservedOperationUris.delete(candidate);
      if (deadline.signal.aborted) {
        deadline.throwIfAborted(error);
      }
      // Do not reuse a candidate whose existence could not be safely verified.
    }
  }

  throw new Error("Unable to allocate a unique local download path.");
}

function scheduleBestEffortDelete(uri: string) {
  void FileSystem.deleteAsync(uri, { idempotent: true }).catch(() => undefined);
}

async function deleteWithDeadline(uri: string, deadline: RequestDeadline): Promise<void> {
  if (deadline.signal.aborted) {
    scheduleBestEffortDelete(uri);
    return;
  }

  const deletePromise = FileSystem.deleteAsync(uri, { idempotent: true }).catch(() => undefined);

  try {
    await deadline.raceWithAbort(deletePromise);
  } catch {
    // Cleanup errors or deadline expiry must not replace the caller's primary error.
  }
}

export function resolveBackendFileUrl(path?: string | null): string {
  const value = path?.trim();
  if (!value) return "";
  if (/^https?:\/\//i.test(value)) return value;
  if (!BACKEND_API_URL) return "";

  const normalizedPath = value.replace(/^\/?backend(?=\/)/, "");
  return `${BACKEND_API_URL}${normalizedPath.startsWith("/") ? "" : "/"}${normalizedPath}`;
}

export function resolveMobileFileUrl(path?: string | null): string {
  const value = path?.trim();
  if (!value) return "";
  if (/^https?:\/\//i.test(value)) return value;
  if (!MOBILE_API_URL) return "";

  const normalizedPath = value.replace(/^\/?mobile(?=\/)/, "");
  return `${MOBILE_API_URL}${normalizedPath.startsWith("/") ? "" : "/"}${normalizedPath}`;
}

function getApiBaseUrl(path: string): string {
  const isMobileFeature = /^\/api\/mobile\/v1\/(attendance|profile|auth)(?:\/|\?|$)/.test(path);
  const baseUrl = isMobileFeature ? MOBILE_API_URL : BACKEND_API_URL;

  if (!baseUrl) {
    const variable = isMobileFeature ? "EXPO_PUBLIC_API_MOBILE_URL" : "EXPO_PUBLIC_API_BACKEND_URL";
    throw new Error(`${variable} is not configured.`);
  }

  return baseUrl;
}

export class ApiError extends Error {
  status: number;
  data: unknown;

  constructor(status: number, message: string, data?: unknown) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.data = data;
  }
}

export function isModuleAccessDeniedError(error: unknown): boolean {
  if (!(error instanceof ApiError) || error.status !== 403) return false;
  if (/MODULE_ACCESS_DENIED/i.test(error.message)) return true;

  if (
    error.data &&
    typeof error.data === "object" &&
    "message" in error.data &&
    typeof (error.data as { message?: unknown }).message === "string" &&
    /MODULE_ACCESS_DENIED/i.test((error.data as { message: string }).message)
  ) {
    return true;
  }

  return false;
}

export function formatReadableErrorReason(
  error: unknown,
  fallback = "Please try again later.",
): string {
  if (isModuleAccessDeniedError(error)) {
    return "This module is not enabled for your account.";
  }

  if (error instanceof RequestTimeoutError) {
    return "The request timed out. Please check your internet connection and try again.";
  }

  if (error instanceof RequestCancelledError) {
    return "The request was cancelled.";
  }

  if (error instanceof ApiError) {
    if (error.status === 401) {
      return "Your session expired. Please sign in again.";
    }
    if (error.status === 403) {
      return error.message.trim() || "You do not have permission to access this data.";
    }
    if (error.status >= 500) {
      return "The server could not load this information right now. Please try again later.";
    }
    return error.message.trim() || fallback;
  }

  if (error instanceof Error) {
    if (
      /network request failed|failed to fetch|network error|timed out|aborted/i.test(error.message)
    ) {
      return "Please check your internet connection and try again.";
    }
    return error.message.trim() || fallback;
  }

  return fallback;
}

function getApiMessage(data: unknown, fallback: string) {
  if (typeof data === "object" && data !== null && "message" in data) {
    const message = (data as { message?: unknown }).message;

    if (Array.isArray(message)) {
      return message.filter(Boolean).join(", ").trim() || fallback;
    }

    if (typeof message === "string" && message.trim()) {
      return message;
    }
  }

  return fallback;
}

export type RequestOptions = RequestInit & {
  token?: string | null;
  skipAuth?: boolean;
  timeoutMs?: number;
};

type MobileAuthHandlers = {
  getAccessToken: () => string | null;
  refresh: () => Promise<string>;
  onSessionExpired: () => Promise<void>;
};

let mobileAuthHandlers: MobileAuthHandlers | null = null;
let refreshPromise: Promise<string> | null = null;

export function configureMobileAuth(handlers: MobileAuthHandlers | null) {
  mobileAuthHandlers = handlers;

  if (!handlers) {
    refreshPromise = null;
  }
}

function getOrStartSharedRefresh(handlers: MobileAuthHandlers): Promise<string> {
  if (!refreshPromise) {
    const refreshDeadline = createRequestDeadline(API_TIMEOUT_DEFAULTS.authMs);

    let rawRefreshPromise: Promise<string>;
    try {
      rawRefreshPromise = Promise.resolve(handlers.refresh());
    } catch (syncError) {
      rawRefreshPromise = Promise.reject(syncError);
    }

    // Observe late rejection if the shared deadline times out before handlers.refresh() settles.
    rawRefreshPromise.catch(() => undefined);

    const pendingRefresh = refreshDeadline
      .raceWithAbort(rawRefreshPromise)
      .catch(async (error: unknown) => {
        if (error instanceof ApiError && error.status === 401) {
          let expiredPromise: Promise<void>;
          try {
            expiredPromise = Promise.resolve(handlers.onSessionExpired());
          } catch (syncExpiredError) {
            expiredPromise = Promise.reject(syncExpiredError);
          }

          expiredPromise.catch(() => undefined);

          try {
            await refreshDeadline.raceWithAbort(expiredPromise);
          } catch {
            // Preserve the original ApiError(401) even if onSessionExpired fails or stalls.
          }
        }

        throw error;
      })
      .finally(() => {
        refreshDeadline.dispose();
        if (refreshPromise === pendingRefresh) {
          refreshPromise = null;
        }
      });

    // Prevent UnhandledPromiseRejection if all waiters abort before a late failure settles.
    pendingRefresh.catch(() => undefined);
    refreshPromise = pendingRefresh;
  }

  return refreshPromise;
}

async function refreshAfterUnauthorized(
  failedToken: string,
  deadline?: RequestDeadline,
): Promise<string | null> {
  deadline?.throwIfAborted();

  const handlers = mobileAuthHandlers;
  if (!handlers) return null;

  const latestToken = handlers.getAccessToken();

  if (latestToken && latestToken !== failedToken) {
    return latestToken;
  }

  const sharedRefresh = getOrStartSharedRefresh(handlers);
  const newToken = deadline ? await deadline.raceWithAbort(sharedRefresh) : await sharedRefresh;
  deadline?.throwIfAborted();

  return newToken;
}

export function getMobileNotificationsSocketConfig(): {
  serverUrl: string;
  path: string;
} {
  if (!MOBILE_API_URL) {
    throw new Error("EXPO_PUBLIC_API_MOBILE_URL is not configured.");
  }

  const parsed = new URL(MOBILE_API_URL);
  const basePath = parsed.pathname.replace(/\/+$/, "");

  return {
    serverUrl: parsed.origin,
    path: `${basePath}/api/mobile/v1/notifications/socket.io`,
  };
}

export async function renewMobileAccessToken(
  failedToken?: string | null,
  options?: {
    signal?: AbortSignal;
    timeoutMs?: number;
  },
): Promise<string | null> {
  const deadline = createRequestDeadline(
    options?.timeoutMs ?? API_TIMEOUT_DEFAULTS.authMs,
    options?.signal,
  );

  try {
    deadline.throwIfAborted();
    if (!mobileAuthHandlers) return null;

    const latestToken = mobileAuthHandlers.getAccessToken();
    if (latestToken && failedToken && latestToken !== failedToken) {
      return latestToken;
    }

    return await refreshAfterUnauthorized(failedToken ?? latestToken ?? "", deadline);
  } finally {
    deadline.dispose();
  }
}

export async function apiRequest<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const { token, headers, skipAuth, timeoutMs, signal: externalSignal, ...rest } = options;
  const deadline = createRequestDeadline(
    timeoutMs ?? API_TIMEOUT_DEFAULTS.jsonMs,
    externalSignal ?? undefined,
  );

  try {
    deadline.throwIfAborted();

    const baseUrl = getApiBaseUrl(path);
    const currentToken = skipAuth
      ? null
      : mobileAuthHandlers
        ? mobileAuthHandlers.getAccessToken()
        : (token ?? null);

    const buildHeaders = (authToken: string | null) => {
      const requestHeaders = new Headers(headers);

      requestHeaders.set("Accept", "application/json");

      if (!(rest.body instanceof FormData)) {
        requestHeaders.set("Content-Type", "application/json");
      }

      if (authToken) {
        requestHeaders.set("Authorization", `Bearer ${authToken}`);
      }

      return requestHeaders;
    };

    const sendRequest = (authToken: string | null) =>
      executeFetchText(
        `${baseUrl}${path}`,
        {
          ...rest,
          headers: buildHeaders(authToken),
        },
        deadline,
      );

    let response = await sendRequest(currentToken);

    if (response.status === 401 && currentToken && !skipAuth) {
      deadline.throwIfAborted();
      const newToken = await refreshAfterUnauthorized(currentToken, deadline);
      deadline.throwIfAborted();

      if (newToken && newToken !== currentToken) {
        response = await sendRequest(newToken);
      }
    }

    deadline.throwIfAborted();

    const contentType = response.headers.get("content-type")?.toLowerCase() ?? "";
    const body = response.bodyText;
    let data: unknown = body || null;

    if (body && (contentType.includes("application/json") || contentType.includes("+json"))) {
      try {
        data = JSON.parse(body);
      } catch {
        if (response.ok) {
          throw new ApiError(502, "The API returned invalid JSON.");
        }
      }
    } else if (response.ok && contentType.includes("text/html")) {
      throw new ApiError(502, "The API returned a web page instead of data.");
    }

    deadline.throwIfAborted();

    if (!response.ok) {
      throw new ApiError(
        response.status,
        getApiMessage(data, `Request failed with status ${response.status}.`),
        data,
      );
    }

    return data as T;
  } finally {
    deadline.dispose();
  }
}

export async function apiUploadFile<T>(
  path: string,
  fileUri: string,
  options: {
    token: string | null;
    mimeType?: string;
    fieldName?: string;
    fileName?: string;
    signal?: AbortSignal;
    timeoutMs?: number;
  },
): Promise<T> {
  const deadline = createRequestDeadline(
    options.timeoutMs ?? API_TIMEOUT_DEFAULTS.uploadMs,
    options.signal,
  );

  try {
    deadline.throwIfAborted();

    const currentToken = mobileAuthHandlers ? mobileAuthHandlers.getAccessToken() : options.token;

    if (!currentToken) {
      throw new Error("Please sign in to upload this file.");
    }

    const requestPath = path.startsWith("/") ? path : `/${path}`;
    const url = `${getApiBaseUrl(requestPath)}${requestPath}`;

    const fileName = (options.fileName || fileUri.split("/").pop() || "attachment").replace(
      /[<>:"/\\|?*\u0000-\u001F]/g,
      "_",
    );

    const fieldName = options.fieldName ?? "file";

    const sendUpload = async (authToken: string) => {
      deadline.throwIfAborted();

      const headers = {
        Accept: "application/json",
        Authorization: `Bearer ${authToken}`,
      };

      let status: number;
      let body: string;

      if (Platform.OS === "web") {
        let fileResponse: Response;
        try {
          fileResponse = await deadline.raceWithAbort(fetch(fileUri, { signal: deadline.signal }));
        } catch (error) {
          deadline.throwIfAborted(error);
          throw error;
        }

        if (!fileResponse.ok) {
          throw new Error("Unable to read the selected file.");
        }

        let fileBlob: Blob;
        try {
          fileBlob = await deadline.raceWithAbort(fileResponse.blob());
        } catch (error) {
          deadline.throwIfAborted(error);
          throw error;
        }

        deadline.throwIfAborted();

        const formData = new FormData();
        formData.append(fieldName, fileBlob, fileName);

        const response = await executeFetchText(
          url,
          { method: "POST", headers, body: formData },
          deadline,
        );
        status = response.status;
        body = response.bodyText;
      } else {
        const uploadTask = FileSystem.createUploadTask(url, fileUri, {
          httpMethod: "POST",
          uploadType: FileSystem.FileSystemUploadType.MULTIPART,
          fieldName,
          mimeType: options.mimeType,
          headers,
        });

        let cancelRequested = false;
        const onAbort = () => {
          if (cancelRequested) return;
          cancelRequested = true;
          void uploadTask.cancelAsync().catch(() => undefined);
        };

        deadline.signal.addEventListener("abort", onAbort, { once: true });

        let response: FileSystem.FileSystemUploadResult | undefined | null;
        try {
          const uploadPromise = uploadTask.uploadAsync();
          // Ensure late native rejection after caller abort/timeout never leaks unhandled.
          uploadPromise.catch(() => undefined);

          if (deadline.signal.aborted) {
            onAbort();
            deadline.throwIfAborted();
          }

          response = await deadline.raceWithAbort(uploadPromise);
          deadline.throwIfAborted();
        } finally {
          deadline.signal.removeEventListener("abort", onAbort);
        }

        if (!response) {
          deadline.throwIfAborted();
          throw new RequestCancelledError("The file upload was cancelled.");
        }

        status = response.status;
        body = response.body;
      }

      deadline.throwIfAborted();

      let data: unknown = body || null;
      if (body) {
        try {
          data = JSON.parse(body);
        } catch {
          data = body;
        }
      }

      return { status, data };
    };

    let result = await sendUpload(currentToken);

    if (result.status === 401) {
      deadline.throwIfAborted();
      const refreshedToken = await refreshAfterUnauthorized(currentToken, deadline);
      deadline.throwIfAborted();

      if (refreshedToken && refreshedToken !== currentToken) {
        result = await sendUpload(refreshedToken);
      }
    }

    deadline.throwIfAborted();

    if (result.status < 200 || result.status >= 300) {
      throw new ApiError(
        result.status,
        getApiMessage(result.data, `Upload failed: ${result.status}`),
        result.data,
      );
    }

    return result.data as T;
  } finally {
    deadline.dispose();
  }
}

async function downloadWithAuthInternal(
  url: string,
  destinationUri: string,
  token: string | null,
  accept: string,
  options: { noStore?: boolean } | undefined,
  deadline: RequestDeadline,
) {
  deadline.throwIfAborted();

  let isApiRequest = false;

  try {
    isApiRequest =
      Boolean(BACKEND_API_URL) && new URL(url).origin === new URL(BACKEND_API_URL).origin;
  } catch {
    isApiRequest = false;
  }

  const currentToken = isApiRequest
    ? mobileAuthHandlers
      ? mobileAuthHandlers.getAccessToken()
      : token
    : null;

  if (isApiRequest && !currentToken) {
    throw new Error("Please sign in to download this file.");
  }

  const sendDownload = async (authToken: string | null) => {
    deadline.throwIfAborted();

    const operationUri = await allocateOperationOwnedUri(destinationUri, deadline);
    let downloadTask: FileSystem.DownloadResumable | null = null;
    let cancelRequested = false;

    const onAbort = () => {
      if (cancelRequested) return;
      cancelRequested = true;
      void downloadTask?.cancelAsync().catch(() => undefined);
    };

    try {
      downloadTask = FileSystem.createDownloadResumable(url, operationUri, {
        headers: {
          Accept: accept,
          ...(options?.noStore ? { "Cache-Control": "no-store", Pragma: "no-cache" } : {}),
          ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
        },
      });

      deadline.signal.addEventListener("abort", onAbort, { once: true });

      const downloadPromise = downloadTask.downloadAsync();
      // Clean up the operation-owned file if a late native completion settles after timeout/cancellation.
      void downloadPromise
        .then((lateResult) => {
          if (deadline.signal.aborted) {
            scheduleBestEffortDelete(operationUri);
            if (lateResult?.uri && lateResult.uri !== operationUri) {
              scheduleBestEffortDelete(lateResult.uri);
            }
          }
        })
        .catch(() => undefined);

      if (deadline.signal.aborted) {
        onAbort();
        deadline.throwIfAborted();
      }

      const result = await deadline.raceWithAbort(downloadPromise);
      deadline.throwIfAborted();

      if (!result) {
        scheduleBestEffortDelete(operationUri);
        throw new RequestCancelledError("The file download was cancelled.");
      }

      return result;
    } catch (error) {
      if (deadline.signal.aborted) {
        scheduleBestEffortDelete(operationUri);
      } else {
        await deleteWithDeadline(operationUri, deadline);
      }
      throw error;
    } finally {
      deadline.signal.removeEventListener("abort", onAbort);
      reservedOperationUris.delete(operationUri);
    }
  };

  let result = await sendDownload(currentToken);

  if (result.status === 401 && currentToken) {
    const firstAttemptUri = result.uri;
    let refreshedToken: string | null = null;

    try {
      deadline.throwIfAborted();
      refreshedToken = await refreshAfterUnauthorized(currentToken, deadline);
      deadline.throwIfAborted();
    } catch (refreshError) {
      scheduleBestEffortDelete(firstAttemptUri);
      throw refreshError;
    }

    if (refreshedToken && refreshedToken !== currentToken) {
      await deleteWithDeadline(firstAttemptUri, deadline);
      result = await sendDownload(refreshedToken);
    } else {
      // Keep the 401 response file intact when no retry runs so callers can inspect or clean it up.
      return result;
    }
  }

  deadline.throwIfAborted();
  return result;
}

export async function apiDownloadWithAuth(
  url: string,
  destinationUri: string,
  token: string | null,
  accept = "*/*",
  options?: {
    noStore?: boolean;
    signal?: AbortSignal;
    timeoutMs?: number;
  },
) {
  const deadline = createRequestDeadline(
    options?.timeoutMs ?? API_TIMEOUT_DEFAULTS.downloadMs,
    options?.signal,
  );

  try {
    return await downloadWithAuthInternal(url, destinationUri, token, accept, options, deadline);
  } finally {
    deadline.dispose();
  }
}

export async function apiDownloadFile(
  path: string,
  filename: string,
  token: string | null,
  options?: {
    signal?: AbortSignal;
    timeoutMs?: number;
  },
): Promise<string> {
  const deadline = createRequestDeadline(
    options?.timeoutMs ?? API_TIMEOUT_DEFAULTS.downloadMs,
    options?.signal,
  );

  try {
    deadline.throwIfAborted();

    const requestPath = path.startsWith("/") ? path : `/${path}`;
    const baseUrl = BACKEND_API_URL;
    if (!baseUrl) {
      throw new Error("EXPO_PUBLIC_API_BACKEND_URL is not configured.");
    }

    if (!token) {
      throw new Error("Please sign in to download your payslip.");
    }

    const directory = FileSystem.cacheDirectory;

    if (!directory) {
      throw new Error("The app's local file directory is unavailable.");
    }

    const safeFilename = filename.replace(/[^a-zA-Z0-9._-]/g, "-") || "download.pdf";

    const destinationUri = `${directory}${safeFilename}`;
    const result = await downloadWithAuthInternal(
      `${baseUrl}${requestPath}`,
      destinationUri,
      token,
      "application/pdf",
      undefined,
      deadline,
    );

    const removeDownloadedFile = async () => {
      await deleteWithDeadline(result.uri, deadline);
    };

    if (deadline.signal.aborted) {
      scheduleBestEffortDelete(result.uri);
      deadline.throwIfAborted();
    }

    if (result.status < 200 || result.status >= 300) {
      let data: unknown = null;

      try {
        const body = await deadline.raceWithAbort(FileSystem.readAsStringAsync(result.uri));

        try {
          data = JSON.parse(body);
        } catch {
          data = body;
        }
      } catch (error) {
        if (deadline.signal.aborted) {
          scheduleBestEffortDelete(result.uri);
          deadline.throwIfAborted(error);
        }
        // Preserve the HTTP status even when the error body cannot be read.
      }

      await removeDownloadedFile();
      deadline.throwIfAborted();

      throw new ApiError(
        result.status,
        getApiMessage(data, `PDF download failed with status ${result.status}.`),
        data,
      );
    }

    const responseContentType =
      result.mimeType ||
      Object.entries(result.headers).find(([key]) => key.toLowerCase() === "content-type")?.[1] ||
      "";

    if (responseContentType && !responseContentType.toLowerCase().includes("application/pdf")) {
      await removeDownloadedFile();
      deadline.throwIfAborted();

      throw new ApiError(502, "The server did not return a valid PDF document.");
    }

    deadline.throwIfAborted();

    return result.uri;
  } finally {
    deadline.dispose();
  }
}
