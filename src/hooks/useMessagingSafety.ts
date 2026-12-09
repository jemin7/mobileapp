import { useMutation, useQuery, useQueryClient, type QueryClient, type QueryKey } from "@tanstack/react-query";
import { Alert } from "react-native";

import {
  getBlockStatus,
  safetyErrorMessage,
  setEmployeeBlocked,
} from "../api/messagingSafety";
import { useAuth } from "../auth/AuthProvider";

export function useMessagingSafety() {
  const { user, accessToken } = useAuth();
  const queryClient = useQueryClient();
  const accountKey = ["messaging-safety", user?.id, user?.employee?.id, user?.companyID] as const;
  const enabled = Boolean(accessToken && user?.employee?.id);

  return { accountKey, accessToken, enabled, queryClient };
}

export function useEmployeeBlockStatus(employeeId: number | null, active: boolean) {
  const { accessToken, accountKey, enabled } = useMessagingSafety();

  return useQuery({
    queryKey: [...accountKey, "block-status", employeeId],
    enabled: enabled && active && employeeId !== null,
    queryFn: ({ signal }) => {
      if (!accessToken || employeeId === null) throw new Error("Missing employee or session.");
      return getBlockStatus(employeeId, accessToken, signal);
    },
    retry: false,
    staleTime: 0,
    refetchOnWindowFocus: true,
  });
}

export async function refreshEmployeeBlockStatus(
  queryClient: QueryClient,
  accountKey: QueryKey,
  employeeId: number,
  token: string,
) {
  const queryKey = [...accountKey, "block-status", employeeId];
  await queryClient.cancelQueries({ queryKey });
  await queryClient.invalidateQueries({ queryKey, refetchType: "none" });
  return queryClient.fetchQuery({
    queryKey,
    queryFn: ({ signal }) => getBlockStatus(employeeId, token, signal),
    staleTime: 0,
    retry: false,
  });
}

export const blockConfirmation =
  "Are you sure you want to block this employee? Direct communication with this employee will be unavailable. Official company notifications will remain unaffected.";
export const unblockConfirmation = "Are you sure you want to unblock this employee?";

export function useChangeEmployeeBlock() {
  const { accessToken, accountKey, enabled, queryClient } = useMessagingSafety();
  const { mutate, isPending } = useMutation({
    mutationKey: [...accountKey, "change-block"],
    networkMode: "always",
    scope: { id: accountKey.join(":") },
    mutationFn: ({ employeeId, blocked }: { employeeId: number; blocked: boolean }) => {
      if (!accessToken) throw new Error("Missing employee session.");
      return setEmployeeBlocked(employeeId, blocked, accessToken);
    },
    onSuccess: async (_, { employeeId }) => {
      await Promise.allSettled([
        accessToken && refreshEmployeeBlockStatus(queryClient, accountKey, employeeId, accessToken),
        queryClient.invalidateQueries({ queryKey: [...accountKey, "blocked-users"] }),
      ]);
    },
    onError: (error) => Alert.alert("Messaging safety", safetyErrorMessage(error)),
  });

  function confirm(employeeId: number, blocked: boolean) {
    if (!enabled || isPending) return;
    const action = blocked ? "Block Employee" : "Unblock Employee";
    Alert.alert(
      action,
      blocked ? blockConfirmation : unblockConfirmation,
      [
        { text: "Cancel", style: "cancel" },
        { text: action, style: blocked ? "destructive" : "default", onPress: () => mutate({ employeeId, blocked }) },
      ],
    );
  }

  return { confirm, apply: mutate, isPending };
}
