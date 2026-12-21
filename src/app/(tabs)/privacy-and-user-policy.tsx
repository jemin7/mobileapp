import { Ionicons } from "@expo/vector-icons";
import { useRouter, type Href } from "expo-router";
import { StatusBar } from "expo-status-bar";
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { formatEffectiveDate } from "../../api/userPolicies";
import { AppText as Text } from "../../components/InterTypography";
import { getResponseStatusDisplay } from "../../components/UserPolicyList";
import { useEmployeeUserPolicies } from "../../hooks/useEmployeeUserPolicies";
import { usePullToRefresh } from "../../hooks/usePullToRefresh";
import { useTheme } from "../../theme/ThemeProvider";

export default function PrivacyAndUserPolicyScreen() {
  const router = useRouter();
  const { colors, theme } = useTheme();
  const styles = createStyles(colors);

  const {
    identity,
    accessToken,
    policies,
    isInitialLoading,
    errorMessage,
    refetch,
  } = useEmployeeUserPolicies({ refetchOnMount: "always" });
  const pullToRefresh = usePullToRefresh(() => refetch({ cancelRefetch: false }));

  const handleBack = () => {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace("/(tabs)");
    }
  };

  return (
    <SafeAreaView
      style={styles.safeArea}
      edges={["top", "left", "right"]}
    >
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
            Privacy and User Policy
          </Text>
        </View>

        <View style={styles.headerIcon}>
          <Ionicons
            name="shield-checkmark-outline"
            size={21}
            color={colors.primary}
          />
        </View>
      </View>

      <View style={styles.body}>
        {isInitialLoading ? (
          <View style={styles.centerState}>
            <ActivityIndicator size="large" color={colors.primary} />
            <Text style={styles.stateText}>Loading user policies…</Text>
          </View>
        ) : errorMessage ? (
          <View style={styles.centerState}>
            <Ionicons
              name="document-text-outline"
              size={34}
              color={colors.textSecondary}
            />
            <Text style={styles.stateTitle}>Unable to load user policies</Text>
            <Text style={styles.stateText}>{errorMessage}</Text>
            {identity.ok && accessToken ? (
              <Pressable
                accessibilityRole="button"
                onPress={() => void refetch()}
                style={({ pressed }) => [
                  styles.retryButton,
                  pressed && styles.pressed,
                ]}
              >
                <Text style={styles.retryButtonText}>Retry</Text>
              </Pressable>
            ) : null}
          </View>
        ) : policies.length > 0 ? (
          <ScrollView
            style={styles.scroll}
            contentContainerStyle={styles.content}
            showsVerticalScrollIndicator={false}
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
            <View style={styles.card}>
              {policies.map((policy, index) => {
                const statusBadge = getResponseStatusDisplay(policy, colors);
                const effectiveDateLabel = formatEffectiveDate(
                  policy.effectiveFrom,
                );

                return (
                  <Pressable
                    key={`${policy.moduleName}:${policy.policyId}`}
                    onPress={() =>
                      router.push({
                        pathname: "/user-policy/[moduleName]",
                        params: {
                          moduleName: policy.moduleName,
                          policyId: String(policy.policyId),
                          version: policy.version,
                        },
                      } as unknown as Href)
                    }
                    style={({ pressed }) => [
                      styles.optionRow,
                      index < policies.length - 1 && styles.optionRowBorder,
                      pressed && styles.pressed,
                    ]}
                    accessibilityRole="button"
                    accessibilityLabel={policy.policyName}
                  >
                    <View style={styles.indexBadge}>
                      <Text style={styles.indexText}>{index + 1}</Text>
                    </View>

                    <View style={styles.optionContent}>
                      <Text style={styles.optionTitle} numberOfLines={2}>
                        {policy.policyName}
                      </Text>
                      <View style={styles.metaRow}>
                        <Text style={styles.metaText} numberOfLines={1}>
                          v{policy.version}
                          {effectiveDateLabel ? ` · ${effectiveDateLabel}` : ""}
                        </Text>

                        {statusBadge ? (
                          <View
                            style={[
                              styles.statusPill,
                              { backgroundColor: statusBadge.bgColor },
                            ]}
                          >
                            <Text
                              style={[
                                styles.statusPillText,
                                { color: statusBadge.textColor },
                              ]}
                            >
                              {statusBadge.label}
                            </Text>
                          </View>
                        ) : null}
                      </View>
                    </View>

                    <Ionicons
                      name="chevron-forward"
                      size={16}
                      color={colors.textSecondary}
                      accessible={false}
                    />
                  </Pressable>
                );
              })}
            </View>
          </ScrollView>
        ) : (
          <View style={styles.centerState}>
            <Ionicons
              name="shield-checkmark-outline"
              size={34}
              color={colors.textSecondary}
            />
            <Text style={styles.stateTitle}>No applicable user policies</Text>
            <Text style={styles.stateText}>
              There are currently no published user policies for your account.
            </Text>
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
    content: {
      padding: 16,
      width: "100%",
      maxWidth: 600,
      alignSelf: "center",
    },
    card: {
      backgroundColor: colors.surface,
      borderRadius: 16,
      borderWidth: 1,
      borderColor: colors.border,
      overflow: "hidden",
    },
    optionRow: {
      flexDirection: "row",
      alignItems: "center",
      minHeight: 64,
      paddingHorizontal: 14,
      paddingVertical: 11,
      gap: 10,
    },
    optionRowBorder: {
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: colors.border,
    },
    indexBadge: {
      width: 30,
      height: 30,
      borderRadius: 9,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: colors.primaryLight,
    },
    indexText: {
      fontSize: 12,
      fontWeight: "800",
      color: colors.primary,
    },
    optionContent: {
      flex: 1,
      minWidth: 0,
      gap: 4,
    },
    optionTitle: {
      fontSize: 14,
      lineHeight: 19,
      fontWeight: "700",
      color: colors.textPrimary,
    },
    metaRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: 8,
    },
    metaText: {
      fontSize: 12,
      lineHeight: 16,
      fontWeight: "500",
      color: colors.textSecondary,
      flexShrink: 1,
    },
    statusPill: {
      paddingHorizontal: 7,
      paddingVertical: 2,
      borderRadius: 5,
    },
    statusPillText: {
      fontSize: 11,
      lineHeight: 14,
      fontWeight: "700",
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
