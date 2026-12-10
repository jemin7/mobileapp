import NetInfo from "@react-native-community/netinfo";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useRef, useState, type PropsWithChildren } from "react";
import { ActivityIndicator, AppState, StyleSheet, View } from "react-native";

import { hasEmployeeMobileAccess } from "../api/auth";
import { ApiError, BACKEND_API_URL } from "../api/client";
import {
  POLICY_VERSION_UPDATED_MESSAGE,
  UserPolicyIdentityMismatchError,
  formatUserPolicyError,
  getPolicyVersionSignature,
  getUserPoliciesStatus,
  isPolicyNetworkError,
  resolveEmployeePolicyIdentity,
  submitOutstandingUserPolicies,
} from "../api/userPolicies";
import { UserPolicyModal } from "../components/UserPolicyModal";
import { useTheme } from "../theme/ThemeProvider";
import { useAuth } from "./AuthProvider";

const USER_POLICY_RESUME_REFRESH_INTERVAL_MS = 5 * 60 * 1000;

export function UserPolicyGate({ children }: PropsWithChildren) {
  const { user, isLoading, isAuthenticated, signOut } = useAuth();

  if (isLoading) {
    return null;
  }

  // Complete password changes or non-employee admin flows before checking employee User Policies.
  if (!isAuthenticated || user?.mustChangePassword || !hasEmployeeMobileAccess(user)) {
    return <>{children}</>;
  }

  const identity = resolveEmployeePolicyIdentity(user);
  if (!identity.ok) {
    return (
      <UserPolicyModal
        visible
        policies={[]}
        error={identity.message}
        canAccept={false}
        onExit={() => void signOut()}
        onAccept={async () => undefined}
      />
    );
  }

  const identityKey = `${BACKEND_API_URL}:${user.id}:${identity.actorId}:${identity.companyId}`;

  return (
    <EmployeeUserPolicyGate
      key={identityKey}
      userId={user.id}
      actorId={identity.actorId}
      companyId={identity.companyId}
    >
      {children}
    </EmployeeUserPolicyGate>
  );
}

function EmployeeUserPolicyGate({
  userId,
  actorId,
  companyId,
  children,
}: PropsWithChildren<{
  userId: number;
  actorId: number;
  companyId: number;
}>) {
  const { accessToken, isRestoringAccess, signOut } = useAuth();
  const { colors } = useTheme();
  const queryClient = useQueryClient();

  const [hasPassedInitialGate, setHasPassedInitialGate] = useState(false);
  const [modalError, setModalError] = useState("");
  const [versionResetToken, setVersionResetToken] = useState(0);

  const lastCheckedAtRef = useRef(0);
  const previousModalSignatureRef = useRef<string | null>(null);

  const queryKey = useMemo(
    () => ["user-policies", "status", companyId, actorId, userId] as const,
    [companyId, actorId, userId],
  );

  const statusQuery = useQuery({
    queryKey,
    enabled: Boolean(accessToken),
    queryFn: async ({ signal }) => {
      const response = await getUserPoliciesStatus(
        companyId,
        actorId,
        accessToken!,
        signal,
      );
      lastCheckedAtRef.current = Date.now();
      return response;
    },
    staleTime: USER_POLICY_RESUME_REFRESH_INTERVAL_MS,
    gcTime: 0,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    retry: (count, error) =>
      count < 1 &&
      !(error instanceof UserPolicyIdentityMismatchError) &&
      (!(error instanceof ApiError) || error.status >= 500),
  });

  const policyStatus = statusQuery.data;
  const requiresAcceptance = policyStatus?.requiresAcceptance === true;

  // Keep latest query flags in a ref so AppState/NetInfo listeners never re-subscribe per render.
  const latestStateRef = useRef({
    hasPassedInitialGate,
    isError: statusQuery.isError,
    isFetching: statusQuery.isFetching,
    refetch: statusQuery.refetch,
  });
  latestStateRef.current = {
    hasPassedInitialGate,
    isError: statusQuery.isError,
    isFetching: statusQuery.isFetching,
    refetch: statusQuery.refetch,
  };

  // Unlock app entry once backend confirms no acceptance is required.
  useEffect(() => {
    if (policyStatus && policyStatus.requiresAcceptance === false) {
      setHasPassedInitialGate(true);
      setModalError("");
      previousModalSignatureRef.current = null;
    }
  }, [policyStatus]);

  // If policy versions change while the employee is reviewing the modal, reset checkbox and notify.
  useEffect(() => {
    if (!requiresAcceptance || !policyStatus) {
      return;
    }

    const nextSignature = getPolicyVersionSignature(policyStatus.data);
    if (
      previousModalSignatureRef.current !== null &&
      previousModalSignatureRef.current !== nextSignature
    ) {
      setVersionResetToken((value) => value + 1);
      setModalError(POLICY_VERSION_UPDATED_MESSAGE);
    }
    previousModalSignatureRef.current = nextSignature;
  }, [policyStatus, requiresAcceptance]);

  // Re-check policy status only when returning from background/inactive after the refresh interval.
  useEffect(() => {
    if (!accessToken) return;

    let previousAppState = AppState.currentState;
    const subscription = AppState.addEventListener("change", (nextState) => {
      const wasBackgrounded =
        previousAppState === "background" || previousAppState === "inactive";
      previousAppState = nextState;

      if (!wasBackgrounded || nextState !== "active") {
        return;
      }

      const { isFetching, isError, hasPassedInitialGate: passed, refetch } = latestStateRef.current;
      if (isFetching) return;

      const elapsed = Date.now() - lastCheckedAtRef.current;
      if (
        lastCheckedAtRef.current === 0 ||
        elapsed >= USER_POLICY_RESUME_REFRESH_INTERVAL_MS ||
        (!passed && isError)
      ) {
        void refetch();
      }
    });

    return () => subscription.remove();
  }, [accessToken]);

  // Retry initial blocked gate only on an actual offline -> online transition.
  useEffect(() => {
    if (hasPassedInitialGate || !accessToken) return;

    let wasOffline = false;
    const unsubscribe = NetInfo.addEventListener((state) => {
      if (state.isConnected === false) {
        wasOffline = true;
        return;
      }

      if (state.isConnected === true && wasOffline) {
        wasOffline = false;
        const { isError, isFetching, refetch } = latestStateRef.current;
        if (isError && !isFetching) {
          void refetch();
        }
      }
    });

    return unsubscribe;
  }, [accessToken, hasPassedInitialGate]);

  const offline =
    !accessToken ||
    statusQuery.isPaused ||
    isPolicyNetworkError(statusQuery.error);

  const isInitialPending =
    !hasPassedInitialGate &&
    (isRestoringAccess ||
      (statusQuery.status === "pending" && statusQuery.isFetching && !policyStatus));

  if (isInitialPending) {
    return (
      <View style={[styles.loadingScreen, { backgroundColor: colors.background }]}>
        <ActivityIndicator
          size="large"
          accessibilityLabel="Checking user policies"
          color={colors.primary}
        />
      </View>
    );
  }

  const resolvedError =
    modalError ||
    (statusQuery.error
      ? formatUserPolicyError(statusQuery.error)
      : !accessToken
        ? "Connect to the internet to check your user policies and continue."
        : "");

  const showModal =
    requiresAcceptance ||
    (!hasPassedInitialGate && (!policyStatus || Boolean(resolvedError)));

  async function handleAccept() {
    if (!accessToken || !policyStatus) return;

    setModalError("");
    const result = await submitOutstandingUserPolicies({
      policies: policyStatus.data,
      actorId,
      companyId,
      token: accessToken,
    });

    if (result.latestStatus) {
      queryClient.setQueryData(queryKey, result.latestStatus);
      lastCheckedAtRef.current = Date.now();
    }

    if (result.completed) {
      setModalError("");
      previousModalSignatureRef.current = null;
      setHasPassedInitialGate(true);
      return;
    }

    if (result.versionChanged) {
      setVersionResetToken((value) => value + 1);
    }

    setModalError(result.errorMessage);
  }

  function handleRetry() {
    setModalError("");
    if (accessToken && !statusQuery.isFetching) {
      void statusQuery.refetch();
    }
  }

  return (
    <>
      {hasPassedInitialGate ? children : null}
      <UserPolicyModal
        visible={showModal}
        policies={policyStatus?.data ?? []}
        isLoading={statusQuery.isFetching}
        error={resolvedError}
        canAccept={Boolean(accessToken) && !offline}
        versionResetToken={versionResetToken}
        onRetry={accessToken ? handleRetry : undefined}
        onExit={() => void signOut()}
        onAccept={handleAccept}
      />
    </>
  );
}

const styles = StyleSheet.create({
  loadingScreen: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
  },
});
