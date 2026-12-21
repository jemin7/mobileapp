import { useEffect, useState } from "react";

import { getTeamMemberPage } from "../api/team";
import { useAuth } from "../auth/AuthProvider";
import { useCursorList } from "./useCursorList";

export function usePagedTeamMembers(scope: "team" | "reportees", searchQuery: string) {
  const { user, accessToken } = useAuth();
  const employeeId = user?.employee?.id;
  const search = searchQuery.trim();
  const [serverSearch, setServerSearch] = useState(search);

  useEffect(() => {
    if (!search) {
      setServerSearch("");
      return;
    }
    const timeout = setTimeout(() => setServerSearch(search), 250);
    return () => clearTimeout(timeout);
  }, [search]);

  const query = useCursorList(
    ["manager-member-pages", scope, user?.companyID, employeeId, serverSearch],
    Boolean(accessToken && employeeId),
    async (cursor, signal) => {
      if (!accessToken) throw new Error("Sign in to view employees.");
      const page = await getTeamMemberPage(scope, accessToken, serverSearch, cursor, signal);
      return { ...page, items: page.items.filter((member) => member.id !== employeeId) };
    },
  );
  return { ...query, isLoading: query.isLoading || search !== serverSearch };
}
