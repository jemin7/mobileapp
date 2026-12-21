import * as SecureStore from "expo-secure-store";
import AsyncStorage from "@react-native-async-storage/async-storage";
import NetInfo from "@react-native-community/netinfo";
import {
  createContext,
  PropsWithChildren,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";

import { useQueryClient, type Query } from "@tanstack/react-query";
import { PersistQueryClientProvider } from "@tanstack/react-query-persist-client";

import {
  clearPersistedQueryCache,
  createQueryCachePersister,
  PERSISTED_QUERY_CACHE_MAX_AGE_MS,
} from "../queryCachePersister";

import {
  EmployeeUser,
  changeEmployeePassword,
  hasEmployeeMobileAccess,
  isMobileAdminAccount,
  login as loginApi,
  logout as logoutApi,
  refreshMobileSession,
} from "../api/auth";
import { ApiError, configureMobileAuth } from "../api/client";
import { getUnreadNotificationsStorageKey } from "../api/notifications";
import { beginMobilePushSession, endMobilePushSession } from "../notifications/mobilePushRegistration";
import {
  clearNotificationTimeMemoryCache,
  getNotificationTimeCacheKey,
} from "../utils/notificationTime";
const ACCESS_TOKEN_KEY = "hrms_access_token";
const REFRESH_TOKEN_KEY = "hrms_refresh_token";
const USER_KEY = "hrms_user";
export const MOBILE_POLICY_CLEARANCE_KEY = "hrms_mobile_policy_clearance";
export const PENDING_MOBILE_POLICY_SESSION_KEY = "hrms_pending_mobile_policy_session";

type AuthContextValue = {
  user: EmployeeUser | null;
  accessToken: string | null;
  isLoading: boolean;
  isRestoringAccess: boolean;
  isAuthenticated: boolean;
  signIn: (username: string, password: string) => Promise<EmployeeUser>;
  signOut: () => Promise<void>;
  changeTemporaryPassword: (newPassword: string) => Promise<void>;
};

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

function getCacheNamespace(user: EmployeeUser | null): string | null {
  if (!user) return null;
  if (isMobileAdminAccount(user)) {
    return `admin_${user.id}_company_${user.activeCompanyID ?? user.companyID}`;
  }

  const employeeId = user.employee?.id ?? 0;

  return `user_${user.id}_employee_${employeeId}`;
}

export function AuthProvider({ children }: PropsWithChildren) {
  const queryClient = useQueryClient();

  const [user, setUser] = useState<EmployeeUser | null>(null);
  const [accessToken, setAccessToken] = useState<string | null>(null);

  const [isLoading, setIsLoading] = useState(true);
  const [initialAccessCheckFinished, setInitialAccessCheckFinished] = useState(false);

  const cacheNamespace = getCacheNamespace(user);

  const cacheNamespaceRef = useRef<string | null>(null);
  
  const persister = useMemo(
    () => (cacheNamespace ? createQueryCachePersister(cacheNamespace) : null),
    [cacheNamespace],
  );

  const persistOptions = useMemo(() => {
    if (!cacheNamespace || !persister) return null;

    return {
      persister,
      maxAge: PERSISTED_QUERY_CACHE_MAX_AGE_MS,
      buster: `hrms-query-cache-v1-${cacheNamespace}`,
      dehydrateOptions: {
        shouldDehydrateQuery: (query: Query) => {
          if (query.state.status !== "success") return false;

          const rootKey = query.queryKey[0];

          return (
            (rootKey === "attendance" && (query.queryKey[1] === "today" || query.queryKey[1] === "selfcare")) ||
            rootKey === "employee-profile" ||
            rootKey === "mobile-settings" ||
            rootKey === "holidays" ||
            rootKey === "employee-weekly-off" ||
            rootKey === "task-customers" ||
            rootKey === "task-customer-sites"
          );
        },
        shouldDehydrateMutation: () => false,
      },
    };
  }, [cacheNamespace, persister]);

  const accessTokenRef = useRef<string | null>(null);
  const sessionGeneration = useRef(0);
  const temporaryPasswordRef = useRef<string | null>(null);

  function updateAccessToken(token: string | null) {
    accessTokenRef.current = token;
    setAccessToken(token);
  }

  async function clearStoredSession() {
    await Promise.all([
      SecureStore.deleteItemAsync(ACCESS_TOKEN_KEY),
      SecureStore.deleteItemAsync(REFRESH_TOKEN_KEY),
      SecureStore.deleteItemAsync(USER_KEY),
      SecureStore.deleteItemAsync(PENDING_MOBILE_POLICY_SESSION_KEY),
      SecureStore.deleteItemAsync(MOBILE_POLICY_CLEARANCE_KEY),
    ]);
  }

  async function refreshStoredSession(): Promise<string> {
    const generation = sessionGeneration.current;
    const storedRefreshToken =
      await SecureStore.getItemAsync(REFRESH_TOKEN_KEY);

    if (!storedRefreshToken) {
      throw new ApiError(401, "No saved mobile session.");
    }

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 12000);

    try {
      const response = await refreshMobileSession(storedRefreshToken, controller.signal);

      if (generation !== sessionGeneration.current) {
        throw new Error("The mobile session changed during refresh.");
      }

      await SecureStore.setItemAsync(REFRESH_TOKEN_KEY, response.refreshToken);

      if (generation !== sessionGeneration.current) {
        throw new Error("The mobile session changed during refresh.");
      }

      updateAccessToken(response.accessToken);
      return response.accessToken;
    } finally {
      clearTimeout(timeout);
    }
  }

  async function handleSessionExpired() {
    sessionGeneration.current += 1;
    temporaryPasswordRef.current = null;
    const expiredNamespace = cacheNamespaceRef.current;
    cacheNamespaceRef.current = null;

    await queryClient.cancelQueries();
    queryClient.clear();

    if (expiredNamespace) {
      await clearPersistedQueryCache(expiredNamespace);
    }

    await clearStoredSession();

    updateAccessToken(null);
    setUser(null);
  }

  async function restoreSession() {
    try {
      const [storedRefreshToken, storedUser] = await Promise.all([
        SecureStore.getItemAsync(REFRESH_TOKEN_KEY),
        SecureStore.getItemAsync(USER_KEY),
        SecureStore.deleteItemAsync(PENDING_MOBILE_POLICY_SESSION_KEY).catch(() => undefined),
      ]);

      if (!storedRefreshToken || !storedUser) {
        await clearStoredSession();
        return;
      }

      const restoredUser = JSON.parse(storedUser) as EmployeeUser;
      if (restoredUser.mustChangePassword) {
        await clearStoredSession();
        void logoutApi(storedRefreshToken).catch(() => undefined);
        return;
      }

      cacheNamespaceRef.current = getCacheNamespace(restoredUser);
      setInitialAccessCheckFinished(false);
      setUser(restoredUser);

    } catch (error) {
      console.error("Failed to restore session:", error);

      await clearStoredSession();
      updateAccessToken(null);
      setUser(null);
    } finally {
      setIsLoading(false);
    }
  }

  useEffect(() => {
    configureMobileAuth({
      getAccessToken: () => accessTokenRef.current,
      refresh: refreshStoredSession,
      onSessionExpired: handleSessionExpired,
    });

    return () => configureMobileAuth(null);
  }, []);

  useEffect(() => {
    void restoreSession();
  }, []);

  useEffect(() => {
    if (isLoading || !user || accessToken || user.mustChangePassword) return;

    let cancelled = false;
    let refreshing = false;
    const generation = sessionGeneration.current;

    const reconnect = async () => {
      if (cancelled || refreshing || generation !== sessionGeneration.current) return;
      refreshing = true;

      try {
        const network = await NetInfo.fetch();
        if (
          cancelled ||
          generation !== sessionGeneration.current ||
          !network.isConnected
        ) {
          return;
        }

        await refreshStoredSession();
      } catch (error) {
        if (!cancelled && generation === sessionGeneration.current &&
            error instanceof ApiError && error.status === 401) {
          await handleSessionExpired();
        }
      } finally {
        refreshing = false;
        if (!cancelled && generation === sessionGeneration.current) {
          setInitialAccessCheckFinished(true);
        }
      }
    };

    const unsubscribe = NetInfo.addEventListener((network) => {
      if (network.isConnected) {
        void reconnect();
      }
    });
    const timer = setInterval(() => void reconnect(), 15000);
    void reconnect();

    return () => {
      cancelled = true;
      unsubscribe();
      clearInterval(timer);
    };
  }, [accessToken, isLoading, user]);

  async function signIn(username: string, password: string) {
    const response = await loginApi(username, password);
    sessionGeneration.current += 1;

    // Clear the previous account's in-memory and persisted cache.
    const previousCacheNamespace = cacheNamespaceRef.current;

    await queryClient.cancelQueries();
    queryClient.clear();

    if (previousCacheNamespace) {
      await clearPersistedQueryCache(previousCacheNamespace);
    }

    await Promise.all([
      SecureStore.setItemAsync(REFRESH_TOKEN_KEY, response.refreshToken),
      SecureStore.setItemAsync(USER_KEY, JSON.stringify(response.user)),
      SecureStore.deleteItemAsync(MOBILE_POLICY_CLEARANCE_KEY),
      SecureStore.deleteItemAsync(ACCESS_TOKEN_KEY),
    ]);

    temporaryPasswordRef.current = response.user.mustChangePassword ? password : null;
    cacheNamespaceRef.current = getCacheNamespace(response.user);

    beginMobilePushSession();
    updateAccessToken(response.accessToken);
    setUser(response.user);

    return response.user;
  }

  async function changeTemporaryPassword(newPassword: string) {
    const employeeId = user?.employee?.id;
    const oldPassword = temporaryPasswordRef.current;
    const token = accessTokenRef.current;
    if (!user?.mustChangePassword || !employeeId || !oldPassword || !token) {
      throw new Error("Sign in again with your temporary password.");
    }

    const previousRefreshToken = await SecureStore.getItemAsync(REFRESH_TOKEN_KEY);
    await changeEmployeePassword(employeeId, oldPassword, newPassword, token);
    temporaryPasswordRef.current = null;

    try {
      await signIn(user.username, newPassword);
    } catch {
      // The password was saved. Return to sign-in if a fresh session is unavailable.
      await signOut();
      return;
    }

    void logoutApi(previousRefreshToken).catch(() => undefined);
  }

  async function signOut() {
    sessionGeneration.current += 1;
    temporaryPasswordRef.current = null;
    const employeeId = user?.employee?.id;
    const activeCacheNamespace = cacheNamespaceRef.current;

    try {
      await endMobilePushSession(accessTokenRef.current);
      const refreshToken = await SecureStore.getItemAsync(REFRESH_TOKEN_KEY);

      await logoutApi(refreshToken);
    } catch (error) {
      console.warn("Server logout failed; clearing local session.", error);
    } finally {
      await queryClient.cancelQueries();
      queryClient.clear();

      if (activeCacheNamespace) {
        await clearPersistedQueryCache(activeCacheNamespace);
      }

      cacheNamespaceRef.current = null;
      const keysToRemove: string[] = [];
      if (
        typeof employeeId === "number" &&
        Number.isSafeInteger(employeeId) &&
        employeeId > 0
      ) {
        keysToRemove.push(`im-read-${employeeId}`, `im-archived-${employeeId}`);
      }
      if (user?.id) {
        keysToRemove.push(
          getUnreadNotificationsStorageKey({
            companyId: user.companyID ?? user.activeCompanyID ?? null,
            userId: user.id,
            employeeId: typeof employeeId === "number" ? employeeId : undefined,
          }),
        );
        const timeCacheKey = getNotificationTimeCacheKey(
          user.companyID,
          user.id,
        );
        if (timeCacheKey) {
          keysToRemove.push(timeCacheKey);
          clearNotificationTimeMemoryCache(timeCacheKey);
        }
      }
      if (keysToRemove.length > 0) {
        try {
          await AsyncStorage.multiRemove(keysToRemove);
        } catch (error) {
          console.warn("Could not clear local notification/chat preferences:", error);
        }
      }

      await clearStoredSession();

      updateAccessToken(null);
      setUser(null);
    }
  }

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      accessToken,
      isLoading,
      isRestoringAccess: Boolean(user && !accessToken && !user.mustChangePassword && !initialAccessCheckFinished),
      isAuthenticated: Boolean(user),
      signIn,
      signOut,
      changeTemporaryPassword,
    }),
    [user, accessToken, isLoading, initialAccessCheckFinished],
  );

  return (
    <AuthContext.Provider value={value}>
      {!isLoading && user && persistOptions ? (
        <PersistQueryClientProvider
          client={queryClient}
          persistOptions={persistOptions}
        >
          {children}
        </PersistQueryClientProvider>
      ) : (
        children
      )}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);

  if (!context) {
    throw new Error("useAuth must be used inside AuthProvider");
  }

  return context;
}
