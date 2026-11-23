import { apiRequest } from "./client";

export type LoanAdvance = {
  id: number;
  manageEmployeeID: number;
  advanceAmount: string | number;
  reason: string;
  status: string;
  previousAdvancesDue?: string | number | null;
  createdAt: string;
};

export async function getMyLoanAdvances(employeeId: number, token: string) {
  const requests = await apiRequest<LoanAdvance[]>(
    `/salary-advance/employee/${employeeId}`,
    { method: "GET", token },
  );

  if (!Array.isArray(requests)) {
    throw new Error("The server returned an invalid loan request list.");
  }

  return requests.filter((request) => request.manageEmployeeID === employeeId);
}

export function createMyLoanAdvance(
  data: { advanceAmount: string; reason: string },
  token: string | null,
) {
  return apiRequest<LoanAdvance>("/salary-advance/me", {
    method: "POST",
    token,
    body: JSON.stringify(data),
  });
}
