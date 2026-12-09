import { Ionicons } from "@expo/vector-icons";
import { useQueryClient } from "@tanstack/react-query";
import { useFocusEffect, useRouter } from "expo-router";
import { useCallback, type PropsWithChildren } from "react";
import { ActivityIndicator, Pressable, StyleSheet, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { useAuth } from "../auth/AuthProvider";
import { useAttendanceSelfcare } from "../hooks/useAttendance";
import { useTheme } from "../theme/ThemeProvider";
import { AppText as Text } from "./InterTypography";

const permissions = {
  loan: "pwaShowLoanAdvances",
  reimbursement: "pwaShowReimbursement",
} as const;

export default function EmployeeFeatureGate({
  feature, children,
}: PropsWithChildren<{ feature: keyof typeof permissions }>) {
  const router = useRouter();
  const { colors } = useTheme();
  const access = useAttendanceSelfcare();
  const { user } = useAuth();
  const employeeId = user?.employee?.id;
  const queryClient = useQueryClient();

  useFocusEffect(useCallback(() => {
    if (!employeeId) return;
    void queryClient.refetchQueries(
      { queryKey: ["attendance", "selfcare", employeeId], exact: true, stale: true },
      { cancelRefetch: false },
    );
  }, [employeeId, queryClient]));

  const disabled = access.data?.[permissions[feature]] === false;

  if (!disabled && access.data && !access.isError) return children;

  const checking = !disabled && access.isFetching;
  const message = disabled
    ? "This feature is disabled for your account."
    : checking
      ? "Checking access…"
      : "Couldn’t verify your access. Check your connection and try again.";

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: colors.background }]}>
      <View style={styles.content}>
        {checking ? (
          <ActivityIndicator color={colors.primary} />
        ) : (
          <Ionicons name={disabled ? "lock-closed-outline" : "cloud-offline-outline"} size={30} color={colors.textSecondary} />
        )}
        <Text accessibilityRole={checking ? undefined : "alert"} style={[styles.message, { color: colors.textPrimary }]}>
          {message}
        </Text>
        {!disabled && !checking ? (
          <Pressable accessibilityRole="button" style={styles.action} onPress={() => void access.refetch()}>
            <Text style={[styles.actionLabel, { color: colors.primary }]}>Try again</Text>
          </Pressable>
        ) : null}
        {!checking ? (
          <Pressable
            accessibilityRole="button"
            style={styles.action}
            onPress={() => router.canGoBack() ? router.back() : router.replace("/(tabs)")}
          >
            <Text style={[styles.actionLabel, { color: colors.primary }]}>Go back</Text>
          </Pressable>
        ) : null}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, justifyContent: "center", padding: 24 },
  content: { alignItems: "center", gap: 12 },
  message: { textAlign: "center", fontSize: 16, fontWeight: "600" },
  action: { minHeight: 44, justifyContent: "center", paddingHorizontal: 16 },
  actionLabel: { fontSize: 14, fontWeight: "700" },
});
