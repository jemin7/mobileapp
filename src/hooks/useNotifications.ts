import { useQuery } from "@tanstack/react-query";
import { useMemo } from "react";

import {
  getNotificationFeed,
  getNotificationPage,
  getRecentActivity,
  type EmployeeNotification,
  type NotificationFeedResponse,
  type NotificationFeedScope,
  type TeamActivityScope,
} from "../api/notifications";
import { useAuth } from "../auth/AuthProvider";
import {
  getNotificationIdentityKey,
  getNotificationTimeCacheKey,
  parseNotificationTimestampMs,
} from "../utils/notificationTime";
import { useCursorList } from "./useCursorList";

function compareNotifications(
  a: NotificationTimelineItem,
  b: NotificationTimelineItem,
): number {
  const timeDiff =
    parseNotificationTimestampMs(b.at) - parseNotificationTimestampMs(a.at);
  if (timeDiff !== 0) return timeDiff;

  const kindDiff = a.kind.localeCompare(b.kind);
  if (kindDiff !== 0) return kindDiff;

  const aStr = String(a.id);
  const bStr = String(b.id);
  if (/^\d+$/.test(aStr) && /^\d+$/.test(bStr)) {
    const numDiff = Number(bStr) - Number(aStr);
    if (numDiff !== 0) return numDiff;
  }

  const idDiff = bStr.localeCompare(aStr);
  if (idDiff !== 0) return idDiff;

  return (a.subjectEmployeeId ?? 0) - (b.subjectEmployeeId ?? 0);
}

export function useNotifications(scope?: NotificationFeedScope, enabled = true, olderDays = 90) {
  const { user, accessToken } = useAuth();

  return useQuery({
    queryKey: ["notifications", "feed", scope ?? "default", user?.id, olderDays],
    queryFn: () => {
      if (!accessToken) {
        throw new Error("Please sign in to load notifications.");
      }

      return getNotificationFeed(accessToken, scope, olderDays);
    },
    enabled: Boolean(enabled && user && accessToken),
    staleTime: 30 * 1000,
    retry: 1,
  });
}

export type NotificationTimelineItem = EmployeeNotification & {
  sourceScope: NotificationFeedScope;
};

export function notificationTimelineKey(companyId: number | null | undefined, userId: number | undefined) {
  return ["notifications", "feed", "paged", companyId, userId] as const;
}

export function useNotificationTimeline(
  scope?: NotificationFeedScope,
  includeTeam = false,
  enabled = true,
) {
  const { user, accessToken } = useAuth();
  const timeCacheKey = getNotificationTimeCacheKey(user?.companyID, user?.id);
  const feed = useCursorList(
    notificationTimelineKey(user?.companyID, user?.id),
    Boolean(enabled && user && accessToken),
    (cursor, signal) => {
      if (!accessToken) throw new Error("Sign in to load notifications.");
      return getNotificationPage(accessToken, cursor, signal, timeCacheKey);
    },
    { staleTime: 0, getItemKey: getNotificationIdentityKey },
  );

  const notifications = useMemo(() => {
    const unique = new Map<string, NotificationTimelineItem>();
    const teamOnly = scope === "team" || scope === "reportees";

    for (const item of feed.data ?? []) {
      const isTeamItem = item.isTeamItem === true;
      if (teamOnly ? !isTeamItem : isTeamItem && !includeTeam) continue;

      const key = getNotificationIdentityKey(item);
      if (!unique.has(key)) {
        unique.set(key, {
          ...item,
          sourceScope: isTeamItem ? (teamOnly ? scope : "reportees") : "personal",
        });
      }
    }

    return [...unique.values()].sort(compareNotifications);
  }, [feed.data, includeTeam, scope]);

  return {
    notifications,
    hasNextPage: feed.hasNextPage,
    isFetchingNextPage: feed.isFetchingNextPage,
    isFetchNextPageError: feed.isFetchNextPageError,
    loadMore: feed.loadMore,
    refreshFirstPage: feed.refreshFirstPage,
    isLoading: feed.isLoading,
    isPaused: feed.isPaused && !feed.data,
    isError: feed.isError && !feed.data,
    hasPartialError: feed.isError && Boolean(feed.data),
    error: feed.error,
    isRefetching: feed.isRefetching,
    refetch: feed.refetch,
  };
}

export function useRecentActivity(scope: TeamActivityScope) {
  const { user, accessToken } = useAuth();

  return useQuery({
    queryKey: ["notifications", "activity", scope, user?.id],
    queryFn: () => {
      if (!accessToken) {
        throw new Error("Please sign in to load recent activity.");
      }

      return getRecentActivity(accessToken, scope);
    },
    enabled: Boolean(user && accessToken),
    staleTime: 30 * 1000,
    retry: 1,
  });
}
