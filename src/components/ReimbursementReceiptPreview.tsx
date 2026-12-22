import { Ionicons } from "@expo/vector-icons";
import { useQueryClient } from "@tanstack/react-query";
import { randomUUID } from "expo-crypto";
import * as FileSystem from "expo-file-system/legacy";
import * as IntentLauncher from "expo-intent-launcher";
import * as Sharing from "expo-sharing";
import { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Image,
  Linking,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { saveFileToPublicDownloads } from "../../modules/hrms-download-manager/src";
import { apiDownloadWithAuth, resolveBackendFileUrl } from "../api/client";
import { getReimbursement } from "../api/reimbursement";
import { useAuth } from "../auth/AuthProvider";
import { useTheme } from "../theme/ThemeProvider";
import { AppText as Text } from "./InterTypography";

type ReceiptPreviewProps = {
  attachment?: string | null;
  expense?: { claimId: number; itemId: number; employeeId?: number };
  label?: string;
};

export function ReimbursementReceiptLinks({
  receiptUrls,
  attachment,
  expense,
  label = "View receipt",
}: ReceiptPreviewProps & { receiptUrls?: string[] }) {
  const validUrls = receiptUrls?.map((url) => url.trim()).filter(Boolean) ?? [];
  if (!validUrls.length) {
    return attachment?.trim() ? (
      <ReimbursementReceiptPreview attachment={attachment.trim()} expense={expense} label={label} />
    ) : null;
  }

  return validUrls.map((url, index) => (
    <ReimbursementReceiptPreview
      key={`${url}:${index}`}
      attachment={url}
      label={validUrls.length > 1 ? `${label} (${index + 1})` : label}
    />
  ));
}

export default function ReimbursementReceiptPreview({
  attachment,
  expense,
  label = "View receipt",
}: ReceiptPreviewProps) {
  const { accessToken, user } = useAuth();
  const queryClient = useQueryClient();
  const { colors } = useTheme();
  const [action, setAction] = useState<"preview" | "download" | null>(null);
  const [imageUri, setImageUri] = useState<string | null>(null);

  useEffect(() => {
    if (!imageUri) return;
    return () => {
      void FileSystem.deleteAsync(imageUri, { idempotent: true }).catch(() => undefined);
    };
  }, [imageUri]);

  const openReceipt = async (mode: "preview" | "download") => {
    if (action) return;
    setAction(mode);
    let temporaryUri: string | undefined;

    try {
      let receipt = attachment;
      if (!receipt?.trim() && expense) {
        const employeeId = expense.employeeId ?? user?.employee?.id;
        if (!employeeId || !accessToken) throw new Error("Your session is unavailable.");

        const claim = await queryClient.fetchQuery({
          queryKey: ["reimbursement", "detail", expense.claimId, employeeId],
          queryFn: () => getReimbursement(expense.claimId, accessToken, employeeId),
          staleTime: 0,
        });
        receipt = claim.items.find((item) => item.id === expense.itemId)?.attachment;
        if (!receipt?.trim()) {
          Alert.alert("No receipt available", "The server returned no receipt for this expense.");
          return;
        }
      }

      const url = resolveBackendFileUrl(receipt);
      if (!/^https?:\/\//i.test(url)) throw new Error("The receipt URL is unavailable.");

      if (Platform.OS === "web") {
        await Linking.openURL(url);
        return;
      }

      const cache = FileSystem.cacheDirectory;
      if (!cache) throw new Error("Temporary file storage is unavailable.");

      const extension = new URL(url).pathname.match(/\.[a-z0-9]+$/i)?.[0]?.toLowerCase() ?? "";
      const candidateUri = `${cache}receipt-preview-${randomUUID()}${extension}`;
      const result = await apiDownloadWithAuth(url, candidateUri, accessToken);
      temporaryUri = result.uri;
      if (result.status < 200 || result.status >= 300) {
        throw new Error(`Receipt download failed (HTTP ${result.status}).`);
      }

      const mimeType = result.mimeType?.split(";")[0]?.trim().toLowerCase();
      if (mode === "download") {
        if (Platform.OS === "android" && Number(Platform.Version) >= 29) {
          const filename = `reimbursement-receipt-${randomUUID().slice(0, 8)}${extension}`;
          await saveFileToPublicDownloads(
            result.uri,
            filename,
            extension === ".pdf" ? "application/pdf" : mimeType || "application/octet-stream",
          );
          Alert.alert("Receipt saved", "You can find it in Downloads.");
        } else {
          if (!(await Sharing.isAvailableAsync())) throw new Error("Saving files is unavailable on this device.");
          await Sharing.shareAsync(result.uri, { mimeType, dialogTitle: "Save receipt" });
        }
        return;
      }

      if (mimeType?.startsWith("image/") || /^(\.jpe?g|\.png|\.gif|\.webp|\.heic|\.heif)$/.test(extension)) {
        setImageUri(result.uri);
        temporaryUri = undefined;
      } else if (Platform.OS === "android") {
        await IntentLauncher.startActivityAsync("android.intent.action.VIEW", {
          data: await FileSystem.getContentUriAsync(result.uri),
          type: extension === ".pdf" ? "application/pdf" : mimeType || "application/octet-stream",
          flags: 1,
        });
      } else {
        if (!(await Sharing.isAvailableAsync())) {
          throw new Error("No receipt viewer is available on this device.");
        }
        await Sharing.shareAsync(result.uri, { mimeType, dialogTitle: "Open receipt" });
      }
    } catch (error) {
      Alert.alert(
        mode === "download" ? "Unable to download receipt" : "Unable to open receipt",
        error instanceof Error ? error.message : "Please try again.",
      );
    } finally {
      if (temporaryUri) {
        await FileSystem.deleteAsync(temporaryUri, { idempotent: true }).catch(() => undefined);
      }
      setAction(null);
    }
  };

  return (
    <>
      <View style={styles.actions}>
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ busy: action === "preview", disabled: action !== null }}
          disabled={action !== null}
          onPress={() => void openReceipt("preview")}
          style={styles.button}
        >
          {action === "preview" ? (
            <ActivityIndicator size="small" color={colors.primary} />
          ) : (
            <Ionicons name="eye-outline" size={19} color={colors.primary} />
          )}
          <Text style={[styles.label, { color: colors.primary }]}>{label}</Text>
        </Pressable>
        {Platform.OS !== "web" && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Download ${label.replace(/^View /i, "").toLowerCase()}`}
            accessibilityState={{ busy: action === "download", disabled: action !== null }}
            disabled={action !== null}
            onPress={() => void openReceipt("download")}
            style={styles.button}
          >
            {action === "download" ? (
              <ActivityIndicator size="small" color={colors.primary} />
            ) : (
              <Ionicons name="download-outline" size={19} color={colors.primary} />
            )}
            <Text style={[styles.label, { color: colors.primary }]}>Download</Text>
          </Pressable>
        )}
      </View>

      {imageUri ? (
        <Modal visible animationType="fade" onRequestClose={() => setImageUri(null)}>
          <SafeAreaView style={[styles.preview, { backgroundColor: colors.dialogSurface }]}>
            <View style={styles.header}>
              <Text style={[styles.label, { color: colors.textPrimary }]}>Receipt preview</Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Close receipt preview"
                hitSlop={10}
                onPress={() => setImageUri(null)}
              >
                <Ionicons name="close" size={26} color={colors.textPrimary} />
              </Pressable>
            </View>
            <Image
              accessibilityLabel="Reimbursement receipt"
              source={{ uri: imageUri }}
              resizeMode="contain"
              style={styles.preview}
              onError={() => {
                setImageUri(null);
                Alert.alert("Unable to display receipt", "This image could not be opened.");
              }}
            />
          </SafeAreaView>
        </Modal>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  actions: { flexDirection: "row", flexWrap: "wrap", columnGap: 20 },
  button: {
    alignItems: "center",
    alignSelf: "flex-start",
    flexDirection: "row",
    gap: 7,
    minHeight: 44,
  },
  label: { fontSize: 14, fontWeight: "700" },
  preview: { flex: 1 },
  header: {
    alignItems: "center",
    flexDirection: "row",
    justifyContent: "space-between",
    padding: 16,
  },
});
