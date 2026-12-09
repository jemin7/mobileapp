import { Ionicons } from "@expo/vector-icons";
import { Pressable, StyleSheet, View } from "react-native";

import { AppText as Text } from "./InterTypography";
import { useManagerDirectReporteesDashboard } from "../hooks/useManagerDirectReporteesDashboard";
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
  const dashboard = query.data;
  const summary = dashboard?.summary;

  const metrics: Metric[] = [
    {
      icon: "checkmark-circle-outline",
      label: "Today's Present",
      value: summary?.present,
      color: colors.success,
      category: "present",
    },
    {
      icon: "alarm-outline",
      label: "Today's Late",
      value: dashboard?.employees.filter((employee) => employee.isLateArrival).length,
      color: colors.warning,
      category: "late",
    },
    {
      icon: "person-remove-outline",
      label: "Today's Absent",
      value: summary?.absent,
      color: colors.danger,
      category: "absent",
    },
    {
      icon: "calendar-outline",
      label: "On Leave",
      value: summary?.onLeave,
      color: colors.primary,
      category: "on-leave",
    },
    {
      icon: "log-out-outline",
      label: "Today's Checkout",
      value: dashboard?.employees.filter((employee) => Boolean(employee.outTime)).length,
      color: colors.success,
      category: "checked-out",
    },
    {
      icon: "alert-circle-outline",
      label: "Missed Checkout",
      value: summary?.noCheckout,
      color: colors.danger,
      category: "missed-checkout",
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
            <Text style={styles.eyebrow}>TOTAL REPORTEES</Text>
            <Text style={styles.totalCount}>{summary?.total ?? "—"}</Text>
          </View>
          <View style={styles.totalIcon}>
            <Ionicons name="people-outline" size={25} color={colors.white} />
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
            onPress={() => void query.refetch()}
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
  return (
    <Pressable style={styles.metricCard} accessibilityRole="button" onPress={onPress}>
      <View style={styles.metricTop}>
        <Text style={styles.metricValue} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}>
          {metric.value ?? "—"}
        </Text>
        <View style={[styles.metricIcon, { backgroundColor: colors.primaryLight }]}>
          <Ionicons name={metric.icon} size={16} color={metric.color} />
        </View>
      </View>
      <Text style={styles.metricLabel} numberOfLines={2} adjustsFontSizeToFit minimumFontScale={0.8}>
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
      padding: 10,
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
      minHeight: 54,
      paddingHorizontal: 12,
      paddingVertical: 6,
      borderRadius: 16,
      backgroundColor: colors.primaryLight,
      marginBottom: 6,
    },
    totalLeft: {
      flexDirection: "row",
      alignItems: "center",
      flexShrink: 1,
      gap: 12,
    },
    eyebrow: {
      color: colors.primary,
      fontSize: 10,
      fontWeight: "800",
      letterSpacing: 0.4,
      flexShrink: 1,
    },
    totalCount: {
      color: colors.textPrimary,
      fontSize: 25,
      lineHeight: 30,
      fontWeight: "900",
    },
    totalIcon: {
      width: 36,
      height: 36,
      borderRadius: 11,
      justifyContent: "center",
      alignItems: "center",
      backgroundColor: colors.primary,
      marginLeft: 8,
    },
    grid: {
      flex: 1,
      minHeight: 0,
      gap: 5,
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
      borderRadius: 12,
      backgroundColor: colors.surfaceSecondary,
      paddingHorizontal: 9,
      paddingVertical: 6,
      justifyContent: "space-between",
    },
    metricTop: {
      flexDirection: "row",
      justifyContent: "space-between",
      alignItems: "flex-start",
      gap: 4,
    },
    metricIcon: {
      width: 26,
      height: 26,
      borderRadius: 8,
      alignItems: "center",
      justifyContent: "center",
      flexShrink: 0,
    },
    metricValue: {
      color: colors.textPrimary,
      fontSize: 20,
      lineHeight: 25,
      fontWeight: "900",
      flexShrink: 1,
    },
    metricLabel: {
      color: colors.textSecondary,
      fontSize: 10,
      lineHeight: 13,
      fontWeight: "700",
    },
    errorBar: { paddingVertical: 5, alignItems: "center" },
    errorText: { color: colors.danger, fontSize: 11, fontWeight: "600" },
  });
}