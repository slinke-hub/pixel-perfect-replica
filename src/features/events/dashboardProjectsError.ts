export function isProjectsSchemaMissingError(error: unknown) {
  if (!error || typeof error !== "object") return false;

  const candidate = error as { code?: unknown; message?: unknown };
  if (candidate.code === "PGRST205") return true;

  return (
    typeof candidate.message === "string" &&
    /could not find (?:the )?table ['"]?public\.event_projects['"]? in the schema cache/i.test(
      candidate.message,
    )
  );
}
