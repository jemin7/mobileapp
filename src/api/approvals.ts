import { ApiError, apiRequest } from "./client";
import { getEmployeeLeavePolicy, getLeaveBalance } from "./leave";

export function isMissingEmployeeCredentialsError(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error ?? "");
  return /not linked to active employee credentials/i.test(message);
}

export type ApprovalEmployee = {
  id?: number;
  employeeID?: string | null;
  employeeFirstName?: string | null;
  employeeLastName?: string | null;
  gender?: string | null;
};

export type TeamLeaveApproval = {
  id: number;
  manageEmployeeID: number;
  manageEmployee?: ApprovalEmployee | null;
  fromDate: string;
  toDate: string;
  appliedLeaveType: string;
  purpose?: string | null;
  status: string;
  dayStatuses?: unknown;
  remainingSickLeave?: number | null;
  remainingCasualLeave?: number | null;
  remainingEarnedLeave?: number | null;
  createdAt?: string | null;
  updatedAt?: string | null;
};

export type TeamReimbursementApproval = {
  id: number;
  manageEmployeeID: number;
  manageEmployee?: ApprovalEmployee | null;
  date: string;
  status: string;
  taskProjectID?: number | null;
  createdAt?: string | null;
  updatedAt?: string | null;
  items: {
    id: number;
    reimbursementType: string;
    amount: string | number;
    description: string;
    attachment?: string | null;
    receiptUrls?: string | string[] | null;
    status?: string | null;
  }[];
};

export type TeamAdvanceApproval = {
  id: number;
  manageEmployeeID: number;
  manageEmployee?: ApprovalEmployee | null;
  advanceAmount?: string | null;
  reason?: string | null;
  status: string;
  createdAt?: string | null;
  updatedAt?: string | null;
};

export type RegularisationApproval = {
  id: number;
  manageEmployeeID: number;
  manageEmployee?: ApprovalEmployee | null;
  attendanceDate: string;
  actualStatus?: string | null;
  requestedStatus?: string | null;
  reason?: string | null;
  createdAt?: string | null;
  updatedAt?: string | null;
  approval: {
    requestID: number;
    requestStatus: string;
    currentStepNo: number | null;
    workflowName?: string | null;
    assignmentID: number;
    assignmentStatus: string;
    stepNo: number;
    stepStatus: string;
    canReject: boolean;
    canSendBack: boolean;
  } | null;
};

export type WorkflowAssignment = {
  id: number;
  approvalRequestID: number;
  status: string;
  createdAt?: string | null;
  updatedAt?: string | null;
  approvalRequest: {
    id: number;
    subjectType: string;
    subjectID: number;
    subjectEmployeeID?: number | null;
    workflowNameSnapshot?: string | null;
    status: string;
    currentStepNo: number | null;
    allowAnySameDesignationSnapshot?: boolean;
    createdAt?: string | null;
    updatedAt?: string | null;
  };
  approvalRequestStep: {
    id: number;
    stepNo: number;
    status: string;
    stepNameSnapshot?: string | null;
    canRejectSnapshot: boolean;
    canSendBackSnapshot: boolean;
  };
};

export function getTeamLeaveApprovals(
  employeeId: number,
  token: string | null,
) {
  return apiRequest<TeamLeaveApproval[]>(
    `/leave-application/employee/${employeeId}`,
    { method: "GET", token, cache: "no-store" },
  );
}

export function getTeamReimbursementApprovals(
  managerId: number,
  token: string | null,
) {
  return apiRequest<TeamReimbursementApproval[]>(
    `/reimbursement/employee/${managerId}`,
    { method: "GET", token },
  );
}

export function getTeamAdvanceApprovals(
  managerId: number,
  token: string | null,
) {
  return apiRequest<TeamAdvanceApproval[]>(
    `/salary-advance/employee/${managerId}`,
    { method: "GET", token },
  );
}

export async function getMyRegularisationApprovals(token: string | null) {
  let rawAssignments: unknown;
  try {
    rawAssignments = await apiRequest<unknown>(
      "/approval-requests/my-pending",
      { method: "GET", token },
    );
  } catch (error) {
    if (__DEV__) {
      console.warn(
        "[APPROVALS] /approval-requests/my-pending failed",
        error instanceof ApiError ? `status=${error.status}` : "status=unknown",
        error instanceof Error ? error.message : String(error),
      );
    }
    throw error;
  }

  const assignments: WorkflowAssignment[] = Array.isArray(rawAssignments)
    ? (rawAssignments as WorkflowAssignment[])
    : rawAssignments &&
        typeof rawAssignments === "object" &&
        Array.isArray((rawAssignments as { data?: unknown }).data)
      ? ((rawAssignments as { data: WorkflowAssignment[] }).data)
      : [];

  if (__DEV__) {
    console.info(
      "[APPROVALS] /approval-requests/my-pending",
      JSON.stringify({
        isArray: Array.isArray(rawAssignments),
        keys:
          rawAssignments && typeof rawAssignments === "object" && !Array.isArray(rawAssignments)
            ? Object.keys(rawAssignments as Record<string, unknown>)
            : null,
        count: assignments.length,
      }),
    );
  }

  const attendanceTypes = [
    "ATTENDANCE_REGULARISATION",
    "ATTENDANCE_REGULARIZATION",
    "ATTENDANCE_REGULARISE",
  ];

  const pending = new Map<number, WorkflowAssignment>();
  for (const assignment of assignments) {
    const request = assignment.approvalRequest;
    if (
      request?.status === "PENDING" &&
      attendanceTypes.includes(request.subjectType?.trim().toUpperCase()) &&
      Number.isSafeInteger(request.subjectID) &&
      request.subjectID > 0 &&
      assignment.approvalRequestStep
    ) {
      pending.set(request.id, assignment);
    }
  }

  const settled = await Promise.allSettled(
    [...pending.values()].map(async (assignment) => {
      const request = assignment.approvalRequest;
      const step = assignment.approvalRequestStep;
      const detail = await apiRequest<Omit<RegularisationApproval, "approval"> | null>(
        `/emp-attendance-regularise/${request.subjectID}`,
        { method: "GET", token },
      );

      if (
        !detail ||
        detail.id !== request.subjectID ||
        (request.subjectEmployeeID != null &&
          detail.manageEmployeeID !== request.subjectEmployeeID)
      ) {
        return null;
      }

      const requestRecord = request as Record<string, unknown>;
      const assignmentRecord = assignment as Record<string, unknown>;
      const detailRecord = detail as Record<string, unknown>;

      return {
        ...detail,
        createdAt:
          detail.createdAt ??
          (typeof detailRecord.created_at === "string" ? detailRecord.created_at : null) ??
          request.createdAt ??
          (typeof requestRecord.created_at === "string" ? requestRecord.created_at : null) ??
          assignment.createdAt ??
          (typeof assignmentRecord.created_at === "string" ? assignmentRecord.created_at : null) ??
          null,
        updatedAt:
          detail.updatedAt ??
          (typeof detailRecord.updated_at === "string" ? detailRecord.updated_at : null) ??
          request.updatedAt ??
          (typeof requestRecord.updated_at === "string" ? requestRecord.updated_at : null) ??
          assignment.updatedAt ??
          (typeof assignmentRecord.updated_at === "string" ? assignmentRecord.updated_at : null) ??
          null,
        approval: {
          requestID: request.id,
          requestStatus: request.status,
          currentStepNo: request.currentStepNo,
          workflowName: request.workflowNameSnapshot,
          assignmentID: assignment.id,
          assignmentStatus: assignment.status,
          stepNo: step.stepNo,
          stepStatus: step.status,
          canReject: step.canRejectSnapshot,
          canSendBack: step.canSendBackSnapshot,
        },
        canApprove: true,
      };
    }),
  );

  if (__DEV__) {
    const failures = settled.filter((r) => r.status === "rejected");
    if (failures.length > 0) {
      console.warn(
        "[APPROVALS] Regularisation detail failures",
        failures.map((f) => (f.reason instanceof Error ? f.reason.message : String(f.reason))),
      );
    }
  }

  return settled.flatMap((result) =>
    result.status === "fulfilled" && result.value ? [result.value] : [],
  );
}

export function getMyAssignedWorkflowAssignments(token: string | null) {
  return apiRequest<WorkflowAssignment[]>("/approval-requests/my-assigned", {
    method: "GET",
    token,
  });
}

export type TeamLeaveDecisionPayload = {
  status: "Approved" | "Partially Approved" | "Rejected" | "Revoked";
  actorRole: "MANAGER";
  appliedLeaveType?: string;
  dayStatuses?: unknown[];
  remainingSickLeave?: number;
  remainingCasualLeave?: number;
};

export function decideTeamLeave(
  id: number,
  payload: TeamLeaveDecisionPayload,
  token: string | null,
) {
  return apiRequest<TeamLeaveApproval>(`/leave-application/${id}`, {
    method: "PATCH",
    token,
    body: JSON.stringify(payload),
  });
}

export function decideTeamAdvance(
  id: number,
  status: "Approved" | "Rejected",
  token: string | null,
) {
  return apiRequest<TeamAdvanceApproval>(
    `/salary-advance/${id}`,
    {
      method: "PATCH",
      token,
      body: JSON.stringify({ status }),
    },
  );
}

export function approveWorkflowRequest(
  requestId: number,
  remark: string,
  token: string | null,
) {
  return apiRequest<unknown>(`/approval-requests/${requestId}/approve`, {
    method: "POST",
    token,
    body: JSON.stringify({ remark }),
  });
}

export function rejectWorkflowRequest(
  requestId: number,
  remark: string,
  token: string | null,
) {
  return apiRequest<unknown>(`/approval-requests/${requestId}/reject`, {
    method: "POST",
    token,
    body: JSON.stringify({ remark }),
  });
}

export type LeaveApprovalBalanceEntry = {
  used: number;
  total: number;
  remaining: number;
};

export type LeaveApprovalBalance = {
  sick: LeaveApprovalBalanceEntry;
  casual: LeaveApprovalBalanceEntry;
  privileged: LeaveApprovalBalanceEntry;
  compOff: LeaveApprovalBalanceEntry;
  maternity: LeaveApprovalBalanceEntry;
  paternity: LeaveApprovalBalanceEntry;
};

export type TeamEmployeeLeaveContext = {
  balance: LeaveApprovalBalance;
  gender: string | null;
};

export async function getTeamEmployeeLeaveContext(
  employeeId: number,
  gender: string | null | undefined,
  token: string | null,
  loadPolicy = () => getEmployeeLeavePolicy(employeeId, token),
): Promise<TeamEmployeeLeaveContext> {
  const balance = await getLeaveBalance(employeeId, token, loadPolicy);

  const toEntry = (value: number | null | undefined) => {
    const remaining = Math.max(Number(value ?? 0), 0);

    return {
      used: 0,
      total: remaining,
      remaining,
    };
  };

  return {
    balance: {
      sick: toEntry(balance.sick),
      casual: toEntry(balance.casual),
      privileged: toEntry(balance.privileged),
      compOff: toEntry(balance.compOff),
      maternity: toEntry(balance.mtl),
      paternity: toEntry(balance.ptl),
    },
    gender: gender ?? null,
  };
}
