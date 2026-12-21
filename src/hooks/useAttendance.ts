import { useInfiniteQuery, useMutation, useQuery, useQueryClient, type InfiniteData } from "@tanstack/react-query";

import { useAuth } from "../auth/AuthProvider";
import { useScreenActive } from "./useScreenActive";

import {
  getAttendanceHistory,
  getAttendancePunches,
  getAttendanceSelfcare,
  getTodayAttendance,
  punchAttendance,
  type AttendanceHistoryItem,
  type AttendancePunchRecord,
  type PunchAttendanceRequest,
} from "../api/attendance";

export function useAttendanceSelfcare() {
  const { accessToken, user } = useAuth();
  const employeeId = user?.employee?.id;

  return useQuery({
    queryKey: ["attendance", "selfcare", employeeId],
    queryFn: ({ signal }) => {
      if (!employeeId || !accessToken) throw new Error("Employee information is unavailable.");
      return getAttendanceSelfcare(employeeId, accessToken, signal);
    },
    enabled: Boolean(employeeId && accessToken),
    staleTime: 30_000,
  });
}

function formatDate(date: Date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");

  return `${year}-${month}-${day}`;
}

function getTodayDate() {
  return formatDate(new Date());
}

function getDateDaysAgo(days: number) {
  const date = new Date();
  date.setDate(date.getDate() - days);

  return formatDate(date);
}

/**
 * Today's attendance.
 */
export function useAttendanceToday() {
  const { accessToken, user } = useAuth();
  const employeeId = user?.employee?.id ?? user?.id ?? null;

  return useQuery({
    queryKey: ["attendance", "today", employeeId],
    queryFn: () => getTodayAttendance(accessToken!),
    enabled: Boolean(accessToken && employeeId),
    staleTime: 30 * 1000,
    retry: 1,
  });
}

/**
 * Attendance history.
 *
 * With no dates, returns the latest five days. One date filters to that day.
 */
function shiftHistoryDate(value: string, days: number) {
  const date = new Date(`${value}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

export function useAttendanceHistory(
  fromDate?: string | null,
  toDate?: string | null,
) {
  const { accessToken, user } = useAuth();
  const active = useScreenActive();
  const employeeId = user?.employee?.id ?? user?.id ?? null;
  const today = getTodayDate();
  const from = fromDate ?? toDate ?? getDateDaysAgo(4);
  const to = toDate ?? fromDate ?? today;

  const pageStart = (pageEnd: string) => {
    const windowStart = shiftHistoryDate(pageEnd, -19);
    return windowStart < from ? from : windowStart;
  };

  const query = useInfiniteQuery<AttendanceHistoryItem[], Error, InfiniteData<AttendanceHistoryItem[]>, readonly unknown[], string>({
    queryKey: ["attendance", "history", "pages", from, to, employeeId],
    initialPageParam: to,
    getNextPageParam: (_lastPage, _pages, pageEnd) =>
      pageStart(pageEnd) > from ? shiftHistoryDate(pageStart(pageEnd), -1) : undefined,
    queryFn: ({ pageParam, signal }) =>
      getAttendanceHistory(pageStart(pageParam), pageParam, accessToken!, {
        signal,
        // Complete overnight shifts at the boundary of adjacent pages.
        fetchThrough: pageParam < to ? shiftHistoryDate(pageParam, 1) : pageParam,
      }),
    enabled: Boolean(active && accessToken && employeeId && from <= to),
    staleTime: to < today ? 5 * 60_000 : 30_000,
    retry: 1,
  });

  const byDate = new Map<string, AttendanceHistoryItem>();
  for (const page of query.data?.pages ?? []) {
    for (const item of page) {
      if (!byDate.has(item.date)) byDate.set(item.date, item);
    }
  }
  return { ...query, data: [...byDate.values()].sort((a, b) => b.date.localeCompare(a.date)) };
}

/**
 * Attendance records for a calendar date range.
 */

export function useAttendanceMonth(from: string, to: string) {
  const { accessToken, user } = useAuth();
  const employeeId = user?.employee?.id ?? user?.id ?? null;

  return useQuery({
    queryKey: ["attendance", "history", from, to, employeeId],
    queryFn: () => getAttendanceHistory(from, to, accessToken!),
    enabled: Boolean(accessToken && employeeId && from && to),
    staleTime: to < getTodayDate() ? 5 * 60_000 : 30_000,
    retry: 1,
  });
}

/**
 * Attendance punch records for a selected calendar date.
 */
export function useAttendancePunches(date: string, enabled = true) {
  const { accessToken, user } = useAuth();
  const employeeId = user?.employee?.id ?? user?.id ?? null;
  return useQuery<AttendancePunchRecord[]>({
    queryKey: ["attendance", "punches", date, employeeId],
    queryFn: () => getAttendancePunches(date, accessToken!),
    enabled: Boolean(accessToken && employeeId && date && enabled),
    staleTime: date < getTodayDate() ? 5 * 60_000 : 30_000,
    retry: 1,
  });
}

/**
 * Check-in / Check-out mutation.
 */

export function usePunchAttendance() {
  const { accessToken } = useAuth();
  const queryClient = useQueryClient();

  return useMutation({
    networkMode: "always",
    mutationFn: (data: PunchAttendanceRequest) => {
      if (!accessToken) {
        throw new Error("Your session has expired. Please log in again.");
      }

      return punchAttendance(data, accessToken);
    },

    onSuccess: async () => {
      try {
        await queryClient.invalidateQueries({
          queryKey: ["attendance", "today"],
        });
      } catch (invalidateError: unknown) {
        console.warn(
          "Could not refresh attendance today after punch:",
          invalidateError,
        );
      }

      void Promise.all([
        queryClient.invalidateQueries({
          queryKey: ["attendance", "history"],
        }),
        queryClient.invalidateQueries({
          queryKey: ["attendance", "punches"],
        }),
      ]).catch((invalidateError: unknown) => {
        console.warn(
          "Could not refresh attendance history after punch:",
          invalidateError,
        );
      });
    },
  });
}
