import { useMutation, useQuery, useQueryClient, type InfiniteData, type QueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AppState } from "react-native";

import type { CursorPage } from "../api/cursorPage";
import {
  getMyTaskReportDetail,
  getMyTaskReports,
  getTaskCommunicationStatus,
  submitTaskReport,
} from "../api/taskReports";
import {
  formatSuspensionCountdown,
  getSuspensionRemainingMs,
  isModeratedTaskChatMessage,
  parseTaskCommunicationStatus,
  sanitizeTaskChatMessage,
  type AnchoredTaskCommunicationStatus,
  type TaskCommunicationStatus,
  type TaskReportSubmissionInput,
  type TaskReportSummary,
  type TaskReportTarget,
} from "../api/taskReportsLogic";
import type { TaskChatMessage } from "../api/tasks";
import { useAuth } from "../auth/AuthProvider";
import { getMonotonicTimeMs } from "../location/monotonicClock";
import { useScreenActive } from "./useScreenActive";

export function taskCommunicationStatusKey(
  taskId: number | null | undefined,
  userId?: number | null,
  employeeId?: number | null,
  companyId?: number | null,
) {
  return ["task-communication-status", taskId, userId, employeeId, companyId] as const;
}

export function myTaskReportsKey(
  userId?: number | null,
  employeeId?: number | null,
  companyId?: number | null,
) {
  return ["my-task-reports", userId, employeeId, companyId] as const;
}

export function useTaskCommunicationStatus(
  taskId: number | null,
  initialCommunicationStatus?: TaskCommunicationStatus | null,
) {
  const { user, accessToken } = useAuth();
  const isScreenActive = useScreenActive();
  const queryClient = useQueryClient();
  const userId = user?.id ?? null;
  const employeeId = user?.employee?.id ?? null;
  const companyId = user?.companyID ?? null;

  const queryKey = useMemo(
    () => taskCommunicationStatusKey(taskId, userId, employeeId, companyId),
    [taskId, userId, employeeId, companyId],
  );

  const enabled = Boolean(
    isScreenActive &&
      taskId != null &&
      Number.isSafeInteger(taskId) &&
      taskId > 0 &&
      user &&
      employeeId &&
      accessToken,
  );

  const query = useQuery<AnchoredTaskCommunicationStatus>({
    queryKey,
    enabled,
    queryFn: ({ signal }) => {
      if (!taskId || !accessToken) {
        throw new Error("Missing task or session.");
      }
      return getTaskCommunicationStatus(taskId, accessToken, signal);
    },
    staleTime: 0,
    refetchOnMount: "always",
    retry: 1,
  });

  // Sync communicationStatus returned inside GET /task-projects/{taskId} into the same scoped cache.
  const lastSeededRef = useRef<string | null>(null);
  useEffect(() => {
    if (!taskId || !initialCommunicationStatus) return;
    const signature = JSON.stringify([
      taskId,
      initialCommunicationStatus.serverTime,
      initialCommunicationStatus.isSuspended,
      initialCommunicationStatus.canSendMessage,
      initialCommunicationStatus.canUploadAttachment,
      initialCommunicationStatus.suspension?.expiresAt ?? null,
      initialCommunicationStatus.suspension?.remainingSeconds ?? null,
    ]);
    if (lastSeededRef.current === signature) return;
    lastSeededRef.current = signature;

    const anchored = parseTaskCommunicationStatus(
      initialCommunicationStatus,
      taskId,
      getMonotonicTimeMs(),
    );
    if (anchored) {
      queryClient.setQueryData(queryKey, anchored);
    }
  }, [initialCommunicationStatus, queryClient, queryKey, taskId]);

  const anchored = query.data ?? null;
  const isSuspended = anchored?.status.isSuspended === true;

  const [tickNowMs, setTickNowMs] = useState(() => getMonotonicTimeMs());
  const expiryRefreshStateRef = useRef<{ signature: string | null; attempts: number }>({
    signature: null,
    attempts: 0,
  });

  const refreshCommunicationStatus = useCallback(async () => {
    if (!enabled) return null;
    try {
      const result = await query.refetch({ cancelRefetch: false });
      return result.data ?? null;
    } catch {
      return null;
    }
  }, [enabled, query]);

  // Refresh permissions whenever app returns to foreground.
  useEffect(() => {
    if (!enabled) return;
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active") {
        setTickNowMs(getMonotonicTimeMs());
        void refreshCommunicationStatus();
      }
    });
    return () => subscription.remove();
  }, [enabled, refreshCommunicationStatus]);

  // Tick monotonic countdown while suspended and trigger server verification at zero.
  useEffect(() => {
    if (!enabled || !isSuspended || !anchored) {
      expiryRefreshStateRef.current = { signature: null, attempts: 0 };
      return;
    }

    const signature = `${anchored.status.taskId}:${anchored.status.serverTime}:${anchored.status.suspension?.expiresAt ?? ""}`;
    if (expiryRefreshStateRef.current.signature !== signature) {
      expiryRefreshStateRef.current = { signature, attempts: 0 };
    }

    setTickNowMs(getMonotonicTimeMs());

    const interval = setInterval(() => {
      const nowMs = getMonotonicTimeMs();
      setTickNowMs(nowMs);

      const remaining = getSuspensionRemainingMs(anchored, nowMs);
      if (
        remaining <= 0 &&
        !query.isFetching &&
        expiryRefreshStateRef.current.attempts < 5
      ) {
        expiryRefreshStateRef.current.attempts += 1;
        void refreshCommunicationStatus();
      }
    }, 1000);

    return () => clearInterval(interval);
  }, [anchored, enabled, isSuspended, query.isFetching, refreshCommunicationStatus]);

  const remainingMs = getSuspensionRemainingMs(anchored, tickNowMs);
  const remainingSeconds = Math.max(0, Math.ceil(remainingMs / 1000));
  const formattedCountdown = formatSuspensionCountdown(remainingMs);
  const isVerifyingRecovery = Boolean(isSuspended && remainingMs <= 0);

  const canSendMessage = isSuspended
    ? false
    : anchored
      ? anchored.status.canSendMessage
      : true;
  const canUploadAttachment = isSuspended
    ? false
    : anchored
      ? anchored.status.canUploadAttachment
      : true;

  return {
    anchored,
    status: anchored?.status ?? null,
    isSuspended,
    canSendMessage,
    canUploadAttachment,
    remainingMs,
    remainingSeconds,
    formattedCountdown,
    isVerifyingRecovery,
    isLoading: query.isLoading,
    isFetching: query.isFetching,
    isError: query.isError,
    refreshCommunicationStatus,
  };
}

export function useMyTaskReports() {
  const { user, accessToken } = useAuth();
  const isScreenActive = useScreenActive();
  const key = myTaskReportsKey(user?.id, user?.employee?.id, user?.companyID);

  return useQuery<TaskReportSummary[]>({
    queryKey: key,
    enabled: Boolean(isScreenActive && user?.employee?.id && accessToken),
    queryFn: ({ signal }) => {
      if (!accessToken) throw new Error("Please sign in to view your task reports.");
      return getMyTaskReports(accessToken, signal);
    },
    staleTime: 15_000,
    refetchOnMount: "always",
  });
}

export function useMyTaskReportDetail(reportId: number | undefined) {
  const { user, accessToken } = useAuth();
  const isScreenActive = useScreenActive();
  const key = [...myTaskReportsKey(user?.id, user?.employee?.id, user?.companyID), "detail", reportId] as const;

  return useQuery<TaskReportSummary>({
    queryKey: key,
    enabled: Boolean(
      isScreenActive &&
        user?.employee?.id &&
        accessToken &&
        reportId != null &&
        Number.isSafeInteger(reportId) &&
        reportId > 0,
    ),
    queryFn: ({ signal }) => {
      if (!accessToken || !reportId) {
        throw new Error("Unable to load task report details.");
      }
      return getMyTaskReportDetail(reportId, accessToken, signal);
    },
    staleTime: 15_000,
    refetchOnMount: "always",
  });
}

export function useSubmitTaskReport() {
  const { user, accessToken } = useAuth();
  const queryClient = useQueryClient();

  return useMutation({
    networkMode: "always",
    mutationFn: async ({
      target,
      input,
    }: {
      target: TaskReportTarget;
      input: TaskReportSubmissionInput;
    }) => {
      if (!accessToken || !user?.employee?.id) {
        throw new Error("Please sign in to submit a report.");
      }
      return submitTaskReport(target, input, accessToken);
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({
        queryKey: myTaskReportsKey(user?.id, user?.employee?.id, user?.companyID),
      });
    },
  });
}

export function scrubModeratedMessagesFromCache(
  queryClient: QueryClient,
  taskId: number | string,
  messages: TaskChatMessage[],
) {
  const moderatedMap = new Map<number, TaskChatMessage>();
  for (const msg of messages) {
    if (isModeratedTaskChatMessage(msg)) {
      moderatedMap.set(msg.id, sanitizeTaskChatMessage(msg));
    }
  }
  if (moderatedMap.size === 0) return false;

  queryClient.setQueriesData<CursorPage<TaskChatMessage>>(
    { queryKey: ["task-chats", taskId] },
    (old) => {
      if (!old?.items) return old;
      let changed = false;
      const items = old.items.map((item) => {
        const replacement = moderatedMap.get(item.id);
        if (!replacement) return item;
        changed = true;
        return replacement;
      });
      return changed ? { ...old, items } : old;
    },
  );

  queryClient.setQueriesData<InfiniteData<CursorPage<TaskChatMessage>>>(
    { queryKey: ["task-chat-history", taskId] },
    (old) => {
      if (!old?.pages) return old;
      let changed = false;
      const pages = old.pages.map((page) => ({
        ...page,
        items: page.items.map((item) => {
          const replacement = moderatedMap.get(item.id);
          if (!replacement) return item;
          changed = true;
          return replacement;
        }),
      }));
      return changed ? { ...old, pages } : old;
    },
  );

  return true;
}
