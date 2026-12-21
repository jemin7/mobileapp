
import DateTimePicker from "@react-native-community/datetimepicker";
import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Modal,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  View,
} from "react-native";
import LoadingSkeleton from "../../components/LoadingSkeleton";
import AttendanceDateSelector from "../../components/attendance/AttendanceDateSelector";

import { AppText as Text, AppTextInput as TextInput } from "../../components/InterTypography";
import { SafeAreaView } from "react-native-safe-area-context";

import {
  type ManagerRosterDay,
  type ManagerRosterAssignmentPayload,
  type ManagerRosterEmployee,
} from "../../api/managerRoster";
import { useManagerRoster } from "../../hooks/useManagerRoster";
import { usePullToRefresh } from "../../hooks/usePullToRefresh";
import { useTheme } from "../../theme/ThemeProvider";

type DateField = "from" | "to" | null;
type AssignmentType = ManagerRosterAssignmentPayload["dayType"];

function toApiDate(date: Date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function fromApiDate(value: string) {
  const [year, month, day] = value.split("-").map(Number);
  return new Date(year, month - 1, day);
}

function formatDate(value: string) {
  return fromApiDate(value).toLocaleDateString("en-IN", {
    weekday: "long",
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

function formatShortDate(value: Date) {
  return value.toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

function getEmployeeName(employee: Pick<ManagerRosterEmployee, "employeeFirstName" | "employeeLastName" | "employeeID" | "id">) {
  const name = [employee.employeeFirstName, employee.employeeLastName]
    .filter(Boolean)
    .join(" ")
    .trim();

  return name || employee.employeeID || `Employee #${employee.id}`;
}

function getAssignmentLabel(day?: ManagerRosterDay) {
  if (!day) return "Not assigned";

  if (day.dayType === "WORK") {
    return day.workShift?.workShiftName || "Assigned shift";
  }

  if (day.dayType === "WEEKLY_OFF") return "Weekly Off";

  return `Leave · ${(day.leaveType || "Leave").replaceAll("_", " ")}`;
}

function getErrorMessage(error: unknown) {
  if (error instanceof Error && error.message.trim()) {
    return error.message;
  }

  return "Something went wrong. Please try again.";
}

export default function ManagerRosterScreen() {
  const router = useRouter();
  const { colors } = useTheme();
  const styles = createStyles(colors);

  const [rosterRange, setRosterRange] = useState(() => {
    const today = toApiDate(new Date());
    return { from: today, to: today };
  });
  const [selectedEmployeeIds, setSelectedEmployeeIds] = useState<Set<number>>(
    new Set(),
  );

  const [employeeSearch, setEmployeeSearch] = useState("");
  const [rosterSearch, setRosterSearch] = useState("");
  const isSearchPending = employeeSearch.trim() !== rosterSearch;

  useEffect(() => {
    const timer = setTimeout(() => setRosterSearch(employeeSearch.trim()), 250);
    return () => clearTimeout(timer);
  }, [employeeSearch]);

  const updateEmployeeSearch = (value: string) => {
    setEmployeeSearch(value);
    setSelectedEmployeeIds(new Set());
    setSelectedShiftId(null);
  };

  const [showAssignmentModal, setShowAssignmentModal] = useState(false);
  const [isAssigning, setIsAssigning] = useState(false);
  const [assignmentFrom, setAssignmentFrom] = useState(new Date());
  const [assignmentTo, setAssignmentTo] = useState(new Date());
  const [assignmentType, setAssignmentType] = useState<AssignmentType>("WORK");
  const [selectedShiftId, setSelectedShiftId] = useState<number | null>(null);

  const [activeDateField, setActiveDateField] = useState<DateField>(null);
  const [pickerDate, setPickerDate] = useState(new Date());

  const {
    employees,
    totalEmployees,
    hasMore,
    loadMore,
    isLoading,
    isError,
    error,
    isFetchingMore,
    isFetchMoreError,
    refetch,
    assignMutation,
    deleteMutation,
    directReporteeIds,
    workShifts,
    checkAssignmentConflicts,
  } = useManagerRoster(showAssignmentModal && assignmentType === "WORK", rosterRange, rosterSearch);
  const pullToRefresh = usePullToRefresh(() => {
    setSelectedEmployeeIds(new Set());
    return refetch();
  });
  const selectedEmployees = employees.filter((employee) => selectedEmployeeIds.has(employee.id));
  const compatibleShifts = (workShifts.data ?? []).filter((shift) =>
    selectedEmployees.every((employee) => employee.companyID == null || employee.companyID === shift.companyID),
  );
  const assignmentWeekday = assignmentFrom.toLocaleDateString("en-US", { weekday: "long" });

  const handleBack = () => {
    if (router.canGoBack()) router.back();
    else router.replace("/(tabs)");
  };

  const toggleEmployee = (employeeId: number) => {
    setSelectedEmployeeIds((previous) => {
      const next = new Set(previous);

      if (next.has(employeeId)) {
        next.delete(employeeId);
      } else {
        next.add(employeeId);
      }

      return next;
    });

    setSelectedShiftId(null);
  };

  const openAssignmentModal = () => {
    if (selectedEmployees.length === 0) {
      Alert.alert("Select employees", "Select at least one team member.");
      return;
    }

    setAssignmentFrom(fromApiDate(rosterRange.from));
    setAssignmentTo(fromApiDate(rosterRange.to));
    setAssignmentType("WORK");
    setSelectedShiftId(null);
    setShowAssignmentModal(true);
  };

  const openDatePicker = (field: "from" | "to") => {
    setPickerDate(field === "from" ? assignmentFrom : assignmentTo);
    setActiveDateField(field);
  };

  const handleDateValueChange = (_event: unknown, date?: Date) => {
    if (!date) {
      if (Platform.OS === "android") setActiveDateField(null);
      return;
    }

    setPickerDate(date);

    if (activeDateField === "from") {
      setAssignmentFrom(date);

      if (assignmentTo < date) {
        setAssignmentTo(date);
      }
    } else if (activeDateField === "to") {
      setAssignmentTo(date);
    }

    if (Platform.OS === "android") {
      setActiveDateField(null);
    }
  };

  const handleAssignment = async () => {
    if (isAssigning) return;
    if (selectedEmployees.length === 0) {
      Alert.alert("Select employees", "Select at least one employee.");
      return;
    }

    if (assignmentTo < assignmentFrom) {
      Alert.alert("Invalid dates", "To date cannot be before From date.");
      return;
    }

    if (assignmentType === "WORK") {
      if (!selectedShiftId) {
        Alert.alert("Select shift", "Please select a work shift.");
        return;
      }

      if (!compatibleShifts.some((shift) => shift.id === selectedShiftId)) {
        Alert.alert(
          "Invalid shift",
          "The selected shift is not available for all selected employees.",
        );
        return;
      }
    }

    let completed = 0;
    let startedSaving = false;
    const fromDate = toApiDate(assignmentFrom);
    const toDate = toApiDate(assignmentTo);
    setIsAssigning(true);

    try {
      await checkAssignmentConflicts(selectedEmployees, fromDate, toDate);
      startedSaving = true;
      for (const employee of selectedEmployees) {
        await assignMutation.mutateAsync({
          employeeID: employee.id,
          fromDate,
          toDate,
          dayType: assignmentType,
          ...(assignmentType === "WORK"
            ? { workShiftID: selectedShiftId! }
            : {}),
        });

        completed += 1;
      }

      setShowAssignmentModal(false);
      setSelectedEmployeeIds(new Set());

      Alert.alert(
        "Success",
        `Roster assigned to ${completed} employee${completed === 1 ? "" : "s"}.`,
      );
    } catch (assignmentError) {
      if (!startedSaving) {
        Alert.alert("Unable to assign roster", getErrorMessage(assignmentError));
        return;
      }

      const saved = selectedEmployees.slice(0, completed);
      const remaining = selectedEmployees.slice(completed);
      const [unconfirmed, ...notAttempted] = remaining;
      setSelectedEmployeeIds(new Set(remaining.map((employee) => employee.id)));
      await refetch();

      Alert.alert(
        "Assignment incomplete",
        [
          saved.length ? `Saved for ${saved.map(getEmployeeName).join(", ")}.` : null,
          unconfirmed ? `Couldn’t confirm the assignment for ${getEmployeeName(unconfirmed)}.` : null,
          notAttempted.length ? `Still to assign: ${notAttempted.map(getEmployeeName).join(", ")}.` : null,
          getErrorMessage(assignmentError),
        ].filter(Boolean).join("\n\n"),
      );
    } finally {
      setIsAssigning(false);
    }
  };

  const handleDeleteAssignment = (day: ManagerRosterDay) => {
    if (day.isLocked) {
      Alert.alert(
        "Locked assignment",
        "This roster assignment cannot be removed.",
      );
      return;
    }

    Alert.alert(
      "Remove assignment?",
      "Do you want to remove this employee's roster assignment for this date?",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Remove",
          style: "destructive",
          onPress: async () => {
            try {
              await deleteMutation.mutateAsync(day.id);
            } catch (deleteError) {
              Alert.alert(
                "Unable to remove assignment",
                getErrorMessage(deleteError),
              );
            }
          },
        },
      ],
    );
  };

  const renderEmployee = (employee: ManagerRosterEmployee) => {
    const canEdit = directReporteeIds.has(employee.id);
    const selected = canEdit && selectedEmployeeIds.has(employee.id);
    const days = employee.days
      .filter((day) => {
        const date = day.workDate.slice(0, 10);
        return date >= rosterRange.from && date <= rosterRange.to;
      })
      .sort((first, second) => first.workDate.localeCompare(second.workDate));

    return (
      <View
        key={employee.id}
        style={[styles.employeeCard, selected && styles.employeeCardSelected]}
      >
        <Pressable
          onPress={() => toggleEmployee(employee.id)}
          disabled={!canEdit}
          style={styles.employeeHeader}
          accessibilityRole={canEdit ? "checkbox" : undefined}
          accessibilityState={canEdit ? { checked: selected } : undefined}
          accessibilityLabel={canEdit ? `Select ${getEmployeeName(employee)}` : undefined}
        >
          <View style={styles.employeeInfo}>
            <Text style={styles.employeeName} numberOfLines={1}>
              {getEmployeeName(employee)}
            </Text>

            <Text style={styles.employeeMeta} numberOfLines={1}>
              {employee.employeeID || `ID: ${employee.id}`}
              {employee.departments?.departmentName
                ? ` · ${employee.departments.departmentName}`
                : ""}
            </Text>
          </View>

          {canEdit ? (
            <Ionicons
              name={selected ? "checkbox" : "square-outline"}
              size={23}
              color={selected ? colors.primary : colors.textMuted}
            />
          ) : null}
        </Pressable>

        {days.length === 0 ? (
          <Text style={styles.unassignedText}>
            {rosterRange.from === rosterRange.to ? "Not assigned" : "No assignments in this range"}
          </Text>
        ) : days.map((day) => (
          <View key={day.id} style={styles.assignmentRow}>
            <View
              style={[
                styles.assignmentStatus,
                day.dayType === "WORK" && styles.workStatus,
                day.dayType === "WEEKLY_OFF" && styles.offStatus,
                day.dayType === "LEAVE" && styles.leaveStatus,
              ]}
            >
              <View style={styles.assignmentCopy}>
                <Text style={styles.assignmentLabel}>{getAssignmentLabel(day)}</Text>
                {rosterRange.from !== rosterRange.to && (
                  <Text style={styles.assignmentDate}>{formatDate(day.workDate.slice(0, 10))}</Text>
                )}
              </View>
              {day.isLocked && (
                <View style={styles.lockedLabel}>
                  <Ionicons name="lock-closed-outline" size={12} color={colors.textSecondary} />
                  <Text style={styles.lockedText}>Locked</Text>
                </View>
              )}
            </View>

            {canEdit && !day.isLocked && (
              <Pressable
                onPress={() => handleDeleteAssignment(day)}
                disabled={deleteMutation.isPending}
                style={styles.removeButton}
                accessibilityRole="button"
                accessibilityLabel={`Remove roster assignment for ${formatDate(day.workDate.slice(0, 10))}`}
              >
                <View style={styles.removeIcon}>
                  <Ionicons name="trash-outline" size={17} color={colors.danger} />
                </View>
              </Pressable>
            )}
          </View>
        ))}
      </View>
    );
  };

  const isBusy = isAssigning;

  return (
    <SafeAreaView style={styles.safeArea} edges={["top", "left", "right"]}>
      <View style={styles.container}>
        <View style={styles.header}>
          <Pressable
            onPress={handleBack}
            style={styles.backButton}
            accessibilityRole="button"
            accessibilityLabel="Go back"
          >
            <Ionicons name="arrow-back" size={21} color={colors.textPrimary} />
          </Pressable>

          <View style={styles.headerText}>
            <Text style={styles.title}>Team Roster</Text>
            <Text style={styles.subtitle}>Manage shifts and days off</Text>
          </View>
        </View>

        <View style={styles.dateCard}>
          <View style={styles.rangeField}>
            <Text style={styles.dateFieldLabel}>From Date</Text>
            <AttendanceDateSelector
              label="From Date"
              selectedDate={rosterRange.from}
              allowFutureDates
              onDateChange={(from) => {
                  setSelectedEmployeeIds(new Set());
                  setRosterRange(({ to }) => ({ from, to: to < from ? from : to }));
                }}
            />
          </View>
          <View style={styles.rangeField}>
            <Text style={styles.dateFieldLabel}>To Date</Text>
            <AttendanceDateSelector
              label="To Date"
              selectedDate={rosterRange.to}
              minimumDateKey={rosterRange.from}
              allowFutureDates
              onDateChange={(to) => {
                  setSelectedEmployeeIds(new Set());
                  setRosterRange(({ from }) => ({ from, to: to < from ? from : to }));
                }}
            />
          </View>
        </View>

        <View style={styles.listHeader}>
          <View>
            <Text style={styles.sectionTitle}>Employees</Text>
            {totalEmployees !== undefined && (
              <Text style={styles.sectionSubtitle}>
                {totalEmployees} {totalEmployees === 1 ? "employee" : "employees"}
              </Text>
            )}
          </View>

        </View>

        <View style={styles.employeeSearch}>
          <Ionicons name="search-outline" size={19} color={colors.textSecondary} />
          <TextInput
            value={employeeSearch}
            onChangeText={updateEmployeeSearch}
            placeholder="Search by name or employee ID"
            placeholderTextColor={colors.textMuted}
            accessibilityLabel="Search employees by name or ID"
            autoCapitalize="none"
            autoCorrect={false}
            returnKeyType="search"
            style={styles.employeeSearchInput}
          />
          {employeeSearch.length > 0 && (
            <Pressable
              onPress={() => updateEmployeeSearch("")}
              accessibilityRole="button"
              accessibilityLabel="Clear employee search"
              hitSlop={10}
            >
              <Ionicons name="close-circle" size={20} color={colors.textSecondary} />
            </Pressable>
          )}
        </View>

        {selectedEmployees.length > 0 ? (
          <Pressable
            onPress={openAssignmentModal}
            disabled={isBusy}
            style={({ pressed }) => [
              styles.assignButton,
              pressed && styles.pressed,
              isBusy && styles.disabledButton,
            ]}
            accessibilityRole="button"
          >
            <Ionicons name="calendar-outline" size={19} color={colors.white} />
            <Text style={styles.assignButtonText}>
              Assign roster ({selectedEmployees.length})
            </Text>
          </Pressable>
        ) : null}

        <FlatList
          style={styles.employeeList}
          contentContainerStyle={styles.listContent}
          key={rosterSearch}
          data={isSearchPending ? [] : employees}
          keyboardShouldPersistTaps="handled"
          extraData={selectedEmployeeIds}
          keyExtractor={(employee) => String(employee.id)}
          renderItem={({ item }) => renderEmployee(item)}
          initialNumToRender={10}
          onEndReached={isSearchPending || isFetchMoreError ? undefined : loadMore}
          onEndReachedThreshold={0.35}
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl
              refreshing={pullToRefresh.refreshing}
              onRefresh={pullToRefresh.onRefresh}
              tintColor={colors.primary}
              colors={[colors.primary]}
              progressBackgroundColor={colors.surface}
            />
          }
          ListEmptyComponent={
            isLoading || isSearchPending ? (
            <LoadingSkeleton label="Loading team roster" />
          ) : isError ? (
            <View style={styles.stateCard}>
              <Ionicons
                name="cloud-offline-outline"
                size={30}
                color={colors.textMuted}
              />
              <Text style={styles.stateTitle}>Couldn&apos;t load roster</Text>
              <Text style={styles.stateText}>{getErrorMessage(error)}</Text>
              <Pressable
                onPress={() => void refetch()}
                style={styles.retryButton}
              >
                <Text style={styles.retryButtonText}>Try again</Text>
              </Pressable>
            </View>

            ) : (
              <View style={styles.stateCard}>
                <Text style={styles.stateTitle}>{rosterSearch ? "No matching employees" : "No active employees"}</Text>
                <Text style={styles.stateText}>
                  {rosterSearch ? "Try a different name or employee ID." : "No active reportees are available for roster management."}
                </Text>
              </View>
            )
          }
          ListFooterComponent={
            isSearchPending ? undefined : isFetchingMore ? (
              <LoadingSkeleton label="Loading more employees" count={2} />
            ) : hasMore && employees.length > 0 ? (
              <Pressable accessibilityRole="button" onPress={loadMore} style={styles.selectAllButton}>
                <Text style={styles.selectAllText}>
                  {isFetchMoreError ? "Retry loading employees" : "Load more employees"}
                </Text>
              </Pressable>
            ) : undefined
          }
        />
      </View>

      <Modal
        visible={showAssignmentModal}
        transparent
        animationType="slide"
        onRequestClose={() => {
          setActiveDateField(null);
          setShowAssignmentModal(false);
        }}
      >
        <View style={styles.modalOverlay}>
          <Pressable
            style={styles.modalBackdrop}
            onPress={() => {
              setActiveDateField(null);
              setShowAssignmentModal(false);
            }}
          />

          <View style={styles.modalSheet}>
            <View style={styles.modalHeader}>
              <View style={styles.modalHeadingText}>
                <Text style={styles.modalTitle}>Assign roster</Text>
                <Text style={styles.modalSubtitle}>
                  {selectedEmployeeIds.size} employee(s) selected
                </Text>
              </View>

              <Pressable
                onPress={() => {
                  setActiveDateField(null);
                  setShowAssignmentModal(false);
                }}
                style={styles.closeButton}
                accessibilityRole="button"
                accessibilityLabel="Close assignment form"
              >
                <Ionicons name="close" size={22} color={colors.textPrimary} />
              </Pressable>
            </View>

            <ScrollView
              showsVerticalScrollIndicator={false}
              contentContainerStyle={styles.modalContent}
            >
              <Text style={styles.fieldLabel}>Assignment date range</Text>

              <View style={styles.dateFields}>
                <Pressable
                  onPress={() => openDatePicker("from")}
                  style={styles.dateField}
                >
                  <Text style={styles.dateFieldLabel}>From</Text>
                  <Text style={styles.dateFieldValue}>
                    {formatShortDate(assignmentFrom)}
                  </Text>
                </Pressable>

                <Pressable
                  onPress={() => openDatePicker("to")}
                  style={styles.dateField}
                >
                  <Text style={styles.dateFieldLabel}>To</Text>
                  <Text style={styles.dateFieldValue}>
                    {formatShortDate(assignmentTo)}
                  </Text>
                </Pressable>
              </View>

              {activeDateField ? (
                <View style={styles.datePickerPanel}>
                  <DateTimePicker
                    value={pickerDate}
                    mode="date"
                    display={Platform.OS === "ios" ? "spinner" : "default"}
                    minimumDate={
                      activeDateField === "to" ? assignmentFrom : undefined
                    }
                    onValueChange={handleDateValueChange}
                    onDismiss={() => setActiveDateField(null)}
                  />

                  {Platform.OS === "ios" ? (
                    <Pressable
                      onPress={() => setActiveDateField(null)}
                      style={styles.pickerDoneButton}
                    >
                      <Text style={styles.pickerDoneText}>Done</Text>
                    </Pressable>
                  ) : null}
                </View>
              ) : null}

              <Text style={styles.fieldLabel}>Assignment type</Text>

              <View style={styles.optionRow}>
                {(
                  [
                    ["WORK", "Shift"],
                    ["WEEKLY_OFF", "Weekly off"],
                  ] as const
                ).map(([type, label]) => {
                  const selected = assignmentType === type;

                  return (
                    <Pressable
                      key={type}
                      onPress={() => {
                        setAssignmentType(type);
                        setSelectedShiftId(null);
                      }}
                      style={[
                        styles.optionButton,
                        selected && styles.optionButtonSelected,
                      ]}
                      accessibilityRole="button"
                      accessibilityState={{ selected }}
                    >
                      <Text
                        style={[
                          styles.optionText,
                          selected && styles.optionTextSelected,
                        ]}
                      >
                        {label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              {assignmentType === "WORK" ? (
                <>
                  <Text style={styles.fieldLabel}>Select work shift</Text>

                  {workShifts.isPending || (workShifts.isFetching && !workShifts.data) ? (
                    <ActivityIndicator color={colors.primary} accessibilityLabel="Loading work shifts" />
                  ) : workShifts.isError && !workShifts.data ? (
                    <View>
                      <Text style={styles.helperText}>{getErrorMessage(workShifts.error)}</Text>
                      <Pressable onPress={() => void workShifts.refetch()} style={styles.selectAllButton} accessibilityRole="button">
                        <Text style={styles.selectAllText}>Retry work shifts</Text>
                      </Pressable>
                    </View>
                  ) : compatibleShifts.length === 0 ? (
                    <Text style={styles.helperText}>
                      No active rotating shifts are available for the selected employees.
                    </Text>
                  ) : (
                    compatibleShifts.map((shift) => {
                      const selected = selectedShiftId === shift.id;
                      const day = shift.workShiftDay?.find((entry) => entry.weekDay === assignmentWeekday);

                      return (
                        <Pressable
                          key={shift.id}
                          onPress={() => setSelectedShiftId(shift.id)}
                          style={[
                            styles.shiftOption,
                            selected && styles.shiftOptionSelected,
                          ]}
                          accessibilityRole="button"
                          accessibilityState={{ selected }}
                        >
                          <View style={styles.employeeInfo}>
                            <Text style={[styles.optionText, selected && styles.optionTextSelected]}>
                              {shift.workShiftName?.trim() || `Shift ${shift.id}`}
                            </Text>
                            {day?.weeklyOff ? (
                              <Text style={styles.helperText}>{assignmentWeekday} · Weekly off in shift template</Text>
                            ) : day?.startTime && day.endTime ? (
                              <Text style={styles.helperText}>{assignmentWeekday} · {day.startTime}–{day.endTime}</Text>
                            ) : null}
                          </View>

                          <Ionicons
                            name={
                              selected ? "radio-button-on" : "radio-button-off"
                            }
                            size={19}
                            color={selected ? colors.primary : colors.textMuted}
                          />
                        </Pressable>
                      );
                    })
                  )}
                </>
              ) : null}


              <Pressable
                onPress={() => void handleAssignment()}
                disabled={isBusy}
                style={[styles.submitButton, isBusy && styles.disabledButton]}
                accessibilityRole="button"
              >
                {isBusy ? (
                  <ActivityIndicator color={colors.white} />
                ) : (
                  <Text style={styles.submitButtonText}>
                    Apply to selected employees
                  </Text>
                )}
              </Pressable>
            </ScrollView>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

function createStyles(colors: ReturnType<typeof useTheme>["colors"]) {
  return StyleSheet.create({
    safeArea: {
      flex: 1,
      backgroundColor: colors.background,
    },
    container: {
      flex: 1,
      paddingHorizontal: 16,
    },
    header: {
      flexDirection: "row",
      alignItems: "center",
      paddingVertical: 12,
      gap: 12,
    },
    backButton: {
      width: 42,
      height: 42,
      borderRadius: 14,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
    },
    headerText: {
      flex: 1,
    },
    title: {
      fontSize: 20,
      fontWeight: "800",
      color: colors.textPrimary,
    },
    subtitle: {
      marginTop: 2,
      fontSize: 12,
      color: colors.textSecondary,
    },
    dateCard: {
      flexDirection: "row",
      gap: 10,
      marginTop: 8,
    },
    rangeField: {
      flex: 1,
      minWidth: 0,
      gap: 6,
    },
    listHeader: {
      flexDirection: "row",
      justifyContent: "space-between",
      alignItems: "center",
      marginTop: 20,
      marginBottom: 10,
    },
    sectionTitle: {
      fontSize: 17,
      fontWeight: "800",
      color: colors.textPrimary,
    },
    sectionSubtitle: {
      marginTop: 3,
      fontSize: 12,
      color: colors.textSecondary,
    },
    employeeSearch: {
      flexDirection: "row",
      alignItems: "center",
      gap: 8,
      paddingHorizontal: 12,
      minHeight: 44,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: 12,
      backgroundColor: colors.surface,
      marginBottom: 10,
    },
    employeeSearchInput: {
      flex: 1,
      minWidth: 0,
      minHeight: 44,
      color: colors.textPrimary,
      fontSize: 14,
    },
    selectAllButton: {
      paddingHorizontal: 12,
      paddingVertical: 8,
      borderRadius: 11,
      backgroundColor: colors.primaryLight,
    },
    selectAllText: {
      fontSize: 12,
      fontWeight: "700",
      color: colors.primary,
    },
    assignButton: {
      minHeight: 46,
      borderRadius: 14,
      flexDirection: "row",
      justifyContent: "center",
      alignItems: "center",
      gap: 8,
      backgroundColor: colors.primary,
      marginBottom: 12,
    },
    assignButtonText: {
      color: colors.white,
      fontSize: 14,
      fontWeight: "800",
    },
    employeeList: {
      flex: 1,
    },
    listContent: {
      paddingBottom: 24,
      gap: 8,
    },
    employeeCard: {
      backgroundColor: colors.surface,
      borderRadius: 16,
      borderWidth: 1,
      borderColor: colors.border,
      paddingHorizontal: 10,
      paddingBottom: 5,
    },
    employeeCardSelected: {
      borderColor: colors.primary,
    },
    employeeHeader: {
      minHeight: 48,
      paddingVertical: 4,
      flexDirection: "row",
      alignItems: "center",
      gap: 10,
    },
    employeeInfo: {
      flex: 1,
      minWidth: 0,
    },
    employeeName: {
      fontSize: 14,
      fontWeight: "800",
      color: colors.textPrimary,
    },
    employeeMeta: {
      marginTop: 2,
      fontSize: 11,
      color: colors.textSecondary,
    },
    assignmentRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: 4,
    },
    assignmentStatus: {
      flex: 1,
      minWidth: 0,
      minHeight: 32,
      paddingHorizontal: 8,
      paddingVertical: 4,
      borderRadius: 9,
      backgroundColor: colors.surfaceSecondary,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: 8,
    },
    workStatus: {
      backgroundColor: colors.primaryLight,
    },
    offStatus: {
      backgroundColor: colors.successBackground,
    },
    leaveStatus: {
      backgroundColor: colors.warningBackground,
    },
    unassignedText: {
      fontSize: 12,
      color: colors.textSecondary,
      marginBottom: 4,
    },
    assignmentCopy: {
      flex: 1,
      minWidth: 0,
    },
    assignmentDate: {
      fontSize: 11,
      color: colors.textSecondary,
    },
    assignmentLabel: {
      fontSize: 12,
      fontWeight: "700",
      color: colors.textPrimary,
    },
    lockedLabel: {
      flexDirection: "row",
      alignItems: "center",
      gap: 3,
    },
    lockedText: {
      fontSize: 10,
      color: colors.textSecondary,
    },
    removeButton: {
      width: 48,
      height: 48,
      alignItems: "center",
      justifyContent: "center",
    },
    removeIcon: {
      width: 29,
      height: 29,
      borderRadius: 9,
      backgroundColor: colors.dangerBackground,
      alignItems: "center",
      justifyContent: "center",
    },
    stateCard: {
      marginTop: 30,
      padding: 24,
      borderRadius: 17,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.surface,
      alignItems: "center",
      gap: 9,
    },
    stateTitle: {
      fontSize: 15,
      fontWeight: "800",
      color: colors.textPrimary,
      textAlign: "center",
    },
    stateText: {
      fontSize: 12,
      lineHeight: 18,
      color: colors.textSecondary,
      textAlign: "center",
    },
    retryButton: {
      paddingHorizontal: 18,
      paddingVertical: 10,
      borderRadius: 12,
      backgroundColor: colors.primary,
    },
    retryButtonText: {
      fontSize: 13,
      fontWeight: "700",
      color: colors.white,
    },
    modalOverlay: {
      flex: 1,
      justifyContent: "flex-end",
      backgroundColor: "rgba(0,0,0,0.35)",
    },
    modalBackdrop: {
      ...StyleSheet.absoluteFill,
    },
    modalSheet: {
      maxHeight: "90%",
      paddingHorizontal: 18,
      paddingTop: 18,
      paddingBottom: 24,
      backgroundColor: colors.dialogSurface,
      borderTopLeftRadius: 24,
      borderTopRightRadius: 24,
    },
    modalHeader: {
      flexDirection: "row",
      alignItems: "center",
      marginBottom: 16,
    },
    modalHeadingText: {
      flex: 1,
    },
    modalTitle: {
      fontSize: 18,
      fontWeight: "800",
      color: colors.textPrimary,
    },
    modalSubtitle: {
      marginTop: 3,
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
    modalContent: {
      paddingBottom: 12,
      gap: 10,
    },
    fieldLabel: {
      marginTop: 8,
      fontSize: 13,
      fontWeight: "800",
      color: colors.textPrimary,
    },
    dateFields: {
      flexDirection: "row",
      gap: 10,
    },
    dateField: {
      flex: 1,
      minHeight: 58,
      paddingHorizontal: 12,
      paddingVertical: 9,
      borderRadius: 12,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.surfaceSecondary,
    },
    dateFieldLabel: {
      fontSize: 10,
      color: colors.textSecondary,
    },
    dateFieldValue: {
      marginTop: 4,
      fontSize: 13,
      fontWeight: "700",
      color: colors.textPrimary,
    },
    datePickerPanel: {
      padding: 8,
      borderRadius: 14,
      backgroundColor: colors.surfaceSecondary,
      alignItems: "center",
    },
    pickerDoneButton: {
      alignSelf: "flex-end",
      paddingHorizontal: 18,
      paddingVertical: 9,
    },
    pickerDoneText: {
      color: colors.primary,
      fontWeight: "800",
    },
    optionRow: {
      flexDirection: "row",
      flexWrap: "wrap",
      gap: 8,
    },
    optionButton: {
      paddingHorizontal: 12,
      paddingVertical: 10,
      borderRadius: 11,
      backgroundColor: colors.surfaceSecondary,
      borderWidth: 1,
      borderColor: colors.border,
    },
    optionButtonSelected: {
      backgroundColor: colors.primaryLight,
      borderColor: colors.primary,
    },
    optionText: {
      fontSize: 12,
      fontWeight: "700",
      color: colors.textPrimary,
    },
    optionTextSelected: {
      color: colors.primary,
    },
    shiftOption: {
      minHeight: 44,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      paddingHorizontal: 12,
      borderRadius: 11,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.surface,
    },
    shiftOptionSelected: {
      borderColor: colors.primary,
      backgroundColor: colors.primaryLight,
    },
    helperText: {
      fontSize: 11,
      lineHeight: 17,
      color: colors.textSecondary,
    },
    submitButton: {
      minHeight: 48,
      marginTop: 8,
      borderRadius: 14,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: colors.primary,
    },
    submitButtonText: {
      fontSize: 14,
      fontWeight: "800",
      color: colors.white,
    },
    disabledButton: {
      opacity: 0.55,
    },
    pressed: {
      opacity: 0.72,
    },
  });
}
