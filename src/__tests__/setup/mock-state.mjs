const DEFAULT_CACHE_DIR = "file:///mock-cache/";

function createNotConfiguredError(name) {
  return new Error(`Mock ${name} was called without a test stub configured.`);
}

/**
 * @typedef {Object} MockUploadResult
 * @property {number} status
 * @property {string} body
 * @property {Record<string, string>} headers
 */

/**
 * @typedef {Object} MockDownloadResult
 * @property {string} uri
 * @property {number} status
 * @property {Record<string, string>} headers
 * @property {string | null} [mimeType]
 */

/**
 * @typedef {Object} MockFileSystemState
 * @property {string | null} cacheDirectory
 * @property {(url: string, fileUri: string, options?: { httpMethod?: string; uploadType?: number; fieldName?: string; mimeType?: string; headers?: Record<string, string> }) => Promise<MockUploadResult>} uploadAsync
 * @property {(uri: string, destinationUri: string, options?: { headers?: Record<string, string> }) => Promise<MockDownloadResult>} downloadAsync
 * @property {(fileUri: string, options?: { idempotent?: boolean }) => Promise<void>} deleteAsync
 * @property {(fileUri: string, options?: unknown) => Promise<{ exists: boolean }>} getInfoAsync
 * @property {(options: { from: string; to: string }) => Promise<void>} copyAsync
 * @property {(fileUri: string, options?: unknown) => Promise<string>} readAsStringAsync
 */

/** @type {{ platformOS: string; fileSystem: MockFileSystemState; crypto: { randomUUID: () => string } }} */
export const testMockState = {
  platformOS: "android",
  fileSystem: {
    cacheDirectory: DEFAULT_CACHE_DIR,
    uploadAsync: async () => {
      throw createNotConfiguredError("FileSystem.uploadAsync");
    },
    downloadAsync: async () => {
      throw createNotConfiguredError("FileSystem.downloadAsync");
    },
    deleteAsync: async () => {},
    getInfoAsync: async () => ({ exists: false }),
    copyAsync: async () => {},
    readAsStringAsync: async () => "",
  },
  crypto: {
    randomUUID: () => "00000000-0000-4000-8000-000000000001",
  },
};

export function resetMockState() {
  testMockState.platformOS = "android";
  testMockState.fileSystem.cacheDirectory = DEFAULT_CACHE_DIR;
  testMockState.fileSystem.uploadAsync = async () => {
    throw createNotConfiguredError("FileSystem.uploadAsync");
  };
  testMockState.fileSystem.downloadAsync = async () => {
    throw createNotConfiguredError("FileSystem.downloadAsync");
  };
  testMockState.fileSystem.deleteAsync = async () => {};
  testMockState.fileSystem.getInfoAsync = async () => ({ exists: false });
  testMockState.fileSystem.copyAsync = async () => {};
  testMockState.fileSystem.readAsStringAsync = async () => "";
  testMockState.crypto.randomUUID = () => "00000000-0000-4000-8000-000000000001";
}
