import { afterEach, beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { registerHooks } from "node:module";
import { fileURLToPath } from "node:url";
import {
  decryptGoogleRefreshToken,
  encryptGoogleRefreshToken,
  isAllowedOAuthOrigin,
  isGoogleOfflineOAuthConfigured,
  signOAuthState,
  verifyOAuthState,
} from "../../api/_lib/googleOAuthCrypto.ts";
import {
  getCachedGoogleCalendarToken,
  refreshGoogleCalendarAccessToken,
} from "../lib/googleCalendarService.ts";

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (
      specifier.endsWith(".js") &&
      context.parentURL &&
      context.parentURL.includes("/api/")
    ) {
      const tsSpecifier = specifier.replace(/\.js$/, ".ts");
      try {
        const candidateUrl = new URL(tsSpecifier, context.parentURL);
        if (fs.existsSync(fileURLToPath(candidateUrl))) {
          return nextResolve(tsSpecifier, context);
        }
      } catch {
        // Fall through to default resolution
      }
    }
    return nextResolve(specifier, context);
  },
});

const { handleGoogleCalendarOAuthRequest } = await import(
  "../../api/calendar/google/oauth.ts"
);
const { handleGoogleCalendarCallbackRequest } = await import(
  "../../api/calendar/google/callback.ts"
);

const TEST_ENV = {
  GOOGLE_OAUTH_CLIENT_ID: "test-client-id.apps.googleusercontent.com",
  GOOGLE_OAUTH_CLIENT_SECRET: "test-client-secret-value-12345",
  VITE_FIREBASE_PROJECT_ID: "unisphere-test-proj",
};

function createMockResponse() {
  const headers = new Map();
  let statusCode = 200;
  let jsonBody;
  let textBody;
  const res = {
    status(code) {
      statusCode = code;
      return res;
    },
    setHeader(name, value) {
      headers.set(name.toLowerCase(), String(value));
    },
    json(payload) {
      jsonBody = payload;
    },
    send(body) {
      textBody = body;
    },
    get statusCode() {
      return statusCode;
    },
    get headers() {
      return headers;
    },
    get jsonBody() {
      return jsonBody;
    },
    get textBody() {
      return textBody;
    },
  };
  return res;
}

describe("Google Calendar offline OAuth & silent token refresh", () => {
  const originalWindow = globalThis.window;

  beforeEach(() => {
    const local = new Map();
    const session = new Map();
    const makeStorage = (map) => ({
      getItem(k) {
        return map.has(k) ? map.get(k) : null;
      },
      setItem(k, v) {
        map.set(k, String(v));
      },
      removeItem(k) {
        map.delete(k);
      },
    });
    globalThis.window = {
      localStorage: makeStorage(local),
      sessionStorage: makeStorage(session),
    };
  });

  afterEach(() => {
    if (originalWindow === undefined) {
      delete globalThis.window;
    } else {
      globalThis.window = originalWindow;
    }
  });

  it("encrypts and decrypts refresh tokens bound to the owning UID", () => {
    assert.equal(isGoogleOfflineOAuthConfigured(TEST_ENV), true);
    assert.equal(isGoogleOfflineOAuthConfigured({}), false);

    const enc = encryptGoogleRefreshToken("1//0gRefreshSecretToken", "uid-alice", TEST_ENV);
    assert.ok(enc.startsWith("v1."));
    assert.equal(decryptGoogleRefreshToken(enc, "uid-alice", TEST_ENV), "1//0gRefreshSecretToken");

    // Different UID must fail AAD check
    assert.throws(() => decryptGoogleRefreshToken(enc, "uid-bob", TEST_ENV));

    // Tampered ciphertext must fail GCM auth tag
    const parts = enc.split(".");
    const flippedChar = parts[3][0] === "A" ? "B" : "A";
    parts[3] = flippedChar + parts[3].slice(1);
    assert.throws(() => decryptGoogleRefreshToken(parts.join("."), "uid-alice", TEST_ENV));
  });

  it("signs, verifies, and expires OAuth state tokens and validates allowed origins", () => {
    const state = signOAuthState(
      { uid: "uid-student", origin: "https://www.unispherelife.me", ttlMs: 60_000 },
      TEST_ENV
    );
    const verified = verifyOAuthState(state, TEST_ENV);
    assert.equal(verified?.uid, "uid-student");
    assert.equal(verified?.origin, "https://www.unispherelife.me");

    // Expired check
    assert.equal(verifyOAuthState(state, TEST_ENV, Date.now() + 120_000), null);
    // Tampered check
    assert.equal(verifyOAuthState(`${state}x`, TEST_ENV), null);

    assert.equal(isAllowedOAuthOrigin("https://www.unispherelife.me"), true);
    assert.equal(isAllowedOAuthOrigin("https://unispherelife.me"), true);
    assert.equal(isAllowedOAuthOrigin("http://localhost:3000"), true);
    assert.equal(isAllowedOAuthOrigin("http://127.0.0.1:5173"), true);
    assert.equal(
      isAllowedOAuthOrigin("https://preview-abc.vercel.app", "preview-abc.vercel.app"),
      true
    );
    assert.equal(isAllowedOAuthOrigin("https://evil.example.com"), false);
    assert.equal(isAllowedOAuthOrigin("http://www.unispherelife.me"), false);
    assert.equal(isAllowedOAuthOrigin("https://www.unispherelife.me/path"), false);
  });

  it("returns fallbackToFirebase when server offline OAuth env vars are not set", async () => {
    const res = createMockResponse();
    await handleGoogleCalendarOAuthRequest(
      {
        method: "POST",
        body: { action: "auth-url", origin: "https://www.unispherelife.me" },
      },
      res,
      {
        env: {},
        requireUser: async () => ({ ok: true, uid: "uid-1" }),
      }
    );
    assert.equal(res.statusCode, 200);
    assert.equal(res.jsonBody.fallbackToFirebase, true);
    assert.equal(res.jsonBody.configured, false);
  });

  it("builds offline consent authUrl and rejects untrusted origins", async () => {
    const badRes = createMockResponse();
    await handleGoogleCalendarOAuthRequest(
      {
        method: "POST",
        body: { action: "auth-url", origin: "https://attacker.evil" },
      },
      badRes,
      {
        env: TEST_ENV,
        requireUser: async () => ({ ok: true, uid: "uid-1" }),
      }
    );
    assert.equal(badRes.statusCode, 400);

    const okRes = createMockResponse();
    await handleGoogleCalendarOAuthRequest(
      {
        method: "POST",
        headers: { host: "www.unispherelife.me" },
        body: { action: "auth-url", origin: "https://www.unispherelife.me" },
      },
      okRes,
      {
        env: TEST_ENV,
        requireUser: async () => ({ ok: true, uid: "uid-1" }),
      }
    );
    assert.equal(okRes.statusCode, 200);
    assert.equal(okRes.jsonBody.ok, true);
    const parsed = new URL(okRes.jsonBody.authUrl);
    assert.equal(parsed.origin, "https://accounts.google.com");
    assert.equal(parsed.searchParams.get("access_type"), "offline");
    assert.equal(parsed.searchParams.get("prompt"), "select_account consent");
    assert.equal(
      parsed.searchParams.get("redirect_uri"),
      "https://www.unispherelife.me/api/calendar/google/callback"
    );
    const stateDecoded = verifyOAuthState(parsed.searchParams.get("state") || "", TEST_ENV);
    assert.equal(stateDecoded?.uid, "uid-1");
  });

  it("handles server refresh success, invalid_grant revocation, and transient errors", async () => {
    const enc = encryptGoogleRefreshToken("1//0gOriginalRT", "uid-1", TEST_ENV);

    const okRes = createMockResponse();
    await handleGoogleCalendarOAuthRequest(
      {
        method: "POST",
        body: { action: "refresh", encryptedRefreshToken: enc },
      },
      okRes,
      {
        env: TEST_ENV,
        requireUser: async () => ({ ok: true, uid: "uid-1" }),
        fetchImpl: async () =>
          new Response(
            JSON.stringify({
              access_token: "ya29.refreshed-token",
              expires_in: 3599,
              refresh_token: "1//0gRotatedRT",
            }),
            { status: 200 }
          ),
      }
    );
    assert.equal(okRes.statusCode, 200);
    assert.equal(okRes.jsonBody.ok, true);
    assert.equal(okRes.jsonBody.accessToken, "ya29.refreshed-token");
    assert.equal(
      decryptGoogleRefreshToken(okRes.jsonBody.encryptedRefreshToken, "uid-1", TEST_ENV),
      "1//0gRotatedRT"
    );

    const revokedRes = createMockResponse();
    await handleGoogleCalendarOAuthRequest(
      {
        method: "POST",
        body: { action: "refresh", encryptedRefreshToken: enc },
      },
      revokedRes,
      {
        env: TEST_ENV,
        requireUser: async () => ({ ok: true, uid: "uid-1" }),
        fetchImpl: async () =>
          new Response(JSON.stringify({ error: "invalid_grant" }), { status: 400 }),
      }
    );
    assert.equal(revokedRes.statusCode, 401);
    assert.equal(revokedRes.jsonBody.revoked, true);

    const transientRes = createMockResponse();
    await handleGoogleCalendarOAuthRequest(
      {
        method: "POST",
        body: { action: "refresh", encryptedRefreshToken: enc },
      },
      transientRes,
      {
        env: TEST_ENV,
        requireUser: async () => ({ ok: true, uid: "uid-1" }),
        fetchImpl: async () =>
          new Response(JSON.stringify({ error: "temporarily_unavailable" }), {
            status: 503,
          }),
      }
    );
    assert.equal(transientRes.statusCode, 502);
    assert.equal(transientRes.jsonBody.revoked, false);
  });

  it("exchanges callback authorization code and emits CSP-safe HTML with encrypted refresh token", async () => {
    const state = signOAuthState(
      { uid: "uid-cb", origin: "https://www.unispherelife.me" },
      TEST_ENV
    );
    const idPayload = Buffer.from(
      JSON.stringify({ email: "student@gmail.com" }),
      "utf8"
    ).toString("base64url");
    const fakeIdToken = `hdr.${idPayload}.sig`;

    const res = createMockResponse();
    await handleGoogleCalendarCallbackRequest(
      {
        method: "GET",
        headers: { host: "www.unispherelife.me" },
        query: { code: "4/auth-code-123", state },
      },
      res,
      {
        env: TEST_ENV,
        fetchImpl: async () =>
          new Response(
            JSON.stringify({
              access_token: "ya29.callback-access",
              expires_in: 3600,
              refresh_token: "1//0gCallbackRefresh",
              id_token: fakeIdToken,
            }),
            { status: 200 }
          ),
      }
    );

    assert.equal(res.statusCode, 200);
    assert.equal(res.headers.get("cache-control"), "no-store");
    assert.ok(res.textBody.includes('<script src="/gcal-callback.js"></script>'));
    const match = res.textBody.match(
      /<script type="application\/json" id="unisphere-gcal-oauth-payload">([^<]+)<\/script>/
    );
    assert.ok(match, "Expected JSON payload script tag");
    const embedded = JSON.parse(match[1]);
    assert.equal(embedded.targetOrigin, "https://www.unispherelife.me");
    assert.equal(embedded.payload.ok, true);
    assert.equal(embedded.payload.accessToken, "ya29.callback-access");
    assert.equal(embedded.payload.email, "student@gmail.com");
    assert.equal(
      decryptGoogleRefreshToken(embedded.payload.encryptedRefreshToken, "uid-cb", TEST_ENV),
      "1//0gCallbackRefresh"
    );
  });

  it("deduplicates concurrent client refreshes, caches tokens, and handles revocation vs transient failures", async () => {
    let fetchCalls = 0;
    const mockFetch = async () => {
      fetchCalls += 1;
      await new Promise((r) => setTimeout(r, 15));
      return new Response(
        JSON.stringify({
          ok: true,
          accessToken: "ya29.client-fresh",
          expiresIn: 3600,
          encryptedRefreshToken: "v1.rotated",
        }),
        { status: 200 }
      );
    };

    const [r1, r2] = await Promise.all([
      refreshGoogleCalendarAccessToken({
        uid: "uid-dedup",
        encryptedRefreshToken: "v1.enc",
        authHeaders: { Authorization: "Bearer fb-id" },
        email: "student@gmail.com",
        fetchImpl: mockFetch,
      }),
      refreshGoogleCalendarAccessToken({
        uid: "uid-dedup",
        encryptedRefreshToken: "v1.enc",
        authHeaders: { Authorization: "Bearer fb-id" },
        email: "student@gmail.com",
        fetchImpl: mockFetch,
      }),
    ]);

    assert.equal(fetchCalls, 1);
    assert.equal(r1.ok, true);
    assert.equal(r2.ok, true);
    assert.equal(getCachedGoogleCalendarToken("uid-dedup")?.accessToken, "ya29.client-fresh");

    // Transient 502 must NOT clear cached token or mark revoked
    const transient = await refreshGoogleCalendarAccessToken({
      uid: "uid-dedup",
      encryptedRefreshToken: "v1.enc",
      authHeaders: { Authorization: "Bearer fb-id" },
      fetchImpl: async () =>
        new Response(JSON.stringify({ ok: false, revoked: false, error: "Upstream 502" }), {
          status: 502,
        }),
    });
    assert.equal(transient.ok, false);
    assert.equal(transient.revoked, false);
    assert.equal(transient.transientError, true);
    assert.equal(getCachedGoogleCalendarToken("uid-dedup")?.accessToken, "ya29.client-fresh");

    // 401 revoked must clear cache and mark revoked
    const revoked = await refreshGoogleCalendarAccessToken({
      uid: "uid-dedup",
      encryptedRefreshToken: "v1.enc",
      authHeaders: { Authorization: "Bearer fb-id" },
      fetchImpl: async () =>
        new Response(JSON.stringify({ ok: false, revoked: true, error: "Revoked" }), {
          status: 401,
        }),
    });
    assert.equal(revoked.ok, false);
    assert.equal(revoked.revoked, true);
    assert.equal(getCachedGoogleCalendarToken("uid-dedup"), null);
  });
});
