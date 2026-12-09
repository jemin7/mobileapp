import { randomUUID } from "expo-crypto";
import * as FileSystem from "expo-file-system/legacy";

import { apiRequest, apiUploadFile, resolveBackendFileUrl } from "./client";
import { readCursorPage } from "./cursorPage";

export type ReimbursementStatus =
  | "Pending"
  | "Approved"
  | "Partially Approved"
  | "Rejected"
  | "Paid";

export type ReimbursementItem = {
  receiptUrls?: string[];
  id: number;
  reimbursementType: string;
  amount: string;
  description: string;
  attachment?: string | null;
  status?: string | null;
};

export type Reimbursement = {
  id: number;
  date: string;
  status: ReimbursementStatus;
  taskProjectID?: number | null;
  totalAmount: string;
  items: ReimbursementItem[];
};

type RawReimbursementItem = {
  receiptUrls?: string | string[] | null;
  id: number;
  reimbursementType?: string | null;
  amount?: string | number | null;
  description?: string | null;
  attachment?: string | null;
  status?: string | null;
};

type RawReimbursement = {
  id: number;
  manageEmployeeID?: number | null;
  date?: string | null;
  status?: string | null;
  taskProjectID?: number | null;
  items?: RawReimbursementItem[] | null;
};

export type CreateReimbursementItem = {
  receiptUrls?: string[];
  reimbursementType: string;
  amount: string;
  description: string;
  attachment?: string | null;
};

export type CreateReimbursementRequest = {
  manageEmployeeID: number;
  taskProjectID?: number | null;
  date: string;
  status?: "Pending";
  items: CreateReimbursementItem[];
};

export type UpdateReimbursementRequest = {
  taskProjectID?: number | null;
  date?: string;
  status?: ReimbursementStatus;
  items?: CreateReimbursementItem[];
};

export type ReimbursementItemDecision = {
  actorRole?: string;
};

function normalizeStatus(value?: string | null): ReimbursementStatus {
  switch (value) {
    case "Approved":
      return "Approved";

    case "Partially Approved":
      return "Partially Approved";

    case "Rejected":
      return "Rejected";

    case "Paid":
      return "Paid";

    default:
      return "Pending";
  }
}

function normalizeAmount(value?: string | number | null) {
  if (value === undefined || value === null || value === "") {
    return "0.00";
  }

  return String(value);
}

export function parseReimbursementReceiptUrls(value?: string | string[] | null): string[] {
  if (typeof value === "string") {
    if (!value.trim()) return [];
    try {
      const parsed: unknown = JSON.parse(value);
      return Array.isArray(parsed)
        ? parsed.filter((url): url is string => typeof url === "string" && Boolean(url.trim()))
        : [];
    } catch {
      return [value.trim()];
    }
  }
  return value?.filter((url) => url.trim()) ?? [];
}

function mapItem(item: RawReimbursementItem): ReimbursementItem {
  const receiptUrls = parseReimbursementReceiptUrls(item.receiptUrls);
  return {
    id: item.id,
    reimbursementType: item.reimbursementType ?? "Other",
    amount: normalizeAmount(item.amount),
    description: item.description ?? "",
    receiptUrls,
    attachment: receiptUrls[0] ?? item.attachment ?? null,
    status: item.status ?? null,
  };
}

function calculateTotal(items: ReimbursementItem[]) {
  return items
    .reduce((total, item) => {
      const amount = Number(item.amount);

      if (!Number.isFinite(amount)) {
        return total;
      }

      return total + amount;
    }, 0)
    .toFixed(2);
}

function mapReimbursement(item: RawReimbursement): Reimbursement {
  const mappedItems = (item.items ?? []).map(mapItem);

  return {
    id: item.id,
    date: item.date ?? "",
    status: normalizeStatus(item.status),
    taskProjectID: item.taskProjectID ?? null,
    totalAmount: calculateTotal(mappedItems),
    items: mappedItems,
  };
}

export async function getReimbursementPage(
  employeeId: number,
  token: string,
  cursor: string | null,
  signal: AbortSignal,
) {
  const params = new URLSearchParams({ scope: "self", limit: "10" });
  if (cursor) params.set("cursor", cursor);
  const response = await apiRequest<unknown>(`/reimbursement/employee/${employeeId}?${params}`, {
    token, signal, cache: "no-store",
  });
  const page = readCursorPage<RawReimbursement>(response);

  return {
    ...page,
    items: page.items.filter((item) => item.manageEmployeeID === employeeId).map(mapReimbursement),
  };
}

export async function getReimbursements(
  employeeId: number,
  token: string | null,
) {
  const response = await apiRequest<RawReimbursement[]>(
    `/reimbursement/employee/${employeeId}`,
    {
      method: "GET",
      token,
    },
  );

  return response
    .filter((item) => item.manageEmployeeID === employeeId)
    .map(mapReimbursement);
}

export async function getTeamReimbursements(
  managerId: number,
  token: string | null,
) {
  const response = await apiRequest<RawReimbursement[]>(
    `/reimbursement/team/${managerId}`,
    {
      method: "GET",
      token,
    },
  );

  return response.map(mapReimbursement);
}

export async function getReimbursement(
  id: number,
  token: string | null,
  employeeId?: number,
) {
  const response = await apiRequest<RawReimbursement>(`/reimbursement/${id}`, {
    method: "GET",
    token,
    cache: "no-store",
  });

  if (employeeId !== undefined && response.manageEmployeeID !== employeeId) {
    throw new Error("This reimbursement does not belong to your employee account.");
  }

  return mapReimbursement(response);
}

export async function verifyReimbursementReceipts(
  saved: Reimbursement,
  requestedItems: CreateReimbursementItem[],
  token: string | null,
): Promise<string | undefined> {
  const receiptKeys = (items: { attachment?: string | null; receiptUrls?: string[] }[]) =>
    items
      .flatMap(({ receiptUrls, attachment }) => receiptUrls?.length ? receiptUrls : attachment ? [attachment] : [])
      .map(resolveBackendFileUrl)
      .filter(Boolean)
      .map((url) => {
        try {
          const parsed = new URL(url);
          const path = parsed.pathname.replace(/^\/backend(?=\/uploads\/)/, "");
          return `${parsed.origin}${path}`;
        } catch {
          return url;
        }
      })
      .sort();

  const expected = receiptKeys(requestedItems);
  const matches = (actual: string[]) =>
    actual.length === expected.length &&
    actual.every((url, index) => url === expected[index]);

  if (expected.length > 0 && matches(receiptKeys(saved.items))) return;

  try {
    const persisted = await getReimbursement(saved.id, token);
    const actual = receiptKeys(persisted.items);
    if (matches(actual)) return;
    if (expected.length > 0 && actual.length === 0) {
      return "The claim was saved, but the server returned no receipt for it. Check the saved claim before submitting again.";
    }
    return "The claim was saved, but the server returned different receipts. Check the saved claim before submitting again.";
  } catch {
    return "The reimbursement was saved, but the app could not reload it to verify the receipts.";
  }
}

export async function uploadReimbursementReceipt(
  file: { uri: string; name: string; mimeType?: string },
  token: string,
) {
  let cachedUri: string | undefined;

  try {
    if (file.uri.startsWith("content://")) {
      if (!FileSystem.cacheDirectory) {
        throw new Error("The app's receipt cache is unavailable.");
      }

      const extension = file.name.match(/\.[a-z0-9]+$/i)?.[0] ?? "";
      cachedUri = `${FileSystem.cacheDirectory}receipt-${randomUUID()}${extension}`;
      await FileSystem.copyAsync({ from: file.uri, to: cachedUri });
    }

    const uploaded = await apiUploadFile<{ url: string }>(
      "/files/upload",
      cachedUri ?? file.uri,
      { token, fileName: file.name, mimeType: file.mimeType },
    );

    if (!uploaded?.url?.startsWith("/uploads/")) {
      throw new Error("The server did not return a receipt URL.");
    }

    return uploaded.url;
  } finally {
    if (cachedUri) {
      await FileSystem.deleteAsync(cachedUri, { idempotent: true }).catch(() => undefined);
    }
  }
}

function serializeReceiptItems(items: CreateReimbursementItem[]) {
  return items.map(({ attachment, receiptUrls, ...item }) => ({
    ...item,
    receiptUrls: JSON.stringify(receiptUrls ?? (attachment ? [attachment] : [])),
  }));
}

export async function createReimbursement(
  data: CreateReimbursementRequest,
  token: string | null,
) {
  const employee = await apiRequest<{
    id: number;
    companyID?: number | null;
    branchesID?: number | null;
    serviceProviderID?: number | null;
  }>(`/manage-emp/${data.manageEmployeeID}`, { token });

  const companyID = employee?.companyID;
  const branchesID = employee?.branchesID;
  if (
    employee?.id !== data.manageEmployeeID ||
    !companyID || !Number.isSafeInteger(companyID) || companyID < 1 ||
    !branchesID || !Number.isSafeInteger(branchesID) || branchesID < 1
  ) {
    throw new Error("Your employee profile needs a company and branch. Ask HR to check your account.");
  }

  const response = await apiRequest<RawReimbursement>("/reimbursement", {
    method: "POST",
    token,
    body: JSON.stringify({
      ...data,
      companyID,
      branchesID,
      serviceProviderID: employee.serviceProviderID ?? undefined,
      items: serializeReceiptItems(data.items),
    }),
  });

  return mapReimbursement(response);
}

export async function updateReimbursement(
  id: number,
  data: UpdateReimbursementRequest,
  token: string | null,
) {
  const response = await apiRequest<RawReimbursement>(`/reimbursement/${id}`, {
    method: "PATCH",
    token,
    body: JSON.stringify({
      ...data,
      items: data.items ? serializeReceiptItems(data.items) : undefined,
    }),
  });

  return mapReimbursement(response);
}

export async function deleteReimbursement(id: number, token: string | null) {
  return apiRequest<unknown>(`/reimbursement/${id}`, {
    method: "DELETE",
    token,
  });
}

export async function approveReimbursementItem(
  reimbursementId: number,
  itemId: number,
  data: ReimbursementItemDecision,
  token: string | null,
) {
  const response = await apiRequest<RawReimbursement>(
    `/reimbursement/${reimbursementId}/items/${itemId}/approve`,
    {
      method: "PATCH",
      token,
      body: JSON.stringify(data),
    },
  );

  return mapReimbursement(response);
}

export async function rejectReimbursementItem(
  reimbursementId: number,
  itemId: number,
  data: ReimbursementItemDecision,
  token: string | null,
) {
  const response = await apiRequest<RawReimbursement>(
    `/reimbursement/${reimbursementId}/items/${itemId}/reject`,
    {
      method: "PATCH",
      token,
      body: JSON.stringify(data),
    },
  );

  return mapReimbursement(response);
}

export async function approveReimbursement(
  id: number,
  data: ReimbursementItemDecision,
  token: string | null,
) {
  const response = await apiRequest<RawReimbursement>(
    `/reimbursement/${id}/approval`,
    {
      method: "PATCH",
      token,
      body: JSON.stringify(data),
    },
  );

  return mapReimbursement(response);
}

export async function markReimbursementPaid(
  id: number,
  data: ReimbursementItemDecision,
  token: string | null,
) {
  const response = await apiRequest<RawReimbursement>(
    `/reimbursement/${id}/payment`,
    {
      method: "PATCH",
      token,
      body: JSON.stringify(data),
    },
  );

  return mapReimbursement(response);
}
