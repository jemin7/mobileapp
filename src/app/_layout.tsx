import {
  QueryClient,
  QueryClientProvider,
  focusManager,
  onlineManager,
} from "@tanstack/react-query";
import { AppState, Platform } from "react-native";
import NetInfo from "@react-native-community/netinfo";
import { Stack, useRouter, useSegments } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { useEffect, useRef } from "react";

import { hasEmployeeMobileAccess, isMobileAdminAccount } from "../api/auth";
import { AuthProvider, useAuth } from "../auth/AuthProvider";
import { UserPolicyGate } from "../auth/UserPolicyGate";
import { useCompanySubscription } from "../hooks/useCompanySubscription";
import { PERSISTED_QUERY_CACHE_MAX_AGE_MS } from "../queryCachePersister";
import { ThemeProvider, useTheme } from "../theme/ThemeProvider";

import { useFonts } from "expo-font";
import * as SplashScreen from "expo-splash-screen";

import { useLocationSyncLifecycle } from "../location/useLocationSyncLifecycle";
import { registerMobilePushToken } from "../notifications/mobilePushRegistration";
import { MobileNotificationsProvider } from "../notifications/useMobileNotifications";

import * as Notifications from "expo-notifications";

import {
  Inter_400Regular,
  Inter_500Medium,
  Inter_600SemiBold,
  Inter_700Bold,
  Inter_800ExtraBold,
  Inter_900Black,
} from "@expo-google-fonts/inter";

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  }),
});

void SplashScreen.preventAutoHideAsync();

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      staleTime: 30_000,
    },
  },
});

const persistedQueryKeys = [
  ["holidays"],
  ["employee-weekly-off"],
  ["task-customers"],
  ["task-customer-sites"],
  ["employee-profile"],
  ["mobile-settings"],
] as const;

for (const queryKey of persistedQueryKeys) {
  queryClient.setQueryDefaults(queryKey, {
    gcTime: PERSISTED_QUERY_CACHE_MAX_AGE_MS,
  });
}

onlineManager.setEventListener((setOnline) =>
  NetInfo.addEventListener((state) => {
    // A LAN backend can be reachable even when Android cannot validate internet access.
    setOnline(state.isConnected === true);
  }),
);

function AppLayout() {
  const { theme } = useTheme();
  const { accessToken, isAuthenticated, isLoading, user } = useAuth();
  useLocationSyncLifecycle();
  const { allowsRoute } = useCompanySubscription();

  const adminSession = isMobileAdminAccount(user);
  const employeeSession = hasEmployeeMobileAccess(user);
  const userId = user?.id;
  const requiresPasswordChange = isAuthenticated && user?.mustChangePassword === true;
  const employeeId = employeeSession ? user.employee?.id : undefined;
  const companyId = user?.companyID;
  const promptedPushAccount = useRef<string | undefined>(undefined);
  const accessTokenRef = useRef(accessToken);
  accessTokenRef.current = accessToken;
  const hasAccessToken = Boolean(accessToken);

  useEffect(() => {
    if (Platform.OS !== "android" || !isAuthenticated || !employeeId) {
      if (!isAuthenticated) promptedPushAccount.current = undefined;
      return;
    }
    if (!hasAccessToken || isLoading || requiresPasswordChange) return;

    const account = `${companyId ?? ""}:${userId}:${employeeId}`;
    const controller = new AbortController();
    const register = (allowPrompt = false, refreshedToken?: string) => {
      const currentAccessToken = accessTokenRef.current;
      if (!currentAccessToken) return;
      void registerMobilePushToken({
        accessToken: currentAccessToken,
        account,
        signal: controller.signal,
        allowPrompt,
        refreshedToken,
      });
    };
    const allowPrompt = promptedPushAccount.current !== account;
    promptedPushAccount.current = account;

    const tokenSubscription = Notifications.addPushTokenListener(({ data }) => {
      if (typeof data === "string" && data.trim()) register(false, data);
    });
    const appStateSubscription = AppState.addEventListener("change", (state) => {
      if (state === "active") register();
    });
    let wasOffline = false;
    const removeNetworkListener = NetInfo.addEventListener((state) => {
      if (state.isConnected === false) wasOffline = true;
      if (state.isConnected === true && wasOffline) {
        wasOffline = false;
        register();
      }
    });
    register(allowPrompt);

    return () => {
      controller.abort();
      appStateSubscription.remove();
      tokenSubscription.remove();
      removeNetworkListener();
    };
  }, [companyId, employeeId, hasAccessToken, isAuthenticated, isLoading, requiresPasswordChange, userId]);

  const segments = useSegments();
  const router = useRouter();

  const handledNotificationIds = useRef(new Set<string>());
  const canOpenNotification = isAuthenticated && employeeSession && !isLoading && !requiresPasswordChange && segments[0] !== "(auth)";

  useEffect(() => {
    if (!canOpenNotification) return;

    let disposed = false;

    function handleNotificationResponse(
      response: Notifications.NotificationResponse,
    ) {
      if (
        response.actionIdentifier !== Notifications.DEFAULT_ACTION_IDENTIFIER
      ) {
        return;
      }

      const notification = response.notification;
      const notificationId = notification.request.identifier;

      if (handledNotificationIds.current.has(notificationId)) {
        return;
      }

      handledNotificationIds.current.add(notificationId);
      void queryClient.invalidateQueries({ queryKey: ["notifications", "feed"] });
      router.navigate("/(tabs)");

      // Remove only the notification the user tapped.
      void Notifications.dismissNotificationAsync(notificationId).catch(
        (error) => {
          console.warn("Could not dismiss tapped notification:", error);
        },
      );

      void Notifications.clearLastNotificationResponseAsync().catch((error) => {
        console.warn("Could not clear the last notification response:", error);
      });
    }

    const subscription = Notifications.addNotificationResponseReceivedListener(
      handleNotificationResponse,
    );

    const receivedSubscription = Notifications.addNotificationReceivedListener(() => {
      void queryClient.invalidateQueries({ queryKey: ["notifications", "feed"] });
    });

    // Handle a notification that launched the app from a closed state.
    void Notifications.getLastNotificationResponseAsync()
      .then((response) => {
        if (!disposed && response) {
          handleNotificationResponse(response);
        }
      })
      .catch((error) => {
        console.warn(
          "Could not read the initial notification response:",
          error,
        );
      });

    return () => {
      disposed = true;
      subscription.remove();
      receivedSubscription.remove();
    };
  }, [canOpenNotification, router]);

  if (isLoading) {
    return null;
  }

  return (
    <MobileNotificationsProvider>
      <StatusBar style={theme === "dark" ? "light" : "dark"} />

      <Stack>
        <Stack.Protected guard={!isAuthenticated || requiresPasswordChange}>
          <Stack.Screen name="(auth)" options={{ headerShown: false }} />
        </Stack.Protected>

        <Stack.Protected guard={isAuthenticated && (adminSession || employeeSession) && !requiresPasswordChange}>
          <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
          <Stack.Screen name="user-policy/[moduleName]" options={{ headerShown: false }} />
          <Stack.Screen name="request-account-data-deletion" options={{ headerShown: false }} />
          <Stack.Screen name="account-deletion-request/[id]" options={{ headerShown: false }} />
        </Stack.Protected>

        <Stack.Protected guard={isAuthenticated && employeeSession && !requiresPasswordChange}>

          <Stack.Protected guard={allowsRoute("payslip/[id]")}>
            <Stack.Screen name="payslip/[id]" options={{ headerShown: false }} />
          </Stack.Protected>

          <Stack.Protected guard={allowsRoute("create-task")}>
            <Stack.Screen
              name="create-task"
              options={{
                headerShown: false,
                contentStyle: {
                  backgroundColor: theme === "dark" ? "#0F1115" : "#F7F8FA",
                },
              }}
            />
          </Stack.Protected>

          <Stack.Protected guard={allowsRoute("task-remark")}>
            <Stack.Screen
              name="task-remark"
              options={{
                headerShown: false,
                contentStyle: {
                  backgroundColor: theme === "dark" ? "#0F1115" : "#F7F8FA",
                },
              }}
            />
          </Stack.Protected>

          <Stack.Protected guard={allowsRoute("my-task-reports")}>
            <Stack.Screen
              name="my-task-reports"
              options={{
                headerShown: false,
                contentStyle: {
                  backgroundColor: theme === "dark" ? "#0F1115" : "#F7F8FA",
                },
              }}
            />
            <Stack.Screen
              name="my-task-report/[reportId]"
              options={{
                headerShown: false,
                contentStyle: {
                  backgroundColor: theme === "dark" ? "#0F1115" : "#F7F8FA",
                },
              }}
            />
          </Stack.Protected>


          <Stack.Screen name="leave-details" options={{ headerShown: false }} />

          <Stack.Protected guard={allowsRoute("reimbursement-details")}>
            <Stack.Screen
              name="reimbursement-details"
              options={{ headerShown: false }}
            />
          </Stack.Protected>

          <Stack.Protected guard={allowsRoute("edit-reimbursement")}>
            <Stack.Screen
              name="edit-reimbursement"
              options={{ headerShown: false }}
            />
          </Stack.Protected>

          <Stack.Screen name="new-leave-request" options={{ headerShown: false }} />

          <Stack.Protected guard={allowsRoute("new-reimbursement")}>
            <Stack.Screen
              name="new-reimbursement"
              options={{ headerShown: false }}
            />
          </Stack.Protected>
        </Stack.Protected>
      </Stack>
    </MobileNotificationsProvider>
  );
}

function StartupChecks() {
  const { isLoading } = useAuth();
  useCompanySubscription({ refreshOnForeground: true });

  useEffect(() => {
    if (!isLoading) void SplashScreen.hideAsync();
  }, [isLoading]);

  return null;
}

export default function RootLayout() {
  useEffect(() => {
    if (Platform.OS === "web") return;

    focusManager.setFocused(AppState.currentState === "active");

    const subscription = AppState.addEventListener("change", (status) => {
      focusManager.setFocused(status === "active");
    });

    return () => {
      subscription.remove();
      focusManager.setFocused(undefined);
    };
  }, []);

  const [fontsLoaded, fontError] = useFonts({
    Inter_400Regular,
    Inter_500Medium,
    Inter_600SemiBold,
    Inter_700Bold,
    Inter_800ExtraBold,
    Inter_900Black,
  });

  if (!fontsLoaded && !fontError) {
    return null;
  }
  return (
    <QueryClientProvider client={queryClient}>
      <SafeAreaProvider>
        <ThemeProvider>
          <AuthProvider>
            <StartupChecks />
            <UserPolicyGate>
              <AppLayout />
            </UserPolicyGate>
          </AuthProvider>
        </ThemeProvider>
      </SafeAreaProvider>
    </QueryClientProvider>
  );
}
