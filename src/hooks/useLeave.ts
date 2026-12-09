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
  );
}

export function useLeaveBalance(showBalance = true) {
  const { user, accessToken } = useAuth();
  const queryClient = useQueryClient();
  const employeeId = user?.employee?.id ?? null;

  return useQuery({
    queryKey: ["leave", "balance", employeeId],
    queryFn: async () => {
      if (!employeeId || !accessToken) {
        throw new Error("Employee information is unavailable.");
      }

      const requests = await queryClient.fetchQuery({
        ...employeeLeaveRequestsOptions(employeeId, accessToken),
        staleTime: 0,
      });
      const latestApproved = requests
        .filter((request) =>
          request.manageEmployeeID === employeeId &&
          ["Approved", "Accepted", "Partially Approved", "RevokePending"].includes(request.status),
        )
        .sort((a, b) => b.id - a.id)[0];

      const snapshotSick = latestApproved?.remainingSickLeave;
      const snapshotCasual = latestApproved?.remainingCasualLeave;
      const snapshotPrivileged = latestApproved?.remainingEarnedLeave;
      if (snapshotSick != null && snapshotCasual != null && snapshotPrivileged != null) {
        return {
          sick: snapshotSick,
          casual: snapshotCasual,
          privileged: snapshotPrivileged,
          totalAvailable: snapshotSick + snapshotCasual + snapshotPrivileged,
        };
      }

      const fallback = await getLeaveBalance(employeeId, accessToken, () =>
        queryClient.fetchQuery(employeeLeavePolicyOptions(employeeId, accessToken)),
      );
      const sick = snapshotSick ?? fallback.sick;
      const casual = snapshotCasual ?? fallback.casual;
      const privileged = snapshotPrivileged ?? fallback.privileged;

      return { ...fallback, sick, casual, privileged, totalAvailable: sick + casual + privileged };
    },
    enabled: showBalance && !!employeeId && !!accessToken,
    staleTime: 30 * 1000,
    retry: 1,
  });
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
