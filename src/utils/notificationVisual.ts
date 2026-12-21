import type { ComponentProps } from "react";
import type { Ionicons } from "@expo/vector-icons";

import type { EmployeeNotification } from "../api/notifications";

export type NotificationIconName = ComponentProps<typeof Ionicons>["name"];

export type NotificationRoute =
  | "/(tabs)"
  | "/(tabs)/attendance"
  | "/(tabs)/leave"
  | "/(tabs)/holidays"
  | "/(tabs)/tasks"
  | "/(tabs)/reimbursement"
  | "/(tabs)/payout"
  | "/(tabs)/loan"
  | "/notice"
  | "/approvals"
  | "/manager-roster"
  | "/privacy-and-user-policy"
  | "/request-account-data-deletion"
  | "/my-team"
  | "/my-reportees"
  | "/calendar"
  | "/profile";

export type NotificationRouteAccess = {
  allowsRoute: (route: string) => boolean;
  isEmployeeSession: boolean;
  isAdmin: boolean;
  canAccessApprovals: boolean;
  hasReportees: boolean;
  canUseTeamAttendance: boolean;
  showReimbursement: boolean;
  showLoanAdvances: boolean;
};

export type NotificationVisualColors = {
  primary: string;
  primaryLight: string;
  success: string;
  successBackground: string;
  warning: string;
  warningBackground: string;
  danger: string;
  dangerBackground: string;
  surfaceSecondary: string;
  textSecondary: string;
};

export type NotificationVisual = {
  icon: NotificationIconName;
  color: string;
  backgroundColor: string;
  route: NotificationRoute | null;
};

const APPROVAL_HREF_PATTERN = /(?:^|\/)approvals?(?:\/|\?|#|$)/i;
const DECISION_OUTCOME_PATTERN =
  /\b(approved|rejected|declined|cancelled|canceled|revoked|settled|paid|credited)\b/;
const APPROVAL_ACTION_PATTERN =
  /\bpending[\s_-]+(?:[a-z]+[\s_-]+){0,2}approvals?\b|\bapprovals?[\s_-]+(?:pending|required|needed|request(?:ed)?|awaiting|queue)\b|\b(?:awaiting|needs?|requires?|for)\s+(?:your\s+)?approval\b|\bapprovals?\s+(?:page|queue|inbox|tab)\b/;
const CATEGORY_APPROVAL_TITLE_PATTERN =
  /\b(?:leave|reimbursement|loan|advance|salary[\s_-]+advance|overtime|regularis(?:ation|ing)|regulariz(?:ation|ing))\s+approval\b/;
const SELF_REQUESTER_PATTERN =
  /\byou\s+(?:submitted|applied|requested)\b|\byour\s+(?:leave|reimbursement|loan|advance|salary[\s_-]+advance|overtime|regularis(?:ation|ing)|regulariz(?:ation|ing)|expense|claim|request)\b/;
const TEAM_ATTENDANCE_PUNCH_PATTERN =
  /\b(?:check[\s_-]?(?:in|out)|checked[\s_-]?(?:in|out)|punch(?:ed)?(?:\s+(?:in|out))?)\b/;
const REMINDER_KEYWORD_PATTERN =
  /\b(?:reminders?|remind(?:er|ing|s)?|don['’]?t\s+forget|do\s+not\s+forget)\b|\b(?:please|time\s+to|forgot\s+to|have\s*n['’]?t|has\s*n['’]?t|not\s+yet|missed|pending)\s+(?:to\s+)?(?:check[\s_-]?(?:in|out)|checked[\s_-]?(?:in|out)|punch(?:ed)?(?:\s+(?:in|out))?)\b|\b(?:check[\s_-]?(?:in|out)|punch(?:[\s_-]?(?:in|out))?)\s+(?:is\s+)?(?:due|overdue|missed|pending)\b|\bnot\s+(?:checked[\s_-]?(?:in|out)|punched(?:\s+(?:in|out))?)\s+yet\b/;

function isReminderNotification(
  notification: EmployeeNotification,
  titleAndBody: string,
): boolean {
  if (
    typeof notification.id === "string" &&
    /(?:^|[-_])reminder(?:$|[-_])/i.test(notification.id)
  ) {
    return true;
  }

  return REMINDER_KEYWORD_PATTERN.test(titleAndBody);
}

function isApprovalNotification(
  notification: EmployeeNotification,
  href: string,
  titleAndBody: string,
): boolean {
  if (APPROVAL_HREF_PATTERN.test(href)) {
    return true;
  }

  const hasDecisionOutcome = DECISION_OUTCOME_PATTERN.test(titleAndBody);
  if (
    notification.isTeamItem === true &&
    !hasDecisionOutcome &&
    !TEAM_ATTENDANCE_PUNCH_PATTERN.test(titleAndBody) &&
    /\b(pending|request(?:ed)?|applied|submitted|review|approval|awaiting|needs?)\b/.test(
      titleAndBody,
    )
  ) {
    return true;
  }

  if (SELF_REQUESTER_PATTERN.test(titleAndBody)) {
    return false;
  }

  if (APPROVAL_ACTION_PATTERN.test(titleAndBody)) {
    return true;
  }

  if (!hasDecisionOutcome && CATEGORY_APPROVAL_TITLE_PATTERN.test(titleAndBody)) {
    return true;
  }

  return false;
}

function getHrefVisual(
  href: string,
  colors: NotificationVisualColors,
): NotificationVisual | null {
  if (!href) return null;

  if (/(?:^|\/)(?:loan|salary-advance)(?:\/|\?|#|$)/.test(href)) {
    return {
      icon: "wallet-outline",
      color: colors.warning,
      backgroundColor: colors.warningBackground,
      route: "/(tabs)/loan",
    };
  }

  if (/(?:^|\/)(?:payout|payslip)(?:\/|\?|#|$)/.test(href)) {
    return {
      icon: "receipt-outline",
      color: colors.success,
      backgroundColor: colors.successBackground,
      route: "/(tabs)/payout",
    };
  }

  if (
    /(?:^|\/)(?:reimbursement|reimbursement-details|new-reimbursement|edit-reimbursement)(?:\/|\?|#|$)/.test(
      href,
    )
  ) {
    return {
      icon: "cash-outline",
      color: colors.warning,
      backgroundColor: colors.warningBackground,
      route: "/(tabs)/reimbursement",
    };
  }

  if (
    /(?:^|\/)(?:tasks?|task-details|task-remark|create-task|my-task-reports?)(?:\/|\?|#|$)/.test(
      href,
    )
  ) {
    return {
      icon: "checkbox-outline",
      color: colors.primary,
      backgroundColor: colors.primaryLight,
      route: "/(tabs)/tasks",
    };
  }

  if (/(?:^|\/)(?:manager-roster|roster)(?:\/|\?|#|$)/.test(href)) {
    return {
      icon: "calendar-outline",
      color: colors.primary,
      backgroundColor: colors.primaryLight,
      route: "/manager-roster",
    };
  }

  if (
    /(?:^|\/)(?:leave|leave-details|new-leave-request)(?:\/|\?|#|$)/.test(href)
  ) {
    return {
      icon: "calendar-outline",
      color: colors.primary,
      backgroundColor: colors.primaryLight,
      route: "/(tabs)/leave",
    };
  }

  if (/(?:^|\/)attendance(?:\/|\?|#|$)/.test(href)) {
    return {
      icon: "time-outline",
      color: colors.success,
      backgroundColor: colors.successBackground,
      route: "/(tabs)/attendance",
    };
  }

  if (/(?:^|\/)holidays?(?:\/|\?|#|$)/.test(href)) {
    return {
      icon: "sunny-outline",
      color: colors.primary,
      backgroundColor: colors.surfaceSecondary,
      route: "/(tabs)/holidays",
    };
  }

  if (/(?:^|\/)notice(?:\/|\?|#|$)/.test(href)) {
    return {
      icon: "megaphone-outline",
      color: colors.primary,
      backgroundColor: colors.primaryLight,
      route: "/notice",
    };
  }

  if (/(?:^|\/)(?:privacy-and-user-policy|user-policy)(?:\/|\?|#|$)/.test(href)) {
    return {
      icon: "shield-checkmark-outline",
      color: colors.primary,
      backgroundColor: colors.primaryLight,
      route: "/privacy-and-user-policy",
    };
  }

  if (
    /(?:^|\/)(?:request-account-data-deletion|account-deletion-request)(?:\/|\?|#|$)/.test(
      href,
    )
  ) {
    return {
      icon: "trash-outline",
      color: colors.danger,
      backgroundColor: colors.dangerBackground,
      route: "/request-account-data-deletion",
    };
  }

  if (/(?:^|\/)my-team(?:\/|\?|#|$)/.test(href)) {
    return {
      icon: "people-outline",
      color: colors.primary,
      backgroundColor: colors.primaryLight,
      route: "/my-team",
    };
  }

  if (/(?:^|\/)my-reportees(?:\/|\?|#|$)/.test(href)) {
    return {
      icon: "git-network-outline",
      color: colors.primary,
      backgroundColor: colors.primaryLight,
      route: "/my-reportees",
    };
  }

  if (/(?:^|\/)calendar(?:\/|\?|#|$)/.test(href)) {
    return {
      icon: "calendar-outline",
      color: colors.primary,
      backgroundColor: colors.primaryLight,
      route: "/calendar",
    };
  }

  if (/(?:^|\/)profile(?:\/|\?|#|$)/.test(href)) {
    return {
      icon: "person-outline",
      color: colors.primary,
      backgroundColor: colors.primaryLight,
      route: "/profile",
    };
  }

  if (/^(?:\/?\(tabs\)\/index|\/home)(?:\/|\?|#|$)/.test(href)) {
    return {
      icon: "home-outline",
      color: colors.primary,
      backgroundColor: colors.primaryLight,
      route: "/(tabs)",
    };
  }

  return null;
}

export function getNotificationVisual(
  notification: EmployeeNotification,
  colors: NotificationVisualColors,
): NotificationVisual {
  const href = (notification.href ?? "").trim().toLowerCase();
  const titleAndBody = `${notification.title} ${notification.body}`.toLowerCase();

  // 1. Approval page notifications use the Approvals sidebar icon.
  if (isApprovalNotification(notification, href, titleAndBody)) {
    return {
      icon: "checkmark-done-outline",
      color: colors.warning,
      backgroundColor: colors.warningBackground,
      route: "/approvals",
    };
  }

  // 2. Reminder notifications (including check-in/out reminders) are informational and do not navigate.
  if (isReminderNotification(notification, titleAndBody)) {
    return {
      icon: "alarm-outline",
      color: colors.warning,
      backgroundColor: colors.warningBackground,
      route: null,
    };
  }

  // 3. Explicit target route takes precedence over generic text heuristics.
  const hrefVisual = getHrefVisual(href, colors);
  if (hrefVisual) {
    return hrefVisual;
  }

  // 3. Explicit notification kinds map directly to their screen icons.
  switch (notification.kind) {
    case "payslip":
      return {
        icon: "receipt-outline",
        color: colors.success,
        backgroundColor: colors.successBackground,
        route: "/(tabs)/payout",
      };
    case "reimbursement":
      return {
        icon: "cash-outline",
        color: colors.warning,
        backgroundColor: colors.warningBackground,
        route: "/(tabs)/reimbursement",
      };
    case "leave":
      return {
        icon: "calendar-outline",
        color: colors.primary,
        backgroundColor: colors.primaryLight,
        route: "/(tabs)/leave",
      };
    case "holiday":
      return {
        icon: "sunny-outline",
        color: colors.primary,
        backgroundColor: colors.surfaceSecondary,
        route: "/(tabs)/holidays",
      };
    case "birthday":
      return {
        icon: "gift-outline",
        color: colors.primary,
        backgroundColor: colors.primaryLight,
        route: null,
      };
    case "memo":
    case "general":
    default:
      break;
  }

  // 4. Content heuristics for "general" and "memo" notifications without a specific route href.
  if (/\bloan(?:s)?\b|\b(?:salary[\s_-]+)?advance(?:s)?\b/.test(titleAndBody)) {
    return {
      icon: "wallet-outline",
      color: colors.warning,
      backgroundColor: colors.warningBackground,
      route: "/(tabs)/loan",
    };
  }

  if (/\bpayslip(?:s)?\b|\bpayout(?:s)?\b|\bsalary\s+slip\b|\bpayroll\b/.test(titleAndBody)) {
    return {
      icon: "receipt-outline",
      color: colors.success,
      backgroundColor: colors.successBackground,
      route: "/(tabs)/payout",
    };
  }

  if (/\breimburs(?:e|ement|ements|ed|ing)?\b|\bexpense[\s_-]+(?:claim|request|report)s?\b/.test(titleAndBody)) {
    return {
      icon: "cash-outline",
      color: colors.warning,
      backgroundColor: colors.warningBackground,
      route: "/(tabs)/reimbursement",
    };
  }

  if (/\btask(?:s)?\b|\bsite[\s_-]+visit\b/.test(titleAndBody)) {
    return {
      icon: "checkbox-outline",
      color: colors.primary,
      backgroundColor: colors.primaryLight,
      route: "/(tabs)/tasks",
    };
  }

  if (
    /\broster\b|\bshift\s+(?:assigned|updated|changed|schedule)\b|\bweekly[\s_-]+off\b/.test(
      titleAndBody,
    )
  ) {
    return {
      icon: "calendar-outline",
      color: colors.primary,
      backgroundColor: colors.primaryLight,
      route: "/manager-roster",
    };
  }

  if (/\bleave(?:s)?\b/.test(titleAndBody)) {
    return {
      icon: "calendar-outline",
      color: colors.primary,
      backgroundColor: colors.primaryLight,
      route: "/(tabs)/leave",
    };
  }

  if (
    /\battendance\b|\bcheck[\s_-]?(?:in|out)\b|\bchecked[\s_-]?(?:in|out)\b|\bpunch(?:ed)?(?:\s+(?:in|out))?\b|\blate[\s_-]?(?:arrival|mark)\b|\bearly[\s_-]?(?:out|departure)\b|\bovertime\b|\bregularis(?:ation|e|ed|ing)\b|\bregulariz(?:ation|e|ed|ing)\b/.test(
      titleAndBody,
    ) ||
    (typeof notification.id === "string" &&
      /^(attendance|punch|checkin|checkout)-/i.test(notification.id))
  ) {
    return {
      icon: "time-outline",
      color: colors.success,
      backgroundColor: colors.successBackground,
      route: "/(tabs)/attendance",
    };
  }

  if (/\bholiday(?:s)?\b/.test(titleAndBody)) {
    return {
      icon: "sunny-outline",
      color: colors.primary,
      backgroundColor: colors.surfaceSecondary,
      route: "/(tabs)/holidays",
    };
  }

  if (/\b(?:account|data)\s+(?:(?:&|and)\s+)?(?:data\s+)?deletion\b/.test(titleAndBody)) {
    return {
      icon: "trash-outline",
      color: colors.danger,
      backgroundColor: colors.dangerBackground,
      route: "/request-account-data-deletion",
    };
  }

  if (/\b(?:user\s+)?polic(?:y|ies)\b|\bprivacy\b|\bterms\b/.test(titleAndBody)) {
    return {
      icon: "shield-checkmark-outline",
      color: colors.primary,
      backgroundColor: colors.primaryLight,
      route: "/privacy-and-user-policy",
    };
  }

  if (/\bnotice(?:s)?\b|\bannouncement(?:s)?\b|\bcircular(?:s)?\b/.test(titleAndBody)) {
    return {
      icon: "megaphone-outline",
      color: colors.primary,
      backgroundColor: colors.primaryLight,
      route: "/notice",
    };
  }

  if (/\bmy[\s_-]+team\b|\bteam[\s_-]+attendance\b/.test(titleAndBody)) {
    return {
      icon: "people-outline",
      color: colors.primary,
      backgroundColor: colors.primaryLight,
      route: "/my-team",
    };
  }

  if (/\breportee(?:s)?\b/.test(titleAndBody)) {
    return {
      icon: "git-network-outline",
      color: colors.primary,
      backgroundColor: colors.primaryLight,
      route: "/my-reportees",
    };
  }

  if (/\bprofile\b/.test(titleAndBody)) {
    return {
      icon: "person-outline",
      color: colors.primary,
      backgroundColor: colors.primaryLight,
      route: "/profile",
    };
  }

  if (/\bbirthday\b/.test(titleAndBody)) {
    return {
      icon: "gift-outline",
      color: colors.primary,
      backgroundColor: colors.primaryLight,
      route: null,
    };
  }

  if (notification.kind === "memo" || /\bmemo(?:s)?\b/.test(titleAndBody)) {
    return {
      icon: "document-text-outline",
      color: colors.textSecondary,
      backgroundColor: colors.surfaceSecondary,
      route: null,
    };
  }

  return {
    icon: "notifications-outline",
    color: colors.textSecondary,
    backgroundColor: colors.surfaceSecondary,
    route: null,
  };
}

export function isNotificationRouteAccessible(
  route: NotificationRoute | null,
  access: NotificationRouteAccess,
): route is NotificationRoute {
  if (!route) return false;

  switch (route) {
    case "/approvals":
      return (
        access.isEmployeeSession &&
        access.canAccessApprovals &&
        access.allowsRoute("approvals")
      );
    case "/manager-roster":
      return (
        access.isEmployeeSession &&
        access.hasReportees &&
        access.allowsRoute("manager-roster")
      );
    case "/my-team":
      return (
        access.isEmployeeSession &&
        access.canUseTeamAttendance &&
        access.allowsRoute("my-team")
      );
    case "/my-reportees":
      return (
        access.isEmployeeSession &&
        access.hasReportees &&
        access.allowsRoute("my-reportees")
      );
    case "/notice":
      return access.isEmployeeSession && access.allowsRoute("notice");
    case "/(tabs)/reimbursement":
      return access.allowsRoute("reimbursement") && access.showReimbursement;
    case "/(tabs)/loan":
      return access.allowsRoute("loan") && access.showLoanAdvances;
    case "/(tabs)/attendance":
      return access.allowsRoute("attendance-history");
    case "/(tabs)/leave":
      return access.allowsRoute("leave");
    case "/(tabs)/holidays":
      return access.allowsRoute("holidays");
    case "/(tabs)/tasks":
      return access.allowsRoute("tasks");
    case "/(tabs)/payout":
      return access.allowsRoute("payout");
    case "/calendar":
      return access.allowsRoute("calendar");
    case "/profile":
      return access.allowsRoute("/profile") || access.isAdmin;
    case "/privacy-and-user-policy":
    case "/request-account-data-deletion":
    case "/(tabs)":
      return true;
    default:
      return false;
  }
}

export function getNotificationTargetRoute(
  notification: EmployeeNotification,
  colors: NotificationVisualColors,
  access: NotificationRouteAccess,
): NotificationRoute | null {
  const { route } = getNotificationVisual(notification, colors);
  return isNotificationRouteAccessible(route, access) ? route : null;
}

const NEUTRAL_ROUTE_COLORS: NotificationVisualColors = {
  primary: "",
  primaryLight: "",
  success: "",
  successBackground: "",
  warning: "",
  warningBackground: "",
  danger: "",
  dangerBackground: "",
  surfaceSecondary: "",
  textSecondary: "",
};

export function getNotificationRoute(
  notification: EmployeeNotification,
): NotificationRoute | null {
  return getNotificationVisual(notification, NEUTRAL_ROUTE_COLORS).route;
}

export function doesPathnameMatchNotificationRoute(
  pathname: string,
  route: NotificationRoute | null,
): boolean {
  if (!route) return false;
  const normalized = pathname.trim().toLowerCase().replace(/\/+$/, "") || "/";

  switch (route) {
    case "/(tabs)/leave":
      return (
        normalized === "/leave" ||
        normalized === "/leave-details" ||
        normalized === "/new-leave-request"
      );
    case "/(tabs)/reimbursement":
      return (
        normalized === "/reimbursement" ||
        normalized === "/reimbursement-details" ||
        normalized === "/new-reimbursement" ||
        normalized === "/edit-reimbursement"
      );
    case "/(tabs)/loan":
      return normalized === "/loan";
    case "/(tabs)/payout":
      return (
        normalized === "/payout" ||
        normalized === "/payslip" ||
        normalized.startsWith("/payslip/")
      );
    case "/(tabs)/tasks":
      return (
        normalized === "/tasks" ||
        normalized === "/task-details" ||
        normalized === "/task-remark" ||
        normalized === "/create-task" ||
        normalized === "/my-task-reports" ||
        normalized === "/my-task-report" ||
        normalized.startsWith("/my-task-report/")
      );
    case "/(tabs)/attendance":
      return normalized === "/attendance";
    case "/(tabs)/holidays":
      return normalized === "/holidays";
    case "/notice":
      return normalized === "/notice";
    case "/approvals":
      return normalized === "/approvals";
    case "/manager-roster":
      return normalized === "/manager-roster";
    case "/privacy-and-user-policy":
      return (
        normalized === "/privacy-and-user-policy" ||
        normalized === "/user-policy" ||
        normalized.startsWith("/user-policy/")
      );
    case "/request-account-data-deletion":
      return (
        normalized === "/request-account-data-deletion" ||
        normalized === "/account-deletion-request" ||
        normalized.startsWith("/account-deletion-request/")
      );
    case "/my-team":
      return normalized === "/my-team" || normalized.startsWith("/my-team/");
    case "/my-reportees":
      return (
        normalized === "/my-reportees" ||
        normalized.startsWith("/my-reportees/")
      );
    case "/calendar":
      return normalized === "/calendar";
    case "/profile":
      return normalized === "/profile";
    case "/(tabs)":
    default:
      return false;
  }
}
