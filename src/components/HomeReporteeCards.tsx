import { Ionicons } from "@expo/vector-icons";
import { Pressable, StyleSheet, View } from "react-native";

import BlinkingDot from "./BlinkingDot";
import { AppText as Text } from "./InterTypography";
import {
  applyOffDutyStatusToReportee,
  isReporteeAbsent,
  isReporteeLiveIn,
  isReporteeLiveOut,
} from "../api/reporteesDashboard";
import {
  useManagerDirectReporteesDashboard,
  useManagerOnDutyReportees,
} from "../hooks/useManagerDirectReporteesDashboard";
import { useTheme } from "../theme/ThemeProvider";

type Colors = ReturnType<typeof useTheme>["colors"];
type Metric = {
  icon: React.ComponentProps<typeof Ionicons>["name"];
  label: string;
  value: number | undefined;
  color: string;
  category: string;
};

export default function HomeReporteeCards({
  reservedHeight,
  onSelectCategory,
}: {
  reservedHeight: number;
  onSelectCategory: (category: string) => void;
}) {
  const { colors } = useTheme();
  const styles = createStyles(colors);
  const query = useManagerDirectReporteesDashboard();
  const onDutyQuery = useManagerOnDutyReportees();
  const dashboard = query.data;
  const summary = dashboard?.summary;
  const onDutyCount = onDutyQuery.data?.count;
  const onDutyIds = onDutyQuery.data?.hasMemberList
    ? new Set(onDutyQuery.data.employees.map((employee) => employee.id))
    : null;
  const absentCount = dashboard
    ? onDutyIds
      ? dashboard.employees
          .map((employee) => applyOffDutyStatusToReportee(employee, onDutyIds))
          .filter(isReporteeAbsent).length
      : summary?.absent
    : undefined;

  const metrics: Metric[] = [
    {
      icon: "log-in-outline",
      label: "Live IN",
      value: dashboard?.employees.filter(isReporteeLiveIn).length,
      color: colors.success,
      category: "checked-in",
    },
    {
      icon: "log-out-outline",
      label: "Live OUT",
      value: dashboard?.employees.filter(isReporteeLiveOut).length,
      color: colors.danger,
      category: "checked-out",
    },
    {
      icon: "checkmark-circle-outline",
      label: "Present",
      value: summary?.present,
      color: colors.success,
      category: "present",
    },
    {
      icon: "person-remove-outline",
      label: "Absent",
      value: absentCount,
      color: colors.danger,
      category: "absent",
    },
    {
      icon: "alarm-outline",
      label: "Late",
      value: dashboard?.employees.filter((employee) => employee.isLateArrival).length,
      color: colors.warning,
      category: "late",
    },
    {
      icon: "calendar-outline",
      label: "On Leave",
      value: summary?.onLeave,
      color: colors.primary,
      category: "on-leave",
    },
  ];

  return (
    <View style={styles.container}>
      <View
        style={[
          styles.dashboardCard,
          reservedHeight > 0 ? { height: reservedHeight } : { minHeight: 360 },
        ]}
      >
        <Pressable style={styles.totalHeader} accessibilityRole="button" onPress={() => onSelectCategory("total")}>
          <View style={styles.totalLeft}>
            <Text style={styles.eyebrow} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.85}>TOTAL REPORTEES</Text>
            <Text style={styles.totalCount}>{summary?.total ?? "—"}</Text>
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

        <View style={styles.grid}>
          {[0, 2, 4].map((start) => (
            <View key={start} style={styles.metricRow}>
              {metrics.slice(start, start + 2).map((metric) => (
                <MetricTile
                  key={metric.category}
                  metric={metric}
                  colors={colors}
                  styles={styles}
                  onPress={() => onSelectCategory(metric.category)}
                />
              ))}
            </View>
          ))}
        </View>

        {query.isError ? (
          <Pressable
            onPress={() => {
              void query.refetch();
              if (onDutyQuery.isError) void onDutyQuery.refetch();
            }}
            accessibilityRole="button"
            accessibilityLabel="Retry reportee dashboard"
            style={styles.errorBar}
          >
            <Text style={styles.errorText}>Unable to load figures. Tap to retry.</Text>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

function MetricTile({
  metric,
  colors,
  styles,
  onPress,
}: {
  metric: Metric;
  colors: Colors;
  styles: ReturnType<typeof createStyles>;
  onPress: () => void;
}) {
  const isBottomRow = metric.category === "late" || metric.category === "on-leave";

  return (
    <Pressable style={styles.metricCard} accessibilityRole="button" onPress={onPress}>
      <View style={styles.metricTop}>
        <Text style={styles.metricValue} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}>
          {metric.value ?? "—"}
        </Text>
        <View style={[styles.metricIcon, { backgroundColor: colors.primaryLight }]}>
          <Ionicons name={metric.icon} size={13} color={metric.color} />
        </View>
      </View>
      <Text style={[styles.metricLabel, isBottomRow && styles.bottomRowLabel]} numberOfLines={1}>
        {metric.label}
      </Text>
    </Pressable>
  );
}

function createStyles(colors: Colors) {
  return StyleSheet.create({
    container: {
      paddingHorizontal: 20,
    },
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
    totalLeft: {
      flexDirection: "row",
      alignItems: "center",
      flexShrink: 1,
      gap: 8,
    },
    totalRight: {
      flexDirection: "row",
      alignItems: "center",
      flexShrink: 0,
      gap: 10,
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
      width: 32,
      height: 32,
      borderRadius: 10,
      justifyContent: "center",
      alignItems: "center",
      backgroundColor: colors.primary,
    },
    grid: {
      flex: 1,
      minHeight: 0,
      gap: 4,
    },
    metricRow: {
      flex: 1,
      minHeight: 0,
      flexDirection: "row",
      gap: 5,
    },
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
      width: 20,
      height: 20,
      borderRadius: 6,
      alignItems: "center",
      justifyContent: "center",
      flexShrink: 0,
    },
    metricValue: {
      color: colors.textPrimary,
      fontSize: 25,
      lineHeight: 28,
      fontWeight: "900",
      includeFontPadding: false,
      flexShrink: 1,
    },
    metricLabel: {
      color: colors.textSecondary,
      fontSize: 11,
      lineHeight: 13,
      fontWeight: "700",
      includeFontPadding: false,
    },
    bottomRowLabel: {
      marginBottom: 2,
    },
    errorBar: { paddingVertical: 4, alignItems: "center" },
    errorText: { color: colors.danger, fontSize: 11, fontWeight: "600" },
  });
}