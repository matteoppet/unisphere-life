import { clampExamGradeValue } from '../utils/grades.js';
import {
  DEFAULT_COUNTRY_CODE,
  COUNTRY_PRESET_MAP,
  resolveGradingSystem,
  sanitizeCustomGrading,
  parseGradeInput,
} from '../utils/gradingSystems.js';
import { sanitizePreferences } from '../utils/settingsPreferences.js';
import {
  sanitizeTextInput,
  sanitizeEmailInput,
  sanitizeResourceUrl,
  sanitizeCsvCell,
} from '../utils/sanitize.js';
export { sanitizeGoalItem, normalizeGoalsList } from '../utils/checklist.js';
export {
  sanitizeTextInput,
  sanitizeEmailInput,
  sanitizeResourceUrl,
  sanitizeCsvCell,
};

const PBKDF2_ITERATIONS = 100000;
const PBKDF2_KEY_BITS = 256;
const SALT_BYTES = 16;

export function getEmailDocId(email) {
  return String(email || '').trim().toLowerCase().replace(/\//g, '_');
}

export async function hashEmailForLookup(email) {
  const clean = String(email || '').trim().toLowerCase();
  if (!clean) return '';
  return sha256Hex(clean);
}

export function redactEmail(email) {
  const clean = String(email || '').trim().toLowerCase();
  const atIdx = clean.indexOf('@');
  if (atIdx <= 0) return '***';
  const local = clean.slice(0, atIdx);
  const domain = clean.slice(atIdx + 1);
  return `${local.slice(0, 1)}***@${domain}`;
}

function getCrypto() {
  if (typeof globalThis !== 'undefined' && globalThis.crypto) return globalThis.crypto;
  if (typeof window !== 'undefined' && window.crypto) return window.crypto;
  return null;
}

function bytesToHex(bytes) {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function hexToBytes(hex) {
  const clean = String(hex || '').trim();
  if (clean.length % 2 !== 0) return new Uint8Array(0);
  const out = new Uint8Array(clean.length / 2);
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

function generateSaltHex(byteLength = SALT_BYTES) {
  const cryptoObj = getCrypto();
  const bytes = new Uint8Array(byteLength);
  if (cryptoObj && typeof cryptoObj.getRandomValues === 'function') {
    cryptoObj.getRandomValues(bytes);
  } else {
    for (let i = 0; i < byteLength; i++) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  return bytesToHex(bytes);
}

/**
 * Constant-time string comparison to prevent timing side-channel attacks.
 */
export function timingSafeEqualStr(a, b) {
  const strA = String(a ?? '');
  const strB = String(b ?? '');
  if (strA.length !== strB.length) return false;
  let diff = 0;
  for (let i = 0; i < strA.length; i++) {
    diff |= strA.charCodeAt(i) ^ strB.charCodeAt(i);
  }
  return diff === 0;
}

function sha256Sync(ascii) {
  function rightRotate(value, amount) {
    return (value >>> amount) | (value << (32 - amount));
  }

  const mathPow = Math.pow;
  const maxWord = mathPow(2, 32);
  let i = 0;
  let j = 0;
  let result = '';

  const words = [];
  const asciiBitLength = ascii.length * 8;

  let hash = [];
  const k = [];

  let primeCounter = 0;
  const isPrime = (n) => {
    for (let factor = 2, max = Math.sqrt(n); factor <= max; factor++) {
      if (n % factor === 0) return false;
    }
    return true;
  };

  for (let candidate = 2; primeCounter < 64; candidate++) {
    if (isPrime(candidate)) {
      if (primeCounter < 8) {
        hash[primeCounter] = (mathPow(candidate, 0.5) * maxWord) | 0;
      }
      k[primeCounter] = (mathPow(candidate, 1 / 3) * maxWord) | 0;
      primeCounter++;
    }
  }

  ascii += '\x80';
  while ((ascii.length % 64) - 56) ascii += '\x00';
  for (i = 0; i < ascii.length; i++) {
    j = ascii.charCodeAt(i);
    words[i >> 2] |= j << (((3 - i) % 4) * 8);
  }
  words[words.length] = (asciiBitLength / maxWord) | 0;
  words[words.length] = asciiBitLength | 0;

  for (j = 0; j < words.length; ) {
    const w = words.slice(j, (j += 16));
    const oldHash = hash.slice(0);

    for (i = 0; i < 64; i++) {
      const w15 = w[i - 15];
      const w2 = w[i - 2];

      const s0 = i >= 16 ? rightRotate(w15, 7) ^ rightRotate(w15, 18) ^ (w15 >>> 3) : 0;
      const s1 = i >= 16 ? rightRotate(w2, 17) ^ rightRotate(w2, 19) ^ (w2 >>> 10) : 0;
      const wi = i < 16 ? w[i] : (w[i - 16] + s0 + w[i - 7] + s1) | 0;
      w[i] = wi;

      const a = hash[0];
      const e = hash[4];
      const S1 = rightRotate(e, 6) ^ rightRotate(e, 11) ^ rightRotate(e, 25);
      const ch = (e & hash[5]) ^ (~e & hash[6]);
      const temp1 = (hash[7] + S1 + ch + k[i] + wi) | 0;
      const S0 = rightRotate(a, 2) ^ rightRotate(a, 13) ^ rightRotate(a, 22);
      const maj = (a & hash[1]) ^ (a & hash[2]) ^ (hash[1] & hash[2]);
      const temp2 = (S0 + maj) | 0;

      hash = [
        (temp1 + temp2) | 0,
        hash[0],
        hash[1],
        hash[2],
        (hash[3] + temp1) | 0,
        hash[4],
        hash[5],
        hash[6],
      ];
    }

    for (i = 0; i < 8; i++) {
      hash[i] = (hash[i] + oldHash[i]) | 0;
    }
  }

  for (i = 0; i < 8; i++) {
    for (j = 3; j >= 0; j--) {
      const b = (hash[i] >> (8 * j)) & 255;
      result += (b < 16 ? '0' : '') + b.toString(16);
    }
  }
  return result;
}

export async function sha256Hex(value) {
  const normalized = String(value || '').trim();
  const cryptoObj = getCrypto();
  if (cryptoObj && cryptoObj.subtle) {
    try {
      const encoder = new TextEncoder();
      const data = encoder.encode(normalized);
      const hashBuffer = await cryptoObj.subtle.digest('SHA-256', data);
      return bytesToHex(new Uint8Array(hashBuffer));
    } catch {
      // Fallback to pure JS SHA-256
    }
  }
  return sha256Sync(normalized);
}

/**
 * Computes a domain-separated, email-salted SHA-256 hash for a 6-digit OTP code
 * so rainbow tables of the 900,000 6-digit numbers cannot reverse `codeHash`.
 */
export async function computeSaltedOtpHash(email, code, customSalt = '') {
  const normalizedEmail = String(email || '').trim().toLowerCase();
  const cleanCode = String(code || '').trim();
  const saltPart = customSalt ? `${customSalt}:` : '';
  return sha256Hex(`unisphere-otp-v2:${saltPart}${normalizedEmail}:${cleanCode}`);
}

async function derivePbkdf2Hex(password, saltHex, iterations = PBKDF2_ITERATIONS) {
  const normalized = String(password || '').trim();
  const cryptoObj = getCrypto();
  if (cryptoObj && cryptoObj.subtle) {
    try {
      const encoder = new TextEncoder();
      const keyMaterial = await cryptoObj.subtle.importKey(
        'raw',
        encoder.encode(normalized),
        { name: 'PBKDF2' },
        false,
        ['deriveBits']
      );
      const derivedBits = await cryptoObj.subtle.deriveBits(
        {
          name: 'PBKDF2',
          salt: hexToBytes(saltHex),
          iterations,
          hash: 'SHA-256',
        },
        keyMaterial,
        PBKDF2_KEY_BITS
      );
      return bytesToHex(new Uint8Array(derivedBits));
    } catch {
      // Fallback if WebCrypto PBKDF2 is unavailable
    }
  }
  let state = `${saltHex}:${normalized}`;
  const fallbackRounds = Math.min(iterations, 5000);
  for (let i = 0; i < fallbackRounds; i++) {
    state = sha256Sync(`${saltHex}:${state}:${i}`);
  }
  return state;
}

/**
 * Hashes a password using salted PBKDF2-HMAC-SHA256 (100,000 iterations).
 * Format: pbkdf2$<iterations>$<saltHex>$<derivedHex>
 */
export async function hashPassword(password, customSaltHex = null) {
  const saltHex = customSaltHex || generateSaltHex(SALT_BYTES);
  const derivedHex = await derivePbkdf2Hex(password, saltHex, PBKDF2_ITERATIONS);
  return `pbkdf2$${PBKDF2_ITERATIONS}$${saltHex}$${derivedHex}`;
}

/**
 * Verifies a password against a stored PBKDF2 hash (or a legacy 64-char hex SHA-256 hash).
 */
export async function verifyPassword(password, storedHash) {
  if (!storedHash || typeof storedHash !== 'string') return false;
  const trimmedHash = storedHash.trim();

  if (trimmedHash.startsWith('pbkdf2$')) {
    const parts = trimmedHash.split('$');
    if (parts.length !== 4) return false;
    const iterations = parseInt(parts[1], 10);
    const saltHex = parts[2];
    const expectedHex = parts[3];
    if (!iterations || !saltHex || !expectedHex) return false;

    const actualHex = await derivePbkdf2Hex(password, saltHex, iterations);
    return timingSafeEqualStr(actualHex, expectedHex);
  }

  // Legacy unsalted 64-character hex SHA-256 support for seamless account migration
  if (/^[a-f0-9]{64}$/i.test(trimmedHash)) {
    const legacyCandidate = await sha256Hex(password);
    return timingSafeEqualStr(legacyCandidate.toLowerCase(), trimmedHash.toLowerCase());
  }

  return false;
}

/**
 * Generates a 6-digit verification code using cryptographically secure random numbers (CSPRNG).
 */
export function generateVerificationCode() {
  const cryptoObj = getCrypto();
  if (cryptoObj && typeof cryptoObj.getRandomValues === 'function') {
    const array = new Uint32Array(1);
    const maxUnbiased = 4294800000;
    let rand = maxUnbiased;
    while (rand >= maxUnbiased) {
      cryptoObj.getRandomValues(array);
      rand = array[0];
    }
    return String(100000 + (rand % 900000));
  }
  const num = Math.floor(100000 + Math.random() * 900000);
  return num.toString();
}

/**
 * Creates a sliding-window rate limiter to protect auth, OTP, and API endpoints.
 */
export function createRateLimiter({
  windowMs = 15 * 60 * 1000,
  maxAttempts = 5,
  nowFn = () => Date.now(),
} = {}) {
  const buckets = new Map();

  function pruneAndGet(key) {
    const normalizedKey = String(key || 'anonymous').trim().toLowerCase();
    const now = nowFn();
    const cutoff = now - windowMs;
    const existing = buckets.get(normalizedKey) || [];
    const active = existing.filter((ts) => ts > cutoff);
    if (active.length > 0) {
      buckets.set(normalizedKey, active);
    } else {
      buckets.delete(normalizedKey);
    }
    return { normalizedKey, now, active };
  }

  function check(key) {
    const { active, now } = pruneAndGet(key);
    if (active.length >= maxAttempts) {
      const oldest = active[0];
      const retryAfterMs = Math.max(1000, oldest + windowMs - now);
      return {
        allowed: false,
        remaining: 0,
        retryAfterSeconds: Math.ceil(retryAfterMs / 1000),
      };
    }
    return {
      allowed: true,
      remaining: Math.max(0, maxAttempts - active.length),
      retryAfterSeconds: 0,
    };
  }

  function consume(key) {
    const status = check(key);
    if (!status.allowed) return status;
    const { normalizedKey, now, active } = pruneAndGet(key);
    active.push(now);
    buckets.set(normalizedKey, active);
    return {
      allowed: true,
      remaining: Math.max(0, maxAttempts - active.length),
      retryAfterSeconds: 0,
    };
  }

  function reset(key) {
    const normalizedKey = String(key || 'anonymous').trim().toLowerCase();
    buckets.delete(normalizedKey);
  }

  return { check, consume, reset };
}

export const loginRateLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  maxAttempts: 5,
});

export const otpDispatchRateLimiter = createRateLimiter({
  windowMs: 60 * 1000,
  maxAttempts: 1,
});

export const otpVerifyRateLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  maxAttempts: 5,
});

/**
 * Standard HTTP security headers for UniSphere (compatible with Firebase Auth and Firestore).
 */
export function getSecurityHeaders() {
  const cspDirectives = [
    "default-src 'self'",
    "script-src 'self' 'sha256-i0yDRA9hb5wValr6Sot0mR3718XKZLRmQrc+l/cSJEA=' 'sha256-Qy0Sr96/cy4CCv2tlXagU85gq5ViIDTUGiigwc3jSv8=' https://www.gstatic.com https://challenges.cloudflare.com",
    "style-src 'self' 'unsafe-inline'",
    "font-src 'self' data:",
    "img-src 'self' data: https: blob:",
    "media-src 'self'",
    "connect-src 'self' https://*.googleapis.com https://*.firebaseio.com https://*.firebaseapp.com wss://*.firebaseio.com https://identitytoolkit.googleapis.com https://securetoken.googleapis.com",
    "frame-src 'self' https://*.firebaseapp.com https://github.com https://challenges.cloudflare.com",
    "frame-ancestors 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
  ].join('; ');

  return {
    'Content-Security-Policy': cspDirectives,
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'SAMEORIGIN',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=()',
    'Strict-Transport-Security': 'max-age=63072000; includeSubDomains; preload',
    'Cross-Origin-Opener-Policy': 'same-origin-allow-popups',
  };
}

/**
 * Escapes HTML special characters to prevent Cross-Site Scripting (XSS).
 */
export function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Sanitizes a Course item from form submission or JSON/Firestore restoration.
 */
export function sanitizeCourseItem(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const title = sanitizeTextInput(raw.title, 120);
  if (!title) return null;
  const allowedStatuses = ['active', 'completed', 'planned'];
  const status = allowedStatuses.includes(raw.status) ? raw.status : 'active';
  const rawCfu = Number(raw.cfu);
  const cfu = Number.isFinite(rawCfu) ? Math.min(60, Math.max(1, Math.round(rawCfu))) : 6;
  const rawYear = Number(raw.year);
  const year = Number.isFinite(rawYear) ? Math.min(6, Math.max(1, Math.round(rawYear))) : 1;
  const rawSem = Number(raw.semester);
  const semester = Number.isFinite(rawSem) ? Math.min(2, Math.max(1, Math.round(rawSem))) : 1;
  const email = sanitizeEmailInput(raw.email);
  const officeHours = sanitizeTextInput(raw.officeHours, 200);
  const notes = sanitizeTextInput(raw.notes, 2000, true);
  const id = sanitizeTextInput(raw.id || `course-${Date.now()}`, 80);
  const code = sanitizeTextInput(raw.code || title.slice(0, 6).toUpperCase(), 20);
  const shortTitle = sanitizeTextInput(raw.shortTitle || title, 60) || title;
  const color = /^#[0-9A-Fa-f]{6}$/.test(String(raw.color || '')) ? raw.color : '#3B77BC';
  const progress = status === 'completed' ? 100 : Math.min(100, Math.max(0, Number(raw.progress) || 0));

  return {
    id,
    code,
    title,
    shortTitle,
    email,
    officeHours,
    cfu,
    year,
    semester,
    status,
    progress,
    color,
    notes,
  };
}

/**
 * Sanitizes a StudyLog item from form submission or JSON/Firestore restoration.
 * Never includes properties with `undefined` values so Firestore `setDoc()` never throws.
 */
export function sanitizeStudyLogItem(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const courseName = sanitizeTextInput(raw.courseName, 120);
  if (!courseName) return null;
  const rawMins = Number(raw.durationMinutes);
  const durationMinutes = Number.isFinite(rawMins)
    ? Math.min(720, Math.max(1, Math.round(rawMins)))
    : 60;
  const rawDate = String(raw.date || '').trim();
  const date = /^\d{4}-\d{2}-\d{2}$/.test(rawDate)
    ? rawDate
    : new Date().toISOString().split('T')[0];
  const allowedTags = ['Deep Work', 'Exam Prep', 'Lecture Review', 'Exercises', 'Project'];
  const tag = allowedTags.includes(raw.tag) ? raw.tag : 'Deep Work';
  const notes = sanitizeTextInput(raw.notes, 1000, true);
  const id = sanitizeTextInput(raw.id || `log-${Date.now()}`, 80);
  const courseId = raw.courseId ? sanitizeTextInput(raw.courseId, 80) : '';
  const rating = Math.min(5, Math.max(1, Number(raw.rating) || 5));
  const timestamp =
    typeof raw.timestamp === 'number' && Number.isFinite(raw.timestamp)
      ? raw.timestamp
      : Date.now();

  const cleaned = {
    id,
    courseName,
    durationMinutes,
    date,
    timeRange: date,
    notes,
    rating,
    tag,
    timestamp,
  };
  if (courseId) {
    cleaned.courseId = courseId;
  }
  return cleaned;
}

/**
 * Sanitizes an Assignment/Exam item from form submission or JSON/Firestore restoration.
 * Never includes properties with `undefined` values so Firestore `setDoc()` never throws.
 */
function resolveSanitizedAssignmentGrade(rawVal, sys, clampOutOfRange) {
  if (rawVal === undefined || rawVal === null || String(rawVal).trim() === '') {
    return null;
  }
  if (clampOutOfRange) {
    return clampExamGradeValue(rawVal, sys);
  }
  const parsed = parseGradeInput(rawVal, sys);
  if (parsed.valid && !parsed.isEmpty) {
    return parsed.value;
  }
  if (parsed.outOfRange) {
    const num = typeof rawVal === 'number' ? rawVal : Number(String(rawVal).trim().replace(',', '.'));
    if (Number.isFinite(num) && num >= 0 && num <= 1000) {
      return Math.round(num * 100) / 100;
    }
  }
  return null;
}

export function sanitizeAssignmentItem(raw, options = {}) {
  if (!raw || typeof raw !== 'object') return null;
  const sys = resolveGradingSystem(options?.gradingSystem);
  const clampOutOfRange = options?.clampOutOfRange !== false;
  const courseName = sanitizeTextInput(raw.courseName, 120);
  if (!courseName) return null;
  const allowedTypes = ['Exam', 'Midterm', 'Project', 'Reading', 'Final', 'Oral', 'Assignment'];
  const type = allowedTypes.includes(raw.type) ? raw.type : 'Exam';
  const rawTitle = sanitizeTextInput(raw.title, 150);
  const title = rawTitle || sanitizeTextInput(`${courseName} ${type}`, 150);
  const rawDue = String(raw.dueDate || '').trim();
  const dueDate = /^\d{4}-\d{2}-\d{2}$/.test(rawDue)
    ? rawDue
    : new Date().toISOString().split('T')[0];
  const allowedStatuses = ['todo', 'in-progress', 'completed'];
  const status = allowedStatuses.includes(raw.status) ? raw.status : 'todo';
  const notes = sanitizeTextInput(raw.notes, 1000, true);
  const id = sanitizeTextInput(raw.id || `asg-${Date.now()}`, 80);

  const cleaned = {
    id,
    title,
    courseName,
    type,
    dueDate,
    status,
    notes,
  };

  const cleanGrade = resolveSanitizedAssignmentGrade(raw.grade, sys, clampOutOfRange);
  if (cleanGrade !== null) {
    cleaned.grade = cleanGrade;
  }

  if (Array.isArray(raw.examParts) && raw.examParts.length > 0) {
    cleaned.examParts = raw.examParts.slice(0, 2).map((part, idx) => {
      const pGrade = resolveSanitizedAssignmentGrade(part?.grade, sys, clampOutOfRange);
      const cleanPart = {
        label: sanitizeTextInput(
          part?.label || sys.midtermPartLabels[idx] || `Part ${idx + 1}`,
          40
        ),
      };
      if (pGrade !== null) {
        cleanPart.grade = pGrade;
      }
      if (typeof part?.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(part.date.trim())) {
        cleanPart.date = part.date.trim();
      }
      if (typeof part?.time === 'string' && /^\d{2}:\d{2}$/.test(part.time.trim())) {
        cleanPart.time = part.time.trim();
      }
      if (typeof part?.room === 'string' && part.room.trim()) {
        cleanPart.room = sanitizeTextInput(part.room, 80);
      }
      if (typeof part?.completed === 'boolean') {
        cleanPart.completed = part.completed;
      }
      return cleanPart;
    });
  }

  if (typeof raw.completedAt === 'number' && Number.isFinite(raw.completedAt)) {
    cleaned.completedAt = raw.completedAt;
  }

  return cleaned;
}

/**
 * Recursively strips `undefined` property values from objects and arrays before Firestore writes.
 */
export function stripUndefinedDeep(value) {
  if (Array.isArray(value)) {
    return value.filter((item) => item !== undefined).map((item) => stripUndefinedDeep(item));
  }
  if (value && typeof value === 'object' && Object.getPrototypeOf(value) === Object.prototype) {
    const out = {};
    for (const [k, v] of Object.entries(value)) {
      if (v !== undefined) {
        out[k] = stripUndefinedDeep(v);
      }
    }
    return out;
  }
  return value;
}

export function parseTimestampMs(val) {
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  if (typeof val === 'string' && val.trim()) {
    const asNum = Number(val);
    if (Number.isFinite(asNum)) return asNum;
    const parsed = Date.parse(val);
    if (Number.isFinite(parsed)) return parsed;
  }
  if (val && typeof val.toMillis === 'function') {
    return val.toMillis();
  }
  return 0;
}

/**
 * Reconciles local study logs with remote Firestore study logs during hydration.
 * Preserves unsynced local logs (such as logs added on mobile while offline or before cloud push completed)
 * without resurrecting logs that were previously synced and subsequently deleted on another device.
 */
export function reconcileStudyLogs(
  localLogs = [],
  remoteLogs = [],
  remoteUpdatedAt = 0,
  hasPendingLocalSync = false,
  syncedLogIds = null
) {
  const cleanRemote = Array.isArray(remoteLogs)
    ? remoteLogs.map((item) => sanitizeStudyLogItem(item)).filter(Boolean)
    : [];
  const cleanLocal = Array.isArray(localLogs)
    ? localLogs.map((item) => sanitizeStudyLogItem(item)).filter(Boolean)
    : [];

  const remoteIds = new Set(cleanRemote.map((l) => l.id));
  const previouslySyncedSet = Array.isArray(syncedLogIds) ? new Set(syncedLogIds) : null;
  const remoteUpdatedMs = parseTimestampMs(remoteUpdatedAt);
  const maxRemoteLogTs = cleanRemote.reduce(
    (max, l) => Math.max(max, parseTimestampMs(l.timestamp)),
    0
  );

  const localIds = new Set(cleanLocal.map((l) => l.id));
  const isLocalSupersetOfRemote =
    cleanRemote.length > 0 && cleanRemote.every((r) => localIds.has(r.id));

  const unsyncedLocalLogs = cleanLocal.filter((l) => {
    if (!l || l.id === 'log-starter-1') return false;
    if (remoteIds.has(l.id)) return false;

    // If this device previously synced this log ID with Firestore and it is no longer in remoteLogs,
    // it was deleted on another device — do not resurrect it.
    if (previouslySyncedSet && previouslySyncedSet.has(l.id)) {
      return false;
    }

    if (hasPendingLocalSync) return true;

    // If syncedLogIds tracking exists and this log ID is not in it, it was created locally and never synced.
    if (previouslySyncedSet && !previouslySyncedSet.has(l.id)) {
      return true;
    }

    const logTs = parseTimestampMs(l.timestamp);
    if (remoteUpdatedMs > 0 && logTs > remoteUpdatedMs) return true;
    if (maxRemoteLogTs > 0 && logTs > maxRemoteLogTs && isLocalSupersetOfRemote) return true;
    if (cleanRemote.length === 0 && logTs > 0) return true;
    return false;
  });

  if (unsyncedLocalLogs.length === 0) {
    return {
      logs: cleanRemote,
      hasUnsyncedLocalAdditions: false,
    };
  }

  return {
    logs: [...unsyncedLocalLogs, ...cleanRemote],
    hasUnsyncedLocalAdditions: true,
  };
}

/**
 * Strips sensitive authentication fields (`passwordHash`, `authUid`, prototype keys)
 * from profile objects before persisting to localStorage, exporting JSON backups, or importing.
 */
export function sanitizeUserProfile(rawProfile, fallbackProfile = {}, lockedEmail = null) {
  if (!rawProfile || typeof rawProfile !== 'object') {
    return { ...fallbackProfile };
  }
  const allowedFields = [
    'name',
    'studentId',
    'email',
    'country',
    'customGrading',
    'preferences',
    'calendarIntegrations',
    'degreeLevel',
    'degreeName',
    'degreeType',
    'status',
    'currentSession',
    'academicYear',
    'enrolledYear',
    'totalTargetCFU',
    'weeklyGoalHours',
    'avatarUrl',
    'logoUrl',
    'thesisPointsExpected',
    'institution',
    'xp',
    'currentStreak',
    'minutesStudiedThisWeek',
    'tasksCompletedThisWeek',
    'lastActiveDate',
    'activeSquadId',
    'squadIds',
  ];

  const stringFields = {
    name: 100,
    studentId: 40,
    degreeLevel: 80,
    degreeName: 120,
    degreeType: 80,
    status: 40,
    currentSession: 60,
    academicYear: 40,
    enrolledYear: 20,
    institution: 120,
    lastActiveDate: 20,
    activeSquadId: 80,
  };

  const clean = { ...fallbackProfile };
  for (const key of allowedFields) {
    if (Object.prototype.hasOwnProperty.call(rawProfile, key) && rawProfile[key] !== undefined) {
      if (key === 'country') {
        const upper = String(rawProfile.country || '')
          .trim()
          .toUpperCase();
        clean.country =
          upper in COUNTRY_PRESET_MAP
            ? upper
            : fallbackProfile.country || DEFAULT_COUNTRY_CODE;
      } else if (key === 'customGrading') {
        clean.customGrading = rawProfile.customGrading
          ? sanitizeCustomGrading(rawProfile.customGrading)
          : null;
      } else if (key === 'preferences') {
        clean.preferences =
          rawProfile.preferences === null
            ? null
            : sanitizePreferences(rawProfile.preferences);
      } else if (key === 'calendarIntegrations') {
        clean.calendarIntegrations =
          rawProfile.calendarIntegrations &&
          typeof rawProfile.calendarIntegrations === 'object' &&
          !Array.isArray(rawProfile.calendarIntegrations)
            ? rawProfile.calendarIntegrations
            : null;
      } else if (key in stringFields && typeof rawProfile[key] === 'string') {
        clean[key] = sanitizeTextInput(rawProfile[key], stringFields[key]);
      } else if (key === 'email' && typeof rawProfile[key] === 'string') {
        clean.email = sanitizeEmailInput(rawProfile[key]) || fallbackProfile.email || '';
      } else if ((key === 'avatarUrl' || key === 'logoUrl') && rawProfile[key]) {
        clean[key] = sanitizeResourceUrl(rawProfile[key]) || '';
      } else {
        clean[key] = rawProfile[key];
      }
    }
  }
  if (clean.country && clean.country !== 'CUSTOM' && 'customGrading' in clean) {
    clean.customGrading = null;
  }
  if (lockedEmail) {
    clean.email = sanitizeEmailInput(lockedEmail) || String(lockedEmail).trim().toLowerCase();
  }
  return clean;
}

/**
 * Sanitizes an array of resource links, filtering out any invalid or malicious URLs (e.g., javascript:).
 */
export function sanitizeResourceLinksList(links) {
  if (!Array.isArray(links)) return [];
  const out = [];
  for (const item of links) {
    if (!item || typeof item !== 'object') continue;
    const safeUrl = sanitizeResourceUrl(item.url);
    if (!safeUrl) continue;
    out.push({
      id: sanitizeTextInput(item.id || `res-${Date.now()}-${out.length}`, 80),
      title: sanitizeTextInput(item.title || 'Resource', 200) || 'Resource',
      url: safeUrl,
      category: sanitizeTextInput(item.category || 'Portal', 64) || 'Portal',
      createdAt: typeof item.createdAt === 'number' ? item.createdAt : Date.now(),
    });
  }
  return out;
}

const localOtpStore = new Map();

function saveLocalOtpRecord(docId, record) {
  localOtpStore.set(docId, { ...record });
  try {
    if (typeof sessionStorage !== 'undefined') {
      sessionStorage.setItem(`unisphere_otp_${docId}`, JSON.stringify(record));
    }
  } catch {}
}

function loadLocalOtpRecord(docId) {
  if (localOtpStore.has(docId)) {
    return localOtpStore.get(docId);
  }
  try {
    if (typeof sessionStorage !== 'undefined') {
      const raw = sessionStorage.getItem(`unisphere_otp_${docId}`);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') {
          localOtpStore.set(docId, parsed);
          return parsed;
        }
      }
    }
  } catch {}
  return null;
}

export async function dispatchVerificationCode(email, dbInstance) {
  try {
    const normalized = sanitizeEmailInput(email);
    if (!normalized) {
      return {
        success: false,
        expiresAt: 0,
        emailSent: false,
        error: 'Please enter a valid email address.',
      };
    }

    const rateStatus = otpDispatchRateLimiter.consume(normalized);
    if (!rateStatus.allowed) {
      return {
        success: false,
        expiresAt: 0,
        emailSent: false,
        error: `Please wait ${rateStatus.retryAfterSeconds}s before requesting another verification code.`,
      };
    }

    const docId = getEmailDocId(normalized);
    const code = generateVerificationCode();
    const codeSalt = generateSaltHex(8);
    const codeHash = await computeSaltedOtpHash(normalized, code, codeSalt);
    const expiresAt = Date.now() + 15 * 60 * 1000;
    const otpRecord = {
      email: normalized,
      code: null,
      codeSalt,
      codeHash,
      attempts: 0,
      maxAttempts: 5,
      expiresAt,
      verified: false,
      createdAt: new Date().toISOString(),
    };

    saveLocalOtpRecord(docId, otpRecord);

    const emailSent = false;
    const providerNotice = 'Email verification is handled via Firebase Authentication.';
    otpDispatchRateLimiter.reset(normalized);

    return {
      success: true,
      expiresAt,
      emailSent,
      providerNotice,
    };
  } catch (err) {
    console.error('Error dispatching verification code:', err);
    return {
      success: false,
      expiresAt: 0,
      emailSent: false,
      error: err instanceof Error ? err.message : 'Failed to dispatch verification code.',
    };
  }
}

export async function verifyEmailCode(email, inputCode, dbInstance) {
  try {
    const normalized = sanitizeEmailInput(email);
    const docId = getEmailDocId(normalized);
    const cleanCode = String(inputCode || '').trim();

    if (!normalized || !cleanCode || !/^\d{6}$/.test(cleanCode)) {
      return { success: false, error: 'Please enter a valid 6-digit verification code.' };
    }

    const rateCheck = otpVerifyRateLimiter.consume(normalized);
    if (!rateCheck.allowed) {
      return {
        success: false,
        error: `Too many verification attempts. Please wait ${rateCheck.retryAfterSeconds}s and try again.`,
      };
    }

    const data = loadLocalOtpRecord(docId);

    if (!data) {
      return {
        success: false,
        error: 'No active verification code found for this email. Please request a new code.',
      };
    }

    if (Date.now() > data.expiresAt) {
      return {
        success: false,
        error: 'Verification code has expired. Please request a new code.',
      };
    }

    const attempts = typeof data.attempts === 'number' ? data.attempts : 0;
    const maxAttempts = typeof data.maxAttempts === 'number' ? data.maxAttempts : 5;
    if (attempts >= maxAttempts) {
      return {
        success: false,
        error: 'Maximum verification attempts exceeded. Please request a new code.',
      };
    }

    const saltedCandidateHash = await computeSaltedOtpHash(
      normalized,
      cleanCode,
      data.codeSalt || ''
    );
    const legacyUnsaltedHash = await sha256Hex(cleanCode);

    const matchesSalted =
      data.codeHash && timingSafeEqualStr(data.codeHash, saltedCandidateHash);
    const matchesLegacyHash =
      !data.codeSalt && data.codeHash && timingSafeEqualStr(data.codeHash, legacyUnsaltedHash);

    if (!matchesSalted && !matchesLegacyHash) {
      const updatedRecord = { ...data, attempts: attempts + 1 };
      saveLocalOtpRecord(docId, updatedRecord);
      return {
        success: false,
        error: 'Incorrect verification code. Please check your email and try again.',
      };
    }

    otpVerifyRateLimiter.reset(normalized);
    const verifiedAt = new Date().toISOString();
    saveLocalOtpRecord(docId, { ...data, verified: true, verifiedAt, code: null });

    return { success: true };
  } catch (err) {
    console.error('Error validating verification code:', err);
    return {
      success: false,
      error: err instanceof Error ? err.message : 'Failed to verify code.',
    };
  }
}

export function getOAuthProviderKey(user) {
  const list = Array.isArray(user?.providerData) ? user.providerData : [];
  if (list.some((p) => p?.providerId === 'google.com')) return 'google';
  if (list.some((p) => p?.providerId === 'github.com')) return 'github';
  return null;
}

export function isOAuthProviderUser(user) {
  return Boolean(getOAuthProviderKey(user));
}

export function hasPasswordAuthProvider(user) {
  const list = Array.isArray(user?.providerData) ? user.providerData : [];
  if (list.length === 0) return true;
  return list.some((p) => p?.providerId === 'password');
}

export function isUserAuthVerified(user) {
  return Boolean(user && (user.emailVerified || isOAuthProviderUser(user)));
}

export function isAcademicProfileComplete(userDoc) {
  return Boolean(
    userDoc &&
      typeof userDoc === 'object' &&
      typeof userDoc.institution === 'string' &&
      userDoc.institution.trim().length > 0 &&
      typeof userDoc.degreeName === 'string' &&
      userDoc.degreeName.trim().length > 0
  );
}

const RULE_ALLOWED_USER_KEYS = new Set([
  'uid',
  'authUid',
  'email',
  'name',
  'studentId',
  'authProvider',
  'emailVerified',
  'country',
  'customGrading',
  'preferences',
  'calendarIntegrations',
  'degreeLevel',
  'degreeName',
  'degreeType',
  'totalTargetCFU',
  'enrolledYear',
  'academicYear',
  'institution',
  'status',
  'currentSession',
  'weeklyGoalHours',
  'avatarUrl',
  'logoUrl',
  'thesisPointsExpected',
  'courses',
  'studyLogs',
  'assignments',
  'quickNotes',
  'checklist',
  'resourceLinks',
  'activeSquadId',
  'squadIds',
  'xp',
  'currentStreak',
  'minutesStudiedThisWeek',
  'tasksCompletedThisWeek',
  'lastActiveDate',
  'createdAt',
  'updatedAt',
  'updatedBy',
  'migratedFromEmailId',
  'migratedAt',
]);

const RULE_STRING_LIMITS = {
  uid: 254,
  authUid: 254,
  name: 120,
  studentId: 64,
  authProvider: 32,
  country: 16,
  degreeLevel: 64,
  degreeName: 160,
  degreeType: 64,
  academicYear: 64,
  institution: 160,
  status: 64,
  currentSession: 64,
  avatarUrl: 2048,
  logoUrl: 2048,
  activeSquadId: 128,
  lastActiveDate: 64,
  updatedBy: 128,
  migratedFromEmailId: 254,
};

const RULE_NUMBER_LIMITS = {
  totalTargetCFU: [0, 1000],
  weeklyGoalHours: [0, 168],
  thesisPointsExpected: [0, 100],
  xp: [0, 100000000],
  currentStreak: [0, 10000],
  minutesStudiedThisWeek: [0, 10080],
  tasksCompletedThisWeek: [0, 10000],
};

const RULE_LIST_LIMITS = {
  courses: 200,
  studyLogs: 2000,
  assignments: 500,
  resourceLinks: 200,
  squadIds: 50,
};

function isValidRuleTimestampValue(v) {
  return (
    v === null ||
    (typeof v === 'string' && v.length <= 64) ||
    (typeof v === 'number' && Number.isFinite(v) && v >= 0) ||
    (typeof v === 'object' && v !== null && typeof v.toMillis === 'function')
  );
}

/**
 * Filters and normalizes an existing `/users/{uid}` document so a non-merge fallback
 * write satisfies every constraint in `firestore.rules` (`isValidUserPayload`).
 * @param {Record<string, unknown> | null | undefined} existingDoc
 * @returns {Record<string, unknown>}
 */
export function sanitizeExistingUserDocForRules(existingDoc) {
  if (!existingDoc || typeof existingDoc !== 'object' || Array.isArray(existingDoc)) {
    return {};
  }

  const out = {};
  for (const [k, v] of Object.entries(existingDoc)) {
    if (!RULE_ALLOWED_USER_KEYS.has(k) || v === undefined) continue;

    if (k === 'email') {
      if (typeof v === 'string') {
        const clean = v.trim().toLowerCase();
        if (clean.length > 3 && clean.length <= 254) {
          out.email = clean;
        }
      }
      continue;
    }

    if (k in RULE_STRING_LIMITS) {
      if (v === null) {
        out[k] = null;
      } else if (typeof v === 'string') {
        out[k] = v.slice(0, RULE_STRING_LIMITS[k]);
      }
      continue;
    }

    if (k === 'emailVerified') {
      if (v === null || typeof v === 'boolean') {
        out.emailVerified = v;
      }
      continue;
    }

    if (k in RULE_NUMBER_LIMITS) {
      if (v === null) {
        out[k] = null;
      } else if (typeof v === 'number' && Number.isFinite(v)) {
        const [minVal, maxVal] = RULE_NUMBER_LIMITS[k];
        out[k] = Math.min(maxVal, Math.max(minVal, v));
      }
      continue;
    }

    if (k === 'enrolledYear') {
      if (v === null) {
        out.enrolledYear = null;
      } else if (typeof v === 'string') {
        out.enrolledYear = v.slice(0, 32);
      } else if (typeof v === 'number' && Number.isFinite(v)) {
        out.enrolledYear = Math.min(3000, Math.max(0, v));
      }
      continue;
    }

    if (k === 'customGrading') {
      if (v === null) {
        out.customGrading = null;
      } else if (typeof v === 'object' && !Array.isArray(v)) {
        out.customGrading = sanitizeCustomGrading(v);
      }
      continue;
    }

    if (k === 'preferences') {
      if (v === null) {
        out.preferences = null;
      } else if (typeof v === 'object' && !Array.isArray(v)) {
        out.preferences = sanitizePreferences(v);
      }
      continue;
    }

    if (k === 'calendarIntegrations') {
      if (v === null) {
        out.calendarIntegrations = null;
      } else if (typeof v === 'object' && !Array.isArray(v)) {
        out.calendarIntegrations = v;
      }
      continue;
    }

    if (k in RULE_LIST_LIMITS) {
      if (v === null) {
        out[k] = null;
      } else if (Array.isArray(v)) {
        out[k] = v.slice(0, RULE_LIST_LIMITS[k]);
      }
      continue;
    }

    if (k === 'quickNotes' || k === 'checklist') {
      if (v === null) {
        out[k] = null;
      } else if (typeof v === 'string') {
        out[k] = v.slice(0, 20000);
      } else if (Array.isArray(v)) {
        out[k] = v.slice(0, 500);
      }
      continue;
    }

    if (k === 'createdAt' || k === 'updatedAt' || k === 'migratedAt') {
      if (isValidRuleTimestampValue(v)) {
        out[k] = v;
      }
    }
  }

  return stripUndefinedDeep(out);
}

/**
 * Persists an onboarding user profile with a 3-tier Firestore rule fallback:
 * 1. Merge write (`{ merge: true }`)
 * 2. Non-merge full write using rule-sanitized existing fields (clears legacy disallowed keys like `passwordHash`)
 * 3. Non-merge compatibility write omitting newer schema keys (`country`, `customGrading`, `preferences`)
 * @param {{
 *   newRecord: Record<string, unknown>;
 *   existingDoc?: Record<string, unknown> | null;
 *   setUserDoc: (data: Record<string, unknown>, options?: { merge: boolean }) => Promise<void>;
 * }} params
 * @returns {Promise<{ tier: 1 | 2 | 3 }>}
 */
export async function writeOnboardingUserDoc({ newRecord, existingDoc = null, setUserDoc }) {
  const cleanRecord = stripUndefinedDeep(newRecord);

  try {
    await setUserDoc(cleanRecord, { merge: true });
    return { tier: 1 };
  } catch (tier1Err) {
    if (tier1Err?.code !== 'permission-denied') {
      throw tier1Err;
    }

    const cleanExisting = sanitizeExistingUserDocForRules(existingDoc);
    const cleanFullDoc = stripUndefinedDeep({
      ...cleanExisting,
      ...cleanRecord,
    });

    if (existingDoc && Object.prototype.hasOwnProperty.call(existingDoc, 'createdAt')) {
      if (Object.prototype.hasOwnProperty.call(cleanExisting, 'createdAt')) {
        cleanFullDoc.createdAt = cleanExisting.createdAt;
      } else {
        delete cleanFullDoc.createdAt;
      }
    }

    try {
      await setUserDoc(cleanFullDoc);
      return { tier: 2 };
    } catch (tier2Err) {
      if (tier2Err?.code !== 'permission-denied') {
        throw tier2Err;
      }

      const {
        country: _omitCountry,
        customGrading: _omitCg,
        preferences: _omitPreferences,
        ...compatFullDoc
      } = cleanFullDoc;
      await setUserDoc(compatFullDoc);
      return { tier: 3 };
    }
  }
}
