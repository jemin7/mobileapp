import { RequestCancelledError, RequestTimeoutError } from "./transportErrors";

export const API_TIMEOUT_DEFAULTS = {
  jsonMs: 30_000,
  authMs: 15_000,
  uploadMs: 120_000,
  downloadMs: 120_000,
} as const;

// Maximum 32-bit signed timer delay supported without overflow across JS engines/Node/Hermes (~24.85 days).
export const MAX_TIMEOUT_MS = 2_147_483_647;

function readMonotonicMs(): number {
  if (typeof globalThis.performance?.now === "function") {
    const now = globalThis.performance.now();
    if (Number.isFinite(now)) {
      return now;
    }
  }

  return Date.now();
}

export function validateTimeoutMs(timeoutMs: number | undefined, defaultMs: number): number {
  const resolved = timeoutMs ?? defaultMs;

  if (
    typeof resolved !== "number" ||
    !Number.isFinite(resolved) ||
    !Number.isInteger(resolved) ||
    resolved <= 0 ||
    resolved > MAX_TIMEOUT_MS
  ) {
    throw new RangeError(
      `timeoutMs must be a positive integer between 1 and ${MAX_TIMEOUT_MS} milliseconds.`,
    );
  }

  return resolved;
}

export type RequestDeadline = {
  readonly signal: AbortSignal;
  readonly timeoutMs: number;
  remainingMs: () => number;
  isTimedOut: () => boolean;
  isCancelled: () => boolean;
  throwIfAborted: (cause?: unknown) => void;
  raceWithAbort: <T>(promise: Promise<T>) => Promise<T>;
  dispose: () => void;
};

export function createRequestDeadline(
  timeoutMs: number,
  externalSignal?: AbortSignal,
): RequestDeadline {
  const resolvedTimeoutMs = validateTimeoutMs(timeoutMs, API_TIMEOUT_DEFAULTS.jsonMs);
  const controller = new AbortController();
  const startedAtMs = readMonotonicMs();
  const deadlineAtMs = startedAtMs + resolvedTimeoutMs;

  let timedOut = false;
  let cancelled = false;
  let disposed = false;
  let timerId: ReturnType<typeof setTimeout> | null = null;

  const dispose = () => {
    if (disposed) return;
    disposed = true;

    if (timerId !== null) {
      clearTimeout(timerId);
      timerId = null;
    }

    if (externalSignal) {
      externalSignal.removeEventListener("abort", onExternalAbort);
    }
  };

  function onExternalAbort() {
    if (controller.signal.aborted) return;
    cancelled = true;
    const cancelError = new RequestCancelledError(externalSignal?.reason);
    dispose();
    controller.abort(cancelError);
  }

  const syncElapsedTimeout = () => {
    if (controller.signal.aborted) return;
    if (readMonotonicMs() >= deadlineAtMs) {
      timedOut = true;
      const timeoutError = new RequestTimeoutError(resolvedTimeoutMs);
      dispose();
      controller.abort(timeoutError);
    }
  };

  if (externalSignal?.aborted) {
    cancelled = true;
    disposed = true;
    controller.abort(new RequestCancelledError(externalSignal.reason));
  } else {
    if (externalSignal) {
      externalSignal.addEventListener("abort", onExternalAbort, { once: true });
    }

    timerId = setTimeout(() => {
      timerId = null;
      if (controller.signal.aborted) return;
      timedOut = true;
      const timeoutError = new RequestTimeoutError(resolvedTimeoutMs);
      dispose();
      controller.abort(timeoutError);
    }, resolvedTimeoutMs);
  }

  const getAbortError = (cause?: unknown): Error => {
    if (timedOut) {
      return new RequestTimeoutError(resolvedTimeoutMs, cause);
    }
    if (cancelled) {
      return new RequestCancelledError(externalSignal?.reason ?? cause);
    }
    const reason = controller.signal.reason;
    if (reason instanceof RequestTimeoutError || reason instanceof RequestCancelledError) {
      return reason;
    }
    return new RequestCancelledError(reason ?? cause);
  };

  const throwIfAborted = (cause?: unknown) => {
    syncElapsedTimeout();
    if (controller.signal.aborted) {
      throw getAbortError(cause);
    }
  };

  const raceWithAbort = <T>(promise: Promise<T>): Promise<T> => {
    syncElapsedTimeout();
    if (controller.signal.aborted) {
      void promise.catch(() => undefined);
      return Promise.reject(getAbortError());
    }

    return new Promise<T>((resolve, reject) => {
      let settled = false;

      const cleanup = () => {
        controller.signal.removeEventListener("abort", onAbort);
      };

      const onAbort = () => {
        if (settled) return;
        settled = true;
        cleanup();
        void promise.catch(() => undefined);
        reject(getAbortError());
      };

      controller.signal.addEventListener("abort", onAbort, { once: true });

      promise.then(
        (value) => {
          if (settled) return;
          syncElapsedTimeout();
          if (controller.signal.aborted) {
            settled = true;
            cleanup();
            reject(getAbortError());
            return;
          }
          settled = true;
          cleanup();
          resolve(value);
        },
        (error: unknown) => {
          if (settled) return;
          syncElapsedTimeout();
          settled = true;
          cleanup();
          reject(controller.signal.aborted ? getAbortError(error) : error);
        },
      );
    });
  };

  return {
    signal: controller.signal,
    timeoutMs: resolvedTimeoutMs,
    remainingMs: () => {
      syncElapsedTimeout();
      if (controller.signal.aborted) return 0;
      return Math.min(resolvedTimeoutMs, Math.max(0, deadlineAtMs - readMonotonicMs()));
    },
    isTimedOut: () => {
      syncElapsedTimeout();
      return timedOut;
    },
    isCancelled: () => cancelled,
    throwIfAborted,
    raceWithAbort,
    dispose,
  };
}
