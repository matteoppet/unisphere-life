export function sanitizeTextInput(
  value: unknown,
  maxLength?: number,
  allowMultiline?: boolean
): string;

export function sanitizeEmailInput(value: unknown): string;

export function sanitizeResourceUrl(rawUrl: unknown): string | null;

export function sanitizeCsvCell(value: unknown): string;
