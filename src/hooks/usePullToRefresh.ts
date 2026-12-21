import { useCallback, useEffect, useRef, useState } from "react";

const MIN_REFRESH_ANIMATION_MS = 550;

export function usePullToRefresh(onRefresh: () => Promise<unknown> | void) {
  const [refreshing, setRefreshing] = useState(false);
  const mountedRef = useRef(true);
  const inFlightRef = useRef(false);
  const onRefreshRef = useRef(onRefresh);
  const rafIdRef = useRef<number | null>(null);
  const settleRafOneRef = useRef<number | null>(null);
  const settleRafTwoRef = useRef<number | null>(null);
  const timerIdRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  onRefreshRef.current = onRefresh;

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (rafIdRef.current !== null) {
        cancelAnimationFrame(rafIdRef.current);
        rafIdRef.current = null;
      }
      if (settleRafOneRef.current !== null) {
        cancelAnimationFrame(settleRafOneRef.current);
        settleRafOneRef.current = null;
      }
      if (settleRafTwoRef.current !== null) {
        cancelAnimationFrame(settleRafTwoRef.current);
        settleRafTwoRef.current = null;
      }
      if (timerIdRef.current !== null) {
        clearTimeout(timerIdRef.current);
        timerIdRef.current = null;
      }
    };
  }, []);

  const handleRefresh = useCallback(() => {
    if (inFlightRef.current) return;
    inFlightRef.current = true;
    setRefreshing(true);

    const startedAt = Date.now();

    const complete = () => {
      timerIdRef.current = null;
      if (!mountedRef.current) {
        inFlightRef.current = false;
        return;
      }
      // Let React commit updated query data and any follow-up layout passes
      // before toggling refreshing={false}, so the native exit animation doesn't stutter.
      settleRafOneRef.current = requestAnimationFrame(() => {
        settleRafOneRef.current = null;
        if (!mountedRef.current) {
          inFlightRef.current = false;
          return;
        }
        settleRafTwoRef.current = requestAnimationFrame(() => {
          settleRafTwoRef.current = null;
          inFlightRef.current = false;
          if (mountedRef.current) {
            setRefreshing(false);
          }
        });
      });
    };

    const finish = () => {
      const elapsed = Date.now() - startedAt;
      const remaining = Math.max(0, MIN_REFRESH_ANIMATION_MS - elapsed);

      if (remaining === 0) {
        complete();
      } else {
        timerIdRef.current = setTimeout(complete, remaining);
      }
    };

    // Defer query invalidation/refetch by one frame so the native RefreshControl
    // spring animation starts cleanly without JS-thread contention on release.
    rafIdRef.current = requestAnimationFrame(() => {
      rafIdRef.current = null;
      if (!mountedRef.current) {
        inFlightRef.current = false;
        return;
      }
      Promise.resolve()
        .then(() => onRefreshRef.current())
        .catch(() => {
          // Query hooks surface errors through their own state.
        })
        .finally(finish);
    });
  }, []);

  return {
    refreshing,
    onRefresh: handleRefresh,
  };
}
