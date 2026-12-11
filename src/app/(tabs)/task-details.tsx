import { Ionicons } from "@expo/vector-icons";
import { useQuery } from "@tanstack/react-query";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { useCallback } from "react";
import { Pressable, ScrollView, StyleSheet, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import {
  getTaskProject,
  isSiteVisitTaskType,
  type TaskProject,
} from "../../api/tasks";
import { useAuth } from "../../auth/AuthProvider";
import { AppText as Text } from "../../components/InterTypography";
import TaskSiteVisitCard from "../../components/TaskSiteVisitCard";
import { useTaskCommunicationStatus } from "../../hooks/useTaskModeration";
import { useTheme } from "../../theme/ThemeProvider";

function parseTask(value?: string): TaskProject | null {
  if (!value) return null;

  try {
    const parsed: unknown = JSON.parse(value);

    if (typeof parsed === "object" && parsed !== null && "id" in parsed) {
      return parsed as TaskProject;
    }
  } catch {
    return null;
  }

  return null;
}

function formatDate(value?: string | null) {
  if (!value) return undefined;

  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return undefined;

  return date.toLocaleString(undefined, {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export default function TaskDetailsScreen() {
  const router = useRouter();
  const { colors } = useTheme();
  const { user, accessToken } = useAuth();
  const params = useLocalSearchParams<{ task?: string }>();
  const rawTask = Array.isArray(params.task) ? params.task[0] : params.task;
  const initialTask = parseTask(rawTask);
  const styles = createStyles(colors);

  const numericTaskId =
    initialTask != null &&
    Number.isSafeInteger(Number(initialTask.id)) &&
    Number(initialTask.id) > 0
      ? Number(initialTask.id)
      : null;
  const employeeId = user?.employee?.id ?? null;

  const taskQuery = useQuery({
    queryKey: ["tasks", "detail", numericTaskId, user?.id, employeeId, user?.companyID],
    enabled: Boolean(numericTaskId && user && accessToken),
    queryFn: ({ signal }) => {
      if (!numericTaskId || !user || !accessToken) {
        throw new Error("Task unavailable.");
      }
      return getTaskProject(numericTaskId, user, accessToken, signal);
    },
    staleTime: 0,
    retry: 1,
  });

  const task = taskQuery.data ?? initialTask;
  const refetchTask = taskQuery.refetch;
  const {
    status: communicationStatus,
    isSuspended,
    formattedCountdown,
    isVerifyingRecovery,
    refreshCommunicationStatus,
  } = useTaskCommunicationStatus(numericTaskId, taskQuery.data?.communicationStatus);

  useFocusEffect(
    useCallback(() => {
      if (numericTaskId && user && accessToken) {
        void refetchTask({ cancelRefetch: false });
        void refreshCommunicationStatus();
      }
    }, [accessToken, numericTaskId, refetchTask, refreshCommunicationStatus, user]),
  );

  const handleBack = () => {
    if (router.canGoBack()) router.back();
    else router.replace("/tasks");
  };

  const creator = task?.createdByEmployee;
  const employeeName = [creator?.employeeFirstName, creator?.employeeLastName]
    .map((part) => part?.trim())
    .filter(Boolean)
    .join(" ");
  const createdBy = employeeName || task?.createdByName?.trim() || creator?.employeeID;
  const siteName = task?.site?.branchName?.trim() || task?.siteName?.trim();
  const siteAddress = task?.site?.address?.trim() || task?.siteAddress?.trim();
  const contacts = (task?.contacts ?? [])
    .map((contact) =>
      [contact.contactName, contact.designation, contact.contactNumber, contact.contactEmail]
        .map((part) => part?.trim())
        .filter(Boolean)
        .join("\n"),
    )
    .filter(Boolean)
    .join("\n\n");
  const tags = [
    ...new Set((task?.projectTags ?? []).flatMap(({ tag }) => tag?.name?.trim() || [])),
  ];
  const customer = task?.customer?.customerName?.trim() || task?.customerName?.trim();
  const status = task?.status?.trim();
  const priority = task?.priority?.trim();
  const dueDate = formatDate(task?.dueAt ?? task?.dueDateTime ?? task?.dueDate);
  const description = task?.description?.trim();

  const taskTitle = task?.taskName?.trim() || (task ? `Task #${task.id}` : "Task");
  const suspension = communicationStatus?.suspension;
  const suspensionExpiry = formatDate(suspension?.expiresAt);

  return (
    <SafeAreaView style={styles.safeArea} edges={["top", "left", "right"]}>
      <View style={styles.header}>
        <Pressable
          onPress={handleBack}
          style={styles.backButton}
          accessibilityRole="button"
          accessibilityLabel="Go back"
        >
          <Ionicons name="arrow-back" size={21} color={colors.textPrimary} />
        </Pressable>
        <Text accessibilityRole="header" style={styles.headerTitle}>
          Task Details
        </Text>
      </View>

      {!task ? (
        <View style={styles.emptyState}>
          <Ionicons name="alert-circle-outline" size={42} color={colors.textMuted} />
          <Text style={styles.emptyTitle}>Task unavailable</Text>
          <Text style={styles.detailValue}>Return to My Tasks and select a task again.</Text>
          <Pressable onPress={handleBack} style={styles.primaryButton} accessibilityRole="button">
            <Text style={styles.primaryButtonText}>Back to My Tasks</Text>
          </Pressable>
        </View>
      ) : (
        <ScrollView contentContainerStyle={styles.content}>
          {isSuspended ? (
            <View style={styles.suspensionCard} accessibilityRole="alert">
              <View style={styles.suspensionHeading}>
                <Ionicons name="ban-outline" size={18} color={colors.danger} />
                <Text style={styles.suspensionTitle}>
                  Task Messaging Temporarily Suspended
                </Text>
              </View>
              <Text style={styles.suspensionBody}>
                {suspension?.durationMinutes
                  ? `Duration: ${suspension.durationMinutes} min`
                  : "Posting messages and attachments is temporarily disabled in this task."}
                {suspensionExpiry ? ` · Expires: ${suspensionExpiry}` : ""}
              </Text>
              <Text style={styles.suspensionCountdown}>
                {isVerifyingRecovery
                  ? "Verifying restored access..."
                  : `Time remaining: ${formattedCountdown}`}
              </Text>
            </View>
          ) : null}

          <View style={styles.summaryCard}>
            <Text accessibilityRole="header" style={styles.taskTitle}>
              {taskTitle}
            </Text>
            <Text style={styles.taskCode}>Task ID · {task.taskCode || task.id}</Text>
            {status || priority ? (
              <View style={styles.chipRow}>
                {status ? <Text style={styles.statusChip}>{status}</Text> : null}
                {priority ? (
                  <View style={styles.priorityChip}>
                    <Ionicons name="flag-outline" size={14} color={colors.textSecondary} />
                    <Text style={styles.chipLabel}>{priority} priority</Text>
                  </View>
                ) : null}
              </View>
            ) : null}
            {dueDate ? (
              <View style={styles.dueRow}>
                <Ionicons name="calendar-outline" size={19} color={colors.primary} />
                <View style={styles.detailRow}>
                  <Text style={styles.detailLabel}>Due date</Text>
                  <Text style={styles.detailValue}>{dueDate}</Text>
                </View>
              </View>
            ) : null}

            <Pressable
              onPress={() =>
                router.push({
                  pathname: "/task-remark",
                  params: { task: JSON.stringify(task) },
                })
              }
              style={styles.chatCtaButton}
              accessibilityRole="button"
            >
              <Ionicons name="chatbubbles-outline" size={18} color={colors.white} />
              <Text style={styles.chatCtaText}>Open Task Remark</Text>
            </Pressable>
          </View>

          <DetailGroup
            title="Site details"
            rows={[
              ["Customer", customer],
              ["Site name", siteName],
              ["Site address", siteAddress],
              ["Customer contacts", contacts],
            ]}
            styles={styles}
          />

          {isSiteVisitTaskType(task.taskType) &&
          Number.isSafeInteger(Number(task.id)) &&
          Number(task.id) > 0 ? (
            <TaskSiteVisitCard key={task.id} taskId={Number(task.id)} />
          ) : null}

          {tags.length ? (
            <View style={styles.card}>
              <Text accessibilityRole="header" style={styles.sectionTitle}>
                Tags
              </Text>
              <View style={styles.chipRow}>
                {tags.map((tag) => (
                  <Text key={tag} style={styles.tagChip}>
                    {tag}
                  </Text>
                ))}
              </View>
            </View>
          ) : null}

          {description ? (
            <View style={styles.card}>
              <Text accessibilityRole="header" style={styles.sectionTitle}>
                Description
              </Text>
              <Text selectable style={styles.detailValue}>
                {description}
              </Text>
            </View>
          ) : null}

          <DetailGroup
            title="Activity"
            rows={[
              ["Created by", createdBy],
              ["Created at", formatDate(task.createdAt)],
              ["Last updated at", formatDate(task.updatedAt)],
            ]}
            styles={styles}
          />
        </ScrollView>
      )}
    </SafeAreaView>
  );
}

function DetailGroup({
  title,
  rows,
  styles,
}: {
  title: string;
  rows: [label: string, value: string | null | undefined][];
  styles: ReturnType<typeof createStyles>;
}) {
  const visibleRows = rows.filter(([, value]) => Boolean(value));
  if (!visibleRows.length) return null;

  return (
    <View style={styles.card}>
      <Text accessibilityRole="header" style={styles.sectionTitle}>
        {title}
      </Text>
      {visibleRows.map(([label, value]) => (
        <View key={label} style={styles.detailRow}>
          <Text style={styles.detailLabel}>{label}</Text>
          <Text selectable style={styles.detailValue}>
            {value}
          </Text>
        </View>
      ))}
    </View>
  );
}

function createStyles(colors: ReturnType<typeof useTheme>["colors"]) {
  return StyleSheet.create({
    safeArea: { flex: 1, backgroundColor: colors.background },
    header: {
      minHeight: 68,
      flexDirection: "row",
      alignItems: "center",
      gap: 13,
      paddingHorizontal: 18,
      paddingVertical: 10,
    },
    backButton: {
      width: 44,
      height: 44,
      alignItems: "center",
      justifyContent: "center",
      borderRadius: 14,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
    },
    headerTitle: { flex: 1, fontSize: 21, fontWeight: "800", color: colors.textPrimary },
    content: { paddingHorizontal: 16, paddingBottom: 24, gap: 12 },
    suspensionCard: {
      padding: 14,
      borderRadius: 16,
      backgroundColor: colors.dangerBackground,
      borderWidth: 1,
      borderColor: colors.danger,
      gap: 4,
    },
    suspensionHeading: { flexDirection: "row", alignItems: "center", gap: 6 },
    suspensionTitle: { fontSize: 13, fontWeight: "800", color: colors.danger },
    suspensionBody: { fontSize: 12, color: colors.textPrimary, lineHeight: 18 },
    suspensionCountdown: { fontSize: 12, fontWeight: "800", color: colors.danger },
    card: {
      padding: 16,
      gap: 12,
      borderRadius: 18,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
    },
    summaryCard: {
      padding: 18,
      gap: 10,
      borderRadius: 20,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
    },
    taskTitle: { fontSize: 25, lineHeight: 32, fontWeight: "800", color: colors.textPrimary },
    taskCode: { fontSize: 12, color: colors.textSecondary, fontWeight: "600" },
    chipRow: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8 },
    statusChip: {
      paddingHorizontal: 11,
      paddingVertical: 6,
      borderRadius: 14,
      backgroundColor: colors.primaryLight,
      color: colors.primary,
      fontSize: 12,
      fontWeight: "700",
    },
    priorityChip: {
      flexDirection: "row",
      alignItems: "center",
      gap: 5,
      paddingHorizontal: 10,
      paddingVertical: 6,
      borderRadius: 14,
      backgroundColor: colors.surfaceSecondary,
    },
    chipLabel: { fontSize: 12, fontWeight: "700", color: colors.textSecondary },
    tagChip: {
      paddingHorizontal: 10,
      paddingVertical: 6,
      borderRadius: 14,
      backgroundColor: colors.surfaceSecondary,
      color: colors.textPrimary,
      fontSize: 13,
    },
    dueRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: 10,
      marginTop: 4,
      paddingTop: 12,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: colors.border,
    },
    chatCtaButton: {
      marginTop: 4,
      minHeight: 44,
      borderRadius: 12,
      backgroundColor: colors.primary,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: 8,
    },
    chatCtaText: {
      fontSize: 13,
      fontWeight: "800",
      color: colors.white,
    },
    sectionTitle: { fontSize: 16, fontWeight: "800", color: colors.textPrimary },
    detailRow: { gap: 3 },
    detailLabel: { fontSize: 12, fontWeight: "600", color: colors.textSecondary },
    detailValue: { fontSize: 14, lineHeight: 21, color: colors.textPrimary },
    emptyState: { flex: 1, alignItems: "center", justifyContent: "center", paddingHorizontal: 28 },
    emptyTitle: { marginTop: 14, marginBottom: 8, fontSize: 19, fontWeight: "800", color: colors.textPrimary },
    primaryButton: {
      marginTop: 20,
      paddingHorizontal: 18,
      paddingVertical: 13,
      borderRadius: 13,
      backgroundColor: colors.primary,
    },
    primaryButtonText: { fontSize: 13, fontWeight: "800", color: colors.white },
  });
}
