import { Ionicons } from "@expo/vector-icons";
import { useSegments } from "expo-router";
import { useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  FlatList,
  StyleSheet,
  useWindowDimensions,
  View,
} from "react-native";
import LoadingSkeleton from "../../components/LoadingSkeleton";

import { AppText as Text } from "../../components/InterTypography";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";

import AttendanceDateSelector from "../../components/attendance/AttendanceDateSelector";
import AttendanceHistoryItem from "../../components/attendance/AttendanceHistoryItem";

import { useAttendanceHistory } from "../../hooks/useAttendance";
import { usePullToRefresh } from "../../hooks/usePullToRefresh";
import { useTheme } from "../../theme/ThemeProvider";

export default function AttendanceScreen() {
  const { colors } = useTheme();
  const { width, height, fontScale } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const segments = useSegments();
  const inTabs = segments[0] === "(tabs)";
  const compactWidth = width < 360;
  const compactHeight = height < 700 || (height < 780 && fontScale > 1.15);
  const stackDateRange = width < 320 || fontScale > 1.45;
  const emptyTopOffset = compactHeight
    ? 28
    : Math.min(56, Math.max(36, Math.round(height * 0.05)));
  const styles = createStyles(colors, {
    compactWidth,
    compactHeight,
    stackDateRange,
    emptyTopOffset,
    bottomInset: inTabs ? 0 : insets.bottom,
  });
  const [fromDate, setFromDate] = useState<string | null>(null);
  const [toDate, setToDate] = useState<string | null>(null);
  const hasDateFilter = Boolean(fromDate || toDate);

  const {
    data: history = [],
    isLoading,
    isError,
    refetch,
    hasNextPage, isFetching, isFetchingNextPage, isFetchNextPageError, fetchNextPage,
  } = useAttendanceHistory(fromDate, toDate);
  const pullToRefresh = usePullToRefresh(() => refetch({ cancelRefetch: false }));
  const loadMore = () => {
    if (hasNextPage && !isFetching) void fetchNextPage({ cancelRefetch: false });
  };

  return (
    <SafeAreaView style={styles.safeArea} edges={["top", "left", "right"]}>
      <FlatList
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        data={history}
        keyExtractor={(item) => String(item.id)}
        onEndReached={isFetchNextPageError ? undefined : loadMore}
        onEndReachedThreshold={0.4}
        ItemSeparatorComponent={() => <View style={{ height: 10 }} />}
        renderItem={({ item }) => (
                <AttendanceHistoryItem
                  date={formatHistoryDate(item.date)}
                  status={item.status}
                  statusLabel={item.statusLabel}
                  checkIn={item.checkIn ?? "--:--"}
                  checkOut={item.checkOut ?? "--:--"}
                  breakIn={item.breakIn}
                  breakOut={item.breakOut}
                  workHours={item.workHours}
                  breakTime={item.breakTime}
                  checkInLocation={item.checkInLocation}
                  checkOutLocation={item.checkOutLocation}
                />
        )}
        refreshControl={
          <RefreshControl
            refreshing={pullToRefresh.refreshing}
            onRefresh={pullToRefresh.onRefresh}
            tintColor={colors.primary}
            colors={[colors.primary]}
            progressBackgroundColor={colors.surface}
          />
        }
        ListHeaderComponent={
          <>
        <View style={styles.header}>
          <View style={styles.headerIcon}>
            <Ionicons name="time-outline" size={23} color={colors.primary} />
          </View>
          <View style={styles.headerText}>
            <Text style={styles.title}>Attendance</Text>
          </View>
        </View>

        <View style={styles.historySection}>
          <View style={styles.sectionHeader}>
            <View style={styles.sectionHeadingText}>
              <Text style={styles.sectionTitle}>Attendance history</Text>
            </View>
          </View>

          <View style={styles.dateRange}>
            <View style={styles.dateField}>
              <Text style={styles.searchLabel}>From date</Text>
              <AttendanceDateSelector
                label="From date"
                selectedDate={fromDate}
                maximumDateKey={toDate}
                onDateChange={setFromDate}
              />
            </View>
            <View style={styles.dateField}>
              <Text style={styles.searchLabel}>To date</Text>
              <AttendanceDateSelector
                label="To date"
                selectedDate={toDate}
                minimumDateKey={fromDate}
                onDateChange={setToDate}
              />
            </View>
          </View>
          {hasDateFilter ? (
            <Pressable
              onPress={() => {
                setFromDate(null);
                setToDate(null);
              }}
              style={({ pressed }) => [
                styles.clearDateButton,
                pressed && styles.pressed,
              ]}
              accessibilityRole="button"
            >
              <Text style={styles.clearDateButtonText}>Clear date filter</Text>
            </Pressable>
          ) : null}
          </View>
          </>
        }
        ListEmptyComponent={
          isLoading ? (
            <View style={styles.loadingState}>
              <LoadingSkeleton label="Loading attendance history" variant="cards" />
            </View>
          ) : isError && history.length === 0 && !isFetchNextPageError ? (
            <View style={styles.emptyStateWrapper}>
              <View style={styles.stateCard}>
                <View style={styles.stateIconError}>
                  <Ionicons
                    name="cloud-offline-outline"
                    size={compactHeight ? 24 : 27}
                    color={colors.danger}
                  />
                </View>
                <Text style={styles.stateTitle}>
                  Couldn&apos;t load attendance
                </Text>
                <Text style={styles.stateMessage}>
                  Check your connection and try again.
                </Text>
                <Pressable
                  onPress={() => void refetch()}
                  style={({ pressed }) => [
                    styles.retryButton,
                    pressed && styles.pressed,
                  ]}
                  accessibilityRole="button"
                  accessibilityLabel="Retry loading attendance"
                >
                  <Ionicons
                    name="refresh-outline"
                    size={17}
                    color={colors.white}
                  />
                  <Text style={styles.retryButtonText}>Try again</Text>
                </Pressable>
              </View>
            </View>
          ) : (
            <View style={styles.emptyStateWrapper}>
              <View style={styles.stateCard}>
                <View style={styles.stateIcon}>
                  <Ionicons
                    name="calendar-clear-outline"
                    size={compactHeight ? 24 : 27}
                    color={colors.textSecondary}
                  />
                </View>
                <Text style={styles.stateTitle}>
                  {hasNextPage
                    ? "No attendance in the dates loaded so far"
                    : hasDateFilter
                    ? "No attendance in this date range"
                    : "No attendance records yet"}
                </Text>
                <Text style={styles.stateMessage}>
                  {hasDateFilter
                    ? "Try a different date range."
                    : "Your recent attendance history will appear here when available."}
                </Text>
              </View>
            </View>
          )
        }
        ListFooterComponent={isFetchingNextPage ? (
              <ActivityIndicator color={colors.primary} accessibilityLabel="Loading older attendance" />
            ) : hasNextPage ? (
              <Pressable onPress={loadMore} disabled={isFetching} style={styles.retryButton} accessibilityRole="button">
                <Text style={styles.retryButtonText}>
                  {isFetchNextPageError ? "Retry loading older attendance" : "Load older attendance"}
                </Text>
              </Pressable>
            ) : undefined}
      />
    </SafeAreaView>
  );
}

function formatHistoryDate(dateString: string) {
  const date = new Date(`${dateString}T00:00:00`);

  if (Number.isNaN(date.getTime())) {
    return dateString;
  }

  return date.toLocaleDateString("en-IN", {
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

function createStyles(
  colors: {
    background: string;
    surface: string;
    surfaceSecondary: string;
    textPrimary: string;
    textSecondary: string;
    textMuted: string;
    border: string;
    primary: string;
    danger: string;
    white: string;
  },
  layout: {
    compactWidth: boolean;
    compactHeight: boolean;
    stackDateRange: boolean;
    emptyTopOffset: number;
    bottomInset: number;
  },
) {
  const {
    compactWidth,
    compactHeight,
    stackDateRange,
    emptyTopOffset,
    bottomInset,
  } = layout;

  return StyleSheet.create({
    safeArea: {
      flex: 1,
      backgroundColor: colors.background,
    },
    content: {
      flexGrow: 1,
      paddingHorizontal: compactWidth ? 16 : 20,
      paddingTop: compactHeight ? 8 : 12,
      paddingBottom: (compactHeight ? 16 : 20) + bottomInset,
    },
    header: {
      flexDirection: "row",
      alignItems: "center",
      marginBottom: compactHeight ? 16 : 22,
      gap: 12,
    },
    backButton: {
      width: 40,
      height: 40,
      borderRadius: 14,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
    },
    headerIcon: {
      width: compactHeight ? 44 : 48,
      height: compactHeight ? 44 : 48,
      borderRadius: 16,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
    },
    headerText: {
      flex: 1,
      minWidth: 0,
    },
    title: {
      fontSize: 20,
      lineHeight: 28,
      fontWeight: "800",
      color: colors.textPrimary,
    },
    historySection: {
      marginTop: compactHeight ? -4 : -8,
      marginBottom: 8,
    },
    sectionHeader: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      marginBottom: compactHeight ? 12 : 16,
    },
    sectionHeadingText: {
      flex: 1,
      minWidth: 0,
    },
    sectionTitle: {
      fontSize: compactWidth ? 18 : 20,
      lineHeight: 26,
      fontWeight: "800",
      color: colors.textPrimary,
    },
    searchLabel: {
      marginBottom: 8,
      fontSize: 13,
      fontWeight: "700",
      color: colors.textSecondary,
    },
    dateRange: {
      flexDirection: stackDateRange ? "column" : "row",
      gap: compactWidth ? 8 : 12,
    },
    dateField: {
      flex: stackDateRange ? undefined : 1,
      minWidth: 0,
    },
    historyList: {
      marginTop: 16,
      gap: 12,
    },
    loadingState: {
      marginTop: 16,
    },
    emptyStateWrapper: {
      width: "100%",
      alignItems: "center",
      paddingTop: emptyTopOffset,
      paddingBottom: compactHeight ? 8 : 16,
    },
    stateCard: {
      width: "100%",
      maxWidth: 460,
      minHeight: compactHeight ? 172 : 204,
      alignItems: "center",
      justifyContent: "center",
      paddingHorizontal: compactWidth ? 18 : 24,
      paddingVertical: compactHeight ? 20 : 26,
      borderRadius: 20,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
    },
    stateIcon: {
      width: compactHeight ? 50 : 58,
      height: compactHeight ? 50 : 58,
      borderRadius: compactHeight ? 16 : 18,
      alignItems: "center",
      justifyContent: "center",
      marginBottom: compactHeight ? 12 : 14,
      backgroundColor: colors.surfaceSecondary,
    },
    stateIconError: {
      width: compactHeight ? 50 : 58,
      height: compactHeight ? 50 : 58,
      borderRadius: compactHeight ? 16 : 18,
      alignItems: "center",
      justifyContent: "center",
      marginBottom: compactHeight ? 12 : 14,
      backgroundColor: colors.surfaceSecondary,
    },
    stateTitle: {
      fontSize: compactWidth ? 15 : 16,
      lineHeight: 22,
      fontWeight: "800",
      textAlign: "center",
      color: colors.textPrimary,
    },
    stateMessage: {
      maxWidth: 270,
      marginTop: 6,
      fontSize: 13,
      lineHeight: 19,
      textAlign: "center",
      color: colors.textSecondary,
    },
    retryButton: {
      minHeight: 42,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: 8,
      marginTop: 18,
      paddingHorizontal: 18,
      borderRadius: 13,
      backgroundColor: colors.primary,
    },
    retryButtonText: {
      fontSize: 14,
      fontWeight: "700",
      color: colors.white,
    },
    clearDateButton: {
      alignSelf: "flex-end",
      marginTop: 8,
      paddingHorizontal: 14,
      paddingVertical: 9,
      borderRadius: 12,
      borderWidth: 1,
      borderColor: colors.border,
    },
    clearDateButtonText: {
      fontSize: 13,
      fontWeight: "700",
      color: colors.primary,
    },
    pressed: {
      opacity: 0.75,
    },
  });
}
