import { useInfiniteQuery, useQuery, useQueryClient, type InfiniteData } from "@tanstack/react-query";

import { useAuth } from "../auth/AuthProvider";
import { getPayslipPage, type PayslipPage } from "../api/payout";

export function useInfinitePayslips(fromMonth?: string, toMonth?: string) {
  const { user, accessToken } = useAuth();
  const employeeId = user?.employee?.id ?? user?.id;

  return useInfiniteQuery({
    queryKey: ["payslips", "validated-pages", employeeId, fromMonth ?? "", toMonth ?? ""],
    initialPageParam: 1,
    queryFn: ({ pageParam }) => getPayslipPage(accessToken, pageParam, 10, fromMonth, toMonth),
    getNextPageParam: (lastPage) =>
      lastPage.hasMore ? lastPage.page + 1 : undefined,
    enabled: Boolean(accessToken && employeeId),
    staleTime: 30_000,
    retry: 1,
  });
}

export function usePayslip(id?: number) {
  const { user, accessToken } = useAuth();
  const employeeId = user?.employee?.id ?? user?.id ?? null;
  const queryClient = useQueryClient();

  return useQuery({
    queryKey: ["payslips", "detail", id, employeeId],
    queryFn: () => {
      const pages = queryClient.getQueriesData<InfiniteData<PayslipPage>>({
        queryKey: ["payslips", "validated-pages", employeeId],
      });

      for (const [, data] of pages) {
        for (const page of data?.pages ?? []) {
          const record = page.items.find((item) => item.id === id && Number(item.employeeID) === employeeId);
          if (record) return record;
        }
      }

      throw new Error("Open this payslip from your Payout list.");
    },
    enabled: Number.isSafeInteger(id) && Number(id) > 0 && Boolean(accessToken && employeeId),
    staleTime: 30_000,
    retry: false,
  });
}
