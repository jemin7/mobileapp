import { Ionicons } from "@expo/vector-icons";
import { Stack } from "expo-router";
import { StyleSheet, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { AppText as Text } from "../components/InterTypography";
import { useTheme } from "../theme/ThemeProvider";

export default function NoticeScreen() {
  const { colors } = useTheme();

  return (
    <SafeAreaView edges={["left", "right", "bottom"]} style={[styles.screen, { backgroundColor: colors.background }]}>
      <Stack.Screen options={{
        headerShown: true,
        title: "Notice",
        headerStyle: { backgroundColor: colors.surface },
        headerTintColor: colors.textPrimary,
      }} />
      <View style={[styles.icon, { backgroundColor: colors.primaryLight }]}>
        <Ionicons name="megaphone-outline" size={26} color={colors.primary} />
      </View>
      <Text accessibilityRole="header" style={[styles.title, { color: colors.textPrimary }]}>
        Coming soon
      </Text>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, alignItems: "center", justifyContent: "center", gap: 12, padding: 20 },
  icon: { width: 52, height: 52, borderRadius: 16, alignItems: "center", justifyContent: "center" },
  title: { fontSize: 20, fontWeight: "700", textAlign: "center" },
});
