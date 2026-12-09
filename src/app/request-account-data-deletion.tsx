import { Ionicons } from "@expo/vector-icons";
import { Stack, useRouter } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { Pressable, StyleSheet, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { AppText as Text } from "../components/InterTypography";
import { useTheme } from "../theme/ThemeProvider";

export default function RequestAccountDataDeletionScreen() {
  const router = useRouter();
  const { colors, theme } = useTheme();
  const styles = createStyles(colors);

  const handleBack = () => {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace("/(tabs)");
    }
  };

  return (
    <SafeAreaView style={styles.safeArea} edges={["top", "left", "right", "bottom"]}>
      <Stack.Screen options={{ headerShown: false }} />
      <StatusBar style={theme === "dark" ? "light" : "dark"} />

      <View style={styles.header}>
        <Pressable
          onPress={handleBack}
          style={({ pressed }) => [styles.backButton, pressed && styles.pressed]}
          accessibilityRole="button"
          accessibilityLabel="Go back"
        >
          <Ionicons name="arrow-back" size={21} color={colors.textPrimary} />
        </Pressable>

        <View style={styles.headerMiddle}>
          <Text style={styles.headerEyebrow}>EN-TIME HR</Text>
          <Text style={styles.headerLabel} numberOfLines={1}>
            Request Account &amp; Data Deletion
          </Text>
        </View>

        <View style={styles.headerIcon}>
          <Ionicons name="trash-outline" size={21} color={colors.primary} />
        </View>
      </View>

      <View style={styles.body} />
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
    body: {
      flex: 1,
    },
    pressed: {
      opacity: 0.75,
    },
  });
}
