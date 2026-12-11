import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback } from "react";

import { useAuth } from "../auth/AuthProvider";
import { employeeModuleAccessOptions, managerScopeOptions } from "./managerQueryOptions";
import { employeeLeaveRequestsOptions } from "./leaveQueryOptions";
import { isCompanyAdmin } from "../api/auth";
import {
  getTeamReimbursementApprovals,
  getTeamAdvanceApprovals,
  getMyRegularisationApprovals,
  isMissingEmployeeCredentialsError,
} from "../api/approvals";
import { useCompanySubscription } from "./useCompanySubscription";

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
  const queryClient = useQueryClient();
  const employeeId = user?.employee?.id ?? null;
  const { hasModule } = useCompanySubscription();
  const reimbursementEnabled = hasModule("REIMBURSEMENT");

  const query = useQuery({
    queryKey: ["team-approvals", employeeId, "reporting-scope", user?.companyID, reimbursementEnabled],
    enabled: Boolean(employeeId && accessToken),
    staleTime: 30_000,
    refetchOnMount: "always",
    retry: 1,

    queryFn: async () => {
      if (!employeeId || !accessToken) {
        throw new Error("Employee information is unavailable.");
      }

      const employeeAccess = await queryClient.fetchQuery({
        ...employeeModuleAccessOptions(employeeId, user?.companyID, accessToken),
        staleTime: 0,
      });

      const isCompanyOwner = employeeAccess.isCompanyOwner === true || isCompanyAdmin(user);

      const employeePermissions = new Map(
        (employeeAccess.permissions ?? []).map((permission) => [
          permission.moduleKey,
          permission,
        ]),
      );

      const canViewModule = (permissionKey: string) =>
        isCompanyOwner ||
        !employeeAccess.hasExplicitPermissions ||
        employeePermissions.get(permissionKey)?.canView === true;

      const moduleAccess = {
        leave: canViewModule("LEAVE_APPLICATIONS"),
        reimbursement: reimbursementEnabled && canViewModule("REIMBURSEMENTS"),
        advance: canViewModule("SALARY_ADVANCES"),
        regularisation: canViewModule("REGULARISATION"),
      };

      const [scope, leaveResult, reimbursementResult, advanceResult, regularisationResult] =
        await Promise.allSettled([
          queryClient.fetchQuery(managerScopeOptions(employeeId, accessToken)),
          moduleAccess.leave
            ? queryClient.fetchQuery(employeeLeaveRequestsOptions(employeeId, accessToken))
            : Promise.resolve([]),
          moduleAccess.reimbursement ? getTeamReimbursementApprovals(employeeId, accessToken) : Promise.resolve([]),
          moduleAccess.advance ? getTeamAdvanceApprovals(employeeId, accessToken) : Promise.resolve([]),
          moduleAccess.regularisation ? getMyRegularisationApprovals(accessToken) : Promise.resolve([]),
        ] as const);

      const managerScope = scope.status === "fulfilled" ? scope.value : null;
      const canLoadTeamRequests = isCompanyOwner || managerScope != null;
      const leaveApplications = readApprovalList(leaveResult);
      const reimbursements = readApprovalList(reimbursementResult);
      const advances = readApprovalList(advanceResult);
      const regularisationMissingCredentials =
        moduleAccess.regularisation &&
        regularisationResult.status === "rejected" &&
        isMissingEmployeeCredentialsError(regularisationResult.reason);
      const regularisationUnavailableReason = regularisationMissingCredentials
        ? "Regularization approvals are unavailable for this account because it is not linked to active employee workflow credentials."
        : null;

      const unavailableCategories = [
        ...(moduleAccess.leave && (!canLoadTeamRequests || approvalListFailed(leaveResult)) ? ["leave"] : []),
        ...(moduleAccess.reimbursement && (!canLoadTeamRequests || approvalListFailed(reimbursementResult)) ? ["reimbursement"] : []),
        ...(moduleAccess.advance && (!canLoadTeamRequests || approvalListFailed(advanceResult)) ? ["advance"] : []),
        ...(moduleAccess.regularisation && !regularisationMissingCredentials && approvalListFailed(regularisationResult) ? ["regularisation"] : []),
      ];

      const reporteeIds = new Set([
        ...(managerScope?.reporteeIds ?? []),
        ...(managerScope?.directReporteeIds ?? []),
        ...(managerScope?.reportees ?? []).map((reportee) => reportee.id),
      ]);

      const isOwnReportingManager = managerScope?.directReporteeIds?.includes(employeeId) === true;
      const canReviewEmployee = (targetEmployeeId: number) =>
        targetEmployeeId === employeeId
          ? isOwnReportingManager
          : isCompanyOwner || reporteeIds.has(targetEmployeeId);

      const pendingLeave = leaveApplications.filter(
        (item) =>
          canReviewEmployee(item.manageEmployeeID) &&
          ["Pending", "Partially Approved", "RevokePending"].includes(
            item.status,
          ),
      );

      const pendingRegularisations = readApprovalList(regularisationResult).filter(
        (item) => item.manageEmployeeID !== employeeId || isOwnReportingManager,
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
        regularisationUnavailableReason,
        pendingCount:
          pendingLeave.length +
          pendingReimbursements.length +
          pendingAdvances.length +
          pendingRegularisations.length,
      };
    },
  });

  const { refetch: refetchQuery } = query;
  const refetch = useCallback(async () => {
    await queryClient.invalidateQueries({
      queryKey: ["leave", "requests", employeeId],
      exact: true,
      refetchType: "none",
    });
    return refetchQuery({ cancelRefetch: false });
  }, [queryClient, employeeId, refetchQuery]);

  return {
    data: query.data ?? null,
    reimbursementEnabled,
    isLoading: query.isLoading,
    isError: query.isError,
    error: query.error,
    isRefetching: query.isRefetching,
    refetch,
  };
}
