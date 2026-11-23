import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { useFocusEffect, useNavigation, useRouter } from "expo-router";
import {
  Pressable,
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

import DashboardNotifications from "../../components/DashboardNotifications";
import MyTeamSection from "../../components/MyTeamSection";
import MyReporteesSection from "../../components/MyReporteesSection";
import { AppText as Text } from "../../components/InterTypography";
import { useManagerScope } from "../../hooks/useManagerScope";
import { getEmployeePhotoUri } from "../../api/profile";
import { useAuth } from "../../auth/AuthProvider";
import { useEmployeeProfile } from "../../hooks/useEmployeeProfile";
import { useTheme } from "../../theme/ThemeProvider";
import type { BottomTabNavigationProp } from "@react-navigation/bottom-tabs";
import type { ParamListBase } from "@react-navigation/native";

const HOME_SECTIONS = [
  { id: "dashboard", label: "My Dashboard" },
  { id: "reportees", label: "My Reportees" },
  { id: "team", label: "My Team" },
] as const;

type HomeSection = (typeof HOME_SECTIONS)[number]["id"];

function getDisplayName(profile: any, authUser: any) {
  const firstName =
    profile?.employeeFirstName ??
    profile?.firstName ??
    authUser?.employee?.firstName ??
    "";

  return firstName.trim() || authUser?.username || "Employee";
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
  const router = useRouter();
  const { colors } = useTheme();
  const { user } = useAuth();
  const { profile } = useEmployeeProfile();
  const { hasReportees } = useManagerScope();

  const [activeSection, setActiveSection] = useState<HomeSection>("dashboard");
  const [pageWidth, setPageWidth] = useState(0);
  const pagerRef = useRef<ScrollViewInstance>(null);
  const pageIndex = useRef(0);
  const resetDashboardOnReturn = useRef(false);
  const displayedSection = hasReportees ? activeSection : "dashboard";

  const selectPage = useCallback((index: number) => {
    const section = HOME_SECTIONS[index];
    if (!section || pageIndex.current === index) return;

    pageIndex.current = index;
    setActiveSection(section.id);
  }, []);

  const resetPage = useCallback(() => {
    pagerRef.current?.scrollTo({ x: 0, animated: false });
    selectPage(0);
  }, [selectPage]);

  const handlePageScroll = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    const index = Math.round(event.nativeEvent.contentOffset.x / pageWidth);
    if (hasReportees && pageWidth > 0) selectPage(index);
  };

  useLayoutEffect(() => {
    if (!hasReportees) {
      resetPage();
    } else if (pageWidth > 0) {
      pagerRef.current?.scrollTo({
        x: pageIndex.current * pageWidth,
        animated: false,
      });
    }
  }, [hasReportees, pageWidth, resetPage]);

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
  const pagerHeight = hasReportees
    ? Math.max(pageHeights.dashboard, pageHeights.reportees, pageHeights.team)
    : pageHeights.dashboard;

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
          onCalendarPress={() => router.navigate("/calendar")}
          onDrawerNavigate={() => {
            resetDashboardOnReturn.current = true;
          }}
        />
      </View>

      <View style={styles.sectionContent}>
        {hasReportees && (
          <View style={styles.sectionTabs}>
            {HOME_SECTIONS.map((section, index) => {
              const selected = displayedSection === section.id;

              return (
                <Pressable
                  key={section.id}
                  onPress={() => {
                    if (pageWidth > 0) {
                      pagerRef.current?.scrollTo({ x: index * pageWidth, animated: true });
                    }
                  }}
                  accessibilityRole="tab"
                  accessibilityState={{ selected }}
                  style={[styles.sectionTab, selected && styles.activeSectionTab]}
                >
                  <Text style={[styles.sectionLabel, selected && styles.activeSectionLabel]}>
                    {section.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        )}

        <View
          onLayout={({ nativeEvent }) => setPageWidth(nativeEvent.layout.width)}
        >
          {pageWidth > 0 && (
            <ScrollView
              ref={pagerRef}
              style={[styles.pager, pagerHeight > 0 && { height: pagerHeight }]}
              contentContainerStyle={styles.pagerTrack}
              horizontal
              snapToInterval={pageWidth}
              disableIntervalMomentum
              decelerationRate="fast"
              directionalLockEnabled
              nestedScrollEnabled
              overScrollMode="never"
              bounces={false}
              scrollEnabled={hasReportees}
              showsHorizontalScrollIndicator={false}
              onScroll={handlePageScroll}
              scrollEventThrottle={16}
            >
              <View
                style={[styles.page, styles.dashboardScroll, { width: pageWidth }]}
                onLayout={({ nativeEvent }) => measurePage("dashboard", nativeEvent.layout.height)}
                accessibilityElementsHidden={displayedSection !== "dashboard"}
                importantForAccessibility={displayedSection === "dashboard" ? "auto" : "no-hide-descendants"}
              >
                <AttendanceHero />
              </View>
              {hasReportees && (
                <>
                  <View
                    style={[styles.page, { width: pageWidth }]}
                    onLayout={({ nativeEvent }) => measurePage("reportees", nativeEvent.layout.height)}
                    accessibilityElementsHidden={displayedSection !== "reportees"}
                    importantForAccessibility={displayedSection === "reportees" ? "auto" : "no-hide-descendants"}
                  >
                    <MyReporteesSection reservedHeight={pageHeights.dashboard} />
                  </View>
                  <View
                    style={[styles.page, { width: pageWidth }]}
                    onLayout={({ nativeEvent }) => measurePage("team", nativeEvent.layout.height)}
                    accessibilityElementsHidden={displayedSection !== "team"}
                    importantForAccessibility={displayedSection === "team" ? "auto" : "no-hide-descendants"}
                  >
                    <MyTeamSection reservedHeight={pageHeights.dashboard} />
                  </View>
                </>
              )}
            </ScrollView>
          )}
        </View>
        <DashboardNotifications includeTeamNotifications={hasReportees} />
      </View>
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

    sectionTabs: {
      flexDirection: "row",
      gap: 4,
      paddingHorizontal: 12,
      marginBottom: 6,
    },
    sectionTab: {
      flex: 1,
      minWidth: 0,
      minHeight: 44,
      justifyContent: "center",
      paddingHorizontal: 4,
      paddingVertical: 6,
      borderRadius: 10,
    },
    activeSectionTab: {
      backgroundColor: colors.primaryLight,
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
    },
    page: {
      flexShrink: 0,
      minHeight: 0,
    },
    dashboardScroll: {
      paddingHorizontal: 20,
    },
  });
}
