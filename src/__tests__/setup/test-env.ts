import { testMockState, resetMockState } from "./mock-state.mjs";
import { __syncCacheDirectory } from "./mocks/expo-file-system-legacy.mjs";
import { configureMobileAuth } from "../../api/client.ts";

export const TEST_BACKEND_API_URL = "https://backend.test.entimehr.invalid";
export const TEST_MOBILE_API_URL = "https://mobile.test.entimehr.invalid";

const originalFetch = globalThis.fetch;

export function getMockState() {
  return testMockState;
}

export function setMockPlatformOS(os: "android" | "ios" | "web" | "windows" | "macos"): void {
  testMockState.platformOS = os;
}

export function setMockCacheDirectory(dir: string | null): void {
  testMockState.fileSystem.cacheDirectory = dir;
  __syncCacheDirectory(dir);
}

export function resetApiTestEnvironment(): void {
  resetMockState();
  __syncCacheDirectory(testMockState.fileSystem.cacheDirectory);
  configureMobileAuth(null);
  process.env.EXPO_PUBLIC_API_BACKEND_URL = TEST_BACKEND_API_URL;
  process.env.EXPO_PUBLIC_API_MOBILE_URL = TEST_MOBILE_API_URL;
  globalThis.fetch = async () => {
    throw new Error("Unexpected unmocked globalThis.fetch call in test.");
  };
}

export function restoreRealFetchReference(): void {
  globalThis.fetch = originalFetch;
}

export interface FetchCallRecord {
  url: string;
  init: RequestInit | undefined;
}

export function installFetchSequence(
  handlers: ((
    url: string,
    init: RequestInit | undefined,
    index: number,
  ) => Promise<Response> | Response)[],
): { calls: FetchCallRecord[] } {
  const calls: FetchCallRecord[] = [];
  globalThis.fetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const url =
      typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
    const callIndex = calls.length;
    calls.push({ url, init });
    const handler = handlers[callIndex];
    if (!handler) {
      throw new Error(`Unexpected fetch call #${callIndex + 1} to ${url}`);
    }
    return handler(url, init, callIndex);
  };
  return { calls };
}

export function jsonResponse(
  body: unknown,
  init: { status?: number; headers?: Record<string, string> } = {},
): Response {
  const status = init.status ?? 200;
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      ...init.headers,
    },
  });
}

export function textResponse(
  body: string,
  init: { status?: number; headers?: Record<string, string> } = {},
): Response {
  const status = init.status ?? 200;
  return new Response(body, {
    status,
    headers: {
      "content-type": "text/plain; charset=utf-8",
      ...init.headers,
    },
  });
}

export function emptyResponse(
  init: { status?: number; headers?: Record<string, string> } = {},
): Response {
  const status = init.status ?? 204;
  return new Response(null, {
    status,
    headers: init.headers,
  });
}

export function createDeferred<T>() {
  let resolve!: (value: T | PromiseLike<T>) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

export async function loadFreshClientModule(
  tag: string,
  envOverrides: {
    EXPO_PUBLIC_API_BACKEND_URL?: string;
    EXPO_PUBLIC_API_MOBILE_URL?: string;
  },
): Promise<typeof import("../../api/client.ts")> {
  const prevBackend = process.env.EXPO_PUBLIC_API_BACKEND_URL;
  const prevMobile = process.env.EXPO_PUBLIC_API_MOBILE_URL;

  try {
    if (envOverrides.EXPO_PUBLIC_API_BACKEND_URL === undefined) {
      delete process.env.EXPO_PUBLIC_API_BACKEND_URL;
    } else {
      process.env.EXPO_PUBLIC_API_BACKEND_URL = envOverrides.EXPO_PUBLIC_API_BACKEND_URL;
    }

    if (envOverrides.EXPO_PUBLIC_API_MOBILE_URL === undefined) {
      delete process.env.EXPO_PUBLIC_API_MOBILE_URL;
    } else {
      process.env.EXPO_PUBLIC_API_MOBILE_URL = envOverrides.EXPO_PUBLIC_API_MOBILE_URL;
    }

    const query = encodeURIComponent(tag);
    const mod: typeof import("../../api/client.ts") = await import(
      `../../api/client.ts?case=${query}`
    );
    return mod;
  } finally {
    if (prevBackend === undefined) {
      delete process.env.EXPO_PUBLIC_API_BACKEND_URL;
    } else {
      process.env.EXPO_PUBLIC_API_BACKEND_URL = prevBackend;
    }
    if (prevMobile === undefined) {
      delete process.env.EXPO_PUBLIC_API_MOBILE_URL;
    } else {
      process.env.EXPO_PUBLIC_API_MOBILE_URL = prevMobile;
    }
  }
}
