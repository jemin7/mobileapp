import { Ionicons } from "@expo/vector-icons";
import { StatusBar } from "expo-status-bar";
import { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
  useWindowDimensions,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import {
  formatEffectiveDate,
  type PolicyDetailItem,
} from "../api/userPolicies";
import { useTheme } from "../theme/ThemeProvider";
import { AppText as Text } from "./InterTypography";
import { UserPolicyHtmlBody } from "./UserPolicyList";

const GPS_CONSENT_CHECKBOX_LABEL =
  "I confirm that I have read and understood the GPS Attendance Disclosure and consent to the collection and processing of my GPS location for attendance purposes as described in this policy.";

export type GpsConsentModalProps = {
  visible: boolean;
  policy: PolicyDetailItem | null;
  error?: string;
  versionResetToken?: number;
  onCancel: () => void;
  onAccept: () => Promise<void>;
};

export function GpsConsentModal({
  visible,
  policy,
  error = "",
  versionResetToken = 0,
  onCancel,
  onAccept,
}: GpsConsentModalProps) {
  const { colors, theme } = useTheme();
  const { width, height } = useWindowDimensions();

  const [checked, setChecked] = useState(false);
  const [busy, setBusy] = useState(false);
  const [localError, setLocalError] = useState("");
  const submittingRef = useRef(false);

  const policyVersionKey = policy
    ? `${policy.moduleName}:${policy.policyId}:${policy.version}`
    : "";

  // Always start unchecked and reset whenever the policy version changes or modal reopens.
  useEffect(() => {
    setChecked(false);
  }, [policyVersionKey, versionResetToken, visible]);

  useEffect(() => {
    if (!visible) {
      setLocalError("");
      setBusy(false);
      submittingRef.current = false;
    }
  }, [visible]);

  useEffect(() => {
    if (error) {
      setLocalError("");
    }
  }, [error]);

  const hasContentHtml = Boolean(policy?.contentHtml.trim());
  const effectiveDateLabel = policy?.effectiveFrom
    ? formatEffectiveDate(policy.effectiveFrom)
    : "";

  const dialogWidth = Math.max(280, Math.min(width - 36, 420));
  const maxDialogHeight = Math.max(360, Math.min(Math.round(height * 0.78), 640));
  const htmlWidth = Math.max(1, dialogWidth - 52);

  const canSubmit = Boolean(policy) && hasContentHtml && checked && !busy;
  const displayError = error || localError;

  async function handleConfirm() {
    if (!canSubmit || submittingRef.current) return;

    submittingRef.current = true;
    setBusy(true);
    setLocalError("");

    try {
      await onAccept();
    } catch (failure) {
      setLocalError(
        failure instanceof Error && failure.message
          ? failure.message
          : "Unable to save your GPS attendance consent. Please try again.",
      );
    } finally {
      submittingRef.current = false;
      setBusy(false);
    }
  }

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      statusBarTranslucent
      onRequestClose={() => {
        // Dismissing or pressing Back never automatically accepts or rejects the policy.
        if (!busy) onCancel();
      }}
    >
      <StatusBar style="light" />
      <View style={styles.backdrop}>
        <SafeAreaView style={styles.safeArea} edges={["top", "left", "right", "bottom"]}>
          <View
            accessibilityViewIsModal
            style={[
              styles.dialog,
              {
                width: dialogWidth,
                maxHeight: maxDialogHeight,
                backgroundColor: colors.surface,
                borderColor: colors.border,
              },
            ]}
          >
            <View style={[styles.header, { borderBottomColor: colors.border }]}>
              <View style={[styles.headerIcon, { backgroundColor: colors.primaryLight }]}>
                <Ionicons name="location" size={19} color={colors.primary} />
              </View>

              <View style={styles.headerTextBlock}>
                <Text
                  accessibilityRole="header"
                  style={[styles.headerTitle, { color: colors.textPrimary }]}
                  numberOfLines={2}
                >
                  GPS Attendance Disclosure
                </Text>
                {policy ? (
                  <Text style={[styles.headerMeta, { color: colors.textSecondary }]} numberOfLines={1}>
                    Version {policy.version}
                    {effectiveDateLabel ? `  •  W.E.F. ${effectiveDateLabel}` : ""}
                  </Text>
                ) : null}
              </View>

              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Close GPS Attendance Disclosure"
                disabled={busy}
                onPress={onCancel}
                style={({ pressed }) => [
                  styles.closeButton,
                  {
                    backgroundColor: colors.surfaceSecondary,
                    opacity: busy ? 0.45 : pressed ? 0.72 : 1,
                  },
                ]}
              >
                <Ionicons name="close" size={18} color={colors.textSecondary} />
              </Pressable>
            </View>

            {policy ? (
              <View style={styles.scrollOuter}>
                <ScrollView
                  style={[
                    styles.scrollBox,
                    {
                      backgroundColor:
                        theme === "dark" ? colors.background : colors.surfaceSecondary,
                      borderColor: colors.border,
                    },
                  ]}
                  contentContainerStyle={styles.scrollContent}
                  showsVerticalScrollIndicator
                  persistentScrollbar
                  nestedScrollEnabled
                >
                  <Text style={[styles.policyName, { color: colors.textPrimary }]}>
                    {policy.policyName}
                  </Text>

                  <UserPolicyHtmlBody
                    policy={policy}
                    contentWidth={htmlWidth}
                    emptyText="Policy content is currently unavailable. Please contact HR support."
                  />
                </ScrollView>
              </View>
            ) : null}

            <View
              style={[
                styles.footer,
                { borderTopColor: colors.border, backgroundColor: colors.surface },
              ]}
            >
              {displayError ? (
                <View
                  accessibilityRole="alert"
                  style={[
                    styles.errorBanner,
                    {
                      backgroundColor: colors.dangerBackground,
                      borderColor: colors.danger,
                    },
                  ]}
                >
                  <Ionicons
                    name="alert-circle-outline"
                    size={16}
                    color={colors.danger}
                  />
                  <Text style={[styles.errorText, { color: colors.danger }]}>
                    {displayError}
                  </Text>
                </View>
              ) : null}

              <Pressable
                accessibilityRole="checkbox"
                accessibilityState={{ checked, disabled: busy || !hasContentHtml }}
                disabled={busy || !hasContentHtml}
                onPress={() => setChecked((value) => !value)}
                style={styles.checkboxRow}
              >
                <View
                  style={[
                    styles.checkbox,
                    {
                      borderColor: checked ? colors.primary : colors.textMuted,
                      backgroundColor: checked ? colors.primary : colors.surface,
                    },
                  ]}
                >
                  {checked ? (
                    <Ionicons name="checkmark" size={14} color={colors.white} />
                  ) : null}
                </View>
                <Text style={[styles.checkboxLabel, { color: colors.textPrimary }]}>
                  {GPS_CONSENT_CHECKBOX_LABEL}
                </Text>
              </Pressable>

              <View style={styles.buttonRow}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Cancel"
                  disabled={busy}
                  onPress={onCancel}
                  style={({ pressed }) => [
                    styles.cancelButton,
                    {
                      backgroundColor: colors.surfaceSecondary,
                      borderColor: colors.border,
                      opacity: busy ? 0.45 : pressed ? 0.78 : 1,
                    },
                  ]}
                >
                  <Text
                    style={[styles.cancelButtonText, { color: colors.textPrimary }]}
                    numberOfLines={1}
                    adjustsFontSizeToFit
                    minimumFontScale={0.85}
                  >
                    Cancel
                  </Text>
                </Pressable>

                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="I Agree & Continue"
                  accessibilityState={{ disabled: !canSubmit, busy }}
                  disabled={!canSubmit}
                  onPress={() => void handleConfirm()}
                  style={({ pressed }) => [
                    styles.primaryButton,
                    {
                      backgroundColor: colors.primary,
                      opacity: canSubmit ? (pressed ? 0.85 : 1) : 0.45,
                    },
                  ]}
                >
                  {busy ? (
                    <View style={styles.buttonLoadingRow}>
                      <ActivityIndicator color={colors.white} size="small" />
                      <Text
                        style={[styles.primaryButtonLabel, { color: colors.white }]}
                        numberOfLines={1}
                        adjustsFontSizeToFit
                        minimumFontScale={0.85}
                      >
                        Saving…
                      </Text>
                    </View>
                  ) : (
                    <Text
                      style={[styles.primaryButtonLabel, { color: colors.white }]}
                      numberOfLines={1}
                      adjustsFontSizeToFit
                      minimumFontScale={0.82}
                    >
                      I Agree & Continue
                    </Text>
                  )}
                </Pressable>
              </View>
            </View>
          </View>
        </SafeAreaView>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: "rgba(0, 0, 0, 0.56)",
  },
  safeArea: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 18,
    paddingVertical: 20,
  },
  dialog: {
    borderRadius: 22,
    borderWidth: 1,
    overflow: "hidden",
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.22,
    shadowRadius: 16,
    elevation: 10,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    gap: 10,
  },
  headerIcon: {
    width: 38,
    height: 38,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
  },
  headerTextBlock: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  headerTitle: {
    fontSize: 15.5,
    lineHeight: 20,
    fontWeight: "800",
  },
  headerMeta: {
    fontSize: 11.5,
    lineHeight: 15,
    fontWeight: "600",
  },
  closeButton: {
    width: 34,
    height: 34,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
  },
  scrollOuter: {
    flexShrink: 1,
    minHeight: 120,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  scrollBox: {
    borderRadius: 14,
    borderWidth: 1,
  },
  scrollContent: {
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  policyName: {
    fontSize: 14,
    lineHeight: 19,
    fontWeight: "700",
    marginBottom: 8,
  },
  footer: {
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 14,
    paddingTop: 10,
    paddingBottom: 14,
    gap: 10,
  },
  errorBanner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 10,
    borderWidth: 1,
  },
  errorText: {
    flex: 1,
    fontSize: 12,
    lineHeight: 17,
    fontWeight: "600",
  },
  checkboxRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 10,
  },
  checkbox: {
    width: 20,
    height: 20,
    marginTop: 1,
    borderWidth: 1.5,
    borderRadius: 6,
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
  },
  checkboxLabel: {
    flex: 1,
    fontSize: 12,
    lineHeight: 17,
    fontWeight: "500",
  },
  buttonRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  cancelButton: {
    flex: 1,
    minWidth: 0,
    minHeight: 44,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 12,
  },
  cancelButtonText: {
    fontSize: 13.5,
    fontWeight: "700",
  },
  primaryButton: {
    flex: 1.55,
    minWidth: 0,
    minHeight: 44,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 12,
  },
  buttonLoadingRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
  },
  primaryButtonLabel: {
    fontSize: 13.5,
    fontWeight: "700",
  },
});
