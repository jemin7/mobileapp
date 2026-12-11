import { Ionicons } from "@expo/vector-icons";
import { Modal, Pressable, ScrollView, StyleSheet, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import type { ReportableTaskParticipant } from "../api/taskReportsLogic";
import { useTheme } from "../theme/ThemeProvider";
import { AppText as Text } from "./InterTypography";

export default function TaskParticipantsModal({
  visible,
  taskLabel,
  participants,
  onClose,
  onReportParticipant,
}: {
  visible: boolean;
  taskLabel: string;
  participants: ReportableTaskParticipant[];
  onClose: () => void;
  onReportParticipant: (participant: ReportableTaskParticipant) => void;
}) {
  const { colors } = useTheme();
  const styles = createStyles(colors);

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <SafeAreaView style={styles.safeArea}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessible={false} />
        <View style={styles.sheet} accessibilityViewIsModal>
          <View style={styles.header}>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text accessibilityRole="header" style={styles.title}>
                Task Participants
              </Text>
              <Text numberOfLines={1} style={styles.subtitle}>
                {taskLabel}
              </Text>
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Close participants list"
              onPress={onClose}
              style={styles.closeButton}
            >
              <Ionicons name="close" size={20} color={colors.textSecondary} />
            </Pressable>
          </View>

          {participants.length === 0 ? (
            <View style={styles.emptyBox}>
              <Ionicons name="people-outline" size={30} color={colors.textMuted} />
              <Text style={styles.emptyText}>
                No other reportable participants are listed on this task.
              </Text>
            </View>
          ) : (
            <ScrollView style={styles.list} contentContainerStyle={styles.listContent}>
              {participants.map((participant) => (
                <View key={participant.employeeId} style={styles.row}>
                  <View style={styles.avatar}>
                    <Text style={styles.avatarText}>
                      {participant.name.slice(0, 2).toUpperCase()}
                    </Text>
                  </View>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text numberOfLines={1} style={styles.name}>
                      {participant.name}
                    </Text>
                    {participant.roleLabel ? (
                      <Text numberOfLines={1} style={styles.role}>
                        {participant.roleLabel}
                      </Text>
                    ) : null}
                  </View>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`Report ${participant.name}`}
                    onPress={() => onReportParticipant(participant)}
                    style={({ pressed }) => [styles.reportButton, pressed && styles.dimmed]}
                  >
                    <Ionicons name="flag-outline" size={15} color={colors.danger} />
                    <Text style={styles.reportButtonText}>Report User</Text>
                  </Pressable>
                </View>
              ))}
            </ScrollView>
          )}
        </View>
      </SafeAreaView>
    </Modal>
  );
}

function createStyles(colors: ReturnType<typeof useTheme>["colors"]) {
  return StyleSheet.create({
    safeArea: {
      flex: 1,
      justifyContent: "center",
      alignItems: "center",
      padding: 16,
      backgroundColor: "rgba(0,0,0,0.5)",
    },
    sheet: {
      width: "100%",
      maxWidth: 440,
      maxHeight: "82%",
      borderRadius: 22,
      padding: 18,
      backgroundColor: colors.dialogSurface,
      borderWidth: 1,
      borderColor: colors.border,
      gap: 12,
    },
    header: {
      flexDirection: "row",
      alignItems: "center",
      gap: 10,
    },
    title: {
      fontSize: 19,
      fontWeight: "800",
      color: colors.textPrimary,
    },
    subtitle: {
      marginTop: 2,
      fontSize: 12,
      color: colors.textSecondary,
    },
    closeButton: {
      width: 38,
      height: 38,
      borderRadius: 12,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: colors.surfaceSecondary,
    },
    list: {
      flexGrow: 0,
    },
    listContent: {
      gap: 8,
    },
    row: {
      flexDirection: "row",
      alignItems: "center",
      gap: 10,
      padding: 10,
      borderRadius: 14,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
    },
    avatar: {
      width: 38,
      height: 38,
      borderRadius: 12,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: colors.primaryLight,
    },
    avatarText: {
      fontSize: 13,
      fontWeight: "800",
      color: colors.primary,
    },
    name: {
      fontSize: 14,
      fontWeight: "700",
      color: colors.textPrimary,
    },
    role: {
      marginTop: 2,
      fontSize: 11,
      color: colors.textSecondary,
    },
    reportButton: {
      flexDirection: "row",
      alignItems: "center",
      gap: 5,
      paddingHorizontal: 10,
      paddingVertical: 8,
      borderRadius: 10,
      backgroundColor: colors.dangerBackground,
    },
    reportButtonText: {
      fontSize: 12,
      fontWeight: "700",
      color: colors.danger,
    },
    emptyBox: {
      alignItems: "center",
      justifyContent: "center",
      paddingVertical: 24,
      gap: 8,
    },
    emptyText: {
      fontSize: 13,
      textAlign: "center",
      color: colors.textSecondary,
    },
    dimmed: {
      opacity: 0.65,
    },
  });
}
