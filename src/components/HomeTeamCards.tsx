import { Ionicons } from "@expo/vector-icons";
import { ActivityIndicator, Pressable, StyleSheet, View } from "react-native";

import { AppText as Text } from "./InterTypography";
import { useManagerTeamMembers } from "../hooks/useManagerTeamMembers";
import { TEAM_OPTIONS, type TeamOption } from "../teamOptions";
import { useTheme } from "../theme/ThemeProvider";

type TeamColors = ReturnType<typeof useTheme>["colors"];

function toneColor(tone: TeamOption["tone"], colors: TeamColors): string {
  switch (tone) {
    case "success": return colors.success;
    case "danger": return colors.danger;
    case "warning": return colors.warning;
    default: return colors.primary;
  }
}

export default function HomeTeamCards({ reservedHeight, onSelectCategory }: { reservedHeight: number; onSelectCategory: (category: string) => void }) {
  const { colors } = useTheme();
  const styles = createStyles(colors);
  const { members, isLoading, isError, error, refetch } = useManagerTeamMembers();

  const total = TEAM_OPTIONS.find((option) => option.id === "total");
  const metrics = TEAM_OPTIONS.filter((option) => option.id !== "total");
  const countFor = (option: TeamOption) => members.filter(option.matches).length;

  return (
    <View style={styles.container}>
      <View style={[styles.dashboardCard, reservedHeight > 0 ? { height: reservedHeight } : { minHeight: 360 }]}>
        {isLoading ? (
          <View style={styles.stateContainer}>
            <ActivityIndicator size="large" color={colors.primary} />
            <Text style={styles.stateMessage}>Loading team information…</Text>
          </View>
        ) : isError ? (
          <View style={styles.stateContainer}>
            <Ionicons name="cloud-offline-outline" size={36} color={colors.textSecondary} />
            <Text style={styles.stateTitle}>Couldn't load team</Text>
            <Text style={styles.stateMessage}>
              {error instanceof Error ? error.message : "Please check your connection and try again."}
            </Text>
            <Pressable style={styles.retryButton} onPress={() => void refetch()} accessibilityRole="button">
              <Text style={styles.retryText}>Try Again</Text>
            </Pressable>
          </View>
        ) : (
          <>
            {total ? (
              <Pressable style={styles.totalHeader} accessibilityRole="button" onPress={() => onSelectCategory(total.id)}>
                <View style={styles.totalLeft}>
                  <Text style={styles.eyebrow}>TOTAL TEAM MEMBERS</Text>
                  <Text style={styles.totalCount}>{countFor(total)}</Text>
                </View>
                <View style={styles.totalIcon}>
                  <Ionicons name="people-outline" size={25} color={colors.white} />
                </View>
              </Pressable>
            ) : null}

            <View style={styles.grid}>
              {[0, 2].map((start) => (
                <View key={start} style={styles.metricRow}>
                  {metrics.slice(start, start + 2).map((option) => {
                    const label = option.id === "present"
                      ? "Today's Present"
                      : option.id === "absent"
                        ? "Today's Absent"
                        : option.id === "checked-out"
                          ? "Today's Checkout"
                          : option.title;
                    const count = countFor(option);
                    return (
                      <Pressable key={option.id} style={styles.metricCard} accessibilityRole="button" onPress={() => onSelectCategory(option.id)}>
                        <View style={styles.metricTop}>
                          <Text style={styles.metricValue} numberOfLines={1}>{count}</Text>
                          <View style={styles.metricIcon}>
                            <Ionicons name={option.icon} size={20} color={toneColor(option.tone, colors)} />
                          </View>
                        </View>
                        <Text style={styles.metricLabel} numberOfLines={2}>{label}</Text>
                      </Pressable>
                    );
                  })}
                </View>
              ))}
            </View>
          </>
        )}
      </View>
    </View>
  );
}

function createStyles(colors: TeamColors) {
  return StyleSheet.create({
    container: { paddingHorizontal: 20 },
    dashboardCard: {
      width: "100%",
      backgroundColor: colors.surface,
      borderColor: colors.border,
      borderWidth: 1,
      borderRadius: 24,
      padding: 12,
      shadowColor: colors.black,
      shadowOpacity: 0.05,
      shadowOffset: { width: 0, height: 4 },
      shadowRadius: 12,
      elevation: 3,
      overflow: "hidden",
    },
    totalHeader: {
      flexDirection: "row",
      justifyContent: "space-between",
      alignItems: "center",
      minHeight: 68,
      paddingHorizontal: 14,
      paddingVertical: 10,
      borderRadius: 16,
      backgroundColor: colors.primaryLight,
      marginBottom: 10,
    },
    totalLeft: { flexDirection: "row", alignItems: "center", flexShrink: 1, gap: 12 },
    eyebrow: { color: colors.primary, fontSize: 12, fontWeight: "800", letterSpacing: 0.6, flexShrink: 1 },
    totalCount: { color: colors.textPrimary, fontSize: 30, lineHeight: 36, fontWeight: "900" },
    totalIcon: {
      width: 44, height: 44, borderRadius: 14,
      justifyContent: "center", alignItems: "center",
      backgroundColor: colors.primary, marginLeft: 8,
    },
    grid: { flex: 1, minHeight: 0, gap: 8 },
    metricRow: { flex: 1, minHeight: 0, flexDirection: "row", gap: 8 },
    metricCard: {
      flex: 1,
      minWidth: 0,
      borderColor: colors.border,
      borderWidth: 1,
      borderRadius: 15,
      backgroundColor: colors.surfaceSecondary,
      paddingHorizontal: 12,
      paddingVertical: 10,
      justifyContent: "space-between",
    },
    metricTop: {
      flexDirection: "row",
      justifyContent: "space-between",
      alignItems: "flex-start",
      gap: 6,
    },
    metricIcon: {
      width: 34, height: 34, borderRadius: 10,
      alignItems: "center", justifyContent: "center",
      backgroundColor: colors.primaryLight, flexShrink: 0,
    },
    metricValue: {
      color: colors.textPrimary, fontSize: 26,
      lineHeight: 32, fontWeight: "900", flexShrink: 1,
    },
    metricLabel: {
      color: colors.textSecondary, fontSize: 12,
      lineHeight: 17, fontWeight: "700",
    },
    stateContainer: { flex: 1, alignItems: "center", justifyContent: "center", paddingHorizontal: 24 },
    stateTitle: { fontSize: 17, fontWeight: "800", color: colors.textPrimary, marginTop: 12, textAlign: "center" },
    stateMessage: { fontSize: 13, lineHeight: 20, color: colors.textSecondary, textAlign: "center", marginTop: 8 },
    retryButton: { marginTop: 16, paddingHorizontal: 20, paddingVertical: 11, borderRadius: 12, backgroundColor: colors.primary },
    retryText: { color: colors.white, fontWeight: "800", fontSize: 13 },
  });
}
