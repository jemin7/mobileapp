import { useRouter, type Href } from "expo-router";
import { useCallback, useMemo } from "react";

import { hasEmployeeMobileAccess, isCompanyAdmin } from "../api/auth";
import type { EmployeeNotification } from "../api/notifications";
import { useAuth } from "../auth/AuthProvider";
import { useTheme } from "../theme/ThemeProvider";
import {
  getNotificationTargetRoute,
  type NotificationRoute,
  type NotificationRouteAccess,
} from "../utils/notificationVisual";
import { useAttendanceSelfcare } from "./useAttendance";
import { useCompanySubscription } from "./useCompanySubscription";
import { useEmployeeModuleAccess, useManagerScope } from "./useManagerScope";

export function useNotificationNavigation(enabled = true) {
  const router = useRouter();
  const { user } = useAuth();
  const { colors } = useTheme();
  const { allowsRoute } = useCompanySubscription();
  const employeeSession = hasEmployeeMobileAccess(user);
  const { hasReportees, canUseTeamAttendance } = useManagerScope(
    enabled && employeeSession,
  );
  const { isCompanyOwner } = useEmployeeModuleAccess(
    enabled && employeeSession && allowsRoute("approvals"),
  );
  const { data: selfcare } = useAttendanceSelfcare();

  const access = useMemo<NotificationRouteAccess>(
    () => ({
      allowsRoute,
      isEmployeeSession: employeeSession,
      isAdmin: isCompanyAdmin(user),
      canAccessApprovals:
        hasReportees || isCompanyOwner || isCompanyAdmin(user),
      hasReportees,
      canUseTeamAttendance,
      showReimbursement: selfcare?.pwaShowReimbursement !== false,
      showLoanAdvances: selfcare?.pwaShowLoanAdvances !== false,
    }),
    [
      allowsRoute,
      canUseTeamAttendance,
      employeeSession,
      hasReportees,
      isCompanyOwner,
      selfcare?.pwaShowLoanAdvances,
      selfcare?.pwaShowReimbursement,
      user,
    ],
  );

  const getTargetRoute = useCallback(
    (notification: EmployeeNotification): NotificationRoute | null =>
      getNotificationTargetRoute(notification, colors, access),
    [access, colors],
  );

  const openNotification = useCallback(
    (notification: EmployeeNotification, beforeNavigate?: () => void) => {
      const targetRoute = getTargetRoute(notification);
      if (!targetRoute) return false;
      beforeNavigate?.();
      router.push(targetRoute as Href);
      return true;
    },
    [getTargetRoute, router],
  );

  return {
    getTargetRoute,
    openNotification,
  };
}
