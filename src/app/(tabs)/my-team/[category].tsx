import { Ionicons } from "@expo/vector-icons";
import { useQuery } from "@tanstack/react-query";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  FlatList,
  Image,
  Pressable,
  RefreshControl,
  StyleSheet,
  View,
} from "react-native";
import EmployeeFilterBar from "../../../components/EmployeeFilterBar";
import LoadingSkeleton from "../../../components/LoadingSkeleton";
import { SafeAreaView } from "react-native-safe-area-context";

import { AppText as Text } from "../../../components/InterTypography";
import LastPunchBar from "../../../components/LastPunchBar";
import { useAuth } from "../../../auth/AuthProvider";
import { useEmployeePhotoUri } from "../../../hooks/useEmployeeProfile";
import {
  useManagerOnDutyTeam,
  useManagerTeamMembers,
  useTeamBranchLookup,
} from "../../../hooks/useManagerTeamMembers";
import {
  applyOffDutyStatusToTeamMember,
  collectEmployeeFilterOptions,
  EMPTY_EMPLOYEE_FILTERS,
  getManagerTeamLateArrivals,
  hasActiveEmployeeFilters,
  matchesEmployeeFilters,
  sortEmployeesByStatusPriority,
  type EmployeeListFilters,
  type TeamAttendanceMember,
} from "../../../api/team";
import { usePagedTeamMembers } from "../../../hooks/usePagedTeamMembers";
import { usePullToRefresh } from "../../../hooks/usePullToRefresh";
import CursorListFooter from "../../../components/CursorListFooter";
import { getTeamOption } from "../../../teamOptions";
import { useTheme } from "../../../theme/ThemeProvider";
import { getAttendanceStatusColors } from "../../../utils/attendanceStatusColors";
import {
  resolveFirstPunchTimestamp,
  resolveLastPunchTimestamp,
} from "../../../utils/punchTime";

type TeamColors = ReturnType<typeof useTheme>["colors"];

function getEmployeeName(member: TeamAttendanceMember) {
  const fullName = [member.employeeFirstName, member.employeeLastName]
    .filter(Boolean)
    .join(" ")
    .trim();

  return fullName || member.employeeID || `Employee #${member.id}`;
}

function getMemberStatus(member: TeamAttendanceMember) {
  if (member.isOnLeaveToday === true) {
    return "On Leave";
  }

  if (member.isLateArrival === true) {
    return "Late Arrival";
  }

  if (member.isAbsentToday === true) {
    return "Absent";
  }

  if (member.statusLabel?.trim()) {
    return member.statusLabel.trim();
  }

  if (member.isCheckedIn) {
    return "Checked in";
  }

  return "Yet to check-in";
}

export default function TeamCategoryScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{
    category?: string | string[];
  }>();

  const { colors } = useTheme();
  const styles = createStyles(colors);

  const option = getTeamOption(params.category);

  const { user, accessToken } = useAuth();
  const employeeId = user?.employee?.id ?? user?.id ?? null;

  const [searchQuery, setSearchQuery] = useState("");
  const [filters, setFilters] = useState<EmployeeListFilters>(
    EMPTY_EMPLOYEE_FILTERS,
  );
  const [reverseStatusOrder, setReverseStatusOrder] = useState(false);
  const listRef = useRef<FlatList<TeamAttendanceMember>>(null);
  const page = usePagedTeamMembers("team", searchQuery);
  const teamQuery = useManagerTeamMembers();
  const lateQuery = useQuery({
    queryKey: ["manager-team-late-arrivals", employeeId],
    queryFn: () => {
      if (!employeeId || !accessToken) {
        throw new Error("Employee information is unavailable.");
      }
      return getManagerTeamLateArrivals(accessToken);
    },
    enabled: Boolean(employeeId && accessToken),
    staleTime: 30 * 1000,
    retry: 1,
  });
  const onDutyQuery = useManagerOnDutyTeam();
  const optionsSource = useMemo(
    () => (teamQuery.members.length > 0 ? teamQuery.members : (page.data ?? [])),
    [teamQuery.members, page.data],
  );
  const branchLookup = useTeamBranchLookup(optionsSource, true);
  const hasActiveFilter = hasActiveEmployeeFilters(filters);
  const hasSearchOrFilter = Boolean(searchQuery.trim()) || hasActiveFilter;
  const useFullTeamList =
    teamQuery.members.length > 0 || (!teamQuery.isLoading && !teamQuery.isError);
  const isLoading =
    (teamQuery.isLoading && !useFullTeamList && page.isLoading) ||
    (hasActiveFilter && Boolean(filters.branch) && branchLookup.isLoading);
  const isError = useFullTeamList
    ? false
    : teamQuery.isError && page.isError;
  const error = teamQuery.error ?? page.error;
  const refetch = () => Promise.all([teamQuery.refetch(), page.refetch()]);
  const pullToRefresh = usePullToRefresh(async () => {
    await Promise.allSettled([
      page.refreshFirstPage(),
      teamQuery.refetch(),
      lateQuery.refetch({ cancelRefetch: false }),
      onDutyQuery.refetch({ cancelRefetch: false }),
      branchLookup.refetch(),
    ]);
  });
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
  const filteredMembers = useMemo(() => {
    if (useFullTeamList) {
      const enriched = branchLookup.enrichMembers(teamQuery.members);
      const matching = enriched.filter((member) =>
        matchesEmployeeFilters(member, filters, searchQuery),
      );
      const sorted = sortEmployeesByStatusPriority(
        matching.filter(option.matches),
      );
      return reverseStatusOrder ? [...sorted].reverse() : sorted;
    }

    const lateEmployeeIds = new Set(lateQuery.data ?? []);
    const onDutyIds = onDutyQuery.data?.hasMemberList
      ? new Set(onDutyQuery.data.members.map((member) => member.id))
      : null;
    const baseMembers = (page.data ?? []).map((member) =>
      applyOffDutyStatusToTeamMember(
        {
          ...member,
          isLateArrival: member.isLateArrival === true || lateEmployeeIds.has(member.id),
        },
        onDutyIds,
      ),
    );
    const enriched = hasSearchOrFilter
      ? branchLookup
          .enrichMembers(baseMembers)
          .filter((member) => matchesEmployeeFilters(member, filters, searchQuery))
      : baseMembers;
    const sorted = sortEmployeesByStatusPriority(
      enriched.filter(option.matches),
    );
    return reverseStatusOrder ? [...sorted].reverse() : sorted;
  }, [
    useFullTeamList,
    hasSearchOrFilter,
    branchLookup,
    teamQuery.members,
    filters,
    searchQuery,
    page.data,
    lateQuery.data,
    onDutyQuery.data,
    option,
    reverseStatusOrder,
  ]);

  useEffect(() => {
    setSearchQuery("");
    setFilters(EMPTY_EMPLOYEE_FILTERS);
    setReverseStatusOrder(false);
    listRef.current?.scrollToOffset({ offset: 0, animated: false });
  }, [option.id]);

  useFocusEffect(
    useCallback(() => {
      return () => {
        setReverseStatusOrder(false);
      };
    }, []),
  );

  const handleBack = () => {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace("/my-team");
    }
  };

  const useFirstPunch = option.id === "total" || option.id === "present";

  const renderEmployee = ({ item }: { item: TeamAttendanceMember }) => (
    <EmployeeCard
      member={item}
      colors={colors}
      styles={styles}
      useFirstPunch={useFirstPunch}
    />
  );

  const listHeader = (
    <View>
      <View style={styles.header}>
        <Pressable
          onPress={handleBack}
          style={({ pressed }) => [
            styles.backButton,
            pressed && styles.pressed,
          ]}
          accessibilityRole="button"
          accessibilityLabel="Go back to My Team"
        >
          <Ionicons name="arrow-back" size={22} color={colors.textPrimary} />
        </Pressable>

        <View style={styles.headerContent}>
          <Text style={styles.title}>{option.title}</Text>
          <Text style={styles.subtitle}>{option.subtitle}</Text>
        </View>
      </View>

      <EmployeeFilterBar
        searchQuery={searchQuery}
        onChangeSearchQuery={setSearchQuery}
        searchPlaceholder="Search employees..."
        filters={filters}
        onChangeFilters={setFilters}
        branchOptions={filterOptions.branches}
        departmentOptions={filterOptions.departments}
        designationOptions={filterOptions.designations}
        isLoadingOptions={teamQuery.isLoading || branchLookup.isLoading}
        resultCountLabel={
          !isLoading && !isError
            ? `${filteredMembers.length} ${filteredMembers.length === 1 ? "employee" : "employees"}`
            : undefined
        }
        sortReversed={reverseStatusOrder}
        onToggleSortOrder={() => setReverseStatusOrder((current) => !current)}
      />
    </View>
  );

  return (
    <SafeAreaView style={styles.container} edges={["top", "left", "right"]}>
      <FlatList
        ref={listRef}
        data={isLoading || isError ? [] : filteredMembers}
        keyExtractor={(item) => String(item.id)}
        renderItem={renderEmployee}
        ListHeaderComponent={listHeader}
        keyboardShouldPersistTaps="handled"
        onEndReached={
          useFullTeamList || hasActiveFilter || isLoading || isError || page.isFetchNextPageError
            ? undefined
            : page.loadMore
        }
        onEndReachedThreshold={0.4}
        ListFooterComponent={
          !useFullTeamList && !isLoading && !isError && !hasActiveFilter ? (
            <CursorListFooter
              hasMore={page.hasNextPage}
              loading={page.isFetchingNextPage}
              failed={page.isFetchNextPageError}
              onLoadMore={page.loadMore}
            />
          ) : undefined
        }
        ListEmptyComponent={
          isLoading ? (
            <LoadingSkeleton label="Loading employees" count={4} />
          ) : isError ? (
            <View style={styles.stateContainer}>
              <Ionicons
                name="cloud-offline-outline"
                size={36}
                color={colors.textSecondary}
              />

              <Text style={styles.stateTitle}>Couldn&apos;t load employees</Text>

              <Text style={styles.stateMessage}>
                {error instanceof Error
                  ? error.message
                  : "Please check your connection and try again."}
              </Text>

              <Pressable onPress={() => void refetch()} style={styles.retryButton}>
                <Text style={styles.retryText}>Try Again</Text>
              </Pressable>
            </View>
          ) : (
            <View style={styles.emptyContainer}>
              <View style={styles.emptyIcon}>
                <Ionicons
                  name="people-outline"
                  size={32}
                  color={colors.textSecondary}
                />
              </View>

              <Text style={styles.stateTitle}>No employees found</Text>

              <Text style={styles.stateMessage}>
                {hasSearchOrFilter
                  ? "No employees match your search or filters."
                  : option.emptyMessage}
              </Text>
            </View>
          )
        }
        contentContainerStyle={styles.listContent}
        showsVerticalScrollIndicator={false}
        ItemSeparatorComponent={() => <View style={styles.listSeparator} />}
        refreshControl={
          <RefreshControl
            refreshing={pullToRefresh.refreshing}
            onRefresh={pullToRefresh.onRefresh}
            tintColor={colors.primary}
            colors={[colors.primary]}
            progressBackgroundColor={colors.surface}
          />
        }
      />
    </SafeAreaView>
  );
}

type EmployeeCardProps = {
  member: TeamAttendanceMember;
  colors: TeamColors;
  styles: ReturnType<typeof createStyles>;
  useFirstPunch: boolean;
};

function EmployeeCard({
  member,
  colors,
  styles,
  useFirstPunch,
}: EmployeeCardProps) {
  const { photoUri, handlePhotoError } = useEmployeePhotoUri(member.employeePhotoUrl);

  const rawStatus = getMemberStatus(member);
  const status =
    useFirstPunch && rawStatus.trim().toLowerCase() === "checked out"
      ? "Checked in"
      : rawStatus;
  const { color, backgroundColor } = getAttendanceStatusColors(colors, status);
  const departmentLabel = member.departmentName?.trim() || member.department?.trim() || "";
  const designationLabel = member.designation?.trim() || "";
  const punchTimestamp = useFirstPunch
    ? resolveFirstPunchTimestamp(member)
    : resolveLastPunchTimestamp(member);

  return (
    <View style={styles.employeeCard}>
      <View style={styles.employeeTop}>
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

        <View style={styles.employeeInfo}>
          <Text style={styles.employeeName} numberOfLines={1}>
            {getEmployeeName(member)}
          </Text>

          <Text style={styles.employeeDepartment} numberOfLines={1}>
            {[departmentLabel || "Department not assigned", designationLabel]
              .filter(Boolean)
              .join(" · ")}
          </Text>
        </View>

        <View style={styles.trailingGroup}>
          <LastPunchBar
            timestamp={punchTimestamp}
            labelPrefix={useFirstPunch ? "First punch" : "Last punch"}
          />

          <View
            style={[styles.statusBadge, { backgroundColor }]}
          >
            <Text style={[styles.statusText, { color }]} numberOfLines={2}>
              {status}
            </Text>
          </View>
        </View>

      </View>
    </View>
  );
}

function createStyles(colors: TeamColors) {
  return StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: colors.background,
    },

    listContent: {
      flexGrow: 1,
      paddingHorizontal: 16,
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

    headerContent: {
      flex: 1,
    },

    title: {
      fontSize: 24,
      fontWeight: "800",
      color: colors.textPrimary,
    },

    subtitle: {
      marginTop: 4,
      fontSize: 12,
      lineHeight: 18,
      color: colors.textSecondary,
    },
    resultHeading: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      marginBottom: 10,
    },

    resultSubtitle: {
      fontSize: 13,
      fontWeight: "700",
      color: colors.textSecondary,
    },

    employeeCard: {
      minHeight: 74,
      paddingLeft: 12,
      paddingRight: 10,
      paddingVertical: 11,
      borderRadius: 18,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
      justifyContent: "center",
    },

    employeeTop: {
      flexDirection: "row",
      alignItems: "center",
      gap: 8,
    },

    avatar: {
      width: 44,
      height: 44,
      borderRadius: 15,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: colors.primaryLight,
      overflow: "hidden",
    },

    avatarImage: {
      width: "100%",
      height: "100%",
      borderRadius: 15,
    },

    employeeDetails: {
      marginTop: 12,
      paddingTop: 12,
      borderTopWidth: 1,
      borderTopColor: colors.border,
    },

    employeeIdRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: 7,
      marginBottom: 10,
    },
    employeeInfo: {
      flex: 1,
      minWidth: 0,
    },

    employeeName: {
      fontSize: 14,
      lineHeight: 19,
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

    statusBadge: {
      maxWidth: 96,
      paddingHorizontal: 7,
      paddingVertical: 4,
      borderRadius: 8,
      alignItems: "center",
      justifyContent: "center",
    },

    statusText: {
      fontSize: 9.5,
      fontWeight: "800",
      textAlign: "center",
    },

    listSeparator: {
      height: 11,
    },

    stateContainer: {
      flex: 1,
      minHeight: 260,
      alignItems: "center",
      justifyContent: "center",
      paddingHorizontal: 24,
    },

    emptyContainer: {
      flex: 1,
      minHeight: 260,
      alignItems: "center",
      justifyContent: "center",
      paddingHorizontal: 24,
    },

    emptyIcon: {
      width: 65,
      height: 65,
      borderRadius: 21,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: colors.surfaceSecondary,
      marginBottom: 15,
    },

    stateTitle: {
      marginTop: 12,
      fontSize: 17,
      fontWeight: "800",
      color: colors.textPrimary,
      textAlign: "center",
    },

    stateMessage: {
      marginTop: 8,
      fontSize: 13,
      lineHeight: 20,
      color: colors.textSecondary,
      textAlign: "center",
    },

    retryButton: {
      marginTop: 17,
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
