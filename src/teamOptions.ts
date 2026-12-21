import type { ComponentProps } from "react";
import { Ionicons } from "@expo/vector-icons";

import {
  isReporteeLiveIn,
  isReporteeLiveOut,
  toReporteeDashboardEmployee,
} from "./api/reporteesDashboard";
import type { TeamAttendanceMember } from "./api/team";

export type TeamOptionTone = "primary" | "success" | "danger" | "warning";

export type TeamOptionField = "department" | "punchTimes" | "status";

export type TeamOption = {
  id: string;
  title: string;
  subtitle: string;
  icon: ComponentProps<typeof Ionicons>["name"];
  tone: TeamOptionTone;
  fields: TeamOptionField[];
  matches: (member: TeamAttendanceMember) => boolean;
  emptyMessage: string;
};

const isPresent = (member: TeamAttendanceMember) =>
  member.isCheckedIn === true || member.statusLabel === "Checked out";

const isAbsent = (member: TeamAttendanceMember) =>
  member.isAbsentToday === true;

const isOnLeave = (member: TeamAttendanceMember) =>
  member.isOnLeaveToday === true;

const isLateArrival = (member: TeamAttendanceMember) =>
  member.isLateArrival === true || /late/i.test(member.statusLabel ?? "");

const isLiveIn = (member: TeamAttendanceMember) =>
  isReporteeLiveIn(toReporteeDashboardEmployee(member));

const isLiveOut = (member: TeamAttendanceMember) =>
  isReporteeLiveOut(toReporteeDashboardEmployee(member));

/**
 * Shared My Team options.
 *
 * Add future categories here instead of rebuilding
 * the dashboard or employee detail screen.
 */
export const TEAM_OPTIONS: TeamOption[] = [
  {
    id: "total",
    title: "Employees",
    subtitle: "All employees in your team",
    icon: "people-outline",
    tone: "primary",
    fields: ["department", "punchTimes", "status"],
    matches: () => true,
    emptyMessage: "No team members found.",
  },
  {
    id: "checked-in",
    title: "Live IN",
    subtitle: "Employees currently checked in",
    icon: "log-in-outline",
    tone: "success",
    fields: ["department", "punchTimes", "status"],
    matches: isLiveIn,
    emptyMessage: "No employees are currently checked in.",
  },
  {
    id: "checked-out",
    title: "Live OUT",
    subtitle: "Employees currently checked out",
    icon: "log-out-outline",
    tone: "danger",
    fields: ["department", "punchTimes", "status"],
    matches: isLiveOut,
    emptyMessage: "No employees are currently checked out.",
  },
  {
    id: "present",
    title: "Present",
    subtitle: "Employees present today",
    icon: "calendar-outline",
    tone: "success",
    fields: ["department", "punchTimes", "status"],
    matches: isPresent,
    emptyMessage: "No employees present today.",
  },
  {
    id: "absent",
    title: "Absent",
    subtitle: "Employees absent today",
    icon: "person-outline",
    tone: "danger",
    fields: ["department", "status"],
    matches: isAbsent,
    emptyMessage: "No employees marked absent.",
  },
  {
    id: "late",
    title: "Late",
    subtitle: "Employees with late arrival today",
    icon: "alarm-outline",
    tone: "warning",
    fields: ["department", "punchTimes", "status"],
    matches: isLateArrival,
    emptyMessage: "No late arrivals today.",
  },
  {
    id: "on-leave",
    title: "On Leave",
    subtitle: "Employees on approved leave today",
    icon: "calendar-outline",
    tone: "warning",
    fields: ["department", "status"],
    matches: isOnLeave,
    emptyMessage: "No employees are on approved leave today.",
  },
];

export function getTeamOption(category?: string | string[]) {
  const selectedCategory = Array.isArray(category) ? category[0] : category;

  return (
    TEAM_OPTIONS.find((option) => option.id === selectedCategory) ??
    TEAM_OPTIONS[0]
  );
}
