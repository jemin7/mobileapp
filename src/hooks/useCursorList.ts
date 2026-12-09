import { useInfiniteQuery, useQueryClient, type InfiniteData } from "@tanstack/react-query";
import { useMemo } from "react";
import type { NativeScrollEvent, NativeSyntheticEvent } from "react-native";

import type { CursorPage } from "../api/cursorPage";

export function useCursorList<Item extends { id: number | string }>(
  queryKey: readonly unknown[],
  enabled: boolean,
  fetchPage: (cursor: string | null, signal: AbortSignal) => Promise<CursorPage<Item>>,
) {
  const queryClient = useQueryClient();
  const query = useInfiniteQuery<CursorPage<Item>, Error, InfiniteData<CursorPage<Item>, string | null>, readonly unknown[], string | null>({
    queryKey,
    enabled,
    initialPageParam: null,
    queryFn: ({ pageParam, signal }) => fetchPage(pageParam, signal),
    getNextPageParam: (page) => page.nextCursor ?? undefined,
  });

  const data = useMemo(() => {
    if (!query.data) return undefined;
    return [...new Map(query.data.pages.flatMap((page) => page.items.map((item) => [item.id, item] as const))).values()];
  }, [query.data]);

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

  return {
    ...query,
    data,
    loadMore,
    onListScroll,
    refreshFirstPage: () => queryClient.resetQueries({ queryKey, exact: true }),
  };
}
