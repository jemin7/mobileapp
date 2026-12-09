import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { useAuth } from "../auth/AuthProvider";
import { useCursorList } from "./useCursorList";
import { useRequestPlanCheck } from "./useCompanySubscription";
import {
  approveReimbursement,
  approveReimbursementItem,
  createReimbursement,
  deleteReimbursement,
  getReimbursement,
  getReimbursementPage,
  markReimbursementPaid,
  rejectReimbursementItem,
  updateReimbursement,
  verifyReimbursementReceipts,
  type CreateReimbursementRequest,
  type ReimbursementItemDecision,
  type UpdateReimbursementRequest,
} from "../api/reimbursement";

function getEmployeeId(user: ReturnType<typeof useAuth>["user"]) {
  const employeeId = user?.employee?.id;
  return typeof employeeId === "number" ? employeeId : undefined;
}

export function useReimbursements() {
  const { user, accessToken } = useAuth();
  const employeeId = getEmployeeId(user);

  return useCursorList(
    ["reimbursement", "list", employeeId, "mine-paged"],
    Boolean(employeeId && accessToken),
    (cursor, signal) => {
      if (!employeeId || !accessToken) throw new Error("Please sign in to load requests.");
      return getReimbursementPage(employeeId, accessToken, cursor, signal);
    },
  );
}

export function useReimbursement(id?: number) {
  const { user, accessToken } = useAuth();
  const employeeId = getEmployeeId(user);

  return useQuery({
    queryKey: ["reimbursement", "detail", id, employeeId],
    queryFn: () => getReimbursement(id!, accessToken, employeeId!),
    enabled:
      Number.isSafeInteger(id) &&
      Number(id) > 0 &&
      employeeId != null &&
      Boolean(accessToken),
  });
}

export function useCreateReimbursement() {
  const checkPlan = useRequestPlanCheck("REIMBURSEMENT");
  const { accessToken } = useAuth();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (data: CreateReimbursementRequest) => {
      await checkPlan();
      const saved = await createReimbursement(data, accessToken);
      if (data.items.some((item) => item.receiptUrls?.length || item.attachment)) {
        return verifyReimbursementReceipts(saved, data.items, accessToken);
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["reimbursement", "list"] });
    },
  });
}

export function useUpdateReimbursement() {
  const checkPlan = useRequestPlanCheck("REIMBURSEMENT");
  const { accessToken } = useAuth();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ id, data, verifyReceipts }: {
      id: number;
      data: UpdateReimbursementRequest;
      verifyReceipts: boolean;
    }) => {
      await checkPlan();
      const saved = await updateReimbursement(id, data, accessToken);
      if (verifyReceipts && data.items) {
        return verifyReimbursementReceipts(saved, data.items, accessToken);
      }
    },
    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({ queryKey: ["reimbursement", "list"] });
      queryClient.invalidateQueries({
        queryKey: ["reimbursement", "detail", variables.id],
      });
    },
  });
}

export function useDeleteReimbursement() {
  const checkPlan = useRequestPlanCheck("REIMBURSEMENT");
  const { accessToken } = useAuth();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (id: number) => {
      await checkPlan();
      return deleteReimbursement(id, accessToken);
    },
    onSuccess: (_, id) => {
      queryClient.invalidateQueries({ queryKey: ["reimbursement", "list"] });
      queryClient.removeQueries({ queryKey: ["reimbursement", "detail", id] });
    },
  });
}

export function useApproveReimbursementItem() {
  const { accessToken } = useAuth();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({
      reimbursementId,
      itemId,
      data,
    }: {
      reimbursementId: number;
      itemId: number;
      data: ReimbursementItemDecision;
    }) => approveReimbursementItem(reimbursementId, itemId, data, accessToken),
    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({ queryKey: ["reimbursement", "list"] });
      queryClient.invalidateQueries({
        queryKey: ["reimbursement", "detail", variables.reimbursementId],
      });
    },
  });
}

export function useRejectReimbursementItem() {
  const { accessToken } = useAuth();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({
      reimbursementId,
      itemId,
      data,
    }: {
      reimbursementId: number;
      itemId: number;
      data: ReimbursementItemDecision;
    }) => rejectReimbursementItem(reimbursementId, itemId, data, accessToken),
    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({ queryKey: ["reimbursement", "list"] });
      queryClient.invalidateQueries({
        queryKey: ["reimbursement", "detail", variables.reimbursementId],
      });
    },
  });
}

export function useApproveReimbursement() {
  const { accessToken } = useAuth();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ id, data }: { id: number; data: ReimbursementItemDecision }) =>
      approveReimbursement(id, data, accessToken),
    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({ queryKey: ["reimbursement", "list"] });
      queryClient.invalidateQueries({
        queryKey: ["reimbursement", "detail", variables.id],
      });
    },
  });
}

export function useMarkReimbursementPaid() {
  const { accessToken } = useAuth();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ id, data }: { id: number; data: ReimbursementItemDecision }) =>
      markReimbursementPaid(id, data, accessToken),
    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({ queryKey: ["reimbursement", "list"] });
      queryClient.invalidateQueries({
        queryKey: ["reimbursement", "detail", variables.id],
      });
    },
  });
}
