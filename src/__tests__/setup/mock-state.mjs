import { randomUUID as nodeRandomUUID } from "node:crypto";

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
 * @typedef {Object} MockUploadTask
 * @property {() => Promise<MockUploadResult | undefined | null>} uploadAsync
 * @property {() => Promise<void>} cancelAsync
 */

/**
 * @typedef {Object} MockDownloadResumable
 * @property {string} [fileUri]
 * @property {() => Promise<MockDownloadResult | undefined>} downloadAsync
 * @property {() => Promise<void>} cancelAsync
 */

/**
 * @typedef {Object} MockFileSystemState
 * @property {string | null} cacheDirectory
 * @property {(url: string, fileUri: string, options?: { httpMethod?: string; uploadType?: number; fieldName?: string; mimeType?: string; headers?: Record<string, string> }) => Promise<MockUploadResult>} uploadAsync
 * @property {((url: string, fileUri: string, options?: { httpMethod?: string; uploadType?: number; fieldName?: string; mimeType?: string; headers?: Record<string, string> }) => MockUploadTask) | null} createUploadTask
 * @property {(uri: string, destinationUri: string, options?: { headers?: Record<string, string> }) => Promise<MockDownloadResult>} downloadAsync
 * @property {((uri: string, destinationUri: string, options?: { headers?: Record<string, string> }) => MockDownloadResumable) | null} createDownloadResumable
 * @property {(fileUri: string, options?: { idempotent?: boolean }) => Promise<void>} deleteAsync
 * @property {(options: { from: string; to: string }) => Promise<void>} moveAsync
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
    createUploadTask: null,
    downloadAsync: async () => {
      throw createNotConfiguredError("FileSystem.downloadAsync");
    },
    createDownloadResumable: null,
    deleteAsync: async () => {},
    moveAsync: async () => {},
    getInfoAsync: async () => ({ exists: false }),
    copyAsync: async () => {},
    readAsStringAsync: async () => "",
  },
  crypto: {
    randomUUID: () => nodeRandomUUID(),
  },
};

export function resetMockState() {
  testMockState.platformOS = "android";
  testMockState.fileSystem.cacheDirectory = DEFAULT_CACHE_DIR;
  testMockState.fileSystem.uploadAsync = async () => {
    throw createNotConfiguredError("FileSystem.uploadAsync");
  };
  testMockState.fileSystem.createUploadTask = null;
  testMockState.fileSystem.downloadAsync = async () => {
    throw createNotConfiguredError("FileSystem.downloadAsync");
  };
  testMockState.fileSystem.createDownloadResumable = null;
  testMockState.fileSystem.deleteAsync = async () => {};
  testMockState.fileSystem.moveAsync = async () => {};
  testMockState.fileSystem.getInfoAsync = async () => ({ exists: false });
  testMockState.fileSystem.copyAsync = async () => {};
  testMockState.fileSystem.readAsStringAsync = async () => "";
  testMockState.crypto.randomUUID = () => nodeRandomUUID();
}
