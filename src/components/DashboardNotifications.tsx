
import { Ionicons } from "@expo/vector-icons";
import { useState } from "react";
import {
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from "react-native";
import LoadingSkeleton from "./LoadingSkeleton";
import { useRouter } from "expo-router";

import { AppText as Text } from "./InterTypography";
import { useNotificationTimeline } from "../hooks/useNotifications";
import { useTheme } from "../theme/ThemeProvider";
import { useAuth } from "../auth/AuthProvider";
import type { EmployeeNotification } from "../api/notifications";

const VISIBLE_NOTIFICATION_COUNT = 3;
const NOTIFICATION_ROW_MIN_HEIGHT = 70;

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
  const styles = createStyles(colors);

  const { notifications: latestNotifications, isLoading, isPaused, isError, hasPartialError, refetch } =
    useNotificationTimeline("personal", includeTeamNotifications, active);
  const canScroll = latestNotifications.length > VISIBLE_NOTIFICATION_COUNT;
  const [previewHeight, setPreviewHeight] = useState(
    VISIBLE_NOTIFICATION_COUNT * NOTIFICATION_ROW_MIN_HEIGHT,
  );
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
            style={[styles.scrollArea, canScroll && { maxHeight: previewHeight }]}
            nestedScrollEnabled
            scrollEnabled={canScroll}
            showsVerticalScrollIndicator={canScroll}
          >
            {latestNotifications.map((notification, index) => (
              <View
                key={JSON.stringify([notification.kind, notification.id, notification.at, notification.subjectEmployeeId ?? null])}
                onLayout={
                  index === VISIBLE_NOTIFICATION_COUNT - 1
                    ? ({ nativeEvent: { layout } }) => setPreviewHeight(layout.y + layout.height)
                    : undefined
                }
                style={[
                  styles.notificationRow,
                  index !== latestNotifications.length - 1 && styles.rowDivider,
                ]}
              >
                <View
                  style={[
                    styles.notificationIcon,
                    {
                      backgroundColor: getNotificationVisual(notification, colors)
                        .backgroundColor,
                    },
                  ]}
                >
                  <Ionicons
                    name={getNotificationIcon(notification)}
                    size={19}
                    color={getNotificationVisual(notification, colors).color}
                  />
                </View>
                <View style={styles.notificationContent}>
                  <View style={styles.notificationTopRow}>
                    <Text style={styles.notificationTitle} numberOfLines={1}>
                      {notification.title}
                    </Text>
                    <Text style={styles.notificationTime}>
                      {formatNotificationTime(notification.at)}
                    </Text>
                  </View>
                  <Text style={styles.notificationBody} numberOfLines={1}>
                    {notification.subjectEmployeeName
                      ? `${notification.subjectEmployeeName} · ${notification.body}`
                      : notification.body}
                  </Text>
                </View>
              </View>
            ))}
          </ScrollView>
        </View>
      )}
    </View>
  );
}

function getNotificationIcon(
  notification: EmployeeNotification,
): React.ComponentProps<typeof Ionicons>["name"] {
  const text =
    `${notification.title} ${notification.body} ${notification.href ?? ""}`.toLowerCase();

  if (/\battendance\b|\bcheck[\s_-]?(in|out)\b|\bpunch\b/.test(text)) {
    return "finger-print-outline";
  }

  if (/\btask\b/.test(text)) {
    return "checkbox-outline";
  }

  switch (notification.kind) {
    case "birthday":
      return "gift-outline";
    case "holiday":
      return "sunny-outline";
    case "leave":
      return "calendar-outline";
    case "reimbursement":
      return "receipt-outline";
    case "payslip":
      return "wallet-outline";
    case "memo":
      return "document-text-outline";
    default:
      return "notifications-outline";
  }
}

function getNotificationVisual(
  notification: EmployeeNotification,
  colors: ReturnType<typeof useTheme>["colors"],
): {
  color: string;
  backgroundColor: string;
} {
  const text =
    `${notification.title} ${notification.body} ${notification.href ?? ""}`.toLowerCase();

  if (/\battendance\b|\bcheck[\s_-]?(in|out)\b|\bpunch\b/.test(text)) {
    return {
      color: colors.success,
      backgroundColor: colors.successBackground,
    };
  }

  if (/\btask\b/.test(text)) {
    return {
      color: colors.primary,
      backgroundColor: colors.primaryLight,
    };
  }

  switch (notification.kind) {
    case "leave":
      return {
        color: colors.primary,
        backgroundColor: colors.primaryLight,
      };
    case "reimbursement":
      return {
        color: colors.warning,
        backgroundColor: colors.warningBackground,
      };
    case "payslip":
      return {
        color: colors.success,
        backgroundColor: colors.successBackground,
      };
    case "holiday":
      return {
        color: colors.primary,
        backgroundColor: colors.surfaceSecondary,
      };
    case "birthday":
      return {
        color: colors.primary,
        backgroundColor: colors.primaryLight,
      };
    case "memo":
    default:
      return {
        color: colors.textSecondary,
        backgroundColor: colors.surfaceSecondary,
      };
  }
}

function formatNotificationTime(value: string) {
  const date = new Date(value);

  if (Number.isNaN(date.getTime())) return "";

  const minutes = Math.max(
    0,
    Math.floor((Date.now() - date.getTime()) / 60_000),
  );

  if (minutes < 1) return "Now";
  if (minutes < 60) return `${minutes}m`;

  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h`;

  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}d`;

  return date.toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
  });
}

function createStyles(colors: ReturnType<typeof useTheme>["colors"]) {
  return StyleSheet.create({
    container: {
      flex: 1,
      minHeight: 0,
      marginTop: 10,
      paddingHorizontal: 20,
    },
    notificationTopRow: {
      flexDirection: "row",
      alignItems: "flex-start",
      justifyContent: "space-between",
      gap: 8,
    },

    heading: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      marginBottom: 12,
    },
    headingCopy: {
      flex: 1,
    },
    title: {
      fontSize: 18,
      fontWeight: "800",
      color: colors.textPrimary,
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
       marginHorizontal: -15,
    },
    scrollArea: {
      flexGrow: 0,
    },
    notificationRow: {
      minHeight: NOTIFICATION_ROW_MIN_HEIGHT,
      flexDirection: "row",
      alignItems: "center",
      paddingHorizontal: 10,
      paddingVertical: 8,
      gap: 10,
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

