import { ApiError, apiDownloadFile, apiRequest, BACKEND_API_URL } from "./client";
import { downloadPdfToPublicDownloads } from "../../modules/hrms-download-manager/src";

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

export async function getPayslips(
  token: string | null,
): Promise<PayslipRecord[]> {
  if (!token) {
    throw new Error("Please sign in to view your payslips.");
  }

  const records = await apiRequest<PayslipRecord[]>("/generate-salary", {
    method: "GET",
    token,
  });

  if (!Array.isArray(records)) {
    throw new Error("Invalid payslip data received from the server.");
  }

  return records;
}
export async function getPayslipPage(
  token: string | null,
  page: number,
  limit = 10,
  fromMonth?: string,
  toMonth?: string,
  employeeId?: number,
): Promise<PayslipPage> {
  if (!token) {
    throw new Error("Please sign in to view your payslips.");
  }

  const monthParams =
    fromMonth && toMonth
      ? `&fromMonth=${encodeURIComponent(fromMonth)}&toMonth=${encodeURIComponent(toMonth)}`
      : "";

  try {
    return await apiRequest<PayslipPage>(
      `/generate-salary/employee/page?page=${page}&limit=${limit}${monthParams}`,
      { method: "GET", token },
    );
  } catch (error) {
    if (!(error instanceof ApiError) || ![404, 405].includes(error.status) ||
        !Number.isSafeInteger(employeeId) || Number(employeeId) <= 0) {
      throw error;
    }
  }

  const records = (await getPayslips(token))
    .filter((record) => Number(record.employeeID) === employeeId)
    .map((record) => ({ record, month: getPayslipMonthKey(record.monthPeriod) }))
    .filter(({ month }) => !fromMonth || !toMonth ||
      Boolean(month && month >= fromMonth && month <= toMonth))
    .sort((a, b) => b.month.localeCompare(a.month) || b.record.id - a.record.id);

  const start = (page - 1) * limit;
  return {
    items: records.slice(start, start + limit).map(({ record }) => record),
    page,
    limit,
    total: records.length,
    hasMore: start + limit < records.length,
  };
}

function getPayslipMonthKey(period: string): string {
  const yearMonth = /^(\d{4})-(0[1-9]|1[0-2])(?:$|-)/.exec(period.trim());
  if (yearMonth) return `${yearMonth[1]}-${yearMonth[2]}`;

  const timestamp = Date.parse(period);
  if (!Number.isFinite(timestamp)) return "";

  const date = new Date(timestamp);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
}

export async function getPayslipById(
  id: number,
  token: string | null,
): Promise<PayslipRecord> {
  if (!token) {
    throw new Error("Please sign in to view your payslip.");
  }

  if (!Number.isSafeInteger(id) || id <= 0) {
    throw new Error("Invalid payslip ID.");
  }

  return apiRequest<PayslipRecord>(`/generate-salary/${id}`, {
    method: "GET",
    token,
  });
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

export async function startPayslipDownload(
  id: number,
  token: string | null,
): Promise<string> {
  if (!Number.isSafeInteger(id) || id <= 0) {
    throw new Error("Invalid payslip ID.");
  }

  if (!token) {
    throw new Error("Please sign in to download your payslip.");
  }

  if (!BACKEND_API_URL) {
    throw new Error("EXPO_PUBLIC_API_BACKEND_URL is not configured.");
  }

  if (!__DEV__ && !BACKEND_API_URL.toLowerCase().startsWith("https://")) {
    throw new Error("Production payslip downloads require HTTPS.");
  }

  return downloadPdfToPublicDownloads(
    `${BACKEND_API_URL}/generate-salary/${id}/pdf`,
    `EN-Time-HR-Payslip-${id}.pdf`,
    token,
  );
}
