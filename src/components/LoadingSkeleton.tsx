import { useEffect, useRef, useState } from "react";
import {
  AccessibilityInfo,
  Animated,
  StyleSheet,
  View,
  type StyleProp,
  type ViewStyle,
} from "react-native";

import { useTheme } from "../theme/ThemeProvider";

type LoadingSkeletonProps = {
  label: string;
  variant?: "rows" | "cards" | "details" | "metrics" | "messages" | "summary";
  count?: number;
  style?: StyleProp<ViewStyle>;
};

export default function LoadingSkeleton({
  label,
  variant = "rows",
  count = 3,
  style,
}: LoadingSkeletonProps) {
  const { colors } = useTheme();
  const opacity = useRef(new Animated.Value(1)).current;
  const [reduceMotion, setReduceMotion] = useState(true);

  useEffect(() => {
    let mounted = true;
    void AccessibilityInfo.isReduceMotionEnabled()
      .then((enabled) => {
        if (mounted) setReduceMotion(enabled);
      })
      .catch(() => undefined);
    const subscription = AccessibilityInfo.addEventListener(
      "reduceMotionChanged",
      setReduceMotion,
    );

    return () => {
      mounted = false;
      subscription.remove();
    };
  }, []);

  useEffect(() => {
    opacity.setValue(1);
    if (reduceMotion) return;

    const pulse = Animated.loop(Animated.sequence([
      Animated.timing(opacity, {
        toValue: 0.5,
        duration: 650,
        useNativeDriver: true,
        isInteraction: false,
      }),
      Animated.timing(opacity, {
        toValue: 1,
        duration: 650,
        useNativeDriver: true,
        isInteraction: false,
      }),
    ]));
    pulse.start();
    return () => pulse.stop();
  }, [opacity, reduceMotion]);

  const bone = (shape: StyleProp<ViewStyle>) => (
    <View style={[styles.bone, { backgroundColor: colors.border }, shape]} />
  );
  const cardSurface = {
    backgroundColor: colors.surface,
    borderColor: colors.border,
  };

  return (
    <View
      style={[styles.container, style]}
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={label}
      accessibilityState={{ busy: true }}
    >
      <Animated.View
        style={[styles.stack, variant === "metrics" && styles.grid, { opacity }]}
        importantForAccessibility="no-hide-descendants"
        accessibilityElementsHidden
      >
        {variant === "details" ? (
          <View style={[styles.card, styles.details, cardSurface]}>
            {bone(styles.largeCircle)}
            {bone(styles.detailHeading)}
            {Array.from({ length: 4 }, (_, index) => (
              <View key={index} style={styles.detailRow}>
                {bone(styles.detailLabel)}
                {bone(styles.detailValue)}
              </View>
            ))}
          </View>
        ) : variant === "summary" ? (
          <View style={[styles.card, styles.summary, cardSurface]}>
            {bone(styles.summaryIcon)}
            <View style={styles.lines}>
              {bone(styles.primaryLine)}
              {bone(styles.secondaryLine)}
            </View>
            {bone(styles.summaryCount)}
          </View>
        ) : Array.from({ length: count }, (_, index) => {
          if (variant === "metrics") {
            return (
              <View
                key={index}
                style={[
                  styles.card,
                  count === 3 ? styles.metricThree : styles.metric,
                  cardSurface,
                ]}
              >
                {bone(styles.secondaryLine)}
                {bone(styles.metricValue)}
              </View>
            );
          }

          if (variant === "messages") {
            return (
              <View
                key={index}
                style={[styles.card, styles.message, index % 2 === 1 && styles.sent, cardSurface]}
              >
                {bone(styles.primaryLine)}
                {bone(styles.secondaryLine)}
              </View>
            );
          }

          return (
            <View key={index} style={[styles.card, styles.row, cardSurface]}>
              {bone(styles.circle)}
              <View style={styles.lines}>
                {bone(styles.primaryLine)}
                {bone(styles.secondaryLine)}
                {variant === "cards" && bone(styles.tertiaryLine)}
              </View>
              {variant === "cards" && bone(styles.badge)}
            </View>
          );
        })}
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { width: "100%" },
  stack: { gap: 10 },
  grid: { flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between" },
  card: { padding: 14, borderWidth: 1, borderRadius: 14 },
  row: { flexDirection: "row", alignItems: "center", gap: 12 },
  lines: { flex: 1, minWidth: 0, gap: 8 },
  bone: { borderRadius: 6 },
  circle: { width: 38, height: 38, borderRadius: 19 },
  largeCircle: { width: 52, height: 52, borderRadius: 26, alignSelf: "center" },
  primaryLine: { width: "78%", height: 13 },
  secondaryLine: { width: "52%", height: 10 },
  tertiaryLine: { width: "63%", height: 10 },
  badge: { width: 46, height: 18, borderRadius: 9, alignSelf: "flex-start" },
  details: { gap: 16, padding: 20 },
  detailHeading: { width: "55%", height: 18, alignSelf: "center", marginBottom: 6 },
  detailRow: { flexDirection: "row", justifyContent: "space-between", gap: 8 },
  detailLabel: { width: "34%", height: 11 },
  detailValue: { width: "42%", height: 11 },
  metric: { width: "48.5%", gap: 8 },
  metricThree: {
    flexGrow: 1,
    flexBasis: "30%",
    minWidth: "29%",
    paddingHorizontal: 13,
    paddingVertical: 14,
    borderRadius: 17,
    gap: 10,
  },
  metricValue: { width: 32, height: 22 },
  summary: {
    flexDirection: "row",
    alignItems: "center",
    padding: 15,
    borderRadius: 18,
    gap: 12,
  },
  summaryIcon: { width: 45, height: 45, borderRadius: 14 },
  summaryCount: { width: 28, height: 28, borderRadius: 8 },
  message: { width: "65%", gap: 8 },
  sent: { alignSelf: "flex-end" },
});
