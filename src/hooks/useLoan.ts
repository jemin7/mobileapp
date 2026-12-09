import { useMutation, useQueryClient } from "@tanstack/react-query";

import { useAuth } from "../auth/AuthProvider";
import { useCursorList } from "./useCursorList";
import { getLoanAdvancePage, createMyLoanAdvance } from "../api/loan";

export function useMyLoanAdvances() {
  const { user, accessToken } = useAuth();
  const employeeId = user?.employee?.id;

  return useCursorList(
    ["loan-advances", "mine", employeeId, "paged"],
    Boolean(employeeId && accessToken),
    (cursor, signal) => {
      if (!employeeId || !accessToken) throw new Error("Please sign in to load requests.");
      return getLoanAdvancePage(employeeId, accessToken, cursor, signal);
    },
  );
}

export function useCreateMyLoanAdvance() {
  const { accessToken, user } = useAuth();
  const employeeId = user?.employee?.id;
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (data: { advanceAmount: string; subject: string; reason: string }) => {
      if (!accessToken || !employeeId) {
        throw new Error("An employee profile is required to submit a loan request.");
      }

      return createMyLoanAdvance(
        {
          ...data,
          manageEmployeeID: employeeId,
        },
        accessToken,
      );
    },

    onSuccess: (_request, _data) =>
      queryClient.invalidateQueries({
        queryKey: ["loan-advances", "mine", employeeId],
      }),
  });
}
