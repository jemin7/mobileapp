import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { StatusBar } from "expo-status-bar";
import {
  FlatList,
  Pressable,
  RefreshControl,
  StyleSheet,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { formatTaskReportError } from "../api/taskReports";
import {
  getTaskReportReasonLabel,
  getTaskReportStatusDisplay,
  getTaskReportTypeLabel,
  type TaskReportSummary,
} from "../api/taskReportsLogic";
import { AppText as Text } from "../components/InterTypography";
import LoadingSkeleton from "../components/LoadingSkeleton";
import { usePullToRefresh } from "../hooks/usePullToRefresh";
import { useMyTaskReports } from "../hooks/useTaskModeration";
import { useTheme } from "../theme/ThemeProvider";

function formatReportDate(value?: string | null): string {
  if (!value) return "—";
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

export default function MyTaskReportsScreen() {
  const router = useRouter();
  const { colors, theme } = useTheme();
  const styles = createStyles(colors);
  const { data, isLoading, isError, error, refetch } =
    useMyTaskReports();
  const pullToRefresh = usePullToRefresh(() => refetch({ cancelRefetch: false }));

  const reports = data ?? [];

  const handleBack = () => {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace("/(tabs)/tasks");
    }
  };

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
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text accessibilityRole="header" style={styles.headerTitle}>
            My Task Reports
          </Text>
          <Text style={styles.headerSubtitle}>
            Reports you submitted from task chats and participants
          </Text>
        </View>
      </View>

      <FlatList
        data={reports}
        keyExtractor={(item) => String(item.id)}
        contentContainerStyle={styles.listContent}
        ItemSeparatorComponent={() => <View style={{ height: 10 }} />}
        refreshControl={
          <RefreshControl
            refreshing={pullToRefresh.refreshing}
            onRefresh={pullToRefresh.onRefresh}
            tintColor={colors.primary}
            colors={[colors.primary]}
            progressBackgroundColor={colors.surface}
          />
        }
        renderItem={({ item }) => (
          <ReportCard
            report={item}
            isDark={theme === "dark"}
            colors={colors}
            onPress={() =>
              router.push({
                pathname: "/my-task-report/[reportId]",
                params: { reportId: String(item.id) },
              })
            }
          />
        )}
        ListEmptyComponent={
          isLoading ? (
            <LoadingSkeleton label="Loading task reports" variant="cards" />
          ) : isError ? (
            <View style={styles.stateCard}>
              <Ionicons name="cloud-offline-outline" size={32} color={colors.textMuted} />
              <Text style={styles.stateTitle}>Unable to load reports</Text>
              <Text style={styles.stateMessage}>{formatTaskReportError(error)}</Text>
              <Pressable
                onPress={() => void refetch()}
                style={styles.retryButton}
                accessibilityRole="button"
              >
                <Text style={styles.retryButtonText}>Try again</Text>
              </Pressable>
            </View>
          ) : (
            <View style={styles.stateCard}>
              <Ionicons name="flag-outline" size={32} color={colors.textMuted} />
              <Text style={styles.stateTitle}>No reports submitted</Text>
              <Text style={styles.stateMessage}>
                Reports you submit from Task Chat or Task Participants will appear here with their status.
              </Text>
            </View>
          )
        }
      />
    </SafeAreaView>
  );
}

function ReportCard({
  report,
  isDark,
  colors,
  onPress,
}: {
  report: TaskReportSummary;
  isDark: boolean;
  colors: ReturnType<typeof useTheme>["colors"];
  onPress: () => void;
}) {
  const styles = createStyles(colors);
  const statusDisplay = getTaskReportStatusDisplay(report.status, isDark);
  const taskLabel = [report.taskCode, report.taskName]
    .filter(Boolean)
    .join(" · ") || (report.taskId ? `Task #${report.taskId}` : null);

  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [styles.card, pressed && styles.pressed]}
      accessibilityRole="button"
      accessibilityLabel={`Open report ${report.reportReference}`}
    >
      <View style={styles.cardTopRow}>
        <Text style={styles.referenceText} numberOfLines={1}>
          {report.reportReference}
        </Text>
        <View
          style={[
            styles.statusBadge,
            { backgroundColor: statusDisplay.backgroundColor },
          ]}
        >
          <Text style={[styles.statusBadgeText, { color: statusDisplay.color }]}>
            {statusDisplay.label}
          </Text>
        </View>
      </View>

      <View style={styles.metaChips}>
        <View style={styles.typePill}>
          <Text style={styles.typePillText}>
            {getTaskReportTypeLabel(report.reportType)}
          </Text>
        </View>
        <Text style={styles.reasonText} numberOfLines={1}>
          {getTaskReportReasonLabel(report.reason)}
        </Text>
      </View>

      {taskLabel ? (
        <Text style={styles.taskInfo} numberOfLines={1}>
          {taskLabel}
        </Text>
      ) : null}

      <View style={styles.dateRow}>
        <Text style={styles.dateText}>
          Submitted {formatReportDate(report.createdAt)}
        </Text>
        <Ionicons name="chevron-forward" size={16} color={colors.textMuted} />
      </View>
    </Pressable>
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
    headerSubtitle: {
      marginTop: 2,
      fontSize: 12,
      color: colors.textSecondary,
    },
    listContent: {
      flexGrow: 1,
      padding: 16,
      paddingBottom: 28,
    },
    card: {
      padding: 15,
      borderRadius: 17,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
      gap: 8,
    },
    cardTopRow: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: 8,
    },
    referenceText: {
      flex: 1,
      fontSize: 15,
      fontWeight: "800",
      color: colors.textPrimary,
    },
    statusBadge: {
      paddingHorizontal: 10,
      paddingVertical: 4,
      borderRadius: 999,
    },
    statusBadgeText: {
      fontSize: 11,
      fontWeight: "800",
    },
    metaChips: {
      flexDirection: "row",
      alignItems: "center",
      gap: 8,
      flexWrap: "wrap",
    },
    typePill: {
      paddingHorizontal: 8,
      paddingVertical: 3,
      borderRadius: 8,
      backgroundColor: colors.primaryLight,
    },
    typePillText: {
      fontSize: 11,
      fontWeight: "700",
      color: colors.primary,
    },
    reasonText: {
      flexShrink: 1,
      fontSize: 13,
      fontWeight: "700",
      color: colors.textPrimary,
    },
    taskInfo: {
      fontSize: 12,
      color: colors.textSecondary,
    },
    dateRow: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      paddingTop: 4,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: colors.border,
    },
    dateText: {
      fontSize: 11,
      color: colors.textMuted,
    },
    stateCard: {
      padding: 24,
      borderRadius: 18,
      alignItems: "center",
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
      gap: 8,
    },
    stateTitle: {
      fontSize: 16,
      fontWeight: "800",
      color: colors.textPrimary,
      textAlign: "center",
    },
    stateMessage: {
      fontSize: 13,
      lineHeight: 19,
      color: colors.textSecondary,
      textAlign: "center",
    },
    retryButton: {
      marginTop: 8,
      paddingHorizontal: 16,
      paddingVertical: 10,
      borderRadius: 11,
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
