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
import { useCursorList } from "./useCursorList";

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
  const feed = useCursorList(
    notificationTimelineKey(user?.companyID, user?.id),
    Boolean(enabled && user && accessToken),
    (cursor, signal) => {
      if (!accessToken) throw new Error("Sign in to load notifications.");
      return getNotificationPage(accessToken, cursor, signal);
    },
  );

  const notifications = useMemo(() => {
    const unique = new Map<string, NotificationTimelineItem>();
    const teamOnly = scope === "team" || scope === "reportees";

    for (const item of feed.data ?? []) {
      const isTeamItem = item.isTeamItem === true;
      if (teamOnly ? !isTeamItem : isTeamItem && !includeTeam) continue;

      const key = JSON.stringify([item.kind, item.id, item.at, item.subjectEmployeeId ?? null]);
      if (!unique.has(key)) {
        unique.set(key, {
          ...item,
          sourceScope: isTeamItem ? (teamOnly ? scope : "reportees") : "personal",
        });
      }
    }

    return [...unique.values()].sort(
      (a, b) => new Date(b.at).getTime() - new Date(a.at).getTime(),
    );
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
