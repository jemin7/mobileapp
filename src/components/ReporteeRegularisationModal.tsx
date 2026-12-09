import { Ionicons } from "@expo/vector-icons";
import DateTimePicker from "@react-native-community/datetimepicker";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import {
  getRegularisationAttendance,
  getRegularisationEmployee,
  regularisationStatuses,
  regularisationStatusKey,
  submitRegularisation,
} from "../api/regularisation";
import { useAuth } from "../auth/AuthProvider";
import { useTheme } from "../theme/ThemeProvider";
import { AppText as Text, AppTextInput as TextInput } from "./InterTypography";

type Employee = { id: number; name: string; code?: string | null };
type Props = {
  employee: Employee;
  date: string;
  onClose: () => void;
};
type Choice = (typeof regularisationStatuses)[number]["value"];

function dateKey(value: Date): string {
  return [value.getFullYear(), value.getMonth() + 1, value.getDate()]
    .map((part) => String(part).padStart(2, "0")).join("-");
}

export function ReporteeRegularisationModal({ employee, date, onClose }: Props) {
  const { colors } = useTheme();
  const { user, accessToken } = useAuth();
  const managerId = user?.employee?.id ?? user?.id;
  const queryClient = useQueryClient();
  const [showStatuses, setShowStatuses] = useState(false);
  const [attendanceDate, setAttendanceDate] = useState(date);
  const [showDate, setShowDate] = useState(false);
  const [didFetch, setDidFetch] = useState(false);
  const [requestedStatus, setRequestedStatus] = useState<Choice | null>(null);
  const [reason, setReason] = useState("");
  const [remarks, setRemarks] = useState("");
  const [error, setError] = useState("");
  const submitting = useRef(false);
  const styles = makeStyles(colors);

  const employeeQuery = useQuery({
    queryKey: ["regularisation-employee", managerId, employee.id],
    queryFn: ({ signal }) => {
      if (!accessToken) throw new Error("Sign in to load attendance details.");
      return getRegularisationEmployee(employee.id, accessToken, signal);
    },
    enabled: Boolean(managerId && accessToken),
    staleTime: 5 * 60_000,
  });

  const attendanceQuery = useQuery({
    queryKey: ["reportee-regularisation", managerId, employee.id, attendanceDate],
    queryFn: ({ signal }) => {
      if (!accessToken) throw new Error("Sign in to load attendance details.");
      return getRegularisationAttendance(employee.id, attendanceDate, accessToken, signal);
    },
    enabled: false,
    retry: false,
  });

  const attendance = didFetch && !attendanceQuery.isError ? attendanceQuery.data : undefined;
  const actualStatus = attendance?.actualStatus ?? "";
  const actualKey = regularisationStatusKey(actualStatus);
  const canSubmit = Boolean(accessToken && employeeQuery.data && attendance && requestedStatus && requestedStatus !== actualKey && reason.trim());

  const mutation = useMutation({
    mutationFn: () => {
      if (!accessToken || !employeeQuery.data || !attendance || !requestedStatus || requestedStatus === actualKey || !reason.trim()) {
        throw new Error("Fetch the attendance status, choose a different status and enter a reason.");
      }
      return submitRegularisation(employeeQuery.data, attendance, attendanceDate, requestedStatus, reason, remarks, accessToken);
    },
    onSuccess: () => {
      for (const key of [
        "reportee-regularisation",
        "manager-direct-reportees-dashboard",
        "manager-direct-reportees",
        "manager-team-members",
        "team-approvals",
      ]) {
        void queryClient.invalidateQueries({ queryKey: [key] });
      }
    },
  });

  function resetStatus() {
    setDidFetch(false);
    setShowStatuses(false);
    setRequestedStatus(null);
    setError("");
  }

  async function submit() {
    if (!canSubmit || submitting.current || attendanceQuery.isFetching) return;
    submitting.current = true;
    setError("");
    try {
      const result = await mutation.mutateAsync();
      onClose();
      Alert.alert(
        "Regularisation saved",
        result?.status?.toLowerCase() === "approved"
          ? "The attendance correction was approved."
          : "The attendance correction was submitted.",
      );
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Could not submit the request.");
    } finally {
      submitting.current = false;
    }
  }

  const busy = mutation.isPending || attendanceQuery.isFetching;
  const close = () => {
    if (!submitting.current) onClose();
  };
  const dateValue = new Date(`${attendanceDate}T12:00:00`);
  const selectedStatus = regularisationStatuses.find((status) => status.value === requestedStatus);
  const fetchDisabled = !employeeQuery.data || !accessToken || busy;
  const branch = employeeQuery.data;
  const branchLabel = branch?.branchName || (branch?.branchesID ? `Branch #${branch.branchesID}` : "No branch assigned");

  return (
    <Modal transparent visible animationType="fade" onRequestClose={close}>
      <KeyboardAvoidingView style={styles.backdrop} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <Pressable style={StyleSheet.absoluteFill} onPress={close} accessible={false} />
        <SafeAreaView edges={["bottom", "left", "right"]} style={styles.sheet} accessibilityViewIsModal>
          <View style={styles.header}>
            <Text accessibilityRole="header" style={[styles.title, styles.flex]}>Regularise attendance</Text>
            <Pressable onPress={close} disabled={mutation.isPending} style={styles.close} accessibilityRole="button" accessibilityLabel="Close">
              <Ionicons name="close" color={colors.textPrimary} size={23} />
            </Pressable>
          </View>

          <ScrollView style={styles.scroll} contentContainerStyle={styles.form} keyboardShouldPersistTaps="handled">
            <Text style={styles.label}>Branch</Text>
            <Text style={styles.secondary}>
              {employeeQuery.isLoading ? "Loading branch…" : employeeQuery.isError ? "Branch unavailable" : branchLabel}
            </Text>
            {employeeQuery.isError ? (
              <Pressable accessibilityRole="button" style={styles.option} onPress={() => void employeeQuery.refetch()}>
                <Text style={styles.error}>Retry employee details</Text>
              </Pressable>
            ) : null}

            <Text style={styles.label}>Employee *</Text>
            <View style={[styles.field, styles.readOnly]}>
              <Text style={styles.label}>{employee.name} [{employee.code || employee.id}]</Text>
            </View>

            <Text style={styles.label}>Attendance date *</Text>
            <View style={styles.dateRow}>
              <Pressable
                style={[styles.field, styles.option, styles.flex]}
                accessibilityRole="button"
                disabled={busy}
                onPress={() => setShowDate((value) => !value)}
              >
                <Ionicons name="calendar-outline" size={20} color={colors.primary} />
                <Text style={[styles.label, styles.flex]}>
                  {dateValue.toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric" })}
                </Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                disabled={fetchDisabled}
                style={[styles.choice, fetchDisabled && styles.disabled]}
                onPress={() => {
                  setShowDate(false);
                  resetStatus();
                  setDidFetch(true);
                  void attendanceQuery.refetch();
                }}
              >
                <Text style={styles.label}>{attendanceQuery.isFetching ? "Fetching…" : "Fetch"}</Text>
              </Pressable>
            </View>
            {showDate ? (
              <DateTimePicker
                value={dateValue}
                mode="date"
                display={Platform.OS === "ios" ? "inline" : "default"}
                maximumDate={new Date()}
                onValueChange={(_event, value) => {
                  if (value) {
                    setAttendanceDate(dateKey(value));
                    resetStatus();
                  }
                  setShowDate(false);
                }}
                onDismiss={() => setShowDate(false)}
              />
            ) : null}
            <Text style={styles.label}>Actual status (system detected)</Text>
            {attendanceQuery.isFetching ? (
              <ActivityIndicator color={colors.primary} accessibilityLabel="Fetching attendance status" />
            ) : didFetch && attendanceQuery.isError ? (
              <Text accessibilityRole="alert" style={styles.error}>{attendanceQuery.error.message}</Text>
            ) : (
              <Text style={styles.secondary}>
                {regularisationStatuses.find((status) => status.value === actualKey)?.label || actualStatus || "Tap Fetch to load the status."}
                {attendance?.isRegularized ? " · Already regularised" : ""}
              </Text>
            )}

            <Text style={styles.label}>Request to change as *</Text>
            <Pressable
              style={[styles.field, styles.statusField, (!attendance || busy) && styles.disabled]}
              accessibilityRole="button"
              accessibilityLabel={selectedStatus ? `Requested status: ${selectedStatus.label}` : "Select requested status"}
              accessibilityState={{ expanded: showStatuses, disabled: !attendance || busy }}
              disabled={!attendance || busy}
              onPress={() => setShowStatuses((value) => !value)}
            >
              <Text style={styles.label}>{selectedStatus?.label ?? "Select status"}</Text>
              <Ionicons name={showStatuses ? "chevron-up" : "chevron-down"} size={18} color={colors.textSecondary} />
            </Pressable>
            {showStatuses ? (
              <View style={styles.statusOptions}>
                {regularisationStatuses.map(({ value, label }) => {
                  const selected = requestedStatus === value;
                  const disabled = value === actualKey || busy;
                  return (
                    <Pressable
                      key={value}
                      accessibilityRole="radio"
                      accessibilityState={{ checked: selected, disabled }}
                      disabled={disabled}
                      style={[styles.statusOption, selected && styles.selected, disabled && styles.disabled]}
                      onPress={() => {
                        setRequestedStatus(value);
                        setShowStatuses(false);
                      }}
                    >
                      <Text style={styles.label}>{label}</Text>
                      {selected ? <Ionicons name="checkmark" size={18} color={colors.primary} /> : null}
                    </Pressable>
                  );
                })}
              </View>
            ) : null}

            <Text style={styles.label}>Reason *</Text>
            <TextInput accessibilityLabel="Reason" placeholder="Explain the correction" placeholderTextColor={colors.textMuted}
              multiline editable={!mutation.isPending} value={reason} onChangeText={setReason} style={styles.input} />
            <Text style={styles.label}>Remarks</Text>
            <TextInput accessibilityLabel="Remarks" placeholder="Optional remarks" placeholderTextColor={colors.textMuted}
              multiline editable={!mutation.isPending} value={remarks} onChangeText={setRemarks} style={styles.input} />
            {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
          </ScrollView>
          <Pressable accessibilityRole="button" accessibilityState={{ busy: mutation.isPending, disabled: !canSubmit || busy }}
            style={[styles.submit, (!canSubmit || busy) && styles.disabled]} disabled={!canSubmit || busy} onPress={() => void submit()}>
            {mutation.isPending ? <ActivityIndicator color={colors.white} /> : <Text style={styles.submitText}>Save regularisation</Text>}
          </Pressable>
        </SafeAreaView>
      </KeyboardAvoidingView>
    </Modal>
  );
}

function makeStyles(colors: ReturnType<typeof useTheme>["colors"]) {
  return StyleSheet.create({
    backdrop: { flex: 1, justifyContent: "flex-end", backgroundColor: "rgba(0,0,0,0.55)" },
    sheet: { width: "100%", maxWidth: 560, maxHeight: "90%", alignSelf: "center", padding: 18, backgroundColor: colors.dialogSurface, borderTopLeftRadius: 24, borderTopRightRadius: 24 },
    header: { flexDirection: "row", alignItems: "center", gap: 8, marginBottom: 10 },
    flex: { flex: 1 },
    title: { fontSize: 20, fontWeight: "800", color: colors.textPrimary },
    secondary: { color: colors.textSecondary, fontSize: 14, lineHeight: 20 },
    close: { minHeight: 48, minWidth: 48, alignItems: "center", justifyContent: "center" },
    option: { flexDirection: "row", gap: 10, alignItems: "center", minHeight: 48 },
    scroll: { flexShrink: 1, marginHorizontal: -8 },
    form: { gap: 9, paddingVertical: 6, paddingHorizontal: 8 },
    label: { color: colors.textPrimary, fontSize: 14, fontWeight: "600" },
    dateRow: { flexDirection: "row", alignItems: "stretch", gap: 8 },
    readOnly: { justifyContent: "center", paddingVertical: 10, backgroundColor: colors.surfaceSecondary },
    statusField: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 8 },
    statusOptions: { borderWidth: 1, borderColor: colors.border, borderRadius: 10, overflow: "hidden" },
    statusOption: { minHeight: 48, paddingHorizontal: 11, flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
    choice: { minHeight: 44, justifyContent: "center", paddingHorizontal: 10, borderRadius: 10, borderWidth: 1, borderColor: colors.border },
    selected: { backgroundColor: colors.primaryLight, borderColor: colors.primary },
    field: { minHeight: 46, paddingHorizontal: 11, borderRadius: 10, borderWidth: 1, borderColor: colors.border, color: colors.textPrimary },
    input: { minHeight: 88, padding: 11, textAlignVertical: "top", borderRadius: 10, borderWidth: 1, borderColor: colors.border, color: colors.textPrimary },
    error: { color: colors.danger, fontSize: 13 },
    submit: { marginTop: 12, minHeight: 48, borderRadius: 13, alignItems: "center", justifyContent: "center", backgroundColor: colors.primary },
    submitText: { color: colors.white, fontWeight: "700" },
    disabled: { opacity: 0.5 },
  });
}
