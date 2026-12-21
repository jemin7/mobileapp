import { useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { getOvertimeSystemMinutes, type OvertimeDecision, type OvertimeRequest } from "../api/overtime";
import { useTheme } from "../theme/ThemeProvider";
import { AppText as Text, AppTextInput as TextInput } from "./InterTypography";

type Props = {
  request: OvertimeRequest;
  busy: boolean;
  onDecision: (decision: OvertimeDecision) => Promise<void>;
};

export default function OvertimeApprovalDetails({ request, busy, onDecision }: Props) {
  const { colors } = useTheme();
  const systemMinutes = getOvertimeSystemMinutes(request);
  const [minutesText, setMinutesText] = useState<string>();
  const [remark, setRemark] = useState("");
  const [error, setError] = useState("");
  const [submitted, setSubmitted] = useState(false);
  const pendingChange = request.changeRequestStatus === "PENDING";
  const canEditMinutes = !pendingChange && request.overtimePolicy?.allowManagerOverwrite === true;
  const duration = minutesText ?? String(systemMinutes);
  const minutes = Number(duration);
  const isWholeMinutes = /^\d+$/.test(duration) && Number.isSafeInteger(minutes);
  const disabled = busy || submitted;
  const employee = request.employee;
  const shift = employee?.workShift;
  const shiftKind = request.calculation?.shiftKind ??
    (shift?.isFlexible === undefined ? null : shift.isFlexible ? "Flexible" : "Fixed");

  async function submit(approve: boolean) {
    if (disabled) return;

    const note = remark.trim();
    if (!approve && !note) {
      setError("Enter a reason for rejecting this request.");
      return;
    }

    if (approve && canEditMinutes) {
      if (!isWholeMinutes || minutes > systemMinutes) {
        setError(`Enter a whole number from 0 to ${systemMinutes} minutes.`);
        return;
      }
      if (minutes !== systemMinutes && !note) {
        setError("Enter a remark when changing the overtime duration.");
        return;
      }
    }

    const decision: OvertimeDecision = pendingChange
      ? { action: "change-decision", approve, reason: approve ? undefined : note }
      : approve
        ? { action: "approve", minutes: canEditMinutes ? minutes : undefined, remark: note || undefined }
        : { action: "reject", reason: note };

    setError("");
    try {
      await onDecision(decision);
      setSubmitted(true);
    } catch (decisionError) {
      setError(decisionError instanceof Error ? decisionError.message : "Unable to update this request.");
    }
  }

  const metadata = [
    employee?.employeeID,
    employee?.branches?.branchName,
    employee?.departments?.departmentName,
    employee?.designations?.designation,
    [shift?.workShiftName, shiftKind].filter(Boolean).join(" · "),
    request.calculation?.requiredNormalMinutes != null
      ? `Required normal time: ${request.calculation.requiredNormalMinutes} min` : null,
    request.calculation?.normalCompletion ? `Normal completion: ${request.calculation.normalCompletion}` : null,
    request.plannedStart && request.plannedEnd ? `Planned: ${request.plannedStart}–${request.plannedEnd}` : null,
    `System overtime: ${systemMinutes} min`,
  ].filter(Boolean);

  return (
    <View style={[styles.details, { borderTopColor: colors.border }]}>
      {metadata.map((value, index) => (
        <Text key={index} style={{ color: colors.textSecondary }}>{value}</Text>
      ))}
      {canEditMinutes && (
        <>
          <Text style={{ color: colors.textPrimary }}>Approved minutes</Text>
          <View style={styles.durationRow}>
            <TextInput
              accessibilityLabel="Approved minutes"
              keyboardType="number-pad"
              value={duration}
              onChangeText={setMinutesText}
              editable={!disabled}
              style={[styles.input, styles.minutesInput, { borderColor: colors.border, color: colors.textPrimary }]}
            />
            {isWholeMinutes && (
              <Text style={{ color: colors.textSecondary, flexShrink: 1 }}>
                {`${Math.floor(minutes / 60)} hr ${minutes % 60} min`}
              </Text>
            )}
          </View>
        </>
      )}
      <Text style={{ color: colors.textPrimary }}>
        {pendingChange ? "Rejection reason" : "Remark or rejection reason"}
      </Text>
      <TextInput
        accessibilityLabel={pendingChange ? "Rejection reason" : "Remark or rejection reason"}
        value={remark}
        onChangeText={setRemark}
        editable={!disabled}
        multiline
        style={[styles.input, { borderColor: colors.border, color: colors.textPrimary }]}
      />
      {error ? <Text accessibilityRole="alert" style={{ color: colors.danger }}>{error}</Text> : null}
      {!submitted && (
        <View style={styles.actions}>
          <Pressable
            accessibilityRole="button"
            disabled={disabled}
            onPress={() => void submit(true)}
            style={[styles.button, { backgroundColor: colors.primary }, disabled && styles.disabled]}
          >
            <Text style={{ color: colors.white }}>{pendingChange ? "Approve change" : "Approve"}</Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            disabled={disabled}
            onPress={() => void submit(false)}
            style={[styles.button, { backgroundColor: colors.dangerBackground }, disabled && styles.disabled]}
          >
            <Text style={{ color: colors.danger }}>{pendingChange ? "Reject change" : "Reject"}</Text>
          </Pressable>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  details: {
    borderTopWidth: StyleSheet.hairlineWidth,
    gap: 8,
    marginTop: 12,
    paddingTop: 12,
  },
  durationRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  minutesInput: {
    width: 96,
  },
  input: {
    borderWidth: 1,
    borderRadius: 8,
    padding: 10,
  },
  actions: {
    flexDirection: "row",
    gap: 8,
  },
  button: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    minHeight: 44,
    paddingHorizontal: 8,
    borderRadius: 8,
  },
  disabled: {
    opacity: 0.5,
  },
});
