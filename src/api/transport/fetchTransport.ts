import type { RequestDeadline } from "./requestDeadline";

export type FetchTextResult = {
  status: number;
  ok: boolean;
  headers: Headers;
  bodyText: string;
};

function cancelUnreadBody(response: Response) {
  try {
    if (response.body && !response.body.locked && typeof response.body.cancel === "function") {
      void response.body.cancel().catch(() => undefined);
    }
  } catch {
    // Ignore stream cancellation errors in non-standard fetch polyfills.
  }
}

export async function executeFetchText(
  url: string,
  init: RequestInit,
  deadline: RequestDeadline,
): Promise<FetchTextResult> {
  deadline.throwIfAborted();

  let response: Response;
  try {
    response = await deadline.raceWithAbort(
      fetch(url, {
        ...init,
        signal: deadline.signal,
      }),
    );
  } catch (error) {
    deadline.throwIfAborted(error);
    throw error;
  }

  if (deadline.signal.aborted) {
    cancelUnreadBody(response);
    deadline.throwIfAborted();
  }

  let bodyText: string;
  try {
    bodyText = await deadline.raceWithAbort(response.text());
  } catch (error) {
    cancelUnreadBody(response);
    deadline.throwIfAborted(error);
    throw error;
  }

  deadline.throwIfAborted();

  return {
    status: response.status,
    ok: response.ok,
    headers: response.headers,
    bodyText,
  };
}
