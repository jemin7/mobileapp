import { Platform } from "react-native";

import { ApiError, apiRequest, RequestCancelledError, RequestTimeoutError } from "./client";
import {
  ActiveDeletionRequestExistsError,
  DeletionSubmissionUnconfirmedError,
  findActiveDeletionRequest,
  formatDeletionHttpStatusError,
  normalizePaginatedDeletionResponse,
  normalizeSingleDeletionResponse,
  resolveDeletionPlatform as resolveDeletionPlatformFromOs,
  type CreateDeletionRequestDto,
  type CreateDeletionRequestResponse,
  type DeletionRequestPlatform,
  type DeletionRequestRecord,
  type PaginatedDeletionRequestsResponse,
} from "./accountDeletionRequestsLogic";

export * from "./accountDeletionRequestsLogic";

const BASE_PATH = "/account-deletion-requests";
const CREATE_TIMEOUT_MS = 20_000;

export function resolveDeletionPlatform(os: string = Platform.OS): DeletionRequestPlatform | null {
  return resolveDeletionPlatformFromOs(os);
}

export function formatDeletionRequestError(error: unknown): string {
  if (
    error instanceof ActiveDeletionRequestExistsError ||
    error instanceof DeletionSubmissionUnconfirmedError
  ) {
    return error.message;
  }

  if (error instanceof ApiError) {
    return formatDeletionHttpStatusError(error.status, error.message);
  }

  if (error instanceof Error) {
    if (
      error.name === "AbortError" ||
      error instanceof RequestTimeoutError ||
      error instanceof RequestCancelledError
    ) {
      return "The request timed out. Please check your connection and try again.";
    }
    if (/network request failed|failed to fetch|offline|internet/i.test(error.message)) {
      return "Unable to connect. Check your internet connection and try again.";
    }
    if (error.message?.trim()) {
      return error.message.trim();
    }
  }

  return "Something went wrong. Please try again.";
}

export async function createDeletionRequest(
  payload: CreateDeletionRequestDto,
  token: string | null,
): Promise<CreateDeletionRequestResponse> {
  if (!token) {
    throw new Error("Please sign in to submit an account deletion request.");
  }

  // Enforce one active request at a time before issuing POST.
  try {
    const existing = await getMyDeletionRequests(token, 1, 20);
    const active = findActiveDeletionRequest(existing.items);
    if (active) {
      throw new ActiveDeletionRequestExistsError(active);
    }
  } catch (precheckError) {
    if (precheckError instanceof ActiveDeletionRequestExistsError) {
      throw precheckError;
    }
    if (precheckError instanceof ApiError && precheckError.status === 401) {
      throw precheckError;
    }
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), CREATE_TIMEOUT_MS);

  try {
    const raw = await apiRequest<unknown>(BASE_PATH, {
      method: "POST",
      token,
      signal: controller.signal,
      body: JSON.stringify(payload),
    });

    const normalized = normalizeSingleDeletionResponse(raw);

    if (__DEV__) {
      console.info(
        "[ACCOUNT_DELETION] POST /account-deletion-requests success",
        JSON.stringify({
          id: normalized.data.id,
          requestNumber: normalized.data.requestNumber,
          status: normalized.data.status,
          emailStatus: normalized.data.emailStatus ?? null,
        }),
      );
    }

    return normalized;
  } catch (error) {
    if (error instanceof ActiveDeletionRequestExistsError) {
      throw error;
    }

    if (__DEV__) {
      console.warn(
        "[ACCOUNT_DELETION] POST /account-deletion-requests failed",
        error instanceof ApiError ? `status=${error.status}` : "status=network/timeout",
      );
    }

    // Never auto-retry destructive-intent POSTs; for client errors, surface directly.
    if (
      error instanceof ApiError &&
      error.status >= 400 &&
      error.status < 500 &&
      error.status !== 408
    ) {
      throw error;
    }

    // On timeout / ambiguous 5xx / connection drop, inspect recent requests first to avoid duplicate creation.
    try {
      const recent = await getMyDeletionRequests(token, 1, 5);
      const twoMinutesAgo = Date.now() - 2 * 60_000;
      const recorded = recent.items.find((item) => {
        const createdMs = new Date(item.createdAt).getTime();
        const isRecent = Number.isFinite(createdMs) && createdMs >= twoMinutesAgo;
        return (
          isRecent &&
          item.status === "PENDING" &&
          item.deletionRequestType === payload.deletionRequestType
        );
      });

      if (recorded) {
        return {
          success: true,
          message:
            "Your account and personal data deletion request has been submitted successfully.",
          data: recorded,
        };
      }
    } catch {
      // Fall through to unconfirmed guidance so the user checks My Requests before retrying.
    }

    throw new DeletionSubmissionUnconfirmedError();
  } finally {
    clearTimeout(timeout);
  }
}

export async function getMyDeletionRequests(
  token: string | null,
  page = 1,
  limit = 20,
  signal?: AbortSignal,
): Promise<PaginatedDeletionRequestsResponse> {
  if (!token) {
    throw new Error("Please sign in to view your deletion requests.");
  }

  const raw = await apiRequest<unknown>(
    `${BASE_PATH}/me?page=${encodeURIComponent(String(page))}&limit=${encodeURIComponent(String(limit))}`,
    {
      method: "GET",
      token,
      signal,
    },
  );

  const normalized = normalizePaginatedDeletionResponse(raw, page, limit);

  if (__DEV__) {
    console.info(
      "[ACCOUNT_DELETION] GET /account-deletion-requests/me",
      JSON.stringify({
        page: normalized.page,
        limit: normalized.limit,
        total: normalized.total,
        count: normalized.items.length,
        hasNextPage: normalized.hasNextPage,
      }),
    );
  }

  return normalized;
}

export async function getDeletionRequestById(
  id: number,
  token: string | null,
  signal?: AbortSignal,
): Promise<DeletionRequestRecord> {
  if (!token) {
    throw new Error("Please sign in to view this deletion request.");
  }
  if (!Number.isSafeInteger(id) || id < 1) {
    throw new Error("Invalid deletion request ID.");
  }

  const raw = await apiRequest<unknown>(`${BASE_PATH}/${id}`, {
    method: "GET",
    token,
    signal,
  });

  const normalized = normalizeSingleDeletionResponse(raw);

  if (__DEV__) {
    console.info(
      `[ACCOUNT_DELETION] GET /account-deletion-requests/${id}`,
      JSON.stringify({
        id: normalized.data.id,
        requestNumber: normalized.data.requestNumber,
        status: normalized.data.status,
      }),
    );
  }

  return normalized.data;
}

export async function cancelDeletionRequest(
  id: number,
  token: string | null,
): Promise<{ success: boolean; message: string; data: DeletionRequestRecord }> {
  if (!token) {
    throw new Error("Please sign in to cancel this deletion request.");
  }
  if (!Number.isSafeInteger(id) || id < 1) {
    throw new Error("Invalid deletion request ID.");
  }

  const raw = await apiRequest<unknown>(`${BASE_PATH}/${id}/cancel`, {
    method: "PATCH",
    token,
  });

  const normalized = normalizeSingleDeletionResponse(raw);

  if (__DEV__) {
    console.info(
      `[ACCOUNT_DELETION] PATCH /account-deletion-requests/${id}/cancel`,
      JSON.stringify({
        id: normalized.data.id,
        requestNumber: normalized.data.requestNumber,
        status: normalized.data.status,
      }),
    );
  }

  return normalized;
}
