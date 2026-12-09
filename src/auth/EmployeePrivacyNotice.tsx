import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";

import { agreeToMobilePolicy, getFeatureConsent } from "../api/mobileAppPolicy";
import { FeaturePolicyDialog } from "../components/GpsAttendanceDisclosure";
import { useAuth } from "./AuthProvider";

export function EmployeePrivacyNotice({ active }: { active: boolean }) {
  const { user, accessToken } = useAuth();
  const queryClient = useQueryClient();
  const [dismissed, setDismissed] = useState(false);
  const saving = useRef(false);
  const key = ["employee-privacy-notice", user?.companyID, user?.id, user?.employee?.id] as const;

  useEffect(() => {
    if (!active) setDismissed(false);
  }, [active]);

  const notice = useQuery({
    queryKey: key,
    enabled: active && Boolean(accessToken),
    queryFn: ({ signal }) => getFeatureConsent("PRIVACY_NOTICE", accessToken!, signal),
    staleTime: 30_000,
    retry: false,
  });
  const response = useMutation({
    mutationFn: async (id: number) => {
      if (!accessToken) throw new Error("Please sign in again.");
      await agreeToMobilePolicy(id, accessToken);
    },
    onSuccess: () => queryClient.setQueryData(key, null),
  });

  const document = notice.data;
  if (!active || dismissed || !document) return null;

  return (
    <FeaturePolicyDialog
      policy={document}
      title="Employee Data Privacy Notice"
      compact
      icon="shield-checkmark-outline"
      acceptLabel="I Acknowledge"
      busy={response.isPending}
      error={response.error ? "Couldn’t save your acknowledgment. Please try again." : undefined}
      onDecision={(acknowledged) => {
        if (saving.current) return;
        if (!acknowledged) {
          setDismissed(true);
          return;
        }
        saving.current = true;
        void response.mutateAsync(document.id).catch(() => undefined).finally(() => {
          saving.current = false;
        });
      }}
    />
  );
}
