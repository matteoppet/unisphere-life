import { afterEach, beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {
  authorizeGoogleCalendarWithDeps,
  getCachedGoogleCalendarToken,
  resolveKnownGoogleCalendarId,
} from "../lib/googleCalendarService.ts";

function createFakeProvider() {
  const scopes = [];
  let customParams = {};
  return {
    scopes,
    get customParams() {
      return customParams;
    },
    addScope(scope) {
      scopes.push(scope);
    },
    setCustomParameters(params) {
      customParams = { ...params };
    },
  };
}

describe("Google Calendar multi-account OAuth linking", () => {
  const originalWindow = globalThis.window;

  beforeEach(() => {
    const store = new Map();
    globalThis.window = {
      sessionStorage: {
        getItem(key) {
          return store.has(key) ? store.get(key) : null;
        },
        setItem(key, value) {
          store.set(key, String(value));
        },
        removeItem(key) {
          store.delete(key);
        },
      },
    };
  });

  afterEach(() => {
    if (originalWindow === undefined) {
      delete globalThis.window;
    } else {
      globalThis.window = originalWindow;
    }
  });

  it("authorizes any Google account with select_account consent and signs out the isolated auth instance", async () => {
    const fakeAuth = { name: "__unisphere_gcal_oauth__" };
    const provider = createFakeProvider();
    let signOutCalls = 0;

    const res = await authorizeGoogleCalendarWithDeps({
      getCalendarAuth: () => fakeAuth,
      createProvider: () => provider,
      signInWithPopup: async (authArg, providerArg) => {
        assert.equal(authArg, fakeAuth);
        assert.equal(providerArg, provider);
        return {
          user: { email: "personal.calendar@gmail.com" },
        };
      },
      signOut: async (authArg) => {
        assert.equal(authArg, fakeAuth);
        signOutCalls += 1;
      },
      credentialFromResult: () => ({ accessToken: "ya29.calendar-token-1" }),
      credentialFromError: () => null,
      getEmailFromResult: (result) => result.user?.email,
    });

    assert.equal(res.ok, true);
    assert.equal(res.accessToken, "ya29.calendar-token-1");
    assert.equal(res.email, "personal.calendar@gmail.com");
    assert.deepEqual(provider.scopes, [
      "https://www.googleapis.com/auth/calendar.app.created",
      "https://www.googleapis.com/auth/calendar.events.readonly",
      "https://www.googleapis.com/auth/calendar.calendarlist.readonly",
    ]);
    assert.deepEqual(provider.customParams, { prompt: "select_account consent" });
    assert.equal(signOutCalls, 1);

    const cached = getCachedGoogleCalendarToken();
    assert.equal(cached?.accessToken, "ya29.calendar-token-1");
    assert.equal(cached?.email, "personal.calendar@gmail.com");
  });

  it("recovers Google Calendar access token when auth/account-exists-with-different-credential is thrown", async () => {
    const fakeAuth = { name: "__unisphere_gcal_oauth__" };
    const provider = createFakeProvider();
    let signOutCalls = 0;

    const res = await authorizeGoogleCalendarWithDeps({
      getCalendarAuth: () => fakeAuth,
      createProvider: () => provider,
      signInWithPopup: async () => {
        const err = new Error("Account exists with different credential");
        err.code = "auth/account-exists-with-different-credential";
        err.customData = { email: "other.student@gmail.com" };
        throw err;
      },
      signOut: async () => {
        signOutCalls += 1;
      },
      credentialFromResult: () => null,
      credentialFromError: () => ({ accessToken: "ya29.recovered-token" }),
      getEmailFromResult: () => undefined,
    });

    assert.equal(res.ok, true);
    assert.equal(res.accessToken, "ya29.recovered-token");
    assert.equal(res.email, "other.student@gmail.com");
    assert.equal(signOutCalls, 1);

    const cached = getCachedGoogleCalendarToken();
    assert.equal(cached?.accessToken, "ya29.recovered-token");
    assert.equal(cached?.email, "other.student@gmail.com");
  });

  it("returns clear error messages for popup-closed-by-user and popup-blocked", async () => {
    const fakeAuth = { name: "__unisphere_gcal_oauth__" };

    const closedRes = await authorizeGoogleCalendarWithDeps({
      getCalendarAuth: () => fakeAuth,
      createProvider: createFakeProvider,
      signInWithPopup: async () => {
        const err = new Error("Popup closed");
        err.code = "auth/popup-closed-by-user";
        throw err;
      },
      signOut: async () => {},
      credentialFromResult: () => null,
      credentialFromError: () => null,
      getEmailFromResult: () => undefined,
    });
    assert.equal(closedRes.ok, false);
    assert.match(closedRes.error || "", /closed before completing/i);

    const blockedRes = await authorizeGoogleCalendarWithDeps({
      getCalendarAuth: () => fakeAuth,
      createProvider: createFakeProvider,
      signInWithPopup: async () => {
        const err = new Error("Popup blocked");
        err.code = "auth/popup-blocked";
        throw err;
      },
      signOut: async () => {},
      credentialFromResult: () => null,
      credentialFromError: () => null,
      getEmailFromResult: () => undefined,
    });
    assert.equal(blockedRes.ok, false);
    assert.match(blockedRes.error || "", /blocked the Google sign-in popup/i);
  });

  it("reuses previousCalendarId only when reconnecting the same Google email", () => {
    assert.equal(
      resolveKnownGoogleCalendarId("User@Gmail.com", "user@gmail.com", "cal-123"),
      "cal-123"
    );
    assert.equal(
      resolveKnownGoogleCalendarId("first@gmail.com", "second@gmail.com", "cal-123"),
      undefined
    );
    assert.equal(
      resolveKnownGoogleCalendarId(undefined, "second@gmail.com", "cal-123"),
      undefined
    );
    assert.equal(
      resolveKnownGoogleCalendarId("first@gmail.com", undefined, "cal-123"),
      undefined
    );
    assert.equal(
      resolveKnownGoogleCalendarId("first@gmail.com", "first@gmail.com", "  "),
      undefined
    );
  });

  it("does not bind Google Calendar auth to primary Firebase Auth linking or reauthentication", () => {
    const repoRoot = path.resolve(import.meta.dirname || ".", "../..");
    const src = fs.readFileSync(
      path.join(repoRoot, "src/lib/googleCalendarService.ts"),
      "utf8"
    );
    assert.equal(src.includes("reauthenticateWithPopup"), false);
    assert.equal(src.includes("linkWithPopup"), false);
    assert.equal(
      src.includes("Please select the same Google account linked to your UniSphere login."),
      false
    );
  });

  it("rejects cached Google Calendar token if bound to a different UID", async () => {
    const fakeAuth = { name: "__unisphere_gcal_oauth__" };
    const provider = createFakeProvider();

    const res = await authorizeGoogleCalendarWithDeps(
      {
        getCalendarAuth: () => fakeAuth,
        createProvider: () => provider,
        signInWithPopup: async () => ({ user: { email: "student@gmail.com" } }),
        signOut: async () => {},
        credentialFromResult: () => ({ accessToken: "ya29.uid-bound-token" }),
        credentialFromError: () => null,
        getEmailFromResult: (result) => result.user?.email,
      },
      "uid-alice"
    );

    assert.equal(res.ok, true);
    assert.equal(getCachedGoogleCalendarToken("uid-alice")?.accessToken, "ya29.uid-bound-token");
    assert.equal(getCachedGoogleCalendarToken("uid-bob"), null);
    // Once rejected for mismatch, token is cleared from browser storage
    assert.equal(getCachedGoogleCalendarToken("uid-alice"), null);
  });
});
