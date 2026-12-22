/**
 * Pure input sanitization helpers shared across UI components, export/import,
 * and authentication services without backend dependencies.
 */

/**
 * Sanitizes freeform user text input from forms or JSON imports by stripping
 * control characters, embedded <script>/<style>/<iframe> tags, and HTML markup,
 * then enforcing a maximum character length.
 */
export function sanitizeTextInput(value, maxLength = 200, allowMultiline = false) {
  let str = String(value ?? '');
  // Strip null bytes and ASCII control characters (except \n and \t when multiline is allowed)
  str = allowMultiline
    ? str.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    : str.replace(/[\u0000-\u001F\u007F]/g, ' ');
  // Strip dangerous container elements completely along with their contents
  str = str.replace(/<(script|style|iframe|object|embed|applet)\b[^>]*>[\s\S]*?<\/\1>/gi, '');
  // Strip any remaining HTML/SVG tags
  str = str.replace(/<\/?[a-zA-Z][^>]*>/g, '');
  if (!allowMultiline) {
    str = str.replace(/\s+/g, ' ');
  }
  return str.trim().slice(0, maxLength);
}

/**
 * Validates and normalizes an email address input, rejecting HTML/script payloads or invalid formats.
 */
export function sanitizeEmailInput(value) {
  const clean = String(value ?? '').trim().toLowerCase();
  if (!clean || clean.length > 254) return '';
  if (/[<>"'`\s\\]/.test(clean)) return '';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean)) return '';
  return clean;
}

/**
 * Validates and normalizes user-submitted resource URLs to prevent javascript: or data: XSS payloads.
 */
export function sanitizeResourceUrl(rawUrl) {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed) return null;
  if (/^(javascript|data|vbscript|file|blob):/i.test(trimmed)) {
    return null;
  }
  const withProtocol = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const parsed = new URL(withProtocol);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null;
    }
    return parsed.href;
  } catch {
    return null;
  }
}

/**
 * Neutralizes spreadsheet formula injection (CSV Injection / CWE-1236) in exported CSV cells.
 */
export function sanitizeCsvCell(value) {
  const str = String(value ?? '').replace(/"/g, '""');
  const safeStr = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  return `"${safeStr}"`;
}
