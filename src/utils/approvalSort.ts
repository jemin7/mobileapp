const DATE_ONLY_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;
const SQL_DATETIME_PATTERN = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}/;

export function parseApprovalTimestampMs(value: unknown): number {
  if (typeof value === "number") {
    if (!Number.isFinite(value) || value <= 0) return 0;
    return value < 1e12 ? value * 1000 : value;
  }

  if (typeof value !== "string") return 0;
  const raw = value.trim();
  if (!raw || DATE_ONLY_PATTERN.test(raw)) return 0;

  // Normalize space-separated SQL datetimes (e.g. "2026-12-18 11:45:00") so Hermes parses them reliably.
  const normalized = SQL_DATETIME_PATTERN.test(raw) ? raw.replace(" ", "T") : raw;
  const parsed = Date.parse(normalized);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
}

export function parseApprovalFallbackDateMs(
  value: unknown,
  nowMs: number = Date.now(),
): number {
  if (typeof value !== "string") return 0;
  const raw = value.trim();
  if (!raw) return 0;

  const nowDate = new Date(nowMs);
  const startOfTodayMs = new Date(
    nowDate.getFullYear(),
    nowDate.getMonth(),
    nowDate.getDate(),
    0,
    0,
    0,
    0,
  ).getTime();

  const datePart = raw.slice(0, 10);
  const match = datePart.match(DATE_ONLY_PATTERN);
  if (match && DATE_ONLY_PATTERN.test(raw)) {
    const [, year, month, day] = match;
    const dayStartMs = new Date(
      Number(year),
      Number(month) - 1,
      Number(day),
      0,
      0,
      0,
      0,
    ).getTime();
    if (!Number.isFinite(dayStartMs) || dayStartMs <= 0) return 0;
    if (dayStartMs >= startOfTodayMs) return startOfTodayMs;

    return new Date(
      Number(year),
      Number(month) - 1,
      Number(day),
      23,
      59,
      59,
      999,
    ).getTime();
  }

  const parsed = parseApprovalTimestampMs(raw);
  if (parsed > 0) return Math.min(parsed, nowMs);

  if (match) {
    const [, year, month, day] = match;
    const dayStartMs = new Date(
      Number(year),
      Number(month) - 1,
      Number(day),
      0,
      0,
      0,
      0,
    ).getTime();
    if (Number.isFinite(dayStartMs) && dayStartMs > 0) {
      if (dayStartMs >= startOfTodayMs) return startOfTodayMs;
      return new Date(
        Number(year),
        Number(month) - 1,
        Number(day),
        23,
        59,
        59,
        999,
      ).getTime();
    }
  }

  return 0;
}

type ApprovalTimestampOptions = {
  preferUpdated?: boolean;
  extraTimestampSources?: unknown[];
  fallbackDates?: unknown[];
  nowMs?: number;
};

export function getApprovalSortTimestamp(
  record: Record<string, unknown>,
  options: ApprovalTimestampOptions = {},
): number {
  const {
    preferUpdated = false,
    extraTimestampSources = [],
    fallbackDates = [],
    nowMs = Date.now(),
  } = options;

  const primaryKeys = preferUpdated
    ? [
        "updatedAt",
        "updated_at",
        "createdAt",
        "created_at",
        "requestedAt",
        "submittedAt",
        "appliedAt",
        "createdDate",
      ]
    : [
        "createdAt",
        "created_at",
        "requestedAt",
        "submittedAt",
        "appliedAt",
        "createdDate",
        "updatedAt",
        "updated_at",
      ];

  const sources: Record<string, unknown>[] = [record];
  for (const extra of extraTimestampSources) {
    if (extra && typeof extra === "object") {
      sources.push(extra as Record<string, unknown>);
    }
  }

  for (const source of sources) {
    for (const key of primaryKeys) {
      const value = source[key];
      const exactMs = parseApprovalTimestampMs(value);
      if (exactMs > 0) return exactMs;
    }
  }

  for (const source of sources) {
    for (const key of primaryKeys) {
      const value = source[key];
      const fallbackMs = parseApprovalFallbackDateMs(value, nowMs);
      if (fallbackMs > 0) return fallbackMs;
    }
  }

  for (const candidate of fallbackDates) {
    const fallbackMs = parseApprovalFallbackDateMs(candidate, nowMs);
    if (fallbackMs > 0) return fallbackMs;
  }

  return 0;
}

export function sortApprovalCardsNewestFirst<
  T extends { sortAt: number; id: number },
>(cards: T[]): T[] {
  return [...cards].sort((a, b) => b.sortAt - a.sortAt || b.id - a.id);
}
