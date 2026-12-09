import { ApiError, apiDownloadFile, apiRequest } from "./client";

export type PayslipRecord = {
  id: number;
  employeeID: number;
  monthPeriod: string;
  status: string | null;
  paymentMode: string | null;
  paymentType: string | null;
  paymentDate: string | null;
  paymentRemark: string | null;
  paymentProof: string | null;
  createdAt: string;
  updatedAt: string;
};

export type PayslipPage = {
  items: PayslipRecord[];
  page: number;
  limit: number;
  total: number;
  hasMore: boolean;
};

export async function getPayslipPage(
  token: string | null,
  page: number,
  limit = 10,
  fromMonth?: string,
  toMonth?: string,
): Promise<PayslipPage> {
  if (!token) throw new Error("Please sign in to view your payslips.");

  const monthParams =
    fromMonth && toMonth
      ? `&fromMonth=${encodeURIComponent(fromMonth)}&toMonth=${encodeURIComponent(toMonth)}`
      : "";

  try {
    const result = await apiRequest<PayslipPage | null>(
      `/generate-salary/employee/page?page=${page}&limit=${limit}${monthParams}`,
      { token },
    );
    if (
      !Array.isArray(result?.items) ||
      result.items.some((item) => !Number.isSafeInteger(item?.id) || item.id <= 0)
    ) {
      throw new Error("The server returned an invalid payslip list. Please try again.");
    }

    return result;
  } catch (error) {
    if (error instanceof ApiError && [404, 405].includes(error.status)) {
      throw new ApiError(error.status, "Employee payslips are currently unavailable.");
    }
    throw error;
  }
}

export async function downloadPayslipPdf(
  id: number,
  token: string | null,
): Promise<string> {
  if (!Number.isSafeInteger(id) || id <= 0) {
    throw new Error("Invalid payslip ID.");
  }

  return apiDownloadFile(
    `/generate-salary/${id}/pdf`,
    `EN-Time-HR-Payslip-${id}.pdf`,
    token,
  );
}
