import { testMockState } from "../mock-state.mjs";

export const FileSystemUploadType = {
  BINARY_CONTENT: 0,
  MULTIPART: 1,
};

export let cacheDirectory = testMockState.fileSystem.cacheDirectory;

export function __syncCacheDirectory(nextValue) {
  cacheDirectory = nextValue;
}

export async function uploadAsync(url, fileUri, options) {
  return testMockState.fileSystem.uploadAsync(url, fileUri, options);
}

export function createUploadTask(url, fileUri, options) {
  if (testMockState.fileSystem.createUploadTask) {
    return testMockState.fileSystem.createUploadTask(url, fileUri, options);
  }

  let cancelled = false;
  let resolveCancelled;
  const cancelPromise = new Promise((resolve) => {
    resolveCancelled = () => resolve(null);
  });

  return {
    uploadAsync: async () => {
      if (cancelled) return null;
      return Promise.race([
        testMockState.fileSystem.uploadAsync(url, fileUri, options),
        cancelPromise,
      ]);
    },
    cancelAsync: async () => {
      cancelled = true;
      resolveCancelled?.();
    },
  };
}

export async function downloadAsync(uri, fileUri, options) {
  return testMockState.fileSystem.downloadAsync(uri, fileUri, options);
}

export function createDownloadResumable(uri, fileUri, options) {
  if (testMockState.fileSystem.createDownloadResumable) {
    return testMockState.fileSystem.createDownloadResumable(uri, fileUri, options);
  }

  let cancelled = false;
  let resolveCancelled;
  const cancelPromise = new Promise((resolve) => {
    resolveCancelled = () => resolve(undefined);
  });

  return {
    fileUri,
    downloadAsync: async () => {
      if (cancelled) return undefined;
      return Promise.race([
        testMockState.fileSystem.downloadAsync(uri, fileUri, options),
        cancelPromise,
      ]);
    },
    cancelAsync: async () => {
      cancelled = true;
      resolveCancelled?.();
    },
  };
}

export async function deleteAsync(fileUri, options) {
  return testMockState.fileSystem.deleteAsync(fileUri, options);
}

export async function moveAsync(options) {
  return testMockState.fileSystem.moveAsync(options);
}

export async function getInfoAsync(fileUri, options) {
  return testMockState.fileSystem.getInfoAsync(fileUri, options);
}

export async function copyAsync(options) {
  return testMockState.fileSystem.copyAsync(options);
}

export async function readAsStringAsync(fileUri, options) {
  return testMockState.fileSystem.readAsStringAsync(fileUri, options);
}
