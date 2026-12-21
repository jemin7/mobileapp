import {
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
  type InfiniteData,
} from "@tanstack/react-query";
import { useMemo } from "react";
import type { NativeScrollEvent, NativeSyntheticEvent } from "react-native";

import {
  cancelDeletionRequest,
  createDeletionRequest,
  getDeletionRequestById,
  getMyDeletionRequests,
  type CreateDeletionRequestDto,
  type DeletionRequestRecord,
  type PaginatedDeletionRequestsResponse,
} from "../api/accountDeletionRequests";
import { useAuth } from "../auth/AuthProvider";

const PAGE_SIZE = 20;

export const deletionRequestKeys = {
  all: ["account-deletion-requests"] as const,
  list: (actorKey: number | string | null) =>
    ["account-deletion-requests", "me", actorKey] as const,
  detail: (id: number | undefined, actorKey: number | string | null) =>
    ["account-deletion-requests", "detail", id, actorKey] as const,
};

function getActorKey(user: ReturnType<typeof useAuth>["user"]) {
  return user?.employee?.id ?? user?.id ?? null;
}

export function usePagedDeletionRequests(enabled = true) {
  const { accessToken, user } = useAuth();
  const actorKey = getActorKey(user);
  const queryClient = useQueryClient();
  const queryKey = deletionRequestKeys.list(actorKey);

  const query = useInfiniteQuery<
    PaginatedDeletionRequestsResponse,
    Error,
    InfiniteData<PaginatedDeletionRequestsResponse, number>,
    readonly unknown[],
    number
  >({
    queryKey,
    enabled: Boolean(enabled && accessToken && actorKey != null),
    initialPageParam: 1,
    staleTime: 30_000,
    retry: 1,
    queryFn: ({ pageParam, signal }) =>
      getMyDeletionRequests(accessToken, pageParam, PAGE_SIZE, signal),
    getNextPageParam: (lastPage) =>
      lastPage.hasNextPage ? lastPage.page + 1 : undefined,
  });

  const items = useMemo(() => {
    if (!query.data) return [] as DeletionRequestRecord[];
    return [
      ...new Map(
        query.data.pages.flatMap((page) =>
          page.items.map((item) => [item.id, item] as const),
        ),
      ).values(),
    ];
  }, [query.data]);

  const loadMore = () => {
    if (query.hasNextPage && !query.isFetching) {
      void query.fetchNextPage({ cancelRefetch: false });
    }
  };

  const onListScroll = ({
    nativeEvent,
  }: NativeSyntheticEvent<NativeScrollEvent>) => {
    const { contentOffset, contentSize, layoutMeasurement } = nativeEvent;
    if (
      !query.isFetchNextPageError &&
      contentSize.height - contentOffset.y - layoutMeasurement.height < 160
    ) {
      loadMore();
    }
  };

  const isEnabled = Boolean(enabled && accessToken && actorKey != null);

  const refreshFirstPage = async () => {
    if (!isEnabled) return;
    const existing = queryClient.getQueryData<
      InfiniteData<PaginatedDeletionRequestsResponse, number>
    >(queryKey);
    if (existing && existing.pages.length > 1) {
      queryClient.setQueryData<
        InfiniteData<PaginatedDeletionRequestsResponse, number>
      >(queryKey, {
        pages: existing.pages.slice(0, 1),
        pageParams: existing.pageParams.slice(0, 1),
      });
    }
    await query.refetch({ cancelRefetch: false });
  };

  return {
    ...query,
    items,
    totalCount: query.data?.pages[0]?.total ?? items.length,
    loadMore,
    onListScroll,
    refreshFirstPage,
  };
}

export function useDeletionRequestDetail(id: number | undefined) {
  const { accessToken, user } = useAuth();
  const actorKey = getActorKey(user);

  return useQuery({
    queryKey: deletionRequestKeys.detail(id, actorKey),
    enabled:
      typeof id === "number" &&
      Number.isSafeInteger(id) &&
      id > 0 &&
      Boolean(accessToken) &&
      actorKey != null,
    staleTime: 15_000,
    retry: 1,
    queryFn: ({ signal }) => getDeletionRequestById(id!, accessToken, signal),
  });
}

export function useCreateDeletionRequest() {
  const { accessToken, user } = useAuth();
  const actorKey = getActorKey(user);
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (payload: CreateDeletionRequestDto) =>
      createDeletionRequest(payload, accessToken),
    retry: false,
    onSuccess: async () => {
      await queryClient.invalidateQueries({
        queryKey: deletionRequestKeys.list(actorKey),
      });
    },
    onError: async () => {
      await queryClient.invalidateQueries({
        queryKey: deletionRequestKeys.list(actorKey),
      });
    },
  });
}

export function useCancelDeletionRequest() {
  const { accessToken, user } = useAuth();
  const actorKey = getActorKey(user);
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (id: number) => cancelDeletionRequest(id, accessToken),
    retry: false,
    onSuccess: async (response) => {
      queryClient.setQueryData(
        deletionRequestKeys.detail(response.data.id, actorKey),
        response.data,
      );
      await queryClient.invalidateQueries({
        queryKey: deletionRequestKeys.list(actorKey),
      });
    },
  });
}
