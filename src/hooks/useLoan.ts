import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { useAuth } from "../auth/AuthProvider";
import { getMyLoanAdvances, createMyLoanAdvance } from "../api/loan";

export function useMyLoanAdvances() {
  const { accessToken, user } = useAuth();
  const employeeId = user?.employee?.id;

  return useQuery({
    queryKey: ["loan-advances", "mine", employeeId],
    queryFn: () => {
      if (!accessToken || !employeeId) {
        throw new Error("An employee profile is required to load loan requests.");
      }

      return getMyLoanAdvances(employeeId, accessToken);
    },
    enabled: Boolean(accessToken && user),
  });
}

export function useCreateMyLoanAdvance() {
  const { accessToken } = useAuth();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (data: { advanceAmount: string; reason: string }) =>
      createMyLoanAdvance(data, accessToken),

    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: ["loan-advances", "mine"],
      });
    },
  });
}
