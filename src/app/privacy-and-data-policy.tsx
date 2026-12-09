import { useQuery } from "@tanstack/react-query";
import { Stack, useRouter } from "expo-router";

import { canViewAccessAgreement, getActiveMobilePolicies, isAccessAgreementPolicy, isFeatureConsentPolicy } from "../api/mobileAppPolicy";
import { useAuth } from "../auth/AuthProvider";
import { PolicyScreen } from "../auth/MobilePolicyGate";

export default function PrivacyAndDataPolicyScreen() {
  const router = useRouter();
  const { user, accessToken } = useAuth();
  const showAccessAgreement = canViewAccessAgreement(user);
  const documents = useQuery({
    queryKey: ["read-only-active-mobile-policies", user?.id, user?.employee?.id, showAccessAgreement],
    enabled: Boolean(accessToken),
    queryFn: async ({ signal }) => {
      if (!accessToken) throw new Error("Sign in to view agreements.");
      return (await getActiveMobilePolicies(accessToken, signal)).filter((policy) => !isFeatureConsentPolicy(policy) &&
          (showAccessAgreement || !isAccessAgreementPolicy(policy)));
    },
    gcTime: 0,
    refetchOnMount: "always",
    retry: false,
  });

  let message = "No active policy documents are available.";
  if (documents.isFetching) {
    message = "Loading agreements…";
  } else if (documents.isPaused) {
    message = "Connect to the internet to load agreements.";
  } else if (documents.isError) {
    message = "Couldn’t load agreements.";
  }

  return (
    <>
      <Stack.Screen options={{ headerShown: false }} />
      <PolicyScreen
        policies={documents.data ?? []}
        error={message}
        onRetry={documents.isError ? () => void documents.refetch() : undefined}
        onBack={() => {
          if (router.canGoBack()) router.back();
          else router.replace("/(tabs)");
        }}
      />
    </>
  );
}
