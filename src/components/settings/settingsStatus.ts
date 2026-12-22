export type CardStatus = { kind: "saved" | "error"; text: string } | null;

/**
 * Formats a cloud sync failure while clarifying that the change remains saved locally.
 */
export function formatSyncFailureMessage(
  error?: string,
  localVerb = "Saved locally"
): string {
  return error
    ? `${localVerb}, but cloud sync failed — retry from the header. (${error})`
    : `${localVerb}, but cloud sync failed — retry from the header.`;
}
