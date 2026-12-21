import { Ionicons } from "@expo/vector-icons";
import { useLocalSearchParams, useRouter } from "expo-router";
import { StatusBar } from "expo-status-bar";
import {
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { formatTaskReportError } from "../../api/taskReports";
import {
  getTaskReportReasonLabel,
  getTaskReportStatusDisplay,
  getTaskReportTypeLabel,
} from "../../api/taskReportsLogic";
import { AppText as Text } from "../../components/InterTypography";
import LoadingSkeleton from "../../components/LoadingSkeleton";
import { usePullToRefresh } from "../../hooks/usePullToRefresh";
import { useMyTaskReportDetail } from "../../hooks/useTaskModeration";
import { useTheme } from "../../theme/ThemeProvider";

function formatDateTime(value?: string | null): string | undefined {
  if (!value) return undefined;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleString(undefined, {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export default function MyTaskReportDetailScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ reportId?: string }>();
  const { colors, theme } = useTheme();
  const styles = createStyles(colors);

  const rawId = Array.isArray(params.reportId)
    ? params.reportId[0]
    : params.reportId;
  const parsedId = Number(rawId);
  const validId =
    typeof rawId === "string" &&
    Number.isSafeInteger(parsedId) &&
    parsedId > 0
      ? parsedId
      : undefined;

  const { data: report, isLoading, isError, error, refetch } =
    useMyTaskReportDetail(validId);
  const pullToRefresh = usePullToRefresh(() => refetch({ cancelRefetch: false }));

  const handleBack = () => {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace("/my-task-reports");
    }
  };

  const statusDisplay = report
    ? getTaskReportStatusDisplay(report.status, theme === "dark")
    : null;

  const taskSummary = report
    ? [report.taskCode, report.taskName].filter(Boolean).join(" · ") ||
      (report.taskId ? `Task #${report.taskId}` : undefined)
    : undefined;

  return (
    <SafeAreaView style={styles.safeArea} edges={["top", "left", "right", "bottom"]}>
      <StatusBar style={theme === "dark" ? "light" : "dark"} />

      <View style={styles.header}>
        <Pressable
          onPress={handleBack}
          style={({ pressed }) => [styles.backButton, pressed && styles.pressed]}
          accessibilityRole="button"
          accessibilityLabel="Go back"
        >
          <Ionicons name="arrow-back" size={21} color={colors.textPrimary} />
        </Pressable>
        <Text accessibilityRole="header" style={styles.headerTitle}>
          Report Details
        </Text>
      </View>

      {!validId ? (
        <View style={styles.emptyState}>
          <Ionicons name="alert-circle-outline" size={38} color={colors.textMuted} />
          <Text style={styles.emptyTitle}>Report unavailable</Text>
          <Pressable onPress={handleBack} style={styles.retryButton}>
            <Text style={styles.retryButtonText}>Back to My Task Reports</Text>
          </Pressable>
        </View>
      ) : isLoading ? (
        <ScrollView contentContainerStyle={styles.content}>
          <LoadingSkeleton label="Loading report details" variant="details" />
        </ScrollView>
      ) : isError || !report ? (
        <View style={styles.emptyState}>
          <Ionicons name="cloud-offline-outline" size={38} color={colors.textMuted} />
          <Text style={styles.emptyTitle}>Unable to load report</Text>
          <Text style={styles.emptyBody}>{formatTaskReportError(error)}</Text>
          <Pressable onPress={() => void refetch()} style={styles.retryButton}>
            <Text style={styles.retryButtonText}>Try again</Text>
          </Pressable>
        </View>
      ) : (
        <ScrollView
          contentContainerStyle={styles.content}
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
          <View style={styles.summaryCard}>
            <View style={styles.topRow}>
              <Text selectable style={styles.reference}>
                {report.reportReference}
              </Text>
              {statusDisplay ? (
                <View
                  style={[
                    styles.statusBadge,
                    { backgroundColor: statusDisplay.backgroundColor },
                  ]}
                >
                  <Text
                    style={[styles.statusBadgeText, { color: statusDisplay.color }]}
                  >
                    {statusDisplay.label} ({statusDisplay.normalized})
                  </Text>
                </View>
              ) : null}
            </View>
            <Text style={styles.typeTitle}>
              {getTaskReportTypeLabel(report.reportType)}
            </Text>
            <Text style={styles.reasonSubtitle}>
              {getTaskReportReasonLabel(report.reason)}
            </Text>
          </View>

          <DetailCard
            title="Report Information"
            rows={[
              ["Task", taskSummary],
              ["Reported User", report.reportedEmployeeName ?? undefined],
              ["Message Preview", report.messagePreview ?? undefined],
              ["Details Submitted", report.description ?? undefined],
              ["Review Remarks", report.reviewRemarks ?? undefined],
            ]}
            styles={styles}
          />

          <DetailCard
            title="Dates"
            rows={[
              ["Submitted At", formatDateTime(report.createdAt)],
              ["Last Updated", formatDateTime(report.updatedAt)],
              ["Reviewed At", formatDateTime(report.reviewedAt)],
              ["Resolved At", formatDateTime(report.resolvedAt)],
            ]}
            styles={styles}
          />
        </ScrollView>
      )}
    </SafeAreaView>
  );
}

function DetailCard({
  title,
  rows,
  styles,
}: {
  title: string;
  rows: [label: string, value: string | undefined][];
  styles: ReturnType<typeof createStyles>;
}) {
  const visible = rows.filter(([, value]) => Boolean(value));
  if (!visible.length) return null;

  return (
    <View style={styles.card}>
      <Text accessibilityRole="header" style={styles.sectionTitle}>
        {title}
      </Text>
      {visible.map(([label, value]) => (
        <View key={label} style={styles.row}>
          <Text style={styles.label}>{label}</Text>
          <Text selectable style={styles.value}>
            {value}
          </Text>
        </View>
      ))}
    </View>
  );
}

function createStyles(colors: ReturnType<typeof useTheme>["colors"]) {
  return StyleSheet.create({
    safeArea: {
      flex: 1,
      backgroundColor: colors.background,
    },
    header: {
      flexDirection: "row",
      alignItems: "center",
      gap: 12,
      paddingHorizontal: 16,
      paddingVertical: 12,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: colors.border,
    },
    backButton: {
      width: 42,
      height: 42,
      borderRadius: 13,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
    },
    headerTitle: {
      fontSize: 20,
      fontWeight: "800",
      color: colors.textPrimary,
    },
    content: {
      padding: 16,
      gap: 12,
      paddingBottom: 28,
    },
    summaryCard: {
      padding: 18,
      borderRadius: 20,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
      gap: 8,
    },
    topRow: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: 10,
      flexWrap: "wrap",
    },
    reference: {
      fontSize: 18,
      fontWeight: "800",
      color: colors.textPrimary,
    },
    statusBadge: {
      paddingHorizontal: 10,
      paddingVertical: 5,
      borderRadius: 999,
    },
    statusBadgeText: {
      fontSize: 11,
      fontWeight: "800",
    },
    typeTitle: {
      fontSize: 14,
      fontWeight: "700",
      color: colors.primary,
    },
    reasonSubtitle: {
      fontSize: 15,
      fontWeight: "700",
      color: colors.textPrimary,
    },
    card: {
      padding: 16,
      borderRadius: 18,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
      gap: 12,
    },
    sectionTitle: {
      fontSize: 15,
      fontWeight: "800",
      color: colors.textPrimary,
    },
    row: {
      gap: 3,
    },
    label: {
      fontSize: 12,
      fontWeight: "600",
      color: colors.textSecondary,
    },
    value: {
      fontSize: 14,
      lineHeight: 20,
      color: colors.textPrimary,
    },
    emptyState: {
      flex: 1,
      alignItems: "center",
      justifyContent: "center",
      paddingHorizontal: 28,
      gap: 10,
    },
    emptyTitle: {
      fontSize: 18,
      fontWeight: "800",
      color: colors.textPrimary,
      textAlign: "center",
    },
    emptyBody: {
      fontSize: 13,
      color: colors.textSecondary,
      textAlign: "center",
    },
    retryButton: {
      marginTop: 8,
      paddingHorizontal: 16,
      paddingVertical: 11,
      borderRadius: 12,
      backgroundColor: colors.primary,
    },
    retryButtonText: {
      fontSize: 13,
      fontWeight: "800",
      color: colors.white,
    },
    pressed: {
      opacity: 0.72,
    },
  });
}
