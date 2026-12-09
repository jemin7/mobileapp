import { requireOptionalNativeModule } from "expo-modules-core";

type HrmsDownloadManagerNativeModule = {
  saveFile(sourceUri: string, fileName: string, mimeType: string): Promise<void>;
};

const nativeModule =
  requireOptionalNativeModule<HrmsDownloadManagerNativeModule>(
    "HrmsDownloadManager",
  );

export async function saveFileToPublicDownloads(
  sourceUri: string,
  fileName: string,
  mimeType: string,
): Promise<void> {
  if (typeof nativeModule?.saveFile !== "function") {
    throw new Error("Install the latest EN-Time HR build to save files to Downloads.");
  }

  await nativeModule.saveFile(sourceUri, fileName, mimeType);
}
