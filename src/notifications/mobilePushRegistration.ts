import * as Crypto from "expo-crypto";
import * as Notifications from "expo-notifications";
import * as SecureStore from "expo-secure-store";
import { Alert, Linking, Platform } from "react-native";

import { apiRequest } from "../api/client";

const INSTALLATION_KEY = "hrms_android_push_installation";
const REQUEST_TIMEOUT_MS = 5000;
let didOfferNotificationSettings = false;
let installationPromise: Promise<string> | undefined;
let registrationTail = Promise.resolve();
let registered: { account: string; token: string } | undefined;
let registrationAllowed = true;
let generation = 0;

function getInstallationId() {
  installationPromise ??= (async () => {
    const existing = await SecureStore.getItemAsync(INSTALLATION_KEY);
    if (existing) return existing;
    const id = Crypto.randomUUID();
    await SecureStore.setItemAsync(INSTALLATION_KEY, id);
    return id;
  })().catch((error: unknown) => {
    installationPromise = undefined;
    throw error;
  });
  return installationPromise;
}

async function pushRequest(
  path: string,
  options: { method: "POST" | "DELETE"; token: string; body?: string },
  signal?: AbortSignal,
) {
  const controller = new AbortController();
  const abort = () => controller.abort();
  if (signal?.aborted) return;
  signal?.addEventListener("abort", abort, { once: true });
  const timeout = setTimeout(abort, REQUEST_TIMEOUT_MS);
  try {
    await apiRequest<unknown>(path, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timeout);
    signal?.removeEventListener("abort", abort);
  }
}

async function getPermission(allowPrompt: boolean, isCurrent: () => boolean) {
  let permission = await Notifications.getPermissionsAsync();
  if (!permission.granted && permission.canAskAgain && allowPrompt) {
    if (!isCurrent()) return false;
    const accepted = await new Promise<boolean>((resolve) => {
      Alert.alert(
        "HRMS notifications",
        "Enable notifications to receive HR updates and reminders, including when the app is closed.",
        [
          { text: "Not now", style: "cancel", onPress: () => resolve(false) },
          { text: "Continue", onPress: () => resolve(true) },
        ],
        { cancelable: true, onDismiss: () => resolve(false) },
      );
    });
    if (!accepted || !isCurrent()) return false;
    permission = await Notifications.requestPermissionsAsync();
  }
  if (!permission.granted && allowPrompt && !permission.canAskAgain && !didOfferNotificationSettings) {
    didOfferNotificationSettings = true;
    Alert.alert("Notifications are off", "Enable notifications in Settings to receive alerts from EN-Time HR.", [
      { text: "Not now", style: "cancel" },
      { text: "Open settings", onPress: () => void Linking.openSettings().catch(() => undefined) },
    ]);
  }
  return permission.granted;
}

export function beginMobilePushSession() {
  generation += 1;
  registrationAllowed = true;
  registered = undefined;
}

export async function registerMobilePushToken({
  accessToken, account, signal, allowPrompt = false, refreshedToken,
}: {
  accessToken: string;
  account: string;
  signal: AbortSignal;
  allowPrompt?: boolean;
  refreshedToken?: string;
}) {
  if (Platform.OS !== "android" || !registrationAllowed || signal.aborted) return;
  const currentGeneration = generation;
  const isCurrent = () => registrationAllowed && !signal.aborted && currentGeneration === generation;

  try {
    if (!refreshedToken) {
      await Notifications.setNotificationChannelAsync("default", {
        name: "General notifications",
        importance: Notifications.AndroidImportance.HIGH,
      });
    }
    if (!isCurrent() || !(await getPermission(allowPrompt, isCurrent)) || !isCurrent()) return;

    const nativeToken = refreshedToken ?? (await Notifications.getDevicePushTokenAsync()).data;
    if (!isCurrent() || typeof nativeToken !== "string" || !nativeToken.trim()) return;
    const installationId = await getInstallationId();

    const operation = registrationTail.then(async () => {
      if (!isCurrent() || (registered?.account === account && registered.token === nativeToken)) return;

      await pushRequest("/push-notifications/mobile/register", {
        method: "POST",
        token: accessToken,
        body: JSON.stringify({ installationId, fcmToken: nativeToken, platform: "android" }),
      }, signal);
      if (isCurrent()) registered = { account, token: nativeToken };
    });
    registrationTail = operation.catch(() => undefined);
    await operation;
  } catch {
    if (isCurrent()) console.warn("Android push registration failed.");
  }
}

export async function endMobilePushSession(accessToken: string | null) {
  generation += 1;
  registrationAllowed = false;
  registered = undefined;
  if (Platform.OS !== "android" || !accessToken) return;

  try {
    await registrationTail;
    const installationId = await SecureStore.getItemAsync(INSTALLATION_KEY);
    if (!installationId) return;

    await pushRequest(`/push-notifications/mobile/devices/${encodeURIComponent(installationId)}`, {
      method: "DELETE",
      token: accessToken,
    });
  } catch {
    console.warn("Android push deregistration failed.");
  }
}
