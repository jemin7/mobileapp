export class RequestTimeoutError extends Error {
  readonly timeoutMs: number;
  readonly reason?: unknown;

  constructor(timeoutMs: number, reason?: unknown) {
    super("The request timed out. Please try again.");
    this.name = "RequestTimeoutError";
    this.timeoutMs = timeoutMs;
    this.reason = reason;
  }
}

export class RequestCancelledError extends Error {
  readonly reason?: unknown;

  constructor(reason?: unknown) {
    super("The request was cancelled.");
    this.name = "RequestCancelledError";
    this.reason = reason;
  }
}

export function isRequestTimeoutError(error: unknown): error is RequestTimeoutError {
  return error instanceof RequestTimeoutError;
}

export function isRequestCancelledError(error: unknown): error is RequestCancelledError {
  return error instanceof RequestCancelledError;
}
