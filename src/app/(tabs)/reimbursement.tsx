
import { useState } from "react";
import { Ionicons } from "@expo/vector-icons";
import CursorListFooter from "../../components/CursorListFooter";
import { useStatusSwipe } from "../../hooks/useStatusSwipe";
import { useRouter } from "expo-router";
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

import { useReimbursements } from "../../hooks/useReimbursement";
import { useTheme } from "../../theme/ThemeProvider";
import EmployeeFeatureGate from "../../components/EmployeeFeatureGate";

type ReimbursementColors = {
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

const REIMBURSEMENT_FILTERS = ["Pending", "Approved", "Settled", "Rejected"] as const;
type ReimbursementFilter = (typeof REIMBURSEMENT_FILTERS)[number];

export default function ReimbursementScreenRoute() {
  return (
    <EmployeeFeatureGate feature="reimbursement">
      <ReimbursementScreen />
    </EmployeeFeatureGate>
  );
}

function ReimbursementScreen() {
  const router = useRouter();
  const { colors } = useTheme();
  const [selectedFilter, setSelectedFilter] =
    useState<ReimbursementFilter>("Pending");
  const [isPullRefreshing, setIsPullRefreshing] = useState(false);
  const styles = createStyles(colors);

  const handleBack = () => {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace("/(tabs)");
    }
  };

  const {
    data: reimbursements = [],
    isLoading,
    isError,
    error,
    refetch,
    isFetching,
    hasNextPage,
    isFetchingNextPage,
    isFetchNextPageError,
    loadMore,
    onListScroll,
    refreshFirstPage,
    isEnabled,
  } = useReimbursements();

  const handlePullRefresh = async () => {
    if (!isEnabled) return;

    setIsPullRefreshing(true);
    try {
      await refreshFirstPage();
    } finally {
      setIsPullRefreshing(false);
    }
  };

  const reimbursementStatusCounts = {
    Pending: reimbursements.filter((item) => item.status === "Pending").length,
    Approved: reimbursements.filter(
      (item) =>
        item.status === "Approved" || item.status === "Partially Approved",
    ).length,
    Settled: reimbursements.filter((item) => item.status === "Paid").length,
    Rejected: reimbursements.filter((item) => item.status === "Rejected")
      .length,
  };

  const statusSwipe = useStatusSwipe(REIMBURSEMENT_FILTERS, selectedFilter, setSelectedFilter, reimbursements.length > 0);
  const filteredReimbursements = reimbursements.filter((item) => {
    switch (selectedFilter) {
      case "Pending":
        return item.status === "Pending";
      case "Approved":
        return (
          item.status === "Approved" || item.status === "Partially Approved"
        );
      case "Settled":
        return item.status === "Paid";
      case "Rejected":
        return item.status === "Rejected";
      default:
        return false;
    }
  });

  const openNewReimbursement = () => router.push("/new-reimbursement");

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
              refreshing={isPullRefreshing}
              onRefresh={() => void handlePullRefresh()}
              tintColor={colors.primary}
              colors={[colors.primary]}
            />
          }
        >
          <View style={styles.header}>
            <Pressable
              onPress={handleBack}
              style={styles.backButton}
              accessibilityRole="button"
              accessibilityLabel="Go back"
              hitSlop={8}
            >
              <Ionicons
                name="arrow-back"
                size={21}
                color={colors.textPrimary}
              />
            </Pressable>
            <View style={styles.headerIcon}>
              <Ionicons
                name="receipt-outline"
                size={23}
                color={colors.primary}
              />
            </View>
            <View style={styles.headerText}>
              <Text style={styles.title}>Reimburse</Text>
            </View>
          </View>

          <View style={styles.sectionHeader}>
            <View>
              <Text style={styles.sectionTitle}>Your claims</Text>
              {!isLoading && !isError ? (
                <Text style={styles.sectionSubtitle}>
                  {reimbursements.length}{" "}
                  {reimbursements.length === 1 ? "request" : "requests"}
                </Text>
              ) : (
                <Text style={styles.sectionSubtitle}>
                  Reimbursement history
                </Text>
              )}
            </View>
            {isFetching && !isLoading && !isPullRefreshing ? (
              <ActivityIndicator size="small" color={colors.primary} />
            ) : null}
          </View>

          {isLoading ? (
            <LoadingSkeleton label="Loading reimbursements" variant="cards" />
          ) : isError ? (
            <StateCard
              icon="cloud-offline-outline"
              title="Couldn't load reimbursements"
              message={
                error instanceof Error && error.message
                  ? error.message
                  : "Try again when the service is available."
              }
              actionLabel="Try again"
              onAction={() => void refetch()}
              loading={isFetching}
              colors={colors}
            />
          ) : reimbursements.length === 0 ? (
            <StateCard
              icon="receipt-outline"
              title="No reimbursement requests"
              message="When you submit an expense claim, it will appear here."
              actionLabel="Create request"
              onAction={openNewReimbursement}
              colors={colors}
            />
          ) : (
            <>
              <View style={styles.filterRow}>
                {REIMBURSEMENT_FILTERS.map(
                  (filter) => {
                    const active = selectedFilter === filter;
                    const count = reimbursementStatusCounts[filter];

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
                  },
                )}
              </View>

              {filteredReimbursements.length === 0 ? (
                <StateCard
                  icon="receipt-outline"
                  title={`No ${selectedFilter.toLowerCase()} claims`}
                  message={`There are no ${selectedFilter.toLowerCase()} reimbursement claims to show.`}
                  colors={colors}
                />
              ) : (
                <View style={styles.list}>
                  {filteredReimbursements.map((reimbursement) => {
                    const itemCount = Array.isArray(reimbursement.items)
                      ? reimbursement.items.length
                      : 0;

                    return (
                      <Pressable
                        key={reimbursement.id}
                        style={({ pressed }) => [styles.card, pressed && styles.cardPressed]}
                        onPress={() =>
                          router.push({
                            pathname: "/reimbursement-details",
                            params: { id: String(reimbursement.id) },
                          })
                        }
                        accessibilityRole="button"
                        accessibilityLabel={`Reimbursement ${reimbursement.id}, ${reimbursement.status}`}
                      >
                        <View style={styles.cardTopRow}>
                          <View style={styles.iconContainer}>
                            <Ionicons
                              name="receipt-outline"
                              size={20}
                              color={colors.primary}
                            />
                          </View>

                          <View style={styles.cardMain}>
                            <Text style={styles.cardTitle} numberOfLines={1}>
                              Claim #{reimbursement.id}
                            </Text>
                            <View style={styles.dateRow}>
                              <Ionicons
                                name="calendar-outline"
                                size={13}
                                color={colors.textMuted}
                              />
                              <Text style={styles.cardDate}>
                                {formatDate(reimbursement.date)}
                              </Text>
                            </View>
                          </View>

                          <StatusPill
                            status={reimbursement.status}
                            colors={colors}
                          />
                        </View>

                        <View style={styles.cardDivider} />

                        <View style={styles.cardBottomRow}>
                          <View>
                            <Text style={styles.itemLabel}>Expense items</Text>
                            <Text style={styles.itemValue}>{itemCount}</Text>
                          </View>

                          <View style={styles.amountContainer}>
                            <Text style={styles.itemLabel}>Claim total</Text>
                            <Text style={styles.amountValue}>
                              {formatCurrency(reimbursement.totalAmount)}
                            </Text>
                          </View>

                          <View style={styles.openIndicator}>
                            <Ionicons
                              name="chevron-forward"
                              size={17}
                              color={colors.textMuted}
                            />
                          </View>
                        </View>
                      </Pressable>
                    );
                  })}
                </View>
              )}
            </>
          )}
          <CursorListFooter hasMore={hasNextPage} loading={isFetchingNextPage} failed={isFetchNextPageError} onLoadMore={loadMore} />
        </ScrollView>

        <Pressable
          onPress={openNewReimbursement}
          style={({ pressed }) => [
            styles.fab,
            pressed && styles.fabPressed,
          ]}
          accessibilityRole="button"
          accessibilityLabel="Create reimbursement request"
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
  colors: ReimbursementColors;
}) {
  const styles = createStyles(colors);

  return (
    <View style={styles.stateCard}>
      <View style={styles.stateIcon}>
        {loading ? (
          <ActivityIndicator size="small" color={colors.primary} />
        ) : (
          <Ionicons name={icon} size={25} color={colors.textMuted} />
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

function StatusPill({
  status,
  colors,
}: {
  status: string;
  colors: ReimbursementColors;
}) {
  const styles = createStyles(colors);
  const normalized = status.trim().toLowerCase();

  let backgroundColor = colors.surfaceSecondary;
  let textColor = colors.textSecondary;

  if (normalized === "pending") {
    backgroundColor = colors.warningBackground;
    textColor = colors.warning;
  } else if (
    normalized === "approved" ||
    normalized === "paid" ||
    normalized === "partially approved"
  ) {
    backgroundColor = colors.successBackground;
    textColor = colors.success;
  } else if (normalized === "rejected") {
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

function formatDate(value: string) {
  if (!value) return "Date unavailable";

  const match = value.match(/^(\d{4}-\d{2}-\d{2})/);
  const date = match ? new Date(`${match[1]}T00:00:00`) : new Date(value);

  if (Number.isNaN(date.getTime())) return value;

  return date.toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

function formatCurrency(value: unknown) {
  if (value === null || value === undefined || value === "") return "₹—";
  const amount = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(amount)) return `₹${String(value)}`;

  return `₹${amount.toLocaleString("en-IN", {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  })}`;
}

function createStyles(colors: ReimbursementColors) {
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
      paddingTop: 14,
      paddingBottom: 92,
    },
    header: {
      flexDirection: "row",
      alignItems: "center",
      marginBottom: 10,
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
      marginRight: 12,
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
      lineHeight: 14,
      fontWeight: "800",
      color: colors.textPrimary,
    },
    sectionHeader: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      marginBottom: 10,
    },
    sectionTitle: {
      fontSize: 18,
      lineHeight: 24,
      fontWeight: "800",
      color: colors.textPrimary,
    },
    sectionSubtitle: {
      marginTop: 3,
      fontSize: 12,
      lineHeight: 17,
      color: colors.textSecondary,
    },
    filterRow: {
      flexDirection: "row",
      gap: 8,
      marginHorizontal: -7,
      marginBottom: 13,
    },
    filterChip: {
      flex: 1,
      minWidth: 0,
      minHeight: 40,
      flexDirection: "row",
      gap: 4,
      paddingHorizontal: 2,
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
      fontSize: 11,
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
      fontSize: 9,
      fontWeight: "800",
      color: colors.textSecondary,
    },
    filterCountTextActive: {
      color: colors.primary,
    },
    list: { gap: 12 },
    card: {
      padding: 15,
      borderRadius: 19,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
    },
    cardPressed: {
      opacity: 0.75,
      transform: [{ scale: 0.99 }],
    },
    cardTopRow: {
      flexDirection: "row",
      alignItems: "center",
    },
    iconContainer: {
      width: 44,
      height: 44,
      borderRadius: 14,
      backgroundColor: colors.primaryLight,
      alignItems: "center",
      justifyContent: "center",
      marginRight: 12,
    },
    cardMain: {
      flex: 1,
      minWidth: 0,
      marginRight: 9,
    },
    cardTitle: {
      fontSize: 15,
      fontWeight: "800",
      color: colors.textPrimary,
    },
    dateRow: {
      flexDirection: "row",
      alignItems: "center",
      marginTop: 5,
      gap: 5,
    },
    cardDate: {
      fontSize: 12,
      color: colors.textSecondary,
    },
    cardDivider: {
      height: 1,
      marginTop: 15,
      backgroundColor: colors.border,
    },
    cardBottomRow: {
      flexDirection: "row",
      alignItems: "flex-end",
      justifyContent: "space-between",
      marginTop: 13,
    },
    itemLabel: {
      fontSize: 11,
      color: colors.textMuted,
      marginBottom: 4,
    },
    itemValue: {
      fontSize: 15,
      fontWeight: "700",
      color: colors.textPrimary,
    },
    amountContainer: {
      alignItems: "flex-end",
      flex: 1,
      marginRight: 10,
    },
    amountValue: {
      fontSize: 18,
      fontWeight: "800",
      color: colors.textPrimary,
    },
    openIndicator: {
      width: 29,
      height: 29,
      borderRadius: 10,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: colors.surfaceSecondary,
    },
    statusPill: {
      maxWidth: 128,
      paddingHorizontal: 9,
      paddingVertical: 5,
      borderRadius: 999,
    },
    statusText: {
      fontSize: 10,
      fontWeight: "800",
    },
    stateCard: {
      minHeight: 180,
      paddingHorizontal: 22,
      paddingVertical: 26,
      borderRadius: 19,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
      alignItems: "center",
      justifyContent: "center",
    },
    stateIcon: {
      width: 50,
      height: 50,
      borderRadius: 17,
      backgroundColor: colors.surfaceSecondary,
      alignItems: "center",
      justifyContent: "center",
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
      marginTop: 6,
      fontSize: 13,
      lineHeight: 19,
      color: colors.textSecondary,
      textAlign: "center",
    },
    stateAction: {
      marginTop: 16,
      paddingHorizontal: 18,
      paddingVertical: 10,
      borderRadius: 12,
      backgroundColor: colors.primaryLight,
      alignItems: "center",
      justifyContent: "center",
    },
    stateActionText: {
      color: colors.primary,
      fontSize: 13,
      fontWeight: "800",
    },
    disabledAction: {
      opacity: 0.6,
    },
    fab: {
      position: "absolute",
      right: 20,
      bottom: 16,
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


