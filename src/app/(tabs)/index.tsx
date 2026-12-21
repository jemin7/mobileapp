import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useFocusEffect, useNavigation, useRouter } from "expo-router";
import {
  Animated,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  View,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  type ScrollViewInstance,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import HomeHeader from "../../components/HomeHeader";
import AttendanceHero from "../../components/AttendanceHero";
import LoadingDots from "../../components/LoadingDots";
import LoadingSkeleton from "../../components/LoadingSkeleton";

import DashboardNotifications from "../../components/DashboardNotifications";
import MyTeamSection from "../../components/HomeTeamCards";
import MyReporteesSection from "../../components/HomeReporteeCards";
import { AppText as Text } from "../../components/InterTypography";
import { useManagerScope } from "../../hooks/useManagerScope";
import { useScreenActive } from "../../hooks/useScreenActive";
import { companySubscriptionKey, useCompanySubscription } from "../../hooks/useCompanySubscription";
import { notificationTimelineKey } from "../../hooks/useNotifications";
import { hasEmployeeMobileAccess, isCompanyAdmin, isMobileAdminAccount } from "../../api/auth";
import { getEmployeePhotoUri } from "../../api/profile";
import { useAuth } from "../../auth/AuthProvider";
import { useEmployeeProfile } from "../../hooks/useEmployeeProfile";
import { usePullToRefresh } from "../../hooks/usePullToRefresh";
import { useTheme } from "../../theme/ThemeProvider";
import type { BottomTabNavigationProp } from "@react-navigation/bottom-tabs";
import type { ParamListBase } from "@react-navigation/native";

const HOME_SECTIONS = [
  { id: "dashboard", label: "My Dashboard" },
  { id: "reportees", label: "My Reportees" },
  { id: "team", label: "My Team" },
] as const;

type HomeSection = (typeof HOME_SECTIONS)[number]["id"];

const DASHBOARD_BOTTOM_CLEARANCE = 4;
const SECTION_TAB_PADDING = 12;
const SECTION_TAB_GAP = 4;

function getDisplayName(profile: any, authUser: any) {
  const firstName =
    profile?.employeeFirstName ??
    profile?.firstName ??
    authUser?.employee?.firstName ??
    "";

  const lastName =
    profile?.employeeLastName ??
    profile?.lastName ??
    authUser?.employee?.lastName ??
    "";

  return `${firstName.trim()} ${lastName.trim()}`.trim() || authUser?.username || "Employee";
}
function getInitials(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean);

  if (parts.length === 0) return "E";

  if (parts.length === 1) {
    return parts[0].slice(0, 2).toUpperCase();
  }

  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

export default function HomeScreen() {
  const { user } = useAuth();
  return hasEmployeeMobileAccess(user) ? <EmployeeHome /> : <AccountHome />;
}

function AccountHome() {
  const router = useRouter();
  const { user, isRestoringAccess, signOut } = useAuth();
  const { colors } = useTheme();
  const companyName = user?.company?.companyName;

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.background, padding: 20, gap: 12 }}>
      <Text style={{ fontSize: 22, fontWeight: "700", color: colors.textPrimary }}>Home</Text>
      {isRestoringAccess ? (
        <LoadingDots size={9} gap={7} color={colors.primary} accessibilityLabel="Restoring session" />
      ) : companyName ? (
        <Text style={{ color: colors.textSecondary }}>{companyName}</Text>
      ) : null}
      <Pressable accessibilityRole="button" onPress={() => router.navigate("/profile")} style={{ paddingVertical: 14 }}>
        <Text style={{ color: colors.primary }}>Profile</Text>
      </Pressable>
      <Text style={{ color: colors.textSecondary }}>Link an employee record to use employee features.</Text>
      <Pressable accessibilityRole="button" onPress={() => void signOut()} style={{ paddingVertical: 14 }}>
        <Text style={{ color: colors.primary }}>Sign out</Text>
      </Pressable>
    </SafeAreaView>
  );
}

function EmployeeHome() {
  const router = useRouter();
  const { colors } = useTheme();
  const { user } = useAuth();
  const { profile } = useEmployeeProfile();
  const { hasModule, isChecking: isCheckingSubscription, isError: subscriptionError } = useCompanySubscription();
  const showDashboard = hasModule("ATTENDANCE");
  const showDashboardRef = useRef(showDashboard);
  showDashboardRef.current = showDashboard;
  const managerScope = useManagerScope();
  const hasReportees = showDashboard && managerScope.hasReportees;
  const canUseTeamAttendance = showDashboard && managerScope.canUseTeamAttendance;
  const hasSecondarySections = hasReportees || canUseTeamAttendance;
  const visibleSections = useMemo(
    () => [
      HOME_SECTIONS[0],
      ...(hasReportees ? [HOME_SECTIONS[1]] : []),
      ...(canUseTeamAttendance ? [HOME_SECTIONS[2]] : []),
    ],
    [hasReportees, canUseTeamAttendance],
  );
  const isLoadingManagerScope = showDashboard && managerScope.isLoading;
  const [isLoadingAttendance, setIsLoadingAttendance] = useState(true);
  const isScreenActive = useScreenActive();
  const queryClient = useQueryClient();
  const [activeSection, setActiveSection] = useState<HomeSection>("dashboard");

  const pullToRefresh = usePullToRefresh(async () => {
    const employeeId = user?.employee?.id ?? user?.id;
    if (!employeeId) return;

    const refreshes: Promise<void>[] = [];
    const refresh = (queryKey: readonly unknown[]) => {
      refreshes.push(
        queryClient.invalidateQueries(
          { queryKey, exact: true },
          { cancelRefetch: false },
        ),
      );
    };

    refreshes.push(
      queryClient.invalidateQueries(
        { queryKey: companySubscriptionKey },
        { cancelRefetch: false },
      ),
    );
    refresh(["employee-profile", employeeId]);
    refresh(["manager-scope", employeeId]);

    if (showDashboard) {
      refresh(["attendance", "today", employeeId]);
      refresh(["attendance", "selfcare", user?.employee?.id]);
      refresh(notificationTimelineKey(user?.companyID, user?.id));
    }

    if (hasSecondarySections) {
      // Mark the shared dependency stale before refreshing the manager cards.
      await queryClient.invalidateQueries({
        queryKey: ["manager-direct-reportees", employeeId],
        refetchType: "none",
      });
      if (hasReportees) {
        refresh(["manager-direct-reportees-dashboard", employeeId]);
        refresh(["manager-on-duty-reportees", employeeId]);
      }
      if (canUseTeamAttendance) {
        refresh(["manager-team-members", employeeId]);
        refresh(["manager-on-duty-team", employeeId]);
        refresh(["leave", "requests", employeeId]);
        refresh(["manager-team-late-arrivals", employeeId]);
      }
    }

    await Promise.allSettled(refreshes);
  });
  const [visitedSections, setVisitedSections] = useState<Partial<Record<HomeSection, boolean>>>({});
  const [pageWidth, setPageWidth] = useState(0);
  const pagerRef = useRef<ScrollViewInstance>(null);
  const scrollX = useRef(new Animated.Value(0)).current;
  const lastPage = Math.max(1, visibleSections.length - 1);
  const tabWidth = hasSecondarySections
    ? Math.max(0, (pageWidth - SECTION_TAB_PADDING * 2 - SECTION_TAB_GAP * (visibleSections.length - 1)) / visibleSections.length)
    : 0;
  const indicatorX = scrollX.interpolate({
    inputRange: [0, Math.max(1, pageWidth) * lastPage],
    outputRange: [0, (tabWidth + SECTION_TAB_GAP) * lastPage],
    extrapolate: "clamp",
  });
  const pageIndex = useRef(0);
  const alignedPageWidth = useRef(0);
  const resetDashboardOnReturn = useRef(false);
  const activeSectionIndex = visibleSections.findIndex((item) => item.id === activeSection);
  const displayedSection: HomeSection = activeSectionIndex >= 0 ? activeSection : "dashboard";

  const selectPage = useCallback((index: number) => {
    const section = visibleSections[index];
    if (!section || pageIndex.current === index) return;

    pageIndex.current = index;
    setActiveSection(section.id);
    if (section.id !== "dashboard") {
      setVisitedSections((current) => current[section.id] ? current : { ...current, [section.id]: true });
    }
  }, [visibleSections]);

  const resetPage = useCallback(() => {
    pagerRef.current?.scrollTo({ x: 0, animated: false });
    scrollX.setValue(0);
    selectPage(0);
  }, [scrollX, selectPage]);

  const handlePageScroll = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    const index = Math.round(event.nativeEvent.contentOffset.x / pageWidth);
    if (hasSecondarySections && pageWidth > 0) selectPage(index);
  };

  useLayoutEffect(() => {
    if (!hasSecondarySections || activeSectionIndex < 0) {
      alignedPageWidth.current = pageWidth;
      resetPage();
    } else if (
      pageWidth > 0 &&
      (alignedPageWidth.current !== pageWidth || pageIndex.current !== activeSectionIndex)
    ) {
      alignedPageWidth.current = pageWidth;
      pageIndex.current = activeSectionIndex;
      const offset = activeSectionIndex * pageWidth;
      pagerRef.current?.scrollTo({ x: offset, animated: false });
      scrollX.setValue(offset);
    }
  }, [activeSectionIndex, hasSecondarySections, pageWidth, resetPage, scrollX]);

  useFocusEffect(
    useCallback(() => {
      if (resetDashboardOnReturn.current) {
        resetDashboardOnReturn.current = false;
        resetPage();
      }
    }, [resetPage]),
  );

  const navigation =
    useNavigation<BottomTabNavigationProp<ParamListBase>>("/(tabs)");

  useEffect(
    () => navigation.addListener("tabPress", resetPage),
    [navigation, resetPage],
  );
  const [pageHeights, setPageHeights] = useState<Record<HomeSection, number>>({
    dashboard: 0,
    reportees: 0,
    team: 0,
  });
  const pagerHeight = Math.max(
    pageHeights.dashboard,
    hasReportees ? pageHeights.reportees : 0,
    canUseTeamAttendance ? pageHeights.team : 0,
  );

  function measurePage(section: HomeSection, height: number) {
    const rounded = Math.ceil(height);
    setPageHeights((current) =>
      current[section] === rounded ? current : { ...current, [section]: rounded },
    );
  }
  const displayName = getDisplayName(profile, user);
  const initials = getInitials(displayName);
  const photoUri = getEmployeePhotoUri(profile?.employeePhotoUrl);
  const styles = createStyles(colors);

  return (
    <SafeAreaView style={styles.container} edges={["top", "left", "right"]}>
      <View style={styles.headerContainer}>
        <HomeHeader
          userName={displayName}
          initials={initials}
          photoUri={photoUri}
          onProfilePress={() => router.push("/profile")}
          onCalendarPress={showDashboard ? () => router.navigate("/calendar") : undefined}
          onDrawerNavigate={() => {
            resetDashboardOnReturn.current = true;
          }}
        />
      </View>

      <ScrollView
        style={styles.sectionContent}
        contentContainerStyle={styles.sectionScrollContent}
        showsVerticalScrollIndicator={false}
        alwaysBounceVertical
        nestedScrollEnabled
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
        {hasSecondarySections && (
          <View style={styles.sectionTabs}>
            {tabWidth > 0 && (
              <Animated.View
                pointerEvents="none"
                style={[
                  styles.sectionIndicator,
                  { width: tabWidth, transform: [{ translateX: indicatorX }] },
                ]}
              />
            )}
            {visibleSections.map((section, index) => {
              const selected = displayedSection === section.id;

              return (
                <Pressable
                  key={section.id}
                  onPress={() => {
                    if (pageWidth > 0) {
                      selectPage(index);
                      pagerRef.current?.scrollTo({ x: index * pageWidth, animated: true });
                    }
                  }}
                  accessibilityRole="tab"
                  accessibilityState={{ selected }}
                  style={styles.sectionTab}
                >
                  <View style={styles.sectionTabContent}>
                    <Text style={[styles.sectionLabel, selected && styles.activeSectionLabel]}>
                      {section.label}
                    </Text>
                  </View>
                </Pressable>
              );
            })}
          </View>
        )}

        <View
          onLayout={({ nativeEvent }) => setPageWidth(nativeEvent.layout.width)}
        >
          {pageWidth > 0 ? (
            <Animated.ScrollView
              ref={pagerRef}
              onScroll={Animated.event(
                [{ nativeEvent: { contentOffset: { x: scrollX } } }],
                { useNativeDriver: true },
              )}
              scrollEventThrottle={16}
              style={[styles.pager, pagerHeight > 0 && { height: pagerHeight + DASHBOARD_BOTTOM_CLEARANCE }]}
              contentContainerStyle={styles.pagerTrack}
              horizontal
              snapToInterval={pageWidth}
              disableIntervalMomentum
              decelerationRate="fast"
              directionalLockEnabled
              nestedScrollEnabled
              overScrollMode="never"
              bounces={false}
              scrollEnabled={hasSecondarySections}
              showsHorizontalScrollIndicator={false}
              onMomentumScrollEnd={handlePageScroll}
              onScrollEndDrag={(event) => {
                const offset = event.nativeEvent.contentOffset.x;
                if (Math.abs(offset - Math.round(offset / pageWidth) * pageWidth) < 1) {
                  handlePageScroll(event);
                }
              }}
            >
              <View
                style={[styles.page, styles.dashboardScroll, { width: pageWidth }]}
                onLayout={({ nativeEvent }) => measurePage("dashboard", nativeEvent.layout.height)}
                accessibilityElementsHidden={displayedSection !== "dashboard"}
                importantForAccessibility={displayedSection === "dashboard" ? "auto" : "no-hide-descendants"}
              >
                {isScreenActive ? (
                  isCheckingSubscription ? (
                    <LoadingSkeleton label="Loading attendance" variant="details" />
                  ) : subscriptionError ? (
                    <Pressable
                      accessibilityRole="button"
                      onPress={pullToRefresh.onRefresh}
                      style={({ pressed }) => [
                        styles.subscriptionRetryCard,
                        pressed && styles.subscriptionRetryPressed,
                      ]}
                    >
                      <Text style={styles.subscriptionRetryTitle}>
                        Couldn’t load mobile settings.
                      </Text>
                      <Text style={styles.subscriptionRetryAction}>
                        Tap to try again
                      </Text>
                    </Pressable>
                  ) : (
                    <AttendanceHero
                      captureLocation={showDashboard && hasModule("GEO_MARKING_ATTENDANCE")}
                      onLoadingChange={setIsLoadingAttendance}
                    />
                  )
                ) : (
                  <View style={{ height: pageHeights.dashboard }} />
                )}
              </View>
              {hasReportees && (
                <View
                  style={[styles.page, { width: pageWidth }]}
                  onLayout={({ nativeEvent }) => measurePage("reportees", nativeEvent.layout.height)}
                  accessibilityElementsHidden={displayedSection !== "reportees"}
                  importantForAccessibility={displayedSection === "reportees" ? "auto" : "no-hide-descendants"}
                >
                  {visitedSections.reportees ? (
                    <MyReporteesSection
                      reservedHeight={pageHeights.dashboard}
                      onSelectCategory={(category) =>
                        router.push({ pathname: "/my-reportees/[category]", params: { category } })
                      }
                    />
                  ) : <View style={{ height: pageHeights.reportees }} />}
                </View>
              )}
              {canUseTeamAttendance && (
                <View
                  style={[styles.page, { width: pageWidth }]}
                  onLayout={({ nativeEvent }) => measurePage("team", nativeEvent.layout.height)}
                  accessibilityElementsHidden={displayedSection !== "team"}
                  importantForAccessibility={displayedSection === "team" ? "auto" : "no-hide-descendants"}
                >
                  {visitedSections.team ? (
                    <MyTeamSection
                      reservedHeight={pageHeights.dashboard}
                      onSelectCategory={(category) =>
                        router.push({ pathname: "/my-team/[category]", params: { category } })
                      }
                    />
                  ) : <View style={{ height: pageHeights.team }} />}
                </View>
              )}
            </Animated.ScrollView>
          ) : (
            <View style={styles.dashboardScroll}>
              <LoadingSkeleton label="Loading attendance" variant="details" />
            </View>
          )}
        </View>
        {showDashboard && (
          <DashboardNotifications
            includeTeamNotifications={hasSecondarySections}
            active={isScreenActive}
            showSkeleton={
              !isScreenActive ||
              pageWidth === 0 ||
              isLoadingManagerScope ||
              isCheckingSubscription ||
              isLoadingAttendance
            }
          />
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

function createStyles(colors: ReturnType<typeof useTheme>["colors"]) {
  return StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: colors.background,
    },

    headerContainer: {
      paddingHorizontal: 12,
      paddingTop: 10,
    },

    sectionContent: {
      flex: 1,
      minHeight: 0,
    },
    sectionScrollContent: {
      flexGrow: 1,
      paddingBottom: 12,
    },

    sectionTabs: {
      flexDirection: "row",
      gap: SECTION_TAB_GAP,
      paddingHorizontal: SECTION_TAB_PADDING,
      marginBottom: 6,
    },
    sectionIndicator: {
      position: "absolute",
      top: 6,
      bottom: 6,
      left: SECTION_TAB_PADDING,
      borderRadius: 999,
      backgroundColor: colors.primaryLight,
    },
    sectionTab: {
      flex: 1,
      minWidth: 0,
      minHeight: 44,
      justifyContent: "center",
    },
    sectionTabContent: {
      minHeight: 32,
      justifyContent: "center",
      paddingHorizontal: 4,
      paddingVertical: 4,
    },
    sectionLabel: {
      textAlign: "center",
      fontSize: 12,
      fontWeight: "700",
      color: colors.textSecondary,
    },
    activeSectionLabel: {
      color: colors.primary,
    },

    pager: {
      flexGrow: 0,
      flexShrink: 0,
    },
    pagerTrack: {
      alignItems: "flex-start",
      paddingBottom: DASHBOARD_BOTTOM_CLEARANCE,
    },
    page: {
      flexShrink: 0,
      minHeight: 0,
    },
    dashboardScroll: {
      paddingHorizontal: 20,
    },
    subscriptionRetryCard: {
      minHeight: 56,
      paddingHorizontal: 16,
      paddingVertical: 14,
      borderRadius: 14,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.surface,
      alignItems: "center",
      justifyContent: "center",
      gap: 4,
    },
    subscriptionRetryPressed: {
      opacity: 0.75,
    },
    subscriptionRetryTitle: {
      fontSize: 14,
      fontWeight: "600",
      color: colors.textSecondary,
      textAlign: "center",
    },
    subscriptionRetryAction: {
      fontSize: 13,
      fontWeight: "700",
      color: colors.primary,
      textAlign: "center",
    },
  });
}
