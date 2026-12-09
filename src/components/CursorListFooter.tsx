import { ActivityIndicator, Pressable, StyleSheet } from "react-native";

import { AppText as Text } from "./InterTypography";
import { useTheme } from "../theme/ThemeProvider";

export default function CursorListFooter({ hasMore, loading, failed, onLoadMore }: {
  hasMore: boolean;
  loading: boolean;
  failed: boolean;
  onLoadMore: () => void;
}) {
  const { colors } = useTheme();

  if (loading) {
    return <ActivityIndicator accessibilityLabel="Loading more" color={colors.primary} style={styles.footer} />;
  }
  if (!hasMore) return null;

  return (
    <Pressable accessibilityRole="button" onPress={onLoadMore} style={styles.footer}>
      <Text style={{ color: colors.primary }}>{failed ? "Retry loading more" : "Load more"}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  footer: { minHeight: 44, alignItems: "center", justifyContent: "center" },
});
