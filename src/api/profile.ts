import {
  apiRequest,
  apiUploadFile,
  BACKEND_API_URL,
  MOBILE_API_URL,
  resolveBackendFileUrl,
} from "./client";
export type EmployeeProfile = {
  id: number;
  employeeID?: string | null;
  employeePhotoUrl?: string | null;
  employeeFirstName?: string | null;
  employeeLastName?: string | null;
  businessEmail?: string | null;
  personalEmail?: string | null;
  businessPhoneNo?: string | null;
  personalPhoneNo?: string | null;
  branch?: string | null;
  department?: string | null;
  designation?: string | null;
};

export async function getEmployeeProfile(
  token: string | null,
): Promise<EmployeeProfile> {
  const profile = await apiRequest<EmployeeProfile>("/api/mobile/v1/profile/me", {
    method: "GET",
    token,
    cache: "no-store",
  });

  if (__DEV__) {
    console.info(
      "[PROFILE] Loaded profile",
      JSON.stringify({
        id: profile?.id ?? null,
        employeePhotoUrl: profile?.employeePhotoUrl ?? null,
        resolvedPhotoUri: getEmployeePhotoUri(profile?.employeePhotoUrl),
      }),
    );
  }

  return profile;
}

export function getEmployeePhotoUri(photoUrl?: string | null): string | null {
  const trimmed = photoUrl?.trim();
  if (!trimmed) return null;

  if (MOBILE_API_URL && trimmed.startsWith(`${MOBILE_API_URL}/uploads/`)) {
    return BACKEND_API_URL
      ? `${BACKEND_API_URL}${trimmed.slice(MOBILE_API_URL.length)}`
      : null;
  }

  if (/^\/?mobile\/uploads(?:\/|$)/i.test(trimmed)) {
    const normalized = trimmed.replace(/^\/?mobile(?=\/uploads(?:\/|$))/i, "");
    return resolveBackendFileUrl(normalized) || null;
  }

  return resolveBackendFileUrl(trimmed) || null;
}

export async function uploadEmployeeProfilePhoto(
  asset: {
    uri: string;
    fileName?: string | null;
    mimeType?: string;
  },
  token: string | null,
): Promise<string> {
  if (!token) {
    throw new Error("Please sign in to update your profile photo.");
  }

  const extension = asset.fileName?.split(".").pop()?.toLowerCase();

  const mimeType = asset.mimeType?.startsWith("image/")
    ? asset.mimeType
    : extension === "png"
      ? "image/png"
      : extension === "webp"
        ? "image/webp"
        : extension === "heic"
          ? "image/heic"
          : "image/jpeg";

  const updated = await apiUploadFile<{ employeePhotoUrl: string }>(
    "/api/mobile/v1/profile/photo",
    asset.uri,
    {
      token,
      fieldName: "file",
      fileName: asset.fileName ?? undefined,
      mimeType,
    },
  );

  if (!updated.employeePhotoUrl?.startsWith("/uploads/")) {
    throw new Error("The server did not return a valid profile photo URL.");
  }

  return updated.employeePhotoUrl;
}



