import { Ionicons } from "@expo/vector-icons";
import RenderHTML from "@native-html/render";
import { ActivityIndicator, Linking, Modal, Pressable, ScrollView, StyleSheet, View, useWindowDimensions } from "react-native";

import type { MobileAppPolicy } from "../api/mobileAppPolicy";
import { formatPolicyHtml } from "../auth/MobilePolicyGate";
import { useTheme } from "../theme/ThemeProvider";
import { AppText as Text } from "./InterTypography";

type DecisionProps = {
  policy: MobileAppPolicy;
  onDecision: (accepted: boolean) => void;
};

export default function GpsAttendanceDisclosure(props: DecisionProps) {
  return (
    <FeaturePolicyDialog
      {...props}
      title="GPS Attendance Disclosure and Consent"
      compact
      icon="location-outline"
      summary="EN-TimeHR collects your device location when you check in or out. Your location is saved with your attendance record and shared with your employer to verify the punch."
      acceptLabel="Agree & Allow"
    />
  );
}

export function FeaturePolicyDialog({ policy, onDecision, title, icon, summary, acceptLabel, busy = false, error, compact = false }: DecisionProps & {
  title: string;
  icon: React.ComponentProps<typeof Ionicons>["name"];
  summary?: string;
  acceptLabel: string;
  busy?: boolean;
  error?: string;
  compact?: boolean;
}) {
  const { colors } = useTheme();
  const { width } = useWindowDimensions();
  const dialogWidth = Math.min(width - 40, 440);
  const padding = compact ? 12 : 20;
  const html = formatPolicyHtml(policy.bodyHtml);
  const bodyHtml = compact
    ? html.replace(/^(\s*(?:<(?:div|section)\b[^>]*>\s*)*)<h([1-6])\b[^>]*>([\s\S]*?)<\/h\2>\s*/i, (heading, wrapper, _level, content) => {
        const label = content.replace(/<[^>]*>/g, "")
          .replace(/&(?:amp|#38|#x26);/gi, "&")
          .replace(/&nbsp;/gi, " ")
          .replace(/\s+/g, " ")
          .trim();
        return label.toLowerCase() === title.toLowerCase() ? wrapper : heading;
      })
    : html;

  return (
    <Modal transparent animationType="fade" onRequestClose={() => { if (!busy) onDecision(false); }}>
      <View style={styles.backdrop}>
        <View
          accessibilityViewIsModal
          style={[styles.dialog, compact && styles.compactDialog, { width: dialogWidth, padding, backgroundColor: colors.surface }]}
        >
          <View style={compact ? styles.compactHeader : styles.header}>
            <View style={[styles.icon, compact && styles.compactIcon, { backgroundColor: colors.primaryLight }]}>
              <Ionicons name={icon} size={compact ? 19 : 23} color={colors.primary} />
            </View>
            <Text accessibilityRole="header" style={[styles.title, compact && styles.compactTitle, { color: colors.textPrimary }]}>
              {title}
            </Text>
          </View>
          <ScrollView style={styles.content}>
            {summary && <Text style={[styles.summary, { color: colors.textSecondary }]}>{summary}</Text>}
            <RenderHTML
              contentWidth={Math.max(1, dialogWidth - padding * 2)}
              source={{ html: bodyHtml }}
              tagsStyles={compact ? { p: { marginTop: 4, marginBottom: 8 } } : undefined}
              baseStyle={{ color: colors.textPrimary, fontSize: 14, lineHeight: 21 }}
              ignoredDomTags={["script", "style", "iframe", "object", "embed", "form", "img"]}
              renderersProps={{
                a: {
                  onPress: (_event, href) => {
                    if (/^https:\/\//i.test(href)) void Linking.openURL(href).catch(() => undefined);
                  },
                },
              }}
            />
          </ScrollView>
          {error && <Text accessibilityRole="alert" style={{ color: colors.danger }}>{error}</Text>}
          <View style={styles.actions}>
            <Pressable accessibilityRole="button" disabled={busy} onPress={() => onDecision(false)} style={[styles.button, { backgroundColor: colors.surfaceSecondary }]}>
              <Text style={[styles.buttonText, { color: colors.textPrimary }]}>Cancel</Text>
            </Pressable>
            <Pressable accessibilityRole="button" accessibilityState={{ disabled: busy, busy }} disabled={busy} onPress={() => onDecision(true)} style={[styles.button, { backgroundColor: colors.primary }]}>
              {busy ? <ActivityIndicator color={colors.white} /> : <Text style={[styles.buttonText, { color: colors.white }]}>{acceptLabel}</Text>}
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    padding: 20,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(0,0,0,0.50)",
  },
  dialog: { borderRadius: 22, maxHeight: "90%", gap: 12 },
  compactDialog: { maxHeight: "70%", gap: 8 },
  header: { gap: 12 },
  compactHeader: { flexDirection: "row", alignItems: "center", gap: 8 },
  compactIcon: { width: 32, height: 32, borderRadius: 10 },
  compactTitle: { flex: 1, fontSize: 16 },
  icon: { width: 42, height: 42, borderRadius: 14, alignItems: "center", justifyContent: "center" },
  title: { fontSize: 19, fontWeight: "800" },
  content: { flexGrow: 0, flexShrink: 1 },
  summary: { fontSize: 14, lineHeight: 21 },
  actions: { flexDirection: "row", flexWrap: "wrap", justifyContent: "flex-end", gap: 8 },
  button: { minHeight: 48, paddingHorizontal: 13, paddingVertical: 8, justifyContent: "center", borderRadius: 12 },
  buttonText: { fontSize: 14, fontWeight: "700" },
});
