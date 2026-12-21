import { useInfiniteQuery, useQueryClient, type InfiniteData } from "@tanstack/react-query";
import { useMemo } from "react";
import type { NativeScrollEvent, NativeSyntheticEvent } from "react-native";

import type { CursorPage } from "../api/cursorPage";

export function useCursorList<Item extends { id: number | string }>(
  queryKey: readonly unknown[],
  enabled: boolean,
  fetchPage: (cursor: string | null, signal: AbortSignal) => Promise<CursorPage<Item>>,
  options?: { staleTime?: number; getItemKey?: (item: Item) => string | number },
) {
  const queryClient = useQueryClient();
  const getItemKey = options?.getItemKey;
  const query = useInfiniteQuery<CursorPage<Item>, Error, InfiniteData<CursorPage<Item>, string | null>, readonly unknown[], string | null>({
    queryKey,
    enabled,
    initialPageParam: null,
    staleTime: options?.staleTime,
    queryFn: ({ pageParam, signal }) => fetchPage(pageParam, signal),
    getNextPageParam: (page) => page.nextCursor ?? undefined,
  });

  const data = useMemo(() => {
    if (!query.data) return undefined;
    const unique = new Map<string | number, Item>();
    for (const page of query.data.pages) {
      for (const item of page.items) {
        const key = getItemKey ? getItemKey(item) : item.id;
        if (!unique.has(key)) {
          unique.set(key, item);
        }
      }
    }
    return [...unique.values()];
  }, [getItemKey, query.data]);

  const loadMore = () => {
    if (query.hasNextPage && !query.isFetching) {
      void query.fetchNextPage({ cancelRefetch: false });
    }
  };

  const onListScroll = ({ nativeEvent }: NativeSyntheticEvent<NativeScrollEvent>) => {
    const { contentOffset, contentSize, layoutMeasurement } = nativeEvent;
    if (!query.isFetchNextPageError && contentSize.height - contentOffset.y - layoutMeasurement.height < 160) {
      loadMore();
    }
  };

  const refreshFirstPage = async () => {
    if (!enabled) return;
    const existing = queryClient.getQueryData<InfiniteData<CursorPage<Item>, string | null>>(queryKey);
    if (existing && existing.pages.length > 1) {
      queryClient.setQueryData<InfiniteData<CursorPage<Item>, string | null>>(queryKey, {
        pages: existing.pages.slice(0, 1),
        pageParams: existing.pageParams.slice(0, 1),
      });
    }
    await query.refetch({ cancelRefetch: false });
  };

  return {
    ...query,
    data,
    loadMore,
    onListScroll,
    refreshFirstPage,
  };
}
