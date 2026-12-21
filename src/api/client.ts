import { Platform } from "react-native";
import * as FileSystem from "expo-file-system/legacy";
export const MOBILE_API_URL = (process.env.EXPO_PUBLIC_API_MOBILE_URL ?? "").replace(/\/+$/, "");
export const BACKEND_API_URL = (process.env.EXPO_PUBLIC_API_BACKEND_URL ?? "").replace(/\/+$/, "");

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
    const variable = isMobileFeature
      ? "EXPO_PUBLIC_API_MOBILE_URL"
      : "EXPO_PUBLIC_API_BACKEND_URL";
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
    if (/network request failed|failed to fetch|network error|timed out|aborted/i.test(error.message)) {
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

type RequestOptions = RequestInit & {
  token?: string | null;
  skipAuth?: boolean;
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

async function refreshAfterUnauthorized(
  failedToken: string,
): Promise<string | null> {
  const handlers = mobileAuthHandlers;
  if (!handlers) return null;

  const latestToken = handlers.getAccessToken();

  if (latestToken && latestToken !== failedToken) {
    return latestToken;
  }

  if (!refreshPromise) {
    refreshPromise = handlers
      .refresh()
      .catch(async (error) => {
        if (error instanceof ApiError && error.status === 401) {
          await handlers.onSessionExpired();
        }

        throw error;
      })
      .finally(() => {
        refreshPromise = null;
      });
  }

  return refreshPromise;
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
): Promise<string | null> {
  if (!mobileAuthHandlers) return null;

  const latestToken = mobileAuthHandlers.getAccessToken();
  if (latestToken && failedToken && latestToken !== failedToken) {
    return latestToken;
  }

  return refreshAfterUnauthorized(failedToken ?? latestToken ?? "");
}

export async function apiRequest<T>(
  path: string,
  options: RequestOptions = {},
): Promise<T> {
  const baseUrl = getApiBaseUrl(path);
  const { token, headers, skipAuth, ...rest } = options;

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
    fetch(`${baseUrl}${path}`, {
      ...rest,
      headers: buildHeaders(authToken),
    });

  let response = await sendRequest(currentToken);

  if (response.status === 401 && currentToken && !skipAuth) {
    const newToken = await refreshAfterUnauthorized(currentToken);

    if (newToken && newToken !== currentToken) {
      response = await sendRequest(newToken);
    }
  }

  const contentType = response.headers.get("content-type")?.toLowerCase() ?? "";
  const body = await response.text();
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

  if (!response.ok) {
    throw new ApiError(
      response.status,
      getApiMessage(data, `Request failed with status ${response.status}.`),
      data,
    );
  }

  return data as T;
}

export async function apiUploadFile<T>(
  path: string,
  fileUri: string,
  options: {
    token: string | null;
    mimeType?: string;
    fieldName?: string;
    fileName?: string;
  },
): Promise<T> {

  const currentToken = mobileAuthHandlers
    ? mobileAuthHandlers.getAccessToken()
    : options.token;

  if (!currentToken) {
    throw new Error("Please sign in to upload this file.");
  }

  const requestPath = path.startsWith("/") ? path : `/${path}`;
  const url = `${getApiBaseUrl(requestPath)}${requestPath}`;

  const fileName = (
    options.fileName ||
    fileUri.split("/").pop() ||
    "attachment"
  ).replace(/[<>:"/\\|?*\u0000-\u001F]/g, "_");

  const fieldName = options.fieldName ?? "file";

  const sendUpload = async (authToken: string) => {
    const headers = {
      Accept: "application/json",
      Authorization: `Bearer ${authToken}`,
    };

    let status: number;
    let body: string;

    if (Platform.OS === "web") {
      const fileResponse = await fetch(fileUri);
      if (!fileResponse.ok) {
        throw new Error("Unable to read the selected file.");
      }

      const formData = new FormData();
      formData.append(fieldName, await fileResponse.blob(), fileName);
      const response = await fetch(url, { method: "POST", headers, body: formData });
      status = response.status;
      body = await response.text();
    } else {
      const response = await FileSystem.uploadAsync(url, fileUri, {
        httpMethod: "POST",
        uploadType: FileSystem.FileSystemUploadType.MULTIPART,
        fieldName,
        mimeType: options.mimeType,
        headers,
      });
      status = response.status;
      body = response.body;
    }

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
    const refreshedToken = await refreshAfterUnauthorized(currentToken);

    if (refreshedToken && refreshedToken !== currentToken) {
      result = await sendUpload(refreshedToken);
    }
  }

  if (result.status < 200 || result.status >= 300) {
    throw new ApiError(
      result.status,
      getApiMessage(result.data, `Upload failed: ${result.status}`),
      result.data,
    );
  }

  return result.data as T;
}

export async function apiDownloadWithAuth(
  url: string,
  destinationUri: string,
  token: string | null,
  accept = "*/*",
  options?: { noStore?: boolean },
) {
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

  const sendDownload = (authToken: string | null) =>
    FileSystem.downloadAsync(url, destinationUri, {
      headers: {
        Accept: accept,
        ...(options?.noStore
          ? { "Cache-Control": "no-store", Pragma: "no-cache" }
          : {}),
        ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
      },
    });

  let result = await sendDownload(currentToken);

  if (result.status === 401 && currentToken) {
    const refreshedToken = await refreshAfterUnauthorized(currentToken);

    if (refreshedToken && refreshedToken !== currentToken) {
      await FileSystem.deleteAsync(result.uri, {
        idempotent: true,
      }).catch(() => undefined);

      result = await sendDownload(refreshedToken);
    }
  }

  return result;
}

export async function apiDownloadFile(
  path: string,
  filename: string,
  token: string | null,
): Promise<string> {
  const requestPath = path.startsWith("/") ? path : `/${path}`;
  const baseUrl = BACKEND_API_URL;
  if (!baseUrl) {
    throw new Error("EXPO_PUBLIC_API_BACKEND_URL is not configured.");
  };

  if (!token) {
    throw new Error("Please sign in to download your payslip.");
  }


  const directory = FileSystem.cacheDirectory;

  if (!directory) {
    throw new Error("The app's local file directory is unavailable.");
  }

  const safeFilename =
    filename.replace(/[^a-zA-Z0-9._-]/g, "-") || "download.pdf";

  const destinationUri = `${directory}${Date.now()}-${safeFilename}`;
  const result = await apiDownloadWithAuth(
    `${baseUrl}${requestPath}`,
    destinationUri,
    token,
    "application/pdf",
  );

  const removeDownloadedFile = async () => {
    await FileSystem.deleteAsync(result.uri, {
      idempotent: true,
    }).catch(() => undefined);
  };

  if (result.status < 200 || result.status >= 300) {
    let data: unknown = null;

    try {
      const body = await FileSystem.readAsStringAsync(result.uri);

      try {
        data = JSON.parse(body);
      } catch {
        data = body;
      }
    } catch {
      // Preserve the HTTP status even when the error body cannot be read.
    }

    await removeDownloadedFile();

    throw new ApiError(
      result.status,
      getApiMessage(data, `PDF download failed with status ${result.status}.`),
      data,
    );
  }

  const responseContentType =
    result.mimeType ||
    Object.entries(result.headers).find(
      ([key]) => key.toLowerCase() === "content-type",
    )?.[1] ||
    "";

  if (
    responseContentType &&
    !responseContentType.toLowerCase().includes("application/pdf")
  ) {
    await removeDownloadedFile();

    throw new ApiError(502, "The server did not return a valid PDF document.");
  }

  return result.uri;
}
