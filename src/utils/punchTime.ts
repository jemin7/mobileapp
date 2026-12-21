const INDIA_OFFSET_MS = (5 * 60 + 30) * 60_000;

const SHORT_MONTHS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
] as const;

export type LastPunchSource = {
  latestPunchTime?: string | null;
  checkOutTime?: string | null;
  checkInTime?: string | null;
  outTime?: string | null;
  inTime?: string | null;
};

export function toComparableTimestamp(value?: string | null): number {
  const raw = value?.trim();
  if (!raw) return Number.NEGATIVE_INFINITY;
  const normalized = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}/.test(raw)
    ? `${raw.replace(" ", "T")}Z`
    : raw;
  const parsed = Date.parse(normalized);
  return Number.isNaN(parsed) ? Number.NEGATIVE_INFINITY : parsed;
}

export function resolveLastPunchTimestamp(source: LastPunchSource): string | null {
  const latest = source.latestPunchTime?.trim();
  if (latest) return latest;

  const outCandidate = (source.checkOutTime ?? source.outTime)?.trim() || null;
  const inCandidate = (source.checkInTime ?? source.inTime)?.trim() || null;

  if (outCandidate && inCandidate) {
    return toComparableTimestamp(outCandidate) >= toComparableTimestamp(inCandidate)
      ? outCandidate
      : inCandidate;
  }

  return outCandidate ?? inCandidate ?? null;
}

export function resolveFirstPunchTimestamp(source: LastPunchSource): string | null {
  const inCandidate = (source.checkInTime ?? source.inTime)?.trim() || null;
  const outCandidate = (source.checkOutTime ?? source.outTime)?.trim() || null;

  if (inCandidate && outCandidate) {
    return toComparableTimestamp(inCandidate) <= toComparableTimestamp(outCandidate)
      ? inCandidate
      : outCandidate;
  }

  return inCandidate ?? outCandidate ?? null;
}

function formatClock12Hour(hours24: number, minutes: string): string {
  const period = hours24 >= 12 ? "PM" : "AM";
  const displayHour = hours24 % 12 === 0 ? 12 : hours24 % 12;
  return `${displayHour}:${minutes} ${period}`;
}

function getIndiaTodayKey(nowMs: number): string {
  return new Date(nowMs + INDIA_OFFSET_MS).toISOString().slice(0, 10);
}

/**
 * Formats backend attendance/punch timestamps cleanly for mobile list rows.
 * Matches the app's wall-clock ISO convention (`T09:30:00.000Z` -> `9:30 AM`),
 * and includes a short date prefix when the punch is from an earlier day.
 */
export function formatLastPunchTime(
  value?: string | null,
  nowMs: number = Date.now(),
): string | null {
  const raw = value?.trim();
  if (!raw) return null;

  const dateTimeMatch = raw.match(
    /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})/,
  );
  if (dateTimeMatch) {
    const [, year, monthStr, dayStr, hourStr, minutes] = dateTimeMatch;
    const hours24 = Number(hourStr);
    const monthIndex = Number(monthStr) - 1;
    const day = Number(dayStr);

    if (
      Number.isNaN(hours24) ||
      hours24 < 0 ||
      hours24 > 23 ||
      monthIndex < 0 ||
      monthIndex > 11
    ) {
      return null;
    }

    const timeLabel = formatClock12Hour(hours24, minutes);
    const dateKey = `${year}-${monthStr}-${dayStr}`;
    if (dateKey !== getIndiaTodayKey(nowMs)) {
      return `${day} ${SHORT_MONTHS[monthIndex]} · ${timeLabel}`;
    }

    return timeLabel;
  }

  const timeOnlyMatch = raw.match(/^(\d{1,2}):(\d{2})(?::\d{2})?$/);
  if (timeOnlyMatch) {
    const hours24 = Number(timeOnlyMatch[1]);
    const minutes = timeOnlyMatch[2];
    if (Number.isNaN(hours24) || hours24 < 0 || hours24 > 23) return null;
    return formatClock12Hour(hours24, minutes);
  }

  const parsed = new Date(raw);
  if (Number.isNaN(parsed.getTime())) {
    return raw;
  }

  const hours24 = parsed.getUTCHours();
  const minutes = String(parsed.getUTCMinutes()).padStart(2, "0");
  const timeLabel = formatClock12Hour(hours24, minutes);
  const dateKey = parsed.toISOString().slice(0, 10);

  if (dateKey !== getIndiaTodayKey(nowMs)) {
    const monthLabel = SHORT_MONTHS[parsed.getUTCMonth()];
    return `${parsed.getUTCDate()} ${monthLabel} · ${timeLabel}`;
  }

  return timeLabel;
}
