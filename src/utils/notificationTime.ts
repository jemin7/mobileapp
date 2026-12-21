import AsyncStorage from "@react-native-async-storage/async-storage";
import { useEffect, useState } from "react";
import { AppState } from "react-native";

const DEFAULT_TICK_MS = 15_000;
const NOTIFICATION_TIME_CACHE_PREFIX = "hrms_notifications_time_v1_";
const MAX_TIME_CACHE_ENTRIES = 120;
const LIVE_TIMESTAMP_WINDOW_MS = 60_000;

type NotificationTimeEntry = {
  firstSeenAt: string;
  lastServerAt: string;
  signature: string;
  updatedAtMs: number;
};

type NotificationTimeCache = Record<string, NotificationTimeEntry>;

const memoryTimeCaches = new Map<string, NotificationTimeCache>();
const cacheLoadPromises = new Map<string, Promise<NotificationTimeCache>>();

export function getNotificationTimeCacheKey(
  companyId?: number | null,
  userId?: number,
): string | undefined {
  if (!userId) return undefined;
  return `${NOTIFICATION_TIME_CACHE_PREFIX}${companyId ?? 0}_${userId}`;
}

async function loadNotificationTimeCache(
  cacheKey: string,
): Promise<NotificationTimeCache> {
  const cached = memoryTimeCaches.get(cacheKey);
  if (cached) return cached;

  const inflight = cacheLoadPromises.get(cacheKey);
  if (inflight) return inflight;

  const promise = AsyncStorage.getItem(cacheKey)
    .then((raw) => {
      if (!raw) return {};
      try {
        const parsed = JSON.parse(raw) as unknown;
        if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
          return parsed as NotificationTimeCache;
        }
      } catch {
        // Ignore malformed cache and rebuild cleanly.
      }
      return {};
    })
    .catch(() => ({} as NotificationTimeCache))
    .then((loaded) => {
      const existing = memoryTimeCaches.get(cacheKey);
      if (existing) return existing;
      memoryTimeCaches.set(cacheKey, loaded);
      return loaded;
    })
    .finally(() => {
      cacheLoadPromises.delete(cacheKey);
    });

  cacheLoadPromises.set(cacheKey, promise);
  return promise;
}

export function clearNotificationTimeMemoryCache(cacheKey?: string) {
  if (cacheKey) {
    memoryTimeCaches.delete(cacheKey);
    cacheLoadPromises.delete(cacheKey);
  } else {
    memoryTimeCaches.clear();
    cacheLoadPromises.clear();
  }
}

export function getNotificationIdentityKey(item: {
  kind: string;
  id: string | number;
  subjectEmployeeId?: number | null;
}): string {
  return JSON.stringify([item.kind, item.id, item.subjectEmployeeId ?? null]);
}

export async function stabilizeNotificationTimestamps<
  T extends {
    id: string | number;
    kind: string;
    title: string;
    body: string;
    at: string;
    subjectEmployeeId?: number | null;
  },
>(items: T[], cacheKey?: string): Promise<T[]> {
  if (!cacheKey || items.length === 0) return items;

  const cache = await loadNotificationTimeCache(cacheKey);
  const nowMs = Date.now();
  let dirty = false;

  const stabilized = items.map((item) => {
    const key = getNotificationIdentityKey(item);
    const signature = JSON.stringify([item.title.trim(), item.body.trim()]);
    const existing = cache[key];

    if (!existing || existing.signature !== signature) {
      const serverMs = parseNotificationTimestampMs(item.at);
      const anchoredAt =
        serverMs > 0 && Math.abs(nowMs - serverMs) <= LIVE_TIMESTAMP_WINDOW_MS
          ? new Date(Math.min(nowMs, serverMs)).toISOString()
          : item.at;

      cache[key] = {
        firstSeenAt: anchoredAt,
        lastServerAt: item.at,
        signature,
        updatedAtMs: nowMs,
      };
      dirty = true;
      return anchoredAt === item.at ? item : { ...item, at: anchoredAt };
    }

    existing.updatedAtMs = nowMs;

    if (item.at === existing.lastServerAt) {
      return existing.firstSeenAt === item.at
        ? item
        : { ...item, at: existing.firstSeenAt };
    }

    // Server returned a different timestamp for the exact same notification content
    // (synthetic card regenerated on fetch): keep the app-clock first-seen timestamp.
    cache[key] = {
      firstSeenAt: existing.firstSeenAt,
      lastServerAt: item.at,
      signature,
      updatedAtMs: nowMs,
    };
    dirty = true;

    return existing.firstSeenAt === item.at
      ? item
      : { ...item, at: existing.firstSeenAt };
  });

  if (dirty) {
    const entries = Object.entries(cache);
    if (entries.length > MAX_TIME_CACHE_ENTRIES) {
      entries.sort((a, b) => b[1].updatedAtMs - a[1].updatedAtMs);
      const trimmed: NotificationTimeCache = Object.fromEntries(
        entries.slice(0, MAX_TIME_CACHE_ENTRIES),
      );
      memoryTimeCaches.set(cacheKey, trimmed);
      void AsyncStorage.setItem(cacheKey, JSON.stringify(trimmed)).catch(
        () => undefined,
      );
    } else {
      void AsyncStorage.setItem(cacheKey, JSON.stringify(cache)).catch(
        () => undefined,
      );
    }
  }

  return stabilized;
}

export function parseNotificationTimestampMs(value?: string | null): number {
  const raw = value?.trim();
  if (!raw) return 0;

  // Normalize space-separated SQL datetimes (e.g. "2026-12-16 13:05:00") so Hermes parses them reliably.
  const normalized = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}/.test(raw)
    ? raw.replace(" ", "T")
    : raw;

  const parsed = Date.parse(normalized);
  return Number.isNaN(parsed) ? 0 : parsed;
}

export function useRelativeTimeNowMs(
  active = true,
  intervalMs = DEFAULT_TICK_MS,
): number {
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [appActive, setAppActive] = useState(
    () => (AppState.currentState ?? "active") === "active",
  );

  useEffect(() => {
    const subscription = AppState.addEventListener("change", (nextState) => {
      const isForeground = nextState === "active";
      setAppActive(isForeground);
      if (isForeground) {
        setNowMs(Date.now());
      }
    });

    return () => subscription.remove();
  }, []);

  useEffect(() => {
    if (!active || !appActive) return;

    setNowMs(Date.now());
    const id = setInterval(() => {
      setNowMs(Date.now());
    }, intervalMs);

    return () => clearInterval(id);
  }, [active, appActive, intervalMs]);

  return nowMs;
}

export function formatNotificationTimeCompact(
  value: string,
  nowMs: number = Date.now(),
): string {
  const timestampMs = parseNotificationTimestampMs(value);
  if (!timestampMs) return "";

  const date = new Date(timestampMs);
  const minutes = Math.max(0, Math.floor((nowMs - timestampMs) / 60_000));

  if (minutes < 1) return "Now";
  if (minutes < 60) return `${minutes}m`;

  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h`;

  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}d`;

  return date.toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
  });
}

export function formatNotificationTimeVerbose(
  value: string,
  nowMs: number = Date.now(),
): string {
  const timestampMs = parseNotificationTimestampMs(value);
  if (!timestampMs) return "";

  const date = new Date(timestampMs);
  const elapsedMinutes = Math.max(
    0,
    Math.floor((nowMs - timestampMs) / 60_000),
  );

  if (elapsedMinutes < 1) return "Just now";
  if (elapsedMinutes < 60) return `${elapsedMinutes} min ago`;

  const elapsedHours = Math.floor(elapsedMinutes / 60);
  if (elapsedHours < 24) {
    return `${elapsedHours} hr${elapsedHours === 1 ? "" : "s"} ago`;
  }

  const elapsedDays = Math.floor(elapsedHours / 24);
  if (elapsedDays === 1) return "Yesterday";
  if (elapsedDays < 7) return `${elapsedDays} days ago`;

  return date.toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
  });
}
