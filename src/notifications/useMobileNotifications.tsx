import NetInfo from "@react-native-community/netinfo";
import { type InfiniteData, useQueryClient } from "@tanstack/react-query";
import {
  createContext,
  type PropsWithChildren,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { usePathname } from "expo-router";
import { AppState, type AppStateStatus } from "react-native";
import { io, type Socket } from "socket.io-client";

import { hasEmployeeMobileAccess } from "../api/auth";
import {
  getMobileNotificationsSocketConfig,
  renewMobileAccessToken,
} from "../api/client";
import type { CursorPage } from "../api/cursorPage";
import {
  type EmployeeNotification,
  getNotificationPage,
} from "../api/notifications";
import { useAuth } from "../auth/AuthProvider";
import { useCompanySubscription } from "../hooks/useCompanySubscription";
import { useManagerScope } from "../hooks/useManagerScope";
import { notificationTimelineKey } from "../hooks/useNotifications";
import {
  getNotificationIdentityKey,
  getNotificationTimeCacheKey,
  parseNotificationTimestampMs,
} from "../utils/notificationTime";
import {
  doesPathnameMatchNotificationRoute,
  getNotificationRoute,
} from "../utils/notificationVisual";

export type NotificationSocketStatus =
  | "disconnected"
  | "connecting"
  | "connected";

type NotificationsChangedPayload = {
  id?: string | number;
  notificationId?: string | number;
  at?: string;
  kind?: string;
  scope?: string;
};

type MobileNotificationsContextValue = {
  unreadCount: number;
  connectionStatus: NotificationSocketStatus;
  lastEventAt: number | null;
  isNotificationUnread: (item: EmployeeNotification) => boolean;
  markNotificationAsRead: (item: EmployeeNotification) => void;
  markAsRead: () => void;
  setNotificationsScreenOpen: (open: boolean) => void;
};

const MAX_BADGE_COUNT = 999;

const MobileNotificationsContext = createContext<
  MobileNotificationsContextValue | undefined
>(undefined);

function getNotificationKey(item: EmployeeNotification): string {
  return getNotificationIdentityKey(item);
}

function isSelfAttendanceNotification(
  item: EmployeeNotification,
  employeeId?: number,
): boolean {
  if (item.isTeamItem === true) return false;
  const titleLower = item.title.trim().toLowerCase();
  const bodyLower = item.body.trim().toLowerCase();

  if (
    bodyLower.includes("you checked in") ||
    bodyLower.includes("you checked out")
  ) {
    return true;
  }

  const isAttendanceTitle =
    titleLower === "check-in" ||
    titleLower === "check-out" ||
    titleLower === "check in" ||
    titleLower === "check out" ||
    titleLower === "checked in" ||
    titleLower === "checked out";

  const isAttendanceId =
    typeof item.id === "string" &&
    /^(attendance|punch|checkin|checkout)-/i.test(item.id);

  const belongsToSelf =
    item.subjectEmployeeId == null ||
    (employeeId != null && item.subjectEmployeeId === employeeId);

  return (isAttendanceTitle || isAttendanceId) && belongsToSelf;
}

function isSocketAuthError(error: unknown): boolean {
  const message =
    error instanceof Error
      ? error.message
      : typeof error === "string"
        ? error
        : "";
  const data =
    typeof error === "object" && error !== null && "data" in error
      ? JSON.stringify((error as { data?: unknown }).data ?? "")
      : "";
  const combined = `${message} ${data}`.toUpperCase();

  return (
    combined.includes("AUTH_REQUIRED") ||
    combined.includes("UNAUTHORIZED") ||
    combined.includes("INVALID_TOKEN") ||
    combined.includes("TOKEN_EXPIRED") ||
    combined.includes("EXPIRED") ||
    combined.includes("JWT") ||
    combined.includes("401")
  );
}

function extractEventDedupeId(payload: unknown): string | null {
  if (!payload || typeof payload !== "object") return null;
  const record = payload as NotificationsChangedPayload;
  const candidate = record.notificationId ?? record.id;
  if (
    (typeof candidate === "string" && candidate.trim()) ||
    (typeof candidate === "number" && Number.isFinite(candidate))
  ) {
    return `${record.kind ?? "event"}:${String(candidate)}:${record.at ?? ""}`;
  }
  return null;
}

function getFeedItemsFromData(data: unknown): EmployeeNotification[] {
  if (!data || typeof data !== "object" || !("pages" in data)) return [];
  const infinite = data as InfiniteData<CursorPage<EmployeeNotification>>;
  if (!Array.isArray(infinite.pages)) return [];
  return infinite.pages.flatMap((page) =>
    Array.isArray(page.items) ? page.items : [],
  );
}

export function MobileNotificationsProvider({ children }: PropsWithChildren) {
  const queryClient = useQueryClient();
  const { user, accessToken, isAuthenticated, isLoading } = useAuth();
  const { allowsRoute } = useCompanySubscription();

  const employeeSession = hasEmployeeMobileAccess(user);
  const employeeId = employeeSession ? user.employee?.id : undefined;
  const companyId = user?.companyID;
  const userId = user?.id;
  const requiresPasswordChange =
    isAuthenticated && user?.mustChangePassword === true;
  const notificationsAllowed = allowsRoute("notifications");

  const canConnect = Boolean(
    isAuthenticated &&
      employeeSession &&
      !isLoading &&
      !requiresPasswordChange &&
      accessToken &&
      notificationsAllowed &&
      userId,
  );

  const managerScope = useManagerScope(canConnect);
  const isScopeReady = canConnect && !managerScope.isLoading;
  const includeTeamNotifications =
    managerScope.hasReportees || managerScope.canUseTeamAttendance;

  const feedQueryKey = useMemo(
    () => notificationTimelineKey(companyId, userId),
    [companyId, userId],
  );
  const timeCacheKey = useMemo(
    () => getNotificationTimeCacheKey(companyId, userId),
    [companyId, userId],
  );

  const pathname = usePathname();
  const [unreadKeys, setUnreadKeys] = useState<ReadonlySet<string>>(
    () => new Set(),
  );
  const [unreadCount, setUnreadCount] = useState(0);
  const [connectionStatus, setConnectionStatus] =
    useState<NotificationSocketStatus>("disconnected");
  const [lastEventAt, setLastEventAt] = useState<number | null>(null);
  const [appState, setAppState] = useState<AppStateStatus>(
    (AppState.currentState ?? "active") as AppStateStatus,
  );

  const pathnameRef = useRef(pathname);
  pathnameRef.current = pathname;

  const socketRef = useRef<Socket | null>(null);
  const latestTokenRef = useRef<string | null>(accessToken);
  latestTokenRef.current = accessToken;

  const employeeIdRef = useRef<number | undefined>(employeeId);
  employeeIdRef.current = employeeId;

  const includeTeamRef = useRef(includeTeamNotifications);
  includeTeamRef.current = includeTeamNotifications;

  const isScopeReadyRef = useRef(isScopeReady);
  isScopeReadyRef.current = isScopeReady;

  const hasBaselineRef = useRef(false);
  const baselineAtMsRef = useRef(0);
  const seenKeysRef = useRef<Set<string>>(new Set());
  const unreadKeysRef = useRef<Set<string>>(new Set());
  const latestFeedItemsRef = useRef<EmployeeNotification[]>([]);
  const notificationsScreenOpenRef = useRef(false);
  const seenEventIdsRef = useRef<string[]>([]);
  const refreshingTokenRef = useRef<string | null>(null);
  const failedAuthTokenRef = useRef<string | null>(null);

  const syncUnreadState = useCallback(() => {
    const next = new Set(unreadKeysRef.current);
    setUnreadKeys(next);
    setUnreadCount(Math.min(MAX_BADGE_COUNT, next.size));
  }, []);

  const syncFromFeedItems = useCallback(
    (rawItems: EmployeeNotification[]) => {
      if (!isScopeReadyRef.current) return;

      const items = includeTeamRef.current
        ? rawItems
        : rawItems.filter((item) => item.isTeamItem !== true);

      latestFeedItemsRef.current = items;

      const currentKeys = items.map(getNotificationKey);
      const maxItemAtMs = items.reduce(
        (max, item) => Math.max(max, parseNotificationTimestampMs(item.at)),
        0,
      );

      // First feed load of the session establishes the baseline so opening the app
      // never shows a stale "new" badge for already-existing notifications.
      if (!hasBaselineRef.current) {
        hasBaselineRef.current = true;
        baselineAtMsRef.current = maxItemAtMs || Date.now();
        seenKeysRef.current = new Set(currentKeys);
        unreadKeysRef.current = new Set();
        setUnreadKeys(new Set());
        setUnreadCount(0);
        if (__DEV__) {
          console.info("[NOTIFICATIONS_WS] Baseline initialized", {
            count: items.length,
            includeTeam: includeTeamRef.current,
            unreadCount: 0,
          });
        }
        return;
      }

      let changed = false;

      for (const item of items) {
        const key = getNotificationKey(item);
        if (seenKeysRef.current.has(key) || unreadKeysRef.current.has(key)) {
          continue;
        }

        const itemAtMs = parseNotificationTimestampMs(item.at);
        if (itemAtMs <= baselineAtMsRef.current) {
          seenKeysRef.current.add(key);
          continue;
        }

        if (isSelfAttendanceNotification(item, employeeIdRef.current)) {
          seenKeysRef.current.add(key);
          continue;
        }

        if (
          doesPathnameMatchNotificationRoute(
            pathnameRef.current,
            getNotificationRoute(item),
          )
        ) {
          seenKeysRef.current.add(key);
          continue;
        }

        unreadKeysRef.current.add(key);
        changed = true;
      }

      if (changed) {
        syncUnreadState();
      }

      if (__DEV__) {
        console.info("[NOTIFICATIONS_WS] Feed synced", {
          count: items.length,
          unreadCount: Math.min(MAX_BADGE_COUNT, unreadKeysRef.current.size),
        });
      }
    },
    [syncUnreadState],
  );

  const isNotificationUnread = useCallback(
    (item: EmployeeNotification) => unreadKeys.has(getNotificationKey(item)),
    [unreadKeys],
  );

  const markNotificationAsRead = useCallback(
    (item: EmployeeNotification) => {
      const key = getNotificationKey(item);
      seenKeysRef.current.add(key);
      if (unreadKeysRef.current.delete(key)) {
        syncUnreadState();
      }
    },
    [syncUnreadState],
  );

  const markNotificationsForPathname = useCallback(
    (activePathname: string) => {
      if (!activePathname || activePathname === "/") return;
      const items = latestFeedItemsRef.current;
      if (items.length === 0 || unreadKeysRef.current.size === 0) return;

      let changed = false;
      for (const item of items) {
        const key = getNotificationKey(item);
        if (!unreadKeysRef.current.has(key)) continue;

        if (
          doesPathnameMatchNotificationRoute(
            activePathname,
            getNotificationRoute(item),
          )
        ) {
          unreadKeysRef.current.delete(key);
          seenKeysRef.current.add(key);
          changed = true;
        }
      }

      if (changed) {
        syncUnreadState();
      }
    },
    [syncUnreadState],
  );

  const markAsRead = useCallback(() => {
    const items = latestFeedItemsRef.current;
    const maxItemAtMs = items.reduce(
      (max, item) => Math.max(max, parseNotificationTimestampMs(item.at)),
      0,
    );
    baselineAtMsRef.current = Math.max(
      baselineAtMsRef.current,
      maxItemAtMs || Date.now(),
    );
    for (const key of unreadKeysRef.current) {
      seenKeysRef.current.add(key);
    }
    for (const item of items) {
      seenKeysRef.current.add(getNotificationKey(item));
    }
    if (unreadKeysRef.current.size > 0) {
      unreadKeysRef.current.clear();
      setUnreadKeys(new Set());
    }
    setUnreadCount(0);
  }, []);

  const setNotificationsScreenOpen = useCallback((open: boolean) => {
    notificationsScreenOpenRef.current = open;
  }, []);

  useEffect(() => {
    markNotificationsForPathname(pathname);
  }, [markNotificationsForPathname, pathname]);

  // Reset session baseline cleanly when user/account changes or logs out.
  useEffect(() => {
    seenEventIdsRef.current = [];
    hasBaselineRef.current = false;
    baselineAtMsRef.current = 0;
    seenKeysRef.current = new Set();
    unreadKeysRef.current = new Set();
    latestFeedItemsRef.current = [];
    setUnreadKeys(new Set());
    setUnreadCount(0);
  }, [companyId, employeeId, isAuthenticated, userId]);

  useEffect(() => {
    if (!isScopeReady) return;
    const existing = queryClient.getQueryData(feedQueryKey);
    if (existing && !hasBaselineRef.current) {
      syncFromFeedItems(getFeedItemsFromData(existing));
    }

    const targetKey = JSON.stringify(feedQueryKey);
    const unsubscribe = queryClient.getQueryCache().subscribe((event) => {
      if (
        event.type !== "updated" ||
        event.action.type !== "success" ||
        JSON.stringify(event.query.queryKey) !== targetKey
      ) {
        return;
      }
      const items = getFeedItemsFromData(event.query.state.data);
      syncFromFeedItems(items);
    });
    return unsubscribe;
  }, [feedQueryKey, isScopeReady, queryClient, syncFromFeedItems]);

  useEffect(() => {
    const subscription = AppState.addEventListener("change", (nextState) => {
      setAppState(nextState);
    });
    return () => subscription.remove();
  }, []);

  const refreshNotificationQueries = useCallback(() => {
    void queryClient.invalidateQueries({
      queryKey: ["notifications"],
      refetchType: "all",
    });
  }, [queryClient]);

  useEffect(() => {
    const isForeground = appState !== "background";

    if (!canConnect || !isForeground) {
      if (socketRef.current) {
        socketRef.current.removeAllListeners();
        socketRef.current.disconnect();
        socketRef.current = null;
      }
      setConnectionStatus("disconnected");
      return;
    }

    let disposed = false;
    let socketConfig: { serverUrl: string; path: string };

    try {
      socketConfig = getMobileNotificationsSocketConfig();
    } catch {
      setConnectionStatus("disconnected");
      return;
    }

    const socket = io(socketConfig.serverUrl, {
      path: socketConfig.path,
      transports: ["websocket", "polling"],
      reconnection: true,
      reconnectionAttempts: Infinity,
      reconnectionDelay: 2000,
      reconnectionDelayMax: 30000,
      randomizationFactor: 0.3,
      timeout: 15000,
      autoConnect: false,
      auth: (cb) => {
        cb({ token: latestTokenRef.current ?? "" });
      },
      extraHeaders: latestTokenRef.current
        ? { Authorization: `Bearer ${latestTokenRef.current}` }
        : undefined,
    });

    socketRef.current = socket;
    setConnectionStatus("connecting");

    if (__DEV__) {
      socket.onAny((eventName, ...args) => {
        console.info("[NOTIFICATIONS_WS] Event", eventName, args);
      });
    }

    socket.on("connect", () => {
      if (disposed) return;
      if (__DEV__) {
        console.info("[NOTIFICATIONS_WS] Connected", {
          id: socket.id,
          path: socketConfig.path,
          transport: socket.io.engine?.transport?.name,
        });
      }
      setConnectionStatus("connected");
      failedAuthTokenRef.current = null;
      refreshingTokenRef.current = null;
      refreshNotificationQueries();
    });

    socket.on("disconnect", (reason) => {
      if (disposed) return;
      if (__DEV__) {
        console.info("[NOTIFICATIONS_WS] Disconnected", reason);
      }
      setConnectionStatus("disconnected");

      if (reason === "io server disconnect") {
        const currentToken = latestTokenRef.current ?? "";
        if (!currentToken) return;
        if (refreshingTokenRef.current === currentToken) return;

        refreshingTokenRef.current = currentToken;
        void renewMobileAccessToken(currentToken)
          .then((nextToken) => {
            if (disposed) return;
            const tokenToUse = nextToken || currentToken;
            latestTokenRef.current = tokenToUse;
            socket.io.opts.extraHeaders = {
              Authorization: `Bearer ${tokenToUse}`,
            };
            failedAuthTokenRef.current = null;
            if (!socket.connected) {
              setConnectionStatus("connecting");
              socket.connect();
            }
          })
          .catch(() => {
            if (!disposed && !socket.connected) {
              setConnectionStatus("connecting");
              socket.connect();
            }
          })
          .finally(() => {
            if (refreshingTokenRef.current === currentToken) {
              refreshingTokenRef.current = null;
            }
          });
      }
    });

    socket.on("connect_error", (error) => {
      if (disposed) return;
      if (__DEV__) {
        console.warn("[NOTIFICATIONS_WS] Connect error", error?.message);
      }
      setConnectionStatus("disconnected");

      if (!isSocketAuthError(error)) {
        return;
      }

      const failedToken = latestTokenRef.current ?? "";
      if (
        !failedToken ||
        refreshingTokenRef.current === failedToken ||
        failedAuthTokenRef.current === failedToken
      ) {
        return;
      }

      refreshingTokenRef.current = failedToken;
      void renewMobileAccessToken(failedToken)
        .then((nextToken) => {
          if (disposed) return;
          if (nextToken && nextToken !== failedToken) {
            latestTokenRef.current = nextToken;
            socket.io.opts.extraHeaders = {
              Authorization: `Bearer ${nextToken}`,
            };
            failedAuthTokenRef.current = null;
            if (!socket.connected) {
              setConnectionStatus("connecting");
              socket.connect();
            }
          } else {
            failedAuthTokenRef.current = failedToken;
          }
        })
        .catch(() => {
          if (!disposed) {
            failedAuthTokenRef.current = failedToken;
          }
        })
        .finally(() => {
          if (refreshingTokenRef.current === failedToken) {
            refreshingTokenRef.current = null;
          }
        });
    });

    socket.on(
      "notifications:changed",
      (payload?: NotificationsChangedPayload) => {
        if (disposed) return;

        if (__DEV__) {
          console.info(
            "[NOTIFICATIONS_WS] notifications:changed",
            payload ?? null,
          );
        }

        const dedupeId = extractEventDedupeId(payload);
        if (dedupeId && seenEventIdsRef.current.includes(dedupeId)) {
          refreshNotificationQueries();
          return;
        }
        if (dedupeId) {
          seenEventIdsRef.current = [
            ...seenEventIdsRef.current.slice(-99),
            dedupeId,
          ];
        }

        setLastEventAt(Date.now());
        refreshNotificationQueries();

        const token = latestTokenRef.current;
        if (
          token &&
          isScopeReadyRef.current &&
          queryClient.isFetching({ queryKey: feedQueryKey }) === 0
        ) {
          const controller = new AbortController();
          void getNotificationPage(token, null, controller.signal, timeCacheKey)
            .then((page) => {
              if (!disposed) {
                syncFromFeedItems(page.items);
              }
            })
            .catch(() => undefined);
        }
      },
    );

    const netUnsubscribe = NetInfo.addEventListener((state) => {
      if (disposed) return;
      if (state.isConnected === true && !socket.connected) {
        setConnectionStatus("connecting");
        socket.connect();
      }
    });

    socket.connect();

    return () => {
      disposed = true;
      netUnsubscribe();
      socket.removeAllListeners();
      socket.disconnect();
      if (socketRef.current === socket) {
        socketRef.current = null;
      }
      setConnectionStatus("disconnected");
    };
  }, [
    appState,
    canConnect,
    feedQueryKey,
    queryClient,
    refreshNotificationQueries,
    syncFromFeedItems,
    timeCacheKey,
  ]);

  useEffect(() => {
    const socket = socketRef.current;
    if (!socket || !accessToken || !canConnect || appState === "background") {
      return;
    }

    socket.io.opts.extraHeaders = {
      Authorization: `Bearer ${accessToken}`,
    };

    if (
      !socket.connected &&
      failedAuthTokenRef.current !== accessToken &&
      refreshingTokenRef.current !== accessToken
    ) {
      setConnectionStatus("connecting");
      socket.connect();
    }
  }, [accessToken, appState, canConnect]);

  const value = useMemo<MobileNotificationsContextValue>(
    () => ({
      unreadCount,
      connectionStatus,
      lastEventAt,
      isNotificationUnread,
      markNotificationAsRead,
      markAsRead,
      setNotificationsScreenOpen,
    }),
    [
      connectionStatus,
      isNotificationUnread,
      lastEventAt,
      markAsRead,
      markNotificationAsRead,
      setNotificationsScreenOpen,
      unreadCount,
    ],
  );

  return (
    <MobileNotificationsContext.Provider value={value}>
      {children}
    </MobileNotificationsContext.Provider>
  );
}

export function useMobileNotifications(): MobileNotificationsContextValue {
  const context = useContext(MobileNotificationsContext);
  if (!context) {
    throw new Error(
      "useMobileNotifications must be used within MobileNotificationsProvider.",
    );
  }
  return context;
}
