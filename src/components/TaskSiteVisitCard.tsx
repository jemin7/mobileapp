import { Ionicons } from "@expo/vector-icons";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import * as Location from "expo-location";
import { useFocusEffect } from "expo-router";
import { useCallback, useRef, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, View } from "react-native";

import type { EmployeeUser } from "../api/auth";
import { ApiError } from "../api/client";
import { getTaskProject, isSiteVisitTaskType, recordTaskSitePunch, type TaskProject } from "../api/tasks";
import { useAuth } from "../auth/AuthProvider";
import { useTheme } from "../theme/ThemeProvider";
import { AppText as Text } from "./InterTypography";

const inactiveStatuses = new Set(["completed", "closed", "cancelled", "canceled"]);

function siteVisitState(task: TaskProject, user: EmployeeUser) {
  const employeeId = user.employee?.id;
  if (!employeeId || !isSiteVisitTaskType(task.taskType)) return null;

  const linked = Number(task.erpTaskId) > 0;
  const email = user.employee?.email?.trim().toLowerCase();
  const engineer = task.engineerAssignments?.find((row) =>
    Number(row.manageEmployeeID) === employeeId ||
    Number(row.hrmsEmployeeId) === employeeId ||
    Boolean(email && (row.engineerEmail || row.email)?.trim().toLowerCase() === email),
  );
  const assigned = linked
    ? Boolean(engineer)
    : Boolean(engineer || task.assignments?.some((row) => Number(row.manageEmployeeID) === employeeId));
  if (!assigned) return null;

  const punchHistory = (task.sitePunches ?? [])
    .filter((punch) =>
      (punch.kind === "in" || punch.kind === "out") &&
      Number.isFinite(Date.parse(punch.at)) &&
      (!linked || Number(punch.employeeID) === employeeId),
    )
    .sort((a, b) => Date.parse(b.at) - Date.parse(a.at) || b.id - a.id);
  const latest = punchHistory[0];
  const kind = latest?.kind === "in" ? "checkout" : "checkin";
  const status = (engineer?.assignmentStatus || engineer?.status || "").replace(/[\s_-]+/g, "").toLowerCase();
  const assignmentPending = ["pending", "reschedulerejected", "reschedulerequested", "reschedulerequest"].includes(status)
    || engineer?.requiresAccept === true || engineer?.showInRequests === true
    || task.pendingAssignmentHrmsEmployeeIds?.some((id) => Number(id) === employeeId);

  let unavailable: string | undefined;
  if (!Array.isArray(task.sitePunches)) {
    unavailable = "Couldn’t verify the site visit history.";
  } else if (inactiveStatuses.has(task.status?.trim().toLowerCase() ?? "")) {
    unavailable = "This task is closed for site punches.";
  } else if (assignmentPending) {
    unavailable = "Complete the assignment request on the website before recording a site visit.";
  } else if (linked && kind === "checkin" && Number(engineer?.visitSequence) === 1) {
    unavailable = "This check-in requires a selfie. Complete it on the website, then refresh here.";
  }

  return {
    kind,
    unavailable,
    latest,
    lastCheckIn: punchHistory.find((punch) => punch.kind === "in"),
    lastCheckOut: punchHistory.find((punch) => punch.kind === "out"),
  } as const;
}

async function getSiteLocation() {
  let permission = await Location.getForegroundPermissionsAsync();
  if (!permission.granted && permission.canAskAgain) {
    permission = await Location.requestForegroundPermissionsAsync();
  }
  if (!permission.granted) throw new Error("Allow location access in Settings to record a site visit.");
  if (!(await Location.hasServicesEnabledAsync())) throw new Error("Turn on location services and try again.");

  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const location = await Promise.race([
      Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High }),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error("Couldn’t get your location. Move to an open area and try again.")), 20_000);
      }),
    ]);
    const { latitude, longitude, accuracy } = location.coords;
    if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) {
      throw new Error("Couldn’t verify your location. Try again.");
    }
    return { latitude, longitude, accuracyMeters: accuracy != null && Number.isFinite(accuracy) && accuracy >= 0 ? accuracy : undefined };
  } finally {
    if (timer) clearTimeout(timer);
  }
}

function punchError(error: unknown) {
  if (!(error instanceof ApiError)) return "Couldn’t confirm the site punch. Refresh before trying again.";
  const data = error.data as { code?: string } | null;
  if (data?.code === "OUTSIDE_GEOFENCE") return "You’re outside the visit location. Move to the assigned site and try again.";
  if (error.status === 401) return "Sign in again to record a site visit.";
  if (error.status === 403 || error.status === 404) return "This site visit is no longer available to you.";
  if (error.status === 400 && /selfie is required/i.test(error.message)) {
    return "This check-in requires a selfie. Complete it on the website.";
  }
  return "Couldn’t confirm the site punch. Refresh before trying again.";
}

export default function TaskSiteVisitCard({ taskId }: { taskId: number }) {
  const { user, accessToken } = useAuth();
  const { colors } = useTheme();
  const queryClient = useQueryClient();
  const styles = createStyles(colors);
  const employeeId = user?.employee?.id;
  const key = ["tasks", "detail", taskId, user?.id, employeeId, user?.companyID] as const;
  const enabled = Boolean(user && employeeId && accessToken);
  const query = useQuery({
    queryKey: key,
    enabled,
    queryFn: ({ signal }) => {
      if (!user || !accessToken) throw new Error("Sign in to view this visit.");
      return getTaskProject(taskId, user, accessToken, signal);
    },
    staleTime: 0,
    retry: false,
  });
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState("");
  const busyRef = useRef(false);
  const focusRef = useRef(false);
  const refetch = query.refetch;

  useFocusEffect(useCallback(() => {
    focusRef.current = true;
    if (enabled) void refetch({ cancelRefetch: false });
    return () => { focusRef.current = false; };
  }, [enabled, refetch]));

  const state = query.data && user ? siteVisitState(query.data, user) : null;

  async function submit() {
    if (!state || state.unavailable || !user || !accessToken || busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setFeedback("");

    try {
      let location: Awaited<ReturnType<typeof getSiteLocation>>;
      try {
        location = await getSiteLocation();
      } catch (error) {
        setFeedback(error instanceof Error ? error.message : "Couldn’t get your location.");
        return;
      }
      if (!focusRef.current) return;

      const { data: task } = await refetch({ cancelRefetch: false, throwOnError: true });
      if (!focusRef.current || !task) return;
      const current = siteVisitState(task, user);
      if (!current || current.unavailable || current.kind !== state.kind || current.latest?.id !== state.latest?.id) {
        setFeedback(current?.unavailable || "This visit changed. Check the latest status before trying again.");
        return;
      }

      const updated = await recordTaskSitePunch(task, current.kind, location, user, accessToken);
      if (updated && Number(updated.id) === taskId) queryClient.setQueryData(key, updated);
      setFeedback(current.kind === "checkin" ? "Site check-in recorded." : "Site checkout recorded.");
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: key }),
        queryClient.invalidateQueries({ queryKey: ["tasks", "list"] }),
        queryClient.invalidateQueries({ queryKey: ["task-chats", task.id] }),
      ]);
    } catch (error) {
      setFeedback(punchError(error));
      void refetch({ cancelRefetch: false });
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  if (!enabled || (!state && query.data && !query.isError)) return null;
  const checking = query.isLoading || (query.isFetching && !state);
  const unavailable = query.isError || query.isPaused;
  const canSubmit = state && !state.unavailable && !busy && !unavailable && !query.isFetching;

  return (
    <View style={styles.card}>
      <View style={styles.heading}>
        <Ionicons name="location-outline" size={20} color={colors.primary} accessible={false} />
        <Text accessibilityRole="header" style={styles.title}>Site Visit Attendance</Text>
      </View>
      {checking ? <ActivityIndicator color={colors.primary} accessibilityLabel="Loading site visit" /> : null}
      {state?.lastCheckIn ? <Text style={styles.body}>Checked in · {new Date(state.lastCheckIn.at).toLocaleString()}</Text> : null}
      {state?.lastCheckOut ? <Text style={styles.body}>Checked out · {new Date(state.lastCheckOut.at).toLocaleString()}</Text> : null}
      {state?.unavailable ? <Text style={styles.body}>{state.unavailable}</Text> : null}
      {feedback ? <Text accessibilityRole="alert" style={styles.body}>{feedback}</Text> : null}
      {unavailable ? <Text style={styles.body}>Couldn’t load the latest site visit status.</Text> : null}
      {state && !state.unavailable && !unavailable ? (
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ disabled: !canSubmit, busy }}
          disabled={!canSubmit}
          onPress={() => void submit()}
          style={[styles.button, !canSubmit && styles.disabled]}
        >
          {busy ? <ActivityIndicator color={colors.white} /> : (
            <Text style={styles.buttonLabel}>{state.kind === "checkin" ? "Check in at site" : "Check out of site"}</Text>
          )}
        </Pressable>
      ) : null}
      {!checking && (unavailable || state?.unavailable) ? (
        <Pressable accessibilityRole="button" disabled={busy || query.isFetching} onPress={() => void refetch()} style={styles.retry}>
          <Text style={styles.retryLabel}>Refresh site visit</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

function createStyles(colors: ReturnType<typeof useTheme>["colors"]) {
  return StyleSheet.create({
    card: { padding: 16, gap: 10, borderRadius: 18, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
    heading: { flexDirection: "row", alignItems: "center", gap: 8 },
    title: { flex: 1, fontSize: 16, fontWeight: "800", color: colors.textPrimary },
    body: { color: colors.textSecondary, fontSize: 14, lineHeight: 21 },
    button: { minHeight: 46, alignItems: "center", justifyContent: "center", borderRadius: 12, paddingHorizontal: 14, backgroundColor: colors.primary },
    disabled: { opacity: 0.6 },
    buttonLabel: { color: colors.white, fontSize: 14, fontWeight: "800" },
    retry: { minHeight: 44, alignSelf: "flex-start", justifyContent: "center" },
    retryLabel: { color: colors.primary, fontWeight: "700", fontSize: 14 },
  });
}
