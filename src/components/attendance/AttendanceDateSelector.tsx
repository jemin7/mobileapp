import { Ionicons } from "@expo/vector-icons";
import DateTimePicker from "@react-native-community/datetimepicker";
import { useState } from "react";
import { Modal, Platform, Pressable, StyleSheet, View } from "react-native";

import { AppText as Text } from "../InterTypography";

import { useTheme } from "../../theme/ThemeProvider";
type AttendanceDateSelectorProps = {
  label: string;
  selectedDate: string | null;
  minimumDateKey?: string | null;
  maximumDateKey?: string | null;
  allowFutureDates?: boolean;
  onDateChange: (date: string) => void;
};

export default function AttendanceDateSelector({
  label,
  selectedDate,
  minimumDateKey,
  maximumDateKey,
  allowFutureDates = false,
  onDateChange,
}: AttendanceDateSelectorProps) {
  const { colors } = useTheme();

  const [draftDate, setDraftDate] = useState<Date | null>(null);

  const styles = createStyles(colors);

  const minimumDate = minimumDateKey ? dateKeyToDate(minimumDateKey) : undefined;
  const maximumDate = maximumDateKey ? dateKeyToDate(maximumDateKey) : allowFutureDates ? undefined : new Date();
  const initialDate = selectedDate ? dateKeyToDate(selectedDate) : maximumDate ?? new Date();
  const displayText = selectedDate ? formatDisplayDate(selectedDate) : "Select date";

  const handleConfirm = (date: Date) => {
    onDateChange(formatDateKey(date));
    setDraftDate(null);
  };

  const handleDismiss = () => setDraftDate(null);

  return (
    <>
      <Pressable
        onPress={() => setDraftDate(initialDate)}
        accessibilityRole="button"
        accessibilityLabel={`${label}, ${displayText}`}
        style={({ pressed }) => [styles.container, pressed && styles.pressed]}
      >
        <Text
          style={[styles.text, selectedDate && styles.selectedText]}
          numberOfLines={1}
          adjustsFontSizeToFit
          minimumFontScale={0.82}
        >
          {displayText}
        </Text>

        <Ionicons name="calendar-outline" size={21} color={colors.primary} />
      </Pressable>

      {Platform.OS === "android" && draftDate ? (
        <DateTimePicker
          value={draftDate}
          mode="date"
          display="default"
          minimumDate={minimumDate}
          maximumDate={maximumDate}
          onValueChange={(_event, date) => handleConfirm(date)}
          onDismiss={handleDismiss}
        />
      ) : null}

      {Platform.OS === "ios" && draftDate && (
        <Modal
          transparent
          animationType="fade"
          onRequestClose={handleDismiss}
        >
          <View style={styles.modalBackdrop}>
            <View style={styles.modalCard}>
              <Text style={styles.modalTitle}>{label}</Text>

              <DateTimePicker
                value={draftDate}
                mode="date"
                display="spinner"
                minimumDate={minimumDate}
                maximumDate={maximumDate}
                onValueChange={(_event, date) => setDraftDate(date)}
                onDismiss={handleDismiss}
              />

              <Pressable
                onPress={() => handleConfirm(draftDate)}
                accessibilityRole="button"
                style={({ pressed }) => [styles.doneButton, pressed && styles.pressed]}
              >
                <Text style={styles.doneButtonText}>Done</Text>
              </Pressable>
            </View>
          </View>
        </Modal>
      )}
    </>
  );
}

function formatDateKey(date: Date) {
  const year = date.getFullYear();

  const month = String(date.getMonth() + 1).padStart(2, "0");

  const day = String(date.getDate()).padStart(2, "0");

  return `${year}-${month}-${day}`;
}

function dateKeyToDate(dateKey: string) {
  const [year, month, day] = dateKey.split("-").map(Number);

  return new Date(year, month - 1, day);
}

function formatDisplayDate(dateKey: string) {
  const date = dateKeyToDate(dateKey);

  return date.toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

function createStyles(colors: {
  surface: string;
  dialogSurface: string;
  border: string;
  textMuted: string;
  textPrimary: string;
  primary: string;
  background: string;
}) {
  return StyleSheet.create({
    container: {
      minHeight: 56,

      paddingHorizontal: 12,

      borderRadius: 16,

      backgroundColor: colors.surface,

      borderWidth: 1,
      borderColor: colors.border,

      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: 8,
    },

    text: {
      flex: 1,
      minWidth: 0,
      fontSize: 15,
      fontWeight: "600",
      color: colors.textMuted,
    },

    selectedText: {
      color: colors.textPrimary,
    },

    pressed: {
      opacity: 0.75,
    },

    modalBackdrop: {
      flex: 1,

      alignItems: "center",
      justifyContent: "center",

      padding: 24,

      backgroundColor: "rgba(0, 0, 0, 0.45)",
    },

    modalCard: {
      width: "100%",

      borderRadius: 24,

      padding: 20,

      backgroundColor: colors.dialogSurface,
    },

    modalTitle: {
      marginBottom: 8,

      fontSize: 18,
      fontWeight: "800",

      color: colors.textPrimary,
    },

    doneButton: {
      marginTop: 8,

      minHeight: 48,

      borderRadius: 14,

      alignItems: "center",
      justifyContent: "center",

      backgroundColor: colors.primary,
    },

    doneButtonText: {
      fontSize: 15,
      fontWeight: "700",

      color: "#FFFFFF",
    },
  });
}
