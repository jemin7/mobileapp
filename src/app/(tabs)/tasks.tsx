
import { Ionicons } from "@expo/vector-icons";
import { useStatusSwipe } from "../../hooks/useStatusSwipe";
import { useRouter } from "expo-router";
import { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  FlatList,
  RefreshControl,
  StyleSheet,
  View,
} from "react-native";
import LoadingSkeleton from "../../components/LoadingSkeleton";

import {
  AppText as Text,
  AppTextInput as TextInput,
} from "../../components/InterTypography";
import { SafeAreaView } from "react-native-safe-area-context";

import type { TaskProject } from "../../api/tasks";
import { usePullToRefresh } from "../../hooks/usePullToRefresh";
import { useTaskCreationPermissions, useTasks } from "../../hooks/useTasks";
import { useTheme } from "../../theme/ThemeProvider";
import { useManagerScope } from "../../hooks/useManagerScope";
import { formatReadableErrorReason, isModuleAccessDeniedError } from "../../api/client";
import { useCompanySubscription } from "../../hooks/useCompanySubscription";

type TaskStatus = "Completed" | "Open" | "Work In Progress" | "Reopened";

const TASK_STATUSES: TaskStatus[] = [
  "Completed",
  "Open",
  "Work In Progress",
  "Reopened",
];
const TASK_STATUS_FILTERS = [null, ...TASK_STATUSES];

function formatDate(value?: string | null) {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return date.toLocaleDateString(undefined, {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

function getTaskStatusLabel(status?: string | null) {
  const normalized = status?.trim().toLowerCase();

  const labels: Record<string, string> = {
    open: "Open",

    completed: "Completed",
    closed: "Completed",

    wip: "Work In Progress",
    "work in progress": "Work In Progress",
    "in progress": "Work In Progress",
    in_progress: "Work In Progress",
    inprogress: "Work In Progress",

    scheduled: "Scheduled",
    rescheduled: "Rescheduled",

    "on-hold": "On-Hold",
    "on hold": "On-Hold",
    on_hold: "On-Hold",
    onhold: "On-Hold",

    reopen: "Reopened",
    reopened: "Reopened",
    "re-opened": "Reopened",
  };

  return labels[normalized || ""] || status?.trim() || "Unknown status";
}

function getTaskFilterStatus(status?: string | null) {
  const label = getTaskStatusLabel(status);
  switch (label) {
    case "Scheduled":
      return "Open";
    case "Rescheduled":
      return "Reopened";
    case "On-Hold":
      return "Work In Progress";
    default:
      return label;
  }
}

function getTaskStatusCount(
  statusCounts: Record<string, number> | undefined,
  targetStatus: TaskStatus,
) {
  return Object.entries(statusCounts ?? {}).reduce(
    (total, [rawStatus, count]) =>
      getTaskFilterStatus(rawStatus) === targetStatus
        ? total + (Number(count) || 0)
        : total,
    0,
  );
}

function getErrorMessage(error: unknown) {
  if (isModuleAccessDeniedError(error)) {
    return "Task access is not enabled for your account.";
  }
  return formatReadableErrorReason(error, "We couldn't load your tasks. Please try again.");
}

export default function TasksScreen() {
  const router = useRouter();
  const { colors } = useTheme();
  const { hasReportees } = useManagerScope();
  const { canCreate } = useTaskCreationPermissions(hasReportees);
  const [searchQuery, setSearchQuery] = useState("");
  const [serverSearch, setServerSearch] = useState("");
  useEffect(() => {
    const timer = setTimeout(() => setServerSearch(searchQuery.trim()), 250);
    return () => clearTimeout(timer);
  }, [searchQuery]);
  const [statusSelection, setSelectedStatus] = useState<TaskStatus | null>();
  const selectedStatus = statusSelection === undefined ? (hasReportees ? "Open" : null) : statusSelection;
  const statusSwipe = useStatusSwipe(TASK_STATUS_FILTERS, selectedStatus, setSelectedStatus);

  const listOptions = {
    assignedToMe: !hasReportees,
    search: serverSearch,
    limit: 20,
  };
  const { hasModule } = useCompanySubscription();
  const filterLocally = hasModule("SITE_VISIT_TASK") &&
    (selectedStatus === "Open" || selectedStatus === "Reopened" || selectedStatus === "Work In Progress");
  const allTasks = useTasks({
    ...listOptions,
    includeStatusCounts: true,
    loadAllPages: filterLocally,
  });
  const filteredTasks = useTasks({
    ...listOptions,
    enabled: selectedStatus !== null && !filterLocally,
    status: selectedStatus === "Reopened" ? "Reopen" : (selectedStatus ?? undefined),
  });
  const usesAllTasks = selectedStatus === null || filterLocally;
  const {
    data, error, isError, isLoading, isRefetching, refetch,
    hasNextPage, isFetching, isFetchingNextPage, isFetchNextPageError, fetchNextPage,
  } = usesAllTasks ? allTasks : filteredTasks;
  const statusCounts = allTasks.data?.statusCounts;

  const items = data?.items ?? [];
  const tasks = filterLocally
    ? items.filter((task) => getTaskFilterStatus(task.status) === selectedStatus)
    : items;
  const resultCount = filterLocally
    ? hasNextPage
      ? statusCounts && selectedStatus ? getTaskStatusCount(statusCounts, selectedStatus) : undefined
      : tasks.length
    : data?.total ?? tasks.length;
  const loadingMatches = filterLocally && tasks.length === 0 && hasNextPage && !isFetchNextPageError;
  const styles = createStyles(colors);
  const loadMore = () => {
    if (hasNextPage && !isFetching) void fetchNextPage({ cancelRefetch: false });
  };

  const pullToRefresh = usePullToRefresh(() =>
    Promise.all([
      allTasks.refetch({ cancelRefetch: false }),
      usesAllTasks ? undefined : filteredTasks.refetch({ cancelRefetch: false }),
    ]),
  );

  const handleBack = () => {
    if (router.canGoBack()) router.back();
    else router.replace("/(tabs)");
  };

  return (
    <SafeAreaView style={styles.safeArea} edges={["top", "left", "right"]}>
      <View style={styles.container} {...statusSwipe}>
        <View style={styles.header}>
          <Pressable
            onPress={handleBack}
            style={({ pressed }) => [
              styles.backButton,
              pressed && styles.pressed,
            ]}
            accessibilityRole="button"
            accessibilityLabel="Go back"
          >
            <Ionicons name="arrow-back" size={21} color={colors.textPrimary} />
          </Pressable>
          <View style={styles.headerTextContainer}>
            <Text style={styles.title}>
              {hasReportees ? "Team Tasks" : "My Tasks"}
            </Text>
          </View>
          <Pressable
            onPress={() => router.push("/my-task-reports")}
            style={({ pressed }) => [
              styles.myReportsButton,
              pressed && styles.pressed,
            ]}
            accessibilityRole="button"
            accessibilityLabel="Open My Task Reports"
          >
            <Ionicons name="flag-outline" size={16} color={colors.primary} />
            <Text style={styles.myReportsButtonText}>My Reports</Text>
          </Pressable>
        </View>

        <FlatList
          data={tasks}
          keyExtractor={(task) => String(task.id)}
          renderItem={({ item: task }) => (
                <TaskCard
                  task={task}
                  colors={colors}
                  onPress={() =>
                    router.push({
                      pathname: "/task-details",
                      params: { task: JSON.stringify(task) },
                    })
                  }
                  onChat={() =>
                    router.push({
                      pathname: "/task-remark",
                      params: { task: JSON.stringify(task) },
                    })
                  }
                />
          )}
          ItemSeparatorComponent={() => <View style={{ height: 10 }} />}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          onEndReached={isFetchNextPageError ? undefined : loadMore}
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
          contentContainerStyle={[styles.content, canCreate && styles.contentWithCreateButton]}
          ListHeaderComponent={
            <>
          <View style={styles.searchContainer}>
            <Ionicons
              name="search-outline"
              size={20}
              color={colors.textSecondary}
            />
            <TextInput
              value={searchQuery}
              onChangeText={setSearchQuery}
              placeholder="Search tasks by name or code"
              placeholderTextColor={colors.textMuted}
              style={styles.searchInput}
              returnKeyType="search"
              clearButtonMode="while-editing"
              accessibilityLabel="Search tasks"
            />
            {searchQuery.length > 0 && (
              <Pressable
                onPress={() => setSearchQuery("")}
                hitSlop={8}
                accessibilityRole="button"
                accessibilityLabel="Clear task search"
              >
                <Ionicons
                  name="close-circle"
                  size={19}
                  color={colors.textMuted}
                />
              </Pressable>
            )}
          </View>

          <View style={styles.statusSection}>
            <View style={styles.sectionHeader}>
              <Text style={styles.sectionLabel}>Filter by status</Text>
              <Text style={styles.filterHint}>Select one</Text>
            </View>
            <View style={styles.statusScrollContent}>
              {TASK_STATUSES.map((status) => {
                const selected = selectedStatus === status;
                const count = getTaskStatusCount(statusCounts, status);
                return (
                  <Pressable
                    key={status === "Work In Progress" ? "WIP" : status}
                    onPress={() =>
                      setSelectedStatus(
                        selectedStatus === status ? null : status,
                      )
                    }
                    style={({ pressed }) => [
                      styles.statusChip,
                      selected && styles.statusChipSelected,
                      pressed && styles.pressed,
                    ]}
                    accessibilityRole="button"
                    accessibilityState={{ selected }}
                    accessibilityLabel={`Filter tasks by ${status === "Work In Progress" ? "WIP" : status}`}
                  >
                    
                    <Text
                      style={[
                        styles.statusText,
                        selected && styles.statusTextSelected,
                      ]}
                    >
                      {status === "Work In Progress" ? "WIP" : status}
                    </Text>

                    {statusCounts ? (
                      <View
                        style={[
                          styles.statusCountBadge,
                          selected && styles.statusCountBadgeSelected,
                        ]}
                      >
                        <Text
                          style={[
                            styles.statusCountText,
                            selected && styles.statusCountTextSelected,
                          ]}
                        >
                          {count}
                        </Text>
                      </View>
                    ) : null}
                  </Pressable>
                );
              })}
            </View>
          </View>

          <View style={styles.resultsHeader}>
            <View>
              <Text style={styles.resultsTitle}>
                {selectedStatus ?? "Tasks"}
              </Text>
              <Text style={styles.resultsSubtitle}>Tasks in this category</Text>
            </View>
            {!isLoading && !isError && resultCount !== undefined && (
              <View style={styles.resultsCountPill}>
                <Text style={styles.resultsCount}>
                  {resultCount}{" "}
                  {resultCount === 1 ? "task" : "tasks"}
                </Text>
              </View>
            )}
          </View>
            </>
          }
          ListEmptyComponent={
          isLoading || loadingMatches ? (
            <LoadingSkeleton label="Loading tasks" variant="cards" />
          ) : isError && tasks.length === 0 ? (
            <View style={styles.stateCard}>
              <View style={styles.stateIconContainer}>
                <Ionicons
                  name="cloud-offline-outline"
                  size={30}
                  color={colors.textMuted}
                />
              </View>
              <Text style={styles.stateTitle}>Couldn&apos;t load tasks</Text>
              <Text style={styles.stateMessage}>{getErrorMessage(error)}</Text>
              <Pressable
                onPress={() => void refetch()}
                disabled={isRefetching}
                style={({ pressed }) => [
                  styles.retryButton,
                  pressed && styles.pressed,
                  isRefetching && styles.disabledButton,
                ]}
                accessibilityRole="button"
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
                    <Text style={styles.retryButtonText}>Try again</Text>
                  </>
                )}
              </Pressable>
            </View>
          ) : (
            <View style={styles.stateCard}>
              <View style={styles.stateIconContainer}>
                <Ionicons
                  name="clipboard-outline"
                  size={32}
                  color={colors.textMuted}
                />
              </View>
              <Text style={styles.stateTitle}>
                {searchQuery.trim() ? "No matching tasks" : "No tasks found"}
              </Text>
              <Text style={styles.stateMessage}>
                {searchQuery.trim()
                  ? "Try another task name or code, or clear your search."
                  : selectedStatus
                    ? `There are no tasks to show in ${selectedStatus} right now.`
                    : "There are no tasks to show right now."}
              </Text>
              {searchQuery.trim() ? (
                <Pressable
                  onPress={() => setSearchQuery("")}
                  style={({ pressed }) => [
                    styles.clearSearchButton,
                    pressed && styles.pressed,
                  ]}
                >
                  <Text style={styles.clearSearchText}>Clear search</Text>
                </Pressable>
              ) : null}
            </View>

            )
          }
          ListFooterComponent={isFetchingNextPage ? (
                <ActivityIndicator color={colors.primary} accessibilityLabel="Loading more tasks" />
              ) : hasNextPage ? (
                <Pressable onPress={loadMore} disabled={isFetching} accessibilityRole="button">
                  <Text style={styles.paginationNote}>
                    {isFetchNextPageError ? "Retry loading more tasks" : "Load more tasks"}
                  </Text>
                </Pressable>
              ) : undefined}
        />

        {canCreate ? (
          <Pressable
            onPress={() => router.push("/create-task")}
            style={({ pressed }) => [
              styles.createTaskButton,
              pressed && styles.createTaskButtonPressed,
            ]}
            accessibilityRole="button"
            accessibilityLabel="Create task"
          >
            <Ionicons name="add" size={28} color={colors.white} />
          </Pressable>
        ) : null}
      </View>
    </SafeAreaView>
  );
}

function TaskCard({
  task,
  colors,
  onPress,
  onChat,
}: {
  task: TaskProject;
  onPress: () => void;
  onChat: () => void;
  colors: {
    surface: string;
    surfaceSecondary: string;
    textPrimary: string;
    textSecondary: string;
    textMuted: string;
    border: string;
    primary: string;
    primaryLight: string;
    white: string;
    success?: string;
    successBackground?: string;
    warning?: string;
    warningBackground?: string;
    danger?: string;
    dangerBackground?: string;
  };
}) {
  const title = task.taskName?.trim() || "Untitled task";
  const customerName = task.customer?.customerName?.trim() || task.customerName?.trim();
  const siteName = task.site?.branchName?.trim() || task.siteName?.trim();
  const statusLabel = getTaskStatusLabel(task.status);
  const dueDate = formatDate(task.dueAt ?? task.dueDate);
  const styles = createTaskCardStyles(colors);
  const statusVisual = getStatusVisual(statusLabel, colors);
  const priorityVisual = getPriorityVisual(task.priority, colors);

  return (
    <View style={styles.taskCard}>
      <View style={styles.taskCardTopRow}>
        <Pressable
          onPress={onPress}
          style={({ pressed }) => [
            styles.taskMainPressable,
            pressed && { opacity: 0.75 },
          ]}
          accessibilityRole="button"
          accessibilityLabel={[`Open task ${title}`, customerName, siteName].filter(Boolean).join(", ")}
        >
          <View style={styles.taskTitleContainer}>
            <Text style={styles.taskTitle} numberOfLines={1}>
              {title}
            </Text>
            {customerName ? (
              <Text style={styles.taskLocation} numberOfLines={1}>{customerName}</Text>
            ) : null}
            {siteName ? (
              <Text style={styles.taskLocation} numberOfLines={1}>{siteName}</Text>
            ) : null}
          </View>

          <View
            style={[
              styles.taskStatusBadge,
              { backgroundColor: statusVisual.background },
            ]}
          >
            <View
              style={[
                styles.statusDot,
                { backgroundColor: statusVisual.color },
              ]}
            />
            <Text
              style={[styles.taskStatusText, { color: statusVisual.color }]}
              numberOfLines={1}
            >
              {statusLabel}
            </Text>
          </View>
        </Pressable>

        <Pressable
          onPress={onChat}
          hitSlop={8}
          style={styles.chatAction}
          accessibilityRole="button"
          accessibilityLabel="Open task remark"
        >
          <Ionicons
            name="chatbubbles-outline"
            size={18}
            color={colors.primary}
          />
        </Pressable>
      </View>

      {task.priority || dueDate ? (
        <View style={styles.taskMetadata}>
          {task.priority ? (
            <View style={styles.metadataItem}>
              <Ionicons
                name="flag-outline"
                size={13}
                color={priorityVisual.color}
              />
              <Text
                style={[styles.metadataText, { color: priorityVisual.color }]}
              >
                {task.priority}
              </Text>
            </View>
          ) : null}

          {dueDate ? (
            <View style={styles.metadataItem}>
              <Ionicons
                name="calendar-outline"
                size={13}
                color={colors.textSecondary}
              />
              <Text style={styles.metadataText}>Due {dueDate}</Text>
            </View>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

function getStatusVisual(
  status: string,
  colors: {
    primary: string;
    primaryLight: string;
    success?: string;
    successBackground?: string;
    warning?: string;
    warningBackground?: string;
    danger?: string;
    dangerBackground?: string;
    surfaceSecondary: string;
    textSecondary: string;
  },
) {
  const normalized = status.trim().toLowerCase();

  const statusStyles: Record<string, { color: string; background: string }> = {
    completed: {
      color: colors.success ?? colors.primary,
      background: colors.successBackground ?? colors.primaryLight,
    },
    open: {
      color: colors.primary,
      background: colors.primaryLight,
    },
    "work in progress": {
      color: colors.warning ?? colors.primary,
      background: colors.warningBackground ?? colors.primaryLight,
    },
    scheduled: {
      color: colors.primary,
      background: colors.primaryLight,
    },
    rescheduled: {
      color: colors.warning ?? colors.primary,
      background: colors.warningBackground ?? colors.primaryLight,
    },
    "on-hold": {
      color: colors.warning ?? colors.primary,
      background: colors.warningBackground ?? colors.primaryLight,
    },
    reopened: {
      color: colors.danger ?? colors.primary,
      background: colors.dangerBackground ?? colors.primaryLight,
    },
  };

  return (
    statusStyles[normalized] ?? {
      color: colors.textSecondary,
      background: colors.surfaceSecondary,
    }
  );
}

function getPriorityVisual(
  priority: string | null | undefined,
  colors: {
    textSecondary: string;
    warning?: string;
    danger?: string;
    success?: string;
  },
) {
  const normalized = priority?.toLowerCase() ?? "";
  if (normalized.includes("high") || normalized.includes("urgent")) {
    return { color: colors.danger ?? colors.textSecondary };
  }
  if (normalized.includes("medium")) {
    return { color: colors.warning ?? colors.textSecondary };
  }
  if (normalized.includes("low")) {
    return { color: colors.success ?? colors.textSecondary };
  }
  return { color: colors.textSecondary };
}

function createStyles(colors: {
  background: string;
  surface: string;
  surfaceSecondary: string;
  textPrimary: string;
  textSecondary: string;
  textMuted: string;
  border: string;
  primary: string;
  primaryLight: string;
  white: string;
}) {
  return StyleSheet.create({
    safeArea: {
      flex: 1,
      backgroundColor: colors.background,
    },
    container: {
      flex: 1,
      backgroundColor: colors.background,
    },
    header: {
      flexDirection: "row",
      alignItems: "center",
      paddingHorizontal: 16,
      paddingVertical: 10,
      gap: 12,
    },
    backButton: {
      width: 40,
      height: 40,
      borderRadius: 12,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: colors.surface,
    },
    pressed: {
      opacity: 0.7,
    },
    headerTextContainer: {
      flex: 1,
    },
    title: {
      fontSize: 21,
      fontWeight: "800",
      color: colors.textPrimary,
    },
    myReportsButton: {
      flexDirection: "row",
      alignItems: "center",
      gap: 6,
      paddingHorizontal: 11,
      paddingVertical: 8,
      borderRadius: 12,
      backgroundColor: colors.primaryLight,
    },
    myReportsButtonText: {
      fontSize: 12,
      fontWeight: "800",
      color: colors.primary,
    },
    createTaskButton: {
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
    createTaskButtonPressed: {
      opacity: 0.78,
      transform: [{ scale: 0.96 }],
    },
    content: {
      paddingHorizontal: 16,
      paddingTop: 12,
      paddingBottom: 30,
    },
    contentWithCreateButton: {
      paddingBottom: 92,
    },
    searchContainer: {
      minHeight: 48,
      flexDirection: "row",
      alignItems: "center",
      gap: 10,
      paddingHorizontal: 13,
      borderRadius: 13,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.surface,
    },
    searchInput: {
      flex: 1,
      minWidth: 0,
      fontSize: 14,
      color: colors.textPrimary,
      paddingVertical: 8,
    },
    statusSection: {
      marginTop: 20,
    },
    sectionHeader: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      marginBottom: 10,
    },
    sectionLabel: {
      fontSize: 13,
      fontWeight: "800",
      color: colors.textPrimary,
    },
    filterHint: {
      fontSize: 11,
      color: colors.textMuted,
    },

        statusScrollContent: {
      flexDirection: "row",
      flexWrap: "nowrap",
      gap: 4,
    },
    statusChip: {
      flex: 1,
      minWidth: 0,
      justifyContent: "center",
      flexDirection: "row",
      alignItems: "center",
      gap: 2,
      paddingHorizontal: 1,
      paddingVertical: 10,
      borderRadius: 11,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.surface,
    },
    statusChipSelected: {
      backgroundColor: colors.primary,
      borderColor: colors.primary,
    },
    statusText: {
      fontSize: 10,
      fontWeight: "700",
      color: colors.textSecondary,
    },
    statusTextSelected: {
      color: colors.white,
    },
    statusCountBadge: {
      minWidth: 15,
      height: 15,
      paddingHorizontal: 2,
      borderRadius: 999,
      overflow: "hidden",
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: colors.surfaceSecondary,
    },
    statusCountBadgeSelected: {
      backgroundColor: colors.white,
    },
    statusCountText: {
      fontSize: 8,
      fontWeight: "800",
      color: colors.textSecondary,
    },
    statusCountTextSelected: {
      color: colors.primary,
    },
    resultsHeader: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      marginTop: 22,
      marginBottom: 12,
    },
    resultsTitle: {
      fontSize: 17,
      fontWeight: "800",
      color: colors.textPrimary,
    },
    resultsSubtitle: {
      marginTop: 3,
      fontSize: 11,
      color: colors.textSecondary,
    },
    resultsCountPill: {
      paddingHorizontal: 11,
      paddingVertical: 7,
      borderRadius: 10,
      backgroundColor: colors.surfaceSecondary,
    },
    resultsCount: {
      fontSize: 11,
      fontWeight: "700",
      color: colors.textSecondary,
    },
    stateCard: {
      alignItems: "center",
      padding: 24,
      borderRadius: 17,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.surface,
    },
    stateIconContainer: {
      width: 56,
      height: 56,
      borderRadius: 17,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: colors.surfaceSecondary,
      marginBottom: 10,
    },
    stateTitle: {
      fontSize: 16,
      fontWeight: "800",
      color: colors.textPrimary,
      textAlign: "center",
    },
    stateMessage: {
      marginTop: 7,
      fontSize: 12,
      lineHeight: 19,
      color: colors.textSecondary,
      textAlign: "center",
    },
    retryButton: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: 8,
      marginTop: 15,
      paddingHorizontal: 18,
      paddingVertical: 11,
      borderRadius: 11,
      backgroundColor: colors.primary,
    },
    disabledButton: {
      opacity: 0.6,
    },
    retryButtonText: {
      fontSize: 12,
      fontWeight: "800",
      color: colors.white,
    },
    clearSearchButton: {
      marginTop: 14,
      paddingHorizontal: 15,
      paddingVertical: 9,
      borderRadius: 10,
      backgroundColor: colors.primaryLight,
    },
    clearSearchText: {
      fontSize: 12,
      fontWeight: "700",
      color: colors.primary,
    },
    taskList: {
      gap: 12,
    },
    paginationNote: {
      marginTop: 8,
      fontSize: 11,
      color: colors.textSecondary,
      textAlign: "center",
    },
  });
}
function createTaskCardStyles(colors: {
  surface: string;
  surfaceSecondary: string;
  textPrimary: string;
  textSecondary: string;
  textMuted: string;
  border: string;
  primary: string;
  primaryLight: string;
}) {
  return StyleSheet.create({
    taskCard: {
      position: "relative",
      overflow: "hidden",
      padding: 12,
      borderRadius: 17,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
    },

    taskCardTopRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: 8,
      paddingLeft: 3,
    },
    taskMainPressable: {
      flex: 1,
      minWidth: 0,
      flexDirection: "row",
      alignItems: "center",
      gap: 8,
    },
    taskTitleContainer: {
      flex: 1,
      minWidth: 0,
    },
    taskTitle: {
      fontSize: 14,
      lineHeight: 19,
      fontWeight: "800",
      color: colors.textPrimary,
    },
    taskLocation: {
      marginTop: 2,
      fontSize: 12,
      color: colors.textSecondary,
    },
    taskStatusBadge: {
      maxWidth: 112,
      flexDirection: "row",
      alignItems: "center",
      gap: 4,
      paddingHorizontal: 7,
      paddingVertical: 5,
      borderRadius: 9,
    },
    statusDot: {
      width: 6,
      height: 6,
      borderRadius: 3,
    },
    taskStatusText: {
      fontSize: 9,
      fontWeight: "800",
    },
    chatAction: {
      width: 35,
      height: 35,
      borderRadius: 11,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: colors.primaryLight,
    },
    taskMetadata: {
      flexDirection: "row",
      alignItems: "center",
      flexWrap: "wrap",
      gap: 13,
      marginTop: 8,
      paddingLeft: 3,
    },
    metadataItem: {
      flexDirection: "row",
      alignItems: "center",
      gap: 5,
    },
    metadataText: {
      fontSize: 10,
      fontWeight: "700",
      color: colors.textSecondary,
    },
  });
}

