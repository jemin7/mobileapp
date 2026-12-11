import { Ionicons } from "@expo/vector-icons";
import { useMutation } from "@tanstack/react-query";
import { useRef, useState, type ReactNode } from "react";
import {
  ActivityIndicator, KeyboardAvoidingView, Modal, Platform,
  Pressable, ScrollView, StyleSheet, View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import {
  REPORT_REASONS, safetyErrorMessage, submitSafetyReport,
  type ReportReason, type ReportTarget,
} from "../api/messagingSafety";
import { useMessagingSafety } from "../hooks/useMessagingSafety";
import { useTheme } from "../theme/ThemeProvider";
import { AppText as Text, AppTextInput as TextInput } from "./InterTypography";

type Colors = ReturnType<typeof useTheme>["colors"];
type MenuAction = {
  label: string;
  detail?: string;
  section?: string;
  icon: keyof typeof Ionicons.glyphMap;
  onPress: () => void;
  destructive?: boolean;
  disabled?: boolean;
};

export type SafetyOverlay =
  | { kind: "menu"; title?: string; description?: string; presentation?: "settings" | "task"; actions: MenuAction[] }
  | { kind: "report"; target: ReportTarget };

export default function MessagingSafetyDialog({
  overlay,
  onClose,
  allowBlock = true,
  reportOwnBlock = false,
  onRestrictionRefresh,
}: {
  overlay: SafetyOverlay | null;
  onClose: () => void;
  allowBlock?: boolean;
  reportOwnBlock?: boolean;
  onRestrictionRefresh?: (employeeId: number) => void;
}) {
  const { colors } = useTheme();
  const styles = createStyles(colors);
  const busy = useRef(false);
  const settingsMenu = overlay?.kind === "menu" && overlay.presentation === "settings";
  const taskMenu = overlay?.kind === "menu" && overlay.presentation === "task";
  const compactMenu = overlay?.kind === "menu" && (!overlay.title || settingsMenu);

  function close() {
    if (!busy.current) onClose();
  }

  return (
    <Modal visible={overlay !== null} transparent animationType="fade" onRequestClose={close}>
      <KeyboardAvoidingView
        style={styles.overlay}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <SafeAreaView style={styles.safeArea}>
          {compactMenu || taskMenu ? (
            <Pressable style={StyleSheet.absoluteFill} onPress={close} accessible={false} />
          ) : null}
          <View style={[styles.sheet, compactMenu && styles.compactSheet, settingsMenu && styles.settingsSheet, taskMenu && styles.taskSheet]} accessibilityViewIsModal>
            {overlay?.kind === "menu" ? (
              <>
                {settingsMenu || taskMenu ? (
                  <View style={styles.settingsHeader}>
                    <Text accessibilityRole="header" style={[styles.title, styles.settingsTitle]}>{overlay.title}</Text>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={taskMenu ? "Close Task Remark safety" : "Close Messaging Safety"}
                      onPress={close}
                      style={({ pressed }) => [styles.settingsClose, taskMenu && styles.taskClose, pressed && styles.dimmed]}
                    >
                      <Ionicons name="close" size={21} color={colors.textSecondary} accessible={false} />
                    </Pressable>
                  </View>
                ) : overlay.title ? (
                  <Text accessibilityRole="header" style={styles.title}>{overlay.title}</Text>
                ) : null}
                {overlay.description ? <Text style={taskMenu ? styles.taskDescription : styles.preview}>{overlay.description}</Text> : null}
                <ScrollView style={styles.formScroll} contentContainerStyle={settingsMenu ? styles.settingsActions : compactMenu ? styles.compactActions : undefined}>
                  {overlay.actions.map((action, index) => (
                    <View key={`${index}-${action.label}`}>
                      {taskMenu && action.section ? (
                        <Text accessibilityRole="header" style={styles.taskSectionTitle}>{action.section}</Text>
                      ) : null}
                      <ActionRow
                        styles={styles}
                        action={action}
                        compact={compactMenu && !settingsMenu}
                        navigation={settingsMenu}
                        separated={settingsMenu && index > 0}
                        taskMenu={taskMenu}
                      />
                    </View>
                  ))}
                </ScrollView>
                {settingsMenu || taskMenu ? null : compactMenu ? (
                  <Pressable
                    accessibilityRole="button"
                    onPress={close}
                    style={({ pressed }) => [styles.compactCancel, pressed && styles.dimmed]}
                  >
                    <Text style={styles.primary}>Cancel</Text>
                  </Pressable>
                ) : (
                  <ActionRow styles={styles} action={{ label: "Cancel", icon: "close-outline", onPress: close }} />
                )}
              </>
            ) : null}
            {overlay?.kind === "report" ? (
              <ReportForm
                key={overlay.target.type === "message"
                  ? overlay.target.taskChatId !== undefined
                    ? `task-message-${overlay.target.taskChatId}`
                    : `message-${overlay.target.memoId}`
                  : `employee-${overlay.target.employeeId}`}
                target={overlay.target}
                allowBlock={allowBlock}
                blockedByMe={reportOwnBlock}
                busy={busy}
                onClose={onClose}
                onRestrictionRefresh={onRestrictionRefresh}
                colors={colors}
                styles={styles}
              />
            ) : null}
          </View>
        </SafeAreaView>
      </KeyboardAvoidingView>
    </Modal>
  );
}

function ActionRow({ action, styles, compact, navigation, separated, taskMenu }: {
  action: MenuAction;
  styles: ReturnType<typeof createStyles>;
  compact?: boolean;
  navigation?: boolean;
  separated?: boolean;
  taskMenu?: boolean;
}) {
  const icon = <Ionicons name={action.icon} size={20} color={action.destructive ? styles.danger.color : styles.primary.color} accessible={false} />;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: action.disabled }}
      onPress={action.onPress}
      disabled={action.disabled}
      style={({ pressed }) => [
        styles.row,
        compact && styles.compactRow,
        navigation && styles.settingsRow,
        separated && styles.settingsDivider,
        taskMenu && styles.taskRow,
        taskMenu && pressed && styles.taskRowPressed,
        (action.disabled || pressed) && styles.dimmed,
      ]}
    >
      {compact || taskMenu ? <View style={[styles.iconTile, action.destructive && styles.dangerTile]}>{icon}</View> : icon}
      {taskMenu ? (
        <View style={styles.taskRowCopy}>
          <Text style={[styles.taskActionTitle, action.destructive && styles.danger]}>{action.label}</Text>
          {action.detail ? <Text numberOfLines={2} style={styles.taskDetail}>{action.detail}</Text> : null}
        </View>
      ) : <Text style={[styles.rowLabel, action.destructive && styles.danger]}>{action.label}</Text>}
      {navigation || (taskMenu && !action.destructive && !action.disabled)
        ? <Ionicons name="chevron-forward" size={17} color={styles.muted.color} accessible={false} />
        : null}
    </Pressable>
  );
}

function ReportForm({
  target, allowBlock, blockedByMe, busy, onClose, onRestrictionRefresh, colors, styles,
}: {
  target: ReportTarget;
  allowBlock: boolean;
  blockedByMe: boolean;
  busy: { current: boolean };
  onClose: () => void;
  onRestrictionRefresh?: (employeeId: number) => void;
  colors: Colors;
  styles: ReturnType<typeof createStyles>;
}) {
  const [reason, setReason] = useState<ReportReason | null>(null);
  const [expanded, setExpanded] = useState(false);
  const [description, setDescription] = useState("");
  const [alsoBlock, setAlsoBlock] = useState(false);
  const [feedback, setFeedback] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const { accessToken, enabled, accountKey, queryClient } = useMessagingSafety();
  const submit = useMutation({
    networkMode: "always",
    mutationFn: async () => {
      if (!accessToken || !reason) throw new Error("Missing report details.");
      return submitSafetyReport(target, {
        reason, description: description.trim() || undefined, alsoBlock: allowBlock && alsoBlock && !blockedByMe,
      }, accessToken);
    },
  });

  async function sendReport() {
    if (busy.current || !enabled) return;
    if (!reason) {
      setFeedback("Select a reason for your report.");
      return;
    }
    if (reason === "OTHER" && !description.trim()) {
      setFeedback("Add details when you select Other.");
      return;
    }

    busy.current = true;
    setFeedback("");
    try {
      const receipt = await submit.mutateAsync();
      if (allowBlock && (alsoBlock || receipt.isBlocked)) onRestrictionRefresh?.(target.employeeId);
      void queryClient.invalidateQueries({ queryKey: [...accountKey, "my-reports"] });
      setConfirmation(
        receipt.reportReference ? `Report reference: ${receipt.reportReference}` : "Your report was submitted successfully.",
      );
    } catch (error) {
      setFeedback(safetyErrorMessage(error));
    } finally {
      busy.current = false;
    }
  }

  if (confirmation) {
    return (
      <>
        <Text accessibilityRole="header" style={styles.title}>Report submitted</Text>
        <Text accessibilityRole="alert" selectable style={styles.preview}>{confirmation}</Text>
        <View style={styles.footer}>
          <DialogButton styles={styles} primary disabled={false} onPress={onClose}>Done</DialogButton>
        </View>
      </>
    );
  }

  const isMessage = target.type === "message";
  return (
    <>
      <Text accessibilityRole="header" style={styles.title}>
        {isMessage ? "Report Message" : "Report Employee"}
      </Text>
      <ScrollView keyboardShouldPersistTaps="handled" style={styles.formScroll} contentContainerStyle={styles.form}>
        <Text style={styles.rowLabel}>{target.name}</Text>
        {isMessage ? <Text numberOfLines={3} style={styles.preview}>{target.preview}</Text> : null}

        <Text style={styles.label}>Reason</Text>
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ expanded }}
          accessibilityLabel="Report reason"
          style={styles.select}
          disabled={submit.isPending}
          onPress={() => setExpanded((value) => !value)}
        >
          <Text style={styles.rowLabel}>
            {REPORT_REASONS.find(([value]) => value === reason)?.[1] ?? "Select a reason"}
          </Text>
          <Ionicons name={expanded ? "chevron-up" : "chevron-down"} size={18} color={colors.textSecondary} />
        </Pressable>
        {expanded ? (
          <View style={styles.options}>
            {REPORT_REASONS.map(([value, label]) => (
              <Pressable
                key={value}
                style={styles.row}
                accessibilityRole="radio"
                accessibilityState={{ checked: value === reason }}
                onPress={() => {
                  setReason(value);
                  setExpanded(false);
                  setFeedback("");
                }}
              >
                <Text style={styles.rowLabel}>{label}</Text>
                {value === reason ? <Ionicons name="checkmark" size={20} color={colors.primary} /> : null}
              </Pressable>
            ))}
          </View>
        ) : null}

        <Text style={styles.label}>
          {reason === "OTHER" ? "Additional details (required)" : "Additional details (optional)"}
        </Text>
        <TextInput
          accessibilityLabel="Additional details"
          value={description}
          onChangeText={setDescription}
          editable={!submit.isPending}
          maxLength={2000}
          multiline
          textAlignVertical="top"
          style={styles.input}
        />
        {allowBlock && !blockedByMe ? (
          <Pressable
            style={styles.row}
            accessibilityRole="checkbox"
            accessibilityState={{ checked: alsoBlock, disabled: submit.isPending }}
            disabled={submit.isPending}
            onPress={() => setAlsoBlock((value) => !value)}
          >
            <Ionicons name={alsoBlock ? "checkbox" : "square-outline"} size={22} color={colors.primary} />
            <Text style={styles.rowLabel}>Also Block This Employee</Text>
          </Pressable>
        ) : null}
        {feedback ? <Text accessibilityRole="alert" style={styles.danger}>{feedback}</Text> : null}
      </ScrollView>

      <View style={styles.footer}>
        <DialogButton styles={styles} disabled={submit.isPending} onPress={onClose}>Cancel</DialogButton>
        <DialogButton styles={styles} primary disabled={submit.isPending || !enabled} onPress={() => void sendReport()}>
          {submit.isPending ? <ActivityIndicator accessibilityLabel="Submitting report" color={colors.white} /> : "Submit Report"}
        </DialogButton>
      </View>
    </>
  );
}

function DialogButton({ children, styles, primary, disabled, onPress }: {
  children: ReactNode;
  styles: ReturnType<typeof createStyles>;
  primary?: boolean;
  disabled: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={[styles.button, primary && styles.primaryButton, disabled && styles.dimmed]}
    >
      {typeof children === "string" ? (
        <Text style={primary ? styles.buttonText : styles.primary}>{children}</Text>
      ) : children}
    </Pressable>
  );
}

function createStyles(colors: Colors) {
  return StyleSheet.create({
    overlay: { flex: 1, backgroundColor: "rgba(0,0,0,0.5)" },
    safeArea: { flex: 1, justifyContent: "center", alignItems: "center", padding: 16 },
    sheet: { width: "100%", maxWidth: 480, maxHeight: "100%", borderRadius: 22, padding: 18, backgroundColor: colors.dialogSurface, gap: 8 },
    title: { color: colors.textPrimary, fontSize: 20, fontWeight: "800", marginBottom: 4 },
    row: { minHeight: 46, flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 8 },
    rowLabel: { flex: 1, color: colors.textPrimary, fontSize: 14, fontWeight: "600" },
    primary: { color: colors.primary, fontWeight: "700" },
    danger: { color: colors.danger },
    dimmed: { opacity: 0.55 },
    compactSheet: { maxWidth: 360, padding: 12, gap: 8 },
    compactActions: { gap: 4 },
    compactRow: { minHeight: 54, paddingHorizontal: 8 },
    settingsSheet: { padding: 16, gap: 14 },
    taskSheet: {
      maxWidth: 420,
      maxHeight: "85%",
      padding: 16,
      gap: 10,
      borderColor: colors.border,
      borderWidth: StyleSheet.hairlineWidth,
      borderRadius: 24,
    },
    taskClose: { width: 48, height: 48 },
    taskDescription: { color: colors.textSecondary, fontSize: 13, lineHeight: 19, marginHorizontal: 4 },
    taskSectionTitle: { color: colors.textSecondary, fontSize: 13, fontWeight: "700", marginTop: 12, marginBottom: 4, marginHorizontal: 8 },
    taskRow: { minHeight: 56, paddingVertical: 8, borderRadius: 14, gap: 12 },
    taskRowPressed: { backgroundColor: colors.surfaceSecondary, opacity: 1 },
    taskRowCopy: { flex: 1, minWidth: 0, gap: 2 },
    taskActionTitle: { color: colors.textPrimary, fontSize: 15, fontWeight: "700" },
    taskDetail: { color: colors.textSecondary, fontSize: 13, lineHeight: 18 },
    settingsHeader: { flexDirection: "row", alignItems: "center", gap: 8 },
    settingsTitle: { flex: 1, marginBottom: 0 },
    settingsClose: {
      width: 44, height: 44, borderRadius: 14, alignItems: "center",
      justifyContent: "center", backgroundColor: colors.surfaceSecondary,
    },
    settingsActions: {
      backgroundColor: colors.surface,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: colors.border,
      borderRadius: 14,
    },
    settingsRow: { minHeight: 54, paddingHorizontal: 14, paddingVertical: 10, gap: 12 },
    settingsDivider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
    muted: { color: colors.textMuted },
    iconTile: {
      width: 36, height: 36, borderRadius: 11, alignItems: "center",
      justifyContent: "center", backgroundColor: colors.primaryLight,
    },
    dangerTile: { backgroundColor: colors.dangerBackground },
    compactCancel: {
      minHeight: 46, alignItems: "center", justifyContent: "center",
      borderRadius: 12, backgroundColor: colors.surfaceSecondary,
    },
    formScroll: { flexGrow: 0, flexShrink: 1 },
    form: { gap: 10, paddingBottom: 6 },
    preview: { color: colors.textSecondary, backgroundColor: colors.surfaceSecondary, borderRadius: 10, padding: 10 },
    label: { color: colors.textSecondary, fontSize: 13, fontWeight: "700" },
    select: { minHeight: 46, borderWidth: 1, borderColor: colors.border, borderRadius: 12, paddingHorizontal: 12, flexDirection: "row", gap: 10, alignItems: "center" },
    options: { borderWidth: 1, borderColor: colors.border, borderRadius: 12 },
    input: { minHeight: 96, padding: 12, color: colors.textPrimary, backgroundColor: colors.surfaceSecondary, borderRadius: 12 },
    footer: { flexDirection: "row", justifyContent: "flex-end", gap: 8, flexWrap: "wrap" },
    button: { minHeight: 44, justifyContent: "center", alignItems: "center", paddingHorizontal: 14, borderRadius: 12 },
    primaryButton: { backgroundColor: colors.primary },
    buttonText: { color: colors.white, fontWeight: "700" },
  });
}
