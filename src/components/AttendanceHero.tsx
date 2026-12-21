import { Ionicons } from "@expo/vector-icons";
import * as Location from "expo-location";
import { ActivityAction, startActivityAsync } from "expo-intent-launcher";
import { useEffect, useRef, useState } from "react";
import { onlineManager } from "@tanstack/react-query";
import { Alert, AppState, Linking, Platform, Pressable, StyleSheet, View } from "react-native";
import { AppText as Text } from "./InterTypography";

import {
  getTrustedPunchTime,
  getTrustedClockSnapshot,
} from "../location/serverTime";
import {
  getAttendanceEventByClientEventId,
  getLatestAttendanceEvent,
  getLatestCheckInEventForDate,
  getOpenPunchInEvent,
  saveAttendanceEvent,
  type AttendanceQueueEvent,
} from "../location/attendanceQueue";

import { syncPendingAttendanceEvents } from "../location/attendanceSync";
import { resolveAddressFromCoordinates } from "../location/reverseGeocode";

import { useAuth } from "../auth/AuthProvider";

import NetInfo from "@react-native-community/netinfo";

import LiveClock from "./LiveClock";
import { GpsConsentModal } from "./GpsConsentModal";
import { type AttendanceSelfcare } from "../api/attendance";
import {
  checkGpsAttendanceConsentStatus,
  formatGpsConsentError,
  isPolicyNetworkError,
  resolveEmployeePolicyIdentity,
  submitAndVerifyGpsAttendanceConsent,
  type PolicyDetailItem,
} from "../api/userPolicies";
import { useAttendanceSelfcare, useAttendanceToday, usePunchAttendance } from "../hooks/useAttendance";
import { useTheme } from "../theme/ThemeProvider";

function requiresBranch(selfcare: AttendanceSelfcare | undefined, checkType: "CHECK_IN" | "CHECK_OUT") {
  return (checkType === "CHECK_OUT" ? selfcare?.enableAttCheckOutBranch : selfcare?.enableAttBranchOnly) === true;
}

function isOutsideAttendanceLocation(message?: string | null) {
  return message?.trim().toLowerCase().replace(/\.$/, "") === "you are outside your assigned attendance location";
}

function branchRejectionMessage(checkType: "CHECK_IN" | "CHECK_OUT") {
  const action = checkType === "CHECK_OUT" ? "check out" : "check in";
  return `Go inside your reporting branch’s attendance area to ${action}.`;
}

const INDIA_OFFSET_MS = (5 * 60 + 30) * 60_000;

export default function AttendanceHero({
  onLoadingChange,
  captureLocation,
}: {
  captureLocation: boolean;
  onLoadingChange?: (loading: boolean) => void;
}) {
  const { user, accessToken } = useAuth();
  const { colors } = useTheme();
  const {
    data: serverAttendance,
    isLoading,
    isError,
    error,
    isRefetching,
    refetch,
  } = useAttendanceToday();
  const { data: selfcare, isLoading: isLoadingSelfcare } = useAttendanceSelfcare();
  const mobileAttendanceEnabled = selfcare?.mobileAttendanceEnabled ?? serverAttendance?.mobileAttendanceEnabled;
  const punchMutation = usePunchAttendance();
  const [isGettingLocation, setIsGettingLocation] = useState(false);
  const [isCheckingGpsConsent, setIsCheckingGpsConsent] = useState(false);
  const [pendingGpsConsentPolicy, setPendingGpsConsentPolicy] =
    useState<PolicyDetailItem | null>(null);
  const [gpsConsentError, setGpsConsentError] = useState("");
  const [gpsConsentResetToken, setGpsConsentResetToken] = useState(0);
  const punchInProgress = useRef(false);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);
  const [localAttendanceLoaded, setLocalAttendanceLoaded] = useState(false);
  const [openLocalCheckInId, setOpenLocalCheckInId] = useState<string | null>(null);
  const [latestLocalEvent, setLatestLocalEvent] =
    useState<AttendanceQueueEvent | null>(null);
  const [localCheckInEvent, setLocalCheckInEvent] =
    useState<AttendanceQueueEvent | null>(null);

  const [wallClockMs, setWallClockMs] = useState(() => Date.now() + INDIA_OFFSET_MS);
  const trustedTodayKey = new Date(wallClockMs).toISOString().slice(0, 10);
  const carryingOvernightSession = serverAttendance?.canCheckOut === true &&
    serverAttendance.date < trustedTodayKey &&
    Date.parse(serverAttendance.openSessionExpiresAt ?? "") > wallClockMs;
  const attendance = (serverAttendance?.date === trustedTodayKey || carryingOvernightSession)
    ? serverAttendance
    : undefined;

  useEffect(() => {
    const employeeId = user?.employee?.id;

    if (
      typeof employeeId !== "number" ||
      !Number.isSafeInteger(employeeId) ||
      employeeId <= 0
    ) {
      setLatestLocalEvent(null);
      return;
    }

    const validEmployeeId: number = employeeId;
    let refreshInProgress = false;

    let cancelled = false;

    async function refreshLocalEvent() {
      if (refreshInProgress || punchInProgress.current) return;
      refreshInProgress = true;
      try {
        const [event, openCheckInId] = await Promise.all([
          getLatestAttendanceEvent(validEmployeeId),
          getOpenPunchInEvent(validEmployeeId),
        ]);

        if (!cancelled && !punchInProgress.current) {
          setLatestLocalEvent(event);
          setOpenLocalCheckInId(openCheckInId);
          setLocalAttendanceLoaded(true);
        }
      } catch (loadError: unknown) {
        console.warn("[HRMS_ATTENDANCE] Could not read local attendance:", loadError);
        if (!cancelled) setLocalAttendanceLoaded(true);
      } finally {
        refreshInProgress = false;
      }
    }

    void refreshLocalEvent();

    const timer = setInterval(() => {
      void refreshLocalEvent();
    }, 15000);

    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active") {
        void refreshLocalEvent();
      }
    });

    return () => {
      cancelled = true;
      clearInterval(timer);
      subscription.remove();
    };
  }, [user?.employee?.id, attendance?.checkIn?.id, attendance?.checkOut?.id]);

  const styles = createStyles(colors);

  useEffect(() => {
    let cancelled = false;
    let refreshing = false;

    async function refreshTrustedDate() {
      if (cancelled || refreshing) {
        return;
      }

      refreshing = true;

      try {
        const snapshot = await getTrustedClockSnapshot();

        if (!cancelled) {
          setWallClockMs(snapshot.trustedUtcMs + INDIA_OFFSET_MS);
        }
      } catch {
        if (!cancelled) {
          setWallClockMs(Date.now() + INDIA_OFFSET_MS);
        }
      } finally {
        refreshing = false;
      }
    }

    void refreshTrustedDate();

    const timer = setInterval(() => {
      void refreshTrustedDate();
    }, 15000);

    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active") {
        void refreshTrustedDate();
      }
    });

    return () => {
      cancelled = true;
      clearInterval(timer);
      subscription.remove();
    };
  }, []);

  const todayKey = Platform.OS === "ios" ? attendance?.date ?? null : trustedTodayKey;

  useEffect(() => {
    const employeeId = user?.employee?.id;

    if (!Number.isSafeInteger(employeeId) || !employeeId || !todayKey) {
      setLocalCheckInEvent(null);
      return;
    }

    let cancelled = false;

    void getLatestCheckInEventForDate(employeeId, todayKey)
      .then((event) => {
        if (!cancelled) {
          setLocalCheckInEvent(event);
        }
      })
      .catch((loadError: unknown) => {
        console.warn(
          "[HRMS_ATTENDANCE] Could not load today's local check-in:",
          loadError,
        );
      });

    return () => {
      cancelled = true;
    };
  }, [
    user?.employee?.id,
    todayKey,
    attendance?.checkIn?.id,
    latestLocalEvent?.id,
  ]);

  const hasLocalEventForToday = Boolean(
    todayKey && latestLocalEvent?.punchTime.slice(0, 10) === todayKey,
  );

  const rejectedLocalEventForToday =
    hasLocalEventForToday && latestLocalEvent?.permanentFailure === 1;

  const checkInMs = Date.parse(attendance?.checkIn?.time ?? "") || 0;
  const checkOutMs = Date.parse(attendance?.checkOut?.time ?? "") || 0;
  const localPunchMs = latestLocalEvent
    ? Date.parse(`${latestLocalEvent.punchTime.replace(" ", "T")}Z`) || 0
    : 0;
  const serverHasNewerPunch = Boolean(
    latestLocalEvent?.status === "SYNCED" && (
      (checkInMs > localPunchMs + 999 &&
        attendance?.checkIn?.id !== latestLocalEvent.serverPunchId) ||
      (checkOutMs > localPunchMs + 999 &&
        attendance?.checkOut?.id !== latestLocalEvent.serverPunchId)
    ),
  );
  const hasAcceptedLocalEventForToday =
    hasLocalEventForToday && !rejectedLocalEventForToday && !serverHasNewerPunch;
  const pendingPunch = hasAcceptedLocalEventForToday && latestLocalEvent &&
    (latestLocalEvent.status === "PENDING" || latestLocalEvent.status === "SYNCING")
    ? latestLocalEvent
    : null;

  const hasServerSession = typeof attendance?.canCheckOut === "boolean";
  const sessionExpiry = Date.parse(attendance?.openSessionExpiresAt ?? "");
  const sessionStartDay = attendance?.checkIn?.time?.slice(0, 10);
  const expiredServerSession = attendance?.canCheckOut === true &&
    Boolean(sessionStartDay && sessionStartDay < trustedTodayKey) &&
    Number.isFinite(sessionExpiry) && wallClockMs >= sessionExpiry;
  const serverCanCheckOut = !expiredServerSession &&
    (attendance?.canCheckOut ?? Boolean(attendance?.isCheckedIn && !attendance.isCheckedOut));

  const serverHasReflectedSyncedLocal = Boolean(
    hasAcceptedLocalEventForToday &&
    latestLocalEvent?.status === "SYNCED" && (
      latestLocalEvent.checkType === "CHECK_IN"
        ? attendance?.openCheckInClientEventId === latestLocalEvent.clientEventId ||
          (latestLocalEvent.serverPunchId != null &&
            attendance?.checkIn?.id === latestLocalEvent.serverPunchId &&
            serverCanCheckOut)
        : attendance != null && !serverCanCheckOut && (
            (latestLocalEvent.serverPunchId != null &&
              attendance.checkOut?.id === latestLocalEvent.serverPunchId) ||
            attendance.isCheckedOut
          )
    ),
  );
  // Keep a newly synced local punch authoritative until today's server query catches up.
  const effectiveLocalPunch = pendingPunch ?? (
    hasAcceptedLocalEventForToday &&
    latestLocalEvent?.status === "SYNCED" &&
    !serverHasReflectedSyncedLocal
      ? latestLocalEvent
      : null
  );

  const matchesServerOpenCheckIn =
    attendance?.openCheckInClientEventId === openLocalCheckInId ||
    (latestLocalEvent?.clientEventId === openLocalCheckInId &&
      latestLocalEvent.serverPunchId != null &&
      attendance?.checkIn?.id === latestLocalEvent.serverPunchId);

  const hasOpenLocalCheckIn = Boolean(openLocalCheckInId && !serverHasNewerPunch && (
    effectiveLocalPunch?.checkType === "CHECK_IN" ||
    (hasServerSession
      ? serverCanCheckOut && matchesServerOpenCheckIn
      : hasAcceptedLocalEventForToday && latestLocalEvent?.checkType === "CHECK_IN" &&
        (!attendance || serverCanCheckOut))
  ));
  const awaitingSessionRefresh = !effectiveLocalPunch && (
    expiredServerSession ||
    Boolean(!attendance && (serverAttendance || (openLocalCheckInId && !hasOpenLocalCheckIn)))
  );

  useEffect(() => {
    if (expiredServerSession || (serverAttendance && serverAttendance.date !== trustedTodayKey)) {
      void refetch({ cancelRefetch: false });
    }
  }, [expiredServerSession, refetch, serverAttendance?.date, trustedTodayKey]);

  const isCheckedIn = effectiveLocalPunch
    ? effectiveLocalPunch.checkType === "CHECK_IN"
    : hasOpenLocalCheckIn || serverCanCheckOut;
  const isCheckedOut = effectiveLocalPunch
    ? effectiveLocalPunch.checkType === "CHECK_OUT"
    : Boolean(attendance?.isCheckedOut && !isCheckedIn);

  const checkInTime = formatAttendanceTime(
    (localCheckInEvent?.permanentFailure !== 1
      ? localCheckInEvent?.punchTime.replace(" ", "T")
      : undefined) ?? attendance?.checkIn?.time,
  );

  const localCheckOutTime =
    hasLocalEventForToday &&
    latestLocalEvent?.checkType === "CHECK_OUT" &&
    latestLocalEvent.permanentFailure !== 1
      ? latestLocalEvent.punchTime.replace(" ", "T")
      : undefined;

  const checkOutTime = formatAttendanceTime(
    localCheckOutTime ?? attendance?.checkOut?.time,
  );

  const localCheckOutLocation =
    hasAcceptedLocalEventForToday &&
    latestLocalEvent?.checkType === "CHECK_OUT" &&
    latestLocalEvent.permanentFailure !== 1
      ? latestLocalEvent.address?.trim()
      : undefined;

  const serverCheckOutLocation = attendance?.checkOutLocation?.trim();

  const checkOutLocation = localCheckOutLocation || serverCheckOutLocation;

  const localCheckInLocation =
    localCheckInEvent?.permanentFailure !== 1
      ? localCheckInEvent?.address?.trim()
      : undefined;

  const serverCheckInLocation = attendance?.checkInLocation?.trim();

  const checkInLocation = hasAcceptedLocalEventForToday
    ? localCheckInLocation ||
      (localCheckInEvent?.status === "SYNCED" &&
      localCheckInEvent.permanentFailure !== 1
        ? serverCheckInLocation
        : "")
    : serverCheckInLocation;

  const location = checkOutLocation || checkInLocation || "—";

  const locationLabel = checkOutLocation
    ? "Check-out location"
    : "Check-in location";

  const hasLocation = location !== "—";

  const checkType = isCheckedIn && !isCheckedOut ? "CHECK_OUT" : "CHECK_IN";
  const branchRequired = captureLocation && requiresBranch(selfcare, checkType);
  const branchRejection = rejectedLocalEventForToday && latestLocalEvent &&
    isOutsideAttendanceLocation(latestLocalEvent.lastError)
    ? branchRejectionMessage(latestLocalEvent.checkType)
    : null;

  const statusText = pendingPunch
    ? requiresBranch(selfcare, pendingPunch.checkType) ? "PENDING BRANCH CHECK" : "PENDING SYNC"
    : rejectedLocalEventForToday
    ? latestLocalEvent?.checkType === "CHECK_OUT"
      ? "CHECK-OUT REJECTED"
      : "CHECK-IN REJECTED"
    : hasAcceptedLocalEventForToday || hasOpenLocalCheckIn
      ? isCheckedOut
        ? "CHECKED OUT"
        : "CHECKED IN"
      : isError && !attendance
        ? "ATTENDANCE UNAVAILABLE"
        : isLoading
          ? "LOADING ATTENDANCE"
          : isCheckedOut
            ? "CHECKED OUT"
            : isCheckedIn
              ? "CHECKED IN"
              : "NOT MARKED";

  const isLoadingPunchState =
    !localAttendanceLoaded || isLoadingSelfcare ||
    (isLoading && !attendance && !hasAcceptedLocalEventForToday && !hasOpenLocalCheckIn);
  useEffect(() => {
    onLoadingChange?.(isLoadingPunchState);
  }, [isLoadingPunchState, onLoadingChange]);

  useEffect(() => () => onLoadingChange?.(true), [onLoadingChange]);

  const punchAllowed = !awaitingSessionRefresh && (effectiveLocalPunch !== null ||
    (checkType === "CHECK_IN" ? attendance?.canCheckIn : attendance?.canCheckOut) !== false);
  const buttonLabel = mobileAttendanceEnabled === false
    ? "MOBILE ATTENDANCE OFF"
    : punchMutation.isPending
      ? "PROCESSING..."
    : isCheckingGpsConsent
      ? "CHECKING..."
    : isGettingLocation
      ? "SAVING..."
      : isLoadingPunchState
        ? "LOADING..."
        : isCheckedIn && !isCheckedOut
          ? "CHECK OUT"
          : "CHECK IN";

  async function executeAttendancePunch(
    employeeId: number,
    alreadyHoldingLock = false,
  ) {
    if (!alreadyHoldingLock && punchInProgress.current) {
      return;
    }

    punchInProgress.current = true;
    setIsGettingLocation(true);

    try {
      if (!captureLocation) {
        const network = await NetInfo.fetch();
        if (!accessToken || !network.isConnected || network.isInternetReachable === false) {
          throw new Error("Connect to the internet to record attendance without location.");
        }
        if (checkType === "CHECK_OUT" && hasOpenLocalCheckIn) {
          await syncPendingAttendanceEvents(employeeId, accessToken);
        }
        await punchMutation.mutateAsync({ checkType });
        return;
      }

      await ensureAttendanceLocationPermission();

      if (Platform.OS === "ios") {
        const network = await NetInfo.fetch();
        if (!network.isConnected || network.isInternetReachable === false) {
          throw new Error("Connect to the internet to record attendance on iPhone.");
        }
        if (!accessToken) {
          throw new Error("Your session is unavailable. Reconnect and sign in again if prompted.");
        }

        const coordinates = await getCurrentCoordinates({ waitForFullAddress: true });
        await punchMutation.mutateAsync({ checkType, ...coordinates });
        return;
      }

      const referenceEventId = checkType === "CHECK_OUT" && hasOpenLocalCheckIn
        ? await getOpenPunchInEvent(employeeId)
        : null;

      let referenceServerPunchId: number | null = null;

      if (checkType === "CHECK_OUT" && !referenceEventId) {
        // Check-ins from older versions or other clients may only exist on the server.
        const network = await NetInfo.fetch();
        if (accessToken && network.isConnected) {
          if (!attendance?.isCheckedIn || attendance.isCheckedOut) {
            throw new Error("A matching check-in was not found. Refresh attendance and try again.");
          }

          const coordinates = await getCurrentCoordinates({ waitForFullAddress: true });
          await punchMutation.mutateAsync({ checkType, ...coordinates });
          return;
        }

        const cachedServerCheckInId = serverCanCheckOut ? attendance?.checkIn?.id ?? null : null;
        if (
          typeof cachedServerCheckInId !== "number" ||
          !Number.isSafeInteger(cachedServerCheckInId) ||
          cachedServerCheckInId <= 0
        ) {
          throw new Error("Reconnect to check out of this server-only check-in.");
        }

        referenceServerPunchId = cachedServerCheckInId;
      }

      const coordinates = await getCurrentCoordinates({ waitForFullAddress: false });
      const trustedTime = await getTrustedPunchTime(employeeId);
      if (referenceEventId) {
        const checkIn = await getAttendanceEventByClientEventId(employeeId, referenceEventId);
        if (!checkIn || trustedTime.punchTime <= checkIn.punchTime) {
          throw new Error("Checkout must be after the saved check-in time. Please try again.");
        }
      } else if (referenceServerPunchId != null && attendance?.checkIn?.time) {
        const serverCheckInMs = Date.parse(attendance.checkIn.time);
        const trustedPunchMs = Date.parse(`${trustedTime.punchTime.replace(" ", "T")}Z`);
        if (
          Number.isFinite(serverCheckInMs) &&
          Number.isFinite(trustedPunchMs) &&
          trustedPunchMs <= serverCheckInMs
        ) {
          throw new Error("Checkout must be after the saved check-in time. Please try again.");
        }
      }

      const saved = await saveAttendanceEvent({
        employeeId,
        checkType,
        referenceEventId,
        referenceServerPunchId,
        ...coordinates,
        punchTime: trustedTime.punchTime,
        timeProof: trustedTime.timeProof,
        monotonicTime: trustedTime.monotonicTime,
      });

      // The local queue controls the button immediately, even when network refresh is paused.
      let latestSavedEvent: AttendanceQueueEvent | null = null;
      try {
        latestSavedEvent = await getLatestAttendanceEvent(employeeId);
      } catch {
        // The save already succeeded. The next local refresh can load the saved row.
      }
      setOpenLocalCheckInId(checkType === "CHECK_IN" ? saved.clientEventId : null);
      setWallClockMs(Date.parse(`${trustedTime.punchTime.replace(" ", "T")}Z`));
      if (latestSavedEvent) {
        setLatestLocalEvent(latestSavedEvent);
      }

      if (accessToken && onlineManager.isOnline()) {
        void syncPendingAttendanceEvents(employeeId, accessToken)
          .then(async (syncedCount) => {
            if (syncedCount > 0) {
              await refetch({ cancelRefetch: false }).catch(() => undefined);
            }
            const [latest, latestCheckIn] = await Promise.all([
              getLatestAttendanceEvent(employeeId),
              todayKey
                ? getLatestCheckInEventForDate(employeeId, todayKey).catch(() => null)
                : Promise.resolve(null),
            ]);
            if (mountedRef.current) {
              setLatestLocalEvent((current) =>
                current?.clientEventId === saved.clientEventId ? latest : current,
              );
              if (latestCheckIn) {
                setLocalCheckInEvent(latestCheckIn);
              }
            }
          })
          .catch((syncError) => {
            console.warn("[HRMS_ATTENDANCE] Punch remains queued:", syncError);
          });
      } else {
        Alert.alert(
          checkType === "CHECK_IN" ? "Check-in saved locally" : "Checkout saved locally",
          branchRequired
            ? "Your punch is saved on this device. The server will verify your branch location when you reconnect."
            : "Your punch is saved on this device and will sync when a connection is available.",
        );
      }
    } catch (error) {
      if (error instanceof AttendanceLocationError && Platform.OS !== "web") {
        const deviceLocation = error.action === "device";
        const requestPermission = error.action === "permission";
        Alert.alert(deviceLocation ? "Location is off" : "Location permission required", error.message, [
          { text: "Cancel", style: "cancel" },
          {
            text: requestPermission ? "Allow location" : deviceLocation && Platform.OS === "android" ? "Turn on location" : "Open settings",
            onPress: () => {
              const open = requestPermission
                ? Location.requestForegroundPermissionsAsync()
                : deviceLocation && Platform.OS === "android"
                  ? startActivityAsync(ActivityAction.LOCATION_SOURCE_SETTINGS)
                  : Linking.openSettings();
              void open.catch(() => Alert.alert("Attendance", "Unable to open location controls."));
            },
          },
        ]);
      } else {
        Alert.alert(
          "Attendance",
          error instanceof Error && isOutsideAttendanceLocation(error.message)
            ? branchRejectionMessage(checkType)
            : error instanceof Error ? error.message : "Unable to update attendance.",
        );
      }
    } finally {
      punchInProgress.current = false;
      setIsGettingLocation(false);
    }
  }

  async function handleAttendancePress() {
    if (
      !punchAllowed ||
      mobileAttendanceEnabled === false ||
      isLoadingPunchState ||
      punchMutation.isPending ||
      isCheckingGpsConsent ||
      punchInProgress.current
    ) {
      return;
    }

    const employeeId = user?.employee?.id;
    if (!employeeId || !Number.isSafeInteger(employeeId) || employeeId <= 0) {
      Alert.alert("Attendance", "Employee information is unavailable. Please sign in again.");
      return;
    }

    if (!captureLocation) {
      await executeAttendancePunch(employeeId);
      return;
    }

    if (Platform.OS === "android") {
      const network = await NetInfo.fetch();
      if (!network.isConnected || network.isInternetReachable === false) {
        await executeAttendancePunch(employeeId);
        return;
      }
    }

    const identity = resolveEmployeePolicyIdentity(user);
    if (!identity.ok) {
      Alert.alert("Attendance", identity.message);
      return;
    }

    if (!accessToken) {
      Alert.alert("Attendance", "Your session has expired. Please sign in again.");
      return;
    }

    punchInProgress.current = true;
    setIsCheckingGpsConsent(true);

    try {
      const decision = await checkGpsAttendanceConsentStatus({
        companyId: identity.companyId,
        actorId: identity.actorId,
        token: accessToken,
      });

      if (!mountedRef.current) return;

      if (decision.status === "ACCEPTED") {
        setIsCheckingGpsConsent(false);
        await executeAttendancePunch(employeeId, true);
        return;
      }

      setGpsConsentError("");
      setPendingGpsConsentPolicy(decision.policy);
      setIsCheckingGpsConsent(false);
      punchInProgress.current = false;
    } catch (consentError) {
      if (!mountedRef.current) return;

      if (Platform.OS === "android" && isPolicyNetworkError(consentError)) {
        setIsCheckingGpsConsent(false);
        await executeAttendancePunch(employeeId, true);
        return;
      }

      setIsCheckingGpsConsent(false);
      punchInProgress.current = false;
      Alert.alert("Attendance", formatGpsConsentError(consentError));
    }
  }

  async function handleGpsConsentAccept() {
    if (!pendingGpsConsentPolicy) return;

    const identity = resolveEmployeePolicyIdentity(user);
    if (!identity.ok) {
      setGpsConsentError(identity.message);
      return;
    }

    if (!accessToken) {
      setGpsConsentError("Your session has expired. Please sign in again.");
      return;
    }

    setGpsConsentError("");
    const result = await submitAndVerifyGpsAttendanceConsent({
      policy: pendingGpsConsentPolicy,
      actorId: identity.actorId,
      companyId: identity.companyId,
      token: accessToken,
    });

    if (!mountedRef.current) return;

    if (result.completed) {
      setGpsConsentError("");
      setPendingGpsConsentPolicy(null);
      void executeAttendancePunch(identity.actorId);
      return;
    }

    if (result.policy) {
      setPendingGpsConsentPolicy(result.policy);
    }

    if (result.versionChanged) {
      setGpsConsentResetToken((value) => value + 1);
    }

    setGpsConsentError(result.errorMessage);
  }

  function handleGpsConsentCancel() {
    setGpsConsentError("");
    setPendingGpsConsentPolicy(null);
  }

  async function handleRetry() {
    try {
      await refetch();
    } catch {
      // React Query exposes the failed request through its query state.
    }
  }

  const displayedError =
    error instanceof Error && error.message.trim()
      ? error.message
      : "We couldn't load today's attendance. Please try again.";

  const buttonDisabled =
    !punchAllowed ||
    mobileAttendanceEnabled === false ||
    isLoadingPunchState ||
    punchMutation.isPending ||
    isCheckingGpsConsent ||
    isGettingLocation;

  return (
    <>
    <View style={styles.card}>
      {statusText !== "NOT MARKED" && (
        <View style={styles.statusContainer}>
          <View style={styles.statusDetails}>
            <View
              style={[
                styles.statusDot,
                {
                  backgroundColor:
                    !isError && isCheckedIn && !isCheckedOut
                      ? colors.success
                      : colors.textMuted,
                },
              ]}
            />
            <Text
              style={[
                styles.statusText,
                {
                  color:
                    !isError && isCheckedIn && !isCheckedOut
                      ? colors.success
                      : colors.textSecondary,
                },
              ]}
            >
              {statusText}
            </Text>
          </View>
        </View>
      )}

      {isError && !hasAcceptedLocalEventForToday && !hasOpenLocalCheckIn && (
        <View style={styles.errorPanel}>
          <Ionicons
            name="cloud-offline-outline"
            size={20}
            color={colors.textSecondary}
          />
          <View style={styles.errorContent}>
            <Text style={styles.errorMessage}>{displayedError}</Text>
            <Pressable
              onPress={() => void handleRetry()}
              disabled={isRefetching}
              style={({ pressed }) => [
                styles.retryButton,
                pressed && !isRefetching && styles.buttonPressed,
                isRefetching && styles.buttonDisabled,
              ]}
              accessibilityRole="button"
              accessibilityLabel="Retry loading attendance"
              accessibilityState={{
                disabled: isRefetching,
                busy: isRefetching,
              }}
            >
              {isRefetching ? (
                <>
                  <Ionicons
                    name="sync-outline"
                    size={15}
                    color={colors.primary}
                  />
                  <Text style={styles.retryText}>Retrying...</Text>
                </>
              ) : (
                <>
                  <Ionicons
                    name="refresh-outline"
                    size={15}
                    color={colors.primary}
                  />
                  <Text style={styles.retryText}>Try again</Text>
                </>
              )}
            </Pressable>
          </View>
        </View>
      )}

      <View>
        <View style={styles.clockSection}>
          {todayKey ? (
            <Text style={styles.date}>
              {new Date(`${todayKey}T00:00:00.000Z`).toLocaleDateString(
                "en-GB",
                {
                  timeZone: "UTC",
                  weekday: "long",
                  day: "numeric",
                  month: "long",
                },
              )}
            </Text>
          ) : null}
          <LiveClock />
        </View>

        <View style={styles.metrics}>
          <View style={styles.metric}>
            <Text style={styles.metricLabel}>IN</Text>
            <Text style={styles.metricValue}>
              {checkInTime}
            </Text>
          </View>
          <View style={styles.divider} />
          <View style={styles.metric}>
            <Text style={styles.metricLabel}>OUT</Text>
            <Text style={styles.metricValue}>
              {checkOutTime}
            </Text>
          </View>
        </View>

        <View style={styles.locationSlot}>
          {captureLocation && hasLocation && (
            <View style={styles.location}>
              <View style={styles.locationIcon}>
                <Ionicons name="checkmark" size={16} color={colors.success} />
              </View>
              <View style={styles.locationContent}>
                <Text style={styles.locationTitle}>{locationLabel}</Text>
                <Text style={styles.locationSubtitle} numberOfLines={2}>
                  {location}
                </Text>
              </View>
            </View>
          )}
        </View>
      </View>

      {awaitingSessionRefresh ? (
        <Text style={styles.branchHint}>Refresh attendance to confirm whether your previous shift is still open.</Text>
      ) : branchRejection ? (
        <Text accessibilityRole="alert" style={styles.errorMessage}>{branchRejection}</Text>
      ) : branchRequired && !isLoadingPunchState && mobileAttendanceEnabled !== false && !pendingPunch ? (
        <Text style={styles.branchHint}>
          {checkType === "CHECK_OUT" ? "Check out" : "Check in"} inside your reporting branch.
        </Text>
      ) : null}

      <Pressable
        onPress={() => void handleAttendancePress()}
        disabled={buttonDisabled}
        style={({ pressed }) => [
          styles.button,
          !isLoadingPunchState &&
            !punchMutation.isPending &&
            !isCheckingGpsConsent &&
            !isGettingLocation &&
            mobileAttendanceEnabled !== false &&
            (checkType === "CHECK_OUT" ? styles.checkOutButton : styles.checkInButton),
          buttonDisabled && styles.buttonDisabled,
          pressed && !buttonDisabled && styles.buttonPressed,
        ]}
        accessibilityRole="button"
        accessibilityLabel={buttonLabel}
        accessibilityState={{
          disabled: buttonDisabled,
          busy: punchMutation.isPending || isCheckingGpsConsent || isGettingLocation,
        }}
      >
        <Text style={styles.buttonText}>{buttonLabel}</Text>
      </Pressable>
    </View>
    <GpsConsentModal
      visible={pendingGpsConsentPolicy !== null}
      policy={pendingGpsConsentPolicy}
      error={gpsConsentError}
      versionResetToken={gpsConsentResetToken}
      onCancel={handleGpsConsentCancel}
      onAccept={handleGpsConsentAccept}
    />
    </>
  );
}

class AttendanceLocationError extends Error {
  constructor(message: string, readonly action: "device" | "app" | "permission") {
    super(message);
  }
}

async function ensureAttendanceLocationPermission() {
  let permission = await Location.getForegroundPermissionsAsync();

  if (permission.status !== "granted" && (permission.status === "undetermined" || Platform.OS === "web") && permission.canAskAgain) {
    permission = await Location.requestForegroundPermissionsAsync();
  }

  if (permission.status !== "granted") {
    throw new AttendanceLocationError(
      "Allow location access while using the app, then tap your attendance button again.",
      permission.canAskAgain ? "permission" : "app",
    );
  }
}

async function getCurrentCoordinates(options?: {
  waitForFullAddress?: boolean;
}): Promise<{
  latitude: number;
  longitude: number;
  accuracy?: number;
  address?: string;
}> {
  await ensureAttendanceLocationPermission();
  let servicesEnabled = await Location.hasServicesEnabledAsync();
  if (!servicesEnabled && Platform.OS === "android") {
    try {
      await Location.enableNetworkProviderAsync();
    } catch {
      // The user can dismiss the system prompt, or the device may not support it.
    }
    servicesEnabled = await Location.hasServicesEnabledAsync();
  }

  if (!servicesEnabled) {
    throw new AttendanceLocationError(
      Platform.OS === "ios"
        ? "In Settings, go to Privacy & Security → Location Services and turn it on. Then try your attendance punch again."
        : "Enable Location in your device settings, then tap your attendance button again.",
      "device",
    );
  }

  const position = await getCurrentPositionWithTimeout(20_000);

  // Start reverse geocoding with a 7s timeout; queued Android punches only wait
  // briefly on-button and let background sync finish resolving the address.
  const fullAddressPromise = resolveAddressFromCoordinates(
    position.coords.latitude,
    position.coords.longitude,
    7_000,
  );

  let address: string | undefined;
  if (options?.waitForFullAddress) {
    address = await fullAddressPromise;
  } else {
    let quickWaitTimer: ReturnType<typeof setTimeout> | undefined;
    try {
      address = await Promise.race([
        fullAddressPromise,
        new Promise<undefined>((resolve) => {
          quickWaitTimer = setTimeout(() => resolve(undefined), 1_000);
        }),
      ]);
    } finally {
      if (quickWaitTimer !== undefined) {
        clearTimeout(quickWaitTimer);
      }
    }
  }

  return {
    latitude: position.coords.latitude,
    longitude: position.coords.longitude,
    accuracy: position.coords.accuracy ?? undefined,
    address,
  };
}

function getCurrentPositionWithTimeout(
  timeoutMs: number,
): Promise<Location.LocationObject> {
  return new Promise((resolve, reject) => {
    let timedOut = false;
    const timeoutId = setTimeout(() => {
      timedOut = true;
      reject(
        new Error(
          "Couldn't get your current location within 20 seconds. Check your GPS signal and try again.",
        ),
      );
    }, timeoutMs);

    Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High })
      .then((position) => {
        if (timedOut) return;
        clearTimeout(timeoutId);
        resolve(position);
      })
      .catch((error: unknown) => {
        if (timedOut) return;
        clearTimeout(timeoutId);
        reject(
          error instanceof Error
            ? error
            : new Error("Unable to read your current location."),
        );
      });
  });
}

function formatAttendanceTime(value?: string | null) {
  if (!value) {
    return "--:--";
  }

  const match = value.match(/T(\d{2}):(\d{2})/);
  if (!match) {
    return value;
  }

  const hours = Number(match[1]);
  const minutes = match[2];
  const period = hours >= 12 ? "PM" : "AM";
  const displayHour = hours % 12 === 0 ? 12 : hours % 12;

  return `${displayHour}:${minutes} ${period}`;
}

function createStyles(colors: {
  surface: string;
  surfaceSecondary: string;
  textPrimary: string;
  textSecondary: string;
  textMuted: string;
  border: string;
  primary: string;
  success: string;
  successBackground: string;
  danger: string;
  white: string;
}) {
  return StyleSheet.create({
    card: {
      backgroundColor: colors.surface,
      borderRadius: 24,
      paddingHorizontal: 16,
      paddingTop: 1,
      paddingBottom: 32,
      borderWidth: 1,
      borderColor: colors.border,
      shadowColor: "#000",
      shadowOffset: { width: 0, height: 4 },
      shadowOpacity: 0.05,
      shadowRadius: 12,
      elevation: 3,
    },

    statusContainer: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: 8,
    },
    statusDetails: {
      top: 9,
      flexDirection: "row",
      alignItems: "center",
      gap: 8,
      flexShrink: 1,
    },

    statusDot: { width: 9, height: 9, borderRadius: 5 },
    statusText: { fontSize: 13, fontWeight: "700", letterSpacing: 0.5 },
    errorPanel: {
      flexDirection: "row",
      alignItems: "flex-start",
      gap: 10,
      marginTop: 15,
      padding: 12,
      borderRadius: 14,
      backgroundColor: colors.surfaceSecondary,
      borderWidth: 1,
      borderColor: colors.border,
    },
    branchHint: { color: colors.textSecondary, fontSize: 12, lineHeight: 18, textAlign: "center" },
    errorContent: { flex: 1 },
    errorMessage: {
      fontSize: 12,
      lineHeight: 18,
      color: colors.textSecondary,
    },
    retryButton: {
      alignSelf: "flex-start",
      flexDirection: "row",
      alignItems: "center",
      gap: 5,
      marginTop: 8,
      paddingVertical: 4,
    },
    retryText: { fontSize: 12, fontWeight: "800", color: colors.primary },
    clockSection: { alignItems: "center", marginTop: 14 },
    clockLabel: {
      fontSize: 11,
      fontWeight: "700",
      color: colors.textMuted,
      letterSpacing: 1.2,
    },
    date: { marginTop: 6, fontSize: 14, color: colors.textSecondary },
    metrics: {
      flexDirection: "row",
      alignItems: "center",
      marginTop: 16,
    },
    metric: { flex: 1, alignItems: "center" },
    metricLabel: { fontSize: 10, fontWeight: "600", color: colors.textMuted },
    metricValue: {
      marginTop: 1,
      fontSize: 14,
      fontWeight: "700",
      color: colors.textPrimary,
    },
    divider: { width: 1, height: 36, backgroundColor: colors.border },
    locationSlot: {
      height: 68,
      justifyContent: "flex-end",
    },
    location: {
      height: 68,
      flexDirection: "row",
      alignItems: "center",
      padding: 10,
      borderRadius: 14,
      backgroundColor: colors.surfaceSecondary,
    },
    locationIcon: {
      width: 28,
      height: 28,
      marginRight: 10,
      borderRadius: 14,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: colors.successBackground,
    },
    locationIconUnavailable: { backgroundColor: colors.surface },
    locationContent: { flex: 1 },
    locationTitle: {
      fontSize: 13,
      fontWeight: "600",
      color: colors.textPrimary,
    },
    locationSubtitle: {
      marginTop: 2,
      fontSize: 12,
      color: colors.textSecondary,
    },
    button: {
      height: 42,
      marginTop: 10,
      borderRadius: 14,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: colors.primary,
    },
    checkInButton: {
      backgroundColor: colors.success,
    },
    checkOutButton: {
      backgroundColor: colors.danger,
    },
    buttonText: {
      color: colors.white,
      fontSize: 14,
      fontWeight: "800",
      letterSpacing: 0.5,
    },
    buttonDisabled: { opacity: 0.55 },
    buttonPressed: { opacity: 0.85, transform: [{ scale: 0.98 }] },
  });
}
