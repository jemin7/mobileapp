export const ISSUE_DESCRIPTION_MAX_LENGTH = 1000;
export const FULL_NAME_MAX_LENGTH = 120;
export const PHONE_MAX_LENGTH = 30;

export type DeletionRequestType =
  | "DELETE_ACCOUNT"
  | "DELETE_PERSONAL_DATA"
  | "DELETE_BOTH";

export type DeletionRequestPlatform = "ANDROID" | "IOS";

export type DeletionRequestStatus =
  | "PENDING"
  | "UNDER_REVIEW"
  | "IN_PROGRESS"
  | "COMPLETED"
  | "REJECTED"
  | "CANCELLED";

export type DeletionEmailStatus = "PENDING" | "SENT" | "FAILED" | (string & {});

export interface CreateDeletionRequestDto {
  fullName: string;
  registeredEmail: string;
  organization: string;
  phone?: string;
  deletionRequestType: DeletionRequestType;
  platform: DeletionRequestPlatform;
  issueDescription: string;
}

export interface DeletionRequestRecord {
  id: number;
  requestNumber: string;
  fullName: string;
  registeredEmail: string;
  organization: string;
  phone?: string | null;
  deletionRequestType: DeletionRequestType | (string & {});
  platform: DeletionRequestPlatform | (string & {});
  issueDescription?: string | null;
  status: DeletionRequestStatus | (string & {});
  emailStatus?: DeletionEmailStatus | null;
  createdAt: string;
  updatedAt?: string | null;
  processedAt?: string | null;
  cancelledAt?: string | null;
}

export interface CreateDeletionRequestResponse {
  success: boolean;
  message: string;
  data: DeletionRequestRecord;
}

export interface PaginatedDeletionRequestsResponse {
  items: DeletionRequestRecord[];
  page: number;
  limit: number;
  total: number;
  totalPages: number;
  hasNextPage: boolean;
}

export const DELETION_REQUEST_TYPE_OPTIONS: readonly {
  value: DeletionRequestType;
  label: string;
  description: string;
}[] = [
  {
    value: "DELETE_ACCOUNT",
    label: "Delete Account Only",
    description: "Deactivate and remove your EN-Time HR login account access.",
  },
  {
    value: "DELETE_PERSONAL_DATA",
    label: "Delete Personal Data Only",
    description: "Remove eligible personal profile data while keeping core records.",
  },
  {
    value: "DELETE_BOTH",
    label: "Delete Both Account and Personal Data",
    description: "Request deletion of both your account and personal data.",
  },
] as const;

export class DeletionSubmissionUnconfirmedError extends Error {
  constructor(
    message = "The request took longer than expected to confirm. Please check My Deletion Requests before submitting again.",
  ) {
    super(message);
    this.name = "DeletionSubmissionUnconfirmedError";
  }
}

export class ActiveDeletionRequestExistsError extends Error {
  activeRequest: DeletionRequestRecord;

  constructor(activeRequest: DeletionRequestRecord) {
    super(formatActiveDeletionRequestMessage(activeRequest));
    this.name = "ActiveDeletionRequestExistsError";
    this.activeRequest = activeRequest;
  }
}

export function resolveDeletionPlatform(
  os: string,
): DeletionRequestPlatform | null {
  if (os === "android") return "ANDROID";
  if (os === "ios") return "IOS";
  return null;
}

export type DeletionRequestFormInput = {
  fullName: string;
  registeredEmail: string;
  organization: string;
  phone: string;
  deletionRequestType: DeletionRequestType | null;
  platform: DeletionRequestPlatform | null;
  issueDescription: string;
};

export type DeletionRequestValidationErrors = Partial<
  Record<
    | "fullName"
    | "registeredEmail"
    | "organization"
    | "phone"
    | "deletionRequestType"
    | "platform"
    | "issueDescription",
    string
  >
>;

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE_PATTERN = /^[+]?[\d\s().-]+$/;

export function validateDeletionRequestForm(input: DeletionRequestFormInput): {
  isValid: boolean;
  errors: DeletionRequestValidationErrors;
  dto: CreateDeletionRequestDto | null;
} {
  const errors: DeletionRequestValidationErrors = {};

  const fullName = input.fullName.trim();
  const registeredEmail = input.registeredEmail.trim();
  const organization = input.organization.trim();
  const phone = input.phone.trim();
  const issueDescription = input.issueDescription.trim();

  if (!fullName) {
    errors.fullName = "Full name is required.";
  } else if (fullName.length > FULL_NAME_MAX_LENGTH) {
    errors.fullName = `Full name must be ${FULL_NAME_MAX_LENGTH} characters or fewer.`;
  }

  if (!registeredEmail) {
    errors.registeredEmail =
      "Your verified registered email is unavailable on your profile. Please contact HR support to update your profile email.";
  } else if (!EMAIL_PATTERN.test(registeredEmail)) {
    errors.registeredEmail = "A valid registered email address is required.";
  }

  if (!organization) {
    errors.organization =
      "Your organization name is unavailable on your current session.";
  }

  if (phone) {
    const digitsOnly = phone.replace(/\D/g, "");
    if (
      phone.length > PHONE_MAX_LENGTH ||
      !PHONE_PATTERN.test(phone) ||
      digitsOnly.length < 7 ||
      digitsOnly.length > 15
    ) {
      errors.phone = "Enter a valid phone number or leave this field blank.";
    }
  }

  if (
    input.deletionRequestType !== "DELETE_ACCOUNT" &&
    input.deletionRequestType !== "DELETE_PERSONAL_DATA" &&
    input.deletionRequestType !== "DELETE_BOTH"
  ) {
    errors.deletionRequestType = "Please select a deletion request type.";
  }

  if (input.platform !== "ANDROID" && input.platform !== "IOS") {
    errors.platform = "This device platform is not supported for this request.";
  }

  if (!issueDescription) {
    errors.issueDescription = "Please describe the account or data you wish to remove.";
  } else if (issueDescription.length > ISSUE_DESCRIPTION_MAX_LENGTH) {
    errors.issueDescription = `Description must be ${ISSUE_DESCRIPTION_MAX_LENGTH} characters or fewer.`;
  }

  const isValid = Object.keys(errors).length === 0;
  if (!isValid || !input.deletionRequestType || !input.platform) {
    return { isValid: false, errors, dto: null };
  }

  const dto: CreateDeletionRequestDto = {
    fullName,
    registeredEmail,
    organization,
    deletionRequestType: input.deletionRequestType,
    platform: input.platform,
    issueDescription,
    ...(phone ? { phone } : {}),
  };

  return { isValid: true, errors, dto };
}

export function formatDeletionRequestTypeLabel(type?: string | null): string {
  const match = DELETION_REQUEST_TYPE_OPTIONS.find((item) => item.value === type);
  if (match) return match.label;
  return type?.trim() || "—";
}

export function formatDeletionPlatformLabel(platform?: string | null): string {
  if (platform === "ANDROID") return "Android";
  if (platform === "IOS") return "iOS";
  return platform?.trim() || "—";
}

export function canCancelDeletionRequest(status?: string | null): boolean {
  return status === "PENDING";
}

const TERMINAL_DELETION_STATUSES = new Set([
  "COMPLETED",
  "REJECTED",
  "CANCELLED",
]);

export function isActiveDeletionStatus(status?: string | null): boolean {
  const normalized = status?.trim().toUpperCase();
  if (!normalized) return false;
  return !TERMINAL_DELETION_STATUSES.has(normalized);
}

export function findActiveDeletionRequest(
  records: readonly DeletionRequestRecord[],
): DeletionRequestRecord | null {
  return records.find((record) => isActiveDeletionStatus(record.status)) ?? null;
}

export function formatActiveDeletionRequestMessage(
  request: DeletionRequestRecord,
): string {
  if (request.status === "PENDING") {
    return `You already have a Pending deletion request (${request.requestNumber}). You can submit another request after it is completed, or if you cancel the pending request first.`;
  }

  const label =
    request.status === "UNDER_REVIEW"
      ? "Under Review"
      : request.status === "IN_PROGRESS"
        ? "In Progress"
        : request.status || "in progress";

  return `You already have an active deletion request (${request.requestNumber}) currently ${label}. You cannot submit another request until it is completed.`;
}

export function getDeletionStatusDisplay(
  status: string | null | undefined,
  colors: {
    warning: string;
    warningBackground: string;
    primary: string;
    primaryLight: string;
    success: string;
    successBackground: string;
    danger: string;
    dangerBackground: string;
    textSecondary: string;
    surfaceSecondary: string;
  },
  isDark = false,
): { label: string; textColor: string; backgroundColor: string } {
  const blueText = isDark ? "#60A5FA" : "#2563EB";
  const blueBg = isDark ? "#172554" : "#EFF6FF";

  switch (status) {
    case "PENDING":
      return {
        label: "Pending",
        textColor: colors.warning,
        backgroundColor: colors.warningBackground,
      };
    case "UNDER_REVIEW":
      return {
        label: "Under Review",
        textColor: blueText,
        backgroundColor: blueBg,
      };
    case "IN_PROGRESS":
      return {
        label: "In Progress",
        textColor: blueText,
        backgroundColor: blueBg,
      };
    case "COMPLETED":
      return {
        label: "Completed",
        textColor: colors.success,
        backgroundColor: colors.successBackground,
      };
    case "REJECTED":
      return {
        label: "Rejected",
        textColor: colors.danger,
        backgroundColor: colors.dangerBackground,
      };
    case "CANCELLED":
      return {
        label: "Cancelled",
        textColor: colors.textSecondary,
        backgroundColor: colors.surfaceSecondary,
      };
    default:
      return {
        label: status?.trim() || "Unknown",
        textColor: colors.textSecondary,
        backgroundColor: colors.surfaceSecondary,
      };
  }
}

export function formatDeletionDateTime(value?: string | null): string {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;

  return date.toLocaleString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function sanitizeRecord(raw: unknown): DeletionRequestRecord | null {
  if (!raw || typeof raw !== "object") return null;
  const item = raw as Record<string, unknown>;
  const id = Number(item.id);
  if (!Number.isSafeInteger(id) || id < 1) return null;

  return {
    id,
    requestNumber:
      typeof item.requestNumber === "string" && item.requestNumber.trim()
        ? item.requestNumber.trim()
        : `#${id}`,
    fullName: typeof item.fullName === "string" ? item.fullName : "",
    registeredEmail:
      typeof item.registeredEmail === "string" ? item.registeredEmail : "",
    organization:
      typeof item.organization === "string" ? item.organization : "",
    phone: typeof item.phone === "string" ? item.phone : null,
    deletionRequestType:
      typeof item.deletionRequestType === "string"
        ? item.deletionRequestType
        : "",
    platform: typeof item.platform === "string" ? item.platform : "",
    issueDescription:
      typeof item.issueDescription === "string" ? item.issueDescription : null,
    status: typeof item.status === "string" ? item.status : "PENDING",
    emailStatus:
      typeof item.emailStatus === "string" ? item.emailStatus : null,
    createdAt: typeof item.createdAt === "string" ? item.createdAt : "",
    updatedAt: typeof item.updatedAt === "string" ? item.updatedAt : null,
    processedAt: typeof item.processedAt === "string" ? item.processedAt : null,
    cancelledAt: typeof item.cancelledAt === "string" ? item.cancelledAt : null,
  };
}

export function normalizeSingleDeletionResponse(
  raw: unknown,
): { success: boolean; message: string; data: DeletionRequestRecord } {
  const envelope =
    raw && typeof raw === "object" ? (raw as Record<string, unknown>) : null;
  const payload =
    envelope &&
    "data" in envelope &&
    envelope.data &&
    typeof envelope.data === "object"
      ? envelope.data
      : raw;

  const record = sanitizeRecord(payload);
  if (!record) {
    throw new Error("The server returned an unexpected deletion request response.");
  }

  return {
    success: envelope?.success !== false,
    message:
      typeof envelope?.message === "string" && envelope.message.trim()
        ? envelope.message.trim()
        : "Deletion request processed.",
    data: record,
  };
}

export function normalizePaginatedDeletionResponse(
  raw: unknown,
  requestedPage: number,
  requestedLimit: number,
): PaginatedDeletionRequestsResponse {
  const root =
    raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const dataObj =
    root.data && typeof root.data === "object" && !Array.isArray(root.data)
      ? (root.data as Record<string, unknown>)
      : null;

  const rawItems = Array.isArray(root)
    ? root
    : Array.isArray(root.data)
      ? root.data
      : Array.isArray(root.items)
        ? root.items
        : dataObj && Array.isArray(dataObj.items)
          ? dataObj.items
          : dataObj && Array.isArray(dataObj.requests)
            ? dataObj.requests
            : dataObj && Array.isArray(dataObj.data)
              ? dataObj.data
              : [];

  const items = rawItems
    .map(sanitizeRecord)
    .filter((item): item is DeletionRequestRecord => item !== null);

  const meta =
    (root.meta && typeof root.meta === "object"
      ? (root.meta as Record<string, unknown>)
      : null) ??
    (root.pagination && typeof root.pagination === "object"
      ? (root.pagination as Record<string, unknown>)
      : null) ??
    (dataObj?.meta && typeof dataObj.meta === "object"
      ? (dataObj.meta as Record<string, unknown>)
      : null) ??
    (dataObj?.pagination && typeof dataObj.pagination === "object"
      ? (dataObj.pagination as Record<string, unknown>)
      : null) ??
    dataObj ??
    root;

  const page = Number(meta?.page) > 0 ? Number(meta.page) : requestedPage;
  const limit = Number(meta?.limit) > 0 ? Number(meta.limit) : requestedLimit;
  const total =
    typeof meta?.total === "number" && Number.isFinite(meta.total)
      ? meta.total
      : typeof meta?.totalCount === "number" && Number.isFinite(meta.totalCount)
        ? meta.totalCount
        : items.length;
  const totalPages =
    typeof meta?.totalPages === "number" && meta.totalPages >= 0
      ? meta.totalPages
      : limit > 0
        ? Math.ceil(total / limit)
        : 1;
  const hasNextPage =
    typeof meta?.hasNextPage === "boolean"
      ? meta.hasNextPage
      : page < totalPages;

  return {
    items,
    page,
    limit,
    total,
    totalPages,
    hasNextPage,
  };
}

export function formatDeletionHttpStatusError(
  status: number,
  serverMessage?: string | null,
): string {
  const cleanMessage = serverMessage?.trim() ?? "";

  if (status === 401) {
    return "Your session has expired. Please sign in again and retry.";
  }
  if (status === 403) {
    return cleanMessage || "You are not authorized to access or modify this request.";
  }
  if (status === 404) {
    return cleanMessage || "The requested deletion record could not be found.";
  }
  if (status === 409) {
    return (
      cleanMessage ||
      "This request conflicts with an existing request or its current status no longer allows this action."
    );
  }
  if (status === 400 || status === 422) {
    return cleanMessage || "Please check the entered details and try again.";
  }
  if (status === 429) {
    return "Too many requests were sent in a short time. Please wait a moment and try again.";
  }
  if (status >= 500) {
    return "Our server is temporarily unable to process this request. Please try again shortly.";
  }
  return cleanMessage || "Something went wrong. Please try again.";
}
