import { useQuery } from "@tanstack/react-query";

import { useAuth } from "../auth/AuthProvider";
import { getManagerScope } from "../api/team";
import {
  getTeamLeaveApprovals,
  getTeamReimbursementApprovals,
  getTeamAdvanceApprovals,
  getMyRegularisationApprovals,
} from "../api/approvals";
import {
  getCompanyModuleAccess,
  getEmployeeModuleAccess,
} from "../api/moduleAccess";

function readApprovalList<T>(result: PromiseSettledResult<T[]>): T[] {
  return result.status === "fulfilled" && Array.isArray(result.value)
    ? result.value
    : [];
}

function approvalListFailed(result: PromiseSettledResult<unknown>): boolean {
  return result.status === "rejected" || !Array.isArray(result.value);
}

export function useTeamApprovals() {
  const { user, accessToken } = useAuth();
  const employeeId = user?.employee?.id ?? null;

  const query = useQuery({
    queryKey: ["team-approvals", employeeId],
    enabled: Boolean(employeeId && accessToken),
    staleTime: 30_000,
    retry: 1,

    queryFn: async () => {
      if (!employeeId || !accessToken) {
        throw new Error("Employee information is unavailable.");
      }

      const [companyAccess, employeeAccess] = await Promise.all([
        getCompanyModuleAccess(accessToken),
        getEmployeeModuleAccess(accessToken),
      ]);

      const isCompanyOwner = employeeAccess.isCompanyOwner === true;

      const entitledModules = new Set(companyAccess.modules ?? []);

      const employeePermissions = new Map(
        (employeeAccess.permissions ?? []).map((permission) => [
          permission.moduleKey,
          permission,
        ]),
      );

      const canViewModule = (
        productModuleKey: string,
        permissionKeys: string[] = [],
      ) => {
        const subscriptionAllowed =
          !companyAccess.subscriptionRequired ||
          companyAccess.isSubscriptionExempt ||
          entitledModules.has(productModuleKey);

        if (!subscriptionAllowed) {
          return false;
        }

        if (
          employeeAccess.isCompanyOwner ||
          !employeeAccess.hasExplicitPermissions ||
          permissionKeys.length === 0
        ) {
          return true;
        }

        return permissionKeys.some(
          (key) => employeePermissions.get(key)?.canView === true,
        );
      };

      const moduleAccess = {
        teamApprovals: canViewModule("TEAM_APPROVALS_MODULE"),
        leave: canViewModule("LEAVE_MODULE", ["LEAVE_APPLICATIONS"]),
        reimbursement: canViewModule("REIMBURSEMENT_MODULE", [
          "REIMBURSEMENTS",
        ]),
        advance: canViewModule("LOAN_ADVANCE_MODULE", ["SALARY_ADVANCES"]),
        regularisation: canViewModule("REGULARISATION_MODULE", [
          "REGULARISATION",
        ]),
      };

      const emptyResult = {
        employeeId,
        isCompanyOwner,
        hasReportees: false,
        hasApprovalsAccess: moduleAccess.teamApprovals,
        moduleAccess,
        pendingLeave: [],
        pendingReimbursements: [],
        pendingAdvances: [],
        pendingRegularisations: [],
        pendingCount: 0,
        unavailableCategories: [] as string[],
      };

      if (!moduleAccess.teamApprovals) {
        return emptyResult;
      }

      const [scope, leaveResult, reimbursementResult, advanceResult, regularisationResult] =
        await Promise.allSettled([
          getManagerScope(accessToken),
          moduleAccess.leave ? getTeamLeaveApprovals(employeeId, accessToken) : Promise.resolve([]),
          moduleAccess.reimbursement ? getTeamReimbursementApprovals(employeeId, accessToken) : Promise.resolve([]),
          moduleAccess.advance ? getTeamAdvanceApprovals(employeeId, accessToken) : Promise.resolve([]),
          moduleAccess.regularisation ? getMyRegularisationApprovals(accessToken) : Promise.resolve([]),
        ] as const);

      const managerScope = scope.status === "fulfilled" ? scope.value : null;
      const canLoadTeamRequests = isCompanyOwner || managerScope != null;
      const leaveApplications = readApprovalList(leaveResult);
      const reimbursements = readApprovalList(reimbursementResult);
      const advances = readApprovalList(advanceResult);
      const pendingRegularisations = readApprovalList(regularisationResult);
      const unavailableCategories = [
        ...(moduleAccess.leave && (!canLoadTeamRequests || approvalListFailed(leaveResult)) ? ["leave"] : []),
        ...(moduleAccess.reimbursement && (!canLoadTeamRequests || approvalListFailed(reimbursementResult)) ? ["reimbursement"] : []),
        ...(moduleAccess.advance && (!canLoadTeamRequests || approvalListFailed(advanceResult)) ? ["advance"] : []),
        ...(approvalListFailed(regularisationResult) ? ["regularisation"] : []),
      ];

      const reporteeIds = new Set([
        ...(managerScope?.reporteeIds ?? []),
        ...(managerScope?.directReporteeIds ?? []),
        ...(managerScope?.reportees ?? []).map((reportee) => reportee.id),
      ]);

      const canReviewEmployee = (targetEmployeeId: number) =>
        targetEmployeeId !== employeeId &&
        (isCompanyOwner || reporteeIds.has(targetEmployeeId));

      const pendingLeave = leaveApplications.filter(
        (item) =>
          canReviewEmployee(item.manageEmployeeID) &&
          ["Pending", "Partially Approved", "RevokePending"].includes(
            item.status,
          ),
      );

      const pendingReimbursements = reimbursements.filter((item) => {
        if (!canReviewEmployee(item.manageEmployeeID)) {
          return false;
        }

        const hasPendingItems = (item.items ?? []).some(
          (expense) => (expense.status ?? "Pending") === "Pending",
        );

        return (
          item.status === "Pending" ||
          (item.status === "Partially Approved" && hasPendingItems)
        );
      });

      const pendingAdvances = advances.filter(
        (item) =>
          canReviewEmployee(item.manageEmployeeID) && item.status === "Pending",
      );

      return {
        employeeId,
        isCompanyOwner,
        hasReportees: managerScope?.hasReportees ?? false,
        hasApprovalsAccess: true,
        moduleAccess,
        pendingLeave,
        pendingReimbursements,
        pendingAdvances,
        pendingRegularisations,
        unavailableCategories,
        pendingCount:
          pendingLeave.length +
          pendingReimbursements.length +
          pendingAdvances.length +
          pendingRegularisations.length,
      };
    },
  });

  return {
    data: query.data ?? null,
    isLoading: query.isLoading,
    isError: query.isError,
    error: query.error,
    isRefetching: query.isRefetching,
    refetch: query.refetch,
  };
}
