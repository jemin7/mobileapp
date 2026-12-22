import { Ionicons } from "@expo/vector-icons";
import { randomUUID } from "expo-crypto";
import * as FileSystem from "expo-file-system/legacy";
import { useEffect, useState } from "react";
import { ActivityIndicator, Image, Platform, StyleSheet, View } from "react-native";

import { apiDownloadWithAuth } from "../api/client";
import { useAuth } from "../auth/AuthProvider";
import { useTheme } from "../theme/ThemeProvider";
import { AppText as Text } from "./InterTypography";

const MAX_PREVIEW_SIZE = 220;

export default function ChatImagePreview({
  uri,
  moderated = false,
}: {
  uri: string;
  moderated?: boolean;
}) {
  const { accessToken } = useAuth();
  const { colors } = useTheme();
  const [size, setSize] = useState<{ uri: string; ratio: number }>();
  const [localUri, setLocalUri] = useState<string | null>(null);
  const [loading, setLoading] = useState(Platform.OS !== "web");
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (moderated || !uri) {
      setLocalUri(null);
      setLoading(false);
      return;
    }

    if (Platform.OS === "web") {
      setLocalUri(uri);
      setLoading(false);
      setFailed(false);
      return;
    }

    let cancelled = false;
    let ownedUri: string | null = null;
    const controller = new AbortController();

    setLoading(true);
    setFailed(false);
    setLocalUri(null);

    void (async () => {
      try {
        const cacheDir = FileSystem.cacheDirectory;
        if (!cacheDir) throw new Error("Cache unavailable");

        let ext = ".img";
        try {
          const match = new URL(uri).pathname.match(/\.[a-z0-9]+$/i);
          if (match?.[0]) ext = match[0].toLowerCase();
        } catch {
          const match = uri.split(/[?#]/)[0]?.match(/\.[a-z0-9]+$/i);
          if (match?.[0]) ext = match[0].toLowerCase();
        }

        const candidateUri = `${cacheDir}task-att-${randomUUID()}${ext}`;

        const result = await apiDownloadWithAuth(
          uri,
          candidateUri,
          accessToken ?? null,
          "image/*",
          { noStore: true, signal: controller.signal },
        );
        ownedUri = result.uri;

        if (cancelled) {
          ownedUri = null;
          await FileSystem.deleteAsync(result.uri, { idempotent: true }).catch(() => undefined);
          return;
        }

        if (result.status < 200 || result.status >= 300) {
          ownedUri = null;
          await FileSystem.deleteAsync(result.uri, { idempotent: true }).catch(() => undefined);
          throw new Error(`HTTP ${result.status}`);
        }

        setLocalUri(result.uri);
      } catch {
        if (!cancelled) {
          setFailed(true);
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    })();

    return () => {
      cancelled = true;
      controller.abort();
      if (ownedUri) {
        const toDelete = ownedUri;
        ownedUri = null;
        void FileSystem.deleteAsync(toDelete, { idempotent: true }).catch(() => undefined);
      }
    };
  }, [accessToken, moderated, uri]);

  if (moderated) {
    return null;
  }

  if (loading) {
    return (
      <View style={[styles.placeholder, { backgroundColor: colors.surfaceSecondary }]}>
        <ActivityIndicator size="small" color={colors.primary} />
      </View>
    );
  }

  if (failed || !localUri) {
    return (
      <View style={[styles.placeholder, { backgroundColor: colors.surfaceSecondary }]}>
        <Ionicons name="image-outline" size={22} color={colors.textMuted} />
        <Text style={[styles.failedText, { color: colors.textSecondary }]}>
          Attachment preview unavailable
        </Text>
      </View>
    );
  }

  const ratio = size?.uri === localUri ? size.ratio : 220 / 160;

  return (
    <Image
      accessibilityLabel="Image attachment"
      source={{ uri: localUri }}
      resizeMode="contain"
      onLoad={({ nativeEvent: { source } }) => {
        if (source.width > 0 && source.height > 0) {
          setSize({ uri: localUri, ratio: source.width / source.height });
        }
      }}
      onError={() => setFailed(true)}
      style={[
        styles.preview,
        { width: Math.min(MAX_PREVIEW_SIZE, MAX_PREVIEW_SIZE * ratio), aspectRatio: ratio },
      ]}
    />
  );
}

const styles = StyleSheet.create({
  preview: {
    maxWidth: "100%",
    borderRadius: 11,
  },
  placeholder: {
    width: 190,
    height: 110,
    borderRadius: 11,
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingHorizontal: 10,
  },
  failedText: {
    fontSize: 11,
    textAlign: "center",
  },
});
