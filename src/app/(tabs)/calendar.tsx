
import DateTimePicker from "@react-native-community/datetimepicker";
import { Ionicons } from "@expo/vector-icons";
import { useQuery } from "@tanstack/react-query";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ApiError,
  apiRequest,
  formatReadableErrorReason,
  isModuleAccessDeniedError,
} from "../../api/client";

import {
  ActivityIndicator,
  Alert,
  Image,
  Keyboard,
  Modal,
  Platform,
  Pressable,
  KeyboardAvoidingView,
  ScrollView,
  StyleSheet,
  View,
} from "react-native";
import LoadingSkeleton from "../../components/LoadingSkeleton";
import type { AttendancePunchRecord } from "../../api/attendance";

import { SafeAreaView } from "react-native-safe-area-context";

import type { LeaveRequest } from "../../api/leave";
import {
  getEmployeeRosterDays,
  getEmployeeWorkShift,
  type ManagerRosterDay,
} from "../../api/managerRoster";
import type { TaskProject } from "../../api/tasks";
import {
  AppText as Text,
  AppTextInput as TextInput,
} from "../../components/InterTypography";
import { useAuth } from "../../auth/AuthProvider";
import {
  useAttendanceMonth,
  useAttendancePunches,
} from "../../hooks/useAttendance";
import { useHolidays } from "../../hooks/useHolidays";
import { useLeaveRequests } from "../../hooks/useLeave";
import { useTasks } from "../../hooks/useTasks";
import { useCompanySubscription } from "../../hooks/useCompanySubscription";
import { useWeeklyOff } from "../../hooks/useWeeklyOff";
import { useTheme } from "../../theme/ThemeProvider";
import { useFocusEffect, useRouter } from "expo-router";

type EventType = "attendance" | "leave" | "holiday" | "weeklyOff" | "roster" | "visit" | "task" | "todo";

type CalendarEvent = {
  id: string;
  type: EventType;
  title: string;
  detail: string;
};

type CalendarTodoItem = {
  id: number;
  dateKey: string;
  text: string;
  dueTime: string | null;
  done: boolean;
};

type CalendarTodoStore = Record<string, CalendarTodoItem[]>;

const calendarTodosPath = "/calendar-todos";

type CalendarColors = ReturnType<typeof useTheme>["colors"];

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

// A red disc with transparent corners for the selected date.
const SELECTED_DATE_MARKER = {
  uri: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAACAAAAAgBAMAAACBVGfHAAAAMFBMVEW5HBy5HBy5HBy5HBy5HBy5HBy5HBy5HBy5HBy5HBy5HBy5HBy5HBy5HBy5HBy5HBzwqaPMAAAAD3RSTlMAESIzRFVmd4iZqrvM3e5GKvWZAAACK0lEQVR4AQEgAt/9AAAAAAAAACSIiEIAAAAAAAAAAAAAAAKM/////8ggAAAAAAAAAAABj/////////gQAAAAAAAAAE7//////////+QAAAAAAAAG/////////////2AAAAAAAG//////////////9gAAAAAE////////////////QAAAAB7////////////////hAAAAj/////////////////gAAAL//////////////////yAACP//////////////////gAAM///////////////////AAC////////////////////IAT///////////////////9ACP///////////////////4AI////////////////////gAj///////////////////+ACP///////////////////4AE////////////////////QAL///////////////////8gAM///////////////////AAAj//////////////////4AAAv//////////////////IAAAj/////////////////gAAAAe////////////////4QAAAAT///////////////9AAAAAAG//////////////9gAAAAAABv////////////9gAAAAAAAATv//////////5AAAAAAAAAABj/////////gQAAAAAAAAAAACjP/////IIAAAAAAAAAAAAAAAJIiIQgAAAAAAAFy9eR5FQ1LUAAAAAElFTkSuQmCC",
};

const EVENT_LEGEND: { type: EventType; label: string }[] = [
  { type: "roster", label: "Roster" },
  { type: "leave", label: "Leave" },
  { type: "task", label: "Task" },
  { type: "todo", label: "ToDo" },
];

function toDateKey(date: Date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");

  return `${year}-${month}-${day}`;
}

function getDateKey(value?: string | null) {
  if (!value) return "";

  const match = value.slice(0, 10).match(/^(\d{4})-(\d{2})-(\d{2})$/);

  if (!match) return "";

  const date = new Date(
    Number(match[1]),
    Number(match[2]) - 1,
    Number(match[3]),
  );

  if (Number.isNaN(date.getTime()) || toDateKey(date) !== match[0]) {
    return "";
  }

  return match[0];
}

function getDateRange(start: string, end: string) {
  const dates: string[] = [];

  const startDate = new Date(`${start}T00:00:00`);
  const endDate = new Date(`${end}T00:00:00`);

  if (
    Number.isNaN(startDate.getTime()) ||
    Number.isNaN(endDate.getTime()) ||
    start > end
  ) {
    return dates;
  }

  const cursor = new Date(startDate);

  while (cursor.getTime() <= endDate.getTime()) {
    dates.push(toDateKey(cursor));
    cursor.setDate(cursor.getDate() + 1);
  }

  return dates;
}

function getApprovedLeaveDates(request: LeaveRequest) {
  if (request.status === "Partially Approved") {
    let raw: unknown = request.dayStatuses;

    if (typeof raw === "string") {
      try {
        raw = JSON.parse(raw);
      } catch {
        return [];
      }
    }

    if (!Array.isArray(raw)) return [];

    return raw.flatMap((item: unknown) => {
      if (!item || typeof item !== "object") return [];

      const day = item as {
        date?: unknown;
        status?: unknown;
      };

      const date = getDateKey(typeof day.date === "string" ? day.date : null);

      const status = typeof day.status === "string" ? day.status.trim() : "";

      return date && status ? [{ date, status }] : [];
    });
  }

  if (request.status === "Approved" || request.status === "Accepted") {
    return getDateRange(request.fromDateKey, request.toDateKey).map((date) => ({
      date,
      status: request.status,
    }));
  }

  return [];
}

function addCalendarEvent(
  events: Record<string, CalendarEvent[]>,
  date: string,
  event: CalendarEvent,
) {
  if (!date) return;

  const existing = events[date] ?? [];
  events[date] = [...existing, event];
}

function getEventColor(type: EventType, colors: CalendarColors) {
  switch (type) {
    case "attendance":
      return colors.success;
    case "leave":
      return colors.success;
    case "holiday":
      return colors.danger;
    case "weeklyOff":
      return colors.warning;
    case "roster":
      return colors.primary;
    case "visit":
      return colors.textSecondary;
    case "task":
      return colors.warning;
    case "todo":
      return "#0284C7";
  }
}

function getEventIcon(type: EventType): keyof typeof Ionicons.glyphMap {
  switch (type) {
    case "attendance":
      return "time-outline";
    case "leave":
      return "calendar-outline";
    case "holiday":
      return "sunny-outline";
    case "weeklyOff":
      return "bed-outline";
    case "roster":
      return "calendar-outline";
    case "visit":
      return "location-outline";
    case "task":
      return "clipboard-outline";
    case "todo":
      return "list-outline";
  }
}

function formatFullDate(value: string) {
  const date = new Date(`${value}T00:00:00`);

  if (Number.isNaN(date.getTime())) return value;

  return date.toLocaleDateString("en-IN", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  });
}

function formatPunchTime(value: string) {
  const date = new Date(value);

  if (Number.isNaN(date.getTime())) return "--:--";

  const hours = date.getUTCHours();
  const minutes = String(date.getUTCMinutes()).padStart(2, "0");
  const period = hours >= 12 ? "PM" : "AM";
  const displayHour = hours % 12 || 12;

  return `${displayHour}:${minutes} ${period}`;
}

function getPunchLabel(type: string) {
  switch (type) {
    case "CHECK_IN":
      return "Check in";
    case "CHECK_OUT":
      return "Check out";
    case "BREAK_IN":
      return "Break in";
    case "BREAK_OUT":
      return "Break out";
    default:
      return type.replace(/_/g, " ");
  }
}

function getPunchIcon(type: string): keyof typeof Ionicons.glyphMap {
  switch (type) {
    case "CHECK_IN":
      return "log-in-outline";
    case "CHECK_OUT":
      return "log-out-outline";
    case "BREAK_IN":
      return "cafe-outline";
    case "BREAK_OUT":
      return "play-outline";
    default:
      return "time-outline";
  }
}

function getPunchLocation(record: AttendancePunchRecord) {
  if (record.address?.trim()) {
    return record.address.trim();
  }

  if (record.latitude != null && record.longitude != null) {
    return `${record.latitude.toFixed(5)}, ${record.longitude.toFixed(5)}`;
  }

  return "Location not available";
}

function formatMonth(value: Date) {
  return value.toLocaleDateString("en-IN", {
    month: "long",
    year: "numeric",
  });
}

function isSiteVisit(task: TaskProject) {
  return /site visit|customer visit/i.test(task.taskType ?? "");
}

function buildCalendarEvents(
  attendance: {
    id: number;
    date: string;
    checkIn: string | null;
    checkOut: string | null;
    workHours: string;
  }[],
  leaveRequests: LeaveRequest[],
  holidays: {
    id: number | string;
    name: string;
    startDate: string;
    endDate?: string | null;
  }[],
  weeklyOffs: {
    id: number;
    date: string;
  }[],
  rosterDays: ManagerRosterDay[],
  tasks: TaskProject[],
  calendarTodos: CalendarTodoStore,
) {
  const events: Record<string, CalendarEvent[]> = {};

  attendance.forEach((item) => {
    const date = getDateKey(item.date);

    addCalendarEvent(events, date, {
      id: `attendance-${item.id}`,
      type: "attendance",
      title: "Attendance marked",
      detail: `In: ${item.checkIn ?? "--:--"} · Out: ${
        item.checkOut ?? "--:--"
      } · Work: ${item.workHours}`,
    });
  });

  leaveRequests.forEach((request) => {
    getApprovedLeaveDates(request).forEach((day) => {
      addCalendarEvent(events, day.date, {
        id: `leave-${request.id}-${day.date}`,
        type: "leave",
        title: `${request.type} leave`,
        detail: `${request.status} · ${day.status}`,
      });
    });
  });

  holidays.forEach((holiday) => {
    const start = getDateKey(holiday.startDate);
    const end = getDateKey(holiday.endDate ?? holiday.startDate);

    getDateRange(start, end).forEach((date) => {
      addCalendarEvent(events, date, {
        id: `holiday-${holiday.id}-${date}`,
        type: "holiday",
        title: holiday.name,
        detail: "Public holiday",
      });
    });
  });

  weeklyOffs.forEach((item) => {
    const date = getDateKey(item.date);

    addCalendarEvent(events, date, {
      id: `weekly-off-${item.id}`,
      type: "weeklyOff",
      title: "Weekly off",
      detail: "Scheduled weekly off",
    });
  });

  rosterDays.forEach((day) => {
    addCalendarEvent(events, getDateKey(day.workDate), {
      id: `roster-${day.id}`,
      type: "roster",
      ...getRosterDayLabel(day),
    });
  });

  tasks.forEach((task) => {
    if (isSiteVisit(task)) {
      addCalendarEvent(events, getDateKey(task.scheduleDateTime ?? task.dueAt ?? task.dueDate), {
        id: `visit-${task.id}`,
        type: "visit",
        title: task.taskName?.trim() || `Visit #${task.id}`,
        detail: task.site?.branchName || task.site?.city || "Scheduled site visit",
      });
      return;
    }

    addCalendarEvent(events, getDateKey(task.dueAt ?? task.dueDate ?? task.scheduleDateTime), {
      id: `task-${task.id}`,
      type: "task",
      title: task.taskName?.trim() || "Task",
      detail: task.status?.trim() || "Due on this date",
    });
  });

  Object.entries(calendarTodos).forEach(([date, todos]) => {
    todos.forEach((todo) => {
      addCalendarEvent(events, date, {
        id: `todo-${todo.id}`,
        type: "todo",
        title: todo.text,
        detail: todo.done ? "Completed" : todo.dueTime ?? "To do",
      });
    });
  });

  return events;
}

function getRosterDayLabel(day: ManagerRosterDay) {
  switch (day.dayType) {
    case "WEEKLY_OFF":
      return { title: "Weekly off", detail: "Rostered day off" };
    case "LEAVE":
      return { title: "Leave", detail: day.leaveType || "Rostered leave" };
    case "WORK":
      return { title: day.workShift?.workShiftName?.trim() || "Work shift", detail: "Rostered work day" };
  }
}

export default function CalendarScreen() {
  const router = useRouter();
  const { colors, theme } = useTheme();
  const { user, accessToken } = useAuth();
  const employeeId = user?.employee?.id ?? 0;
  const styles = createStyles(colors);

  const [visibleMonth, setVisibleMonth] = useState(
    () => new Date(new Date().getFullYear(), new Date().getMonth(), 1),
  );

  const [selectedDate, setSelectedDate] = useState(() => toDateKey(new Date()));

  const [activeDaySection, setActiveDaySection] = useState<
    "events" | "punches" | "sites" | "roster" | "todo"
  >("punches");

  const [todoDraft, setTodoDraft] = useState("");
  const [todoTime, setTodoTime] = useState("");
  const [todoPickerTime, setTodoPickerTime] = useState<Date | null>(null);
  const [editingTodoId, setEditingTodoId] = useState<number | null>(null);
  const [editingTodoDraft, setEditingTodoDraft] = useState("");
  const [todoSaving, setTodoSaving] = useState(false);
  const todoActionInProgress = useRef(false);

  const todos = useQuery({
    queryKey: ["calendar-todos", employeeId],
    enabled: Boolean(employeeId && accessToken),
    queryFn: async ({ signal }) => {
      const result = await apiRequest<CalendarTodoItem[]>(calendarTodosPath, {
        token: accessToken,
        signal,
        cache: "no-store",
      });
      if (!Array.isArray(result)) throw new Error("The server returned an invalid ToDo list.");
      return result;
    },
  });
  const { refetch: refreshTodos } = todos;
  useFocusEffect(useCallback(() => {
    if (accessToken && employeeId) void refreshTodos();
  }, [accessToken, employeeId, refreshTodos]));

  const calendarTodos = useMemo(() => {
    const byDate: CalendarTodoStore = {};
    for (const todo of todos.data ?? []) {
      (byDate[todo.dateKey] ??= []).push(todo);
    }
    return byDate;
  }, [todos.data]);

  useEffect(() => {
    setEditingTodoId(null);
    setTodoDraft("");
    setTodoTime("");
    setTodoPickerTime(null);
    setEditingTodoDraft("");
  }, [selectedDate, employeeId]);
  const fromDate = toDateKey(
    new Date(visibleMonth.getFullYear(), visibleMonth.getMonth(), 1),
  );

  const toDate = toDateKey(
    new Date(visibleMonth.getFullYear(), visibleMonth.getMonth() + 1, 0),
  );

  const attendanceQuery = useAttendanceMonth(fromDate, toDate);

  const punchQuery = useAttendancePunches(selectedDate);
  const leaveQuery = useLeaveRequests();
  const holidayQuery = useHolidays();
  const weeklyOffQuery = useWeeklyOff();
  const { hasModule } = useCompanySubscription();
  const showTasks = hasModule("TASK");
  const taskQuery = useTasks({ page: 1, limit: 100, enabled: showTasks });
  const workShiftQuery = useQuery({
    queryKey: ["employee-work-shift", employeeId],
    queryFn: ({ signal }) => getEmployeeWorkShift(employeeId, accessToken, signal),
    enabled: Boolean(employeeId && accessToken),
    staleTime: 30_000,
  });
  const rosterQuery = useQuery({
    queryKey: ["employee-roster-days", employeeId],
    queryFn: () => getEmployeeRosterDays(employeeId, accessToken),
    enabled: Boolean(employeeId && accessToken),
    staleTime: 30_000,
  });

  const attendance = attendanceQuery.data ?? [];
  const leaveRequests = leaveQuery.data ?? [];
  const holidays = holidayQuery.data ?? [];
  const weeklyOffs = weeklyOffQuery.data ?? [];
  const rosterDays = rosterQuery.data ?? [];
  const siteVisits = useMemo(
    () => (taskQuery.data?.items ?? []).filter(isSiteVisit),
    [taskQuery.data?.items],
  );

  const eventMap = useMemo(
    () =>
      buildCalendarEvents(
        attendance,
        leaveRequests,
        holidays,
        weeklyOffs,
        rosterDays,
        taskQuery.data?.items ?? [],
        calendarTodos,
      ),
    [attendance, leaveRequests, holidays, weeklyOffs, rosterDays, taskQuery.data?.items, calendarTodos],
  );

  const rosterByDate = new Map(
    rosterDays.map((day) => [getDateKey(day.workDate), day]),
  );
  const assignedShift = workShiftQuery.data;
  const shiftDays = assignedShift?.isRotating ? undefined : assignedShift?.workShiftDay;

  const selectedEvents = eventMap[selectedDate] ?? [];

  const selectedRosterDays = rosterDays.filter((day) => getDateKey(day.workDate) === selectedDate);
  const selectedSiteVisits = siteVisits.filter(
    (visit) => getDateKey(visit.scheduleDateTime ?? visit.dueAt ?? visit.dueDate) === selectedDate,
  );

  const selectedDateTodos = calendarTodos[selectedDate] ?? [];

  const saveTodoChange = async (
    method: "POST" | "PATCH" | "DELETE",
    todoId?: number,
    body?: { text?: string; dateKey?: string; dueTime?: string; done?: boolean },
  ) => {
    if (!accessToken || !employeeId || todoActionInProgress.current) return false;

    todoActionInProgress.current = true;
    setTodoSaving(true);
    try {
      await apiRequest(todoId === undefined ? calendarTodosPath : `${calendarTodosPath}/${todoId}`, {
        method,
        token: accessToken,
        body: body ? JSON.stringify(body) : undefined,
      });
      await refreshTodos();
      return true;
    } catch (error) {
      Alert.alert("Unable to update ToDo", error instanceof Error ? error.message : "Please try again.");
      return false;
    } finally {
      todoActionInProgress.current = false;
      setTodoSaving(false);
    }
  };

  const openTodoTimePicker = () => {
    Keyboard.dismiss();
    const time = new Date();
    if (todoTime) {
      const [hours, minutes] = todoTime.split(":").map(Number);
      time.setHours(hours, minutes, 0, 0);
    }
    setTodoPickerTime(time);
  };

  const confirmTodoTime = (date: Date) => {
    const hours = String(date.getHours()).padStart(2, "0");
    const minutes = String(date.getMinutes()).padStart(2, "0");
    setTodoTime(`${hours}:${minutes}`);
    setTodoPickerTime(null);
  };

  const addCalendarTodo = async () => {
    const text = todoDraft.trim();
    if (!text) return;
    const dueTime = todoTime.trim();
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(dueTime)) {
      if (Platform.OS === "web") {
        Alert.alert("Reminder time required", "Enter a time in 24-hour format, such as 14:30.");
      } else {
        openTodoTimePicker();
      }
      return;
    }

    if (await saveTodoChange("POST", undefined, { dateKey: selectedDate, dueTime, text })) {
      setTodoDraft("");
      setTodoTime("");
    }
  };

  const saveEditedCalendarTodo = async () => {
    const text = editingTodoDraft.trim();
    if (!text || editingTodoId === null) return;
    if (await saveTodoChange("PATCH", editingTodoId, { text })) {
      setEditingTodoId(null);
      setEditingTodoDraft("");
    }
  };

  const firstWeekday = new Date(
    visibleMonth.getFullYear(),
    visibleMonth.getMonth(),
    1,
  ).getDay();

  const daysInMonth = new Date(
    visibleMonth.getFullYear(),
    visibleMonth.getMonth() + 1,
    0,
  ).getDate();

  const calendarCells: (number | null)[] = [
    ...Array.from({ length: firstWeekday }, () => null),
    ...Array.from({ length: daysInMonth }, (_, index) => index + 1),
  ];

  while (calendarCells.length % 7 !== 0) {
    calendarCells.push(null);
  }

  const calendarErrors = [
    attendanceQuery.isError ? { label: "Attendance", error: attendanceQuery.error } : null,
    leaveQuery.isError ? { label: "Leave", error: leaveQuery.error } : null,
    holidayQuery.isError ? { label: "Holidays", error: holidayQuery.error } : null,
    weeklyOffQuery.isError ? { label: "Weekly off", error: weeklyOffQuery.error } : null,
    workShiftQuery.isError ? { label: "Work shift", error: workShiftQuery.error } : null,
    rosterQuery.isError ? { label: "Roster", error: rosterQuery.error } : null,
  ].filter((entry): entry is { label: string; error: Error } => entry !== null);

  const hasError = calendarErrors.length > 0;
  const calendarWarningMessage = (() => {
    if (calendarErrors.length === 0) return "";
    const labels = calendarErrors.map((entry) => entry.label).join(", ");
    const reason = formatReadableErrorReason(
      calendarErrors[0].error,
      "Please check your connection and try again later.",
    );
    return `Could not load ${labels}: ${reason}`;
  })();

  const isTaskPermissionError =
    showTasks &&
    taskQuery.isError &&
    (isModuleAccessDeniedError(taskQuery.error) ||
      (taskQuery.error instanceof ApiError && taskQuery.error.status === 403));

  const siteVisitsErrorMessage = (() => {
    if (!taskQuery.isError) return "";
    if (isModuleAccessDeniedError(taskQuery.error)) {
      return "Task access is not enabled for your account.";
    }
    return formatReadableErrorReason(
      taskQuery.error,
      "Unable to load site visits right now.",
    );
  })();

  const isLoading =
    attendanceQuery.isLoading ||
    leaveQuery.isLoading ||
    holidayQuery.isLoading ||
    weeklyOffQuery.isLoading ||
    rosterQuery.isLoading ||
    taskQuery.isLoading;

  const changeMonth = (offset: number) => {
    const nextMonth = new Date(
      visibleMonth.getFullYear(),
      visibleMonth.getMonth() + offset,
      1,
    );

    setVisibleMonth(nextMonth);
    setSelectedDate(toDateKey(nextMonth));
  };

  const goToToday = useCallback(() => {
    const today = new Date();

    setVisibleMonth(new Date(today.getFullYear(), today.getMonth(), 1));
    setSelectedDate(toDateKey(today));
  }, []);

  useFocusEffect(goToToday);

  return (
    <SafeAreaView style={styles.safeArea} edges={["top", "left", "right"]}>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === "ios" ? "padding" : "height"}
      >
        <ScrollView
          showsVerticalScrollIndicator={false}
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
          scrollsChildToFocus
        >
          <View style={styles.header}>
            <Pressable
              onPress={() => router.replace("/(tabs)")}
              style={styles.backButton}
              accessibilityRole="button"
              accessibilityLabel="Back to Home"
            >
              <Ionicons
                name="arrow-back"
                size={21}
                color={colors.textPrimary}
              />
            </Pressable>

            <View style={styles.headerIcon}>
              <Ionicons name="calendar" size={24} color={colors.primary} />
            </View>

            <View style={styles.headerText}>
              <Text style={styles.title}>Calendar</Text>
            </View>
          </View>

          {hasError ? (
            <View style={styles.warningBanner}>
              <Ionicons
                name="alert-circle-outline"
                size={18}
                color={colors.warning}
              />
              <Text style={styles.warningText}>
                {calendarWarningMessage}
              </Text>
            </View>
          ) : null}

          <View style={styles.monthHeader}>
            <Pressable
              onPress={() => changeMonth(-1)}
              style={styles.monthArrow}
              accessibilityRole="button"
              accessibilityLabel="Previous month"
            >
              <Ionicons
                name="chevron-back"
                size={21}
                color={colors.textPrimary}
              />
            </Pressable>

            <Text style={styles.monthTitle}>{formatMonth(visibleMonth)}</Text>

            <Pressable
              onPress={() => changeMonth(1)}
              style={styles.monthArrow}
              accessibilityRole="button"
              accessibilityLabel="Next month"
            >
              <Ionicons
                name="chevron-forward"
                size={21}
                color={colors.textPrimary}
              />
            </Pressable>

            <Pressable onPress={goToToday} style={styles.todayButton}>
              <Text style={styles.todayButtonText}>Today</Text>
            </Pressable>
          </View>

          <View style={styles.calendarCard}>
            <View style={styles.weekdayRow}>
              {WEEKDAYS.map((day) => (
                <View key={day} style={styles.weekdayCell}>
                  <Text style={styles.weekdayText}>{day}</Text>
                </View>
              ))}
            </View>

            <View style={styles.daysGrid}>
              {calendarCells.map((day, index) => {
                if (day === null) {
                  return (
                    <View key={`empty-${index}`} style={styles.emptyDay} />
                  );
                }

                const date = toDateKey(
                  new Date(
                    visibleMonth.getFullYear(),
                    visibleMonth.getMonth(),
                    day,
                  ),
                );

                const isSelected = selectedDate === date;
                const dayEvents = eventMap[date] ?? [];
                const weekday = new Date(`${date}T00:00:00`).getDay();
                const shiftDay = shiftDays?.find(
                  ({ weekDay }) =>
                    weekDay?.trim().slice(0, 3).toLowerCase() === WEEKDAYS[weekday].toLowerCase(),
                );
                const rosterDay = rosterByDate.get(date);
                const isWeeklyOff =
                  rosterDay?.dayType === "WEEKLY_OFF" ||
                  (rosterDay?.dayType !== "WORK" &&
                    (shiftDay?.weeklyOff ??
                      dayEvents.some(({ type }) => type === "weeklyOff")));
                const isDayOff =
                  isWeeklyOff || dayEvents.some(({ type }) => type === "holiday");

                const markedEvents = EVENT_LEGEND.filter(({ type }) =>
                  dayEvents.some((event) => event.type === type),
                );

                return (
                  <Pressable
                    key={date}
                    onPress={() => {
                      setSelectedDate(date);
                    }}
                    style={({ pressed }) => [
                      styles.dayCell,
                      pressed && styles.dayPressed,
                    ]}
                    accessibilityRole="button"
                    accessibilityState={{ selected: isSelected }}
                    accessibilityLabel={`${formatFullDate(date)}, ${dayEvents.length} events`}
                  >
                    <View style={styles.dayNumberContainer}>
                      {isSelected ? (
                        <Image
                          source={SELECTED_DATE_MARKER}
                          style={styles.selectedDayMarker}
                          accessible={false}
                        />
                      ) : null}
                      <Text
                        style={[
                          styles.dayNumber,
                          isSelected && styles.selectedDayNumber,
                          isDayOff && !isSelected && styles.dayOffNumber,
                        ]}
                      >
                        {day}
                      </Text>
                    </View>

                    <View style={styles.eventDots}>
                      {markedEvents.map(({ type }) => (
                        <View
                          key={type}
                          style={[
                            styles.eventDot,
                            { backgroundColor: getEventColor(type, colors) },
                          ]}
                        />
                      ))}
                    </View>
                  </Pressable>
                );
              })}
            </View>
          </View>

          <View style={styles.legend}>
            {EVENT_LEGEND.map(({ type, label }) => (
              <View key={type} style={styles.legendItem}>
                <View
                  style={[
                    styles.legendDot,
                    { backgroundColor: getEventColor(type, colors) },
                  ]}
                />
                <Text
                  style={styles.legendText}
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  minimumFontScale={0.8}
                >
                  {label}
                </Text>
              </View>
            ))}
          </View>

          <View style={styles.detailsSection}>
            <View style={styles.daySectionTabs}>
              {(
                [
                  { id: "punches", label: "Attendance", icon: "time-outline" },
                  { id: "sites", label: "Visits", icon: "location-outline" },
                  { id: "roster", label: "Roster", icon: "calendar-outline" },
                  { id: "todo", label: "ToDo", icon: "list-outline" },
                ] as const
              ).filter((section) => section.id !== "sites" || showTasks).map((section) => {
                const active = (activeDaySection === "sites" && !showTasks ? "punches" : activeDaySection) === section.id;

                return (
                  <Pressable
                    key={section.id}
                    onPress={() => setActiveDaySection(section.id)}
                    style={[
                      styles.daySectionTab,
                      active && styles.daySectionTabActive,
                    ]}
                    accessibilityRole="button"
                    accessibilityState={{ selected: active }}
                  >
                    <Ionicons
                      name={section.icon}
                      size={13}
                      color={active ? colors.primary : colors.textSecondary}
                    />

                    <Text
                      numberOfLines={1}
                      style={[
                        styles.daySectionTabText,
                        active && styles.daySectionTabTextActive,
                      ]}
                    >
                      {section.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            <View style={styles.sheetScroll}>
              {activeDaySection === "events" ? (
                <>
                  <View style={styles.punchSectionHeader}>
                    <Text style={styles.punchSectionTitle}>
                      Events for this date
                    </Text>
                    <Text style={styles.punchCount}>
                      {selectedEvents.length} events
                    </Text>
                  </View>

                  {selectedEvents.length === 0 ? (
                    <View style={styles.punchEmpty}>
                      <Ionicons
                        name="calendar-clear-outline"
                        size={30}
                        color={colors.textSecondary}
                      />
                      <Text style={styles.punchEmptyTitle}>
                        No events recorded
                      </Text>
                      <Text style={styles.punchEmptyText}>
                        There are no calendar events recorded for this date.
                      </Text>
                    </View>
                  ) : (
                    <View style={styles.eventList}>
                      {selectedEvents.map((event) => {
                        const eventColor = getEventColor(event.type, colors);

                        return (
                          <View key={event.id} style={styles.eventCard}>
                            <View
                              style={[
                                styles.eventIcon,
                                { backgroundColor: `${eventColor}18` },
                              ]}
                            >
                              <Ionicons
                                name={getEventIcon(event.type)}
                                size={20}
                                color={eventColor}
                              />
                            </View>

                            <View style={styles.eventInfo}>
                              <Text style={styles.eventTitle}>
                                {event.title}
                              </Text>
                              <Text style={styles.eventDetail}>
                                {event.detail}
                              </Text>
                            </View>
                          </View>
                        );
                      })}
                    </View>
                  )}
                </>
              ) : (activeDaySection === "punches" || (activeDaySection === "sites" && !showTasks)) ? (
                <>
                  <View style={styles.punchSectionHeader}>
                    <Text style={styles.punchSectionTitle}>
                      Attendance punches
                    </Text>

                    <Text style={styles.punchCount}>
                      {punchQuery.data?.length ?? 0} records
                    </Text>
                  </View>

                  {punchQuery.isLoading ? (
                    <LoadingSkeleton label="Loading attendance punches" count={2} />
                  ) : punchQuery.isError ? (
                    <View style={styles.punchEmpty}>
                      <Ionicons
                        name="alert-circle-outline"
                        size={28}
                        color={colors.warning}
                      />
                      <Text style={styles.punchEmptyText}>
                        Unable to load attendance punches.
                      </Text>

                      <Pressable
                        onPress={() => void punchQuery.refetch()}
                        style={styles.retryButton}
                      >
                        <Text style={styles.retryButtonText}>Try again</Text>
                      </Pressable>
                    </View>
                  ) : !punchQuery.data?.length ? (
                    <View style={styles.punchEmpty}>
                      <Ionicons
                        name="time-outline"
                        size={30}
                        color={colors.textSecondary}
                      />
                      <Text style={styles.punchEmptyTitle}>
                        No punches recorded
                      </Text>
                      <Text style={styles.punchEmptyText}>
                        No attendance punches were found for this date.
                      </Text>
                    </View>
                  ) : (
                    <View style={styles.punchList}>
                      {punchQuery.data.map((punch) => (
                        <View key={punch.id} style={styles.punchRow}>
                          <View style={styles.punchIcon}>
                            <Ionicons
                              name={getPunchIcon(punch.checkType)}
                              size={20}
                              color={colors.primary}
                            />
                          </View>

                          <View style={styles.punchContent}>
                            <View style={styles.punchTopRow}>
                              <Text style={styles.punchType}>
                                {getPunchLabel(punch.checkType)}
                              </Text>

                              <Text style={styles.punchTime}>
                                {formatPunchTime(punch.checkinTime)}
                              </Text>
                            </View>

                            <View style={styles.punchLocationRow}>
                              <Ionicons
                                name="location-outline"
                                size={13}
                                color={colors.textSecondary}
                              />
                              <Text style={styles.punchLocation}>
                                {getPunchLocation(punch)}
                              </Text>
                            </View>
                          </View>
                        </View>
                      ))}
                    </View>
                  )}
                </>
              ) : activeDaySection === "roster" ? (
                <>
                  <View style={styles.punchSectionHeader}>
                    <Text style={styles.punchSectionTitle}>Roster</Text>
                  </View>

                  {rosterQuery.isLoading ? (
                    <LoadingSkeleton label="Loading roster" count={1} />
                  ) : rosterQuery.isError ? (
                    <View style={styles.punchEmpty}>
                      <Text style={styles.punchEmptyTitle}>Couldn&apos;t load roster</Text>
                      <Pressable onPress={() => void rosterQuery.refetch()} accessibilityRole="button">
                        <Text style={styles.punchEmptyText}>Try again</Text>
                      </Pressable>
                    </View>
                  ) : selectedRosterDays.length === 0 ? (
                    <View style={styles.punchEmpty}>
                      <Ionicons name="calendar-outline" size={30} color={colors.textSecondary} />
                      <Text style={styles.punchEmptyTitle}>No roster for this day</Text>
                      <Text style={styles.punchEmptyText}>
                        There is no roster assignment for the selected date.
                      </Text>
                    </View>
                  ) : (
                    <View style={styles.dayTaskList}>
                      {selectedRosterDays.map((day) => {
                        const { title, detail } = getRosterDayLabel(day);

                        return (
                          <View key={day.id} style={styles.dayTaskCard}>
                            <View style={styles.dayTaskIcon}>
                              <Ionicons name="calendar-outline" size={19} color={colors.primary} />
                            </View>
                            <View style={styles.dayTaskInfo}>
                              <Text style={styles.dayTaskTitle}>{title}</Text>
                              <Text style={styles.dayTaskMeta}>{detail}</Text>
                            </View>
                          </View>
                        );
                      })}
                    </View>
                  )}
                </>
              ) : activeDaySection === "sites" ? (
                <>
                  <View style={styles.punchSectionHeader}>
                    <Text style={styles.punchSectionTitle}>Site visits</Text>
                    {!taskQuery.isLoading && !taskQuery.isError ? (
                      <Text style={styles.punchCount}>
                        {selectedSiteVisits.length} visits
                      </Text>
                    ) : null}
                  </View>

                  {taskQuery.isLoading ? (
                    <LoadingSkeleton label="Loading site visits" count={2} />
                  ) : taskQuery.isError ? (
                    <View style={styles.punchEmpty}>
                      <Ionicons
                        name={isTaskPermissionError ? "lock-closed-outline" : "alert-circle-outline"}
                        size={28}
                        color={isTaskPermissionError ? colors.textSecondary : colors.warning}
                      />
                      <Text style={styles.punchEmptyTitle}>
                        {isTaskPermissionError ? "Site visits unavailable" : "Couldn't load site visits"}
                      </Text>
                      <Text style={styles.punchEmptyText}>
                        {siteVisitsErrorMessage}
                      </Text>
                      {!isTaskPermissionError ? (
                        <Pressable
                          onPress={() => void taskQuery.refetch()}
                          style={styles.retryButton}
                          accessibilityRole="button"
                        >
                          <Text style={styles.retryButtonText}>Try again</Text>
                        </Pressable>
                      ) : null}
                    </View>
                  ) : selectedSiteVisits.length === 0 ? (
                    <View style={styles.punchEmpty}>
                      <Ionicons
                        name="location-outline"
                        size={30}
                        color={colors.textSecondary}
                      />
                      <Text style={styles.punchEmptyTitle}>
                        No site visits for this day
                      </Text>
                      <Text style={styles.punchEmptyText}>
                        No assigned site visits are scheduled for this date.
                      </Text>
                    </View>
                  ) : (
                    <View style={styles.dayTaskList}>
                      {selectedSiteVisits.map((task) => (
                        <View key={String(task.id)} style={styles.dayTaskCard}>
                          <View style={styles.dayTaskIcon}>
                            <Ionicons
                              name="location-outline"
                              size={19}
                              color={colors.primary}
                            />
                          </View>

                          <View style={styles.dayTaskInfo}>
                            <Text style={styles.dayTaskTitle}>
                              {task.taskName?.trim() || `Visit #${task.id}`}
                            </Text>

                            <Text style={styles.dayTaskMeta}>
                              {task.site?.branchName ||
                                task.site?.city ||
                                "Site details unavailable"}
                            </Text>
                          </View>

                          <Text style={styles.dayTaskStatus}>
                            {task.status || "Unknown"}
                          </Text>
                        </View>
                      ))}
                    </View>
                  )}
                </>
              ) : (
                <>
                  <View style={styles.punchSectionHeader}>
                    <View>
                      <Text style={styles.punchSectionTitle}>My ToDo</Text>
                    </View>

                    <Text style={styles.punchCount}>
                      {
                        selectedDateTodos.filter((todo) => !todo.done)
                          .length
                      }{" "}
                      left
                    </Text>
                  </View>

                  {todos.isLoading ? (
                    <LoadingSkeleton label="Loading ToDos" count={2} />
                  ) : !employeeId ? (
                    <View style={styles.punchEmpty}>
                      <Text style={styles.punchEmptyText}>
                        Employee account unavailable. Please sign in again.
                      </Text>
                    </View>
                  ) : (
                    <>
                      {todos.isError && (
                        <Pressable accessibilityRole="button" onPress={() => void refreshTodos()}>
                          <Text style={styles.punchEmptyText}>Couldn’t load ToDos. Tap to retry.</Text>
                        </Pressable>
                      )}
                      <View style={styles.todoComposer}>
                        <TextInput
                          value={todoDraft}
                          onChangeText={setTodoDraft}
                          placeholder="New ToDo"
                          placeholderTextColor={colors.textMuted}
                          style={styles.todoInput}
                          maxLength={150}
                          returnKeyType="done"
                          onSubmitEditing={() => void addCalendarTodo()}
                        />

                        {Platform.OS === "web" ? (
                          <TextInput
                            accessibilityLabel="Reminder time in 24-hour format"
                            value={todoTime}
                            onChangeText={setTodoTime}
                            placeholder="HH:mm"
                            style={[styles.todoTimeButton, styles.todoTimeText]}
                            maxLength={5}
                            editable={!todoSaving}
                          />
                        ) : (
                          <Pressable
                            style={styles.todoTimeButton}
                            accessibilityRole="button"
                            accessibilityLabel={todoTime ? `Reminder time ${todoTime}. Change time` : "Select reminder time"}
                            onPress={openTodoTimePicker}
                            disabled={todoSaving}
                          >
                            <Ionicons name="time-outline" size={18} color={colors.primary} />
                            <Text style={styles.todoTimeText} numberOfLines={1}>{todoTime || "Time"}</Text>
                          </Pressable>
                        )}

                        <Pressable
                          onPress={() => void addCalendarTodo()}
                          disabled={!todoDraft.trim() || todoSaving}
                          style={[
                            styles.todoAddButton,
                            (!todoDraft.trim() || todoSaving) &&
                              styles.todoAddButtonDisabled,
                          ]}
                          accessibilityRole="button"
                          accessibilityLabel="Add ToDo"
                        >
                          {todoSaving ? (
                            <ActivityIndicator
                              size="small"
                              color={colors.white}
                            />
                          ) : (
                            <Ionicons
                              name="add"
                              size={23}
                              color={colors.white}
                            />
                          )}
                        </Pressable>
                      </View>

                      {todoPickerTime && Platform.OS === "android" && (
                        <DateTimePicker
                          value={todoPickerTime}
                          mode="time"
                          is24Hour
                          onValueChange={(_, time) => confirmTodoTime(time)}
                          onDismiss={() => setTodoPickerTime(null)}
                        />
                      )}
                      {todoPickerTime && Platform.OS === "ios" && (
                        <Modal
                          transparent
                          animationType="fade"
                          onRequestClose={() => setTodoPickerTime(null)}
                        >
                          <View style={styles.todoPickerOverlay}>
                            <View style={styles.todoPickerCard} accessibilityViewIsModal>
                              <Text style={styles.punchSectionTitle}>Reminder time</Text>
                              <DateTimePicker
                                value={todoPickerTime}
                                mode="time"
                                display="spinner"
                                themeVariant={theme}
                                onValueChange={(_, time) => setTodoPickerTime(time)}
                              />
                              <View style={styles.todoPickerActions}>
                                <Pressable style={styles.todoTimeButton} onPress={() => setTodoPickerTime(null)} accessibilityRole="button">
                                  <Text style={styles.todoTimeText}>Cancel</Text>
                                </Pressable>
                                <Pressable style={styles.todoTimeButton} onPress={() => confirmTodoTime(todoPickerTime)} accessibilityRole="button">
                                  <Text style={styles.todoTimeText}>Done</Text>
                                </Pressable>
                              </View>
                            </View>
                          </View>
                        </Modal>
                      )}

                      {selectedDateTodos.length === 0 ? (
                        <View style={styles.punchEmpty}>
                          <Ionicons
                            name="list-outline"
                            size={30}
                            color={colors.textSecondary}
                          />
                          <Text style={styles.punchEmptyTitle}>
                            No ToDos for this day
                          </Text>
                          <Text style={styles.punchEmptyText}>
                            Add a personal reminder using the field above.
                          </Text>
                        </View>
                      ) : (
                        <View style={styles.todoList}>
                          {selectedDateTodos.map((todo) => (
                            <View key={todo.id} style={styles.todoItem}>
                              <Pressable
                                onPress={() => void saveTodoChange("PATCH", todo.id, { done: !todo.done })}
                                disabled={todoSaving}
                                style={styles.todoCheckButton}
                                accessibilityRole="checkbox"
                                accessibilityState={{
                                  checked: todo.done,
                                }}
                                accessibilityLabel={
                                  todo.done
                                    ? "Mark ToDo incomplete"
                                    : "Mark ToDo complete"
                                }
                              >
                                <Ionicons
                                  name={
                                    todo.done
                                      ? "checkmark-circle"
                                      : "ellipse-outline"
                                  }
                                  size={23}
                                  color={
                                    todo.done
                                      ? colors.success
                                      : colors.textMuted
                                  }
                                />
                              </Pressable>

                              {editingTodoId === todo.id ? (
                                <>
                                  <TextInput
                                    value={editingTodoDraft}
                                    onChangeText={setEditingTodoDraft}
                                    style={styles.todoInlineInput}
                                    maxLength={150}
                                    returnKeyType="done"
                                    onSubmitEditing={() =>
                                      void saveEditedCalendarTodo()
                                    }
                                    autoFocus
                                  />

                                  <Pressable
                                    onPress={() =>
                                      void saveEditedCalendarTodo()
                                    }
                                    disabled={
                                      !editingTodoDraft.trim() || todoSaving
                                    }
                                    style={styles.todoDeleteButton}
                                    accessibilityRole="button"
                                    accessibilityLabel="Save ToDo"
                                  >
                                    <Ionicons
                                      name="checkmark-circle"
                                      size={21}
                                      color={colors.success}
                                    />
                                  </Pressable>

                                  <Pressable
                                    onPress={() => {
                                      setEditingTodoId(null);
                                      setEditingTodoDraft("");
                                    }}
                                    disabled={todoSaving}
                                    style={styles.todoDeleteButton}
                                    accessibilityRole="button"
                                    accessibilityLabel="Cancel editing"
                                  >
                                    <Ionicons
                                      name="close-circle"
                                      size={21}
                                      color={colors.textSecondary}
                                    />
                                  </Pressable>
                                </>
                              ) : (
                                <>
                                  <Pressable
                                    style={styles.todoInlineTextButton}
                                    onPress={() => {
                                      setEditingTodoId(todo.id);
                                      setEditingTodoDraft(todo.text);
                                    }}
                                    accessibilityRole="button"
                                    accessibilityLabel={`Edit ToDo: ${todo.text}`}
                                  >
                                    <Text
                                      style={[
                                        styles.todoItemText,
                                        todo.done &&
                                          styles.todoItemTextCompleted,
                                      ]}
                                    >
                                      {todo.text}{todo.dueTime ? ` · ${todo.dueTime}` : ""}
                                    </Text>
                                  </Pressable>

                                  <Pressable
                                    onPress={() =>
                                      void saveTodoChange("DELETE", todo.id)
                                    }
                                    style={styles.todoDeleteButton}
                                    accessibilityRole="button"
                                    accessibilityLabel="Delete ToDo"
                                    disabled={todoSaving}
                                  >
                                    <Ionicons
                                      name="trash-outline"
                                      size={18}
                                      color={colors.textSecondary}
                                    />
                                  </Pressable>
                                </>
                              )}
                            </View>
                          ))}
                        </View>
                      )}
                    </>
                  )}
                </>
              )}
            </View>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function createStyles(colors: CalendarColors) {
  return StyleSheet.create({
    modalRoot: {
      flex: 1,
      justifyContent: "flex-end",
    },

    modalBackdrop: {
      ...StyleSheet.absoluteFill,
      backgroundColor: "rgba(0,0,0,0.45)",
    },

    daySectionTabActive: {
      backgroundColor: colors.primaryLight,
      borderWidth: 1,
      borderColor: colors.primary,
    },

    daySectionTabTextActive: {
      color: colors.primary,
    },

    daySectionTabs: {
      width: "100%",
      flexDirection: "row",
      gap: 5,
      paddingBottom: 14,
    },

    daySectionTab: {
      flex: 1,
      minWidth: 0,
      minHeight: 38,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: 3,
      paddingHorizontal: 3,
      borderRadius: 10,
      backgroundColor: colors.surfaceSecondary,
    },

    daySectionTabText: {
      fontSize: 9,
      fontWeight: "700",
      color: colors.textSecondary,
    },

    dayTaskList: {
      gap: 10,
    },
    todoHelperText: {
      marginTop: 4,
      fontSize: 10,
      color: colors.textSecondary,
    },

    todoComposer: {
      flexDirection: "row",
      alignItems: "center",
      gap: 9,
      marginBottom: 15,
    },

    todoInput: {
      flex: 1,
      minWidth: 0,
      minHeight: 48,
      paddingHorizontal: 13,
      paddingVertical: 10,
      borderRadius: 13,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
      fontSize: 13,
      color: colors.textPrimary,
    },

    todoTimeButton: {
      minWidth: 68,
      minHeight: 48,
      paddingHorizontal: 8,
      borderRadius: 13,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.surface,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: 4,
    },

    todoTimeText: {
      fontSize: 13,
      color: colors.textPrimary,
      fontVariant: ["tabular-nums"],
    },

    todoPickerOverlay: {
      flex: 1,
      justifyContent: "center",
      padding: 20,
      backgroundColor: "rgba(0, 0, 0, 0.45)",
    },

    todoPickerCard: {
      alignSelf: "center",
      width: "100%",
      maxWidth: 360,
      padding: 16,
      borderRadius: 16,
      backgroundColor: colors.dialogSurface,
    },

    todoPickerActions: {
      flexDirection: "row",
      justifyContent: "flex-end",
      gap: 8,
    },

    todoAddButton: {
      width: 48,
      minHeight: 48,
      borderRadius: 14,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: colors.primary,
    },

    todoAddButtonDisabled: {
      opacity: 0.5,
    },

    todoList: {
      gap: 9,
    },

    todoItem: {
      flexDirection: "row",
      alignItems: "center",
      gap: 10,
      paddingHorizontal: 12,
      paddingVertical: 12,
      borderRadius: 14,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
    },

    todoCheckButton: {
      width: 30,
      height: 34,
      alignItems: "center",
      justifyContent: "center",
    },
    todoItemText: {
      fontSize: 13,
      lineHeight: 19,
      fontWeight: "600",
      color: colors.textPrimary,
    },
    todoInlineTextButton: {
      flex: 1,
      minHeight: 34,
      justifyContent: "center",
    },

    todoInlineInput: {
      flex: 1,
      paddingHorizontal: 9,
      paddingVertical: 0,
      borderRadius: 9,
      borderWidth: 1,
      borderColor: colors.primary,
      backgroundColor: colors.background,
      color: colors.textPrimary,
      fontSize: 13,
      lineHeight: 42,
      textAlignVertical: "center",
    },
    todoItemTextCompleted: {
      textDecorationLine: "line-through",
      color: colors.textMuted,
    },

    todoDeleteButton: {
      width: 32,
      height: 34,
      alignItems: "center",
      justifyContent: "center",
    },

    dayTaskCard: {
      flexDirection: "row",
      alignItems: "center",
      gap: 10,
      padding: 12,
      borderRadius: 15,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
    },

    dayTaskIcon: {
      width: 40,
      height: 40,
      borderRadius: 12,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: colors.primaryLight,
    },

    dayTaskInfo: {
      flex: 1,
    },

    dayTaskTitle: {
      fontSize: 12,
      fontWeight: "800",
      color: colors.textPrimary,
    },

    dayTaskMeta: {
      marginTop: 4,
      fontSize: 10,
      color: colors.textSecondary,
    },

    dayTaskStatus: {
      maxWidth: 85,
      fontSize: 10,
      fontWeight: "700",
      color: colors.primary,
      textAlign: "right",
    },

    dayDetailsSheet: {
      width: "100%",
      maxHeight: "88%",
      paddingHorizontal: 20,
      paddingTop: 12,
      paddingBottom: 28,
      borderTopLeftRadius: 26,
      borderTopRightRadius: 26,
      backgroundColor: colors.background,
    },

    sheetHandle: {
      width: 42,
      height: 5,
      borderRadius: 3,
      alignSelf: "center",
      marginBottom: 18,
      backgroundColor: colors.border,
    },

    sheetHeader: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      marginBottom: 22,
    },

    sheetHeaderText: {
      flex: 1,
    },

    sheetTitle: {
      fontSize: 21,
      fontWeight: "800",
      color: colors.textPrimary,
    },

    sheetDate: {
      marginTop: 5,
      fontSize: 12,
      color: colors.textSecondary,
    },

    sheetClose: {
      width: 38,
      height: 38,
      borderRadius: 13,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: colors.surfaceSecondary,
    },

    sheetScroll: {
      paddingBottom: 5,
    },
    punchSectionHeader: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      marginBottom: 14,
    },

    punchSectionTitle: {
      fontSize: 14,
      fontWeight: "800",
      color: colors.textPrimary,
    },

    punchCount: {
      fontSize: 11,
      fontWeight: "700",
      color: colors.textSecondary,
    },

    punchList: {
      gap: 2,
    },

    punchRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: 12,
      paddingVertical: 13,
      borderBottomWidth: 1,
      borderBottomColor: colors.border,
    },

    punchIcon: {
      width: 42,
      height: 42,
      borderRadius: 14,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: colors.primaryLight,
    },

    punchContent: {
      flex: 1,
      gap: 6,
    },

    punchTopRow: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: 8,
    },

    punchType: {
      flex: 1,
      fontSize: 13,
      fontWeight: "700",
      color: colors.textPrimary,
    },

    punchTime: {
      fontSize: 12,
      fontWeight: "800",
      color: colors.primary,
      fontVariant: ["tabular-nums"],
    },

    punchLocationRow: {
      flexDirection: "row",
      alignItems: "flex-start",
      gap: 4,
    },

    punchLocation: {
      flex: 1,
      fontSize: 11,
      lineHeight: 16,
      color: colors.textSecondary,
    },

    punchEmpty: {
      minHeight: 160,
      alignItems: "center",
      justifyContent: "center",
      gap: 10,
      padding: 20,
      borderRadius: 17,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
    },

    punchEmptyTitle: {
      fontSize: 14,
      fontWeight: "800",
      color: colors.textPrimary,
    },

    punchEmptyText: {
      fontSize: 12,
      lineHeight: 18,
      textAlign: "center",
      color: colors.textSecondary,
    },

    retryButton: {
      paddingHorizontal: 18,
      paddingVertical: 9,
      borderRadius: 11,
      backgroundColor: colors.primaryLight,
    },

    retryButtonText: {
      fontSize: 12,
      fontWeight: "800",
      color: colors.primary,
    },
    safeArea: {
      flex: 1,
      backgroundColor: colors.background,
    },

    content: {
      paddingHorizontal: 18,
      paddingTop: 12,
      paddingBottom: 20,
    },

    backButton: {
      width: 40,
      height: 40,
      borderRadius: 14,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
    },
    header: {
      flexDirection: "row",
      alignItems: "center",
      marginBottom: 22,
      gap: 12,
    },

    headerIcon: {
      width: 48,
      height: 48,
      borderRadius: 16,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: colors.primaryLight,
    },

    headerText: {
      flex: 1,
    },

    title: {
      fontSize: 20,
      lineHeight: 34,
      fontWeight: "800",
      color: colors.textPrimary,
    },

    warningBanner: {
      flexDirection: "row",
      alignItems: "center",
      gap: 9,
      padding: 12,
      marginBottom: 14,
      borderRadius: 13,
      backgroundColor: colors.warningBackground,
    },
    warningText: {
      flex: 1,
      fontSize: 12,
      lineHeight: 18,
      color: colors.textPrimary,
    },

    monthHeader: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      marginBottom: 14,
      gap: 8,
    },

    monthArrow: {
      width: 38,
      height: 38,
      borderRadius: 12,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
    },

    monthTitle: {
      flex: 1,
      fontSize: 17,
      fontWeight: "800",
      color: colors.textPrimary,
      textAlign: "center",
    },

    todayButton: {
      paddingHorizontal: 13,
      paddingVertical: 10,
      borderRadius: 12,
      backgroundColor: colors.primaryLight,
    },

    todayButtonText: {
      fontSize: 12,
      fontWeight: "800",
      color: colors.primary,
    },

    calendarCard: {
      paddingHorizontal: 10,
      paddingTop: 10,
      paddingBottom: -10,
      borderRadius: 20,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
    },

    weekdayRow: {
      flexDirection: "row",
      justifyContent: "space-between",
      marginBottom: 10,
    },

    weekdayCell: {
      width: "13.4%",
      alignItems: "center",
    },

    weekdayText: {
      fontSize: 11,
      fontWeight: "700",
      color: colors.textMuted,
    },

    daysGrid: {
      flexDirection: "row",
      flexWrap: "wrap",
      justifyContent: "space-between",
    },

    emptyDay: {
      width: "13.4%",
      height: 44,
      marginBottom: 2,
    },

    dayCell: {
      width: "13.4%",
      height: 44,
      alignItems: "center",
      justifyContent: "flex-start",
      marginBottom: 2,
      borderRadius: 12,
    },

    dayPressed: {
      opacity: 0.65,
    },

    dayNumberContainer: {
      width: 32,
      height: 32,
      flexShrink: 0,
      alignItems: "center",
      justifyContent: "center",
    },

    selectedDayMarker: {
      ...StyleSheet.absoluteFill,
      width: 32,
      height: 32,
    },

    dayNumber: {
      fontSize: 13,
      fontWeight: "600",
      color: colors.textPrimary,
    },

    selectedDayNumber: {
      color: colors.white,
      fontWeight: "800",
    },

    dayOffNumber: {
      color: colors.danger,
    },

    eventDots: {
      height: 7,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: 3,
      marginTop: 3,
    },

    eventDot: {
      width: 4,
      height: 4,
      borderRadius: 2,
    },

    legend: {
      alignSelf: "stretch",
      flexDirection: "row",
      gap: 4,
      marginTop: 10,
    },

    legendItem: {
      flex: 1,
      minWidth: 0,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: 4,
    },

    legendDot: {
      width: 8,
      height: 8,
      flexShrink: 0,
      borderRadius: 4,
    },

    legendText: {
      flexShrink: 1,
      fontSize: 11,
      color: colors.textSecondary,
    },

    detailsSection: {
      marginTop: -5,
      marginHorizontal: -18,
      padding: 16,
      borderRadius: 0,
      backgroundColor: "transparent",
    },
    detailsHeader: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      marginBottom: 13,
      gap: 10,
    },

    detailsHeading: {
      flex: 1,
    },

    detailsTitle: {
      fontSize: 19,
      fontWeight: "800",
      color: colors.textPrimary,
    },

    detailsDate: {
      marginTop: 4,
      fontSize: 12,
      color: colors.textSecondary,
    },

    eventCount: {
      fontSize: 11,
      fontWeight: "700",
      color: colors.textSecondary,
    },

    eventList: {
      gap: 10,
    },

    eventCard: {
      flexDirection: "row",
      alignItems: "center",
      padding: 13,
      gap: 12,
      borderRadius: 16,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
    },

    eventIcon: {
      width: 42,
      height: 42,
      borderRadius: 13,
      alignItems: "center",
      justifyContent: "center",
    },

    eventInfo: {
      flex: 1,
    },

    eventTitle: {
      fontSize: 13,
      lineHeight: 19,
      fontWeight: "800",
      color: colors.textPrimary,
    },

    eventDetail: {
      marginTop: 4,
      fontSize: 11,
      lineHeight: 17,
      color: colors.textSecondary,
    },

    emptyState: {
      minHeight: 165,
      alignItems: "center",
      justifyContent: "center",
      paddingHorizontal: 22,
      paddingVertical: 24,
      borderRadius: 18,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
    },

    emptyStateIcon: {
      width: 54,
      height: 54,
      borderRadius: 17,
      alignItems: "center",
      justifyContent: "center",
      marginBottom: 12,
      backgroundColor: colors.surfaceSecondary,
    },

    emptyStateTitle: {
      fontSize: 15,
      fontWeight: "800",
      color: colors.textPrimary,
    },

    emptyStateText: {
      marginTop: 6,
      fontSize: 12,
      lineHeight: 18,
      textAlign: "center",
      color: colors.textSecondary,
    },

    pressed: {
      opacity: 0.7,
    },
  });
}

