import { useQuery } from "@tanstack/react-query";
import { useMemo } from "react";

import {
  getNotificationFeed,
  getRecentActivity,
  type EmployeeNotification,
  type NotificationFeedResponse,
  type NotificationFeedScope,
  type TeamActivityScope,
} from "../api/notifications";
import { useAuth } from "../auth/AuthProvider";

export function useNotifications(scope?: NotificationFeedScope, enabled = true) {
  const { user, accessToken } = useAuth();

  return useQuery({
    queryKey: ["notifications", "feed", scope ?? "default", user?.id],
    queryFn: () => {
      if (!accessToken) {
        throw new Error("Please sign in to load notifications.");
      }

      return getNotificationFeed(accessToken, scope);
    },
    enabled: Boolean(enabled && user && accessToken),
    staleTime: 30 * 1000,
    retry: 1,
  });
}

export type NotificationTimelineItem = EmployeeNotification & {
  sourceScope: NotificationFeedScope;
};

export function useNotificationTimeline(
  scope?: NotificationFeedScope,
  includeTeam = false,
) {
  const primary = useNotifications(scope);
  const reportees = useNotifications("reportees", includeTeam);
  const team = useNotifications("team", includeTeam);
  const primaryData = primary.data;
  const reporteeData = includeTeam ? reportees.data : undefined;
  const teamData = includeTeam ? team.data : undefined;

  const notifications = useMemo(() => {
    const unique = new Map<string, NotificationTimelineItem>();

    function add(data: NotificationFeedResponse | undefined, sourceScope: NotificationFeedScope) {
      for (const notification of [...(data?.recent ?? []), ...(data?.older ?? [])]) {
        const key = JSON.stringify([
          notification.kind,
          notification.id,
          notification.at,
          notification.subjectEmployeeId ?? null,
        ]);
        if (!unique.has(key)) unique.set(key, { ...notification, sourceScope });
      }
    }

    add(primaryData, scope ?? "personal");
    add(reporteeData, "reportees");
    add(teamData, "team");

    return [...unique.values()].sort(
      (a, b) => new Date(b.at).getTime() - new Date(a.at).getTime(),
    );
  }, [primaryData, reporteeData, scope, teamData]);

  const sources = includeTeam ? [primary, reportees, team] : [primary];
  const isLoading = notifications.length === 0 && sources.some((query) => query.isLoading);
  const error = sources.find((query) => query.isError)?.error;
  const hasCompletedFeed = Boolean(primaryData || reporteeData || teamData);

  return {
    notifications,
    hasMore: sources.some((query) => query.data?.hasMore),
    isLoading,
    isError: !isLoading && Boolean(error) && !hasCompletedFeed,
    hasPartialError: Boolean(error) && hasCompletedFeed,
    error,
    isRefetching: sources.some((query) => query.isRefetching),
    refetch: () => Promise.all(sources.map((query) => query.refetch())),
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
