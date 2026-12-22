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

export async function downloadAsync(uri, fileUri, options) {
  return testMockState.fileSystem.downloadAsync(uri, fileUri, options);
}

export async function deleteAsync(fileUri, options) {
  return testMockState.fileSystem.deleteAsync(fileUri, options);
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
