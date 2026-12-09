import { useRef, useState } from "react";
import React from "react";
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
  Platform,
  StatusBar,
  useWindowDimensions,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { AppText as Text } from "./InterTypography";
import { useManagerScope } from "../hooks/useManagerScope";
import { useTheme } from "../theme/ThemeProvider";

export type HomeSection = "dashboard" | "team" | "reportees";

type Props = {
  activeSection: HomeSection;
  onSelect: (section: HomeSection) => void;
};

const MENU_WIDTH = 276;
const MENU_HEIGHT = 216;

const OPTIONS = [
  {
    value: "dashboard",
    label: "My Dashboard",
    description: "Your personal overview",
    icon: "grid-outline" as const,
  },
  {
    value: "reportees",
    label: "My Reportees",
    description: "Your direct reportees",
    icon: "git-network-outline" as const,
  },
  {
    value: "team",
    label: "My Team",
    description: "Team attendance overview",
    icon: "people-outline" as const,
  },
] as const;

export default function HomeSectionMenu({ activeSection, onSelect }: Props) {
  const [visible, setVisible] = useState(false);
  const { colors } = useTheme();
  const { hasReportees, canUseTeamAttendance } = useManagerScope();
  const visibleOptions = OPTIONS.filter((option) =>
    option.value === "dashboard" ||
    (option.value === "reportees" && (hasReportees || activeSection === "reportees")) ||
    (option.value === "team" && (canUseTeamAttendance || activeSection === "team")),
  );
  const menuHeight = Math.min(MENU_HEIGHT, visibleOptions.length * 64 + 24);
  const styles = createStyles(colors);

  const selectSection = (section: HomeSection) => {
    setVisible(false);
    onSelect(section);
  };

  const triggerRef = useRef<React.ElementRef<typeof View>>(null);
  const { width: windowWidth, height: windowHeight } = useWindowDimensions();

  const insets = useSafeAreaInsets();
  const [anchor, setAnchor] = useState({ bottom: 12, right: 12 });
  const topMargin = insets.top + 12;
  const bottomLimit = windowHeight - insets.bottom - 12;
  const menuWidth = Math.min(MENU_WIDTH, Math.max(0, windowWidth - insets.left - insets.right - 24));
  const top = Math.max(topMargin, Math.min(anchor.bottom, bottomLimit - menuHeight));
  const menuPosition = {
    top,
    right: Math.max(
      insets.right + 12,
      Math.min(anchor.right, windowWidth - menuWidth - insets.left - 12),
    ),
    width: menuWidth,
    maxHeight: Math.max(0, bottomLimit - top),
  };

  const openMenu = () => {
    triggerRef.current?.measureInWindow((x, y, width, height) => {
      setAnchor({
        bottom:
          y + height + (Platform.OS === "android" ? (StatusBar.currentHeight ?? 0) : 0) + 8,
        right: windowWidth - (x + width),
      });

      setVisible(true);
    });
  };

  return (
    <>
      <Pressable
        ref={triggerRef}
        onPress={openMenu}
        style={({ pressed }) => [
          styles.settingsButton,
          pressed && styles.pressed,
        ]}
        accessibilityRole="button"
        accessibilityLabel="Switch dashboard section"
      >
        <Ionicons
          name="swap-horizontal-outline"
          size={23}
          color={colors.textPrimary}
        />
      </Pressable>

      <Modal
        visible={visible}
        transparent
        animationType="fade"
        statusBarTranslucent
        onRequestClose={() => setVisible(false)}
      >
        <View style={styles.modalRoot}>
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={() => setVisible(false)}
            accessibilityLabel="Close section menu"
          />

          <ScrollView
            style={[styles.menu, menuPosition]}
            contentContainerStyle={styles.menuContent}
          >
            {visibleOptions.map((option) => {
              const selected = activeSection === option.value;

              return (
                <Pressable
                  key={option.value}
                  onPress={() => selectSection(option.value)}
                  style={({ pressed }) => [
                    styles.menuOption,
                    selected && styles.selectedOption,
                    pressed && styles.pressed,
                  ]}
                  accessibilityRole="button"
                  accessibilityState={{ selected }}
                >
                  <View
                    style={[styles.optionIcon, selected && styles.selectedIcon]}
                  >
                    <Ionicons
                      name={option.icon}
                      size={20}
                      color={selected ? colors.primary : colors.textSecondary}
                    />
                  </View>

                  <View style={styles.optionContent}>
                    <Text
                      style={[
                        styles.optionTitle,
                        selected && styles.selectedText,
                      ]}
                    >
                      {option.label}
                    </Text>

                    <Text style={styles.optionDescription}>
                      {option.description}
                    </Text>
                  </View>

                  {selected && (
                    <Ionicons
                      name="checkmark-circle"
                      size={21}
                      color={colors.primary}
                    />
                  )}
                </Pressable>
              );
            })}
          </ScrollView>
        </View>
      </Modal>
    </>
  );
}

function createStyles(colors: {
  surface: string;
  dialogSurface: string;
  surfaceSecondary: string;
  border: string;
  primary: string;
  primaryLight: string;
  textPrimary: string;
  textSecondary: string;
}) {
  return StyleSheet.create({
    settingsButton: {
      width: 44,
      height: 44,
      borderRadius: 14,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
    },

    modalRoot: {
      flex: 1,
      backgroundColor: "rgba(0,0,0,0.16)",
    },

    menu: {
      position: "absolute",
      borderRadius: 20,
      backgroundColor: colors.dialogSurface,
      borderWidth: 1,
      borderColor: colors.border,
      elevation: 14,
      shadowColor: "#000",
      shadowOffset: { width: 0, height: 6 },
      shadowOpacity: 0.18,
      shadowRadius: 14,
    },

    menuContent: { padding: 8 },

    menuOption: {
      minHeight: 64,
      flexDirection: "row",
      alignItems: "center",
      paddingHorizontal: 10,
      paddingVertical: 8,
      borderRadius: 14,
      gap: 12,
    },
    selectedOption: {
      backgroundColor: colors.primaryLight,
    },

    optionIcon: {
      width: 40,
      height: 40,
      borderRadius: 12,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: colors.surfaceSecondary,
    },

    optionTitle: {
      fontSize: 14,
      fontWeight: "700",
      color: colors.textPrimary,
    },

    selectedText: {
      color: colors.primary,
    },

    optionDescription: {
      marginTop: 3,
      fontSize: 11,
      color: colors.textSecondary,
    },

    selectedIcon: {
      backgroundColor: colors.surface,
    },

    optionContent: {
      flex: 1,
      minWidth: 0,
    },

    pressed: {
      opacity: 0.7,
    },
  });
}
