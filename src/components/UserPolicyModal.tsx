import { Ionicons } from "@expo/vector-icons";
import { StatusBar } from "expo-status-bar";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  Modal,
  Pressable,
  StyleSheet,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import {
  getOutstandingPolicies,
  getPolicyVersionSignature,
  resolveRequiredResponseAction,
  type UserPolicyItem,
} from "../api/userPolicies";
import { useTheme } from "../theme/ThemeProvider";
import { AppText as Text } from "./InterTypography";
import LoadingDots from "./LoadingDots";
import { UserPolicyList } from "./UserPolicyList";

export type UserPolicyModalProps = {
  visible: boolean;
  policies: UserPolicyItem[];
  isLoading?: boolean;
  error?: string;
  canAccept?: boolean;
  versionResetToken?: number;
  onRetry?: () => void;
  onExit: () => void;
  onAccept: () => Promise<void>;
};

function getAgreementCheckboxLabel(outstanding: readonly UserPolicyItem[]): string {
  let hasApprove = false;
  let hasAcknowledge = false;

  for (const policy of outstanding) {
    try {
      const action = resolveRequiredResponseAction(policy.responseType);
      if (action === "acknowledge") hasAcknowledge = true;
      else hasApprove = true;
    } catch {
      hasApprove = true;
    }
  }

  if (hasAcknowledge && hasApprove) {
    return "I confirm that I have read, understood, agree to, and acknowledge the applicable User Policies and Agreements displayed above.";
  }

  if (hasAcknowledge && !hasApprove) {
    return "I confirm that I have read, understood and acknowledge the applicable User Policies and Agreements displayed above.";
  }

  return "I confirm that I have read, understood and agree to the applicable User Policies and Agreements displayed above.";
}

export function UserPolicyModal({
  visible,
  policies,
  isLoading = false,
  error = "",
  canAccept = true,
  versionResetToken = 0,
  onRetry,
  onExit,
  onAccept,
}: UserPolicyModalProps) {
  const { colors, theme } = useTheme();

  const [checked, setChecked] = useState(false);
  const [busy, setBusy] = useState(false);
  const [localError, setLocalError] = useState("");
  const submittingRef = useRef(false);

  const versionSignature = useMemo(
    () => getPolicyVersionSignature(policies),
    [policies],
  );

  // Always start unchecked and reset whenever policy versions change or modal reopens.
  useEffect(() => {
    setChecked(false);
  }, [versionSignature, versionResetToken, visible]);

  // Clear stale local errors when parent supplies updated state.
  useEffect(() => {
    if (error) {
      setLocalError("");
    }
  }, [error]);

  const outstandingPolicies = useMemo(
    () => getOutstandingPolicies(policies),
    [policies],
  );
  const checkboxLabel = useMemo(
    () => getAgreementCheckboxLabel(outstandingPolicies),
    [outstandingPolicies],
  );

  const acceptedCount = policies.filter(
    (policy) =>
      policy.responseStatus === "ACCEPTED" ||
      policy.responseStatus === "ACKNOWLEDGED",
  ).length;
  const pendingCount = outstandingPolicies.length;

  const hasReadySelection =
    policies.length > 0 &&
    outstandingPolicies.length > 0 &&
    checked &&
    canAccept &&
    !isLoading;
  const canSubmit = hasReadySelection && !busy;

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
          : "Some policy responses could not be saved. Please try again to complete your agreement.",
      );
    } finally {
      submittingRef.current = false;
      setBusy(false);
    }
  }

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="fullScreen"
      statusBarTranslucent
      onRequestClose={() => {
        // Closing/back never automatically rejects or accepts policies.
        if (!busy) onExit();
      }}
    >
      <SafeAreaView
        style={[styles.screen, { backgroundColor: colors.background }]}
        edges={["top", "left", "right", "bottom"]}
      >
        <StatusBar style={theme === "dark" ? "light" : "dark"} />

        <View
          accessibilityViewIsModal
          style={styles.screen}
        >
          <View style={[styles.header, { borderBottomColor: colors.border }]}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Sign out and exit"
              disabled={busy}
              onPress={onExit}
              style={({ pressed }) => [
                styles.headerActionButton,
                {
                  backgroundColor: colors.surface,
                  borderColor: colors.border,
                  opacity: busy ? 0.5 : pressed ? 0.75 : 1,
                },
              ]}
            >
              <Ionicons name="log-out-outline" size={20} color={colors.textPrimary} />
            </Pressable>

            <View style={styles.headerMiddle}>
              <Text style={[styles.headerEyebrow, { color: colors.textSecondary }]}>
                EN-TIME HR
              </Text>
              <Text
                accessibilityRole="header"
                style={[styles.headerTitle, { color: colors.textPrimary }]}
                numberOfLines={1}
              >
                User Policies & Agreements
              </Text>
            </View>

            <View style={[styles.headerShield, { backgroundColor: colors.primaryLight }]}>
              <Ionicons name="shield-checkmark-outline" size={20} color={colors.primary} />
            </View>
          </View>

          {policies.length > 0 ? (
            <View style={styles.summaryBar}>
              <Text style={[styles.summaryText, { color: colors.textSecondary }]}>
                {acceptedCount > 0
                  ? `${acceptedCount} of ${policies.length} accepted · ${pendingCount} pending confirmation`
                  : `Please review ${policies.length === 1 ? "the applicable policy" : `all ${policies.length} applicable policies`} below and confirm to continue.`}
              </Text>
            </View>
          ) : null}

          <View style={styles.body}>
            {isLoading && policies.length === 0 ? (
              <View style={styles.centerState}>
                <LoadingDots
                  size={11}
                  gap={9}
                  color={colors.primary}
                  accessibilityLabel="Checking your applicable user policies"
                />
                <Text style={[styles.stateText, { color: colors.textSecondary }]}>
                  Checking your applicable user policies…
                </Text>
              </View>
            ) : policies.length > 0 ? (
              <UserPolicyList
                policies={policies}
                resetKey={`${versionSignature}:${versionResetToken}:${String(visible)}`}
              />
            ) : (
              <View style={styles.centerState}>
                <Ionicons name="document-text-outline" size={34} color={colors.textSecondary} />
                <Text style={[styles.stateTitle, { color: colors.textPrimary }]}>
                  Unable to load user policies
                </Text>
                <Text style={[styles.stateText, { color: colors.textSecondary }]}>
                  {displayError || "Please check your connection and try again."}
                </Text>
              </View>
            )}
          </View>

          <View
            style={[
              styles.footer,
              { backgroundColor: colors.surface, borderTopColor: colors.border },
            ]}
          >
            {displayError && policies.length > 0 ? (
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
                <Ionicons name="alert-circle-outline" size={18} color={colors.danger} />
                <Text style={[styles.errorText, { color: colors.danger }]}>
                  {displayError}
                </Text>
                {onRetry ? (
                  <Pressable
                    accessibilityRole="button"
                    disabled={busy || isLoading}
                    onPress={() => {
                      setLocalError("");
                      onRetry();
                    }}
                    style={styles.retryButton}
                  >
                    <Text style={[styles.retryText, { color: colors.primary }]}>
                      {isLoading ? "Retrying…" : "Try again"}
                    </Text>
                  </Pressable>
                ) : null}
              </View>
            ) : null}

            {policies.length > 0 && outstandingPolicies.length > 0 ? (
              <>
                <Pressable
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked, disabled: busy || isLoading }}
                  disabled={busy || isLoading}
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
                      <Ionicons name="checkmark" size={17} color={colors.white} />
                    ) : null}
                  </View>
                  <Text style={[styles.checkboxLabel, { color: colors.textPrimary }]}>
                    {checkboxLabel}
                  </Text>
                </Pressable>

                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={busy ? "Saving agreement" : "I Agree & Continue"}
                  accessibilityState={{ disabled: !canSubmit, busy }}
                  disabled={!canSubmit}
                  onPress={() => void handleConfirm()}
                  style={({ pressed }) => [
                    styles.primaryButton,
                    {
                      backgroundColor: colors.primary,
                      opacity: busy
                        ? 1
                        : hasReadySelection
                          ? pressed
                            ? 0.85
                            : 1
                          : 0.45,
                    },
                  ]}
                >
                  {busy ? (
                    <LoadingDots
                      color={colors.white}
                      size={8}
                      gap={7}
                      accessibilityLabel="Saving agreement"
                    />
                  ) : (
                    <Text style={[styles.primaryButtonLabel, { color: colors.white }]}>
                      I Agree & Continue
                    </Text>
                  )}
                </Pressable>
              </>
            ) : onRetry ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={isLoading ? "Checking policies" : "Retry"}
                accessibilityState={{ disabled: isLoading, busy: isLoading }}
                disabled={isLoading}
                onPress={() => {
                  setLocalError("");
                  onRetry();
                }}
                style={({ pressed }) => [
                  styles.primaryButton,
                  { backgroundColor: colors.primary, opacity: isLoading ? 1 : pressed ? 0.85 : 1 },
                ]}
              >
                {isLoading ? (
                  <LoadingDots
                    color={colors.white}
                    size={8}
                    gap={7}
                    accessibilityLabel="Checking policies"
                  />
                ) : (
                  <Text style={[styles.primaryButtonLabel, { color: colors.white }]}>
                    Retry
                  </Text>
                )}
              </Pressable>
            ) : null}

            <Pressable
              accessibilityRole="button"
              disabled={busy}
              onPress={onExit}
              style={({ pressed }) => [
                styles.exitLink,
                { opacity: busy ? 0.4 : pressed ? 0.7 : 1 },
              ]}
            >
              <Text style={[styles.exitLinkText, { color: colors.textSecondary }]}>
                Sign out and exit
              </Text>
            </Pressable>
          </View>
        </View>
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    gap: 12,
  },
  headerActionButton: {
    width: 40,
    height: 40,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 12,
    borderWidth: 1,
  },
  headerMiddle: {
    flex: 1,
    alignItems: "center",
    gap: 2,
  },
  headerEyebrow: {
    fontSize: 10,
    fontWeight: "700",
    letterSpacing: 1.3,
  },
  headerTitle: {
    fontSize: 16,
    fontWeight: "800",
  },
  headerShield: {
    width: 40,
    height: 40,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 12,
  },
  summaryBar: {
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 6,
  },
  summaryText: {
    fontSize: 13,
    lineHeight: 19,
    textAlign: "center",
  },
  body: {
    flex: 1,
    minHeight: 0,
  },
  centerState: {
    flex: 1,
    padding: 24,
    alignItems: "center",
    justifyContent: "center",
    gap: 12,
  },
  stateTitle: {
    fontSize: 17,
    fontWeight: "700",
    textAlign: "center",
  },
  stateText: {
    fontSize: 14,
    lineHeight: 21,
    textAlign: "center",
  },
  footer: {
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 10,
    gap: 10,
  },
  errorBanner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 10,
    borderWidth: 1,
  },
  errorText: {
    flex: 1,
    fontSize: 12,
    lineHeight: 18,
    fontWeight: "600",
  },
  retryButton: {
    paddingVertical: 6,
    paddingHorizontal: 8,
  },
  retryText: {
    fontSize: 13,
    fontWeight: "700",
  },
  checkboxRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 12,
    paddingVertical: 2,
  },
  checkbox: {
    width: 23,
    height: 23,
    marginTop: 1,
    borderWidth: 1.5,
    borderRadius: 6,
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
  },
  checkboxLabel: {
    flex: 1,
    fontSize: 13,
    lineHeight: 19,
    fontWeight: "500",
  },
  primaryButton: {
    minHeight: 48,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 16,
  },
  primaryButtonLabel: {
    fontSize: 15,
    fontWeight: "700",
  },
  exitLink: {
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 6,
  },
  exitLinkText: {
    fontSize: 13,
    fontWeight: "600",
  },
});
