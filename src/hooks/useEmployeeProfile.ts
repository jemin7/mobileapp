import { useCallback, useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";

import { getEmployeePhotoUri, getEmployeeProfile } from "../api/profile";
import { useAuth } from "../auth/AuthProvider";
import { PERSISTED_QUERY_CACHE_MAX_AGE_MS } from "../queryCachePersister";

export function useEmployeeProfile() {
  const { accessToken, user } = useAuth();

  const employeeId = user?.employee?.id ?? user?.id ?? null;

  const profileQuery = useQuery({
    queryKey: ["employee-profile", employeeId],
    queryFn: () => getEmployeeProfile(accessToken),
    enabled: Boolean(employeeId && accessToken),
    staleTime: 30_000,
    gcTime: PERSISTED_QUERY_CACHE_MAX_AGE_MS,
  });

  return {
    employeeId,
    profile: profileQuery.data ?? null,
    isLoading: profileQuery.isLoading,
    isFetching: profileQuery.isFetching,
    error: profileQuery.error ?? null,
    refetch: profileQuery.refetch,
  };
}

export function useEmployeePhotoUri(photoUrl?: string | null) {
  const resolvedUri = useMemo(() => getEmployeePhotoUri(photoUrl), [photoUrl]);
  const [hasError, setHasError] = useState(false);

  useEffect(() => {
    setHasError(false);
  }, [resolvedUri]);

  const handlePhotoError = useCallback(() => {
    setHasError(true);
  }, []);

  return {
    photoUri: hasError ? null : resolvedUri,
    handlePhotoError,
  };
}
