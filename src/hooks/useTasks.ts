import { useEffect } from "react";
import { useInfiniteQuery, useMutation, useQuery, useQueryClient, type InfiniteData } from "@tanstack/react-query";
import {
  createTask,
  getTasks,
  getSiteVisitTaskTags,
  getTaskCustomers,
  getTaskCustomerSites,
  type CreateTaskPayload,
  type TaskListResponse,
  type TaskCustomerOption,
  type TaskCustomerSiteOption,
} from "../api/tasks";
import { useAuth } from "../auth/AuthProvider";
import { useAttendanceSelfcare } from "./useAttendance";
import { useScreenActive } from "./useScreenActive";
import { ApiError } from "../api/client";
import { useCompanySubscription, useRequestPlanCheck } from "./useCompanySubscription";
import { isSiteVisitTaskType } from "../api/tasks";

export function useTaskCreationPermissions(hasReportees: boolean) {
  const { data: selfcare, isLoading } = useAttendanceSelfcare();
  const canCreateInternal = hasReportees && !isLoading && selfcare?.allowCreateTaskOnMobile !== false;
  const { hasModule } = useCompanySubscription();
  const canCreateSiteVisit = hasModule("SITE_VISIT_TASK") && hasReportees && !isLoading &&
    (selfcare?.allowCreateSiteVisitTask ?? selfcare?.allowCreateTaskOnMobile) !== false;

  return { canCreate: canCreateInternal || canCreateSiteVisit, canCreateInternal, canCreateSiteVisit, isLoading };
}

type UseTasksOptions = {
  search?: string;
  status?: string;
  page?: number;
  limit?: number;
  assignedToMe?: boolean;
  enabled?: boolean;
  includeStatusCounts?: boolean;
  loadAllPages?: boolean;
};

export function useTasks(options: UseTasksOptions = {}) {
  const { user, accessToken } = useAuth();
  const isScreenActive = useScreenActive();
  const { hasModule } = useCompanySubscription();
  const showSiteVisits = hasModule("SITE_VISIT_TASK");

  const search = options.search?.trim() ?? "";
  const status = options.status?.trim() ?? "";
  const page = options.page ?? 1;
  const limit = options.limit ?? 50;
  const assignedToMe = options.assignedToMe ?? true;

  const query = useInfiniteQuery<TaskListResponse, Error, InfiniteData<TaskListResponse>, readonly unknown[], number>({
    queryKey: [
      "tasks",
      "list",
      user?.id,
      user?.employee?.id,
      search,
      status,
      page,
      limit,
      assignedToMe,
    ],
    initialPageParam: page,
    getNextPageParam: (lastPage, _pages, lastPageParam) =>
      lastPageParam < lastPage.totalPages ? lastPageParam + 1 : undefined,
    queryFn: ({ pageParam, signal }) => {
      if (!user || !accessToken) {
        throw new Error("Please sign in to load your tasks.");
      }

      return getTasks(
        {
          user,
          search,
          status: status || undefined,
          page: pageParam,
          limit,
          assignedToMe,
        },
        accessToken,
        signal,
      );
    },

    enabled: Boolean(options.enabled !== false && isScreenActive && user && accessToken),

    staleTime: 30 * 1000,

    retry: (failureCount, error) =>
      !(error instanceof ApiError && (error.status === 401 || error.status === 403)) &&
      failureCount < 1,
  });

  const pages = query.data?.pages ?? [];
  const firstPage = pages[0];
  const items = [...new Map(pages.flatMap((page) => page.items.map((item) => [String(item.id), item] as const))).values()]
    .filter((item) => showSiteVisits || !isSiteVisitTaskType(item.taskType));
  const serverStatusCounts = showSiteVisits ? firstPage?.statusCounts : undefined;
  const { fetchNextPage, hasNextPage, isFetching, isFetchNextPageError } = query;
  const shouldCollectStatusCounts = Boolean(
    options.includeStatusCounts && !status && firstPage && !serverStatusCounts,
  );

  const shouldLoadAllPages = options.enabled !== false &&
    (options.loadAllPages || shouldCollectStatusCounts);

  useEffect(() => {
    if (shouldLoadAllPages && isScreenActive && hasNextPage && !isFetching && !isFetchNextPageError) {
      void fetchNextPage({ cancelRefetch: false });
    }
  }, [shouldLoadAllPages, isScreenActive, hasNextPage, isFetching, isFetchNextPageError, fetchNextPage]);

  let statusCounts = serverStatusCounts;
  if (options.includeStatusCounts && !status && firstPage && !hasNextPage) {
    const counts: Record<string, number> = Object.create(null);
    for (const item of items) {
      if (item.status) counts[item.status] = (counts[item.status] ?? 0) + 1;
    }
    statusCounts = counts;
  }

  return {
    ...query,
    data: options.enabled !== false && firstPage ? {
      ...firstPage,
      items,
      total: showSiteVisits ? firstPage.total : items.length,
      statusCounts,
    } : undefined,
  };
}

export function useCreateTask() {
  const checkSiteVisit = useRequestPlanCheck("SITE_VISIT_TASK");
  const checkTask = useRequestPlanCheck("TASK");
  const { user, accessToken } = useAuth();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (data: CreateTaskPayload) => {
      if (!user || !accessToken) {
        throw new Error("Please sign in to create tasks.");
      }

      if (isSiteVisitTaskType(data.taskType)) await checkSiteVisit();
      else await checkTask();
      return createTask(data, user, accessToken);
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({
        queryKey: ["tasks", "list"],
      });
    },
  });
}

export function useSiteVisitTaskTags(enabled: boolean) {
  const { user, accessToken } = useAuth();

  return useQuery({
    queryKey: ["site-visit-task-tags", user?.id, user?.employee?.id, user?.companyID],
    enabled: Boolean(enabled && user && accessToken),
    queryFn: ({ signal }) => {
      if (!user || !accessToken) throw new Error("Please sign in.");
      return getSiteVisitTaskTags(user, accessToken, signal);
    },
    staleTime: 60 * 1000,
  });
}

export function useTaskCustomers() {
  const { user, accessToken } = useAuth();

  return useQuery<TaskCustomerOption[]>({
    queryKey: ["task-customers", user?.id, user?.companyID],
    queryFn: () => {
      if (!user || !accessToken) throw new Error("Please sign in.");
      return getTaskCustomers(user, accessToken);
    },
    enabled: Boolean(user && accessToken),
    staleTime: 5 * 60 * 1000,
    retry: 1,
  });
}

export function useTaskCustomerSites(customerID: number | null) {
  const { user, accessToken } = useAuth();

  return useQuery<TaskCustomerSiteOption[]>({
    queryKey: ["task-customer-sites", customerID, user?.id],
    queryFn: () => {
      if (!user || !accessToken || !customerID) {
        throw new Error("Customer selection is required.");
      }
      return getTaskCustomerSites(customerID, user, accessToken);
    },
    enabled: Boolean(user && accessToken && customerID),
    staleTime: 5 * 60 * 1000,
    retry: 1,
  });
}
