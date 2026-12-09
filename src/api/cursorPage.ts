export type CursorPage<T> = {
  items: T[];
  nextCursor: string | null;
  hasMore: boolean;
};

export function readCursorPage<T>(value: unknown): CursorPage<T> {
  const page = value as Partial<CursorPage<T>> | null;
  if (!page || !Array.isArray(page.items) || typeof page.hasMore !== "boolean" ||
      (page.hasMore ? typeof page.nextCursor !== "string" || !page.nextCursor : page.nextCursor !== null)) {
    throw new Error("The server returned an invalid list page.");
  }
  return page as CursorPage<T>;
}
