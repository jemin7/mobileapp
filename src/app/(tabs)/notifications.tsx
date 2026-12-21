
import { Ionicons } from "@expo/vector-icons";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useMemo } from "react";
import {
  ActivityIndicator,
  Pressable,
  FlatList,
  RefreshControl,
  StyleSheet,
  useWindowDimensions,
  View,
} from "react-native";
import LoadingSkeleton from "../../components/LoadingSkeleton";

import { AppText as Text } from "../../components/InterTypography";
import { SafeAreaView } from "react-native-safe-area-context";

import type { NotificationFeedScope } from "../../api/notifications";
import CursorListFooter from "../../components/CursorListFooter";
import { useManagerScope } from "../../hooks/useManagerScope";
import { useScreenActive } from "../../hooks/useScreenActive";
import { useNotificationTimeline, type NotificationTimelineItem } from "../../hooks/useNotifications";
import { useNotificationNavigation } from "../../hooks/useNotificationNavigation";
import { usePullToRefresh } from "../../hooks/usePullToRefresh";
import { useMobileNotifications } from "../../notifications/useMobileNotifications";
import { useTheme } from "../../theme/ThemeProvider";
import {
  formatNotificationTimeVerbose,
  getNotificationIdentityKey,
  useRelativeTimeNowMs,
} from "../../utils/notificationTime";
import { getNotificationVisual } from "../../utils/notificationVisual";

type NotificationColors = ReturnType<typeof useTheme>["colors"];

export default function NotificationsScreen() {
  const router = useRouter();

  const { scope: requestedScope } = useLocalSearchParams<{
    scope?: string;
  }>();

  const notificationScope: NotificationFeedScope | undefined =
    requestedScope === "team" || requestedScope === "reportees"
      ? requestedScope
      : undefined;

  const { colors } = useTheme();
  const { width } = useWindowDimensions();
  const horizontalPadding = width < 360 ? 12 : width >= 768 ? 24 : 16;
  const contentMaxWidth = width >= 768 ? 720 : undefined;

  const isScreenActive = useScreenActive();
  const nowMs = useRelativeTimeNowMs(isScreenActive);
  const {
    isNotificationUnread,
    markNotificationAsRead,
    setNotificationsScreenOpen,
  } = useMobileNotifications();
  const { getTargetRoute, openNotification } = useNotificationNavigation(isScreenActive);
  const { hasReportees, canUseTeamAttendance } = useManagerScope(isScreenActive && requestedScope === "all");
  const includeTeam = requestedScope === "all" && (hasReportees || canUseTeamAttendance);
  const page = useNotificationTimeline(notificationScope, includeTeam, isScreenActive);

  useEffect(() => {
    setNotificationsScreenOpen(isScreenActive);
    return () => setNotificationsScreenOpen(false);
  }, [isScreenActive, setNotificationsScreenOpen]);
  const styles = useMemo(
    () => createStyles(colors, horizontalPadding, contentMaxWidth),
    [colors, horizontalPadding, contentMaxWidth],
  );
  const { notifications: allNotifications, isLoading, isError, error, refetch, isRefetching } = page;
  const pullToRefresh = usePullToRefresh(page.refreshFirstPage);

  const feedError = useMemo(() => {
    if (error instanceof Error && error.message.trim()) return error.message;
    return "Please check your connection and try again.";
  }, [error]);

  const handleBack = () => {
    if (router.canGoBack()) router.back();
    else router.replace("/(tabs)");
  };

  return (
    <SafeAreaView style={styles.safeArea} edges={["top", "left", "right"]}>
      <View style={styles.container}>
        <View style={styles.header}>
          <Pressable
            style={({ pressed }) => [
              styles.backButton,
              pressed && styles.pressed,
            ]}
            onPress={handleBack}
            accessibilityRole="button"
            accessibilityLabel="Go back"
          >
            <Ionicons name="arrow-back" size={21} color={colors.textPrimary} />
          </Pressable>
          <View style={styles.headerCopy}>
            <Text style={styles.headerTitle}>
              {notificationScope === "team"
                ? "Team Notifications"
                : notificationScope === "reportees"
                  ? "Reportees Notifications"
                  : "Notifications"}
            </Text>
          </View>
          <View style={styles.headerIcon}>
            <Ionicons
              name="notifications-outline"
              size={21}
              color={colors.primary}
            />
          </View>
        </View>

        <FlatList
          data={allNotifications}
          keyExtractor={getNotificationIdentityKey}
          maintainVisibleContentPosition={{ minIndexForVisible: 0 }}
          renderItem={({ item }) => {
            const canOpen = getTargetRoute(item) !== null;
            const isUnread = isNotificationUnread(item);
            return (
              <NotificationRow
                notification={item}
                colors={colors}
                maxWidth={contentMaxWidth}
                nowMs={nowMs}
                canOpen={canOpen}
                isUnread={isUnread}
                onPress={() => {
                  if (canOpen) {
                    openNotification(item, () => markNotificationAsRead(item));
                  } else {
                    markNotificationAsRead(item);
                  }
                }}
              />
            );
          }}
          ItemSeparatorComponent={() => <View style={styles.separator} />}
          showsVerticalScrollIndicator={false}
          contentContainerStyle={styles.content}
          onEndReached={page.isFetchNextPageError ? undefined : page.loadMore}
          onEndReachedThreshold={0.4}
          refreshControl={
            <RefreshControl
              refreshing={pullToRefresh.refreshing}
              onRefresh={pullToRefresh.onRefresh}
              tintColor={colors.primary}
              colors={[colors.primary]}
              progressBackgroundColor={colors.surface}
            />
          }
          ListEmptyComponent={
            isLoading ? (
            <LoadingSkeleton label="Loading notifications" count={4} style={styles.skeleton} />
          ) : isError ? (
            <View style={styles.stateCard}>
              <View style={styles.stateIcon}>
                <Ionicons
                  name="cloud-offline-outline"
                  size={29}
                  color={colors.textSecondary}
                />
              </View>
              <Text style={styles.stateTitle}>
                Couldn&apos;t load notifications
              </Text>
              <Text style={styles.stateMessage}>{feedError}</Text>
              <Pressable
                accessibilityRole="button"
                onPress={() => void refetch()}
                disabled={isRefetching}
                style={({ pressed }) => [
                  styles.retryButton,
                  pressed && styles.pressed,
                  isRefetching && styles.disabledButton,
                ]}
              >
                {isRefetching ? (
                  <ActivityIndicator size="small" color={colors.white} />
                ) : (
                  <>
                    <Ionicons
                      name="refresh-outline"
                      size={17}
                      color={colors.white}
                    />
                    <Text style={styles.retryText}>Try again</Text>
                  </>
                )}
              </Pressable>
            </View>
          ) : (
            <View style={styles.stateCard}>
              <View style={styles.stateIcon}>
                <Ionicons
                  name="notifications-off-outline"
                  size={30}
                  color={colors.textSecondary}
                />
              </View>
              <Text style={styles.stateTitle}>You&apos;re all caught up</Text>
              <Text style={styles.stateMessage}>
                {page.hasNextPage ? "Load more to see older notifications." : "There are no notifications to show right now."}
              </Text>
            </View>

            )
          }
          ListFooterComponent={<CursorListFooter hasMore={page.hasNextPage} loading={page.isFetchingNextPage} failed={page.isFetchNextPageError} onLoadMore={page.loadMore} />}
        />
      </View>
    </SafeAreaView>
  );
}

type NotificationRowProps = {
  notification: NotificationTimelineItem;
  colors: NotificationColors;
  maxWidth?: number;
  nowMs: number;
  canOpen: boolean;
  isUnread: boolean;
  onPress: () => void;
};

function NotificationRow({
  notification,
  colors,
  maxWidth,
  nowMs,
  canOpen,
  isUnread,
  onPress,
}: NotificationRowProps) {
  const styles = useMemo(() => createRowStyles(colors, maxWidth), [colors, maxWidth]);
  const visual = getNotificationVisual(notification, colors);
  const canPress = canOpen || isUnread;

  return (
    <Pressable
      onPress={canPress ? onPress : undefined}
      disabled={!canPress}
      accessibilityRole={canPress ? "button" : undefined}
      accessibilityLabel={
        canOpen
          ? `${isUnread ? "Unread: " : ""}Open ${notification.title}`
          : isUnread
            ? `Unread: ${notification.title}. Tap to mark as read`
            : undefined
      }
      style={({ pressed }) => [styles.card, canPress && pressed && styles.pressed]}
    >
      <View
        style={[styles.iconContainer, { backgroundColor: visual.backgroundColor }]}
      >
        <Ionicons name={visual.icon} size={20} color={visual.color} />
      </View>
      <View style={[styles.rowContent, isUnread && styles.rowContentUnread]}>
        <Text style={styles.title} numberOfLines={1}>
          {notification.title}
        </Text>
        <Text style={styles.message} numberOfLines={1}>
          {notification.body}
        </Text>
        <View style={styles.timeRow}>
          <Ionicons name="time-outline" size={12} color={colors.textMuted} />
          <Text style={styles.time}>
            {formatNotificationTimeVerbose(notification.at, nowMs)}
          </Text>
        </View>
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
}

function createStyles(
  colors: NotificationColors,
  horizontalPadding: number,
  contentMaxWidth?: number,
) {
  return StyleSheet.create({
    safeArea: { flex: 1, backgroundColor: colors.background },
    container: { flex: 1, backgroundColor: colors.background },
    header: {
      width: "100%",
      maxWidth: contentMaxWidth,
      alignSelf: "center",
      minHeight: 62,
      flexDirection: "row",
      alignItems: "center",
      paddingHorizontal: horizontalPadding,
      paddingTop: 5,
      paddingBottom: 12,
      gap: 13,
    },
    backButton: {
      width: 42,
      height: 42,
      borderRadius: 15,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
    },
    headerCopy: { flex: 1, minWidth: 0 },

    headerTitle: {
      fontSize: 20,
      lineHeight: 28,
      fontWeight: "800",
      letterSpacing: -0.4,
      color: colors.textPrimary,
    },
    headerIcon: {
      width: 42,
      height: 42,
      borderRadius: 15,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: colors.primaryLight,
    },
    content: {
      paddingHorizontal: horizontalPadding,
      paddingTop: 9,
      paddingBottom: 36,
      flexGrow: 1,
    },
    separator: {
      height: 10,
    },
    skeleton: {
      width: "100%",
      maxWidth: contentMaxWidth,
      alignSelf: "center",
    },

    introIcon: {
      width: 46,
      height: 46,
      borderRadius: 15,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: colors.primaryLight,
    },
    introCopy: { flex: 1 },
    introTitle: { fontSize: 15, fontWeight: "800", color: colors.textPrimary },
    introSubtitle: {
      marginTop: 4,
      fontSize: 12,
      lineHeight: 18,
      color: colors.textSecondary,
    },
    stateCard: {
      width: "100%",
      maxWidth: contentMaxWidth,
      alignSelf: "center",
      flexGrow: 1,
      minHeight: 320,
      alignItems: "center",
      justifyContent: "center",
      paddingHorizontal: 25,
      paddingVertical: 30,
      borderRadius: 22,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
    },
    stateIcon: {
      width: 66,
      height: 66,
      borderRadius: 22,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: colors.surfaceSecondary,
    },
    stateTitle: {
      marginTop: 17,
      fontSize: 18,
      lineHeight: 24,
      fontWeight: "800",
      color: colors.textPrimary,
      textAlign: "center",
    },
    stateMessage: {
      marginTop: 7,
      fontSize: 13,
      lineHeight: 20,
      color: colors.textSecondary,
      textAlign: "center",
    },
    retryButton: {
      marginTop: 20,
      minHeight: 46,
      flexDirection: "row",
      gap: 8,
      borderRadius: 14,
      backgroundColor: colors.primary,
      paddingHorizontal: 22,
      alignItems: "center",
      justifyContent: "center",
    },
    retryText: { color: colors.white, fontSize: 14, fontWeight: "800" },
    disabledButton: { opacity: 0.65 },
    moreHint: {
      textAlign: "center",
      fontSize: 12,
      lineHeight: 18,
      color: colors.textMuted,
      marginTop: 0,
      marginBottom: 18,
    },
    pressed: { opacity: 0.76 },
  });
}

function createRowStyles(colors: NotificationColors, maxWidth?: number) {
  return StyleSheet.create({
    card: {
      position: "relative",
      width: "100%",
      maxWidth,
      alignSelf: "center",
      minHeight: 86,
      paddingHorizontal: 14,
      paddingVertical: 14,
      flexDirection: "row",
      alignItems: "flex-start",
      backgroundColor: colors.surface,
      borderRadius: 22,
      borderWidth: 1,
      borderColor: colors.border,
      overflow: "hidden",
    },
    iconContainer: {
      width: 40,
      height: 40,
      borderRadius: 13,
      alignItems: "center",
      justifyContent: "center",
      marginRight: 12,
    },
    rowContent: { flex: 1, minWidth: 0, paddingRight: 4 },
    rowContentUnread: { paddingRight: 18 },
    unreadDot: {
      position: "absolute",
      top: 12,
      right: 12,
      width: 9,
      height: 9,
      borderRadius: 4.5,
      backgroundColor: colors.danger,
    },
    title: {
      fontSize: 14,
      lineHeight: 20,
      fontWeight: "800",
      color: colors.textPrimary,
    },
    message: {
      marginTop: 4,
      fontSize: 12,
      lineHeight: 18,
      color: colors.textSecondary,
    },
    timeRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: 4,
      marginTop: 7,
    },
    time: { fontSize: 11, color: colors.textMuted },
    pressed: { opacity: 0.72 },
  });
}

