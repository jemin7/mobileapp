import type { useTheme } from "../theme/ThemeProvider";

type Colors = ReturnType<typeof useTheme>["colors"];

export function getAttendanceStatusColors(colors: Colors, label?: string | null, type?: string | null) {
  const status = type?.trim().toUpperCase() ?? "";
  const display = label?.trim().toLowerCase().replace(/[-_]/g, " ") ?? "";

  if (
    ["YET_TO_CHECK_IN", "NOT_CHECKED_IN", "LATE_MARK", "HALF_DAY", "SINGLE_PUNCH"].includes(status) ||
    ["yet to check in", "late arrival", "late mark", "half day", "missed checkout", "single punch"].includes(display)
  ) {
    return { color: colors.warning, backgroundColor: colors.warningBackground };
  }
  if (status === "ABSENT" || display === "absent") {
    return { color: colors.danger, backgroundColor: colors.dangerBackground };
  }
  if (
    ["PRESENT", "OT", "CHECKED_IN", "CHECKED_OUT"].includes(status) ||
    ["present", "checked in", "checked out"].includes(display)
  ) {
    return { color: colors.success, backgroundColor: colors.successBackground };
  }
  if (
    ["LEAVE", "WEEK_OFF", "HOLIDAY", "REGULARIZATION", "REGULARISATION"].includes(status) ||
    ["on leave", "weekly off", "week off", "holiday", "regularized", "regularised"].includes(display)
  ) {
    return { color: colors.primary, backgroundColor: colors.primaryLight };
  }
  return { color: colors.textSecondary, backgroundColor: colors.surfaceSecondary };
}
