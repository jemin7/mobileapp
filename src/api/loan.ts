import { apiRequest } from "./client";
import { readCursorPage } from "./cursorPage";

export type LoanAdvance = {
  id: number;
  manageEmployeeID: number;
  advanceAmount: string | number;
  reason: string;
  status: string;
  previousAdvancesDue?: string | number | null;
  createdAt: string;
};

export async function getLoanAdvancePage(
  employeeId: number,
  token: string,
  cursor: string | null,
  signal: AbortSignal,
) {
  const params = new URLSearchParams({ scope: "self", limit: "10" });
  if (cursor) params.set("cursor", cursor);
  const response = await apiRequest<unknown>(`/salary-advance/employee/${employeeId}?${params}`, {
    token, signal, cache: "no-store",
  });
  const page = readCursorPage<LoanAdvance>(response);

  return {
    ...page,
    items: page.items.filter((item) => item.manageEmployeeID === employeeId),
  };
}

export async function createMyLoanAdvance(
  data: {
    manageEmployeeID: number;
    advanceAmount: string;
    subject: string;
    reason: string;
  },
  token: string,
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

  return apiRequest<LoanAdvance>("/salary-advance", {
    method: "POST",
    token,
    body: JSON.stringify({
      ...data,
      companyID,
      branchesID,
      serviceProviderID: employee.serviceProviderID ?? undefined,
    }),
  });
}
