import { apiRequest, apiUploadFile } from "./client";
import type { EmployeeUser } from "./auth";
import { readCursorPage } from "./cursorPage";
import type { TaskCommunicationStatus } from "./taskReportsLogic";

const siteVisitTypes = new Set(["site visit", "customer visit", "service"]);

export function isSiteVisitTaskType(taskType?: string | null) {
  return siteVisitTypes.has(taskType?.trim().toLowerCase() ?? "");
}

export type TaskSitePunch = {
  id: number;
  kind: "in" | "out";
  at: string;
  employeeID?: number | null;
};

export type TaskEngineerAssignment = {
  manageEmployeeID?: number | null;
  hrmsEmployeeId?: number | string | null;
  engineerName?: string | null;
  firstName?: string | null;
  lastName?: string | null;
  engineerEmail?: string | null;
  email?: string | null;
  status?: string | null;
  assignmentStatus?: string | null;
  requiresAccept?: boolean | null;
  showInRequests?: boolean | null;
  visitSequence?: number | null;
};

export type TaskParticipant = {
  id?: number | null;
  employeeId?: number | null;
  manageEmployeeID?: number | null;
  name?: string | null;
  fullName?: string | null;
  employeeFirstName?: string | null;
  employeeLastName?: string | null;
  role?: string | null;
  designation?: string | null;
};

export type TaskProject = {
  taskType?: string | null;
  erpTaskId?: number | string | null;
  assignments?: {
    manageEmployeeID?: number | null;
    manageEmployee?: { employeeFirstName?: string | null; employeeLastName?: string | null } | null;
  }[];
  engineerAssignments?: TaskEngineerAssignment[];
  participants?: TaskParticipant[] | null;
  communicationStatus?: TaskCommunicationStatus | null;
  pendingAssignmentHrmsEmployeeIds?: (number | string)[];
  sitePunches?: TaskSitePunch[];
  scheduleDateTime?: string | null;
  customerName?: string | null;
  customer?: { customerName?: string | null } | null;
  siteName?: string | null;
  site?: {
    branchName?: string | null;
    city?: string | null;
    address?: string | null;
  } | null;
  siteAddress?: string | null;
  contacts?: TaskProjectContact[] | null;
  projectTags?: { tag?: TaskTagOption | null }[] | null;
  id: number | string;
  taskName?: string | null;
  taskCode?: string | null;
  status?: string | null;
  createdByEmployeeID?: number | null;
  createdByName?: string | null;
  createdByEmployee?: {
    employeeFirstName?: string | null;
    employeeLastName?: string | null;
    employeeID?: string | null;
  } | null;
  priority?: string | null;
  description?: string | null;
  dueDate?: string | null;
  dueDateTime?: string | null;
  dueAt?: string | null;
  createdAt?: string | null;
  updatedAt?: string | null;
  [key: string]: unknown;
};

export type TaskListResponse = {
  items: TaskProject[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
  statusCounts?: Record<string, number>;
};

export type TaskChatMessage = {
  id: number;
  taskID: number;
  userID?: number | null;
  userId?: number | null;
  senderUserId?: number | null;
  senderUserID?: number | null;
  employeeID?: number | null;
  employeeId?: number | null;
  senderEmployeeId?: number | null;
  senderEmployeeID?: number | null;
  recipientEmployeeID?: number | null;
  senderName?: string | null;
  message: string;
  attachmentUrl?: string | null;
  createdAt: string;
  moderatedAt?: string | null;
  removedAt?: string | null;
  isRemoved?: boolean | null;
  isDeleted?: boolean | null;
  moderationStatus?: string | null;
  removedMessage?: string | null;
  moderationMessage?: string | null;
  isSystemMessage?: boolean | null;
  system?: boolean | null;
  messageType?: string | null;
  type?: string | null;
  eventType?: string | null;
  systemEvent?: string | null;
};

export type GetTasksParams = {
  user: EmployeeUser;
  page?: number;
  limit?: number;
  search?: string;
  status?: string;
  assignedToMe?: boolean;
};

export type TaskProjectContact = {
  contactName: string;
  contactNumber: string;
  contactEmail?: string;
  designation?: string;
};

export type CreateTaskPayload = {
  taskType: string;
  customerID?: number;
  siteID?: number;
  taskName: string;
  description?: string;
  priority: "Low" | "Medium" | "High" | "Urgent";
  dueAt: string;
  assignedEmployeeIds: number[];
  tagIds?: number[];
  contacts?: TaskProjectContact[];
};

export type TaskTagOption = {
  id: number;
  name: string;
};

export type TaskCustomerOption = {
  id: number;
  customerCode?: string | null;
  customerName: string;
};

export type TaskCustomerSiteOption = {
  id: number;
  customerID: number;
  branchName: string;
  siteCode?: string | null;
  city?: string | null;
};

function buildTaskViewerQuery(user: EmployeeUser) {
  const query = new URLSearchParams();
  query.set("viewerRole", "EMPLOYEE");
  query.set("viewerUserId", String(user.id));

  if (user.employee?.id != null) {
    query.set("viewerEmployeeId", String(user.employee.id));
  }

  if (user.companyID != null) {
    query.set("companyID", String(user.companyID));
  }

  if (user.serviceProviderID != null) {
    query.set("serviceProviderID", String(user.serviceProviderID));
  }

  return query;
}

export function getSiteVisitTaskTags(
  user: EmployeeUser,
  token: string,
  signal?: AbortSignal,
) {
  const query = buildTaskViewerQuery(user);
  query.set("taskType", "Site Visit");

  return apiRequest<TaskTagOption[]>(`/task-setup/tags?${query.toString()}`, {
    token,
    signal,
  });
}

export async function getTaskCustomers(user: EmployeeUser, token: string) {
  const query = buildTaskViewerQuery(user);
  query.set("limit", "50");

  return apiRequest<TaskCustomerOption[]>(
    `/task-customers/dropdown?${query.toString()}`,
    { method: "GET", token },
  );
}

export async function getTaskCustomerSites(
  customerID: number,
  user: EmployeeUser,
  token: string,
) {
  const query = buildTaskViewerQuery(user);

  return apiRequest<TaskCustomerSiteOption[]>(
    `/task-customer-sites/by-customer/${customerID}?${query.toString()}`,
    { method: "GET", token },
  );
}
export async function getTasks(
  params: GetTasksParams,
  token: string,
  signal?: AbortSignal,
): Promise<TaskListResponse> {
  if (!token) {
    throw new Error("You must be signed in to load tasks.");
  }

  const {
    user,
    page = 1,
    limit = 50,
    search,
    status,
    assignedToMe = true,
  } = params;

  const query = new URLSearchParams();

  query.set("page", String(Math.max(1, page)));
  query.set("limit", String(Math.min(100, Math.max(1, limit))));
  if (assignedToMe) {
    query.set("assignedToMe", "1");
  }
  query.set("viewerRole", "EMPLOYEE");
  query.set("viewerUserId", String(user.id));

  const employeeId = user.employee?.id;

  if (employeeId != null) {
    query.set("viewerEmployeeId", String(employeeId));
  }

  if (user.companyID != null) {
    query.set("companyID", String(user.companyID));
  }

  if (user.serviceProviderID != null) {
    query.set("serviceProviderID", String(user.serviceProviderID));
  }

  const trimmedSearch = search?.trim();

  if (trimmedSearch) {
    query.set("search", trimmedSearch);
  }

  if (status?.trim()) {
    query.set("status", status.trim());
  }

  return apiRequest<TaskListResponse>(`/task-projects?${query.toString()}`, {
    method: "GET",
    token,
    signal,
  });
}

export async function createTask(
  data: CreateTaskPayload,
  user: EmployeeUser,
  token: string,
): Promise<TaskProject> {
  const query = buildTaskViewerQuery(user);

  return apiRequest<TaskProject>(`/task-projects?${query.toString()}`, {
    method: "POST",
    token,
    body: JSON.stringify(data),
  });
}

function buildTaskChatQuery(user: EmployeeUser) {
  const query = new URLSearchParams();

  query.set("viewerRole", "EMPLOYEE");
  query.set("viewerUserId", String(user.id));

  if (user.employee?.id != null) {
    query.set("viewerEmployeeId", String(user.employee.id));
  }

  if (user.companyID != null) {
    query.set("companyID", String(user.companyID));
  }

  if (user.serviceProviderID != null) {
    query.set("serviceProviderID", String(user.serviceProviderID));
  }

  return query.toString();
}

export async function getTaskProject(id: number, user: EmployeeUser, token: string, signal?: AbortSignal) {
  const task = await apiRequest<TaskProject>(`/task-projects/${id}?${buildTaskViewerQuery(user)}`, {
    token, signal, cache: "no-store",
  });
  if (!task || Number(task.id) !== id) throw new Error("This task is unavailable.");
  return task;
}

export async function recordTaskSitePunch(
  task: TaskProject,
  kind: "checkin" | "checkout",
  location: { latitude: number; longitude: number; accuracyMeters?: number },
  user: EmployeeUser,
  token: string,
) {
  const params = buildTaskViewerQuery(user);
  const name = [user.employee?.firstName, user.employee?.lastName].filter(Boolean).join(" ").trim() || user.username;
  const at = new Date();

  if (Number(task.erpTaskId) > 0) {
    return apiRequest<TaskProject>(`/task-projects/${task.id}/site-visit?${params}`, {
      method: "POST",
      token,
      body: JSON.stringify({ kind, ...location, at: at.toISOString() }),
    });
  }

  const label = kind === "checkin" ? "Site Mark IN" : "Site Mark OUT";
  const message = `${label} at ${at.toLocaleString("en-IN")}\nCoordinates: ${location.latitude}, ${location.longitude}`;
  await apiRequest<TaskChatMessage>(`/task-projects/${task.id}/chats?${params}`, {
    method: "POST",
    token,
    body: JSON.stringify({ message, remark: message, senderName: name, employeeID: user.employee?.id }),
  });
  return null;
}

export async function updateTaskStatus(
  taskId: number | string,
  user: EmployeeUser,
  token: string,
  status: string,
) {
  const actorName =
    [user.employee?.firstName, user.employee?.lastName]
      .filter(Boolean)
      .join(" ")
      .trim() || user.username;

  return apiRequest<TaskProject>(
    `/task-projects/${taskId}/status?${buildTaskChatQuery(user)}`,
    {
      method: "PATCH",
      token,
      body: JSON.stringify({ status, actorName }),
    },
  );
}

export async function getTaskChatPage(
  taskId: number | string,
  user: EmployeeUser,
  token: string,
  cursor: string | null,
  signal?: AbortSignal,
) {
  const params = new URLSearchParams(buildTaskChatQuery(user));
  params.set("limit", "10");
  if (cursor) params.set("cursor", cursor);
  return readCursorPage<TaskChatMessage>(await apiRequest<unknown>(`/task-projects/${taskId}/chats?${params}`, {
    token,
    signal,
    cache: "no-store",
  }));
}

export async function getTaskChats(
  taskId: number | string,
  user: EmployeeUser,
  token: string,
) {
  return apiRequest<TaskChatMessage[]>(
    `/task-projects/${taskId}/chats?${buildTaskChatQuery(user)}`,
    { method: "GET", token, cache: "no-store" },
  );
}

export async function sendTaskChatMessage(
  taskId: number | string,
  user: EmployeeUser,
  token: string,
  message: string,
  attachmentUrl?: string,
  statusUpdate?: { status: string; expectedStatus?: string },
) {
  void user;
  const body: Record<string, string> = { message };
  if (attachmentUrl) {
    body.attachmentUrl = attachmentUrl;
  }
  if (statusUpdate?.status) {
    body.status = statusUpdate.status;
    if (statusUpdate.expectedStatus) {
      body.expectedStatus = statusUpdate.expectedStatus;
    }
  }

  return apiRequest<TaskChatMessage>(
    `/task-projects/${taskId}/chats`,
    {
      method: "POST",
      token,
      body: JSON.stringify(body),
    },
  );
}

export async function uploadTaskChatAttachment(
  taskId: number | string,
  asset: {
    uri: string;
    name?: string;
    mimeType?: string;
  },
  token: string,
): Promise<string> {
  const uploaded = await apiUploadFile<{ url: string }>(
    `/task-projects/${taskId}/chat-attachments`,
    asset.uri,
    {
      token,
      fieldName: "file",
      fileName: asset.name,
      mimeType: asset.mimeType,
    },
  );

  const url = typeof uploaded?.url === "string" ? uploaded.url.trim() : "";
  if (!url) {
    throw new Error("Invalid attachment URL returned by server.");
  }

  return url;
}
