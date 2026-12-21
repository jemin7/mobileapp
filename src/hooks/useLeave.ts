import { useCallback } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import {
  createLeaveRequest,
  deleteLeaveRequest,
  getLeaveBalance,
  getLeaveRequest,
  getLeaveRequestPage,
  LeaveSubmissionUnconfirmedError,
  mapLeaveRequest,
  revokeLeaveRequest,
  type CreateLeaveRequest,
} from "../api/leave";

import { useAuth } from "../auth/AuthProvider";
import { useCursorList } from "./useCursorList";
import { employeeLeavePolicyOptions, employeeLeaveRequestsOptions } from "./leaveQueryOptions";

function getEmployeeId(user: ReturnType<typeof useAuth>["user"]) {
  return user?.employee?.id ?? user?.id ?? null;
}

export function useLeaveRequests() {
  const { user, accessToken } = useAuth();
  const employeeId = getEmployeeId(user);
  return useQuery({
    ...employeeLeaveRequestsOptions(employeeId, accessToken),
    enabled: Boolean(employeeId && accessToken),
    select: (requests) => requests.filter((request) => request.manageEmployeeID === employeeId).map(mapLeaveRequest),
  });
}

export function usePagedLeaveRequests() {
  const { user, accessToken } = useAuth();
  const employeeId = getEmployeeId(user);

  return useCursorList(
    ["leave", "requests", employeeId, "mine-paged"],
    Boolean(employeeId && accessToken),
    (cursor, signal) => {
      if (!employeeId || !accessToken) throw new Error("Please sign in to load requests.");
      return getLeaveRequestPage(employeeId, accessToken, cursor, signal);
    },
    { staleTime: 30_000 },
  );
}

export function useLeaveBalance(showBalance = true) {
  const { user, accessToken } = useAuth();
  const queryClient = useQueryClient();
  const employeeId = user?.employee?.id ?? null;

  const query = useQuery({
    queryKey: ["leave", "balance", employeeId],
    queryFn: async () => {
      if (!employeeId || !accessToken) {
        throw new Error("Employee information is unavailable.");
      }

      const requestsOptions = employeeLeaveRequestsOptions(employeeId, accessToken);
      const requestsState = queryClient.getQueryState(requestsOptions.queryKey);
      const hasFreshCachedRequests =
        requestsState?.status === "success" &&
        !requestsState.isInvalidated &&
        Date.now() - requestsState.dataUpdatedAt < 30_000 &&
        requestsState.data !== undefined;

      const readSnapshots = (requests: NonNullable<typeof requestsState>["data"]) => {
        const latestApproved = (requests ?? [])
          .filter(
            (request) =>
              request.manageEmployeeID === employeeId &&
              ["Approved", "Accepted", "Partially Approved", "RevokePending"].includes(request.status),
          )
          .sort((a, b) => b.id - a.id)[0];

        return {
          snapshotSick: latestApproved?.remainingSickLeave,
          snapshotCasual: latestApproved?.remainingCasualLeave,
          snapshotPrivileged: latestApproved?.remainingEarnedLeave,
        };
      };

      const loadFallbackBalance = () =>
        getLeaveBalance(employeeId, accessToken, () =>
          queryClient.fetchQuery(employeeLeavePolicyOptions(employeeId, accessToken)),
        );

      const buildBalanceFromSnapshots = async (
        snapshots: ReturnType<typeof readSnapshots>,
        fallbackLoader: () => Promise<Awaited<ReturnType<typeof loadFallbackBalance>>>,
      ) => {
        const { snapshotSick, snapshotCasual, snapshotPrivileged } = snapshots;
        if (snapshotSick != null && snapshotCasual != null && snapshotPrivileged != null) {
          return {
            sick: snapshotSick,
            casual: snapshotCasual,
            privileged: snapshotPrivileged,
            totalAvailable: snapshotSick + snapshotCasual + snapshotPrivileged,
          };
        }

        const fallback = await fallbackLoader();
        const sick = snapshotSick ?? fallback.sick;
        const casual = snapshotCasual ?? fallback.casual;
        const privileged = snapshotPrivileged ?? fallback.privileged;

        return { ...fallback, sick, casual, privileged, totalAvailable: sick + casual + privileged };
      };

      if (hasFreshCachedRequests) {
        return buildBalanceFromSnapshots(readSnapshots(requestsState.data), loadFallbackBalance);
      }

      const requestsPromise = queryClient.fetchQuery(requestsOptions);
      const fallbackPromise = loadFallbackBalance().then(
        (value) => ({ ok: true as const, value }),
        (error: unknown) => ({ ok: false as const, error }),
      );

      const requests = await requestsPromise;
      return buildBalanceFromSnapshots(readSnapshots(requests), async () => {
        const result = await fallbackPromise;
        if (!result.ok) {
          throw result.error;
        }
        return result.value;
      });
    },
    enabled: showBalance && !!employeeId && !!accessToken,
    staleTime: 30 * 1000,
    retry: 1,
  });

  const { refetch: refetchQuery } = query;
  const refetch = useCallback(
    async (options?: { cancelRefetch?: boolean }) => {
      await queryClient.invalidateQueries({
        queryKey: ["leave", "requests", employeeId],
        exact: true,
        refetchType: "none",
      });
      return refetchQuery({ cancelRefetch: options?.cancelRefetch ?? false });
    },
    [queryClient, employeeId, refetchQuery],
  );

  return {
    ...query,
    refetch,
  };
}

export function useLeaveRequest(id: number | undefined) {
  const { user, accessToken } = useAuth();
  const employeeId = getEmployeeId(user);

  return useQuery({
    queryKey: ["leave", "request", id, employeeId],
    queryFn: () => {
      if (id === undefined) {
        throw new Error("Leave request ID is not available.");
      }
      return getLeaveRequest(id, accessToken);
    },
    enabled: id !== undefined && employeeId != null && !!accessToken,
    staleTime: 30 * 1000,
    retry: 1,
  });
}

export function useCreateLeaveRequest() {
  const { accessToken, user } = useAuth();
  const employeeId = user?.employee?.id;
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (data: CreateLeaveRequest) => {
      if (!accessToken || !employeeId || !Number.isSafeInteger(employeeId) || employeeId < 1) {
        throw new Error("An employee profile is required to submit a leave request.");
      }

      return createLeaveRequest(employeeId, data, accessToken);
    },
    retry: false,
    onError: (error) => {
      if (error instanceof LeaveSubmissionUnconfirmedError) {
        void queryClient.invalidateQueries({
          queryKey: employeeLeaveRequestsOptions(employeeId ?? null, accessToken).queryKey,
          exact: true,
        });
      }
    },
    onSuccess: async (request) => {
      queryClient.setQueryData(
        employeeLeaveRequestsOptions(request.manageEmployeeID, accessToken).queryKey,
        (previous) => [request, ...(previous ?? []).filter((item) => item.id !== request.id)],
      );

      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["leave", "requests"] }),
        queryClient.invalidateQueries({ queryKey: ["leave", "balance"] }),
        queryClient.invalidateQueries({ queryKey: ["team-approvals"] }),
      ]);
    },
  });
}

export function useRevokeLeaveRequest() {
  const { accessToken } = useAuth();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({
      id,
      revokedReason,
    }: {
      id: number;
      revokedReason?: string;
    }) => {
      return revokeLeaveRequest(id, revokedReason, accessToken);
    },
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["leave", "requests"] }),
        queryClient.invalidateQueries({ queryKey: ["leave", "balance"] }),
      ]);
    },
  });
}

export function useDeleteLeaveRequest() {
  const { accessToken } = useAuth();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (id: number) => {
      return deleteLeaveRequest(id, accessToken);
    },
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["leave", "requests"] }),
        queryClient.invalidateQueries({ queryKey: ["leave", "balance"] }),
      ]);
    },
  });
}
