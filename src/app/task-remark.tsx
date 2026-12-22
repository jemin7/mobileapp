import { Ionicons } from "@expo/vector-icons";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import * as DocumentPicker from "expo-document-picker";
import { File } from "expo-file-system";
import * as ImagePicker from "expo-image-picker";
import * as FileSystem from "expo-file-system/legacy";
import * as IntentLauncher from "expo-intent-launcher";
import * as Sharing from "expo-sharing";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Image,
  KeyboardAvoidingView,
  Linking,
  Modal,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  Platform,
  Pressable,
  RefreshControl,
  StyleSheet,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { ApiError, apiDownloadWithAuth, resolveBackendFileUrl } from "../api/client";
import {
  extractReportableTaskParticipants,
  isModeratedTaskChatMessage,
  isTaskChatMessageReportable,
  isTaskCommunicationSuspendedError,
  sanitizeTaskChatMessage,
  type TaskReportTarget,
} from "../api/taskReportsLogic";
import {
  getTaskChatPage,
  getTaskProject,
  sendTaskChatMessage,
  type TaskChatMessage,
  type TaskProject,
  updateTaskStatus,
  uploadTaskChatAttachment,
} from "../api/tasks";
import { useAuth } from "../auth/AuthProvider";
import ChatImagePreview from "../components/ChatImagePreview";
import CursorListFooter from "../components/CursorListFooter";
import {
  AppText as Text,
  AppTextInput as TextInput,
} from "../components/InterTypography";
import LoadingSkeleton from "../components/LoadingSkeleton";
import TaskParticipantsModal from "../components/TaskParticipantsModal";
import TaskReportDialog from "../components/TaskReportDialog";
import { useCursorList } from "../hooks/useCursorList";
import { usePullToRefresh } from "../hooks/usePullToRefresh";
import { useScreenActive } from "../hooks/useScreenActive";
import {
  scrubModeratedMessagesFromCache,
  useTaskCommunicationStatus,
} from "../hooks/useTaskModeration";
import { useTheme } from "../theme/ThemeProvider";
import { requestCameraAccess } from "../utils/cameraPermission";

function parseTask(value?: string): TaskProject | null {
  try {
    const parsed = JSON.parse(value || "");
    return parsed && typeof parsed === "object" && "id" in parsed
      ? (parsed as TaskProject)
      : null;
  } catch {
    return null;
  }
}

type NextTaskStatus = "Open" | "Work in Progress" | "Completed" | "Reopen";

type PendingTaskAttachment = {
  uri: string;
  name: string;
  mimeType?: string;
  size?: number;
  isImage: boolean;
  uploadedUrl?: string;
};

type MessageActionMenuState = {
  message: TaskChatMessage;
  senderName: string;
  messagePreview: string;
} | null;

function isTaskImage(path: string) {
  return /\.(jpe?g|png|gif|webp|heic|heif)(?:[?#]|$)/i.test(path);
}

function getTaskAttachmentMimeType(
  fileName: string,
  responseMimeType?: string | null,
): string {
  const extension =
    fileName.split(/[?#]/)[0]?.split(".").pop()?.toLowerCase() ?? "";

  const mimeTypes: Record<string, string> = {
    pdf: "application/pdf",
    jpg: "image/jpeg",
    jpeg: "image/jpeg",
    png: "image/png",
    gif: "image/gif",
    webp: "image/webp",
    doc: "application/msword",
    docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    xls: "application/vnd.ms-excel",
    xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    ppt: "application/vnd.ms-powerpoint",
    pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
    txt: "text/plain",
    csv: "text/csv",
    zip: "application/zip",
  };

  return mimeTypes[extension] ?? responseMimeType ?? "*/*";
}

function formatAttachmentSize(size?: number) {
  if (!size) return "Ready to upload";
  return size < 1024 * 1024
    ? `${Math.ceil(size / 1024)} KB`
    : `${(size / (1024 * 1024)).toFixed(1)} MB`;
}

function formatExpiryTimestamp(value?: string | null): string | null {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleString(undefined, {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function getNextTaskStatus(
  currentStatus?: string | null,
): NextTaskStatus | null {
  const normalized = currentStatus?.trim().toLowerCase() || "open";

  const nextStatuses: Record<string, NextTaskStatus> = {
    open: "Work in Progress",
    wip: "Completed",
    "work in progress": "Completed",
    "in progress": "Completed",
    completed: "Reopen",
    closed: "Reopen",
    reopen: "Open",
    reopened: "Open",
    "re-opened": "Open",
    scheduled: "Work in Progress",
    rescheduled: "Work in Progress",
    "on-hold": "Work in Progress",
    "on hold": "Work in Progress",
  };

  return nextStatuses[normalized] ?? null;
}

function getTaskStatusLabel(status?: string | null) {
  const normalized = status?.trim().toLowerCase() ?? "";

  const labels: Record<string, string> = {
    open: "Open",
    completed: "Completed",
    closed: "Completed",
    wip: "Work In Progress",
    "work in progress": "Work In Progress",
    "in progress": "Work In Progress",
    in_progress: "Work In Progress",
    inprogress: "Work In Progress",
    scheduled: "Scheduled",
    rescheduled: "Rescheduled",
    "on-hold": "On-Hold",
    "on hold": "On-Hold",
    on_hold: "On-Hold",
    onhold: "On-Hold",
    reopen: "Reopened",
    reopened: "Reopened",
    "re-opened": "Reopened",
  };

  return labels[normalized] || status?.trim() || "Open";
}

function getTaskStatusVisual(
  status: string,
  colors: {
    primary: string;
    primaryLight: string;
    success?: string;
    successBackground?: string;
    warning?: string;
    warningBackground?: string;
    danger?: string;
    dangerBackground?: string;
    surfaceSecondary: string;
    textSecondary: string;
  },
) {
  const normalized = status.trim().toLowerCase();

  const statusStyles: Record<string, { color: string; background: string }> = {
    completed: {
      color: colors.success ?? colors.primary,
      background: colors.successBackground ?? colors.primaryLight,
    },
    open: {
      color: colors.primary,
      background: colors.primaryLight,
    },
    "work in progress": {
      color: colors.warning ?? colors.primary,
      background: colors.warningBackground ?? colors.primaryLight,
    },
    scheduled: {
      color: colors.primary,
      background: colors.primaryLight,
    },
    rescheduled: {
      color: colors.warning ?? colors.primary,
      background: colors.warningBackground ?? colors.primaryLight,
    },
    "on-hold": {
      color: colors.warning ?? colors.primary,
      background: colors.warningBackground ?? colors.primaryLight,
    },
    reopened: {
      color: colors.danger ?? colors.primary,
      background: colors.dangerBackground ?? colors.primaryLight,
    },
  };

  return (
    statusStyles[normalized] ?? {
      color: colors.textSecondary,
      background: colors.surfaceSecondary,
    }
  );
}

export default function TaskRemarkScreen() {
  const router = useRouter();
  const { colors } = useTheme();
  const { user, accessToken } = useAuth();
  const employeeId = user?.employee?.id ?? null;
  const scopedAccountId = employeeId ?? user?.id ?? null;
  const params = useLocalSearchParams<{ task?: string }>();
  const rawTask = Array.isArray(params.task) ? params.task[0] : params.task;
  const initialTask = parseTask(rawTask);
  const styles = createStyles(colors);

  const numericTaskId =
    initialTask != null &&
    Number.isSafeInteger(Number(initialTask.id)) &&
    Number(initialTask.id) > 0
      ? Number(initialTask.id)
      : null;

  const [draft, setDraft] = useState("");
  const [statusRemarkDraft, setStatusRemarkDraft] = useState("");
  const [sendErrorMessage, setSendErrorMessage] = useState<string | null>(null);
  const [currentStatus, setCurrentStatus] = useState(initialTask?.status ?? "Open");
  const [statusPickerVisible, setStatusPickerVisible] = useState(false);
  const [attachmentPickerVisible, setAttachmentPickerVisible] = useState(false);
  const [pendingAttachment, setPendingAttachment] =
    useState<PendingTaskAttachment | null>(null);

  const [headerMenuVisible, setHeaderMenuVisible] = useState(false);
  const [participantsModalVisible, setParticipantsModalVisible] = useState(false);
  const [messageMenu, setMessageMenu] = useState<MessageActionMenuState>(null);
  const [reportTarget, setReportTarget] = useState<TaskReportTarget | null>(null);

  const queryClient = useQueryClient();
  const listRef = useRef<FlatList<TaskChatMessage>>(null);
  const shouldStickToBottomRef = useRef(true);
  const userInteractedWithScrollRef = useRef(false);
  const isScreenActive = useScreenActive();
  const seenModeratedIdsRef = useRef<Set<number>>(new Set());

  const taskQuery = useQuery({
    queryKey: ["tasks", "detail", numericTaskId, user?.id, employeeId, user?.companyID],
    enabled: Boolean(isScreenActive && numericTaskId && user && accessToken),
    queryFn: ({ signal }) => {
      if (!numericTaskId || !user || !accessToken) {
        throw new Error("Task unavailable.");
      }
      return getTaskProject(numericTaskId, user, accessToken, signal);
    },
    staleTime: 0,
    retry: 1,
  });

  const task = taskQuery.data ?? initialTask;
  const refetchTask = taskQuery.refetch;
  const taskTitle = task?.taskName?.trim() || (task ? `Task #${task.id}` : "Task");

  useEffect(() => {
    if (taskQuery.data?.status) {
      setCurrentStatus(taskQuery.data.status);
    }
  }, [taskQuery.data?.status]);

  const {
    status: communicationStatus,
    isSuspended,
    canSendMessage,
    canUploadAttachment,
    formattedCountdown,
    isVerifyingRecovery,
    refreshCommunicationStatus,
  } = useTaskCommunicationStatus(numericTaskId, taskQuery.data?.communicationStatus);

  const isMessagingBlocked = isSuspended || !canSendMessage;
  const isAttachmentBlocked = isSuspended || !canUploadAttachment;

  // Clear task-level suspension error automatically once server restores messaging access.
  useEffect(() => {
    if (!isMessagingBlocked && sendErrorMessage) {
      setSendErrorMessage(null);
    }
  }, [isMessagingBlocked, sendErrorMessage]);

  useFocusEffect(
    useCallback(() => {
      if (numericTaskId && user && accessToken) {
        void refetchTask({ cancelRefetch: false });
        void refreshCommunicationStatus();
      }
    }, [accessToken, numericTaskId, refetchTask, refreshCommunicationStatus, user]),
  );

  const statusVisual = getTaskStatusVisual(
    getTaskStatusLabel(currentStatus),
    colors,
  );

  const canUpdateTaskStatus = Boolean(
    task?.createdByEmployeeID != null &&
      employeeId != null &&
      Number(task.createdByEmployeeID) === Number(employeeId),
  );

  const chatsQuery = useQuery({
    queryKey: ["task-chats", task?.id, scopedAccountId, user?.companyID],
    queryFn: ({ signal }) => {
      if (!task || !user || !accessToken) {
        throw new Error("Unable to load task remarks.");
      }
      return getTaskChatPage(task.id, user, accessToken, null, signal);
    },
    enabled: Boolean(isScreenActive && task && user && accessToken && scopedAccountId),
    refetchInterval: 15_000,
    refetchIntervalInBackground: false,
  });

  const [historyStart, setHistoryStart] = useState<{ taskId: string; cursor: string } | null>(null);
  const historyCursor =
    historyStart?.taskId === String(task?.id) ? historyStart.cursor : null;
  const history = useCursorList(
    ["task-chat-history", task?.id, scopedAccountId, user?.companyID, historyCursor],
    Boolean(isScreenActive && historyCursor && task && user && accessToken),
    (cursor, signal) => {
      if (!task || !user || !accessToken || !historyCursor) {
        throw new Error("Unable to load task remark history.");
      }
      return getTaskChatPage(task.id, user, accessToken, cursor ?? historyCursor, signal);
    },
  );

  // When refreshed chats include moderatedAt messages, scrub cached originals and refresh communication status.
  useEffect(() => {
    if (!task) return;
    const rawItems = [...(history.data ?? []), ...(chatsQuery.data?.items ?? [])];
    if (!rawItems.length) return;

    const newlyModerated: TaskChatMessage[] = [];
    for (const item of rawItems) {
      if (isModeratedTaskChatMessage(item) && !seenModeratedIdsRef.current.has(item.id)) {
        seenModeratedIdsRef.current.add(item.id);
        newlyModerated.push(item);
      }
    }

    if (newlyModerated.length > 0) {
      scrubModeratedMessagesFromCache(queryClient, task.id, newlyModerated);
      void refreshCommunicationStatus();
    }
  }, [chatsQuery.data?.items, history.data, queryClient, refreshCommunicationStatus, task]);

  const messages = useMemo(() => {
    const merged = [
      ...new Map(
        [...(history.data ?? []), ...(chatsQuery.data?.items ?? [])].map((message) => [
          message.id,
          sanitizeTaskChatMessage(message),
        ] as const),
      ).values(),
    ];
    return merged.sort(
      (a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt) || a.id - b.id,
    );
  }, [chatsQuery.data?.items, history.data]);

  const participants = useMemo(
    () => extractReportableTaskParticipants(task, employeeId),
    [employeeId, task],
  );

  const handleTaskSuspendedError = useCallback(
    (error: unknown): string => {
      if (error instanceof ApiError && isTaskCommunicationSuspendedError(error.status, error.data)) {
        void refreshCommunicationStatus();
        void refetchTask({ cancelRefetch: false });
        return error.message || "Your messaging access is temporarily suspended for this task.";
      }
      return error instanceof Error && error.message.trim()
        ? error.message
        : "Message could not be sent.";
    },
    [refetchTask, refreshCommunicationStatus],
  );

  const sendMutation = useMutation({
    mutationFn: async () => {
      if (!task || !user || !accessToken) {
        throw new Error("Unable to send message.");
      }
      if (isMessagingBlocked) {
        throw new Error("Messaging is currently suspended for this task.");
      }
      if (!draft.trim() && !pendingAttachment) {
        throw new Error("Enter a message or choose an attachment.");
      }

      let attachmentUrl: string | undefined;

      if (pendingAttachment) {
        if (!pendingAttachment.uploadedUrl && isAttachmentBlocked) {
          throw new Error("Attachment uploads are currently disabled for this task.");
        }

        attachmentUrl =
          pendingAttachment.uploadedUrl ??
          (await uploadTaskChatAttachment(
            task.id,
            {
              uri: pendingAttachment.uri,
              name: pendingAttachment.name,
              mimeType: pendingAttachment.mimeType,
            },
            accessToken,
          ));

        if (!pendingAttachment.uploadedUrl) {
          setPendingAttachment({
            ...pendingAttachment,
            uploadedUrl: attachmentUrl,
          });
        }
      }

      const message = draft.trim();
      return sendTaskChatMessage(
        task.id,
        user,
        accessToken,
        message,
        attachmentUrl,
      );
    },
    onMutate: () => {
      setSendErrorMessage(null);
    },
    onSuccess: async () => {
      setDraft("");
      setPendingAttachment(null);
      setSendErrorMessage(null);
      shouldStickToBottomRef.current = true;
      userInteractedWithScrollRef.current = false;

      await queryClient.invalidateQueries({
        queryKey: ["task-chats", task?.id],
      });
      requestAnimationFrame(() => {
        listRef.current?.scrollToEnd({ animated: true });
      });
    },
    onError: (error) => {
      setSendErrorMessage(handleTaskSuspendedError(error));
    },
  });

  // Status-only action (remains available even while messaging is suspended).
  const statusMutation = useMutation({
    mutationFn: (status: NextTaskStatus) => {
      if (!task || !user || !accessToken) {
        throw new Error("Unable to update task status.");
      }
      return updateTaskStatus(task.id, user, accessToken, status);
    },
    onSuccess: async (_updated, status) => {
      setCurrentStatus(status);
      setStatusRemarkDraft("");
      setStatusPickerVisible(false);

      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["task-chats", task?.id] }),
        queryClient.invalidateQueries({ queryKey: ["tasks", "list"] }),
        queryClient.invalidateQueries({ queryKey: ["tasks", "detail", numericTaskId] }),
      ]);
    },
  });

  // Combined status + message action (disabled when suspended).
  const combinedStatusMutation = useMutation({
    mutationFn: ({
      status,
      expectedStatus,
      message,
    }: {
      status: NextTaskStatus;
      expectedStatus: string;
      message: string;
    }) => {
      if (!task || !user || !accessToken) {
        throw new Error("Unable to update task status.");
      }
      if (isMessagingBlocked) {
        throw new Error("Combined status remarks are disabled while suspended.");
      }
      return sendTaskChatMessage(task.id, user, accessToken, message, undefined, {
        status,
        expectedStatus,
      });
    },
    onSuccess: async (_created, variables) => {
      setCurrentStatus(variables.status);
      setStatusRemarkDraft("");
      setStatusPickerVisible(false);

      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["task-chats", task?.id] }),
        queryClient.invalidateQueries({ queryKey: ["tasks", "list"] }),
        queryClient.invalidateQueries({ queryKey: ["tasks", "detail", numericTaskId] }),
      ]);
    },
    onError: (error) => {
      const msg = handleTaskSuspendedError(error);
      setSendErrorMessage(msg);
    },
  });

  const newestMessageId = messages.at(-1)?.id;
  const canLoadHistory = historyCursor
    ? history.hasNextPage || history.isLoading || history.isError
    : Boolean(chatsQuery.data?.nextCursor);

  const loadHistory = () => {
    shouldStickToBottomRef.current = false;
    userInteractedWithScrollRef.current = true;
    if (historyCursor) {
      if (history.isError && !history.data) void history.refetch();
      else history.loadMore();
      return;
    }
    if (task && chatsQuery.data?.nextCursor) {
      setHistoryStart({ taskId: String(task.id), cursor: chatsQuery.data.nextCursor });
    }
  };

  const pullToRefresh = usePullToRefresh(async () => {
    setHistoryStart(null);
    shouldStickToBottomRef.current = true;
    userInteractedWithScrollRef.current = false;
    await Promise.allSettled([
      chatsQuery.refetch({ cancelRefetch: false }),
      refetchTask({ cancelRefetch: false }),
      refreshCommunicationStatus(),
    ]);
  });

  useEffect(() => {
    shouldStickToBottomRef.current = true;
    userInteractedWithScrollRef.current = false;
  }, [task?.id]);

  useEffect(() => {
    if (!newestMessageId || !shouldStickToBottomRef.current) return;
    const animated = userInteractedWithScrollRef.current;
    const frameId = requestAnimationFrame(() => {
      listRef.current?.scrollToEnd({ animated });
    });
    return () => cancelAnimationFrame(frameId);
  }, [newestMessageId, task?.id]);

  const handleListScroll = useCallback(
    (event: NativeSyntheticEvent<NativeScrollEvent>) => {
      if (!userInteractedWithScrollRef.current) return;
      const { contentOffset, contentSize, layoutMeasurement } = event.nativeEvent;
      const distanceFromBottom =
        contentSize.height - (contentOffset.y + layoutMeasurement.height);
      shouldStickToBottomRef.current = distanceFromBottom <= 80;
    },
    [],
  );

  const selectAttachment = (attachment: PendingTaskAttachment) => {
    if (isAttachmentBlocked) {
      Alert.alert(
        "Attachments disabled",
        "You cannot select or upload new attachments while task communication is suspended.",
      );
      return;
    }

    if ((attachment.size ?? 0) > 10 * 1024 * 1024) {
      Alert.alert("File too large", "Choose a file smaller than 10 MB.");
      return;
    }

    setPendingAttachment(attachment);
  };

  const pickCamera = async () => {
    setAttachmentPickerVisible(false);
    if (isAttachmentBlocked) return;

    try {
      if (!(await requestCameraAccess("Allow camera access to take task photos."))) return;

      const result = await ImagePicker.launchCameraAsync({
        mediaTypes: ["images"],
        quality: 0.8,
      });

      if (!result.canceled && result.assets[0]) {
        const asset = result.assets[0];
        selectAttachment({
          uri: asset.uri,
          name: asset.fileName || "Camera-photo.jpg",
          mimeType: asset.mimeType ?? "image/jpeg",
          size: asset.fileSize,
          isImage: true,
        });
      }
    } catch {
      Alert.alert("Camera error", "Unable to open the camera.");
    }
  };

  const pickGallery = async () => {
    setAttachmentPickerVisible(false);
    if (isAttachmentBlocked) return;

    try {
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ["images"],
        quality: 0.8,
      });

      if (!result.canceled && result.assets[0]) {
        const asset = result.assets[0];
        selectAttachment({
          uri: asset.uri,
          name: asset.fileName || "Gallery-photo.jpg",
          mimeType: asset.mimeType ?? "image/jpeg",
          size: asset.fileSize,
          isImage: true,
        });
      }
    } catch {
      Alert.alert("Gallery error", "Unable to select an image.");
    }
  };

  const pickDocument = async () => {
    setAttachmentPickerVisible(false);
    if (isAttachmentBlocked) return;

    try {
      if (Platform.OS !== "web") {
        const result = await File.pickFileAsync({ mimeTypes: "*/*" });

        if (!result.canceled) {
          const file = result.result;
          selectAttachment({
            uri: file.uri,
            name: file.name,
            mimeType: file.type || undefined,
            size: file.size || undefined,
            isImage: file.type.startsWith("image/") || isTaskImage(file.name),
          });
        }
        return;
      }

      const result = await DocumentPicker.getDocumentAsync({
        type: "*/*",
        copyToCacheDirectory: true,
        multiple: false,
      });

      if (!result.canceled && result.assets[0]) {
        const asset = result.assets[0];
        selectAttachment({
          uri: asset.uri,
          name: asset.name,
          mimeType: asset.mimeType,
          size: asset.size,
          isImage:
            asset.mimeType?.startsWith("image/") || isTaskImage(asset.name),
        });
      }
    } catch {
      Alert.alert("File error", "Unable to select this file.");
    }
  };

  const openTaskAttachment = async (path: string) => {
    try {
      const url = resolveBackendFileUrl(path);
      if (!url) {
        throw new Error("Attachment URL is unavailable.");
      }

      if (Platform.OS === "web") {
        await Linking.openURL(url);
        return;
      }

      let fileName = path.split(/[?#]/)[0]?.split("/").pop() || "attachment";
      try {
        fileName = decodeURIComponent(fileName);
      } catch {}

      const safeName =
        fileName.replace(/[<>:"/\\|?*\u0000-\u001F]/g, "_") || "attachment";
      const cacheDirectory = FileSystem.cacheDirectory;
      if (!cacheDirectory) {
        throw new Error("Temporary file storage is unavailable.");
      }

      const destination = `${cacheDirectory}${Date.now()}-${safeName}`;
      let ownedUri: string | null = null;
      let keepForExternalViewer = false;

      try {
        const download = await apiDownloadWithAuth(
          url,
          destination,
          accessToken ?? null,
          "*/*",
          { noStore: true },
        );
        ownedUri = download.uri;

        if (download.status < 200 || download.status >= 300) {
          throw new Error(`Download failed: HTTP ${download.status}`);
        }

        const mimeType = getTaskAttachmentMimeType(safeName, download.mimeType);

        if (Platform.OS === "android") {
          const contentUri = await FileSystem.getContentUriAsync(download.uri);
          await IntentLauncher.startActivityAsync("android.intent.action.VIEW", {
            data: contentUri,
            type: mimeType,
            flags: 1,
          });
          keepForExternalViewer = true;
          return;
        }

        if (!(await Sharing.isAvailableAsync())) {
          throw new Error("File sharing is not available on this device.");
        }

        await Sharing.shareAsync(download.uri, {
          mimeType,
          dialogTitle: `Open ${safeName}`,
        });
      } finally {
        if (ownedUri && !keepForExternalViewer) {
          await FileSystem.deleteAsync(ownedUri, { idempotent: true }).catch(() => undefined);
        }
      }
    } catch (error) {
      Alert.alert(
        "Unable to open attachment",
        error instanceof Error ? error.message : "Please try again.",
      );
    }
  };

  const handleBack = () => {
    if (router.canGoBack()) router.back();
    else router.replace("/tasks");
  };

  const suspension = communicationStatus?.suspension;
  const suspensionExpiryLabel = formatExpiryTimestamp(suspension?.expiresAt);
  const taskLabel = task?.taskCode?.trim()
    ? `${task.taskCode.trim()} · ${taskTitle}`
    : taskTitle;

  return (
    <SafeAreaView style={styles.safeArea} edges={["top", "left", "right"]}>
        <View style={styles.header}>
          <Pressable onPress={handleBack} style={styles.backButton} accessibilityRole="button" accessibilityLabel="Go back">
            <Ionicons name="arrow-back" size={21} color={colors.textPrimary} />
          </Pressable>

          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={styles.title} numberOfLines={1}>
              Task Remark
            </Text>
            <Text style={styles.subtitle} numberOfLines={1}>
              {task?.taskCode || "Task conversation"} · {task?.taskName || ""}
            </Text>
          </View>

          {canUpdateTaskStatus ? (
            <Pressable
              onPress={() => {
                statusMutation.reset();
                combinedStatusMutation.reset();
                setStatusPickerVisible(true);
              }}
              style={[
                styles.headerStatusButton,
                { backgroundColor: statusVisual.background },
              ]}
              disabled={statusMutation.isPending || combinedStatusMutation.isPending}
              accessibilityRole="button"
              accessibilityLabel={`Update task status. Current status ${getTaskStatusLabel(currentStatus)}`}
            >
              <View
                style={[
                  styles.headerStatusDot,
                  { backgroundColor: statusVisual.color },
                ]}
              />
              <Text
                style={[styles.headerStatusText, { color: statusVisual.color }]}
                numberOfLines={1}
              >
                {getTaskStatusLabel(currentStatus)}
              </Text>
              <Ionicons name="chevron-down" size={14} color={statusVisual.color} />
            </Pressable>
          ) : null}

          {task && scopedAccountId != null ? (
            <Pressable
              onPress={() => setHeaderMenuVisible(true)}
              style={styles.headerActionsButton}
              accessibilityRole="button"
              accessibilityLabel="Task options and participants"
            >
              <Ionicons name="ellipsis-vertical" size={21} color={colors.textPrimary} />
            </Pressable>
          ) : null}
        </View>

        {!task ? (
          <View style={styles.empty}>
            <Text>Task information unavailable.</Text>
          </View>
        ) : (
          <KeyboardAvoidingView
            style={{ flex: 1 }}
            behavior={Platform.OS === "ios" ? "padding" : "height"}
            keyboardVerticalOffset={0}
          >
            <FlatList
              ref={listRef}
              data={messages}
              keyExtractor={(item) => String(item.id)}
              contentContainerStyle={styles.messageList}
              keyboardShouldPersistTaps="handled"
              initialNumToRender={20}
              maintainVisibleContentPosition={
                historyCursor ? { minIndexForVisible: 1 } : undefined
              }
              onScrollBeginDrag={() => {
                userInteractedWithScrollRef.current = true;
              }}
              onScroll={handleListScroll}
              scrollEventThrottle={100}
              onContentSizeChange={() => {
                if (
                  shouldStickToBottomRef.current &&
                  messages.length > 0 &&
                  !historyCursor
                ) {
                  listRef.current?.scrollToEnd({ animated: false });
                }
              }}
              onLayout={() => {
                if (
                  shouldStickToBottomRef.current &&
                  messages.length > 0 &&
                  !historyCursor
                ) {
                  listRef.current?.scrollToEnd({ animated: false });
                }
              }}
              ListHeaderComponent={
                <CursorListFooter
                  hasMore={canLoadHistory}
                  loading={history.isLoading || history.isFetchingNextPage}
                  failed={history.isError}
                  onLoadMore={loadHistory}
                />
              }
              refreshControl={
                <RefreshControl
                  refreshing={pullToRefresh.refreshing}
                  onRefresh={pullToRefresh.onRefresh}
                  tintColor={colors.primary}
                  colors={[colors.primary]}
                  progressBackgroundColor={colors.surface}
                />
              }
              ListEmptyComponent={
                chatsQuery.isLoading ? (
                  <LoadingSkeleton label="Loading task messages" variant="messages" />
                ) : (
                  <Text style={styles.info}>
                    {chatsQuery.isError
                      ? "Unable to load messages. Pull down to retry."
                      : "No messages yet. Start the conversation."}
                  </Text>
                )
              }
              renderItem={({ item }) => {
                const msgEmployeeId =
                  item.employeeID ??
                  item.employeeId ??
                  item.senderEmployeeId ??
                  item.senderEmployeeID;
                const msgUserId =
                  item.userID ??
                  item.userId ??
                  item.senderUserId ??
                  item.senderUserID;
                const isMine =
                  (msgEmployeeId != null && msgEmployeeId === employeeId) ||
                  (msgUserId != null && msgUserId === user?.id);
                const isModerated = isModeratedTaskChatMessage(item);
                const isReportable =
                  Boolean(user) && isTaskChatMessageReportable(item, user!, task);
                const senderDisplay =
                  item.senderName?.trim() || "Task participant";
                const messagePreview =
                  item.message?.trim() ||
                  (item.attachmentUrl ? "Attachment" : "Message");
                const openMessageMenu = () => {
                  setMessageMenu({
                    message: item,
                    senderName: senderDisplay,
                    messagePreview,
                  });
                };

                return (
                  <View
                    style={[styles.messageRow, isMine && styles.myMessageRow]}
                  >
                    <Pressable
                      onLongPress={isReportable ? openMessageMenu : undefined}
                      delayLongPress={300}
                      accessibilityHint={
                        isReportable
                          ? "Press and hold for message actions"
                          : undefined
                      }
                      style={({ pressed }) => [
                        styles.bubble,
                        isMine && !item.attachmentUrl && !isModerated
                          ? styles.myBubble
                          : styles.otherBubble,
                        item.attachmentUrl && !isModerated && styles.attachmentBubble,
                        isModerated && styles.moderatedBubble,
                        isReportable && pressed && styles.bubblePressed,
                      ]}
                    >
                      <Text
                        style={[
                          styles.sender,
                          item.attachmentUrl && !isModerated && { color: colors.textSecondary },
                          isModerated && { color: colors.textMuted },
                        ]}
                        numberOfLines={1}
                      >
                        {senderDisplay}
                      </Text>

                      {isModerated ? (
                        <View style={styles.moderatedNoticeRow}>
                          <Ionicons
                            name="eye-off-outline"
                            size={15}
                            color={colors.textMuted}
                          />
                          <Text style={styles.moderatedMessage}>
                            {item.message}
                          </Text>
                        </View>
                      ) : (
                        <>
                          {item.message &&
                          !(
                            item.attachmentUrl &&
                            /^(?:📷\s*Photo|📎\s*.+)$/u.test(item.message.trim())
                          ) ? (
                            <Text style={styles.message}>{item.message}</Text>
                          ) : null}
                          {item.attachmentUrl ? (
                            <Pressable
                              onPress={() =>
                                void openTaskAttachment(item.attachmentUrl!)
                              }
                              onLongPress={isReportable ? openMessageMenu : undefined}
                              delayLongPress={300}
                              style={styles.messageAttachment}
                            >
                              {isTaskImage(item.attachmentUrl) ? (
                                <ChatImagePreview
                                  uri={resolveBackendFileUrl(item.attachmentUrl)}
                                  moderated={isModerated}
                                />
                              ) : (
                                <View style={styles.messageFileRow}>
                                  <Ionicons
                                    name="document-text-outline"
                                    size={30}
                                    color={colors.textSecondary}
                                  />
                                  <View style={{ flex: 1 }}>
                                    <Text
                                      style={styles.fileAttachmentTitle}
                                      numberOfLines={1}
                                    >
                                      {item.attachmentUrl
                                        .split("/")
                                        .pop()
                                        ?.split("?")[0] || "Attachment"}
                                    </Text>
                                  </View>
                                  <Ionicons
                                    name="open-outline"
                                    color={colors.textSecondary}
                                    size={18}
                                  />
                                </View>
                              )}
                            </Pressable>
                          ) : null}
                        </>
                      )}

                      <Text style={styles.time}>
                        {new Date(item.createdAt).toLocaleString(undefined, {
                          day: "numeric",
                          month: "short",
                          hour: "2-digit",
                          minute: "2-digit",
                        })}
                      </Text>
                    </Pressable>
                  </View>
                );
              }}
            />

            {chatsQuery.isError && messages.length > 0 ? (
              <Text style={styles.info}>Unable to refresh messages.</Text>
            ) : null}

            {isMessagingBlocked ? (
              <View style={styles.suspensionBanner} accessibilityRole="alert">
                <View style={styles.suspensionBannerHeader}>
                  <Ionicons name="ban-outline" size={18} color={colors.danger} />
                  <Text style={styles.suspensionBannerTitle}>
                    {isSuspended
                      ? "Task Communication Temporarily Suspended"
                      : "Messaging Unavailable in This Task"}
                  </Text>
                </View>
                {isSuspended ? (
                  <>
                    <Text style={styles.suspensionBannerDetail}>
                      {suspension?.durationMinutes
                        ? `Duration: ${suspension.durationMinutes} min`
                        : "Sending remarks and uploading attachments are paused."}
                      {suspensionExpiryLabel ? ` · Expires ${suspensionExpiryLabel}` : ""}
                    </Text>
                    <Text style={styles.suspensionCountdown}>
                      {isVerifyingRecovery
                        ? "00:00 · Verifying restored access..."
                        : `Time remaining: ${formattedCountdown}`}
                    </Text>
                  </>
                ) : (
                  <Text style={styles.suspensionBannerDetail}>
                    You can still read messages, open permitted attachments, and submit reports.
                  </Text>
                )}
              </View>
            ) : null}

            {sendErrorMessage ? (
              <View style={styles.sendErrorBanner} accessibilityRole="alert">
                <Text style={styles.sendErrorText}>{sendErrorMessage}</Text>
              </View>
            ) : null}

            {pendingAttachment ? (
              <View style={styles.pendingAttachment}>
                {pendingAttachment.isImage ? (
                  <Image
                    source={{ uri: pendingAttachment.uri }}
                    style={styles.pendingImage}
                  />
                ) : (
                  <Ionicons
                    name="document-text-outline"
                    size={30}
                    color={colors.textSecondary}
                  />
                )}

                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text numberOfLines={1} style={styles.fileAttachmentTitle}>
                    {pendingAttachment.name}
                  </Text>
                  <Text style={styles.fileAttachmentHint}>
                    {pendingAttachment.uploadedUrl
                      ? "Uploaded · Ready to send"
                      : formatAttachmentSize(pendingAttachment.size)}
                  </Text>
                </View>

                <Pressable onPress={() => setPendingAttachment(null)} hitSlop={10}>
                  <Ionicons
                    name="close-circle"
                    size={22}
                    color={colors.textSecondary}
                  />
                </Pressable>
              </View>
            ) : null}

            <View style={styles.composer}>
              <Pressable
                onPress={() => setAttachmentPickerVisible(true)}
                disabled={sendMutation.isPending || isAttachmentBlocked}
                style={[
                  styles.attachButton,
                  (sendMutation.isPending || isAttachmentBlocked) && styles.disabled,
                ]}
                accessibilityLabel="Add attachment"
                accessibilityRole="button"
                accessibilityState={{
                  disabled: sendMutation.isPending || isAttachmentBlocked,
                }}
              >
                <Ionicons name="attach" size={23} color={colors.primary} />
              </Pressable>

              <TextInput
                value={draft}
                onChangeText={setDraft}
                editable={!isMessagingBlocked}
                placeholder={
                  isMessagingBlocked
                    ? "Messaging suspended for this task"
                    : "Write a message..."
                }
                placeholderTextColor={colors.textMuted}
                style={[styles.input, isMessagingBlocked && styles.disabled]}
                multiline
                maxLength={2000}
              />

              <Pressable
                onPress={() => sendMutation.mutate()}
                disabled={
                  isMessagingBlocked ||
                  (!draft.trim() && !pendingAttachment) ||
                  sendMutation.isPending
                }
                style={[
                  styles.sendButton,
                  (isMessagingBlocked ||
                    (!draft.trim() && !pendingAttachment) ||
                    sendMutation.isPending) &&
                    styles.disabled,
                ]}
                accessibilityRole="button"
                accessibilityLabel="Send message"
                accessibilityState={{
                  disabled:
                    isMessagingBlocked ||
                    (!draft.trim() && !pendingAttachment) ||
                    sendMutation.isPending,
                }}
              >
                {sendMutation.isPending ? (
                  <ActivityIndicator color={colors.white} size="small" />
                ) : (
                  <Ionicons name="send" size={18} color={colors.white} />
                )}
              </Pressable>
            </View>
          </KeyboardAvoidingView>
        )}

        {/* Attachment picker modal */}
        <Modal
          visible={attachmentPickerVisible}
          transparent
          animationType="slide"
          onRequestClose={() => setAttachmentPickerVisible(false)}
        >
          <View style={styles.attachmentModalOverlay}>
            <Pressable
              style={styles.attachmentModalBackdrop}
              onPress={() => setAttachmentPickerVisible(false)}
            />

            <View style={styles.attachmentModalCard}>
              <View style={styles.attachmentModalHeader}>
                <Text style={styles.statusModalTitle}>Add attachment</Text>
                <Pressable
                  onPress={() => setAttachmentPickerVisible(false)}
                  hitSlop={10}
                >
                  <Ionicons name="close" size={23} color={colors.textPrimary} />
                </Pressable>
              </View>

              <View style={styles.attachmentOptions}>
                {[
                  { label: "Camera", icon: "camera-outline", action: pickCamera },
                  { label: "Gallery", icon: "images-outline", action: pickGallery },
                  { label: "Files", icon: "folder-open-outline", action: pickDocument },
                ].map((option) => (
                  <Pressable
                    key={option.label}
                    style={styles.attachmentOption}
                    onPress={() => void option.action()}
                  >
                    <View style={styles.attachmentOptionIcon}>
                      <Ionicons
                        name={option.icon as keyof typeof Ionicons.glyphMap}
                        size={25}
                        color={colors.primary}
                      />
                    </View>
                    <Text style={styles.attachmentOptionText}>{option.label}</Text>
                  </Pressable>
                ))}
              </View>

              <Text style={styles.attachmentHint}>
                Photos and documents up to 10 MB
              </Text>
            </View>
          </View>
        </Modal>

        {/* Status update modal (status-only stays enabled during suspension; combined remark+status disabled during suspension) */}
        <Modal
          visible={statusPickerVisible}
          transparent
          animationType="fade"
          onRequestClose={() => setStatusPickerVisible(false)}
        >
          <View style={styles.statusModalOverlay}>
            <Pressable
              style={styles.statusModalBackdrop}
              onPress={() => setStatusPickerVisible(false)}
            />

            <View style={styles.statusModalCard}>
              <View style={styles.statusModalHeader}>
                <Text style={styles.statusModalTitle}>Update task status</Text>
                <Pressable
                  onPress={() => setStatusPickerVisible(false)}
                  hitSlop={10}
                >
                  <Ionicons name="close" size={22} color={colors.textPrimary} />
                </Pressable>
              </View>
              {(() => {
                const nextStatus = getNextTaskStatus(currentStatus);
                const isStatusBusy =
                  statusMutation.isPending || combinedStatusMutation.isPending;

                return nextStatus ? (
                  <View style={{ gap: 10 }}>
                    <Pressable
                      disabled={isStatusBusy}
                      onPress={() => statusMutation.mutate(nextStatus)}
                      style={[
                        styles.statusOption,
                        styles.statusOptionSelected,
                        isStatusBusy && styles.disabled,
                      ]}
                      accessibilityRole="button"
                    >
                      <Text style={styles.statusOptionTextSelected}>
                        Update status to {getTaskStatusLabel(nextStatus)}
                      </Text>
                      <Ionicons
                        name="arrow-forward-circle"
                        size={21}
                        color={colors.primary}
                      />
                    </Pressable>

                    <View style={styles.combinedStatusSection}>
                      <Text style={styles.combinedLabel}>
                        Or update status with a remark
                      </Text>
                      <TextInput
                        value={statusRemarkDraft}
                        onChangeText={setStatusRemarkDraft}
                        editable={!isMessagingBlocked && !isStatusBusy}
                        placeholder={
                          isMessagingBlocked
                            ? "Disabled while task messaging is suspended"
                            : "Add remark (optional)..."
                        }
                        placeholderTextColor={colors.textMuted}
                        maxLength={2000}
                        style={[
                          styles.combinedInput,
                          isMessagingBlocked && styles.disabled,
                        ]}
                      />
                      <Pressable
                        disabled={
                          isMessagingBlocked ||
                          isStatusBusy ||
                          !statusRemarkDraft.trim()
                        }
                        onPress={() =>
                          combinedStatusMutation.mutate({
                            status: nextStatus,
                            expectedStatus: getTaskStatusLabel(currentStatus),
                            message: statusRemarkDraft.trim(),
                          })
                        }
                        style={[
                          styles.combinedSubmitButton,
                          (isMessagingBlocked ||
                            isStatusBusy ||
                            !statusRemarkDraft.trim()) &&
                            styles.disabled,
                        ]}
                        accessibilityRole="button"
                      >
                        <Text style={styles.combinedSubmitText}>
                          Update Status & Send Remark
                        </Text>
                      </Pressable>
                    </View>
                  </View>
                ) : (
                  <Text style={styles.statusError}>No next status available.</Text>
                );
              })()}

              {statusMutation.isPending || combinedStatusMutation.isPending ? (
                <ActivityIndicator color={colors.primary} style={{ marginTop: 10 }} />
              ) : null}

              {statusMutation.isError ? (
                <Text style={styles.statusError}>
                  {statusMutation.error instanceof Error
                    ? statusMutation.error.message
                    : "Unable to update task status."}
                </Text>
              ) : null}

              {combinedStatusMutation.isError ? (
                <Text style={styles.statusError}>
                  {handleTaskSuspendedError(combinedStatusMutation.error)}
                </Text>
              ) : null}
            </View>
          </View>
        </Modal>

        {/* Long-press message action menu (Report Message / Report User) */}
        <Modal
          visible={messageMenu !== null}
          transparent
          animationType="fade"
          onRequestClose={() => setMessageMenu(null)}
        >
          <View style={styles.menuModalOverlay}>
            <Pressable
              style={StyleSheet.absoluteFill}
              onPress={() => setMessageMenu(null)}
              accessible={false}
            />
            <View style={styles.menuModalCard} accessibilityViewIsModal>
              <Text style={styles.menuModalTitle}>Message Actions</Text>
              {messageMenu ? (
                <Text numberOfLines={2} style={styles.menuModalSubtitle}>
                  {messageMenu.senderName}: {messageMenu.messagePreview}
                </Text>
              ) : null}

              <Pressable
                accessibilityRole="button"
                onPress={() => {
                  if (!messageMenu || !numericTaskId) return;
                  const chosen = messageMenu;
                  setMessageMenu(null);
                  setReportTarget({
                    kind: "chat-message",
                    chatId: chosen.message.id,
                    taskId: numericTaskId,
                    taskCode: task?.taskCode,
                    taskTitle,
                    senderName: chosen.senderName,
                    employeeId:
                      chosen.message.employeeID ??
                      chosen.message.employeeId ??
                      chosen.message.senderEmployeeId ??
                      chosen.message.senderEmployeeID,
                    timestamp: chosen.message.createdAt,
                    messagePreview: chosen.messagePreview,
                  });
                }}
                style={({ pressed }) => [styles.menuActionRow, pressed && styles.disabled]}
              >
                <View style={styles.menuIconTile}>
                  <Ionicons name="flag-outline" size={18} color={colors.danger} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.menuActionLabel}>Report Message</Text>
                  <Text style={styles.menuActionHint}>
                    Report this message for moderation review
                  </Text>
                </View>
              </Pressable>

              <Pressable
                accessibilityRole="button"
                onPress={() => {
                  if (!messageMenu || !numericTaskId) return;
                  const chosen = messageMenu;
                  setMessageMenu(null);
                  setReportTarget({
                    kind: "chat-user",
                    chatId: chosen.message.id,
                    taskId: numericTaskId,
                    taskCode: task?.taskCode,
                    taskTitle,
                    senderName: chosen.senderName,
                    employeeId:
                      chosen.message.employeeID ??
                      chosen.message.employeeId ??
                      chosen.message.senderEmployeeId ??
                      chosen.message.senderEmployeeID,
                    timestamp: chosen.message.createdAt,
                    messagePreview: chosen.messagePreview,
                  });
                }}
                style={({ pressed }) => [styles.menuActionRow, pressed && styles.disabled]}
              >
                <View style={styles.menuIconTile}>
                  <Ionicons name="person-outline" size={18} color={colors.danger} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.menuActionLabel}>Report User</Text>
                  <Text style={styles.menuActionHint}>
                    Report {messageMenu?.senderName ?? "this sender"}
                  </Text>
                </View>
              </Pressable>

              <Pressable
                accessibilityRole="button"
                onPress={() => setMessageMenu(null)}
                style={styles.menuCancelButton}
              >
                <Text style={styles.menuCancelText}>Cancel</Text>
              </Pressable>
            </View>
          </View>
        </Modal>

        {/* Header three-dot menu (Task Participants / My Task Reports) */}
        <Modal
          visible={headerMenuVisible}
          transparent
          animationType="fade"
          onRequestClose={() => setHeaderMenuVisible(false)}
        >
          <View style={styles.menuModalOverlay}>
            <Pressable
              style={StyleSheet.absoluteFill}
              onPress={() => setHeaderMenuVisible(false)}
              accessible={false}
            />
            <View style={styles.menuModalCard} accessibilityViewIsModal>
              <Text style={styles.menuModalTitle}>Task Actions</Text>

              <Pressable
                accessibilityRole="button"
                onPress={() => {
                  setHeaderMenuVisible(false);
                  setParticipantsModalVisible(true);
                }}
                style={({ pressed }) => [styles.menuActionRow, pressed && styles.disabled]}
              >
                <View style={styles.menuPrimaryTile}>
                  <Ionicons name="people-outline" size={18} color={colors.primary} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.menuActionLabel}>Task Participants</Text>
                  <Text style={styles.menuActionHint}>
                    View participants or report a user without a message
                  </Text>
                </View>
              </Pressable>

              <Pressable
                accessibilityRole="button"
                onPress={() => {
                  setHeaderMenuVisible(false);
                  router.push("/my-task-reports");
                }}
                style={({ pressed }) => [styles.menuActionRow, pressed && styles.disabled]}
              >
                <View style={styles.menuPrimaryTile}>
                  <Ionicons name="document-text-outline" size={18} color={colors.primary} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.menuActionLabel}>My Task Reports</Text>
                  <Text style={styles.menuActionHint}>
                    Check the status of reports you submitted
                  </Text>
                </View>
              </Pressable>

              <Pressable
                accessibilityRole="button"
                onPress={() => setHeaderMenuVisible(false)}
                style={styles.menuCancelButton}
              >
                <Text style={styles.menuCancelText}>Cancel</Text>
              </Pressable>
            </View>
          </View>
        </Modal>

        <TaskParticipantsModal
          visible={participantsModalVisible}
          taskLabel={taskLabel}
          participants={participants}
          onClose={() => setParticipantsModalVisible(false)}
          onReportParticipant={(participant) => {
            if (!numericTaskId) return;
            setParticipantsModalVisible(false);
            setReportTarget({
              kind: "task-participant",
              taskId: numericTaskId,
              taskCode: task?.taskCode,
              taskTitle,
              employeeId: participant.employeeId,
              participantName: participant.name,
              participantRole: participant.roleLabel,
            });
          }}
        />

        <TaskReportDialog
          target={reportTarget}
          onClose={() => setReportTarget(null)}
          onViewMyReports={() => router.push("/my-task-reports")}
        />
      </SafeAreaView>
  );
}

function createStyles(colors: ReturnType<typeof useTheme>["colors"]) {
  return StyleSheet.create({
    safeArea: {
      flex: 1,
      backgroundColor: colors.background,
    },
    header: {
      flexDirection: "row",
      alignItems: "center",
      gap: 11,
      paddingHorizontal: 16,
      paddingVertical: 14,
      borderBottomWidth: 1,
      borderBottomColor: colors.border,
      backgroundColor: colors.background,
    },
    headerActionsButton: {
      width: 42,
      height: 42,
      alignItems: "center",
      justifyContent: "center",
      borderRadius: 13,
      backgroundColor: colors.surfaceSecondary,
    },
    headerStatusButton: {
      maxWidth: 120,
      minHeight: 38,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: 5,
      paddingHorizontal: 10,
      borderRadius: 11,
      backgroundColor: colors.primaryLight,
    },
    headerStatusText: {
      flexShrink: 1,
      fontSize: 11,
      fontWeight: "800",
      color: colors.primary,
    },
    headerStatusDot: {
      width: 7,
      height: 7,
      borderRadius: 4,
    },
    backButton: {
      width: 42,
      height: 42,
      alignItems: "center",
      justifyContent: "center",
      borderRadius: 13,
      backgroundColor: colors.surfaceSecondary,
    },
    title: {
      fontSize: 18,
      fontWeight: "800",
      color: colors.textPrimary,
    },
    subtitle: {
      marginTop: 2,
      fontSize: 11,
      color: colors.textSecondary,
    },
    messageList: {
      flexGrow: 1,
      padding: 16,
      gap: 12,
    },
    messageRow: {
      flexDirection: "row",
      justifyContent: "flex-start",
    },
    myMessageRow: {
      justifyContent: "flex-end",
    },
    bubble: {
      maxWidth: "85%",
      minWidth: 150,
      padding: 12,
      borderRadius: 15,
      gap: 5,
    },
    myBubble: {
      backgroundColor: colors.primaryLight,
    },
    otherBubble: {
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
    },
    moderatedBubble: {
      backgroundColor: colors.surfaceSecondary,
      borderWidth: 1,
      borderColor: colors.border,
    },
    bubblePressed: {
      opacity: 0.85,
    },
    sender: {
      fontSize: 11,
      fontWeight: "800",
      color: colors.primary,
    },
    message: {
      fontSize: 13,
      lineHeight: 20,
      color: colors.textPrimary,
    },
    moderatedNoticeRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: 6,
      paddingVertical: 2,
    },
    moderatedMessage: {
      flex: 1,
      fontSize: 12,
      fontStyle: "italic",
      color: colors.textMuted,
    },
    time: {
      fontSize: 10,
      color: colors.textMuted,
      textAlign: "right",
    },
    info: {
      padding: 12,
      textAlign: "center",
      fontSize: 12,
      color: colors.textSecondary,
    },
    suspensionBanner: {
      marginHorizontal: 12,
      marginBottom: 8,
      padding: 12,
      borderRadius: 14,
      backgroundColor: colors.dangerBackground,
      borderWidth: 1,
      borderColor: colors.danger,
      gap: 3,
    },
    suspensionBannerHeader: {
      flexDirection: "row",
      alignItems: "center",
      gap: 6,
    },
    suspensionBannerTitle: {
      flex: 1,
      fontSize: 13,
      fontWeight: "800",
      color: colors.danger,
    },
    suspensionBannerDetail: {
      fontSize: 12,
      color: colors.textPrimary,
    },
    suspensionCountdown: {
      fontSize: 12,
      fontWeight: "800",
      color: colors.danger,
    },
    sendErrorBanner: {
      marginHorizontal: 12,
      marginBottom: 6,
      paddingHorizontal: 12,
      paddingVertical: 8,
      borderRadius: 10,
      backgroundColor: colors.dangerBackground,
    },
    sendErrorText: {
      fontSize: 12,
      fontWeight: "600",
      color: colors.danger,
      textAlign: "center",
    },
    attachmentModalOverlay: {
      flex: 1,
      justifyContent: "flex-end",
      backgroundColor: "rgba(0,0,0,0.45)",
    },
    attachmentModalBackdrop: {
      ...StyleSheet.absoluteFill,
    },
    attachmentModalCard: {
      padding: 20,
      paddingBottom: 30,
      borderTopLeftRadius: 24,
      borderTopRightRadius: 24,
      backgroundColor: colors.dialogSurface,
    },
    attachmentModalHeader: {
      flexDirection: "row",
      justifyContent: "space-between",
      alignItems: "center",
      marginBottom: 22,
    },
    attachmentOptions: {
      flexDirection: "row",
      justifyContent: "space-around",
    },
    attachmentOption: {
      alignItems: "center",
      gap: 9,
      flex: 1,
    },
    attachmentOptionIcon: {
      width: 58,
      height: 58,
      borderRadius: 18,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: colors.primaryLight,
    },
    attachmentOptionText: {
      fontSize: 12,
      fontWeight: "700",
      color: colors.textPrimary,
    },
    attachmentHint: {
      marginTop: 20,
      textAlign: "center",
      fontSize: 11,
      color: colors.textMuted,
    },
    pendingAttachment: {
      flexDirection: "row",
      alignItems: "center",
      gap: 12,
      marginHorizontal: 12,
      marginBottom: 8,
      padding: 10,
      borderRadius: 13,
      backgroundColor: colors.surfaceSecondary,
    },
    pendingImage: {
      width: 46,
      height: 46,
      borderRadius: 9,
    },
    fileAttachmentTitle: {
      fontSize: 12,
      fontWeight: "800",
      color: colors.textPrimary,
    },
    fileAttachmentHint: {
      marginTop: 3,
      fontSize: 10,
      color: colors.textSecondary,
    },
    attachButton: {
      width: 40,
      height: 44,
      alignItems: "center",
      justifyContent: "center",
    },
    attachmentBubble: {
      borderWidth: StyleSheet.hairlineWidth,
      padding: 8,
    },
    messageAttachment: {
      marginTop: 5,
    },
    messageFileRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: 8,
      padding: 5,
      borderRadius: 11,
      backgroundColor: colors.surfaceSecondary,
    },
    statusModalOverlay: {
      flex: 1,
      alignItems: "center",
      justifyContent: "center",
      paddingHorizontal: 24,
      backgroundColor: "rgba(0,0,0,0.45)",
    },
    statusModalBackdrop: {
      ...StyleSheet.absoluteFill,
    },
    statusModalCard: {
      width: "100%",
      maxWidth: 390,
      padding: 18,
      borderRadius: 18,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.dialogSurface,
    },
    statusModalHeader: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      marginBottom: 13,
    },
    statusModalTitle: {
      fontSize: 16,
      fontWeight: "800",
      color: colors.textPrimary,
    },
    statusOption: {
      minHeight: 43,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      paddingHorizontal: 12,
      borderRadius: 10,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.surface,
    },
    statusOptionSelected: {
      borderColor: colors.primary,
      backgroundColor: colors.primaryLight,
    },
    statusOptionTextSelected: {
      color: colors.primary,
      fontSize: 13,
      fontWeight: "700",
    },
    combinedStatusSection: {
      gap: 8,
      paddingTop: 10,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: colors.border,
    },
    combinedLabel: {
      fontSize: 12,
      fontWeight: "700",
      color: colors.textSecondary,
    },
    combinedInput: {
      minHeight: 42,
      borderRadius: 10,
      paddingHorizontal: 12,
      paddingVertical: 8,
      backgroundColor: colors.surfaceSecondary,
      color: colors.textPrimary,
      fontSize: 13,
    },
    combinedSubmitButton: {
      minHeight: 42,
      borderRadius: 10,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: colors.primary,
    },
    combinedSubmitText: {
      fontSize: 12,
      fontWeight: "800",
      color: colors.white,
    },
    statusError: {
      marginTop: 10,
      fontSize: 12,
      textAlign: "center",
      color: colors.danger,
    },
    menuModalOverlay: {
      flex: 1,
      justifyContent: "center",
      alignItems: "center",
      padding: 20,
      backgroundColor: "rgba(0,0,0,0.48)",
    },
    menuModalCard: {
      width: "100%",
      maxWidth: 380,
      borderRadius: 20,
      padding: 16,
      backgroundColor: colors.dialogSurface,
      borderWidth: 1,
      borderColor: colors.border,
      gap: 10,
    },
    menuModalTitle: {
      fontSize: 17,
      fontWeight: "800",
      color: colors.textPrimary,
    },
    menuModalSubtitle: {
      fontSize: 12,
      color: colors.textSecondary,
      backgroundColor: colors.surfaceSecondary,
      padding: 9,
      borderRadius: 10,
    },
    menuActionRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: 12,
      padding: 10,
      borderRadius: 13,
      backgroundColor: colors.surface,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: colors.border,
    },
    menuIconTile: {
      width: 36,
      height: 36,
      borderRadius: 10,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: colors.dangerBackground,
    },
    menuPrimaryTile: {
      width: 36,
      height: 36,
      borderRadius: 10,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: colors.primaryLight,
    },
    menuActionLabel: {
      fontSize: 14,
      fontWeight: "700",
      color: colors.textPrimary,
    },
    menuActionHint: {
      marginTop: 2,
      fontSize: 11,
      color: colors.textSecondary,
    },
    menuCancelButton: {
      minHeight: 44,
      borderRadius: 12,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: colors.surfaceSecondary,
      marginTop: 2,
    },
    menuCancelText: {
      fontSize: 13,
      fontWeight: "700",
      color: colors.primary,
    },
    composer: {
      flexDirection: "row",
      alignItems: "flex-end",
      gap: 9,
      padding: 14,
      borderTopWidth: 1,
      borderTopColor: colors.border,
      backgroundColor: colors.surface,
    },
    input: {
      flex: 1,
      minHeight: 44,
      maxHeight: 100,
      borderRadius: 13,
      paddingHorizontal: 13,
      paddingVertical: 10,
      backgroundColor: colors.surfaceSecondary,
      color: colors.textPrimary,
      fontSize: 13,
    },
    sendButton: {
      width: 44,
      height: 44,
      alignItems: "center",
      justifyContent: "center",
      borderRadius: 13,
      backgroundColor: colors.primary,
    },
    disabled: {
      opacity: 0.45,
    },
    empty: {
      flex: 1,
      alignItems: "center",
      justifyContent: "center",
    },
  });
}
