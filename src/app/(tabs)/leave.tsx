import { useCallback, useRef, useState } from "react";
import { Ionicons } from "@expo/vector-icons";
import CursorListFooter from "../../components/CursorListFooter";
import { useStatusSwipe } from "../../hooks/useStatusSwipe";
import { useFocusEffect, useRouter } from "expo-router";
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  View,
} from "react-native";
import LoadingSkeleton from "../../components/LoadingSkeleton";

import { AppText as Text } from "../../components/InterTypography";
import { SafeAreaView } from "react-native-safe-area-context";

import { formatLeaveType } from "../../api/leave";
import { useAttendanceSelfcare } from "../../hooks/useAttendance";
import { useLeaveBalance, usePagedLeaveRequests } from "../../hooks/useLeave";
import { usePullToRefresh } from "../../hooks/usePullToRefresh";
import { useTheme } from "../../theme/ThemeProvider";

type LeaveColors = {
  background: string;
  surface: string;
  surfaceSecondary: string;
  textPrimary: string;
  textSecondary: string;
  textMuted: string;
  border: string;
  primary: string;
  primaryLight: string;
  success: string;
  successBackground: string;
  danger: string;
  dangerBackground: string;
  warning: string;
  warningBackground: string;
  white: string;
};

const LEAVE_FILTERS = ["Pending", "Approved", "Consumed", "Rejected"] as const;
type LeaveFilter = (typeof LEAVE_FILTERS)[number];

export default function LeaveScreen() {
  const router = useRouter();
  const { colors } = useTheme();

  const [selectedFilter, setSelectedFilter] = useState<LeaveFilter>("Pending");
  const { data: selfcare } = useAttendanceSelfcare();

  const styles = createStyles(colors);

  const {
    data: leaveRequests = [],
    isLoading: requestsLoading,
    isError: requestsError,
    isEnabled: requestsEnabled,
    refetch: refetchRequests,
    isFetching: requestsFetching,
    hasNextPage,
    isFetchingNextPage,
    isFetchNextPageError,
    loadMore,
    onListScroll,
    refreshFirstPage,
  } = usePagedLeaveRequests();

  const {
    data: leaveBalance,
    isLoading: balanceLoading,
    isError: balanceError,
    isEnabled: balanceEnabled,
    error: balanceErrorDetails,
    refetch: refetchBalance,
    isFetching: balanceFetching,
  } = useLeaveBalance(selfcare?.pwaShowLeaveBalance !== false);

  const hasFocusedOnceRef = useRef(false);

  const refreshLeave = useCallback(async () => {
    await Promise.all([
      requestsEnabled ? refetchRequests({ cancelRefetch: false }) : undefined,
      balanceEnabled ? refetchBalance({ cancelRefetch: false }) : undefined,
    ]);
  }, [requestsEnabled, balanceEnabled, refetchRequests, refetchBalance]);

  useFocusEffect(
    useCallback(() => {
      if (!hasFocusedOnceRef.current) {
        hasFocusedOnceRef.current = true;
        return;
      }
      void refreshLeave();
    }, [refreshLeave]),
  );

  const pullToRefresh = usePullToRefresh(() =>
    Promise.all([
      refreshFirstPage(),
      balanceEnabled ? refetchBalance({ cancelRefetch: false }) : undefined,
    ]),
  );

  const today = new Date();
  const todayKey = `${today.getFullYear()}-${String(
    today.getMonth() + 1,
  ).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;

  const filteredLeaveRequests = leaveRequests.filter((request) => {
    const isApproved = ["Approved", "Accepted", "Partially Approved"].includes(
      request.status,
    );

    if (selectedFilter === "Pending") {
      return request.status === "Pending" || request.status === "RevokePending";
    }

    if (selectedFilter === "Rejected") {
      return request.status === "Rejected";
    }

    if (!isApproved) return false;

    if (selectedFilter === "Approved") {
      return request.toDateKey >= todayKey;
    }

    return request.toDateKey < todayKey;
  });

  const leaveFilterCounts: Record<LeaveFilter, number> = {
    Pending: leaveRequests.filter(
      (request) =>
        request.status === "Pending" || request.status === "RevokePending",
    ).length,

    Approved: leaveRequests.filter(
      (request) =>
        ["Approved", "Accepted", "Partially Approved"].includes(
          request.status,
        ) && request.toDateKey >= todayKey,
    ).length,

    Consumed: leaveRequests.filter(
      (request) =>
        ["Approved", "Accepted", "Partially Approved"].includes(
          request.status,
        ) && request.toDateKey < todayKey,
    ).length,

    Rejected: leaveRequests.filter((request) => request.status === "Rejected")
      .length,
  };

  const openNewRequest = () => router.push("/new-leave-request");
  const statusSwipe = useStatusSwipe(LEAVE_FILTERS, selectedFilter, setSelectedFilter, leaveRequests.length > 0);

  return (
    <SafeAreaView style={styles.safeArea} edges={["top", "left", "right"]}>
      <View style={styles.container} {...statusSwipe}>
        <ScrollView
          showsVerticalScrollIndicator={false}
          contentContainerStyle={styles.content}
          onScroll={onListScroll}
          scrollEventThrottle={32}
          refreshControl={
            <RefreshControl
              refreshing={pullToRefresh.refreshing}
              onRefresh={pullToRefresh.onRefresh}
              tintColor={colors.primary}
              colors={[colors.primary]}
              progressBackgroundColor={colors.surface}
            />
          }
        >
          <View style={styles.header}>
            <View style={styles.headerIcon}>
              <Ionicons
                name="calendar-clear-outline"
                size={23}
                color={colors.primary}
              />
            </View>
            <View style={styles.headerText}>
              <Text style={styles.title}>Leave</Text>
            </View>
          </View>

          {selfcare?.pwaShowLeaveBalance !== false && (
            <View style={styles.section}>
              <View style={styles.sectionHeader}>
                <View>
                  <Text style={styles.sectionTitle}>Leave balance</Text>
                </View>
              </View>

              {balanceLoading ? (
                <LoadingSkeleton label="Loading leave balance" variant="metrics" count={3} />
              ) : balanceError ? (
                <StateCard
                  icon="cloud-offline-outline"
                  title="Unable to load leave balance"
                  message={balanceErrorDetails?.message?.trim() || "Check your connection and try again."}
                  actionLabel="Try again"
                  onAction={() => void refetchBalance()}
                  loading={balanceFetching}
                  colors={colors}
                />
              ) : !leaveBalance || Object.keys(leaveBalance).length === 0 ? (
                <StateCard
                  icon="wallet-outline"
                  title="No leave balance available"
                  message="Leave balance information isn't available for this account yet."
                  colors={colors}
                />
              ) : (
                <View style={styles.balanceGrid}>
                  <BalanceCard
                    label="Sick"
                    value={getBalanceValue(leaveBalance, [
                      "sick",
                      "sickLeave",
                      "Sick",
                    ])}
                    colors={colors}
                  />
                  <BalanceCard
                    label="Casual"
                    value={getBalanceValue(leaveBalance, [
                      "casual",
                      "casualLeave",
                      "Casual",
                    ])}
                    colors={colors}
                  />
                  <BalanceCard
                    label="Privileged"
                    value={getBalanceValue(leaveBalance, [
                      "privileged",
                      "privilegedLeave",
                      "Privileged",
                    ])}
                    colors={colors}
                  />
                </View>
              )}
            </View>
          )}

          <View style={styles.section}>
            <View style={styles.sectionHeader}>
              <View>
                <Text style={styles.sectionTitle}>Leave requests</Text>
              </View>
            </View>
            {requestsLoading ? (
              <LoadingSkeleton label="Loading leave requests" variant="cards" />
            ) : requestsError ? (
              <StateCard
                icon="cloud-offline-outline"
                title="Unable to load leave requests"
                message="Check your connection and try again when the service is available."
                actionLabel="Try again"
                onAction={() => void refetchRequests()}
                loading={requestsFetching}
                colors={colors}
              />
            ) : leaveRequests.length === 0 ? (
              <StateCard
                icon="document-text-outline"
                title="No leave requests yet"
                message="When you submit a leave application, its details and status will appear here."
                actionLabel="Request leave"
                onAction={openNewRequest}
                colors={colors}
              />
            ) : (
              <>
                <View style={styles.filterRow}>
                  {LEAVE_FILTERS.map((filter) => {
                    const active = selectedFilter === filter;
                    const count = leaveFilterCounts[filter];

                    return (
                      <Pressable
                        key={filter}
                        onPress={() => setSelectedFilter(filter)}
                        style={[
                          styles.filterChip,
                          active && styles.filterChipActive,
                        ]}
                        accessibilityRole="button"
                        accessibilityState={{ selected: active }}
                      >
                        <Text
                          numberOfLines={1}
                          style={[
                            styles.filterText,
                            active && styles.filterTextActive,
                          ]}
                        >
                          {filter}
                        </Text>
                        <View
                          style={[
                            styles.filterCountBadge,
                            active && styles.filterCountBadgeActive,
                          ]}
                        >
                          <Text
                            style={[
                              styles.filterCountText,
                              active && styles.filterCountTextActive,
                            ]}
                          >
                            {count > 99 ? "99+" : count}
                          </Text>
                        </View>
                      </Pressable>
                    );
                  })}
                </View>

                {filteredLeaveRequests.length === 0 ? (
                  <StateCard
                    icon="document-text-outline"
                    title={`No ${selectedFilter.toLowerCase()} leave requests`}
                    message={`There are no ${selectedFilter.toLowerCase()} leave requests to show.`}
                    colors={colors}
                  />
                ) : (
                  <View style={styles.requestList}>
                    {filteredLeaveRequests.map((request) => {
                      const cardStatus = selectedFilter === "Consumed" ? "Consumed" : request.status;
                      const fromDate = formatLeaveDate(request.fromDate);
                      const toDate = formatLeaveDate(request.toDate);
                      const dateText =
                        request.fromDate === request.toDate
                          ? fromDate
                          : `${fromDate} – ${toDate}`;

                      return (
                        <Pressable
                          key={request.id}
                          style={({ pressed }) => [
                            styles.requestCard,
                            pressed && styles.cardPressed,
                          ]}
                          onPress={() =>
                            router.push({
                              pathname: "/leave-details",
                              params: { id: String(request.id) },
                            })
                          }
                          accessibilityRole="button"
                          accessibilityLabel={`${formatLeaveType(request.type)}, ${cardStatus}, ${dateText}`}
                        >
                          <View style={styles.requestIcon}>
                            <Ionicons
                              name="calendar-outline"
                              size={19}
                              color={colors.primary}
                            />
                          </View>

                          <View style={styles.requestInfo}>
                            <View style={styles.cardTopRow}>
                              <Text
                                style={styles.requestType}
                                numberOfLines={1}
                              >
                                {formatLeaveType(request.type)}
                              </Text>
                              <StatusPill
                                status={cardStatus}
                                colors={colors}
                              />
                            </View>

                            <Text style={styles.requestDates} numberOfLines={2}>
                              {dateText}
                            </Text>

                            <Text style={styles.requestDays}>
                              {request.days}{" "}
                              {Number(request.days) === 1 ? "day" : "days"}
                            </Text>
                          </View>

                          <Ionicons
                            name="chevron-forward"
                            size={18}
                            color={colors.textMuted}
                          />
                        </Pressable>
                      );
                    })}
                  </View>
                )}
              </>
            )}
          </View>
          <CursorListFooter hasMore={hasNextPage} loading={isFetchingNextPage} failed={isFetchNextPageError} onLoadMore={loadMore} />
        </ScrollView>

        <Pressable
          onPress={openNewRequest}
          style={({ pressed }) => [
            styles.fab,
            pressed && styles.fabPressed,
          ]}
          accessibilityRole="button"
          accessibilityLabel="Create leave request"
        >
          <Ionicons name="add" size={28} color={colors.white} />
        </Pressable>
      </View>
    </SafeAreaView>
  );
}

function StateCard({
  icon,
  title,
  message,
  actionLabel,
  onAction,
  loading = false,
  colors,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  title: string;
  message: string;
  actionLabel?: string;
  onAction?: () => void;
  loading?: boolean;
  colors: LeaveColors;
}) {
  const styles = createStyles(colors);

  return (
    <View style={styles.stateCard}>
      <View style={styles.stateIcon}>
        {loading ? (
          <ActivityIndicator size="small" color={colors.primary} />
        ) : (
          <Ionicons name={icon} size={24} color={colors.textMuted} />
        )}
      </View>
      <Text style={styles.stateTitle}>{title}</Text>
      <Text style={styles.stateText}>{message}</Text>

      {actionLabel && onAction ? (
        <Pressable
          onPress={onAction}
          disabled={loading}
          style={({ pressed }) => [
            styles.stateAction,
            pressed && !loading && styles.cardPressed,
            loading && styles.disabledAction,
          ]}
          accessibilityRole="button"
        >
          <Text style={styles.stateActionText}>
            {loading ? "Please wait…" : actionLabel}
          </Text>
        </Pressable>
      ) : null}
    </View>
  );
}

function BalanceCard({
  label,
  value,
  colors,
}: {
  label: string;
  value: string;
  colors: LeaveColors;
}) {
  const styles = createStyles(colors);

  return (
    <View style={styles.balanceCard}>
      <Text style={styles.balanceLabel} numberOfLines={1}>
        {label}
      </Text>
      <Text style={styles.balanceValue}>{value}</Text>
      <Text style={styles.balanceUnit}>days</Text>
    </View>
  );
}

function getBalanceValue(balance: Record<string, unknown>, keys: string[]) {
  for (const key of keys) {
    const value = balance[key];

    if (value !== undefined && value !== null && value !== "") {
      if (typeof value === "number") {
        return Number.isInteger(value) ? String(value) : value.toFixed(2);
      }

      if (typeof value === "string" || typeof value === "boolean") {
        return String(value);
      }
    }
  }

  return "—";
}

function StatusPill({
  status,
  colors,
}: {
  status: string;
  colors: LeaveColors;
}) {
  const styles = createStyles(colors);
  const normalized = status.trim().toLowerCase();

  let backgroundColor = colors.surfaceSecondary;
  let textColor = colors.textSecondary;

  if (normalized === "pending" || normalized === "revokepending") {
    backgroundColor = colors.warningBackground;
    textColor = colors.warning;
  } else if (normalized === "consumed") {
    backgroundColor = colors.primaryLight;
    textColor = colors.primary;
  } else if (
    normalized === "approved" ||
    normalized === "accepted" ||
    normalized === "partially approved"
  ) {
    backgroundColor = colors.successBackground;
    textColor = colors.success;
  } else if (normalized === "rejected" || normalized === "revoked") {
    backgroundColor = colors.dangerBackground;
    textColor = colors.danger;
  }

  return (
    <View style={[styles.statusPill, { backgroundColor }]}>
      <Text style={[styles.statusText, { color: textColor }]} numberOfLines={1}>
        {status}
      </Text>
    </View>
  );
}

function formatLeaveDate(value: string) {
  if (!value) return "Date unavailable";

  const dateOnlyMatch = value.match(/^(\d{4}-\d{2}-\d{2})/);
  const date = dateOnlyMatch
    ? new Date(`${dateOnlyMatch[1]}T00:00:00`)
    : new Date(value);

  if (Number.isNaN(date.getTime())) return value;

  return date.toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

function createStyles(colors: LeaveColors) {
  return StyleSheet.create({
    safeArea: {
      flex: 1,
      backgroundColor: colors.background,
    },
    container: {
      flex: 1,
      backgroundColor: colors.background,
    },
    content: {
      paddingHorizontal: 20,
      paddingTop: 12,
      paddingBottom: 92,
    },
    header: {
      flexDirection: "row",
      alignItems: "center",
      marginBottom: 8,
    },
    headerIcon: {
      width: 48,
      height: 48,
      borderRadius: 16,
      alignItems: "center",
      justifyContent: "center",
      marginRight: 13,
      backgroundColor: colors.primaryLight,
    },

    headerText: {
      flex: 1,
    },
    title: {
      fontSize: 20,
      lineHeight: 34,
      fontWeight: "800",
      color: colors.textPrimary,
    },

    section: {
      marginTop: 4,
    },
    sectionHeader: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      marginBottom: 13,
    },
    sectionTitle: {
      fontSize: 18,
      lineHeight: 24,
      fontWeight: "800",
      color: colors.textPrimary,
    },
    filterRow: {
      flexDirection: "row",
      gap: 4,
      marginHorizontal: -7,
      marginBottom: 13,
    },
    filterChip: {
      flex: 1,
      minWidth: 0,
      minHeight: 40,
      flexDirection: "row",
      gap: 2,
      paddingHorizontal: 1,
      paddingVertical: 10,
      borderRadius: 12,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
    },
    filterChipActive: {
      backgroundColor: colors.primary,
      borderColor: colors.primary,
    },
    filterText: {
      fontSize: 10,
      fontWeight: "700",
      color: colors.textSecondary,
    },
    filterTextActive: {
      color: colors.white,
    },
    filterCountBadge: {
      minWidth: 15,
      height: 15,
      paddingHorizontal: 2,
      borderRadius: 999,
      overflow: "hidden",
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: colors.surfaceSecondary,
    },
    filterCountBadgeActive: {
      backgroundColor: colors.white,
    },
    filterCountText: {
      fontSize: 8,
      fontWeight: "800",
      color: colors.textSecondary,
    },
    filterCountTextActive: {
      color: colors.primary,
    },
    balanceGrid: {
      flexDirection: "row",
      flexWrap: "wrap",
      gap: 10,
    },
    balanceCard: {
      flexGrow: 1,
      flexBasis: "30%",
      minWidth: "29%",
      paddingHorizontal: 13,
      paddingVertical: 14,
      borderRadius: 17,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
    },

    balanceLabel: {
      marginBottom: 6,
      fontSize: 12,
      fontWeight: "600",
      color: colors.textSecondary,
    },
    balanceValue: {
      fontSize: 23,
      lineHeight: 28,
      fontWeight: "800",
      color: colors.textPrimary,
    },
    balanceUnit: {
      marginTop: 1,
      fontSize: 11,
      color: colors.textMuted,
    },
    requestList: {
      gap: 11,
    },
    requestCard: {
      flexDirection: "row",
      alignItems: "center",
      paddingHorizontal: 14,
      paddingVertical: 14,
      borderRadius: 17,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
    },
    requestIcon: {
      width: 42,
      height: 42,
      borderRadius: 13,
      alignItems: "center",
      justifyContent: "center",
      marginRight: 12,
      backgroundColor: colors.primaryLight,
    },
    requestInfo: {
      flex: 1,
      minWidth: 0,
      marginRight: 9,
    },
    cardTopRow: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: 8,
    },
    requestType: {
      flex: 1,
      fontSize: 14,
      fontWeight: "800",
      color: colors.textPrimary,
    },
    requestDates: {
      marginTop: 6,
      fontSize: 12,
      lineHeight: 17,
      color: colors.textSecondary,
    },
    requestDays: {
      marginTop: 5,
      fontSize: 12,
      fontWeight: "700",
      color: colors.textPrimary,
    },
    statusPill: {
      maxWidth: 130,
      paddingHorizontal: 9,
      paddingVertical: 5,
      borderRadius: 999,
    },
    statusText: {
      fontSize: 10,
      fontWeight: "800",
    },
    stateCard: {
      minHeight: 170,
      paddingHorizontal: 22,
      paddingVertical: 23,
      borderRadius: 18,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
      alignItems: "center",
      justifyContent: "center",
    },
    stateIcon: {
      width: 48,
      height: 48,
      borderRadius: 16,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: colors.surfaceSecondary,
    },
    stateTitle: {
      marginTop: 12,
      fontSize: 15,
      lineHeight: 21,
      fontWeight: "800",
      color: colors.textPrimary,
      textAlign: "center",
    },
    stateText: {
      marginTop: 5,
      fontSize: 12,
      lineHeight: 18,
      color: colors.textSecondary,
      textAlign: "center",
    },
    stateAction: {
      minHeight: 38,
      marginTop: 14,
      paddingHorizontal: 15,
      paddingVertical: 9,
      borderRadius: 12,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: colors.primaryLight,
    },
    stateActionText: {
      fontSize: 12,
      fontWeight: "800",
      color: colors.primary,
    },
    disabledAction: {
      opacity: 0.6,
    },
    cardPressed: {
      opacity: 0.75,
      transform: [{ scale: 0.99 }],
    },
    fab: {
      position: "absolute",
      bottom: 16,
      right: 20,
      width: 58,
      height: 58,
      borderRadius: 29,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: colors.primary,
      elevation: 6,
      shadowColor: "#000",
      shadowOffset: { width: 0, height: 4 },
      shadowOpacity: 0.18,
      shadowRadius: 8,
    },
    fabPressed: {
      opacity: 0.78,
      transform: [{ scale: 0.96 }],
    },
  });
}

