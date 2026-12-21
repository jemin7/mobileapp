import { useQuery, useQueryClient } from "@tanstack/react-query";

import { getMobileSettings, type MobileModule } from "../api/moduleAccess";
import { hasEmployeeMobileAccess } from "../api/auth";
import { useAuth } from "../auth/AuthProvider";
import { PERSISTED_QUERY_CACHE_MAX_AGE_MS } from "../queryCachePersister";

const routeModules: Partial<Record<string, MobileModule>> = {
  notifications: "ATTENDANCE",
  calendar: "ATTENDANCE",
  approvals: "ATTENDANCE",
  "manager-roster": "ATTENDANCE",
  "my-team": "ATTENDANCE",
  "my-reportees": "ATTENDANCE",
  notice: "NOTICE",
  tasks: "TASK",
  "task-details": "TASK",
  "create-task": "TASK",
  "task-remark": "TASK",
  "my-task-reports": "TASK",
  "my-task-report": "TASK",
  reimbursement: "REIMBURSEMENT",
  "reimbursement-details": "REIMBURSEMENT",
  "new-reimbursement": "REIMBURSEMENT",
  "edit-reimbursement": "REIMBURSEMENT",
  payout: "PAYROLL",
  payslip: "PAYROLL",
};

export const companySubscriptionKey = ["mobile-settings"] as const;

type AuthUser = ReturnType<typeof useAuth>["user"];

function mobileSettingsKey(user: AuthUser) {
  return [...companySubscriptionKey, user?.companyID, user?.id, user?.employee?.id];
}

export function useRequestPlanCheck(module: MobileModule) {
  const { user, accessToken } = useAuth();
  const queryClient = useQueryClient();

  return async () => {
    if (!user || !accessToken) throw new Error("Please sign in and try again.");

    const settings = await getMobileSettings(accessToken).catch(() => {
      throw new Error("Couldn’t verify your company’s mobile settings. Please try again.");
    });
    queryClient.setQueryData(mobileSettingsKey(user), settings);

    if (!settings.mobileModules.includes(module)) {
      throw new Error("This feature is disabled in your company’s mobile settings.");
    }
  };
}

export function useCompanySubscription({ refreshOnForeground = false } = {}) {
  const { user, accessToken, isAuthenticated } = useAuth();
  const query = useQuery({
    queryKey: mobileSettingsKey(user),
    queryFn: () => getMobileSettings(accessToken),
    enabled: isAuthenticated && hasEmployeeMobileAccess(user) && Boolean(accessToken) && user.mustChangePassword !== true,
    staleTime: 30_000,
    gcTime: PERSISTED_QUERY_CACHE_MAX_AGE_MS,
    refetchOnWindowFocus: refreshOnForeground ? "always" : false,
  });

  const hasModule = (module: MobileModule) => query.data?.mobileModules.includes(module) === true;
  function allowsRoute(href: string) {
    const route = href.replace(/^\/?(?:\(tabs\)\/)?/, "").split("/")[0];
    const module = routeModules[route];
    return !module || hasModule(module);
  }

  return {
    allowsRoute,
    hasModule,
    isChecking: query.data == null && query.isFetching,
    isError: query.isError && query.data == null && !query.isFetching,
  };
}
