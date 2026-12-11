import { Ionicons } from "@expo/vector-icons";
import { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { formatTaskReportError } from "../api/taskReports";
import {
  getTaskReportReasonLabel,
  getTaskReportStatusDisplay,
  TASK_REPORT_DESCRIPTION_MAX_LENGTH,
  TASK_REPORT_REASONS,
  validateTaskReportInput,
  type TaskReportReason,
  type TaskReportReceipt,
  type TaskReportTarget,
} from "../api/taskReportsLogic";
import { useSubmitTaskReport } from "../hooks/useTaskModeration";
import { useTheme } from "../theme/ThemeProvider";
import { AppText as Text, AppTextInput as TextInput } from "./InterTypography";

type Colors = ReturnType<typeof useTheme>["colors"];

function formatTimestamp(value?: string | null): string | null {
  if (!value) return null;
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return value;
  return parsed.toLocaleString(undefined, {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function getTargetKey(target: TaskReportTarget | null): string {
  if (!target) return "none";
  if (target.kind === "task-participant") {
    return `participant-${target.taskId}-${target.employeeId}`;
  }
  return `${target.kind}-${target.chatId}`;
}

export default function TaskReportDialog({
  target,
  onClose,
  onViewMyReports,
}: {
  target: TaskReportTarget | null;
  onClose: () => void;
  onViewMyReports?: () => void;
}) {
  const { colors, theme } = useTheme();
  const styles = createStyles(colors);
  const submitMutation = useSubmitTaskReport();
  const busyRef = useRef(false);

  const [reason, setReason] = useState<TaskReportReason | null>(null);
  const [reasonsExpanded, setReasonsExpanded] = useState(false);
  const [description, setDescription] = useState("");
  const [validationError, setValidationError] = useState("");
  const [receipt, setReceipt] = useState<TaskReportReceipt | null>(null);

  const targetKey = getTargetKey(target);

  useEffect(() => {
    setReason(null);
    setReasonsExpanded(false);
    setDescription("");
    setValidationError("");
    setReceipt(null);
    busyRef.current = false;
  }, [targetKey]);

  const isBusy = busyRef.current || submitMutation.isPending;

  const handleClose = () => {
    if (isBusy) return;
    onClose();
  };

  const handleSubmit = async () => {
    if (!target || isBusy) return;

    const validation = validateTaskReportInput({ reason, description });
    if (!validation.isValid) {
      setValidationError(
        validation.errors.reason ??
          validation.errors.description ??
          "Check the report details and try again.",
      );
      return;
    }

    busyRef.current = true;
    setValidationError("");

    try {
      const result = await submitMutation.mutateAsync({
        target,
        input: { reason, description },
      });
      setReceipt(result);
    } catch (error) {
      // Preserve reason and description on failure so the user does not lose their input.
      setValidationError(formatTaskReportError(error));
    } finally {
      busyRef.current = false;
    }
  };

  if (!target) {
    return null;
  }

  const isMessageReport = target.kind === "chat-message";
  const dialogTitle = isMessageReport ? "Report Message" : "Report User";
  const taskLabel = target.taskCode?.trim()
    ? `${target.taskCode.trim()} · ${target.taskTitle}`
    : target.taskTitle;
  const subjectName =
    target.kind === "task-participant" ? target.participantName : target.senderName;
  const formattedTime =
    target.kind !== "task-participant" ? formatTimestamp(target.timestamp) : null;

  const receiptStatusDisplay = receipt
    ? getTaskReportStatusDisplay(receipt.status, theme === "dark")
    : null;

  return (
    <Modal
      visible
      transparent
      animationType="fade"
      onRequestClose={handleClose}
    >
      <KeyboardAvoidingView
        style={styles.overlay}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <SafeAreaView style={styles.safeArea}>
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={handleClose}
            accessible={false}
          />
          <View style={styles.sheet} accessibilityViewIsModal>
            {receipt ? (
              <>
                <View style={styles.headerRow}>
                  <View style={styles.headerTitleWrap}>
                    <Ionicons
                      name={receipt.alreadyReported ? "information-circle" : "checkmark-circle"}
                      size={22}
                      color={receipt.alreadyReported ? colors.warning ?? colors.primary : colors.success ?? colors.primary}
                    />
                    <Text accessibilityRole="header" style={styles.title}>
                      {receipt.alreadyReported
                        ? "You already have an open report"
                        : "Report submitted"}
                    </Text>
                  </View>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Close dialog"
                    onPress={handleClose}
                    style={styles.closeButton}
                  >
                    <Ionicons name="close" size={20} color={colors.textSecondary} />
                  </Pressable>
                </View>

                <View style={styles.contextCard}>
                  <Text style={styles.contextTask}>{taskLabel}</Text>
                  {receipt.reportReference ? (
                    <View style={styles.receiptRow}>
                      <Text style={styles.receiptLabel}>Reference</Text>
                      <Text selectable style={styles.receiptValue}>
                        {receipt.reportReference}
                      </Text>
                    </View>
                  ) : null}
                  {receiptStatusDisplay ? (
                    <View style={styles.receiptRow}>
                      <Text style={styles.receiptLabel}>Status</Text>
                      <View
                        style={[
                          styles.statusBadge,
                          { backgroundColor: receiptStatusDisplay.backgroundColor },
                        ]}
                      >
                        <Text
                          style={[
                            styles.statusBadgeText,
                            { color: receiptStatusDisplay.color },
                          ]}
                        >
                          {receiptStatusDisplay.label} ({receiptStatusDisplay.normalized})
                        </Text>
                      </View>
                    </View>
                  ) : null}
                  <Text style={styles.receiptMessage}>
                    {receipt.alreadyReported
                      ? "You already have an open report for this item. Our moderation team can review it using the reference above."
                      : receipt.message || "Your report has been submitted for review."}
                  </Text>
                </View>

                <View style={styles.footer}>
                  {onViewMyReports ? (
                    <Pressable
                      accessibilityRole="button"
                      onPress={() => {
                        onClose();
                        onViewMyReports();
                      }}
                      style={styles.secondaryButton}
                    >
                      <Text style={styles.secondaryButtonText}>My Task Reports</Text>
                    </Pressable>
                  ) : null}
                  <Pressable
                    accessibilityRole="button"
                    onPress={handleClose}
                    style={styles.primaryButton}
                  >
                    <Text style={styles.primaryButtonText}>Done</Text>
                  </Pressable>
                </View>
              </>
            ) : (
              <>
                <View style={styles.headerRow}>
                  <Text accessibilityRole="header" style={styles.title}>
                    {dialogTitle}
                  </Text>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Close report dialog"
                    disabled={isBusy}
                    onPress={handleClose}
                    style={[styles.closeButton, isBusy && styles.dimmed]}
                  >
                    <Ionicons name="close" size={20} color={colors.textSecondary} />
                  </Pressable>
                </View>

                <ScrollView
                  keyboardShouldPersistTaps="handled"
                  style={styles.scroll}
                  contentContainerStyle={styles.form}
                >
                  <View style={styles.contextCard}>
                    <Text style={styles.contextLabel}>Task</Text>
                    <Text style={styles.contextTask}>{taskLabel}</Text>

                    <Text style={styles.contextLabel}>
                      {target.kind === "task-participant" ? "Participant" : "Sender"}
                    </Text>
                    <Text style={styles.contextSubject}>
                      {subjectName}
                      {target.kind === "task-participant" && target.participantRole
                        ? ` · ${target.participantRole}`
                        : ""}
                    </Text>

                    {formattedTime ? (
                      <>
                        <Text style={styles.contextLabel}>Timestamp</Text>
                        <Text style={styles.contextMeta}>{formattedTime}</Text>
                      </>
                    ) : null}

                    {target.kind !== "task-participant" ? (
                      <>
                        <Text style={styles.contextLabel}>Message Preview</Text>
                        <Text numberOfLines={4} style={styles.messagePreview}>
                          {target.messagePreview}
                        </Text>
                      </>
                    ) : null}
                  </View>

                  <Text style={styles.fieldLabel}>Reason *</Text>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityState={{ expanded: reasonsExpanded, disabled: isBusy }}
                    accessibilityLabel="Report reason"
                    disabled={isBusy}
                    onPress={() => setReasonsExpanded((prev) => !prev)}
                    style={[styles.selectButton, isBusy && styles.dimmed]}
                  >
                    <Text
                      style={[
                        styles.selectText,
                        !reason && { color: colors.textMuted },
                      ]}
                    >
                      {reason ? getTaskReportReasonLabel(reason) : "Select a reason"}
                    </Text>
                    <Ionicons
                      name={reasonsExpanded ? "chevron-up" : "chevron-down"}
                      size={18}
                      color={colors.textSecondary}
                    />
                  </Pressable>

                  {reasonsExpanded ? (
                    <View style={styles.optionsList}>
                      {TASK_REPORT_REASONS.map(([value, label]) => {
                        const selected = value === reason;
                        return (
                          <Pressable
                            key={value}
                            accessibilityRole="radio"
                            accessibilityState={{ checked: selected }}
                            onPress={() => {
                              setReason(value);
                              setReasonsExpanded(false);
                              setValidationError("");
                            }}
                            style={[
                              styles.optionRow,
                              selected && styles.optionRowSelected,
                            ]}
                          >
                            <Text
                              style={[
                                styles.optionText,
                                selected && styles.optionTextSelected,
                              ]}
                            >
                              {label}
                            </Text>
                            {selected ? (
                              <Ionicons name="checkmark" size={19} color={colors.primary} />
                            ) : null}
                          </Pressable>
                        );
                      })}
                    </View>
                  ) : null}

                  <View style={styles.labelRow}>
                    <Text style={styles.fieldLabel}>
                      {reason === "OTHER"
                        ? "Explanation (required for Other) *"
                        : "Additional details (optional)"}
                    </Text>
                    <Text style={styles.charCount}>
                      {description.length}/{TASK_REPORT_DESCRIPTION_MAX_LENGTH}
                    </Text>
                  </View>
                  <TextInput
                    accessibilityLabel="Report details"
                    value={description}
                    onChangeText={(text) => {
                      setDescription(text);
                      if (validationError) setValidationError("");
                    }}
                    editable={!isBusy}
                    maxLength={TASK_REPORT_DESCRIPTION_MAX_LENGTH}
                    multiline
                    placeholder={
                      reason === "OTHER"
                        ? "Explain why you are reporting this..."
                        : "Add optional context for the reviewer..."
                    }
                    placeholderTextColor={colors.textMuted}
                    textAlignVertical="top"
                    style={styles.textArea}
                  />

                  {validationError ? (
                    <Text accessibilityRole="alert" style={styles.errorText}>
                      {validationError}
                    </Text>
                  ) : null}
                </ScrollView>

                <View style={styles.footer}>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityState={{ disabled: isBusy }}
                    disabled={isBusy}
                    onPress={handleClose}
                    style={[styles.secondaryButton, isBusy && styles.dimmed]}
                  >
                    <Text style={styles.secondaryButtonText}>Cancel</Text>
                  </Pressable>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityState={{ disabled: isBusy, busy: isBusy }}
                    disabled={isBusy}
                    onPress={() => void handleSubmit()}
                    style={[styles.primaryButton, isBusy && styles.dimmed]}
                  >
                    {isBusy ? (
                      <ActivityIndicator
                        accessibilityLabel="Submitting report"
                        size="small"
                        color={colors.white}
                      />
                    ) : (
                      <Text style={styles.primaryButtonText}>Submit Report</Text>
                    )}
                  </Pressable>
                </View>
              </>
            )}
          </View>
        </SafeAreaView>
      </KeyboardAvoidingView>
    </Modal>
  );
}

function createStyles(colors: Colors) {
  return StyleSheet.create({
    overlay: {
      flex: 1,
      backgroundColor: "rgba(0,0,0,0.5)",
    },
    safeArea: {
      flex: 1,
      justifyContent: "center",
      alignItems: "center",
      padding: 16,
    },
    sheet: {
      width: "100%",
      maxWidth: 480,
      maxHeight: "90%",
      borderRadius: 22,
      padding: 18,
      backgroundColor: colors.dialogSurface,
      borderWidth: 1,
      borderColor: colors.border,
      gap: 10,
    },
    headerRow: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: 10,
    },
    headerTitleWrap: {
      flex: 1,
      flexDirection: "row",
      alignItems: "center",
      gap: 8,
    },
    title: {
      flex: 1,
      fontSize: 19,
      fontWeight: "800",
      color: colors.textPrimary,
    },
    closeButton: {
      width: 38,
      height: 38,
      borderRadius: 12,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: colors.surfaceSecondary,
    },
    scroll: {
      flexGrow: 0,
      flexShrink: 1,
    },
    form: {
      gap: 10,
      paddingBottom: 4,
    },
    contextCard: {
      padding: 12,
      borderRadius: 14,
      backgroundColor: colors.surfaceSecondary,
      gap: 4,
    },
    contextLabel: {
      marginTop: 4,
      fontSize: 11,
      fontWeight: "700",
      color: colors.textSecondary,
    },
    contextTask: {
      fontSize: 13,
      fontWeight: "800",
      color: colors.textPrimary,
    },
    contextSubject: {
      fontSize: 13,
      fontWeight: "700",
      color: colors.primary,
    },
    contextMeta: {
      fontSize: 12,
      color: colors.textSecondary,
    },
    messagePreview: {
      marginTop: 2,
      padding: 9,
      borderRadius: 10,
      backgroundColor: colors.surface,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: colors.border,
      fontSize: 13,
      lineHeight: 19,
      color: colors.textPrimary,
    },
    labelRow: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: 8,
    },
    fieldLabel: {
      fontSize: 13,
      fontWeight: "700",
      color: colors.textSecondary,
    },
    charCount: {
      fontSize: 11,
      color: colors.textMuted,
    },
    selectButton: {
      minHeight: 46,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: 12,
      paddingHorizontal: 12,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      backgroundColor: colors.surface,
    },
    selectText: {
      flex: 1,
      fontSize: 14,
      fontWeight: "600",
      color: colors.textPrimary,
    },
    optionsList: {
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: 12,
      backgroundColor: colors.surface,
      overflow: "hidden",
    },
    optionRow: {
      minHeight: 44,
      paddingHorizontal: 12,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: colors.border,
    },
    optionRowSelected: {
      backgroundColor: colors.primaryLight,
    },
    optionText: {
      flex: 1,
      fontSize: 13,
      fontWeight: "600",
      color: colors.textPrimary,
    },
    optionTextSelected: {
      color: colors.primary,
      fontWeight: "700",
    },
    textArea: {
      minHeight: 96,
      padding: 12,
      borderRadius: 12,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.surfaceSecondary,
      color: colors.textPrimary,
      fontSize: 13,
    },
    errorText: {
      fontSize: 12,
      fontWeight: "600",
      color: colors.danger,
    },
    receiptRow: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: 10,
      marginTop: 6,
    },
    receiptLabel: {
      fontSize: 12,
      fontWeight: "700",
      color: colors.textSecondary,
    },
    receiptValue: {
      fontSize: 13,
      fontWeight: "800",
      color: colors.textPrimary,
    },
    statusBadge: {
      paddingHorizontal: 9,
      paddingVertical: 4,
      borderRadius: 999,
    },
    statusBadgeText: {
      fontSize: 11,
      fontWeight: "800",
    },
    receiptMessage: {
      marginTop: 8,
      fontSize: 13,
      lineHeight: 19,
      color: colors.textSecondary,
    },
    footer: {
      flexDirection: "row",
      justifyContent: "flex-end",
      alignItems: "center",
      gap: 10,
      marginTop: 4,
    },
    secondaryButton: {
      minHeight: 44,
      paddingHorizontal: 14,
      borderRadius: 12,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: colors.surfaceSecondary,
    },
    secondaryButtonText: {
      fontSize: 13,
      fontWeight: "700",
      color: colors.primary,
    },
    primaryButton: {
      minHeight: 44,
      minWidth: 112,
      paddingHorizontal: 16,
      borderRadius: 12,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: colors.primary,
    },
    primaryButtonText: {
      fontSize: 13,
      fontWeight: "800",
      color: colors.white,
    },
    dimmed: {
      opacity: 0.55,
    },
  });
}
