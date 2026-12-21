import { Ionicons } from "@expo/vector-icons";
import { ActivityIndicator, Pressable, StyleSheet, View } from "react-native";

import BlinkingDot from "./BlinkingDot";
import { AppText as Text } from "./InterTypography";
import {
  useManagerOnDutyTeam,
  useManagerTeamMembers,
} from "../hooks/useManagerTeamMembers";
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
  const onDutyQuery = useManagerOnDutyTeam();
  const onDutyCount = onDutyQuery.data?.count;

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
            <Pressable
              style={styles.retryButton}
              onPress={() => {
                void refetch();
                if (onDutyQuery.isError) void onDutyQuery.refetch();
              }}
              accessibilityRole="button"
            >
              <Text style={styles.retryText}>Try Again</Text>
            </Pressable>
          </View>
        ) : (
          <>
            {total ? (
              <Pressable style={styles.totalHeader} accessibilityRole="button" onPress={() => onSelectCategory(total.id)}>
                <View style={styles.totalLeft}>
                  <Text style={styles.eyebrow} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.85}>
                    TEAM MEMBERS
                  </Text>
                  <Text style={styles.totalCount}>{countFor(total)}</Text>
                </View>
                <View style={styles.totalRight}>
                  <View style={styles.onDutyRow}>
                    <BlinkingDot color={colors.success} size={8} />
                    <Text style={styles.onDutyLabel} numberOfLines={1}>
                      On Duty
                    </Text>
                    <Text style={styles.onDutyCount} numberOfLines={1}>
                      {onDutyCount ?? "—"}
                    </Text>
                  </View>
                  <View style={styles.totalIcon}>
                    <Ionicons name="people-outline" size={20} color={colors.white} />
                  </View>
                </View>
              </Pressable>
            ) : null}

            <View style={styles.grid}>
              {[0, 2, 4].map((start) => (
                <View key={start} style={styles.metricRow}>
                  {metrics.slice(start, start + 2).map((option) => {
                    const label = option.id === "present"
                      ? "Today's Present"
                      : option.id === "absent"
                        ? "Today's Absent"
                        : option.title;
                    const count = countFor(option);
                    const isBottomRow = option.id === "late" || option.id === "on-leave";
                    return (
                      <Pressable key={option.id} style={styles.metricCard} accessibilityRole="button" onPress={() => onSelectCategory(option.id)}>
                        <View style={styles.metricTop}>
                          <Text style={styles.metricValue} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}>
                            {count}
                          </Text>
                          <View style={styles.metricIcon}>
                            <Ionicons name={option.icon} size={13} color={toneColor(option.tone, colors)} />
                          </View>
                        </View>
                        <Text style={[styles.metricLabel, isBottomRow && styles.bottomRowLabel]} numberOfLines={1}>
                          {label}
                        </Text>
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
      paddingHorizontal: 10,
      paddingVertical: 7,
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
      minHeight: 46,
      paddingHorizontal: 12,
      paddingVertical: 5,
      borderRadius: 14,
      backgroundColor: colors.primaryLight,
      marginBottom: 4,
    },
    totalLeft: { flexDirection: "row", alignItems: "center", flexShrink: 1, gap: 6 },
    totalRight: {
      flexDirection: "row",
      alignItems: "center",
      flexShrink: 0,
      gap: 8,
      marginLeft: 8,
    },
    eyebrow: {
      color: colors.primary,
      fontSize: 10,
      lineHeight: 13,
      fontWeight: "800",
      letterSpacing: 0.4,
      includeFontPadding: false,
      flexShrink: 1,
    },
    totalCount: {
      color: colors.textPrimary,
      fontSize: 25,
      lineHeight: 28,
      fontWeight: "900",
      includeFontPadding: false,
    },
    onDutyRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: 6,
    },
    onDutyLabel: {
      color: colors.textPrimary,
      fontSize: 13,
      lineHeight: 17,
      fontWeight: "400",
      includeFontPadding: false,
    },
    onDutyCount: {
      color: colors.textPrimary,
      fontSize: 16,
      lineHeight: 19,
      fontWeight: "900",
      includeFontPadding: false,
    },
    totalIcon: {
      width: 32, height: 32, borderRadius: 10,
      justifyContent: "center", alignItems: "center",
      backgroundColor: colors.primary,
    },
    grid: { flex: 1, minHeight: 0, gap: 4 },
    metricRow: { flex: 1, minHeight: 0, flexDirection: "row", gap: 5 },
    metricCard: {
      flex: 1,
      minWidth: 0,
      borderColor: colors.border,
      borderWidth: 1,
      borderRadius: 11,
      backgroundColor: colors.surfaceSecondary,
      paddingHorizontal: 9,
      paddingVertical: 4,
      justifyContent: "space-between",
    },
    metricTop: {
      flexDirection: "row",
      justifyContent: "space-between",
      alignItems: "center",
      gap: 4,
    },
    metricIcon: {
      width: 20, height: 20, borderRadius: 6,
      alignItems: "center", justifyContent: "center",
      backgroundColor: colors.primaryLight, flexShrink: 0,
    },
    metricValue: {
      color: colors.textPrimary, fontSize: 25,
      lineHeight: 28, fontWeight: "900",
      includeFontPadding: false, flexShrink: 1,
    },
    metricLabel: {
      color: colors.textSecondary, fontSize: 11,
      lineHeight: 13, fontWeight: "700",
      includeFontPadding: false,
    },
    bottomRowLabel: {
      marginBottom: 2,
    },
    stateContainer: { flex: 1, alignItems: "center", justifyContent: "center", paddingHorizontal: 24 },
    stateTitle: { fontSize: 17, fontWeight: "800", color: colors.textPrimary, marginTop: 12, textAlign: "center" },
    stateMessage: { fontSize: 13, lineHeight: 20, color: colors.textSecondary, textAlign: "center", marginTop: 8 },
    retryButton: { marginTop: 16, paddingHorizontal: 20, paddingVertical: 11, borderRadius: 12, backgroundColor: colors.primary },
    retryText: { color: colors.white, fontWeight: "800", fontSize: 13 },
  });
}
