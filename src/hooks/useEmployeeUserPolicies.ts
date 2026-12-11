import { useQuery } from "@tanstack/react-query";

import {
  UserPolicyIdentityMismatchError,
  formatUserPolicyError,
  getPublishedGpsAttendancePolicy,
  getUserPoliciesStatus,
  resolveEmployeePolicyIdentity,
  type PolicyDetailItem,
} from "../api/userPolicies";
import { useAuth } from "../auth/AuthProvider";

export function useEmployeeUserPolicies(options?: {
  refetchOnMount?: boolean | "always";
}) {
  const { user, accessToken } = useAuth();
  const identity = resolveEmployeePolicyIdentity(user);
  const actorId = identity.ok ? identity.actorId : null;
  const companyId = identity.ok ? identity.companyId : null;

  const query = useQuery<PolicyDetailItem[]>({
    queryKey: ["privacy-and-user-policy", companyId, actorId, user?.id],
    enabled: Boolean(accessToken && identity.ok && actorId && companyId),
    queryFn: async ({ signal }) => {
      if (!accessToken || !actorId || !companyId) {
        throw new Error("Sign in to view user policies.");
      }

      const [statusResponse, gpsPolicy] = await Promise.all([
        getUserPoliciesStatus(companyId, actorId, accessToken, signal),
        getPublishedGpsAttendancePolicy(companyId, actorId, accessToken, signal).catch(
          (gpsError) => {
            if (
              signal?.aborted ||
              gpsError instanceof UserPolicyIdentityMismatchError
            ) {
              throw gpsError;
            }
            return null;
          },
        ),
      ]);

      return gpsPolicy ? [...statusResponse.data, gpsPolicy] : statusResponse.data;
    },
    staleTime: 0,
    gcTime: 0,
    refetchOnMount: options?.refetchOnMount ?? "always",
    retry: false,
  });

  const policies = query.data ?? [];
  const isInitialLoading = query.isLoading && policies.length === 0;
  const errorMessage = !identity.ok
    ? identity.message
    : !accessToken
      ? "Sign in to view user policies."
      : query.isPaused
        ? "Connect to the internet to load user policies."
        : query.error
          ? formatUserPolicyError(query.error)
          : "";

  return {
    identity,
    accessToken,
    policies,
    isInitialLoading,
    isRefetching: query.isRefetching,
    errorMessage,
    refetch: query.refetch,
  };
}
