import { Ionicons } from "@expo/vector-icons";
import { useQuery } from "@tanstack/react-query";
import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import { StatusBar } from "expo-status-bar";
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  View,
  useWindowDimensions,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import {
  POLICY_CONTENT_UNAVAILABLE_MESSAGE,
  formatEffectiveDate,
  formatPolicyRespondedAt,
  formatUserPolicyError,
  getPolicyDetail,
  resolveEmployeePolicyIdentity,
} from "../../api/userPolicies";
import { useAuth } from "../../auth/AuthProvider";
import { AppText as Text } from "../../components/InterTypography";
import {
  getResponseStatusDisplay,
  UserPolicyHtmlBody,
} from "../../components/UserPolicyList";
import { usePullToRefresh } from "../../hooks/usePullToRefresh";
import { useTheme } from "../../theme/ThemeProvider";

function normalizeSingleParam(value: string | string[] | undefined): string {
  if (Array.isArray(value)) {
    return typeof value[0] === "string" ? value[0].trim() : "";
  }
  return typeof value === "string" ? value.trim() : "";
}

function parseOptionalPolicyId(value: string): number | null {
  if (!value) return null;
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : null;
}

export default function UserPolicyDetailScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{
    moduleName?: string | string[];
    policyId?: string | string[];
    version?: string | string[];
  }>();
  const { user, accessToken } = useAuth();
  const { colors, theme } = useTheme();
  const { width } = useWindowDimensions();
  const styles = createStyles(colors);

  const normalizedModule = normalizeSingleParam(params.moduleName).toUpperCase();
  const expectedPolicyId = parseOptionalPolicyId(
    normalizeSingleParam(params.policyId),
  );
  const expectedVersion = normalizeSingleParam(params.version) || null;

  const identity = resolveEmployeePolicyIdentity(user);
  const actorId = identity.ok ? identity.actorId : null;
  const companyId = identity.ok ? identity.companyId : null;

  const detailQuery = useQuery({
    queryKey: [
      "user-policy-detail",
      companyId,
      actorId,
      user?.id,
      normalizedModule,
      expectedPolicyId,
      expectedVersion,
    ],
    enabled: Boolean(accessToken && identity.ok && normalizedModule),
    queryFn: ({ signal }) =>
      getPolicyDetail({
        moduleName: normalizedModule,
        token: accessToken,
        companyId,
        actorId,
        expectedPolicyId,
        expectedVersion,
        signal,
      }),
    staleTime: 0,
    gcTime: 0,
    refetchOnMount: "always",
    retry: false,
  });
  const pullToRefresh = usePullToRefresh(() =>
    detailQuery.refetch({ cancelRefetch: false }),
  );

  const policyDetail = detailQuery.data;
  const statusBadge = policyDetail
    ? getResponseStatusDisplay(policyDetail, colors)
    : null;
  const effectiveDateLabel = policyDetail?.effectiveFrom
    ? formatEffectiveDate(policyDetail.effectiveFrom)
    : "";
  const respondedAtLabel = formatPolicyRespondedAt(policyDetail?.respondedAt);
  const respondedVerb =
    policyDetail?.responseStatus === "ACKNOWLEDGED"
      ? "Acknowledged"
      : policyDetail?.responseStatus === "ACCEPTED"
        ? "Accepted"
        : policyDetail?.responseStatus === "REJECTED"
          ? "Rejected"
          : "Responded";

  const htmlWidth = Math.max(1, Math.min(width - 32, 600) - 32);
  const isLoading =
    Boolean(accessToken && identity.ok && normalizedModule) &&
    detailQuery.isLoading &&
    !policyDetail;

  const errorMessage = !normalizedModule
    ? "Policy identifier is missing."
    : !identity.ok
      ? identity.message
      : !accessToken
        ? "Sign in to view policy details."
        : detailQuery.isPaused
          ? "Connect to the internet to load this policy."
          : detailQuery.error
            ? formatUserPolicyError(detailQuery.error)
            : "";

  const hasContentHtml = Boolean(policyDetail?.contentHtml.trim());

  const handleBack = () => {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace("/privacy-and-user-policy");
    }
  };

  return (
    <SafeAreaView
      style={styles.safeArea}
      edges={["top", "left", "right", "bottom"]}
    >
      <Stack.Screen options={{ headerShown: false }} />
      <StatusBar style={theme === "dark" ? "light" : "dark"} />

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

        <View style={styles.headerMiddle}>
          <Text style={styles.headerEyebrow}>EN-TIME HR</Text>
          <Text style={styles.headerLabel} numberOfLines={1}>
            {policyDetail?.policyName ?? "User Policy"}
          </Text>
        </View>

        <View style={styles.headerIcon}>
          <Ionicons
            name="document-text-outline"
            size={21}
            color={colors.primary}
          />
        </View>
      </View>

      <View style={styles.body}>
        {isLoading ? (
          <View style={styles.centerState}>
            <ActivityIndicator size="large" color={colors.primary} />
            <Text style={styles.stateText}>Loading live policy…</Text>
          </View>
        ) : errorMessage ? (
          <View style={styles.centerState}>
            <Ionicons
              name="document-text-outline"
              size={34}
              color={colors.textSecondary}
            />
            <Text style={styles.stateTitle}>Unable to load policy</Text>
            <Text style={styles.stateText}>{errorMessage}</Text>
            {identity.ok && accessToken && normalizedModule ? (
              <Pressable
                accessibilityRole="button"
                onPress={() => void detailQuery.refetch()}
                style={({ pressed }) => [
                  styles.retryButton,
                  pressed && styles.pressed,
                ]}
              >
                <Text style={styles.retryButtonText}>Retry</Text>
              </Pressable>
            ) : null}
          </View>
        ) : policyDetail ? (
          <ScrollView
            style={styles.scroll}
            contentContainerStyle={styles.scrollContent}
            showsVerticalScrollIndicator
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
              <Text style={styles.policyTitle}>
                {policyDetail.policyName}
              </Text>

              <View style={styles.metaRow}>
                <View style={styles.metaChip}>
                  <Text style={styles.metaChipText}>
                    Version {policyDetail.version}
                  </Text>
                </View>

                {effectiveDateLabel ? (
                  <View style={styles.metaChip}>
                    <Text style={styles.metaChipText}>
                      W.E.F. {effectiveDateLabel}
                    </Text>
                  </View>
                ) : null}

                {statusBadge ? (
                  <View
                    style={[
                      styles.metaChip,
                      { backgroundColor: statusBadge.bgColor },
                    ]}
                  >
                    <Text
                      style={[
                        styles.metaChipText,
                        { color: statusBadge.textColor },
                      ]}
                    >
                      {statusBadge.label}
                    </Text>
                  </View>
                ) : null}
              </View>

              {respondedAtLabel ? (
                <Text style={styles.respondedAtText}>
                  {respondedVerb} on {respondedAtLabel}
                </Text>
              ) : null}
            </View>

            <View style={styles.documentCard}>
              {hasContentHtml ? (
                <UserPolicyHtmlBody
                  policy={policyDetail}
                  contentWidth={htmlWidth}
                />
              ) : (
                <View style={styles.unavailableContent}>
                  <Ionicons
                    name="document-text-outline"
                    size={28}
                    color={colors.textSecondary}
                  />
                  <Text style={styles.stateText}>
                    {POLICY_CONTENT_UNAVAILABLE_MESSAGE}
                  </Text>
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => void detailQuery.refetch()}
                    style={({ pressed }) => [
                      styles.retryButton,
                      pressed && styles.pressed,
                    ]}
                  >
                    <Text style={styles.retryButtonText}>Retry</Text>
                  </Pressable>
                </View>
              )}
            </View>
          </ScrollView>
        ) : (
          <View style={styles.centerState}>
            <Ionicons
              name="document-text-outline"
              size={34}
              color={colors.textSecondary}
            />
            <Text style={styles.stateTitle}>Policy not found</Text>
            <Text style={styles.stateText}>
              This policy is not currently available for your account.
            </Text>
            <Pressable
              accessibilityRole="button"
              onPress={handleBack}
              style={({ pressed }) => [
                styles.retryButton,
                pressed && styles.pressed,
              ]}
            >
              <Text style={styles.retryButtonText}>Go back</Text>
            </Pressable>
          </View>
        )}
      </View>
    </SafeAreaView>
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
      paddingHorizontal: 16,
      paddingVertical: 10,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: colors.border,
      gap: 12,
    },
    backButton: {
      width: 40,
      height: 40,
      alignItems: "center",
      justifyContent: "center",
      borderRadius: 12,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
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
      color: colors.textSecondary,
    },
    headerLabel: {
      fontSize: 14,
      fontWeight: "600",
      color: colors.textPrimary,
    },
    headerIcon: {
      width: 40,
      height: 40,
      alignItems: "center",
      justifyContent: "center",
      borderRadius: 12,
      backgroundColor: colors.primaryLight,
    },
    body: {
      flex: 1,
      minHeight: 0,
    },
    scroll: {
      flex: 1,
    },
    scrollContent: {
      padding: 16,
      paddingBottom: 28,
      gap: 12,
      width: "100%",
      maxWidth: 600,
      alignSelf: "center",
    },
    summaryCard: {
      backgroundColor: colors.surface,
      borderRadius: 16,
      borderWidth: 1,
      borderColor: colors.border,
      padding: 16,
      gap: 10,
    },
    policyTitle: {
      fontSize: 17,
      lineHeight: 24,
      fontWeight: "700",
      color: colors.textPrimary,
    },
    metaRow: {
      flexDirection: "row",
      flexWrap: "wrap",
      gap: 6,
    },
    metaChip: {
      paddingHorizontal: 8,
      paddingVertical: 4,
      borderRadius: 6,
      backgroundColor: colors.surfaceSecondary,
    },
    metaChipText: {
      fontSize: 11,
      fontWeight: "700",
      color: colors.textSecondary,
    },
    respondedAtText: {
      fontSize: 12,
      lineHeight: 17,
      fontWeight: "500",
      color: colors.textSecondary,
    },
    documentCard: {
      backgroundColor: colors.surface,
      borderRadius: 16,
      borderWidth: 1,
      borderColor: colors.border,
      padding: 16,
    },
    unavailableContent: {
      paddingVertical: 16,
      paddingHorizontal: 8,
      alignItems: "center",
      justifyContent: "center",
      gap: 12,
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
      color: colors.textPrimary,
      textAlign: "center",
    },
    stateText: {
      fontSize: 14,
      lineHeight: 21,
      color: colors.textSecondary,
      textAlign: "center",
    },
    retryButton: {
      marginTop: 4,
      minHeight: 44,
      minWidth: 120,
      paddingHorizontal: 20,
      borderRadius: 12,
      backgroundColor: colors.primary,
      alignItems: "center",
      justifyContent: "center",
    },
    retryButtonText: {
      fontSize: 14,
      fontWeight: "700",
      color: colors.white,
    },
    pressed: {
      opacity: 0.75,
    },
  });
}
