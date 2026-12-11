import { useEffect, type ComponentProps } from "react";
import { Tabs, type ErrorBoundaryProps } from "expo-router";
import { Pressable, Text } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { hasEmployeeMobileAccess, isCompanyAdmin } from "../../api/auth";
import { useAuth } from "../../auth/AuthProvider";
import { logDiagnosticEvent } from "../../location/diagnosticLog";
import { useTheme } from "../../theme/ThemeProvider";
import CustomTabBar from "../../components/CustomTabBar";
import { useCompanySubscription } from "../../hooks/useCompanySubscription";
import { useEmployeeModuleAccess, useManagerScope } from "../../hooks/useManagerScope";

function TabScreenErrorBoundary({ error, retry }: ErrorBoundaryProps) {
  const { colors } = useTheme();

  useEffect(() => {
    void logDiagnosticEvent({
      level: "ERROR",
      source: "TabsLayout",
      event: "TAB_SCREEN_RENDER_ERROR",
      message: error.message || "A tab screen failed to render.",
      details: {
        errorName: error.name,
        stack:
          typeof error.stack === "string" ? error.stack.slice(0, 3000) : null,
      },
    }).catch((logError) => {
      console.warn(
        "[HRMS_TAB_ERROR_LOG_FAILURE]",
        logError instanceof Error ? logError.name : typeof logError,
      );
    });
  }, [error]);

  return (
    <SafeAreaView
      edges={["top", "left", "right", "bottom"]}
      style={{
        flex: 1,
        justifyContent: "center",
        padding: 24,
        backgroundColor: colors.background,
      }}
    >
      <Text
        style={{
          fontSize: 21,
          fontWeight: "700",
          color: colors.textPrimary,
        }}
      >
        This screen could not open
      </Text>

      <Text
        selectable={__DEV__}
        style={{
          marginTop: 12,
          color: colors.textSecondary,
        }}
      >
        {__DEV__ ? error.message : "Try opening this screen again."}
      </Text>

      {__DEV__ && error.stack ? (
        <Text
          selectable
          style={{
            marginTop: 12,
            fontSize: 12,
            color: colors.textSecondary,
          }}
        >
          {error.stack.slice(0, 3000)}
        </Text>
      ) : null}

      <Pressable
        onPress={() => void retry()}
        accessibilityRole="button"
        style={{ marginTop: 24, paddingVertical: 12 }}
      >
        <Text
          style={{
            color: colors.primary,
            fontWeight: "700",
          }}
        >
          Try again
        </Text>
      </Pressable>
    </SafeAreaView>
  );
}

export const unstable_settings = {
  anchor: "index",
  screenErrorBoundary: TabScreenErrorBoundary,
};

export default function TabsLayout() {
  const { user } = useAuth();
  const { allowsRoute } = useCompanySubscription();
  const employeeSession = hasEmployeeMobileAccess(user);
  const { hasReportees, canUseTeamAttendance } = useManagerScope(employeeSession && allowsRoute("approvals"));
  const { isCompanyOwner } = useEmployeeModuleAccess(employeeSession && allowsRoute("approvals"));
  const canAccessApprovals = hasReportees || isCompanyOwner || isCompanyAdmin(user);

  return (
    <Tabs
      backBehavior="initialRoute"
      tabBar={(props) => (
        <CustomTabBar
          {...(props as unknown as ComponentProps<typeof CustomTabBar>)}
        />
      )}
      screenOptions={{
        headerShown: false,
        lazy: true,
      }}
    >
      <Tabs.Screen name="index" options={{ title: "Home" }} />
      <Tabs.Protected guard={allowsRoute("attendance-history")}>
        <Tabs.Screen
          name="attendance"
          options={{
            title: "Attendance",
          }}
        />
      </Tabs.Protected>
      <Tabs.Protected guard={allowsRoute("leave")}>
        <Tabs.Screen name="leave" />
      </Tabs.Protected>
      <Tabs.Protected guard={allowsRoute("tasks")}>
        <Tabs.Screen name="tasks" />
      </Tabs.Protected>
      <Tabs.Protected guard={employeeSession && allowsRoute("task-details")}>
        <Tabs.Screen name="task-details" />
      </Tabs.Protected>
      <Tabs.Protected guard={allowsRoute("reimbursement")}>
        <Tabs.Screen name="reimbursement" />
      </Tabs.Protected>

      <Tabs.Protected guard={allowsRoute("holidays")}>
        <Tabs.Screen
          name="holidays"
          options={{
            title: "Holidays",
          }}
        />
      </Tabs.Protected>
      <Tabs.Protected guard={allowsRoute("calendar")}>
        <Tabs.Screen name="calendar" />
      </Tabs.Protected>

      <Tabs.Protected guard={allowsRoute("loan")}>
        <Tabs.Screen
          name="loan"
          options={{
            title: "Loan",
          }}
        />
      </Tabs.Protected>
      <Tabs.Protected guard={allowsRoute("payout")}>
        <Tabs.Screen
          name="payout"
          options={{
            title: "Payout",
          }}
        />
      </Tabs.Protected>

      <Tabs.Screen name="profile" />
      <Tabs.Screen name="privacy-and-user-policy" />
      <Tabs.Protected guard={employeeSession && allowsRoute("notice")}>
        <Tabs.Screen name="notice" />
      </Tabs.Protected>
      <Tabs.Protected guard={employeeSession && canAccessApprovals && allowsRoute("approvals")}>
        <Tabs.Screen name="approvals" />
      </Tabs.Protected>
      <Tabs.Protected guard={employeeSession && hasReportees && allowsRoute("manager-roster")}>
        <Tabs.Screen name="manager-roster" />
      </Tabs.Protected>
      <Tabs.Protected guard={employeeSession && allowsRoute("notifications")}>
        <Tabs.Screen name="notifications" />
      </Tabs.Protected>
      <Tabs.Protected guard={employeeSession && allowsRoute("my-team") && canUseTeamAttendance}>
        <Tabs.Screen name="my-team" />
        <Tabs.Screen name="my-team/[category]" />
      </Tabs.Protected>
      <Tabs.Protected guard={employeeSession && allowsRoute("my-reportees") && hasReportees}>
        <Tabs.Screen name="my-reportees" />
        <Tabs.Screen name="my-reportees/[category]" />
      </Tabs.Protected>
    </Tabs>
  );
}
