import type { BottomTabBarProps } from "expo-router/js-tabs";

import { Ionicons } from "@expo/vector-icons";
import { Pressable, StyleSheet, View } from "react-native";
import { AppText as Text } from "./InterTypography";
import { logDiagnosticEvent } from "../location/diagnosticLog";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useTheme } from "../theme/ThemeProvider";

type TabConfig = {
  name: "attendance" | "index" | "holidays" | "leave";
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
  activeIcon: keyof typeof Ionicons.glyphMap;
};

const TAB_CONFIG: TabConfig[] = [
  {
    name: "index",
    label: "Home",
    icon: "home-outline",
    activeIcon: "home",
  },
  {
    name: "attendance",
    label: "Attendance",
    icon: "time-outline",
    activeIcon: "time",
  },
  {
    name: "leave",
    label: "Leave",
    icon: "calendar-outline",
    activeIcon: "calendar",
  },
  {
    name: "holidays",
    label: "Holidays",
    icon: "sunny-outline",
    activeIcon: "sunny",
  },
];

const TAB_BAR_HEIGHT = 72;

export default function CustomTabBar({
  state,
  descriptors,
  emitter,
  navigateToTab,
}: BottomTabBarProps) {
  const { colors } = useTheme();

  const insets = useSafeAreaInsets();

  const styles = createStyles(colors, insets);

  const focusedRoute = state.routes[state.index];

  const focusedOptions = focusedRoute
    ? descriptors[focusedRoute.key]?.options
    : undefined;

  const tabBarStyle = focusedOptions?.tabBarStyle as
    | { display?: string }
    | undefined;

  if (tabBarStyle?.display === "none") {
    return null;
  }

  return (
    <View style={styles.container}>
      {TAB_CONFIG.map((tab) => {
        const route = state.routes.find((item) => item.name === tab.name);

        if (!route) {
          return null;
        }

        const routeIndex = state.routes.findIndex(
          (item) => item.name === tab.name,
        );

        const isFocused = state.index === routeIndex;
        const options = descriptors[route.key]?.options;
        const badgeCount = options?.tabBarBadge;
        const showBadge = typeof badgeCount === "number" && badgeCount > 0;
        const accessibilityLabel = options?.tabBarAccessibilityLabel ?? tab.label;

        const onPress = () => {
          const event = emitter.emit({
            type: "tabPress",
            target: route.key,
            canPreventDefault: true,
          });
          if (isFocused || event.defaultPrevented) {
            return;
          }

          void logDiagnosticEvent({
            level: "INFO",
            source: "CustomTabBar",
            event: "TAB_NAVIGATION_REQUESTED",
            message: "A bottom-menu navigation was requested.",
            details: {
              requestedRoute: route.name,
              currentRoute: focusedRoute?.name ?? "unknown",
            },
          }).catch((error) => {
            console.warn(
              "[HRMS_TAB_NAVIGATION_DIAGNOSTIC_FAILURE]",
              error instanceof Error ? error.name : typeof error,
            );
          });

          // Navigate immediately; diagnostic storage must not delay the tab switch.
          navigateToTab(route.key);
        };

        return (
          <Pressable
            key={route.key}
            onPress={onPress}
            style={({ pressed }) => [styles.tab, pressed && styles.pressed]}
            accessibilityRole="tab"
            accessibilityState={{ selected: isFocused }}
            accessibilityLabel={
              showBadge ? `${accessibilityLabel}, ${badgeCount} unread messages` : accessibilityLabel
            }
          >
            {isFocused && tab.name === "index" ? (
              <View style={styles.homeButton}>
                <Ionicons
                  name={tab.activeIcon}
                  size={24}
                  color={colors.white}
                />
              </View>
            ) : (
              <View style={styles.tabIcon}>
                <Ionicons
                  name={isFocused ? tab.activeIcon : tab.icon}
                  size={22}
                  color={isFocused ? colors.primary : colors.textMuted}
                />
                {showBadge && (
                  <View style={styles.tabBadge}>
                    <Text style={styles.tabBadgeText} numberOfLines={1}>
                      {badgeCount > 99 ? "99+" : badgeCount}
                    </Text>
                  </View>
                )}
              </View>
            )}

            <Text
              style={[styles.label, isFocused && styles.activeLabel]}
              numberOfLines={2}
            >
              {options?.title ?? tab.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

function createStyles(
  colors: {
    surface: string;
    textMuted: string;
    primary: string;
    danger: string;
    border: string;
    white: string;
  },
  insets: ReturnType<typeof useSafeAreaInsets>,
) {
  return StyleSheet.create({
    container: {
      minHeight: TAB_BAR_HEIGHT + insets.bottom,
      paddingTop: 4,
      paddingBottom: insets.bottom + 4,
      paddingLeft: insets.left,
      paddingRight: insets.right,
      backgroundColor: colors.surface,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-around",
      borderTopWidth: 1,
      borderTopColor: colors.border,
    },

    tab: {
      flex: 1,
      minWidth: 0,
      minHeight: 48,
      paddingHorizontal: 2,
      alignItems: "center",
      justifyContent: "center",
      gap: 4,
    },

    tabIcon: {
      position: "relative",
    },

    tabBadge: {
      position: "absolute",
      top: -6,
      left: 13,
      minWidth: 17,
      minHeight: 17,
      paddingHorizontal: 4,
      borderRadius: 9,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: colors.danger,
    },

    tabBadgeText: {
      fontSize: 9,
      fontWeight: "800",
      color: colors.white,
    },

    label: {
      fontSize: 10,
      fontWeight: "500",
      color: colors.textMuted,
      maxWidth: "100%",
      textAlign: "center",
    },

    activeLabel: {
      color: colors.primary,
      fontWeight: "700",
    },

    homeButton: {
      width: 46,
      height: 46,
      borderRadius: 23,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: colors.primary,
    },

    pressed: {
      opacity: 0.7,
      transform: [{ scale: 0.97 }],
    },
  });
}
