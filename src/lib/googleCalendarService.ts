import { getApps, initializeApp } from "firebase/app";
import {
  GoogleAuthProvider,
  browserPopupRedirectResolver,
  getAdditionalUserInfo,
  getAuth,
  inMemoryPersistence,
  initializeAuth,
  signInWithPopup,
  signOut,
  type Auth,
  type AuthError,
  type OAuthCredential,
  type User,
  type UserCredential,
} from "firebase/auth";
import { firebaseConfig, isFirebaseConfigured } from "./firebase.js";
import type {
  Course,
  Exam,
  StudySession,
  UnifiedCalendarEvent,
  UserPreferences,
} from "@/types/academic";
import { isSplitEsoneroExam } from "../utils/examEsoneri.js";
import { sanitizeResourceUrl } from "../utils/sanitize.js";

const GCAL_OAUTH_APP_NAME = "__unisphere_gcal_oauth__";
const TOKEN_STORAGE_KEY = "unisphere_gcal_token_v1";
const PENDING_OAUTH_STORAGE_KEY = "unisphere_gcal_oauth_pending";
const CALENDAR_SCOPES = [
  "https://www.googleapis.com/auth/calendar.app.created",
  "https://www.googleapis.com/auth/calendar.events.readonly",
  "https://www.googleapis.com/auth/calendar.calendarlist.readonly",
] as const;

let cachedCalendarAuth: Auth | null = null;

function getGoogleCalendarAuth(): Auth | null {
  if (cachedCalendarAuth) {
    return cachedCalendarAuth;
  }
  if (!isFirebaseConfigured) {
    return null;
  }
  const existingApp = getApps().find((app) => app.name === GCAL_OAUTH_APP_NAME);
  const calendarApp = existingApp ?? initializeApp(firebaseConfig, GCAL_OAUTH_APP_NAME);
  try {
    cachedCalendarAuth = initializeAuth(calendarApp, {
      persistence: inMemoryPersistence,
      popupRedirectResolver: browserPopupRedirectResolver,
    });
  } catch {
    cachedCalendarAuth = getAuth(calendarApp);
  }
  return cachedCalendarAuth;
}

const GCAL_BYDAY: Record<string, string> = {
  mon: "MO",
  tue: "TU",
  wed: "WE",
  thu: "TH",
  fri: "FR",
  sat: "SA",
  sun: "SU",
};

const JS_WEEKDAY_FROM_KEY: Record<string, number> = {
  sun: 0,
  mon: 1,
  tue: 2,
  wed: 3,
  thu: 4,
  fri: 5,
  sat: 6,
};

interface CachedGoogleToken {
  accessToken: string;
  expiresAt: number;
  email?: string;
  uid?: string;
}

function readTokenFromStorage(storage: Storage | undefined): CachedGoogleToken | null {
  if (!storage || typeof storage.getItem !== "function") return null;
  try {
    const raw = storage.getItem(TOKEN_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CachedGoogleToken;
    if (
      !parsed ||
      typeof parsed.accessToken !== "string" ||
      typeof parsed.expiresAt !== "number"
    ) {
      return null;
    }
    if (Date.now() > parsed.expiresAt - 60_000) {
      storage.removeItem?.(TOKEN_STORAGE_KEY);
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

function getPreferredStorages(): { primary?: Storage; secondary?: Storage } {
  if (typeof window === "undefined") return {};
  let local: Storage | undefined;
  let session: Storage | undefined;
  try {
    local = window.localStorage;
  } catch {
    local = undefined;
  }
  try {
    session = window.sessionStorage;
  } catch {
    session = undefined;
  }
  return { primary: local, secondary: session };
}

export function getCachedGoogleCalendarToken(expectedUid?: string | null): CachedGoogleToken | null {
  const { primary, secondary } = getPreferredStorages();
  const normalizedExpectedUid =
    typeof expectedUid === "string" && expectedUid.trim() ? expectedUid.trim() : undefined;

  const isUidMismatch = (token: CachedGoogleToken | null): boolean =>
    Boolean(
      token &&
        normalizedExpectedUid &&
        typeof token.uid === "string" &&
        token.uid.trim() &&
        token.uid !== normalizedExpectedUid
    );

  const fromLocal = readTokenFromStorage(primary);
  if (fromLocal) {
    if (isUidMismatch(fromLocal)) {
      clearCachedGoogleCalendarToken();
      return null;
    }
    return fromLocal;
  }

  const fromSession = readTokenFromStorage(secondary);
  if (fromSession) {
    if (isUidMismatch(fromSession)) {
      clearCachedGoogleCalendarToken();
      return null;
    }
    if (primary && typeof primary.setItem === "function") {
      try {
        primary.setItem(TOKEN_STORAGE_KEY, JSON.stringify(fromSession));
        secondary?.removeItem?.(TOKEN_STORAGE_KEY);
      } catch {
        // Ignore storage migration errors
      }
    }
    return fromSession;
  }
  return null;
}

export function clearCachedGoogleCalendarToken(): void {
  const { primary, secondary } = getPreferredStorages();
  try {
    primary?.removeItem?.(TOKEN_STORAGE_KEY);
  } catch {
    // Ignore storage errors
  }
  try {
    secondary?.removeItem?.(TOKEN_STORAGE_KEY);
  } catch {
    // Ignore storage errors
  }
}

function storeGoogleCalendarToken(
  accessToken: string,
  email?: string,
  uid?: string,
  expiresInSeconds?: number
): void {
  const normalizedUid = typeof uid === "string" && uid.trim() ? uid.trim() : undefined;
  const ttlMs =
    typeof expiresInSeconds === "number" &&
    Number.isFinite(expiresInSeconds) &&
    expiresInSeconds > 0
      ? Math.max(5 * 60, expiresInSeconds - 180) * 1000
      : 50 * 60 * 1000;
  const payload: CachedGoogleToken = {
    accessToken,
    expiresAt: Date.now() + ttlMs,
    email,
    ...(normalizedUid ? { uid: normalizedUid } : {}),
  };
  const serialized = JSON.stringify(payload);
  const { primary, secondary } = getPreferredStorages();
  if (primary && typeof primary.setItem === "function") {
    try {
      primary.setItem(TOKEN_STORAGE_KEY, serialized);
      secondary?.removeItem?.(TOKEN_STORAGE_KEY);
      return;
    } catch {
      // Fall through to sessionStorage if localStorage write fails
    }
  }
  if (secondary && typeof secondary.setItem === "function") {
    try {
      secondary.setItem(TOKEN_STORAGE_KEY, serialized);
    } catch {
      // Ignore storage errors
    }
  }
}

export interface GoogleCalendarAuthResult {
  ok: boolean;
  accessToken?: string;
  email?: string;
  encryptedRefreshToken?: string;
  expiresIn?: number;
  persistent?: boolean;
  error?: string;
}

export interface RefreshGoogleTokenResult {
  ok: boolean;
  accessToken?: string;
  expiresIn?: number;
  encryptedRefreshToken?: string;
  revoked?: boolean;
  transientError?: boolean;
  error?: string;
}

export interface GoogleCalendarAuthDeps {
  getCalendarAuth: () => Auth | null;
  createProvider: () => GoogleAuthProvider;
  signInWithPopup: (auth: Auth, provider: GoogleAuthProvider) => Promise<UserCredential>;
  signOut: (auth: Auth) => Promise<void>;
  credentialFromResult: (result: UserCredential) => OAuthCredential | null;
  credentialFromError: (error: AuthError) => OAuthCredential | null;
  getEmailFromResult: (result: UserCredential) => string | undefined;
}

/**
 * Reuses a previously discovered UniSphere calendar ID only when reconnecting
 * the same Google account email; switching accounts returns undefined so a
 * fresh calendar lookup/creation runs inside the newly selected account.
 */
export function resolveKnownGoogleCalendarId(
  previousEmail?: string | null,
  nextEmail?: string | null,
  previousCalendarId?: string | null
): string | undefined {
  const calId = typeof previousCalendarId === "string" ? previousCalendarId.trim() : "";
  const prev = typeof previousEmail === "string" ? previousEmail.trim().toLowerCase() : "";
  const next = typeof nextEmail === "string" ? nextEmail.trim().toLowerCase() : "";
  if (!calId || !prev || !next || prev !== next) {
    return undefined;
  }
  return calId;
}

function extractEmailFromUserCredential(result: UserCredential): string | undefined {
  const userEmail = result.user?.email?.trim();
  if (userEmail) return userEmail;
  const profileEmail = getAdditionalUserInfo(result)?.profile?.email;
  return typeof profileEmail === "string" && profileEmail.trim()
    ? profileEmail.trim()
    : undefined;
}

const DEFAULT_CALENDAR_AUTH_DEPS: GoogleCalendarAuthDeps = {
  getCalendarAuth: getGoogleCalendarAuth,
  createProvider: () => new GoogleAuthProvider(),
  signInWithPopup: (calendarAuth, provider) =>
    signInWithPopup(calendarAuth, provider, browserPopupRedirectResolver),
  signOut: (calendarAuth) => signOut(calendarAuth),
  credentialFromResult: (result) => GoogleAuthProvider.credentialFromResult(result),
  credentialFromError: (error) => GoogleAuthProvider.credentialFromError(error),
  getEmailFromResult: extractEmailFromUserCredential,
};

export async function authorizeGoogleCalendarWithDeps(
  deps: GoogleCalendarAuthDeps,
  expectedUid?: string
): Promise<GoogleCalendarAuthResult> {
  const calendarAuth = deps.getCalendarAuth();
  if (!calendarAuth) {
    return { ok: false, error: "Firebase Auth is not configured." };
  }
  const provider = deps.createProvider();
  for (const scope of CALENDAR_SCOPES) {
    provider.addScope(scope);
  }
  provider.setCustomParameters({ prompt: "select_account consent" });

  try {
    const result = await deps.signInWithPopup(calendarAuth, provider);
    const credential = deps.credentialFromResult(result);
    const accessToken = credential?.accessToken;
    if (!accessToken) {
      return {
        ok: false,
        error:
          "Google did not return a Calendar access token. Ensure Google Calendar API is enabled for this project.",
      };
    }
    const email = deps.getEmailFromResult(result);
    storeGoogleCalendarToken(accessToken, email, expectedUid);
    return { ok: true, accessToken, email };
  } catch (err: unknown) {
    const code =
      typeof (err as { code?: unknown })?.code === "string"
        ? (err as { code: string }).code
        : "";
    if (
      code === "auth/account-exists-with-different-credential" ||
      code === "auth/credential-already-in-use"
    ) {
      const recoveredCred = deps.credentialFromError(err as AuthError);
      const recoveredToken = recoveredCred?.accessToken;
      if (recoveredToken) {
        const rawEmail = (err as { customData?: { email?: unknown } })?.customData?.email;
        const recoveredEmail =
          typeof rawEmail === "string" && rawEmail.trim() ? rawEmail.trim() : undefined;
        storeGoogleCalendarToken(recoveredToken, recoveredEmail, expectedUid);
        return { ok: true, accessToken: recoveredToken, email: recoveredEmail };
      }
      return {
        ok: false,
        error:
          "Could not obtain a Google Calendar access token for that Google account. Please try again.",
      };
    }
    if (code === "auth/popup-closed-by-user" || code === "auth/cancelled-popup-request") {
      return { ok: false, error: "Google sign-in popup was closed before completing." };
    }
    if (code === "auth/popup-blocked") {
      return {
        ok: false,
        error:
          "Your browser blocked the Google sign-in popup. Allow pop-ups for this site in your browser's address bar and try again.",
      };
    }
    if (code === "auth/unauthorized-domain") {
      return {
        ok: false,
        error:
          "This domain is not authorized in Firebase Authentication → Settings → Authorized domains.",
      };
    }
    if (code === "auth/operation-not-allowed") {
      return {
        ok: false,
        error: "Google sign-in is not enabled in Firebase Authentication.",
      };
    }
    return {
      ok: false,
      error:
        err instanceof Error
          ? err.message
          : "Could not authorize Google Calendar.",
    };
  } finally {
    void deps.signOut(calendarAuth).catch(() => {});
  }
}

export interface ConnectGooglePopupOptions {
  authHeaders?: Record<string, string>;
  getAuthHeaders?: () => Promise<Record<string, string>>;
}

export async function connectGoogleCalendarOfflinePopup(params: {
  uid?: string;
  authHeaders?: Record<string, string>;
  getAuthHeaders?: () => Promise<Record<string, string>>;
  origin?: string;
  fetchImpl?: typeof fetch;
}): Promise<GoogleCalendarAuthResult & { fallbackToFirebase?: boolean }> {
  if (typeof window === "undefined") {
    return { ok: false, fallbackToFirebase: true, error: "Browser window unavailable." };
  }

  // Open popup synchronously inside user gesture before any await to avoid popup blocking
  const popup = window.open(
    "about:blank",
    "unisphere_gcal_oauth",
    "width=520,height=640,popup=yes"
  );
  if (!popup || popup.closed) {
    return {
      ok: false,
      error:
        "Your browser blocked the Google sign-in popup. Allow pop-ups for this site in your browser's address bar and try again.",
    };
  }

  const origin = params.origin || window.location.origin;
  const fetchImpl = params.fetchImpl ?? fetch;

  try {
    const authHeaders =
      params.authHeaders ??
      (params.getAuthHeaders ? await params.getAuthHeaders() : {});

    const urlResp = await fetchImpl("/api/calendar/google/oauth", {
      method: "POST",
      headers: { "Content-Type": "application/json", ...authHeaders },
      body: JSON.stringify({ action: "auth-url", origin }),
    });

    if (urlResp.status === 404) {
      try {
        popup.close();
      } catch {
        // Ignore
      }
      return {
        ok: false,
        fallbackToFirebase: true,
        error: "Server offline Google OAuth is unavailable.",
      };
    }

    const urlJson = (await urlResp.json().catch(() => ({}))) as {
      ok?: boolean;
      configured?: boolean;
      fallbackToFirebase?: boolean;
      authUrl?: string;
      error?: string;
    };

    if (urlJson.fallbackToFirebase || urlJson.configured === false) {
      try {
        popup.close();
      } catch {
        // Ignore
      }
      return {
        ok: false,
        fallbackToFirebase: true,
        error: urlJson.error || "Server offline Google OAuth is not configured.",
      };
    }

    if (!urlResp.ok || !urlJson.ok || !urlJson.authUrl) {
      try {
        popup.close();
      } catch {
        // Ignore
      }
      return {
        ok: false,
        error: urlJson.error || "Could not start Google Calendar authorization.",
      };
    }

    popup.location.href = urlJson.authUrl;

    return await new Promise<GoogleCalendarAuthResult>((resolve) => {
      let settled = false;
      let closeCheckTimer: number | undefined;
      let closeGraceTimer: number | undefined;
      let timeoutTimer: number | undefined;

      const cleanup = () => {
        window.removeEventListener("message", onMessage);
        if (closeCheckTimer !== undefined) window.clearInterval(closeCheckTimer);
        if (closeGraceTimer !== undefined) window.clearTimeout(closeGraceTimer);
        if (timeoutTimer !== undefined) window.clearTimeout(timeoutTimer);
      };

      const finish = (res: GoogleCalendarAuthResult) => {
        if (settled) return;
        settled = true;
        cleanup();
        resolve(res);
      };

      const onMessage = (event: MessageEvent) => {
        if (event.origin !== origin) return;
        const msg = event.data as
          | {
              type?: unknown;
              ok?: unknown;
              accessToken?: unknown;
              expiresIn?: unknown;
              email?: unknown;
              encryptedRefreshToken?: unknown;
              error?: unknown;
            }
          | null;
        if (!msg || msg.type !== "unisphere-gcal-oauth-result") return;

        if (!msg.ok || typeof msg.accessToken !== "string" || !msg.accessToken) {
          finish({
            ok: false,
            error:
              typeof msg.error === "string" && msg.error
                ? msg.error
                : "Google Calendar authorization failed.",
          });
          return;
        }

        const email =
          typeof msg.email === "string" && msg.email.trim()
            ? msg.email.trim()
            : undefined;
        const expiresIn =
          typeof msg.expiresIn === "number" && Number.isFinite(msg.expiresIn)
            ? msg.expiresIn
            : undefined;
        const encryptedRefreshToken =
          typeof msg.encryptedRefreshToken === "string" &&
          msg.encryptedRefreshToken.trim()
            ? msg.encryptedRefreshToken.trim()
            : undefined;

        storeGoogleCalendarToken(msg.accessToken, email, params.uid, expiresIn);
        finish({
          ok: true,
          accessToken: msg.accessToken,
          email,
          expiresIn,
          encryptedRefreshToken,
          persistent: Boolean(encryptedRefreshToken),
        });
      };

      window.addEventListener("message", onMessage);

      closeCheckTimer = window.setInterval(() => {
        if (popup.closed && closeGraceTimer === undefined) {
          closeGraceTimer = window.setTimeout(() => {
            finish({
              ok: false,
              error: "Google sign-in popup was closed before completing.",
            });
          }, 250);
        }
      }, 250);

      timeoutTimer = window.setTimeout(() => {
        try {
          if (!popup.closed) popup.close();
        } catch {
          // Ignore
        }
        finish({
          ok: false,
          error: "Google sign-in timed out. Please try again.",
        });
      }, 5 * 60 * 1000);
    });
  } catch (err: unknown) {
    try {
      if (!popup.closed) popup.close();
    } catch {
      // Ignore
    }
    return {
      ok: false,
      error:
        err instanceof Error ? err.message : "Could not authorize Google Calendar.",
    };
  }
}

const inFlightRefreshByUid = new Map<string, Promise<RefreshGoogleTokenResult>>();

export async function refreshGoogleCalendarAccessToken(params: {
  uid?: string;
  encryptedRefreshToken: string;
  authHeaders: Record<string, string>;
  email?: string;
  fetchImpl?: typeof fetch;
}): Promise<RefreshGoogleTokenResult> {
  const key = (params.uid || "").trim() || "__anon__";
  const existing = inFlightRefreshByUid.get(key);
  if (existing) {
    return existing;
  }

  const fetchImpl = params.fetchImpl ?? fetch;
  const run = (async (): Promise<RefreshGoogleTokenResult> => {
    try {
      const resp = await fetchImpl("/api/calendar/google/oauth", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...params.authHeaders },
        body: JSON.stringify({
          action: "refresh",
          encryptedRefreshToken: params.encryptedRefreshToken,
        }),
      });
      const json = (await resp.json().catch(() => ({}))) as {
        ok?: boolean;
        accessToken?: unknown;
        expiresIn?: unknown;
        encryptedRefreshToken?: unknown;
        revoked?: unknown;
        error?: unknown;
      };

      if (resp.ok && json.ok && typeof json.accessToken === "string" && json.accessToken) {
        const expiresIn =
          typeof json.expiresIn === "number" && Number.isFinite(json.expiresIn)
            ? json.expiresIn
            : undefined;
        const rotatedEnc =
          typeof json.encryptedRefreshToken === "string" &&
          json.encryptedRefreshToken.trim()
            ? json.encryptedRefreshToken.trim()
            : undefined;
        storeGoogleCalendarToken(json.accessToken, params.email, params.uid, expiresIn);
        return {
          ok: true,
          accessToken: json.accessToken,
          expiresIn,
          ...(rotatedEnc ? { encryptedRefreshToken: rotatedEnc } : {}),
        };
      }

      const errMsg =
        typeof json.error === "string" && json.error
          ? json.error
          : "Could not refresh Google Calendar session.";
      const isRevoked =
        json.revoked === true || resp.status === 401 || resp.status === 400;
      if (isRevoked) {
        clearCachedGoogleCalendarToken();
        return { ok: false, revoked: true, error: errMsg };
      }
      return { ok: false, revoked: false, transientError: true, error: errMsg };
    } catch (err: unknown) {
      return {
        ok: false,
        revoked: false,
        transientError: true,
        error:
          err instanceof Error
            ? err.message
            : "Network error refreshing Google Calendar session.",
      };
    }
  })().finally(() => {
    if (inFlightRefreshByUid.get(key) === run) {
      inFlightRefreshByUid.delete(key);
    }
  });

  inFlightRefreshByUid.set(key, run);
  return run;
}

export async function revokeGoogleCalendarRefreshToken(params: {
  encryptedRefreshToken: string;
  authHeaders: Record<string, string>;
  fetchImpl?: typeof fetch;
}): Promise<void> {
  if (!params.encryptedRefreshToken) return;
  const fetchImpl = params.fetchImpl ?? fetch;
  try {
    await fetchImpl("/api/calendar/google/oauth", {
      method: "POST",
      headers: { "Content-Type": "application/json", ...params.authHeaders },
      body: JSON.stringify({
        action: "revoke",
        encryptedRefreshToken: params.encryptedRefreshToken,
      }),
    });
  } catch {
    // Best-effort revocation only
  }
}

export function consumePendingGoogleOAuthRedirectResult(
  uid?: string
): GoogleCalendarAuthResult | null {
  if (typeof window === "undefined") return null;
  let raw: string | null = null;
  try {
    raw = window.sessionStorage.getItem(PENDING_OAUTH_STORAGE_KEY);
    if (raw) {
      window.sessionStorage.removeItem(PENDING_OAUTH_STORAGE_KEY);
    }
  } catch {
    return null;
  }
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as {
      ok?: unknown;
      accessToken?: unknown;
      expiresIn?: unknown;
      email?: unknown;
      encryptedRefreshToken?: unknown;
      error?: unknown;
    };
    if (!parsed || !parsed.ok || typeof parsed.accessToken !== "string" || !parsed.accessToken) {
      return null;
    }
    const email =
      typeof parsed.email === "string" && parsed.email.trim()
        ? parsed.email.trim()
        : undefined;
    const expiresIn =
      typeof parsed.expiresIn === "number" && Number.isFinite(parsed.expiresIn)
        ? parsed.expiresIn
        : undefined;
    const encryptedRefreshToken =
      typeof parsed.encryptedRefreshToken === "string" &&
      parsed.encryptedRefreshToken.trim()
        ? parsed.encryptedRefreshToken.trim()
        : undefined;

    storeGoogleCalendarToken(parsed.accessToken, email, uid, expiresIn);
    return {
      ok: true,
      accessToken: parsed.accessToken,
      email,
      expiresIn,
      encryptedRefreshToken,
      persistent: Boolean(encryptedRefreshToken),
    };
  } catch {
    return null;
  }
}

export async function connectGoogleCalendarPopup(
  expectedUidOrUser?: string | User | null,
  options?: ConnectGooglePopupOptions
): Promise<GoogleCalendarAuthResult> {
  const expectedUid =
    typeof expectedUidOrUser === "string" ? expectedUidOrUser : expectedUidOrUser?.uid;
  if (
    typeof window !== "undefined" &&
    (options?.authHeaders?.Authorization || options?.getAuthHeaders)
  ) {
    const offlineRes = await connectGoogleCalendarOfflinePopup({
      uid: expectedUid,
      authHeaders: options.authHeaders,
      getAuthHeaders: options.getAuthHeaders,
    });
    if (!offlineRes.fallbackToFirebase) {
      return offlineRes;
    }
  }
  return authorizeGoogleCalendarWithDeps(DEFAULT_CALENDAR_AUTH_DEPS, expectedUid);
}

async function gcalFetch(
  path: string,
  accessToken: string,
  init: RequestInit = {},
  fetchImpl: typeof fetch = fetch
): Promise<Response> {
  return fetchImpl(`https://www.googleapis.com/calendar/v3${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json",
      ...(init.headers || {}),
    },
  });
}

export async function ensureUniSphereGoogleCalendar(
  accessToken: string,
  knownCalendarId?: string
): Promise<{ ok: boolean; calendarId?: string; tokenExpired?: boolean; error?: string }> {
  if (knownCalendarId) {
    const check = await gcalFetch(
      `/calendars/${encodeURIComponent(knownCalendarId)}`,
      accessToken
    );
    if (check.ok) {
      return { ok: true, calendarId: knownCalendarId };
    }
    if (check.status === 401) {
      clearCachedGoogleCalendarToken();
      return { ok: false, tokenExpired: true, error: "Google Calendar session expired." };
    }
  }

  const listResp = await gcalFetch("/users/me/calendarList?minAccessRole=writer", accessToken);
  if (listResp.status === 401) {
    clearCachedGoogleCalendarToken();
    return { ok: false, tokenExpired: true, error: "Google Calendar session expired." };
  }
  if (!listResp.ok) {
    return { ok: false, error: "Could not list Google Calendars." };
  }

  const listJson = (await listResp.json()) as {
    items?: Array<{ id?: string; summary?: string }>;
  };
  const existing = (listJson.items || []).find(
    (item) => item.summary?.trim().toLowerCase() === "unisphere"
  );
  if (existing?.id) {
    return { ok: true, calendarId: existing.id };
  }

  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
  const createResp = await gcalFetch("/calendars", accessToken, {
    method: "POST",
    body: JSON.stringify({
      summary: "UniSphere",
      description: "Classes, exams, and study sessions synced from UniSphere",
      timeZone: tz,
    }),
  });
  if (!createResp.ok) {
    return { ok: false, error: "Could not create UniSphere calendar in Google Calendar." };
  }
  const created = (await createResp.json()) as { id?: string };
  return { ok: Boolean(created.id), calendarId: created.id };
}

export async function fetchGoogleInboundEvents(params: {
  accessToken: string;
  excludeCalendarId?: string;
  timeMinIso: string;
  timeMaxIso: string;
}): Promise<{ ok: boolean; events: UnifiedCalendarEvent[]; tokenExpired?: boolean; error?: string }> {
  const { accessToken, excludeCalendarId, timeMinIso, timeMaxIso } = params;
  const listResp = await gcalFetch("/users/me/calendarList", accessToken);
  if (listResp.status === 401) {
    clearCachedGoogleCalendarToken();
    return { ok: false, events: [], tokenExpired: true, error: "Google session expired." };
  }
  if (!listResp.ok) {
    return { ok: false, events: [], error: "Could not read Google Calendar list." };
  }

  const listJson = (await listResp.json()) as {
    items?: Array<{ id?: string; summary?: string; selected?: boolean; primary?: boolean }>;
  };

  const targetCalendars = (listJson.items || [])
    .filter(
      (c) =>
        c.id &&
        c.id !== excludeCalendarId &&
        c.summary?.trim().toLowerCase() !== "unisphere" &&
        (c.primary || c.selected)
    )
    .slice(0, 6);

  const timeMin = encodeURIComponent(`${timeMinIso}T00:00:00Z`);
  const timeMax = encodeURIComponent(`${timeMaxIso}T23:59:59Z`);
  const out: UnifiedCalendarEvent[] = [];

  for (const cal of targetCalendars) {
    const calId = cal.id!;
    const resp = await gcalFetch(
      `/calendars/${encodeURIComponent(calId)}/events?singleEvents=true&orderBy=startTime&maxResults=250&timeMin=${timeMin}&timeMax=${timeMax}`,
      accessToken
    );
    if (!resp.ok) continue;
    const json = (await resp.json()) as {
      items?: Array<{
        id?: string;
        iCalUID?: string;
        status?: string;
        summary?: string;
        location?: string;
        htmlLink?: string;
        start?: { date?: string; dateTime?: string };
        end?: { date?: string; dateTime?: string };
      }>;
    };

    for (const item of json.items || []) {
      if (item.status === "cancelled") continue;
      const startDateOnly = item.start?.date;
      const startDt = item.start?.dateTime;
      if (!startDateOnly && !startDt) continue;

      let date = startDateOnly || "";
      let startTime: string | undefined;
      let endTime: string | undefined;
      let allDay = Boolean(startDateOnly);

      if (startDt) {
        const d = new Date(startDt);
        if (Number.isNaN(d.getTime())) continue;
        date = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(
          d.getDate()
        ).padStart(2, "0")}`;
        startTime = `${String(d.getHours()).padStart(2, "0")}:${String(
          d.getMinutes()
        ).padStart(2, "0")}`;
        if (item.end?.dateTime) {
          const ed = new Date(item.end.dateTime);
          if (!Number.isNaN(ed.getTime())) {
            endTime = `${String(ed.getHours()).padStart(2, "0")}:${String(
              ed.getMinutes()
            ).padStart(2, "0")}`;
          }
        }
        allDay = false;
      }

      out.push({
        id: `google-${calId}-${item.id || date}`,
        externalId: item.id,
        ...(item.iCalUID ? { iCalUid: item.iCalUID } : {}),
        source: "google",
        title: item.summary || "(Busy)",
        date,
        startTime,
        endTime,
        allDay,
        colorHue: 215,
        location: item.location,
        url: (item.htmlLink ? sanitizeResourceUrl(item.htmlLink) : null) || undefined,
        providerLabel: cal.primary ? "Google" : cal.summary || "Google",
      });
    }
  }

  return { ok: true, events: out };
}

function nextIsoForWeekday(weekdayKey: string, startIso?: string): string {
  const base = startIso && /^\d{4}-\d{2}-\d{2}$/.test(startIso)
    ? new Date(`${startIso}T00:00:00Z`)
    : new Date();
  const target = JS_WEEKDAY_FROM_KEY[weekdayKey] ?? 1;
  const diff = (target - base.getUTCDay() + 7) % 7;
  base.setUTCDate(base.getUTCDate() + diff);
  return base.toISOString().slice(0, 10);
}

function addMinutes(hhmm: string, mins: number): string {
  const [hh, mm] = hhmm.split(":").map(Number);
  const total = ((hh || 0) * 60 + (mm || 0) + Math.max(1, mins)) % (24 * 60);
  return `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
}

export interface SyncUniSphereToGoogleParams {
  accessToken: string;
  calendarId: string;
  courses: readonly Course[];
  exams: readonly Exam[];
  sessions: readonly StudySession[];
  preferences: Pick<
    UserPreferences,
    "calendarSyncClasses" | "calendarSyncExams" | "calendarSyncSessions"
  >;
  fetchImpl?: typeof fetch;
}

export interface SyncUniSphereToGoogleResult {
  ok: boolean;
  upserted: number;
  deleted: number;
  tokenExpired?: boolean;
}

interface ExistingGCalEvent {
  id?: string;
  status?: string;
  summary?: string;
  location?: string;
  description?: string;
  start?: { date?: string; dateTime?: string; timeZone?: string };
  end?: { date?: string; dateTime?: string; timeZone?: string };
  recurrence?: string[];
  extendedProperties?: { private?: { unisphereId?: string } };
}

interface DesiredGCalEntry {
  body: Record<string, unknown>;
  hasExplicitTermStart: boolean;
  termEndDate?: string;
  anchorDate?: string;
  slotStartTime?: string;
  slotEndTime?: string;
  timeZone?: string;
}

function normalizeOptionalText(val: unknown): string {
  return typeof val === "string" ? val.trim() : "";
}

function normalizeRrule(rrule: string): string {
  const trimmed = rrule.trim();
  if (!trimmed) return "";
  const withoutPrefix = trimmed.replace(/^RRULE:/i, "");
  const parts = withoutPrefix
    .split(";")
    .map((p) => p.trim().toUpperCase())
    .filter(Boolean)
    .sort();
  return parts.length > 0 ? `RRULE:${parts.join(";")}` : "";
}

function extractDateAndHHMM(dt?: { date?: string; dateTime?: string }): {
  date: string;
  time: string;
} {
  if (dt && typeof dt.dateTime === "string") {
    const m = /^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2})/.exec(dt.dateTime.trim());
    if (m) return { date: m[1], time: m[2] };
  }
  if (dt && typeof dt.date === "string") {
    return { date: dt.date.trim(), time: "" };
  }
  return { date: "", time: "" };
}

function buildGCalContentSignature(ev: {
  summary?: unknown;
  start?: { date?: string; dateTime?: string };
  end?: { date?: string; dateTime?: string };
  recurrence?: unknown;
}): string {
  const s = extractDateAndHHMM(ev.start);
  const e = extractDateAndHHMM(ev.end);
  const rawRrule =
    Array.isArray(ev.recurrence) && typeof ev.recurrence[0] === "string"
      ? ev.recurrence[0]
      : "";
  const rrule = normalizeRrule(rawRrule);
  const datePart = rrule ? "" : s.date;
  return JSON.stringify([
    normalizeOptionalText(ev.summary),
    datePart,
    s.time,
    e.time,
    rrule,
  ]);
}

function doesExistingMatchDesired(
  existing: ExistingGCalEvent,
  desiredBody: Record<string, unknown>,
  key: string,
  hasExplicitTermStart: boolean
): boolean {
  if (existing.extendedProperties?.private?.unisphereId !== key) {
    return false;
  }
  if (
    normalizeOptionalText(existing.summary) !==
      normalizeOptionalText(desiredBody.summary) ||
    normalizeOptionalText(existing.location) !==
      normalizeOptionalText(desiredBody.location) ||
    normalizeOptionalText(existing.description) !==
      normalizeOptionalText(desiredBody.description)
  ) {
    return false;
  }
  const existingRrule = normalizeRrule(
    Array.isArray(existing.recurrence) && typeof existing.recurrence[0] === "string"
      ? existing.recurrence[0]
      : ""
  );
  const desiredRrule = normalizeRrule(
    Array.isArray(desiredBody.recurrence) &&
      typeof desiredBody.recurrence[0] === "string"
      ? desiredBody.recurrence[0]
      : ""
  );
  if (existingRrule !== desiredRrule) {
    return false;
  }

  const existingStart = extractDateAndHHMM(existing.start);
  const desiredStart = extractDateAndHHMM(
    desiredBody.start as { date?: string; dateTime?: string } | undefined
  );
  const existingEnd = extractDateAndHHMM(existing.end);
  const desiredEnd = extractDateAndHHMM(
    desiredBody.end as { date?: string; dateTime?: string } | undefined
  );
  if (existingStart.time !== desiredStart.time || existingEnd.time !== desiredEnd.time) {
    return false;
  }
  if (!desiredRrule || hasExplicitTermStart) {
    return existingStart.date === desiredStart.date;
  }
  return true;
}

const inFlightSyncByCalendarId = new Map<string, Promise<SyncUniSphereToGoogleResult>>();
const pendingSyncByCalendarId = new Map<
  string,
  {
    params: SyncUniSphereToGoogleParams;
    waiters: Array<{
      resolve: (res: SyncUniSphereToGoogleResult) => void;
      reject: (err: unknown) => void;
    }>;
  }
>();

async function syncUniSphereToGoogleCalendarCore(
  params: SyncUniSphereToGoogleParams
): Promise<SyncUniSphereToGoogleResult> {
  const {
    accessToken,
    calendarId,
    courses,
    exams,
    sessions,
    preferences,
    fetchImpl = fetch,
  } = params;
  const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";

  const desired = new Map<string, DesiredGCalEntry>();
  const courseById = new Map(courses.map((c) => [c.id, c]));

  if (preferences.calendarSyncClasses) {
    for (const c of courses) {
      if (c.status !== "active" || c.syncToCalendar === false) continue;
      for (const slot of c.scheduleSlots || []) {
        const byDay = GCAL_BYDAY[slot.day];
        if (!byDay) continue;
        const anchorDate = nextIsoForWeekday(slot.day, c.termStartDate);
        const key = `class:${c.id}:${slot.day}`;
        const rrule = c.termEndDate
          ? `RRULE:FREQ=WEEKLY;BYDAY=${byDay};UNTIL=${c.termEndDate.replace(/-/g, "")}T235959Z`
          : `RRULE:FREQ=WEEKLY;BYDAY=${byDay}`;
        desired.set(key, {
          hasExplicitTermStart: Boolean(
            c.termStartDate && /^\d{4}-\d{2}-\d{2}$/.test(c.termStartDate)
          ),
          ...(c.termEndDate ? { termEndDate: c.termEndDate } : {}),
          anchorDate,
          slotStartTime: slot.startTime,
          slotEndTime: slot.endTime,
          timeZone,
          body: {
            summary: c.code ? `${c.code} · ${c.name}` : c.name,
            location: c.instructor ? `Prof. ${c.instructor}` : undefined,
            description: c.url ? `Course page: ${c.url}` : "Synced from UniSphere",
            start: { dateTime: `${anchorDate}T${slot.startTime}:00`, timeZone },
            end: { dateTime: `${anchorDate}T${slot.endTime}:00`, timeZone },
            recurrence: [rrule],
            extendedProperties: { private: { unisphereId: key } },
          },
        });
      }
    }
  }

  if (preferences.calendarSyncExams) {
    for (const ex of exams) {
      if (ex.syncToCalendar === false) continue;
      const c = courseById.get(ex.courseId);
      const prefix = c?.code ? `${c.code}: ` : "";
      if (isSplitEsoneroExam(ex) && ex.examParts) {
        ex.examParts.forEach((p, idx) => {
          if (!p.date) return;
          const start = p.time || ex.time || "09:00";
          const key = `exam:${ex.id}:p${idx}`;
          desired.set(key, {
            hasExplicitTermStart: true,
            body: {
              summary: `${prefix}${ex.title} (${p.label || `Part ${idx + 1}`})`,
              location: p.room || ex.room || undefined,
              start: { dateTime: `${p.date}T${start}:00`, timeZone },
              end: { dateTime: `${p.date}T${addMinutes(start, 120)}:00`, timeZone },
              extendedProperties: { private: { unisphereId: key } },
            },
          });
        });
      } else if (ex.date) {
        const start = ex.time || "09:00";
        const key = `exam:${ex.id}`;
        desired.set(key, {
          hasExplicitTermStart: true,
          body: {
            summary: `${prefix}${ex.title}`,
            location: ex.room || undefined,
            start: { dateTime: `${ex.date}T${start}:00`, timeZone },
            end: { dateTime: `${ex.date}T${addMinutes(start, 120)}:00`, timeZone },
            extendedProperties: { private: { unisphereId: key } },
          },
        });
      }
    }
  }

  if (preferences.calendarSyncSessions) {
    for (const s of sessions.slice(-60)) {
      if (s.syncToCalendar === false || !s.date) continue;
      const c = courseById.get(s.courseId);
      const start = s.startTime || "14:00";
      const key = `session:${s.id}`;
      desired.set(key, {
        hasExplicitTermStart: true,
        body: {
          summary: c?.code ? `${c.code}: ${s.topic}` : s.topic || "Study session",
          start: { dateTime: `${s.date}T${start}:00`, timeZone },
          end: { dateTime: `${s.date}T${addMinutes(start, s.durationMinutes || 45)}:00`, timeZone },
          extendedProperties: { private: { unisphereId: key } },
        },
      });
    }
  }

  const allItems: ExistingGCalEvent[] = [];
  let pageToken: string | undefined;
  for (let page = 0; page < 20; page++) {
    const qs = new URLSearchParams({
      singleEvents: "false",
      showDeleted: "false",
      maxResults: "2500",
    });
    if (pageToken) qs.set("pageToken", pageToken);

    const listResp = await gcalFetch(
      `/calendars/${encodeURIComponent(calendarId)}/events?${qs.toString()}`,
      accessToken,
      {},
      fetchImpl
    );
    if (listResp.status === 401) {
      clearCachedGoogleCalendarToken();
      return { ok: false, upserted: 0, deleted: 0, tokenExpired: true };
    }
    if (!listResp.ok) {
      return { ok: false, upserted: 0, deleted: 0 };
    }

    const existingJson = (await listResp.json()) as {
      items?: ExistingGCalEvent[];
      nextPageToken?: string;
    };
    if (Array.isArray(existingJson.items)) {
      allItems.push(...existingJson.items);
    }
    pageToken = existingJson.nextPageToken;
    if (!pageToken) break;
  }

  const existingByKey = new Map<string, ExistingGCalEvent[]>();
  const untaggedBySig = new Map<string, ExistingGCalEvent[]>();

  for (const item of allItems) {
    if (!item?.id || item.status === "cancelled") continue;
    const uKey = item.extendedProperties?.private?.unisphereId;
    if (uKey) {
      const list = existingByKey.get(uKey) || [];
      list.push(item);
      existingByKey.set(uKey, list);
    } else {
      const sig = buildGCalContentSignature(item);
      const list = untaggedBySig.get(sig) || [];
      list.push(item);
      untaggedBySig.set(sig, list);
    }
  }

  let upserted = 0;
  let deleted = 0;
  const idsToDelete: string[] = [];

  for (const [key, entry] of desired.entries()) {
    const { body, hasExplicitTermStart, termEndDate, anchorDate, slotStartTime, slotEndTime } = entry;
    const sig = buildGCalContentSignature(body);
    const taggedMatches = existingByKey.get(key) || [];
    const untaggedMatches = untaggedBySig.get(sig) || [];

    if (taggedMatches.length > 0) {
      const keeper = taggedMatches[0];
      for (const extra of taggedMatches.slice(1)) {
        if (extra.id) idsToDelete.push(extra.id);
      }
      if (untaggedMatches.length > 0) {
        for (const extra of untaggedMatches) {
          if (extra.id) idsToDelete.push(extra.id);
        }
        untaggedBySig.delete(sig);
      }

      const keeperStart = extractDateAndHHMM(keeper.start);
      const effectiveStartDate =
        !hasExplicitTermStart && /^\d{4}-\d{2}-\d{2}$/.test(keeperStart.date)
          ? keeperStart.date
          : anchorDate;

      if (termEndDate && effectiveStartDate && effectiveStartDate > termEndDate) {
        if (keeper.id) idsToDelete.push(keeper.id);
        continue;
      }

      if (
        keeper.id &&
        !doesExistingMatchDesired(keeper, body, key, hasExplicitTermStart)
      ) {
        const patchBody =
          !hasExplicitTermStart &&
          effectiveStartDate &&
          slotStartTime &&
          slotEndTime &&
          entry.timeZone
            ? {
                ...body,
                start: {
                  dateTime: `${effectiveStartDate}T${slotStartTime}:00`,
                  timeZone: entry.timeZone,
                },
                end: {
                  dateTime: `${effectiveStartDate}T${slotEndTime}:00`,
                  timeZone: entry.timeZone,
                },
              }
            : body;

        const patchResp = await gcalFetch(
          `/calendars/${encodeURIComponent(calendarId)}/events/${encodeURIComponent(
            keeper.id
          )}`,
          accessToken,
          { method: "PATCH", body: JSON.stringify(patchBody) },
          fetchImpl
        );
        if (patchResp.status === 401) {
          clearCachedGoogleCalendarToken();
          return { ok: false, upserted, deleted, tokenExpired: true };
        }
        if (patchResp.ok) upserted++;
      }
    } else if (termEndDate && anchorDate && anchorDate > termEndDate) {
      if (untaggedMatches.length > 0) {
        for (const extra of untaggedMatches) {
          if (extra.id) idsToDelete.push(extra.id);
        }
        untaggedBySig.delete(sig);
      }
    } else if (untaggedMatches.length > 0) {
      const keeper = untaggedMatches[0];
      for (const extra of untaggedMatches.slice(1)) {
        if (extra.id) idsToDelete.push(extra.id);
      }
      untaggedBySig.delete(sig);

      if (keeper.id) {
        const patchResp = await gcalFetch(
          `/calendars/${encodeURIComponent(calendarId)}/events/${encodeURIComponent(
            keeper.id
          )}`,
          accessToken,
          { method: "PATCH", body: JSON.stringify(body) },
          fetchImpl
        );
        if (patchResp.status === 401) {
          clearCachedGoogleCalendarToken();
          return { ok: false, upserted, deleted, tokenExpired: true };
        }
        if (patchResp.ok) upserted++;
      }
    } else {
      const insertResp = await gcalFetch(
        `/calendars/${encodeURIComponent(calendarId)}/events`,
        accessToken,
        { method: "POST", body: JSON.stringify(body) },
        fetchImpl
      );
      if (insertResp.status === 401) {
        clearCachedGoogleCalendarToken();
        return { ok: false, upserted, deleted, tokenExpired: true };
      }
      if (insertResp.ok) upserted++;
    }
  }

  for (const [key, items] of existingByKey.entries()) {
    if (!desired.has(key)) {
      for (const item of items) {
        if (item.id) idsToDelete.push(item.id);
      }
    }
  }

  const uniqueDeleteIds = Array.from(new Set(idsToDelete));
  for (const eventId of uniqueDeleteIds) {
    const delResp = await gcalFetch(
      `/calendars/${encodeURIComponent(calendarId)}/events/${encodeURIComponent(eventId)}`,
      accessToken,
      { method: "DELETE" },
      fetchImpl
    );
    if (delResp.status === 401) {
      clearCachedGoogleCalendarToken();
      return { ok: false, upserted, deleted, tokenExpired: true };
    }
    if (delResp.ok || delResp.status === 404 || delResp.status === 410) {
      deleted++;
    }
  }

  return { ok: true, upserted, deleted };
}

export async function syncUniSphereToGoogleCalendar(
  params: SyncUniSphereToGoogleParams
): Promise<SyncUniSphereToGoogleResult> {
  const calendarId = params.calendarId;
  if (!calendarId) {
    return { ok: false, upserted: 0, deleted: 0 };
  }

  if (inFlightSyncByCalendarId.has(calendarId)) {
    return new Promise<SyncUniSphereToGoogleResult>((resolve, reject) => {
      const existing = pendingSyncByCalendarId.get(calendarId);
      if (existing) {
        existing.params = params;
        existing.waiters.push({ resolve, reject });
      } else {
        pendingSyncByCalendarId.set(calendarId, {
          params,
          waiters: [{ resolve, reject }],
        });
      }
    });
  }

  const run = (async (): Promise<SyncUniSphereToGoogleResult> => {
    let latestResult = await syncUniSphereToGoogleCalendarCore(params);
    while (pendingSyncByCalendarId.has(calendarId)) {
      const next = pendingSyncByCalendarId.get(calendarId)!;
      pendingSyncByCalendarId.delete(calendarId);
      try {
        latestResult = await syncUniSphereToGoogleCalendarCore(next.params);
        for (const w of next.waiters) w.resolve(latestResult);
      } catch (err) {
        for (const w of next.waiters) w.reject(err);
        throw err;
      }
    }
    return latestResult;
  })().finally(() => {
    if (inFlightSyncByCalendarId.get(calendarId) === run) {
      inFlightSyncByCalendarId.delete(calendarId);
    }
  });

  inFlightSyncByCalendarId.set(calendarId, run);
  return run;
}
