import { Ionicons } from "@expo/vector-icons";
import { useQuery } from "@tanstack/react-query";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Image,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  View,
  type ScrollViewInstance,
} from "react-native";
import EmployeeFilterBar from "../../../components/EmployeeFilterBar";
import LoadingSkeleton from "../../../components/LoadingSkeleton";
import { ReporteeRegularisationModal } from "../../../components/ReporteeRegularisationModal";
import { SafeAreaView } from "react-native-safe-area-context";

import { AppText as Text } from "../../../components/InterTypography";
import LastPunchBar from "../../../components/LastPunchBar";
import type { ReporteeDashboardEmployee } from "../../../api/reporteesDashboard";
import { useAuth } from "../../../auth/AuthProvider";
import { directReporteeStatusOptions } from "../../../hooks/managerQueryOptions";
import { useEmployeePhotoUri } from "../../../hooks/useEmployeeProfile";
import { useManagerOnDutyReportees } from "../../../hooks/useManagerDirectReporteesDashboard";
import { useTeamBranchLookup } from "../../../hooks/useManagerTeamMembers";
import { usePagedTeamMembers } from "../../../hooks/usePagedTeamMembers";
import { usePullToRefresh } from "../../../hooks/usePullToRefresh";
import {
  applyOffDutyStatusToReportee,
  isReporteeLiveIn,
  isReporteeLiveOut,
  toReporteeDashboardEmployee,
} from "../../../api/reporteesDashboard";
import {
  collectEmployeeFilterOptions,
  EMPTY_EMPLOYEE_FILTERS,
  hasActiveEmployeeFilters,
  matchesEmployeeFilters,
  sortEmployeesByStatusPriority,
  type EmployeeListFilters,
} from "../../../api/team";
import CursorListFooter from "../../../components/CursorListFooter";
import { useTheme } from "../../../theme/ThemeProvider";
import { useCompanySubscription } from "../../../hooks/useCompanySubscription";
import { getAttendanceStatusColors } from "../../../utils/attendanceStatusColors";
import {
  resolveFirstPunchTimestamp,
  resolveLastPunchTimestamp,
} from "../../../utils/punchTime";

type Colors = ReturnType<typeof useTheme>["colors"];

type ReporteeCategory =
  | "total"
  | "present"
  | "late"
  | "absent"
  | "on-leave"
  | "checked-out"
  | "checked-in";

const CATEGORY_LABELS: Record<ReporteeCategory, string> = {
  total: "All Reportees",
  present: "Present",
  late: "Late",
  absent: "Absent",
  "on-leave": "On Leave",
  "checked-out": "Live OUT",
  "checked-in": "Live IN",
};

function isReporteeCategory(value: string): value is ReporteeCategory {
  return value in CATEGORY_LABELS;
}

function matchesCategory(
  employee: ReporteeDashboardEmployee,
  category: ReporteeCategory,
) {
  const status = employee.statusType.trim().toUpperCase();

  switch (category) {
    case "total":
      return true;

    case "late":
      return employee.isLateArrival;

    case "on-leave":
      return status === "LEAVE";

    case "checked-out":
      return isReporteeLiveOut(employee);

    case "checked-in":
      return isReporteeLiveIn(employee);

    case "present":
      if (["PRESENT", "OT", "LATE_MARK", "SINGLE_PUNCH"].includes(status)) {
        return true;
      }
      if (status === "REGULARIZATION") {
        return employee.hasPunches;
      }
      if (
        ["HALF_DAY", "ABSENT", "LEAVE", "WEEK_OFF", "HOLIDAY"].includes(status)
      ) {
        return false;
      }
      return employee.hasPunches;

    case "absent":
      if (status === "ABSENT") return true;
      if (status === "UNKNOWN" || status === "OFF_DUTY") return false;
      if (status === "HALF_DAY") return !employee.hasPunches;
      if (
        [
          "PRESENT",
          "OT",
          "LATE_MARK",
          "SINGLE_PUNCH",
          "LEAVE",
          "WEEK_OFF",
          "HOLIDAY",
          "REGULARIZATION",
        ].includes(status)
      ) {
        return false;
      }
      return !employee.hasPunches;
  }
}

function getEmployeeName(employee: ReporteeDashboardEmployee) {
  const name = [employee.employeeFirstName, employee.employeeLastName]
    .filter(Boolean)
    .join(" ")
    .trim();

  return name || `Employee #${employee.id}`;
}

function ReporteeAvatar({
  photoUrl,
  colors,
  styles,
}: {
  photoUrl?: string | null;
  colors: Colors;
  styles: ReturnType<typeof createStyles>;
}) {
  const { photoUri, handlePhotoError } = useEmployeePhotoUri(photoUrl);

  return (
    <View style={styles.avatar}>
      {photoUri ? (
        <Image
          source={{ uri: photoUri }}
          style={styles.avatarImage}
          onError={handlePhotoError}
        />
      ) : (
        <Ionicons name="person-outline" size={22} color={colors.primary} />
      )}
    </View>
  );
}

export default function ReporteeCategoryScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ category?: string | string[] }>();
  const { colors } = useTheme();
  const { allowsRoute } = useCompanySubscription();
  const canRegularise = allowsRoute("regularisation");
  const styles = createStyles(colors);

  const rawCategory = Array.isArray(params.category)
    ? params.category[0]
    : params.category;

  const categoryValue = rawCategory ?? "";

  const category: ReporteeCategory = isReporteeCategory(categoryValue)
    ? categoryValue
    : "total";
  const { user, accessToken } = useAuth();
  const employeeId = user?.employee?.id ?? user?.id ?? null;
  const [searchQuery, setSearchQuery] = useState("");
  const [filters, setFilters] = useState<EmployeeListFilters>(
    EMPTY_EMPLOYEE_FILTERS,
  );
  const [reverseStatusOrder, setReverseStatusOrder] = useState(false);
  const scrollRef = useRef<ScrollViewInstance>(null);
  const query = usePagedTeamMembers("reportees", searchQuery);
  const allReporteesQuery = useQuery({
    ...directReporteeStatusOptions(employeeId, accessToken),
    enabled: Boolean(employeeId && accessToken),
  });
  const onDutyQuery = useManagerOnDutyReportees();
  const optionsSource = useMemo(
    () =>
      allReporteesQuery.data && allReporteesQuery.data.length > 0
        ? allReporteesQuery.data
        : (query.data ?? []),
    [allReporteesQuery.data, query.data],
  );
  const branchLookup = useTeamBranchLookup(optionsSource, true);
  const hasActiveFilter = hasActiveEmployeeFilters(filters);
  const hasSearchOrFilter = Boolean(searchQuery.trim()) || hasActiveFilter;
  const useFullReporteesList =
    Boolean(allReporteesQuery.data) && !allReporteesQuery.isError;
  const isLoading =
    (allReporteesQuery.isLoading && !useFullReporteesList && query.isLoading) ||
    (hasActiveFilter && Boolean(filters.branch) && branchLookup.isLoading);
  const isError = useFullReporteesList
    ? false
    : allReporteesQuery.isError && query.isError;
  const refetch = () => Promise.all([allReporteesQuery.refetch(), query.refetch()]);
  const pullToRefresh = usePullToRefresh(async () => {
    await Promise.allSettled([
      query.refreshFirstPage(),
      allReporteesQuery.refetch({ cancelRefetch: false }),
      onDutyQuery.refetch({ cancelRefetch: false }),
      branchLookup.refetch(),
    ]);
  });
  const [selectedEmployee, setSelectedEmployee] = useState<ReporteeDashboardEmployee | null>(null);
  const [openMenuId, setOpenMenuId] = useState<number | null>(null);

  useEffect(() => {
    setSearchQuery("");
    setFilters(EMPTY_EMPLOYEE_FILTERS);
    setReverseStatusOrder(false);
    setOpenMenuId(null);
    setSelectedEmployee(null);
    scrollRef.current?.scrollTo({ y: 0, animated: false });
  }, [category]);

  useFocusEffect(
    useCallback(() => {
      return () => {
        setOpenMenuId(null);
        setReverseStatusOrder(false);
      };
    }, []),
  );
  const filterOptions = useMemo(() => {
    const base = collectEmployeeFilterOptions(branchLookup.enrichMembers(optionsSource));
    const branches = [...new Set([...branchLookup.branchOptions, ...base.branches])].sort(
      (a, b) => a.localeCompare(b),
    );
    return {
      ...base,
      branches,
    };
  }, [branchLookup, optionsSource]);
  const activeSourceMembers = useFullReporteesList
    ? branchLookup.enrichMembers(allReporteesQuery.data ?? [])
    : hasSearchOrFilter
      ? branchLookup.enrichMembers(query.data ?? [])
      : (query.data ?? []);
  const codes = new Map(activeSourceMembers.map((member) => [member.id, member.employeeID]));
  const now = new Date();
  const attendanceDate = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  const onDutyIds = onDutyQuery.data?.hasMemberList
    ? new Set(onDutyQuery.data.employees.map((employee) => employee.id))
    : null;
  const sortedEmployees = sortEmployeesByStatusPriority(
    activeSourceMembers
      .filter((member) =>
        useFullReporteesList || hasSearchOrFilter
          ? matchesEmployeeFilters(member, filters, searchQuery)
          : true,
      )
      .map((member) => applyOffDutyStatusToReportee(toReporteeDashboardEmployee(member), onDutyIds))
      .filter((employee) => matchesCategory(employee, category)),
  );
  const employees = reverseStatusOrder
    ? [...sortedEmployees].reverse()
    : sortedEmployees;

  const handleBack = () => {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace("/my-reportees");
    }
  };

  return (
    <SafeAreaView style={styles.container} edges={["top", "left", "right"]}>
      <ScrollView
        ref={scrollRef}
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        onScroll={useFullReporteesList || hasActiveFilter ? undefined : query.onListScroll}
        scrollEventThrottle={32}
        refreshControl={
          <RefreshControl
            refreshing={pullToRefresh.refreshing}
            onRefresh={pullToRefresh.onRefresh}
            tintColor={colors.primary}
            colors={[colors.primary]}
            progressBackgroundColor={colors.surface}
          />
        }
      >
        <View style={styles.header}>
          <Pressable
            onPress={handleBack}
            style={({ pressed }) => [
              styles.backButton,
              pressed && styles.pressed,
            ]}
            accessibilityRole="button"
            accessibilityLabel="Go back to My Reportees"
          >
            <Ionicons name="arrow-back" size={22} color={colors.textPrimary} />
          </Pressable>

          <View style={styles.headerInfo}>
            <Text style={styles.title}>{CATEGORY_LABELS[category]}</Text>
            <Text style={styles.subtitle}>Direct reportees</Text>
          </View>
        </View>

        <EmployeeFilterBar
          searchQuery={searchQuery}
          onChangeSearchQuery={setSearchQuery}
          searchPlaceholder="Search reportees..."
          filters={filters}
          onChangeFilters={setFilters}
          branchOptions={filterOptions.branches}
          departmentOptions={filterOptions.departments}
          designationOptions={filterOptions.designations}
          isLoadingOptions={allReporteesQuery.isLoading || branchLookup.isLoading}
          resultCountLabel={
            !isLoading && !isError
              ? `${employees.length} ${employees.length === 1 ? "employee" : "employees"}`
              : undefined
          }
          sortReversed={reverseStatusOrder}
          onToggleSortOrder={() => setReverseStatusOrder((current) => !current)}
        />

        {isLoading ? (
          <LoadingSkeleton label="Loading reportees" count={4} />
        ) : isError ? (
          <View style={styles.stateContainer}>
            <Ionicons
              name="cloud-offline-outline"
              size={34}
              color={colors.textSecondary}
            />
            <Text style={styles.stateTitle}>Couldn't load reportees</Text>
            <Text style={styles.stateMessage}>
              Please check your connection and try again.
            </Text>
            <Pressable
              onPress={() => void refetch()}
              style={styles.retryButton}
            >
              <Text style={styles.retryText}>Try Again</Text>
            </Pressable>
          </View>
        ) : (
          <>
            {employees.length === 0 ? (
              <View style={styles.stateContainer}>
                <Ionicons
                  name="people-outline"
                  size={34}
                  color={colors.textSecondary}
                />
                <Text style={styles.stateTitle}>No reportees found</Text>
                <Text style={styles.stateMessage}>
                  {hasSearchOrFilter
                    ? "No reportees match your search or filters."
                    : "There are no employees in this category today."}
                </Text>
              </View>
            ) : (
              <View style={styles.employeeList}>
                {employees.map((employee) => {
                  const useFirstPunch = category === "total" || category === "present";
                  const isCheckedOutDisplay =
                    employee.statusDisplay.trim().toLowerCase() === "checked out" ||
                    employee.statusType.trim().toUpperCase() === "CHECKED_OUT";
                  const badgeLabel = employee.isLateArrival
                    ? "Late Arrival"
                    : useFirstPunch && isCheckedOutDisplay
                      ? "Checked in"
                      : employee.statusDisplay;
                  const badgeType =
                    useFirstPunch && isCheckedOutDisplay && !employee.isLateArrival
                      ? "CHECKED_IN"
                      : employee.statusType;
                  const { color, backgroundColor } = getAttendanceStatusColors(colors, badgeLabel, badgeType);
                  const punchTimestamp = useFirstPunch
                    ? resolveFirstPunchTimestamp(employee)
                    : resolveLastPunchTimestamp(employee);
                  return (
                  <View key={employee.id} style={[styles.employeeCard, openMenuId === employee.id && styles.activeCard]}>
                    <ReporteeAvatar
                      photoUrl={employee.employeePhotoUrl}
                      colors={colors}
                      styles={styles}
                    />

                    <View style={styles.employeeInfo}>
                      <Text style={styles.employeeName} numberOfLines={1}>
                        {getEmployeeName(employee)}
                      </Text>

                      <Text style={styles.employeeDepartment} numberOfLines={1}>
                        {[employee.departmentName || "Department not assigned", employee.designationName]
                          .filter(Boolean)
                          .join(" · ")}
                      </Text>
                    </View>

                    <View style={styles.trailingGroup}>
                      <LastPunchBar
                        timestamp={punchTimestamp}
                        labelPrefix={useFirstPunch ? "First punch" : "Last punch"}
                      />

                      <View style={[styles.statusBadge, { backgroundColor }]}>
                        <Text style={[styles.statusText, { color }]} numberOfLines={2}>
                          {badgeLabel}
                        </Text>
                      </View>

                      {canRegularise && category === "total" && attendanceDate ? (
                        <Pressable
                          style={styles.employeeMenu}
                          hitSlop={8}
                          accessibilityRole="button"
                          accessibilityLabel={`Actions for ${getEmployeeName(employee)}`}
                          accessibilityState={{ expanded: openMenuId === employee.id }}
                          onPress={() => setOpenMenuId((current) => current === employee.id ? null : employee.id)}
                        >
                          <Ionicons name="ellipsis-vertical" size={18} color={colors.textSecondary} />
                        </Pressable>
                      ) : null}
                    </View>

                    {canRegularise && category === "total" && openMenuId === employee.id ? (
                      <Pressable
                        style={styles.regularisationMenu}
                        accessibilityRole="button"
                        onPress={() => {
                          setOpenMenuId(null);
                          setSelectedEmployee(employee);
                        }}
                      >
                        <Ionicons name="calendar-outline" size={18} color={colors.primary} />
                        <Text style={styles.regularisationLabel}>Regularisation</Text>
                      </Pressable>
                    ) : null}
                  </View>
                  );
                })}
              </View>
            )}
          </>
        )}
        {!useFullReporteesList && !hasActiveFilter ? (
          <CursorListFooter
            hasMore={query.hasNextPage}
            loading={query.isFetchingNextPage}
            failed={query.isFetchNextPageError}
            onLoadMore={query.loadMore}
          />
        ) : null}
      </ScrollView>
      {canRegularise && category === "total" && selectedEmployee && attendanceDate ? (
        <ReporteeRegularisationModal
          employee={{ id: selectedEmployee.id, name: getEmployeeName(selectedEmployee), code: codes.get(selectedEmployee.id) }}
          date={attendanceDate}
          onClose={() => setSelectedEmployee(null)}
        />
      ) : null}
    </SafeAreaView>
  );
}

function createStyles(colors: Colors) {
  return StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: colors.background,
    },
    content: {
      flexGrow: 1,
      paddingHorizontal: 17,
      paddingTop: 12,
      paddingBottom: 40,
    },
    header: {
      flexDirection: "row",
      alignItems: "center",
      marginBottom: 14,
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
      marginRight: 12,
    },
    headerInfo: {
      flex: 1,
    },
    title: {
      fontSize: 21,
      fontWeight: "800",
      color: colors.textPrimary,
    },
    subtitle: {
      marginTop: 4,
      fontSize: 12,
      color: colors.textSecondary,
    },
    resultCount: {
      fontSize: 13,
      fontWeight: "700",
      color: colors.textSecondary,
      marginBottom: 12,
    },
    employeeList: {
      gap: 11,
    },
    employeeCard: {
      minHeight: 74,
      flexDirection: "row",
      alignItems: "center",
      paddingLeft: 12,
      paddingRight: 8,
      paddingVertical: 11,
      borderRadius: 17,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
      gap: 8,
    },
    avatar: {
      width: 42,
      height: 42,
      borderRadius: 14,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: colors.primaryLight,
      overflow: "hidden",
    },
    avatarImage: {
      width: "100%",
      height: "100%",
      borderRadius: 14,
    },
    employeeInfo: {
      flex: 1,
      minWidth: 0,
    },
    employeeName: {
      fontSize: 13.5,
      fontWeight: "800",
      color: colors.textPrimary,
    },
    employeeDepartment: {
      marginTop: 2,
      fontSize: 11,
      color: colors.textSecondary,
    },
    trailingGroup: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "flex-end",
      gap: 6,
      flexShrink: 0,
    },
    activeCard: { zIndex: 2 },
    regularisationMenu: {
      position: "absolute",
      right: 34,
      top: "50%",
      transform: [{ translateY: -24 }],
      minHeight: 48,
      flexDirection: "row",
      alignItems: "center",
      gap: 8,
      paddingHorizontal: 12,
      paddingVertical: 8,
      borderRadius: 12,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.surface,
      elevation: 8,
    },
    regularisationLabel: { color: colors.textPrimary, fontWeight: "700", fontSize: 13 },
    employeeMenu: {
      width: 24,
      minHeight: 36,
      alignItems: "center",
      justifyContent: "center",
    },
    statusBadge: {
      maxWidth: 88,
      paddingHorizontal: 7,
      paddingVertical: 4,
      borderRadius: 8,
      backgroundColor: colors.surfaceSecondary,
      alignItems: "center",
      justifyContent: "center",
    },
    statusText: {
      fontSize: 9.5,
      fontWeight: "800",
      color: colors.textSecondary,
      textAlign: "center",
    },
    stateContainer: {
      minHeight: 240,
      alignItems: "center",
      justifyContent: "center",
      paddingHorizontal: 24,
      paddingVertical: 30,
      borderRadius: 18,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
    },
    stateTitle: {
      marginTop: 13,
      fontSize: 16,
      fontWeight: "800",
      color: colors.textPrimary,
      textAlign: "center",
    },
    stateMessage: {
      marginTop: 7,
      fontSize: 12,
      lineHeight: 19,
      color: colors.textSecondary,
      textAlign: "center",
    },
    retryButton: {
      marginTop: 16,
      paddingHorizontal: 20,
      paddingVertical: 11,
      borderRadius: 12,
      backgroundColor: colors.primary,
    },
    retryText: {
      fontSize: 13,
      fontWeight: "800",
      color: colors.white,
    },
    pressed: {
      opacity: 0.75,
    },
  });
}
