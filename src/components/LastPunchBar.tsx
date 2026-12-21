import { Ionicons } from "@expo/vector-icons";
import { StyleSheet, View } from "react-native";

import { useTheme } from "../theme/ThemeProvider";
import { formatLastPunchTime } from "../utils/punchTime";
import { AppText as Text } from "./InterTypography";

type LastPunchBarProps = {
  timestamp?: string | null;
  labelPrefix?: string;
};

export default function LastPunchBar({
  timestamp,
  labelPrefix = "Last punch",
}: LastPunchBarProps) {
  const { theme } = useTheme();
  const formattedTime = formatLastPunchTime(timestamp);
  const hasPunch = Boolean(formattedTime);
  const isDark = theme === "dark";

  const backgroundColor = hasPunch
    ? isDark
      ? "#232640"
      : "#EEF2FF"
    : isDark
      ? "#20242C"
      : "#F3F4F6";

  const borderColor = hasPunch
    ? isDark
      ? "#525B99"
      : "#C7D2FE"
    : isDark
      ? "#3B4252"
      : "#D1D5DB";

  const iconColor = hasPunch
    ? isDark
      ? "#A5B4FC"
      : "#4F46E5"
    : isDark
      ? "#94A3B8"
      : "#6B7280";

  const textColor = hasPunch
    ? isDark
      ? "#F8FAFC"
      : "#312E81"
    : isDark
      ? "#CBD5E1"
      : "#4B5563";

  return (
    <View
      style={[
        styles.container,
        {
          backgroundColor,
          borderColor,
        },
      ]}
      accessible
      accessibilityLabel={
        hasPunch ? `${labelPrefix} ${formattedTime}` : "No punch recorded"
      }
    >
      <Ionicons name="time-outline" size={12.5} color={iconColor} />
      <Text style={[styles.timeText, { color: textColor }]} numberOfLines={1}>
        {formattedTime ?? "--:--"}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
    paddingHorizontal: 7,
    paddingVertical: 4,
    borderRadius: 8,
    borderWidth: 1,
    flexShrink: 0,
  },
  timeText: {
    fontSize: 10.5,
    lineHeight: 14,
    fontWeight: "700",
    fontVariant: ["tabular-nums"],
  },
});
