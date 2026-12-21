
import { Ionicons } from "@expo/vector-icons";
import { useEffect, useRef } from "react";
import {
  AppState,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from "react-native";
import LoadingSkeleton from "./LoadingSkeleton";
import { useRouter } from "expo-router";

import { AppText as Text } from "./InterTypography";
import { useNotificationTimeline } from "../hooks/useNotifications";
import { useNotificationNavigation } from "../hooks/useNotificationNavigation";
import { useMobileNotifications } from "../notifications/useMobileNotifications";
import { useTheme } from "../theme/ThemeProvider";
import { useAuth } from "../auth/AuthProvider";
import {
  formatNotificationTimeCompact,
  getNotificationIdentityKey,
  useRelativeTimeNowMs,
} from "../utils/notificationTime";
import { getNotificationVisual } from "../utils/notificationVisual";

const NOTIFICATION_ROW_MIN_HEIGHT = 70;
const VISIBLE_NOTIFICATION_ROWS = 3;
const MAX_HOME_NOTIFICATIONS = 15;
const HOME_NOTIFICATION_SYNC_INTERVAL_MS = 15_000;
const NOTIFICATION_PANEL_MAX_HEIGHT =
  NOTIFICATION_ROW_MIN_HEIGHT * VISIBLE_NOTIFICATION_ROWS +
  (VISIBLE_NOTIFICATION_ROWS - 1);

export default function DashboardNotifications({
  includeTeamNotifications = false,
  active = true,
  showSkeleton = false,
}: {
  includeTeamNotifications?: boolean;
  active?: boolean;
  showSkeleton?: boolean;
}) {
  const router = useRouter();
  const { accessToken } = useAuth();
  const { colors } = useTheme();
  const {
    unreadCount,
    isNotificationUnread,
    markNotificationAsRead,
  } = useMobileNotifications();
  const { getTargetRoute, openNotification } = useNotificationNavigation(active);
  const nowMs = useRelativeTimeNowMs(active);
  const styles = createStyles(colors);

  const {
    notifications: timelineNotifications,
    isLoading,
    isPaused,
    isError,
    hasPartialError,
    refetch,
    refreshFirstPage,
  } = useNotificationTimeline("personal", includeTeamNotifications, active);
  const refreshFirstPageRef = useRef(refreshFirstPage);
  refreshFirstPageRef.current = refreshFirstPage;

  useEffect(() => {
    if (!active || !accessToken) return;

    let currentAppState = AppState.currentState;
    const subscription = AppState.addEventListener("change", (nextState) => {
      const wasBackground = currentAppState !== "active";
      currentAppState = nextState;
      if (wasBackground && nextState === "active") {
        void refreshFirstPageRef.current();
      }
    });

    const intervalId = setInterval(() => {
      if (currentAppState === "active") {
        void refreshFirstPageRef.current();
      }
    }, HOME_NOTIFICATION_SYNC_INTERVAL_MS);

    return () => {
      subscription.remove();
      clearInterval(intervalId);
    };
  }, [accessToken, active]);

  const latestNotifications = timelineNotifications.slice(0, MAX_HOME_NOTIFICATIONS);
  const needsConnection = isPaused || (!accessToken && latestNotifications.length === 0);
  const isShowingSkeleton = isLoading || (!active && latestNotifications.length === 0);

  const openNotifications = () => {
    if (includeTeamNotifications) {
      router.push({ pathname: "/notifications", params: { scope: "all" } });
    } else {
      router.push("/notifications");
    }
  };

  if (showSkeleton) {
    return (
      <View style={styles.container}>
        <LoadingSkeleton label="Loading notifications" count={3} />
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <View style={styles.heading}>
        <View style={styles.headingCopy}>
          <Text style={styles.title}>Notifications</Text>
          {unreadCount > 0 && (
            <View style={styles.unreadBadge}>
              <Text style={styles.unreadBadgeText}>
                {unreadCount > 99 ? "99+" : unreadCount} new
              </Text>
            </View>
          )}
        </View>
        <Pressable
          onPress={openNotifications}
          style={({ pressed }) => [
            styles.viewMoreButton,
            pressed && styles.pressed,
          ]}
          accessibilityRole="button"
          accessibilityLabel="View all notifications"
        >
          <Text style={styles.viewAllText}>View all</Text>
          <Ionicons name="arrow-forward" size={15} color={colors.primary} />
        </Pressable>
      </View>
      <View style={styles.listArea}>
        {!isShowingSkeleton && hasPartialError && (
          <Pressable onPress={() => void refetch()} accessibilityRole="button">
            <Text style={styles.stateText}>Some notifications couldn&apos;t load. Tap to retry.</Text>
          </Pressable>
        )}
        {isShowingSkeleton ? (
          <LoadingSkeleton label="Loading notifications" count={3} />
        ) : isError || needsConnection ? (
          <View style={styles.stateCard}>
            <Ionicons
              name="cloud-offline-outline"
              size={24}
              color={colors.textSecondary}
            />
            <Text style={styles.stateText}>
              {needsConnection ? "Connect to the internet to load notifications." : "Unable to load notifications."}
            </Text>
            {!needsConnection && (
              <Pressable onPress={() => void refetch()}>
                <Text style={styles.viewAllText}>Try again</Text>
              </Pressable>
            )}
          </View>
        ) : latestNotifications.length === 0 ? (
          <View style={styles.stateCard}>
            <Ionicons
              name="notifications-off-outline"
              size={25}
              color={colors.textSecondary}
            />
            <Text style={styles.stateText}>No notifications yet.</Text>
          </View>
        ) : (
          <View style={styles.panel}>
            <ScrollView
              style={styles.panelScroll}
              nestedScrollEnabled
              maintainVisibleContentPosition={{ minIndexForVisible: 0 }}
              showsVerticalScrollIndicator={latestNotifications.length > VISIBLE_NOTIFICATION_ROWS}
            >
              {latestNotifications.map((notification, index) => {
                const visual = getNotificationVisual(notification, colors);
                const canOpen = getTargetRoute(notification) !== null;
                const isUnread = isNotificationUnread(notification);
                const canPress = canOpen || isUnread;
                return (
                  <Pressable
                    key={getNotificationIdentityKey(notification)}
                    onPress={
                      canPress
                        ? () => {
                            if (canOpen) {
                              openNotification(notification, () =>
                                markNotificationAsRead(notification),
                              );
                            } else {
                              markNotificationAsRead(notification);
                            }
                          }
                        : undefined
                    }
                    disabled={!canPress}
                    accessibilityRole={canPress ? "button" : undefined}
                    accessibilityLabel={
                      canOpen
                        ? `${isUnread ? "Unread: " : ""}Open ${notification.title}`
                        : isUnread
                          ? `Unread: ${notification.title}. Tap to mark as read`
                          : undefined
                    }
                    style={({ pressed }) => [
                      styles.notificationRow,
                      index !== latestNotifications.length - 1 && styles.rowDivider,
                      canPress && pressed && styles.pressed,
                    ]}
                  >
                    <View
                      style={[
                        styles.notificationIcon,
                        { backgroundColor: visual.backgroundColor },
                      ]}
                    >
                      <Ionicons
                        name={visual.icon}
                        size={19}
                        color={visual.color}
                      />
                    </View>
                  <View style={styles.notificationContent}>
                    <View
                      style={[
                        styles.notificationTopRow,
                        isUnread && styles.notificationTopRowUnread,
                      ]}
                    >
                      <Text style={styles.notificationTitle} numberOfLines={1}>
                        {notification.title}
                      </Text>
                      <Text style={styles.notificationTime}>
                        {formatNotificationTimeCompact(notification.at, nowMs)}
                      </Text>
                    </View>
                    <Text style={styles.notificationBody} numberOfLines={1}>
                      {notification.subjectEmployeeName
                        ? `${notification.subjectEmployeeName} · ${notification.body}`
                        : notification.body}
                    </Text>
                  </View>
                  {isUnread && (
                    <View
                      style={styles.unreadDot}
                      importantForAccessibility="no"
                      accessibilityElementsHidden
                    />
                  )}
                </Pressable>
                );
              })}
            </ScrollView>
          </View>
        )}
      </View>
    </View>
  );
}


function createStyles(colors: ReturnType<typeof useTheme>["colors"]) {
  return StyleSheet.create({
    container: {
      marginTop: 10,
      paddingHorizontal: 20,
    },
    notificationTopRow: {
      flexDirection: "row",
      alignItems: "flex-start",
      justifyContent: "space-between",
      gap: 8,
    },
    notificationTopRowUnread: {
      paddingRight: 14,
    },

    heading: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      marginBottom: 12,
    },
    headingCopy: {
      flex: 1,
      flexDirection: "row",
      alignItems: "center",
      gap: 8,
    },
    title: {
      fontSize: 18,
      fontWeight: "800",
      color: colors.textPrimary,
    },
    unreadBadge: {
      paddingHorizontal: 8,
      paddingVertical: 3,
      borderRadius: 999,
      backgroundColor: colors.danger,
    },
    unreadBadgeText: {
      fontSize: 11,
      lineHeight: 14,
      fontWeight: "800",
      color: colors.white,
    },

    viewAllText: {
      fontSize: 12,
      fontWeight: "700",
      color: colors.primary,
    },

    viewMoreButton: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      alignSelf: "center",
      gap: 6,
      minHeight: 30,
      paddingHorizontal: 13,
      borderRadius: 22,
      backgroundColor: colors.primaryLight,
    },
    panel: {
      backgroundColor: colors.surface,
      borderRadius: 17,
      borderWidth: 1,
      borderColor: colors.border,
      overflow: "hidden",
    },
    panelScroll: {
      maxHeight: NOTIFICATION_PANEL_MAX_HEIGHT,
    },
    listArea: {
      marginHorizontal: -15,
    },
    notificationRow: {
      position: "relative",
      minHeight: NOTIFICATION_ROW_MIN_HEIGHT,
      flexDirection: "row",
      alignItems: "center",
      paddingHorizontal: 10,
      paddingVertical: 8,
      gap: 10,
    },
    unreadDot: {
      position: "absolute",
      top: 8,
      right: 8,
      width: 8,
      height: 8,
      borderRadius: 4,
      backgroundColor: colors.danger,
    },
    rowDivider: {
      borderBottomWidth: 1,
      borderBottomColor: colors.border,
    },
    notificationIcon: {
      width: 32,
      height: 32,
      borderRadius: 10,
      alignItems: "center",
      justifyContent: "center",
    },
    notificationContent: {
      flex: 1,
      minWidth: 0,
    },
    notificationTitle: {
      flex: 1,
      minWidth: 0,
      fontSize: 13,
      fontWeight: "800",
      color: colors.textPrimary,
    },
    notificationBody: {
      marginTop: 2,
      fontSize: 11,
      lineHeight: 14,
      color: colors.textSecondary,
    },
    notificationTime: {
      flexShrink: 0,
      fontSize: 10,
      lineHeight: 14,
      fontWeight: "600",
      color: colors.textSecondary,
    },
    stateCard: {
      minHeight: 95,
      padding: 18,
      borderRadius: 17,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.surface,
      alignItems: "center",
      justifyContent: "center",
      gap: 9,
    },
    stateText: {
      fontSize: 12,
      color: colors.textSecondary,
    },
    pressed: {
      opacity: 0.72,
    },
  });
}

