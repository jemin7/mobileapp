
import { Ionicons } from "@expo/vector-icons";
import { useFocusEffect, useRouter } from "expo-router";
import { useQueryClient } from "@tanstack/react-query";
import { employeeLeavePolicyOptions } from "../../hooks/leaveQueryOptions";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useStatusSwipe } from "../../hooks/useStatusSwipe";
import {
  ActivityIndicator,
  Alert,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  View,
  KeyboardAvoidingView,
  Modal,
  Platform,
  TextInput,
  type ScrollViewInstance,
} from "react-native";
import OvertimeApprovalDetails from "../../components/OvertimeApprovalDetails";
import { decideTeamOvertimeRequest, getOvertimeSystemMinutes, type OvertimeDecision } from "../../api/overtime";
import LoadingSkeleton from "../../components/LoadingSkeleton";
import { ReimbursementReceiptLinks } from "../../components/ReimbursementReceiptPreview";
import AttendanceDateSelector from "../../components/attendance/AttendanceDateSelector";
import { SafeAreaView } from "react-native-safe-area-context";

import { AppText as Text } from "../../components/InterTypography";
import { usePullToRefresh } from "../../hooks/usePullToRefresh";
import { useTeamApprovals } from "../../hooks/useTeamApprovals";
import CursorListFooter from "../../components/CursorListFooter";
import { useCompanySubscription, useRequestPlanCheck } from "../../hooks/useCompanySubscription";
import { useAuth } from "../../auth/AuthProvider";
import {
  approveWorkflowRequest,
  decideTeamAdvance,
  rejectWorkflowRequest,
  decideTeamLeave,
  getTeamEmployeeLeaveContext,
  type TeamLeaveApproval,
  type TeamEmployeeLeaveContext,
} from "../../api/approvals";
import {
  approveReimbursementItem,
  parseReimbursementReceiptUrls,
  rejectReimbursementItem,
  updateReimbursement,
} from "../../api/reimbursement";
import { useTheme } from "../../theme/ThemeProvider";
import { formatLeaveType } from "../../api/leave";
import {
  getApprovalSortTimestamp,
  sortApprovalCardsNewestFirst,
} from "../../utils/approvalSort";

import {
  applyLeaveRange,
  buildLeaveDays,
  clearLeaveRange,
  getAvailableLeaveTypes,
  toggleLeaveDay,
  buildLeaveApprovalPayload,
  type LeaveDayStatus,
  type LeaveApprovalType,
  restoreLeaveDays,
  restoreExistingLeaveDaysToBalance,
} from "../../utils/leaveApproval";

type TeamColors = ReturnType<typeof useTheme>["colors"];
type ApprovalFilter =
  | "all"
  | "leave"
  | "reimbursement"
  | "advance"
  | "regularisation"
  | "overtime";

const LEAVE_DAY_ROW_MIN_HEIGHT = 44;
const VISIBLE_LEAVE_DAY_ROWS = 3;
const LEAVE_DAYS_SCROLL_MAX_HEIGHT =
  LEAVE_DAY_ROW_MIN_HEIGHT * VISIBLE_LEAVE_DAY_ROWS;

function getEmployeeName(
  employee?: {
    employeeFirstName?: string | null;
    employeeLastName?: string | null;
    employeeID?: string | null;
  } | null,
) {
  const name = [employee?.employeeFirstName, employee?.employeeLastName]
    .filter(Boolean)
    .join(" ")
    .trim();

  return name || employee?.employeeID || "Team member";
}

function formatDate(value?: string | null) {
  if (!value) return "—";

  const datePart = value.slice(0, 10);
  const match = datePart.match(/^(\d{4})-(\d{2})-(\d{2})$/);

  if (!match) return value;

  const [, year, month, day] = match;
  const date = new Date(Number(year), Number(month) - 1, Number(day));

  return date.toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

function formatAmount(value?: string | number | null) {
  const amount = Number(value ?? 0);

  if (!Number.isFinite(amount)) return "₹0.00";

  return `₹${amount.toLocaleString("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function showResolvedApproval(error: unknown) {
  if (!(error instanceof Error)) return false;

  const message = error.message.replace(/_/g, " ");
  if (/\balready\s+(?:been\s+)?approved\b/i.test(message)) {
    Alert.alert("Already approved", "This request has already been approved.");
    return true;
  }
  if (/\b(?:already\s+(?:been\s+)?(?:processed|decided|rejected|cancelled|canceled|acted on)|no longer pending|not (?:in )?(?:a )?pending(?: state| status)?)\b/i.test(message)) {
    Alert.alert("Request already updated", "This request is no longer awaiting a decision.");
    return true;
  }
  return false;
}

export default function ApprovalsScreen() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { colors } = useTheme();
  const styles = createStyles(colors);
  const { accessToken, user } = useAuth();
  const [actingAdvanceId, setActingAdvanceId] = useState<number | null>(null);
  const [actingReimbursement, setActingReimbursement] = useState<{
    claimId: number;
    itemId: number | null;
  } | null>(null);
  const [actingRegularisationId, setActingRegularisationId] = useState<
    number | null
  >(null);
  const [rejectionTarget, setRejectionTarget] = useState<{
    id: number;
    requestId: number;
  } | null>(null);
  const [rejectionRemark, setRejectionRemark] = useState("");

  const [leaveApprovalTarget, setLeaveApprovalTarget] =
    useState<TeamLeaveApproval | null>(null);
  const [leaveApprovalContext, setLeaveApprovalContext] =
    useState<TeamEmployeeLeaveContext | null>(null);
  const [leaveApprovalDays, setLeaveApprovalDays] = useState<LeaveDayStatus[]>(
    [],
  );
  const [leaveRange, setLeaveRange] = useState({ from: "", to: "" });
  const [selectedLeaveType, setSelectedLeaveType] = useState<
    Exclude<LeaveApprovalType, ""> | ""
  >("");
  const [selectedLeaveDayType, setSelectedLeaveDayType] =
    useState<LeaveDayStatus["dayType"]>(undefined);
  const [loadingLeaveContext, setLoadingLeaveContext] = useState(false);
  const [actingLeaveId, setActingLeaveId] = useState<number | null>(null);
  const [savingOvertime, setSavingOvertime] = useState(false);
  const overtimeDecisionInFlight = useRef(false);
  const [activeFilter, setActiveFilter] = useState<ApprovalFilter>("all");
  const [visibleApprovalCount, setVisibleApprovalCount] = useState(10);
  const [expandedRequest, setExpandedRequest] = useState<{
    kind: Exclude<ApprovalFilter, "all">;
    id: number;
  } | null>(null);

  const { data, isLoading, isError, error, refetch } = useTeamApprovals();
  const checkReimbursementAccess = useRequestPlanCheck("REIMBURSEMENT");
  const { hasModule } = useCompanySubscription();
  const showOvertime = hasModule("OVERTIME");
  const employeeId = user?.employee?.id;
  const hasAccessToken = Boolean(accessToken);
  const hasFocusedOnceRef = useRef(false);
  const refetchRef = useRef(refetch);
  refetchRef.current = refetch;

  useFocusEffect(
    useCallback(() => {
      setActiveFilter("all");
      setExpandedRequest(null);
      if (!hasAccessToken || !employeeId) return;
      if (!hasFocusedOnceRef.current) {
        hasFocusedOnceRef.current = true;
        return;
      }
      void refetchRef.current();
    }, [employeeId, hasAccessToken]),
  );

  function showDecisionError(error: unknown, title: string) {
    if (showResolvedApproval(error)) {
      void refetch({ cancelRefetch: true });
      return;
    }

    Alert.alert(title, error instanceof Error ? error.message : "Please try again.");
  }

  const handleAdvanceDecision = (
    id: number,
    status: "Approved" | "Rejected",
  ) => {
    if (actingAdvanceId !== null) return;

    if (!data?.employeeId || !accessToken) {
      Alert.alert(
        "Unable to continue",
        "Employee authentication is unavailable.",
      );
      return;
    }

    const request = data.pendingAdvances.find((item) => item.id === id);
    if (!request) return;

    const action = status === "Approved" ? "Approve" : "Reject";

    Alert.alert(
      `${action} salary advance?`,
      `Are you sure you want to ${action.toLowerCase()} this salary advance request?`,
      [
        {
          text: "Cancel",
          style: "cancel",
        },
        {
          text: action,
          style: status === "Rejected" ? "destructive" : "default",
          onPress: () => {
            void (async () => {
              setActingAdvanceId(id);

              try {
                await decideTeamAdvance(id, status, accessToken);

                await Promise.all([
                  refetch(),
                  queryClient.invalidateQueries({
                    queryKey: ["loan-advances", "mine", request.manageEmployeeID],
                  }),
                ]);

                Alert.alert(
                  "Success",
                  `Salary advance request ${status.toLowerCase()} successfully.`,
                );
              } catch (decisionError) {
                showDecisionError(decisionError, "Unable to update request");
              } finally {
                setActingAdvanceId(null);
              }
            })();
          },
        },
      ],
    );
  };

  const handleReimbursementDecision = (
    reimbursementId: number,
    itemId: number | null,
    status: "Approved" | "Rejected",
  ) => {
    if (actingReimbursement) return;
    if (!accessToken) {
      Alert.alert("Unable to continue", "Authentication is unavailable.");
      return;
    }

    const isWholeClaim = itemId === null;
    const action = status === "Approved" ? "Approve" : "Reject";
    const target = isWholeClaim ? "entire claim" : "expense";

    Alert.alert(
      `${action} ${target}?`,
      `Are you sure you want to ${action.toLowerCase()} this ${target}?`,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: action,
          style: status === "Rejected" ? "destructive" : "default",
          onPress: () => {
            void (async () => {
              setActingReimbursement({ claimId: reimbursementId, itemId });

              try {
                await checkReimbursementAccess();
                const payload = { actorRole: "MANAGER" };

                if (itemId === null) {
                  await updateReimbursement(reimbursementId, { status: "Rejected" }, accessToken);
                } else if (status === "Approved") {
                  await approveReimbursementItem(
                    reimbursementId,
                    itemId,
                    payload,
                    accessToken,
                  );
                } else {
                  await rejectReimbursementItem(
                    reimbursementId,
                    itemId,
                    payload,
                    accessToken,
                  );
                }

                await refetch();

                Alert.alert(
                  "Success",
                  `${isWholeClaim ? "Claim" : "Expense"} ${status.toLowerCase()} successfully.`,
                );
              } catch (decisionError) {
                showDecisionError(decisionError, isWholeClaim ? "Unable to reject claim" : "Unable to update expense");
              } finally {
                setActingReimbursement(null);
              }
            })();
          },
        },
      ],
    );
  };
  const handleRegularisationApproval = (id: number, requestId: number) => {
    if (!accessToken) {
      Alert.alert("Unable to continue", "Authentication is unavailable.");
      return;
    }

    Alert.alert(
      "Approve regularization?",
      "Are you sure you want to approve this attendance regularization?",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Approve",
          onPress: () => {
            void (async () => {
              setActingRegularisationId(id);

              try {
                await approveWorkflowRequest(requestId, "", accessToken);
                await refetch();

                Alert.alert("Success", "Regularization approved successfully.");
              } catch (decisionError) {
                showDecisionError(decisionError, "Unable to approve");
              } finally {
                setActingRegularisationId(null);
              }
            })();
          },
        },
      ],
    );
  };

  const handleRegularisationRejection = async () => {
    if (!rejectionTarget || !accessToken) {
      Alert.alert("Unable to continue", "Authentication is unavailable.");
      return;
    }

    const remark = rejectionRemark.trim();

    if (!remark) {
      Alert.alert("Reason required", "Enter a reason before rejecting.");
      return;
    }

    const { id, requestId } = rejectionTarget;
    setActingRegularisationId(id);

    try {
      await rejectWorkflowRequest(requestId, remark, accessToken);
      setRejectionTarget(null);
      setRejectionRemark("");
      await refetch();

      Alert.alert("Success", "Regularization rejected successfully.");
    } catch (decisionError) {
      showDecisionError(decisionError, "Unable to reject");
    } finally {
      setActingRegularisationId(null);
    }
  };
  const refreshAfterLeaveDecision = async (item: TeamLeaveApproval) => {
    await Promise.all([
      refetch(),
      queryClient.invalidateQueries({
        queryKey: ["leave", "balance", item.manageEmployeeID],
      }),
      queryClient.invalidateQueries({
        queryKey: ["leave", "requests", item.manageEmployeeID],
      }),
      queryClient.invalidateQueries({
        queryKey: ["leave", "request", item.id],
      }),
    ]);
  };

  const openLeaveApproval = async (item: TeamLeaveApproval) => {
    if (!accessToken) {
      Alert.alert("Unable to continue", "Authentication is unavailable.");
      return;
    }

    setLeaveApprovalTarget(item);
    setLeaveApprovalContext(null);
    setLeaveRange({ from: item.fromDate.slice(0, 10), to: item.toDate.slice(0, 10) });
    setLeaveApprovalDays(buildLeaveDays(item.fromDate, item.toDate));
    setSelectedLeaveType("");
    setSelectedLeaveDayType(undefined);
    setLoadingLeaveContext(true);

    try {
      const initialDays =
        item.status === "Partially Approved"
          ? restoreLeaveDays(item.fromDate, item.toDate, item.dayStatuses)
          : buildLeaveDays(item.fromDate, item.toDate);

      setLeaveApprovalDays(initialDays);

      const context = await getTeamEmployeeLeaveContext(
        item.manageEmployeeID,
        item.manageEmployee?.gender,
        accessToken,
        () => queryClient.fetchQuery(employeeLeavePolicyOptions(item.manageEmployeeID, accessToken)),
      );

      const updatedContext =
        item.status === "Partially Approved"
          ? {
              ...context,
              balance: restoreExistingLeaveDaysToBalance(
                context.balance,
                initialDays,
              ),
            }
          : context;

      setLeaveApprovalContext(updatedContext);
    } catch (contextError) {
      setLeaveApprovalTarget(null);

      Alert.alert(
        "Unable to load leave balance",
        contextError instanceof Error
          ? contextError.message
          : "Please try again.",
      );
    } finally {
      setLoadingLeaveContext(false);
    }
  };

  const handleLeaveDayPress = (date: string) => {
    if (!leaveApprovalContext || !selectedLeaveType) {
      Alert.alert(
        "Select leave type",
        "Choose a leave type before assigning a day.",
      );
      return;
    }

    if (selectedLeaveType === "ShortLeave" && !selectedLeaveDayType) {
      Alert.alert(
        "Select day type",
        "Choose how the short leave should be marked.",
      );
      return;
    }

    const result = toggleLeaveDay(
      leaveApprovalDays,
      date,
      selectedLeaveType,
      leaveApprovalContext.balance,
      selectedLeaveDayType,
    );

    if (result.exceeded) {
      Alert.alert(
        "Insufficient balance",
        `No ${selectedLeaveType} leave balance remains.`,
      );
      return;
    }

    setLeaveApprovalDays(result.days);
  };

  const handleApplyLeaveRange = (range: { from: string; to: string }) => {
    if (!leaveApprovalContext || !selectedLeaveType) {
      Alert.alert("Select leave type", "Choose a leave type before assigning a range.");
      return;
    }

    if (selectedLeaveType === "ShortLeave" && !selectedLeaveDayType) {
      Alert.alert("Select day type", "Choose how the short leave should be marked.");
      return;
    }

    const result = applyLeaveRange(
      leaveApprovalDays,
      range.from,
      range.to,
      selectedLeaveType,
      leaveApprovalContext.balance,
      selectedLeaveDayType,
    );
    setLeaveRange(range);
    setLeaveApprovalDays(result.days);

    if (result.skipped > 0) {
      Alert.alert(
        "Insufficient balance",
        `${result.assigned} assigned, ${result.skipped} left unassigned.`,
      );
    }
  };

  const submitLeaveApproval = async () => {
    if (!leaveApprovalTarget || !leaveApprovalContext || !accessToken) {
      Alert.alert(
        "Unable to continue",
        "Leave approval information is unavailable.",
      );
      return;
    }

    const assigned = leaveApprovalDays.some((day) => day.status);

    if (!assigned) {
      Alert.alert(
        "No days assigned",
        "Assign at least one leave day before approval.",
      );
      return;
    }

    setActingLeaveId(leaveApprovalTarget.id);

    try {
      const payload = buildLeaveApprovalPayload(
        leaveApprovalDays,
        leaveApprovalContext.balance,
      );

      await decideTeamLeave(
        leaveApprovalTarget.id,
        {
          ...payload,
          actorRole: "MANAGER",
        },
        accessToken,
      );

      setLeaveApprovalTarget(null);
      setLeaveApprovalContext(null);
      setLeaveApprovalDays([]);
      await refreshAfterLeaveDecision(leaveApprovalTarget);

      Alert.alert(
        "Success",
        payload.status === "Partially Approved"
          ? "Leave partially approved. Unassigned days were not approved."
          : "Leave approved successfully.",
      );
    } catch (decisionError) {
      showDecisionError(decisionError, "Unable to approve leave");
    } finally {
      setActingLeaveId(null);
    }
  };

  const rejectLeaveApproval = () => {
    if (!leaveApprovalTarget || !accessToken) {
      Alert.alert(
        "Unable to continue",
        "Leave approval information is unavailable.",
      );
      return;
    }

    Alert.alert(
      "Reject leave request?",
      "Are you sure you want to reject this leave request?",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Reject",
          style: "destructive",
          onPress: () => {
            void (async () => {
              setActingLeaveId(leaveApprovalTarget.id);

              try {
                          await decideTeamLeave(
                  leaveApprovalTarget.id,
                  {
                    status: "Rejected",
                    actorRole: "MANAGER",
                  },
                  accessToken,
                );

                setLeaveApprovalTarget(null);
                setLeaveApprovalContext(null);
                setLeaveApprovalDays([]);
                await refreshAfterLeaveDecision(leaveApprovalTarget);

                Alert.alert("Success", "Leave request rejected.");
              } catch (decisionError) {
                showDecisionError(decisionError, "Unable to reject leave");
              } finally {
                setActingLeaveId(null);
              }
            })();
          },
        },
      ],
    );
  };

  const handleRevokeDecision = (
    item: TeamLeaveApproval,
    status: "Revoked" | "Approved",
  ) => {
    if (!accessToken) {
      Alert.alert("Unable to continue", "Authentication is unavailable.");
      return;
    }

    const approvingRevocation = status === "Revoked";

    Alert.alert(
      approvingRevocation ? "Approve revocation?" : "Keep leave approved?",
      approvingRevocation
        ? "This will revoke the employee's approved leave and restore the used leave balance."
        : "This will decline the revocation request and keep the original leave approved.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: approvingRevocation ? "Approve Revocation" : "Keep Approved",
          style: approvingRevocation ? "destructive" : "default",
          onPress: () => {
            void (async () => {
              setActingLeaveId(item.id);

              try {
                          await decideTeamLeave(
                  item.id,
                  {
                    status,
                    actorRole: "MANAGER",
                  },
                  accessToken,
                );

                await refreshAfterLeaveDecision(item);

                Alert.alert(
                  "Success",
                  approvingRevocation
                    ? "Leave revocation approved. The leave balance has been restored."
                    : "Revocation declined. The original leave remains approved.",
                );
              } catch (decisionError) {
                showDecisionError(decisionError, "Unable to process revocation");
              } finally {
                setActingLeaveId(null);
              }
            })();
          },
        },
      ],
    );
  };
  async function handleOvertimeDecision(id: number, decision: OvertimeDecision) {
    if (!accessToken || !data?.pendingOvertime.some((request) => request.id === id)) {
      throw new Error("This overtime request is unavailable. Refresh approvals and try again.");
    }
    if (overtimeDecisionInFlight.current) {
      throw new Error("An overtime decision is already in progress.");
    }

    overtimeDecisionInFlight.current = true;
    setSavingOvertime(true);
    try {
      try {
        await decideTeamOvertimeRequest(id, decision, accessToken);
      } catch (decisionError) {
        if (!showResolvedApproval(decisionError)) throw decisionError;
      } finally {
        await refetch({ cancelRefetch: true });
      }
    } finally {
      overtimeDecisionInFlight.current = false;
      setSavingOvertime(false);
    }
  }

  const pullToRefresh = usePullToRefresh(() => refetch({ cancelRefetch: false }));

  const counts = useMemo(
    () => ({
      all: data?.pendingCount ?? 0,
      leave: data?.pendingLeave.length ?? 0,
      reimbursement: data?.pendingReimbursements.length ?? 0,
      advance: data?.pendingAdvances.length ?? 0,
      regularisation: data?.pendingRegularisations.length ?? 0,
      overtime: data?.pendingOvertime.length ?? 0,
    }),
    [data],
  );

  const allFilters: {
    id: ApprovalFilter;
    label: string;
  }[] = [
    { id: "all", label: "All" },
    { id: "leave", label: "Leave" },
    { id: "reimbursement", label: "Reimbursement" },
    { id: "advance", label: "Loan Advance" },
    { id: "regularisation", label: "Regularization" },
    { id: "overtime", label: "Overtime" },
  ];

  const filters = allFilters.filter((filter) => {
    if (filter.id === "all") return true;
    if (filter.id === "overtime") return showOvertime;
    return data?.moduleAccess?.[filter.id] === true;
  });

  const visibleActiveFilter = filters.some(
    (filter) => filter.id === activeFilter,
  )
    ? activeFilter
    : "all";
  const filterScrollRef = useRef<ScrollViewInstance>(null);
  const filterPositions = useRef<Partial<Record<ApprovalFilter, number>>>({});
  const handleFilterSwipe = useCallback((filter: ApprovalFilter) => {
    setExpandedRequest(null);
    setActiveFilter(filter);
  }, []);
  const statusSwipe = useStatusSwipe(
    filters.map(({ id }) => id),
    visibleActiveFilter,
    handleFilterSwipe,
    filters.length > 1,
  );

  useEffect(() => {
    const x = filterPositions.current[visibleActiveFilter];
    if (x !== undefined) filterScrollRef.current?.scrollTo({ x: Math.max(0, x - 16), animated: true });
    setVisibleApprovalCount(10);
  }, [visibleActiveFilter]);

  const unavailableFilters = filters.filter(
    (filter) => data?.unavailableCategories.includes(filter.id) &&
      (visibleActiveFilter === "all" || visibleActiveFilter === filter.id),
  );
  const overtimeRequests = showOvertime ? data?.pendingOvertime ?? [] : [];

  const leaveRequests = data?.pendingLeave ?? [];
  const cardColors = {
    leave: { background: colors.primaryLight, icon: colors.primary },
    reimbursement: { background: colors.successBackground, icon: colors.success },
    advance: { background: colors.warningBackground, icon: colors.warning },
    regularisation: { background: colors.dangerBackground, icon: colors.danger },
    overtime: { background: colors.primaryLight, icon: colors.primary },
  };
  const sortReferenceNowMs = Date.now();
  const cards = sortApprovalCardsNewestFirst([
    ...leaveRequests.map((item) => ({
      kind: "leave" as const,
      id: item.id,
      sortAt: getApprovalSortTimestamp(item as unknown as Record<string, unknown>, {
        preferUpdated: item.status === "RevokePending",
        fallbackDates: [item.fromDate],
        nowMs: sortReferenceNowMs,
      }),
      employee: item.manageEmployeeID === employeeId ? "Your request" : getEmployeeName(item.manageEmployee),
      label: "Leave",
      icon: "calendar-outline" as const,
      status: item.status,
      detail: `${formatLeaveType(item.appliedLeaveType || "Leave")} · ${formatDate(item.fromDate)} – ${formatDate(item.toDate)}`,
    })),
    ...(data?.pendingReimbursements ?? []).map((item) => ({
      kind: "reimbursement" as const,
      id: item.id,
      sortAt: getApprovalSortTimestamp(item as unknown as Record<string, unknown>, {
        extraTimestampSources: item.items ?? [],
        fallbackDates: [item.date],
        nowMs: sortReferenceNowMs,
      }),
      employee: item.manageEmployeeID === employeeId ? "Your request" : getEmployeeName(item.manageEmployee),
      label: "Reimbursement",
      icon: "receipt-outline" as const,
      status: item.status,
      detail: `${formatAmount(item.items.reduce((total, expense) => total + Number(expense.amount || 0), 0))} · ${item.items.length} ${item.items.length === 1 ? "expense" : "expenses"}`,
    })),
    ...(data?.pendingAdvances ?? []).map((item) => ({
      kind: "advance" as const,
      id: item.id,
      sortAt: getApprovalSortTimestamp(item as unknown as Record<string, unknown>, {
        nowMs: sortReferenceNowMs,
      }),
      employee: item.manageEmployeeID === employeeId ? "Your request" : getEmployeeName(item.manageEmployee),
      label: "Salary advance",
      icon: "wallet-outline" as const,
      status: item.status,
      detail: formatAmount(item.advanceAmount),
    })),
    ...(data?.pendingRegularisations ?? []).map((item) => ({
      kind: "regularisation" as const,
      id: item.id,
      sortAt: getApprovalSortTimestamp(item as unknown as Record<string, unknown>, {
        extraTimestampSources: [item.approval],
        fallbackDates: [item.attendanceDate],
        nowMs: sortReferenceNowMs,
      }),
      employee: item.manageEmployeeID === employeeId ? "Your request" : getEmployeeName(item.manageEmployee),
      label: "Regularization",
      icon: "time-outline" as const,
      status: item.canApprove ? "Pending" : "Awaiting approval",
      detail: `${formatDate(item.attendanceDate)} · ${item.actualStatus || "—"} → ${item.requestedStatus || "—"}`,
    })),
    ...overtimeRequests.map((item) => ({
      kind: "overtime" as const,
      id: item.id,
      sortAt: getApprovalSortTimestamp(item as unknown as Record<string, unknown>, {
        preferUpdated: item.changeRequestStatus === "PENDING",
        fallbackDates: [item.workDate],
        nowMs: sortReferenceNowMs,
      }),
      employee: getEmployeeName(item.employee),
      label: "Overtime",
      icon: "time-outline" as const,
      status: item.changeRequestStatus === "PENDING" ? "Change pending" : "Pending",
      detail: `${formatDate(item.workDate)} · ${getOvertimeSystemMinutes(item)} min`,
    })),
  ]);
  const visibleCards = cards.filter((card) =>
    visibleActiveFilter === "all" || card.kind === visibleActiveFilter,
  );
  const expandedOvertime = expandedRequest?.kind === "overtime"
    ? overtimeRequests.find(({ id }) => id === expandedRequest.id)
    : undefined;
  const expandedDetails = expandedRequest ? (
    <>
      {expandedOvertime && (
        <OvertimeApprovalDetails
          key={expandedOvertime.id}
          request={expandedOvertime}
          busy={savingOvertime}
          onDecision={(decision) => handleOvertimeDecision(expandedOvertime.id, decision)}
        />
      )}
      {expandedRequest?.kind === "leave" && data &&
        leaveRequests.filter((item) => item.id === expandedRequest.id).map((item) => (
          <View key={`leave-${item.id}`}>
            <View style={styles.cardDetails}>
              <Text style={styles.detailText}>
                {item.appliedLeaveType || "Leave"}
              </Text>
              <Text style={styles.detailText}>
                {formatDate(item.fromDate)} – {formatDate(item.toDate)}
              </Text>
              {item.purpose ? (
                <Text style={styles.reasonText}>{item.purpose}</Text>
              ) : null}
            </View>

            {item.status === "RevokePending" ? (
              <View
                style={{
                  flexDirection: "row",
                  gap: 10,
                  marginTop: 12,
                }}
              >
                <Pressable
                  disabled={actingLeaveId !== null}
                  onPress={() => handleRevokeDecision(item, "Approved")}
                  style={{
                    flex: 1,
                    paddingVertical: 12,
                    alignItems: "center",
                    borderRadius: 12,
                    backgroundColor: colors.primaryLight,
                    opacity: actingLeaveId !== null ? 0.5 : 1,
                  }}
                >
                  <Text
                    style={{
                      color: colors.primary,
                      fontWeight: "800",
                      fontSize: 12,
                    }}
                  >
                    Keep Approved
                  </Text>
                </Pressable>

                <Pressable
                  disabled={actingLeaveId !== null}
                  onPress={() => handleRevokeDecision(item, "Revoked")}
                  style={{
                    flex: 1,
                    paddingVertical: 12,
                    alignItems: "center",
                    borderRadius: 12,
                    backgroundColor: colors.dangerBackground,
                    opacity: actingLeaveId !== null ? 0.5 : 1,
                  }}
                >
                  <Text
                    style={{
                      color: colors.danger,
                      fontWeight: "800",
                      fontSize: 12,
                    }}
                  >
                    Approve Revocation
                  </Text>
                </Pressable>
              </View>
            ) : (
              <Pressable
                disabled={loadingLeaveContext || actingLeaveId !== null}
                onPress={() => void openLeaveApproval(item)}
                style={{
                  marginTop: 12,
                  paddingVertical: 12,
                  alignItems: "center",
                  borderRadius: 12,
                  backgroundColor: colors.primary,
                  opacity:
                    loadingLeaveContext || actingLeaveId !== null ? 0.5 : 1,
                }}
              >
                <Text
                  style={{
                    color: colors.white,
                    fontSize: 13,
                    fontWeight: "800",
                  }}
                >
                  {loadingLeaveContext ? "Loading..." : "Review Leave"}
                </Text>
              </Pressable>
            )}
          </View>
        ))}

      {expandedRequest?.kind === "reimbursement" &&
        data?.pendingReimbursements.filter((item) => item.id === expandedRequest.id).map((item) => {
          const pendingItems = (item.items ?? []).filter(
            (expense) => (expense.status ?? "Pending") === "Pending",
          );

          const total = item.items.reduce(
            (sum, expense) => sum + Number(expense.amount || 0),
            0,
          );

          return (
            <View key={`reimbursement-${item.id}`}>
              <View style={styles.cardDetails}>
                <Text style={styles.amountText}>{formatAmount(total)}</Text>
                <Text style={styles.detailText}>
                  Date: {formatDate(item.date)}
                </Text>
                <View style={{ gap: 12, marginTop: 6 }}>
                  {pendingItems.map((expense) => {
                    const receiptUrls = parseReimbursementReceiptUrls(expense.receiptUrls);
                    const hasReceipt =
                      receiptUrls.length > 0 || Boolean(expense.attachment?.trim());
                    return (
                    <View
                      key={expense.id}
                      style={{
                        paddingTop: 12,
                        borderTopWidth: 1,
                        borderTopColor: colors.border,
                        gap: 9,
                      }}
                    >
                      <View
                        style={{
                          flexDirection: "row",
                          justifyContent: "space-between",
                          gap: 10,
                        }}
                      >
                        <View style={{ flex: 1, gap: 3 }}>
                          <Text style={styles.detailText}>
                            {expense.reimbursementType || "Expense"}
                          </Text>
                          {expense.description ? (
                            <Text style={styles.reasonText}>
                              {expense.description}
                            </Text>
                          ) : null}
                        </View>

                        <Text style={styles.amountText}>
                          {formatAmount(expense.amount)}
                        </Text>
                      </View>

                      {hasReceipt ? (
                        <ReimbursementReceiptLinks
                          attachment={expense.attachment}
                          receiptUrls={receiptUrls}
                          expense={{ claimId: item.id, itemId: expense.id, employeeId: item.manageEmployeeID }}
                          label="Preview receipt"
                        />
                      ) : null}

                      <View style={{ flexDirection: "row", gap: 9 }}>
                        <Pressable
                          disabled={actingReimbursement !== null}
                          onPress={() =>
                            handleReimbursementDecision(
                              item.id,
                              expense.id,
                              "Rejected",
                            )
                          }
                          style={{
                            flex: 1,
                            paddingVertical: 10,
                            alignItems: "center",
                            borderRadius: 10,
                            borderWidth: 1,
                            borderColor: colors.danger,
                            opacity:
                              actingReimbursement !== null ? 0.5 : 1,
                          }}
                        >
                          <Text
                            style={{
                              color: colors.danger,
                              fontSize: 12,
                              fontWeight: "800",
                            }}
                          >
                            {actingReimbursement?.claimId === item.id &&
                            actingReimbursement.itemId === expense.id
                              ? "Processing..."
                              : "Reject"}
                          </Text>
                        </Pressable>

                        <Pressable
                          disabled={actingReimbursement !== null}
                          onPress={() =>
                            handleReimbursementDecision(
                              item.id,
                              expense.id,
                              "Approved",
                            )
                          }
                          style={{
                            flex: 1,
                            paddingVertical: 10,
                            alignItems: "center",
                            borderRadius: 10,
                            backgroundColor: colors.success,
                            opacity:
                              actingReimbursement !== null ? 0.5 : 1,
                          }}
                        >
                          <Text
                            style={{
                              color: colors.white,
                              fontSize: 12,
                              fontWeight: "800",
                            }}
                          >
                            {actingReimbursement?.claimId === item.id &&
                            actingReimbursement.itemId === expense.id
                              ? "Processing..."
                              : "Approve"}
                          </Text>
                        </Pressable>
                      </View>
                    </View>
                    );
                  })}
                </View>
                <Pressable
                  accessibilityRole="button"
                  disabled={actingReimbursement !== null}
                  onPress={() => handleReimbursementDecision(item.id, null, "Rejected")}
                  style={[
                    styles.rejectClaimButton,
                    actingReimbursement !== null && styles.disabledApprovalAction,
                  ]}
                >
                  <Text style={styles.rejectClaimText}>
                    {actingReimbursement?.claimId === item.id && actingReimbursement.itemId === null
                      ? "Processing..."
                      : "Reject entire claim"}
                  </Text>
                </Pressable>
              </View>
            </View>
          );
        })}

      {expandedRequest?.kind === "advance" &&
        data?.pendingAdvances.filter((item) => item.id === expandedRequest.id).map((item) => (
          <View key={`advance-${item.id}`}>
            <View style={styles.cardDetails}>
              <Text style={styles.amountText}>
                {formatAmount(item.advanceAmount)}
              </Text>
              {item.reason ? (
                <Text style={styles.reasonText}>{item.reason}</Text>
              ) : null}
            </View>

            <View style={styles.advanceActions}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Reject salary advance"
                disabled={actingAdvanceId !== null}
                onPress={() => handleAdvanceDecision(item.id, "Rejected")}
                style={[
                  styles.advanceActionButton,
                  styles.advanceRejectButton,
                  actingAdvanceId !== null && styles.disabledApprovalAction,
                ]}
              >
                <Text style={styles.rejectClaimText}>Reject</Text>
              </Pressable>

              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Approve salary advance"
                disabled={actingAdvanceId !== null}
                onPress={() => handleAdvanceDecision(item.id, "Approved")}
                style={[
                  styles.advanceActionButton,
                  styles.advanceApproveButton,
                  actingAdvanceId !== null && styles.disabledApprovalAction,
                ]}
              >
                <Text style={styles.advanceApproveText}>Approve</Text>
              </Pressable>
            </View>
            {actingAdvanceId === item.id && (
              <Text accessibilityLiveRegion="polite" style={styles.advanceProgress}>
                Updating request…
              </Text>
            )}
          </View>
        ))}

      {expandedRequest?.kind === "regularisation" &&
        data?.pendingRegularisations.filter((item) => item.id === expandedRequest.id).map((item) => (
          <View key={`regularisation-${item.id}`}>
            <View style={styles.cardDetails}>
              <Text style={styles.detailText}>
                Date: {formatDate(item.attendanceDate)}
              </Text>
              <Text style={styles.detailText}>
                {item.actualStatus || "—"} → {item.requestedStatus || "—"}
              </Text>
              {item.canApprove && item.approval ? (
                <View
                  style={{ flexDirection: "row", gap: 10, marginTop: 10 }}
                >
                  {item.approval.canReject && (
                    <Pressable
                      disabled={actingRegularisationId !== null}
                      onPress={() => {
                        setRejectionRemark("");
                        setRejectionTarget({
                          id: item.id,
                          requestId: item.approval!.requestID,
                        });
                      }}
                      style={{
                        flex: 1,
                        paddingVertical: 12,
                        alignItems: "center",
                        borderRadius: 12,
                        borderWidth: 1,
                        borderColor: colors.danger,
                        backgroundColor: colors.surface,
                        opacity: actingRegularisationId !== null ? 0.5 : 1,
                      }}
                    >
                      <Text
                        style={{
                          color: colors.danger,
                          fontSize: 12,
                          fontWeight: "800",
                        }}
                      >
                        Reject
                      </Text>
                    </Pressable>
                  )}

                  <Pressable
                    disabled={actingRegularisationId !== null}
                    onPress={() =>
                      handleRegularisationApproval(
                        item.id,
                        item.approval!.requestID,
                      )
                    }
                    style={{
                      flex: 1,
                      paddingVertical: 12,
                      alignItems: "center",
                      borderRadius: 12,
                      backgroundColor: colors.success,
                      opacity: actingRegularisationId !== null ? 0.5 : 1,
                    }}
                  >
                    <Text
                      style={{
                        color: colors.white,
                        fontSize: 12,
                        fontWeight: "800",
                      }}
                    >
                      {actingRegularisationId === item.id
                        ? "Processing..."
                        : "Approve"}
                    </Text>
                  </Pressable>
                </View>
              ) : null}

              <View
                style={[
                  styles.statusBadge,
                  {
                    alignSelf: "flex-start",
                    backgroundColor: item.canApprove
                      ? colors.warningBackground
                      : colors.surfaceSecondary,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.statusText,
                    {
                      color: item.canApprove
                        ? colors.warning
                        : colors.textSecondary,
                    },
                  ]}
                >
                  {item.canApprove
                    ? "Awaiting your action"
                    : "Waiting for approval step"}
                </Text>
              </View>
            </View>
          </View>
        ))}
    </>
  ) : null;

  return (
    <SafeAreaView style={styles.container} edges={["top", "left", "right"]}>
      <View style={styles.header}>
        <Pressable
          onPress={() => {
            if (router.canGoBack()) {
              router.back();
            } else {
              router.replace("/(tabs)");
            }
          }}
          style={styles.backButton}
          accessibilityRole="button"
          accessibilityLabel="Go back"
        >
          <Ionicons name="arrow-back" size={21} color={colors.textPrimary} />
        </Pressable>

        <View style={styles.headerText}>
          <Text style={styles.title}>Team Approvals</Text>
          <Text style={styles.subtitle}>Review requests from your team</Text>
        </View>
      </View>

      {isLoading ? (
        <LoadingSkeleton
          label="Loading pending approvals"
          variant="summary"
          style={styles.summarySkeleton}
        />
      ) : !isError && data?.hasApprovalsAccess ? (
        <View style={styles.summaryCard}>
          <View style={styles.summaryIcon}>
            <Ionicons
              name="clipboard-outline"
              size={25}
              color={colors.primary}
            />
          </View>

          <View style={styles.summaryText}>
            <Text style={styles.summaryLabel}>Pending approvals</Text>
            <Text style={styles.summaryDescription}>
              Requests currently waiting for review
            </Text>
          </View>

          <Text style={styles.summaryCount}>{data?.pendingCount ?? 0}</Text>
        </View>
      ) : null}

      {data?.hasApprovalsAccess !== false && (
        <ScrollView
          ref={filterScrollRef}
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.filterContent}
          style={styles.filterScroll}
        >
          {filters.map((filter) => {
            const selected = visibleActiveFilter === filter.id;

            return (
              <Pressable
                key={filter.id}
                onLayout={({ nativeEvent }) => {
                  filterPositions.current[filter.id] = nativeEvent.layout.x;
                }}
                onPress={() => setActiveFilter(filter.id)}
                style={[styles.filterChip, selected && styles.filterChipActive]}
                accessibilityRole="button"
                accessibilityState={{ selected }}
              >
                <Text
                  style={[
                    styles.filterText,
                    selected && styles.filterTextActive,
                  ]}
                >
                  {filter.label}
                </Text>

                <View
                  style={[
                    styles.filterCount,
                    selected && styles.filterCountActive,
                  ]}
                >
                  <Text
                    style={[
                      styles.filterCountText,
                      selected && styles.filterCountTextActive,
                    ]}
                  >
                    {String(counts[filter.id])}
                  </Text>
                </View>
              </Pressable>
            );
          })}
        </ScrollView>
      )}

      {isLoading ? (
        <LoadingSkeleton label="Loading approvals" variant="cards" count={3} style={styles.listContent} />
      ) : isError ? (
        <View style={styles.stateContainer}>
          <Ionicons
            name="cloud-offline-outline"
            size={38}
            color={colors.textSecondary}
          />

          <Text style={styles.stateTitle}>Couldn't load approvals</Text>

          <Text style={styles.stateMessage}>
            {error instanceof Error
              ? error.message
              : "Please check your connection and try again."}
          </Text>

          <Pressable onPress={() => void refetch()} style={styles.retryButton}>
            <Text style={styles.retryText}>Try Again</Text>
          </Pressable>
        </View>
      ) : data && !data.hasApprovalsAccess ? (
        <View style={styles.stateContainer}>
          <Ionicons
            name="lock-closed-outline"
            size={38}
            color={colors.textSecondary}
          />
          <Text style={styles.stateTitle}>Team Approvals unavailable</Text>
          <Text style={styles.stateMessage}>
            Your company plan does not include Team Approvals access. Please
            contact your company administrator.
          </Text>
        </View>
      ) : (
        <View style={styles.list} collapsable={false} {...statusSwipe}>
          <ScrollView
            onScroll={({ nativeEvent: { contentOffset, contentSize, layoutMeasurement } }) => {
              if (visibleApprovalCount < visibleCards.length &&
                contentSize.height - contentOffset.y - layoutMeasurement.height < 160) {
                setVisibleApprovalCount(visibleApprovalCount + 10);
              }
            }}
            scrollEventThrottle={32}
            style={styles.list}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={styles.listContent}
            showsVerticalScrollIndicator={false}
            refreshControl={
              <RefreshControl
                refreshing={pullToRefresh.refreshing}
                onRefresh={pullToRefresh.onRefresh}
                tintColor={colors.primary}
                colors={[colors.primary]}
                progressBackgroundColor={colors.surface}
              />
            }
          >
            {unavailableFilters.length > 0 && (
              <View style={styles.emptyContainer}>
                <Text style={styles.emptyMessage}>
                  {`Couldn't load ${unavailableFilters.map((filter) => filter.label).join(", ")} approvals.`}
                </Text>
                <Pressable onPress={() => void refetch()} style={styles.retryButton}>
                  <Text style={styles.retryText}>Try again</Text>
                </Pressable>
              </View>
            )}
            {visibleActiveFilter === "regularisation" && data?.regularisationUnavailableReason && (
              <View style={styles.emptyContainer}>
                <Text style={styles.emptyMessage}>
                  {data.regularisationUnavailableReason}
                </Text>
              </View>
            )}
            {visibleCards.slice(0, visibleApprovalCount).map((card) => {
              const isExpanded = expandedRequest?.kind === card.kind && expandedRequest.id === card.id;
              const palette = cardColors[card.kind];
              const status = card.status === "RevokePending" ? "Revoke Pending" : card.status;

              return (
                <View key={`${card.kind}-${card.id}`} style={styles.card}>
                  <Pressable
                    onPress={() => setExpandedRequest(isExpanded ? null : { kind: card.kind, id: card.id })}
                    accessibilityRole="button"
                    accessibilityState={{ expanded: isExpanded }}
                    accessibilityLabel={`${card.label}, ${card.employee}, ${card.status}, ${card.detail}`}
                  >
                    <View style={styles.cardTop}>
                      <View style={[styles.cardIcon, { backgroundColor: palette.background }]}>
                        <Ionicons name={card.icon} size={21} color={palette.icon} />
                      </View>
                      <View style={styles.cardMain}>
                        <Text style={styles.employeeName} numberOfLines={1}>{card.employee}</Text>
                        <Text style={styles.cardCategory} numberOfLines={1}>{card.label}</Text>
                        <Text style={styles.detailText} numberOfLines={2}>{card.detail}</Text>
                      </View>
                      <View style={[styles.statusBadge, { backgroundColor: colors.warningBackground }]}>
                        <Text style={[styles.statusText, { color: colors.warning }]}>{status}</Text>
                      </View>
                      <Ionicons
                        name={isExpanded ? "chevron-up" : "chevron-down"}
                        size={18}
                        color={colors.textSecondary}
                      />
                    </View>
                  </Pressable>
                  {isExpanded ? expandedDetails : null}
                </View>
              );
            })}

            {visibleCards.length === 0 &&
              unavailableFilters.length === 0 &&
              !(visibleActiveFilter === "regularisation" && data?.regularisationUnavailableReason) && (
              <View style={styles.emptyContainer}>
                <View style={styles.emptyIcon}>
                  <Ionicons
                    name="checkmark-done-outline"
                    size={30}
                    color={colors.success}
                  />
                </View>

                <Text style={styles.emptyTitle}>No pending approvals</Text>

                <Text style={styles.emptyMessage}>
                  There are no requests in this category right now.
                </Text>
              </View>
            )}
            <CursorListFooter hasMore={visibleApprovalCount < visibleCards.length} loading={false} failed={false} onLoadMore={() => setVisibleApprovalCount(visibleApprovalCount + 10)} />
          </ScrollView>
        </View>
      )}
      <Modal
        visible={rejectionTarget !== null}
        transparent
        animationType="fade"
        onRequestClose={() => {
          if (actingRegularisationId === null) {
            setRejectionTarget(null);
            setRejectionRemark("");
          }
        }}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === "ios" ? "padding" : undefined}
          style={{
            flex: 1,

            width: "100%",
            justifyContent: "center",
            padding: 24,
            backgroundColor: "rgba(0,0,0,0.48)",
          }}
        >
          <View
            style={{
              backgroundColor: colors.dialogSurface,
              borderRadius: 18,
              padding: 20,
              gap: 12,
            }}
          >
            <Text
              style={{
                color: colors.textPrimary,
                fontSize: 18,
                fontWeight: "800",
              }}
            >
              Reject regularization
            </Text>

            <Text style={{ color: colors.textSecondary, fontSize: 13 }}>
              Enter the reason for rejecting this attendance regularization.
            </Text>

            <TextInput
              value={rejectionRemark}
              onChangeText={setRejectionRemark}
              placeholder="Enter rejection reason"
              placeholderTextColor={colors.textSecondary}
              multiline
              editable={actingRegularisationId === null}
              style={{
                minHeight: 110,
                textAlignVertical: "top",
                borderWidth: 1,
                borderColor: colors.border,
                borderRadius: 12,
                padding: 12,
                color: colors.textPrimary,
                fontSize: 14,
              }}
            />

            <View style={{ flexDirection: "row", gap: 10 }}>
              <Pressable
                disabled={actingRegularisationId !== null}
                onPress={() => {
                  setRejectionTarget(null);
                  setRejectionRemark("");
                }}
                style={{
                  flex: 1,
                  paddingVertical: 12,
                  alignItems: "center",
                  borderRadius: 12,
                  borderWidth: 1,
                  borderColor: colors.border,
                }}
              >
                <Text style={{ color: colors.textPrimary, fontWeight: "700" }}>
                  Cancel
                </Text>
              </Pressable>

              <Pressable
                disabled={
                  actingRegularisationId !== null || !rejectionRemark.trim()
                }
                onPress={() => void handleRegularisationRejection()}
                style={{
                  flex: 1,
                  paddingVertical: 12,
                  alignItems: "center",
                  borderRadius: 12,
                  backgroundColor: colors.danger,
                  opacity:
                    actingRegularisationId !== null || !rejectionRemark.trim()
                      ? 0.5
                      : 1,
                }}
              >
                <Text style={{ color: colors.white, fontWeight: "800" }}>
                  {actingRegularisationId !== null
                    ? "Processing..."
                    : "Confirm Reject"}
                </Text>
              </Pressable>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>
      <Modal
        visible={leaveApprovalTarget !== null}
        transparent
        animationType="slide"
        onRequestClose={() => {
          if (actingLeaveId === null) {
            setLeaveApprovalTarget(null);
            setLeaveApprovalContext(null);
            setLeaveApprovalDays([]);
          }
        }}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === "ios" ? "padding" : undefined}
          style={{
            flex: 1,
            width: "100%",
            justifyContent: "center",
            padding: 12,
            backgroundColor: "rgba(0,0,0,0.5)",
          }}
        >
          <View
            style={{
              backgroundColor: colors.dialogSurface,
              borderRadius: 20,
              borderWidth: StyleSheet.hairlineWidth,
              borderColor: colors.border,
              maxHeight: "92%",
              overflow: "hidden",
            }}
          >
            <View
              style={{
                padding: 18,
                borderBottomWidth: StyleSheet.hairlineWidth,
                borderBottomColor: colors.border,
                flexDirection: "row",
                alignItems: "center",
              }}
            >
              <View style={{ flex: 1 }}>
                <Text
                  style={{
                    color: colors.textPrimary,
                    fontSize: 18,
                    fontWeight: "800",
                  }}
                >
                  Review Leave
                </Text>
                <Text
                  style={{
                    color: colors.textSecondary,
                    fontSize: 12,
                    marginTop: 3,
                  }}
                >
                  {leaveApprovalTarget
                    ? getEmployeeName(leaveApprovalTarget.manageEmployee)
                    : "Leave request"}
                </Text>
              </View>

              <Pressable
                disabled={actingLeaveId !== null}
                onPress={() => {
                  setLeaveApprovalTarget(null);
                  setLeaveApprovalContext(null);
                  setLeaveApprovalDays([]);
                }}
                style={{ padding: 8 }}
              >
                <Ionicons name="close" size={23} color={colors.textPrimary} />
              </Pressable>
            </View>

            <ScrollView
              nestedScrollEnabled
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={{ padding: 16, gap: 16 }}
            >
              {loadingLeaveContext || !leaveApprovalContext ? (
                <View style={{ padding: 30, alignItems: "center", gap: 10 }}>
                  <ActivityIndicator size="large" color={colors.primary} />
                  <Text style={{ color: colors.textSecondary }}>
                    Loading leave review…
                  </Text>
                </View>
              ) : (
                <>
                  <View style={{ gap: 9 }}>
                    <Text
                      style={{
                        color: colors.textPrimary,
                        fontSize: 13,
                        fontWeight: "800",
                      }}
                    >
                      Select leave type
                    </Text>

                    <View
                      style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}
                    >
                      {getAvailableLeaveTypes(
                        leaveApprovalContext.balance,
                        leaveApprovalContext.gender,
                      ).map((type) => (
                        <Pressable
                          key={type}
                          onPress={() => {
                            setSelectedLeaveType(type);
                            setSelectedLeaveDayType(undefined);
                          }}
                          style={{
                            paddingHorizontal: 12,
                            paddingVertical: 9,
                            borderRadius: 10,
                            backgroundColor:
                              selectedLeaveType === type
                                ? colors.primary
                                : colors.surface,
                            borderWidth: 1,
                            borderColor:
                              selectedLeaveType === type
                                ? colors.primary
                                : colors.border,
                          }}
                        >
                          <Text
                            style={{
                              color:
                                selectedLeaveType === type
                                  ? colors.white
                                  : colors.textPrimary,
                              fontSize: 11,
                              fontWeight: "700",
                            }}
                          >
                            {type === "LoP" ? "Loss of Pay" : type}
                          </Text>
                        </Pressable>
                      ))}
                    </View>
                  </View>

                  {selectedLeaveType === "ShortLeave" && (
                    <View style={{ gap: 8 }}>
                      <Text
                        style={{
                          color: colors.textPrimary,
                          fontSize: 12,
                          fontWeight: "700",
                        }}
                      >
                        Short leave day type
                      </Text>

                      <View
                        style={{
                          flexDirection: "row",
                          flexWrap: "wrap",
                          gap: 7,
                        }}
                      >
                        {(
                          ["Present", "LateMark", "Halfday", "Absent"] as const
                        ).map((type) => (
                          <Pressable
                            key={type}
                            onPress={() => setSelectedLeaveDayType(type)}
                            style={{
                              padding: 9,
                              borderRadius: 9,
                              borderWidth: 1,
                              borderColor:
                                selectedLeaveDayType === type
                                  ? colors.primary
                                  : colors.border,
                              backgroundColor:
                                selectedLeaveDayType === type
                                  ? colors.primaryLight
                                  : colors.surface,
                            }}
                          >
                            <Text
                              style={{
                                color: colors.textPrimary,
                                fontSize: 11,
                                fontWeight: "600",
                              }}
                            >
                              {type === "LateMark"
                                ? "Late Mark"
                                : type === "Halfday"
                                  ? "Half Day"
                                  : type}
                            </Text>
                          </Pressable>
                        ))}
                      </View>
                    </View>
                  )}

                  {leaveApprovalTarget && (
                    <View style={styles.leaveRangeSection}>
                      <Text style={styles.leaveRangeTitle}>Assign by date range</Text>
                      <View style={styles.leaveRangeRow}>
                        <View style={styles.leaveRangeField}>
                          <Text style={styles.detailText}>From</Text>
                          <AttendanceDateSelector
                            label="From"
                            selectedDate={leaveRange.from}
                            minimumDateKey={leaveApprovalTarget.fromDate.slice(0, 10)}
                            maximumDateKey={leaveRange.to}
                            onDateChange={(from) => setLeaveRange((range) => ({ ...range, from }))}
                          />
                        </View>
                        <View style={styles.leaveRangeField}>
                          <Text style={styles.detailText}>To</Text>
                          <AttendanceDateSelector
                            label="To"
                            selectedDate={leaveRange.to}
                            minimumDateKey={leaveRange.from}
                            maximumDateKey={leaveApprovalTarget.toDate.slice(0, 10)}
                            onDateChange={(to) => setLeaveRange((range) => ({ ...range, to }))}
                          />
                        </View>
                      </View>
                      <View style={styles.leaveRangeRow}>
                        {[
                          { label: "Apply to range", onPress: () => handleApplyLeaveRange(leaveRange) },
                          {
                            label: "Clear range",
                            onPress: () => setLeaveApprovalDays((days) =>
                              clearLeaveRange(days, leaveRange.from, leaveRange.to),
                            ),
                          },
                          {
                            label: "Apply to full period",
                            onPress: () => handleApplyLeaveRange({
                              from: leaveApprovalTarget.fromDate.slice(0, 10),
                              to: leaveApprovalTarget.toDate.slice(0, 10),
                            }),
                          },
                        ].map(({ label, onPress }) => (
                          <Pressable
                            key={label}
                            accessibilityRole="button"
                            disabled={actingLeaveId !== null}
                            onPress={onPress}
                            style={[
                              styles.leaveRangeButton,
                              actingLeaveId !== null && styles.disabledApprovalAction,
                            ]}
                          >
                            <Text style={styles.leaveRangeButtonText}>{label}</Text>
                          </Pressable>
                        ))}
                      </View>
                    </View>
                  )}

                  <View style={{ gap: 8 }}>
                    <View
                      style={{
                        flexDirection: "row",
                        justifyContent: "space-between",
                      }}
                    >
                      <Text
                        style={{
                          color: colors.textPrimary,
                          fontSize: 13,
                          fontWeight: "800",
                        }}
                      >
                        Assign leave day by day
                      </Text>
                      <Text
                        style={{
                          color: colors.primary,
                          fontSize: 12,
                          fontWeight: "800",
                        }}
                      >
                        {leaveApprovalDays.filter((day) => day.status).length}/
                        {leaveApprovalDays.length}
                      </Text>
                    </View>

                    <View
                      style={{
                        borderRadius: 12,
                        overflow: "hidden",
                        borderWidth: 1,
                        borderColor: colors.border,
                      }}
                    >
                      <ScrollView
                        nestedScrollEnabled
                        keyboardShouldPersistTaps="handled"
                        showsVerticalScrollIndicator={
                          leaveApprovalDays.length > VISIBLE_LEAVE_DAY_ROWS
                        }
                        style={{ maxHeight: LEAVE_DAYS_SCROLL_MAX_HEIGHT }}
                      >
                        {leaveApprovalDays.map((day, index) => (
                          <Pressable
                            key={day.date}
                            disabled={
                              !selectedLeaveType || actingLeaveId !== null
                            }
                            onPress={() => handleLeaveDayPress(day.date)}
                            style={{
                              minHeight: LEAVE_DAY_ROW_MIN_HEIGHT,
                              paddingHorizontal: 12,
                              paddingVertical: 11,
                              flexDirection: "row",
                              alignItems: "center",
                              justifyContent: "space-between",
                              backgroundColor: day.status
                                ? colors.successBackground
                                : colors.surface,
                              borderBottomWidth:
                                index !== leaveApprovalDays.length - 1 ? 1 : 0,
                              borderBottomColor: colors.border,
                            }}
                          >
                            <Text
                              style={{ color: colors.textPrimary, fontSize: 12 }}
                            >
                              {formatDate(day.date)}
                            </Text>

                            <Text
                              style={{
                                color: day.status
                                  ? colors.success
                                  : colors.textSecondary,
                                fontSize: 11,
                                fontWeight: "700",
                              }}
                            >
                              {day.status || "Not approved"}
                              {day.status === "ShortLeave" && day.dayType
                                ? ` (${day.dayType})`
                                : ""}
                            </Text>
                          </Pressable>
                        ))}
                      </ScrollView>
                    </View>

                    <Text style={{ color: colors.textSecondary, fontSize: 11 }}>
                      Unassigned days will not be approved. Tap an assigned day
                      again to clear it.
                    </Text>
                  </View>
                </>
              )}
            </ScrollView>

            <View
              style={{
                padding: 14,
                flexDirection: "row",
                gap: 8,
                borderTopWidth: 1,
                borderTopColor: colors.border,
              }}
            >
              <Pressable
                disabled={actingLeaveId !== null || loadingLeaveContext}
                onPress={rejectLeaveApproval}
                style={{
                  flex: 1,
                  paddingVertical: 12,
                  borderRadius: 11,
                  alignItems: "center",
                  borderWidth: 1,
                  borderColor: colors.danger,
                }}
              >
                <Text
                  style={{
                    color: colors.danger,
                    fontWeight: "800",
                    fontSize: 12,
                  }}
                >
                  Reject
                </Text>
              </Pressable>

              <Pressable
                disabled={actingLeaveId !== null}
                onPress={() => {
                  setLeaveApprovalTarget(null);
                  setLeaveApprovalContext(null);
                  setLeaveApprovalDays([]);
                }}
                style={{
                  flex: 1,
                  paddingVertical: 12,
                  borderRadius: 11,
                  alignItems: "center",
                  borderWidth: 1,
                  borderColor: colors.border,
                }}
              >
                <Text
                  style={{
                    color: colors.textPrimary,
                    fontWeight: "800",
                    fontSize: 12,
                  }}
                >
                  Cancel
                </Text>
              </Pressable>

              <Pressable
                disabled={
                  !leaveApprovalContext ||
                  loadingLeaveContext ||
                  actingLeaveId !== null ||
                  !leaveApprovalDays.some((day) => day.status)
                }
                onPress={() => void submitLeaveApproval()}
                style={{
                  flex: 1.2,
                  paddingVertical: 12,
                  borderRadius: 11,
                  alignItems: "center",
                  backgroundColor: colors.success,
                  opacity:
                    !leaveApprovalContext ||
                    loadingLeaveContext ||
                    actingLeaveId !== null ||
                    !leaveApprovalDays.some((day) => day.status)
                      ? 0.5
                      : 1,
                }}
              >
                <Text
                  style={{
                    color: colors.white,
                    fontWeight: "800",
                    fontSize: 12,
                  }}
                >
                  {actingLeaveId !== null ? "Processing..." : "Submit"}
                </Text>
              </Pressable>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </SafeAreaView>
  );
}

function createStyles(colors: TeamColors) {
  return StyleSheet.create({
    container: {
      flex: 1,
      width: "100%",
      backgroundColor: colors.background,
    },
    header: {
      flexDirection: "row",
      alignItems: "center",
      paddingHorizontal: 17,
      paddingTop: 10,
      paddingBottom: 15,
    },
    backButton: {
      width: 42,
      height: 42,
      borderRadius: 14,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
      marginRight: 12,
    },
    headerText: {
      flex: 1,
      minWidth: 0,
    },
    title: {
      fontSize: 22,
      fontWeight: "800",
      color: colors.textPrimary,
    },
    subtitle: {
      marginTop: 3,
      fontSize: 12,
      color: colors.textSecondary,
    },
    summarySkeleton: {
      paddingHorizontal: 17,
      marginBottom: 14,
    },
    summaryCard: {
      marginHorizontal: 17,
      marginBottom: 14,
      padding: 15,
      borderRadius: 18,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
      flexDirection: "row",
      alignItems: "center",
      gap: 12,
    },
    summaryIcon: {
      width: 45,
      height: 45,
      borderRadius: 14,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: colors.primaryLight,
    },
    summaryText: {
      flex: 1,
      minWidth: 0,
    },
    summaryLabel: {
      fontSize: 13,
      fontWeight: "800",
      color: colors.textPrimary,
    },
    summaryDescription: {
      marginTop: 3,
      fontSize: 11,
      color: colors.textSecondary,
    },
    summaryCount: {
      fontSize: 25,
      fontWeight: "900",
      color: colors.primary,
    },
    filterScroll: {
      flexGrow: 0,
      marginBottom: 12,
    },
    filterContent: {
      paddingHorizontal: 17,
      gap: 8,
    },
    filterChip: {
      flexDirection: "row",
      alignItems: "center",
      gap: 7,
      paddingHorizontal: 13,
      paddingVertical: 9,
      borderRadius: 13,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
    },
    filterChipActive: {
      backgroundColor: colors.primary,
      borderColor: colors.primary,
    },
    filterText: {
      fontSize: 12,
      fontWeight: "700",
      color: colors.textSecondary,
    },
    filterTextActive: {
      color: colors.white,
    },
    filterCount: {
      minWidth: 21,
      height: 21,
      paddingHorizontal: 5,
      borderRadius: 999,
      overflow: "hidden",
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: colors.surfaceSecondary,
    },
    filterCountActive: {
      backgroundColor: "rgba(255,255,255,0.2)",
    },
    filterCountText: {
      fontSize: 10,
      fontWeight: "800",
      color: colors.textSecondary,
    },
    filterCountTextActive: {
      color: colors.white,
    },
    list: {
      flex: 1,
      width: "100%",
    },
    listContent: {
      paddingHorizontal: 17,
      paddingBottom: 35,
      gap: 11,
    },
    card: {
      padding: 15,
      borderRadius: 18,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
    },
    cardTop: {
      flexDirection: "row",
      alignItems: "center",
      gap: 11,
    },
    cardIcon: {
      width: 43,
      height: 43,
      borderRadius: 13,
      alignItems: "center",
      justifyContent: "center",
    },
    cardMain: {
      flex: 1,
      minWidth: 0,
    },
    employeeName: {
      fontSize: 14,
      fontWeight: "800",
      color: colors.textPrimary,
    },
    cardCategory: {
      marginTop: 3,
      fontSize: 11,
      color: colors.textSecondary,
    },
    statusBadge: {
      paddingHorizontal: 9,
      paddingVertical: 6,
      borderRadius: 9,
    },
    statusText: {
      fontSize: 10,
      fontWeight: "800",
    },
    cardDetails: {
      marginTop: 13,
      paddingTop: 12,
      borderTopWidth: 1,
      borderTopColor: colors.border,
      gap: 6,
    },
    advanceActions: {
      flexDirection: "row",
      gap: 10,
      marginTop: 12,
    },
    advanceActionButton: {
      flex: 1,
      minHeight: 44,
      alignItems: "center",
      justifyContent: "center",
      borderRadius: 12,
    },
    advanceRejectButton: {
      borderWidth: 1,
      borderColor: colors.danger,
    },
    advanceApproveButton: {
      backgroundColor: colors.success,
    },
    advanceApproveText: {
      color: colors.white,
      fontSize: 12,
      fontWeight: "800",
    },
    advanceProgress: {
      marginTop: 6,
      color: colors.textSecondary,
      fontSize: 12,
    },
    disabledApprovalAction: {
      opacity: 0.5,
    },
    rejectClaimButton: {
      marginTop: 8,
      padding: 10,
      alignItems: "center",
      borderRadius: 10,
      borderWidth: 1,
      borderColor: colors.danger,
    },
    rejectClaimText: {
      color: colors.danger,
      fontSize: 12,
      fontWeight: "800",
    },
    leaveRangeSection: {
      gap: 10,
    },
    leaveRangeTitle: {
      color: colors.textPrimary,
      fontSize: 13,
      fontWeight: "800",
    },
    leaveRangeRow: {
      flexDirection: "row",
      flexWrap: "wrap",
      gap: 8,
    },
    leaveRangeField: {
      flex: 1,
      gap: 4,
    },
    leaveRangeButton: {
      paddingHorizontal: 10,
      paddingVertical: 10,
      borderRadius: 10,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.surface,
    },
    leaveRangeButtonText: {
      color: colors.primary,
      fontSize: 12,
      fontWeight: "700",
    },
    detailText: {
      fontSize: 12,
      color: colors.textSecondary,
    },
    reasonText: {
      fontSize: 12,
      lineHeight: 18,
      color: colors.textPrimary,
    },
    amountText: {
      fontSize: 18,
      fontWeight: "900",
      color: colors.textPrimary,
    },

    stateContainer: {
      flex: 1,
      width: "100%",
      alignItems: "center",
      justifyContent: "center",
      paddingHorizontal: 25,
    },
    stateTitle: {
      marginTop: 13,
      fontSize: 17,
      fontWeight: "800",
      color: colors.textPrimary,
      textAlign: "center",
    },
    stateMessage: {
      marginTop: 8,
      fontSize: 13,
      lineHeight: 20,
      color: colors.textSecondary,
      textAlign: "center",
    },
    retryButton: {
      marginTop: 17,
      paddingHorizontal: 20,
      paddingVertical: 11,
      borderRadius: 12,
      backgroundColor: colors.primary,
    },
    retryText: {
      fontSize: 13,
      fontWeight: "800",
      color: colors.white,
    },
    emptyContainer: {
      alignItems: "center",
      justifyContent: "center",
      paddingHorizontal: 25,
      paddingVertical: 55,
    },
    emptyIcon: {
      width: 62,
      height: 62,
      borderRadius: 20,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: colors.successBackground,
    },
    emptyTitle: {
      marginTop: 14,
      fontSize: 16,
      fontWeight: "800",
      color: colors.textPrimary,
    },
    emptyMessage: {
      marginTop: 6,
      fontSize: 12,
      lineHeight: 18,
      textAlign: "center",
      color: colors.textSecondary,
    },
  });
}
