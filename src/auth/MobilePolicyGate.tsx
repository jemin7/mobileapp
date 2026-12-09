import AsyncStorage from "@react-native-async-storage/async-storage";
import { Ionicons } from "@expo/vector-icons";
import { useQuery } from "@tanstack/react-query";
import { StatusBar } from "expo-status-bar";
import * as SecureStore from "expo-secure-store";
import { useEffect, useState, type PropsWithChildren } from "react";
import {
  ActivityIndicator,
  BackHandler,
  Linking,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
  useWindowDimensions,
} from "react-native";
import RenderHTML from "@native-html/render";
import { marked } from "marked";
import { SafeAreaView } from "react-native-safe-area-context";

import { hasEmployeeMobileAccess } from "../api/auth";
import { ApiError, BACKEND_API_URL } from "../api/client";
import {
  agreeToMobilePolicy,
  canViewAccessAgreement,
  getPendingMobilePolicies,
  isAccessAgreementPolicy,
  isFeatureConsentPolicy,
  type MobileAppPolicy,
} from "../api/mobileAppPolicy";
import { AppText as Text } from "../components/InterTypography";
import { useTheme } from "../theme/ThemeProvider";
import { PENDING_MOBILE_POLICY_SESSION_KEY, useAuth } from "./AuthProvider";

export function MobilePolicyGate({ children }: PropsWithChildren) {
  const { user, isLoading } = useAuth();

  if (isLoading) return null;

  // Complete the password change before checking employee agreements.
  if (user?.mustChangePassword || !hasEmployeeMobileAccess(user)) {
    return children;
  }

  const showAccessAgreement = canViewAccessAgreement(user);
  const accountKey = `mobile-policy:${BACKEND_API_URL}:${user.employee?.id ?? user.id}${showAccessAgreement ? ":admin-access" : ""}`;
  return (
    <EmployeePolicyGate key={accountKey} accountKey={accountKey} showAccessAgreement={showAccessAgreement}>
      {children}
    </EmployeePolicyGate>
  );
}

function EmployeePolicyGate({
  accountKey,
  showAccessAgreement,
  children,
}: PropsWithChildren<{ accountKey: string; showAccessAgreement: boolean }>) {
  const { accessToken, isRestoringAccess, signOut } = useAuth();
  const { colors } = useTheme();
  const [previouslyConfirmed, setPreviouslyConfirmed] = useState<boolean | null>(null);
  const pending = useQuery({
    queryKey: ["mobile-policy", accountKey],
    enabled: Boolean(accessToken),
    queryFn: async ({ signal }) => {
      const policies = (await getPendingMobilePolicies(accessToken!, signal))
        .filter((policy) => !isFeatureConsentPolicy(policy) &&
          (showAccessAgreement || !isAccessAgreementPolicy(policy)));
      if (signal.aborted) throw signal.reason;
      if (policies.length) {
        await SecureStore.setItemAsync(PENDING_MOBILE_POLICY_SESSION_KEY, "true");
      } else {
        await SecureStore.deleteItemAsync(PENDING_MOBILE_POLICY_SESSION_KEY);
      }
      await (policies.length
        ? AsyncStorage.removeItem(accountKey)
        : AsyncStorage.setItem(accountKey, "confirmed")
      ).catch(() => undefined);
      setPreviouslyConfirmed(policies.length === 0);
      return policies;
    },
    // Check on session entry and after explicit retry or acceptance.
    staleTime: Infinity,
    gcTime: 0,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    retry: (count, error) =>
      count < 1 && (!(error instanceof ApiError) || error.status >= 500),
  });

  useEffect(() => {
    let active = true;
    void AsyncStorage.removeItem(`${accountKey}:accepted-documents`).catch(() => undefined);
    void AsyncStorage.getItem(accountKey)
      .then((value) => {
        if (active) setPreviouslyConfirmed((current) => current ?? (value === "confirmed"));
      })
      .catch(() => {
        if (active) setPreviouslyConfirmed((current) => current ?? false);
      });
    return () => {
      active = false;
    };
  }, [accountKey]);

  const policies = pending.data;
  if (policies?.length === 0) {
    return children;
  }

  const offline = pending.isPaused || !accessToken || pending.error instanceof TypeError;
  if (!isRestoringAccess && !policies?.length && offline && previouslyConfirmed) {
    return children;
  }

  if (isRestoringAccess || previouslyConfirmed === null || (pending.isFetching && !policies)) {
    return (
      <View style={[styles.screen, styles.centerState, { backgroundColor: colors.background }]}>
        <ActivityIndicator accessibilityLabel="Preparing your session" color={colors.primary} />
      </View>
    );
  }

  const subscriptionExpired = pending.error instanceof ApiError &&
    /^subscription[ _]expired\.?$/i.test(pending.error.message.trim());
  const error = subscriptionExpired
    ? "Ask your company administrator to renew the subscription, then try again."
    : offline
      ? "Connect to the internet to check your agreement and continue."
      : pending.error?.message || "";

  return (
    <PolicyScreen
      key={policies?.map((policy) => policy.id).join(",") ?? "status"}
      policies={policies ?? []}
      error={error}
      errorTitle={subscriptionExpired ? "Company subscription expired" : undefined}
      canAccept={Boolean(accessToken) && !offline}
      onRetry={() => {
        if (accessToken) void pending.refetch();
      }}
      onBack={() => void signOut()}
      onAccept={async () => {
        if (!accessToken || !policies?.length) return;

        await Promise.all(policies.map((policy) => agreeToMobilePolicy(policy.id, accessToken)));
        await pending.refetch({ throwOnError: true });
      }}
    />
  );
}


/**
 * The policy service can return Markdown in bodyHtml, sometimes wrapped in
 * <p>/<div> tags. Detect those cases before giving the text to RenderHTML.
 * Display formatting only: backend policy IDs, text and audit remain unchanged.
 */
export function formatPolicyHtml(content: string): string {
  const source = content.trim();
  const markdownPattern = /^\s*(?:#{1,6}\s+\S|[-*+]\s+\S|\d+\.\s+\S)/m;

  if (markdownPattern.test(source)) {
    return marked.parse(source, { async: false, gfm: true, breaks: false }) as string;
  }

  // Some editors store raw Markdown with HTML paragraph/br wrappers.
  // Only convert when the unwrapped text actually has Markdown markers.
  const unwrapped = source
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(?:p|div)>/gi, "\n\n")
    .replace(/<(?:p|div)\b[^>]*>/gi, "")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .trim();

  if (markdownPattern.test(unwrapped)) {
    return marked.parse(unwrapped, { async: false, gfm: true, breaks: false }) as string;
  }

  // Correctly formatted HTML should not be parsed again.
  return source;
}

export function PolicyScreen({
  policies,
  error = "",
  errorTitle,
  canAccept = false,
  onRetry,
  onBack,
  onAccept,
}: {
  policies: MobileAppPolicy[];
  error?: string;
  errorTitle?: string;
  canAccept?: boolean;
  onRetry?: () => void;
  onBack: () => void;
  onAccept?: () => Promise<void>;
}) {
  const { colors, theme } = useTheme();
  const { width } = useWindowDimensions();
  const [checked, setChecked] = useState(false);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState("");
  const readOnly = !onAccept;
  const hasAccessAgreement = policies.some(isAccessAgreementPolicy);
  const acknowledgmentLabel = hasAccessAgreement
    ? policies.length === 1
      ? "I agree to the administrative access and data confidentiality agreement."
      : "I agree to the displayed agreements and acknowledge the privacy policy."
    : "I agree to the terms and acknowledge the privacy policy.";
  const canContinue = policies.length > 0 && checked && canAccept && !busy;
  const message = actionError || error;
  const htmlWidth = Math.max(1, Math.min(width - 32, 560) - 36);
  const documentStyles = {
    h1: { color: colors.textPrimary, fontSize: 21, lineHeight: 29, fontWeight: "700" as const, marginTop: 14, marginBottom: 12 },
    h2: { color: colors.textPrimary, fontSize: 18, lineHeight: 26, fontWeight: "700" as const, marginTop: 20, marginBottom: 10 },
    h3: { color: colors.textPrimary, fontSize: 16, lineHeight: 24, fontWeight: "700" as const, marginTop: 16, marginBottom: 8 },
    h4: { color: colors.textPrimary, fontSize: 15, lineHeight: 23, fontWeight: "700" as const, marginTop: 14, marginBottom: 7 },
    h5: { color: colors.textPrimary, fontSize: 14, lineHeight: 22, fontWeight: "700" as const, marginTop: 12, marginBottom: 6 },
    h6: { color: colors.textPrimary, fontSize: 14, lineHeight: 22, fontWeight: "700" as const, marginTop: 12, marginBottom: 6 },
    p: { color: colors.textPrimary, fontSize: 14, lineHeight: 23, marginTop: 0, marginBottom: 12 },
    ol: { marginTop: 6, marginBottom: 14, paddingLeft: 12 },
    ul: { marginTop: 6, marginBottom: 14, paddingLeft: 12 },
    li: { color: colors.textPrimary, fontSize: 14, lineHeight: 23, marginBottom: 10, paddingLeft: 5 },
    strong: { color: colors.textPrimary, fontWeight: "700" as const },
    b: { color: colors.textPrimary, fontWeight: "700" as const },
    a: { color: colors.primary, textDecorationLine: "underline" as const },
    blockquote: { borderLeftWidth: 3, borderLeftColor: colors.primary, paddingLeft: 12, marginVertical: 12 },
  };

  useEffect(() => {
    if (readOnly) return;
    const subscription = BackHandler.addEventListener("hardwareBackPress", () => {
      if (!busy) onBack();
      return true;
    });
    return () => subscription.remove();
  }, [busy, onBack, readOnly]);

  async function accept() {
    if (!canContinue || !onAccept) return;
    setBusy(true);
    setActionError("");
    try {
      await onAccept();
    } catch (failure) {
      setActionError(
        failure instanceof ApiError
          ? failure.message
          : "Couldn’t save your agreement. Try again.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: colors.background }]}>
      <StatusBar style={theme === "dark" ? "light" : "dark"} />

      <View style={[styles.header, { borderBottomColor: colors.border }]}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={readOnly ? "Go back" : "Sign out"}
          disabled={busy}
          onPress={onBack}
          style={[styles.backButton, { backgroundColor: colors.surface }]}
        >
          <Ionicons name="arrow-back" size={21} color={colors.textPrimary} />
        </Pressable>
        <View style={styles.headerMiddle}>
          <Text style={[styles.headerEyebrow, { color: colors.textSecondary }]}>EN-TIME HR</Text>
          <Text style={[styles.headerLabel, { color: colors.textPrimary }]}>{readOnly ? "Privacy and Data Policy" : policies.length ? "Review agreements" : "Sign-in check"}</Text>
        </View>
        <View style={[styles.headerShield, { backgroundColor: colors.primaryLight }]}>
          <Ionicons name="shield-checkmark-outline" size={21} color={colors.primary} />
        </View>
      </View>

      <View style={styles.intro}>
        <Text accessibilityRole="header" style={[styles.title, { color: colors.primary }]}>
          {errorTitle ?? (readOnly || policies.length ? "Terms & Privacy" : "Unable to check agreements")}
        </Text>
      </View>

      <View style={[styles.documentCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
        {policies.length > 0 ? (
          <ScrollView
            style={styles.documentScroll}
            contentContainerStyle={styles.documentContent}
            nestedScrollEnabled
            showsVerticalScrollIndicator
            accessibilityLabel="Terms and privacy documents"
          >
            {policies.map((policy, index) => (
              <View key={policy.id} style={styles.policySection}>
                {index > 0 ? <View style={[styles.sectionDivider, { backgroundColor: colors.border }]} /> : null}
                <RenderHTML
                  contentWidth={htmlWidth}
                  source={{ html: formatPolicyHtml(policy.bodyHtml) }}
                  baseStyle={{ color: colors.textPrimary, fontSize: 14, lineHeight: 23 }}
                  tagsStyles={documentStyles}
                  ignoredDomTags={["script", "style", "iframe", "object", "embed", "form", "img"]}
                  renderersProps={{
                    a: {
                      onPress: (_event, href) => {
                        if (/^https:\/\//i.test(href)) {
                          void Linking.openURL(href).catch(() => undefined);
                        }
                      },
                    },
                  }}
                />
              </View>
            ))}
          </ScrollView>
        ) : (
          <View style={styles.centerState}>
            <Ionicons name="document-text-outline" size={30} color={colors.textSecondary} />
            <Text style={[styles.stateText, { color: colors.textSecondary }]}>
              {message || "Checking your agreement status…"}
            </Text>
          </View>
        )}
      </View>

      {(!readOnly || (message && onRetry)) && <View style={[styles.footer, { backgroundColor: colors.surface, borderTopColor: colors.border }]}>
        {message ? (
          <View style={styles.feedback}>
            <Text accessibilityRole="alert" style={[styles.errorText, { color: colors.danger }]}>
              {message}
            </Text>
            <Pressable
              accessibilityRole="button"
              disabled={busy}
              onPress={() => {
                setActionError("");
                onRetry?.();
              }}
              style={styles.retryButton}
            >
              <Text style={[styles.retryText, { color: colors.primary }]}>Try again</Text>
            </Pressable>
          </View>
        ) : null}
        {!readOnly && policies.length > 0 ? (
          <>
            <Pressable
              accessibilityRole="checkbox"
              accessibilityState={{ checked, disabled: busy }}
              disabled={busy}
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
                {checked ? <Ionicons name="checkmark" size={17} color={colors.white} /> : null}
              </View>
              <Text style={[styles.checkboxLabel, { color: colors.textPrimary }]}>
                {acknowledgmentLabel}
              </Text>
             
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Agree and continue"
              accessibilityState={{ disabled: !canContinue, busy }}
              disabled={!canContinue}
              onPress={() => void accept()}
              style={[styles.button, { backgroundColor: colors.primary, opacity: canContinue ? 1 : 0.45 }]}
            >
              {busy ? (
                <ActivityIndicator color={colors.white} />
              ) : (
                <Text style={[styles.buttonLabel, { color: colors.white }]}>Agree and continue</Text>
              )}
            </Pressable>
          </>
        ) : null}
      </View>}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  header: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    gap: 12,
  },
  backButton: {
    width: 40,
    height: 40,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 12,
  },
  headerMiddle: { flex: 1, alignItems: "center", gap: 2 },
  headerEyebrow: { fontSize: 10, fontWeight: "700", letterSpacing: 1.3 },
  headerLabel: { fontSize: 14, fontWeight: "600" },
  headerShield: { width: 40, height: 40, alignItems: "center", justifyContent: "center", borderRadius: 12 },
  intro: { alignItems: "center", paddingHorizontal: 20, paddingTop: 18, paddingBottom: 16, gap: 7 },
  title: { fontSize: 25, fontWeight: "800", textAlign: "center", letterSpacing: -0.5 },
  documentCard: {
    flex: 1,
    minHeight: 0,
    marginHorizontal: 16,
    marginBottom: 12,
    borderWidth: 1,
    borderRadius: 16,
    overflow: "hidden",
  },
  documentScroll: { flex: 1 },
  documentContent: { padding: 16, paddingBottom: 24, width: "100%", maxWidth: 560, alignSelf: "center" },
  policySection: { marginBottom: 16 },
  sectionDivider: { height: StyleSheet.hairlineWidth, marginBottom: 16 },
  centerState: { flex: 1, padding: 22, alignItems: "center", justifyContent: "center", gap: 14 },
  stateText: { fontSize: 14, lineHeight: 21, textAlign: "center" },
  footer: {
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 10,
    gap: 12,
  },
  checkboxRow: { flexDirection: "row", alignItems: "center", minHeight: 42, gap: 12 },
  checkboxLabel: { flex: 1, fontSize: 13, lineHeight: 19, fontWeight: "500" },
  checkbox: {
    width: 23,
    height: 23,
    borderWidth: 1.5,
    borderRadius: 5,
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
  },
  button: { minHeight: 48, paddingHorizontal: 16, borderRadius: 10, alignItems: "center", justifyContent: "center" },
  buttonLabel: { fontSize: 15, fontWeight: "700" },
  feedback: { flexDirection: "row", alignItems: "center", gap: 10 },
  errorText: { flex: 1, fontSize: 12, lineHeight: 18 },
  retryButton: { paddingVertical: 8, paddingHorizontal: 10 },
  retryText: { fontSize: 13, fontWeight: "700" },
});