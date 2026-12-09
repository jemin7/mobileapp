import { Ionicons } from "@expo/vector-icons";
import { Stack, useRouter, type Href } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { Pressable, ScrollView, StyleSheet, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { isCompanyAdmin, isMobileAdminAccount } from "../api/auth";
import { useAuth } from "../auth/AuthProvider";
import { AppText as Text } from "../components/InterTypography";
import { useCompanySubscription } from "../hooks/useCompanySubscription";
import { useTheme } from "../theme/ThemeProvider";

type PolicyOption = {
  label: string;
  description: string;
  icon: keyof typeof Ionicons.glyphMap;
  href: "/privacy-and-data-policy" | "/terms-of-use" | "/help-and-support";
};

const POLICY_OPTIONS: PolicyOption[] = [
  {
    label: "Privacy and Data Policy",
    description: "Review mobile privacy and data policy",
    icon: "shield-checkmark-outline",
    href: "/privacy-and-data-policy",
  },
  {
    label: "Terms of Use",
    description: "Review terms and conditions",
    icon: "document-text-outline",
    href: "/terms-of-use",
  },
  {
    label: "Help & Support",
    description: "Get account and app assistance",
    icon: "help-circle-outline",
    href: "/help-and-support",
  },
];

export default function PrivacyAndUserPolicyScreen() {
  const router = useRouter();
  const { colors, theme } = useTheme();
  const { user } = useAuth();
  const { allowsRoute } = useCompanySubscription();
  const styles = createStyles(colors);

  const canViewPrivacyPolicy =
    isCompanyAdmin(user) ||
    isMobileAdminAccount(user) ||
    allowsRoute("/privacy-and-data-policy");

  const visibleOptions = POLICY_OPTIONS.filter(
    (option) =>
      option.href !== "/privacy-and-data-policy" || canViewPrivacyPolicy,
  );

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
      edges={["top", "left", "right", "bottom"]}
    >
      <Stack.Screen options={{ headerShown: false }} />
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

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.card}>
          {visibleOptions.map((option, index) => (
            <Pressable
              key={option.href}
              onPress={() => router.push(option.href as Href)}
              style={({ pressed }) => [
                styles.optionRow,
                index < visibleOptions.length - 1 && styles.optionRowBorder,
                pressed && styles.pressed,
              ]}
              accessibilityRole="button"
              accessibilityLabel={option.label}
            >
              <View style={styles.optionIcon}>
                <Ionicons
                  name={option.icon}
                  size={20}
                  color={colors.primary}
                />
              </View>

              <View style={styles.optionContent}>
                <Text style={styles.optionTitle}>{option.label}</Text>
                <Text style={styles.optionDescription}>
                  {option.description}
                </Text>
              </View>

              <Ionicons
                name="chevron-forward"
                size={18}
                color={colors.textSecondary}
                accessible={false}
              />
            </Pressable>
          ))}
        </View>
      </ScrollView>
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
    scroll: {
      flex: 1,
    },
    content: {
      padding: 16,
    },
    card: {
      backgroundColor: colors.surface,
      borderRadius: 20,
      borderWidth: 1,
      borderColor: colors.border,
      overflow: "hidden",
    },
    optionRow: {
      flexDirection: "row",
      alignItems: "center",
      paddingHorizontal: 14,
      paddingVertical: 14,
      gap: 12,
    },
    optionRowBorder: {
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: colors.border,
    },
    optionIcon: {
      width: 40,
      height: 40,
      borderRadius: 12,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: colors.primaryLight,
    },
    optionContent: {
      flex: 1,
      minWidth: 0,
    },
    optionTitle: {
      fontSize: 14,
      fontWeight: "700",
      color: colors.textPrimary,
    },
    optionDescription: {
      marginTop: 3,
      fontSize: 12,
      color: colors.textSecondary,
    },
    pressed: {
      opacity: 0.75,
    },
  });
}
