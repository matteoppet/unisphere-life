import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {
  extractClientIp,
  isProductionEnvironment,
  normalizeTurnstileAction,
  resolveTurnstileSecret,
  TURNSTILE_TEST_SECRET_KEY,
  verifyTurnstileToken,
} from "../../api/_lib/turnstile.ts";
import {
  resolveTurnstileSiteKey,
  TURNSTILE_TEST_SITE_KEY,
  verifyCaptchaWithServer,
} from "../lib/turnstileClient.ts";

const repoRoot = path.resolve(import.meta.dirname || ".", "../..");

describe("Cloudflare Turnstile Server Verification", () => {
  it("rejects missing, blank, or overlong (>2048 chars) tokens with 400", async () => {
    for (const token of [undefined, null, "", "   ", "a".repeat(2049)]) {
      const res = await verifyTurnstileToken({
        token,
        expectedAction: "register",
        secretKey: "test-secret",
      });
      assert.equal(res.ok, false);
      assert.equal(res.status, 400);
    }
  });

  it("rejects invalid actions with 400 and normalizes valid actions", async () => {
    assert.equal(normalizeTurnstileAction("register"), "register");
    assert.equal(normalizeTurnstileAction(" password_reset "), "password_reset");
    assert.equal(normalizeTurnstileAction("login"), null);
    assert.equal(normalizeTurnstileAction(123), null);

    const res = await verifyTurnstileToken({
      token: "valid-token",
      expectedAction: "login",
      secretKey: "test-secret",
    });
    assert.equal(res.ok, false);
    assert.equal(res.status, 400);
    assert.match(res.error, /invalid captcha action/i);
  });

  it("fails closed with 503 when isProduction is true and secretKey is omitted", async () => {
    const res = await verifyTurnstileToken({
      token: "valid-token",
      expectedAction: "register",
      isProduction: true,
    });
    assert.equal(res.ok, false);
    assert.equal(res.status, 503);
    assert.match(res.error, /not configured/i);
  });

  it("posts urlencoded secret, response, and remoteip and succeeds when valid", async () => {
    let capturedUrl = "";
    let capturedInit = null;
    const mockFetch = async (url, init) => {
      capturedUrl = String(url);
      capturedInit = init;
      return new Response(
        JSON.stringify({
          success: true,
          action: "register",
          hostname: "www.unispherelife.me",
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    };

    const res = await verifyTurnstileToken({
      token: "tok-abc-123",
      expectedAction: "register",
      remoteIp: "203.0.113.42",
      secretKey: "secret-xyz",
      fetchImpl: mockFetch,
    });

    assert.equal(res.ok, true);
    assert.equal(res.hostname, "www.unispherelife.me");
    assert.equal(res.action, "register");
    assert.equal(capturedUrl, "https://challenges.cloudflare.com/turnstile/v0/siteverify");
    assert.equal(capturedInit.method, "POST");
    assert.equal(
      capturedInit.headers["Content-Type"],
      "application/x-www-form-urlencoded"
    );
    const params = new URLSearchParams(capturedInit.body);
    assert.equal(params.get("secret"), "secret-xyz");
    assert.equal(params.get("response"), "tok-abc-123");
    assert.equal(params.get("remoteip"), "203.0.113.42");
  });

  it("rejects cross-action token replay with 403", async () => {
    const res = await verifyTurnstileToken({
      token: "tok-reset",
      expectedAction: "register",
      secretKey: "secret-xyz",
      fetchImpl: async () =>
        new Response(
          JSON.stringify({ success: true, action: "password_reset" }),
          { status: 200 }
        ),
    });
    assert.equal(res.ok, false);
    assert.equal(res.status, 403);
    assert.match(res.error, /action mismatch/i);
  });

  it("maps timeout-or-duplicate, generic failure, non-2xx, invalid JSON, and network errors accurately", async () => {
    const dupRes = await verifyTurnstileToken({
      token: "tok-dup",
      expectedAction: "register",
      secretKey: "secret-xyz",
      fetchImpl: async () =>
        new Response(
          JSON.stringify({ success: false, "error-codes": ["timeout-or-duplicate"] }),
          { status: 200 }
        ),
    });
    assert.equal(dupRes.ok, false);
    assert.equal(dupRes.status, 403);
    assert.match(dupRes.error, /expired or was already used/i);

    const failRes = await verifyTurnstileToken({
      token: "tok-bad",
      expectedAction: "register",
      secretKey: "secret-xyz",
      fetchImpl: async () =>
        new Response(
          JSON.stringify({ success: false, "error-codes": ["invalid-input-response"] }),
          { status: 200 }
        ),
    });
    assert.equal(failRes.ok, false);
    assert.equal(failRes.status, 403);
    assert.match(failRes.error, /verification failed/i);

    const http500Res = await verifyTurnstileToken({
      token: "tok-500",
      expectedAction: "register",
      secretKey: "secret-xyz",
      fetchImpl: async () => new Response("error", { status: 500 }),
    });
    assert.equal(http500Res.ok, false);
    assert.equal(http500Res.status, 502);

    const badJsonRes = await verifyTurnstileToken({
      token: "tok-json",
      expectedAction: "register",
      secretKey: "secret-xyz",
      fetchImpl: async () => new Response("not-json", { status: 200 }),
    });
    assert.equal(badJsonRes.ok, false);
    assert.equal(badJsonRes.status, 502);

    const networkRes = await verifyTurnstileToken({
      token: "tok-net",
      expectedAction: "register",
      secretKey: "secret-xyz",
      fetchImpl: async () => {
        throw new TypeError("fetch failed");
      },
    });
    assert.equal(networkRes.ok, false);
    assert.equal(networkRes.status, 503);
  });

  it("extracts client IP prioritizing cf-connecting-ip, x-forwarded-for, then x-real-ip", () => {
    assert.equal(
      extractClientIp({
        "CF-Connecting-IP": "198.51.100.1",
        "x-forwarded-for": "203.0.113.10, 10.0.0.1",
        "x-real-ip": "192.0.2.5",
      }),
      "198.51.100.1"
    );
    assert.equal(
      extractClientIp({
        "X-Forwarded-For": "203.0.113.10, 10.0.0.1",
        "x-real-ip": "192.0.2.5",
      }),
      "203.0.113.10"
    );
    assert.equal(extractClientIp({ "x-real-ip": "192.0.2.5" }), "192.0.2.5");
    assert.equal(extractClientIp(undefined), undefined);
    assert.equal(extractClientIp({}), undefined);
  });

  it("resolves env secrets with dev fallback and production fail-closed behavior", () => {
    assert.equal(isProductionEnvironment({}), false);
    assert.equal(isProductionEnvironment({ NODE_ENV: "production" }), true);
    assert.equal(isProductionEnvironment({ VERCEL: "1" }), true);
    assert.equal(isProductionEnvironment({ VERCEL_ENV: "preview" }), true);

    assert.deepEqual(resolveTurnstileSecret({ TURNSTILE_SECRET_KEY: " real-secret " }), {
      secretKey: "real-secret",
      usingTestKey: false,
    });
    assert.deepEqual(resolveTurnstileSecret({}), {
      secretKey: TURNSTILE_TEST_SECRET_KEY,
      usingTestKey: true,
    });
    assert.equal(resolveTurnstileSecret({ NODE_ENV: "production" }), null);
    assert.equal(resolveTurnstileSecret({ VERCEL_ENV: "preview" }), null);
  });
});

describe("Cloudflare Turnstile Client Helper", () => {
  it("resolves explicit site key, falls back on localhost, and fails closed in production", () => {
    assert.deepEqual(resolveTurnstileSiteKey(" 0x4AAA-real ", "www.unispherelife.me"), {
      siteKey: "0x4AAA-real",
      usingTestKey: false,
    });
    assert.deepEqual(resolveTurnstileSiteKey("", "localhost"), {
      siteKey: TURNSTILE_TEST_SITE_KEY,
      usingTestKey: true,
    });
    assert.deepEqual(resolveTurnstileSiteKey(undefined, "127.0.0.1"), {
      siteKey: TURNSTILE_TEST_SITE_KEY,
      usingTestKey: true,
    });
    assert.deepEqual(resolveTurnstileSiteKey("", "[::1]"), {
      siteKey: TURNSTILE_TEST_SITE_KEY,
      usingTestKey: true,
    });
    assert.equal(resolveTurnstileSiteKey("", "www.unispherelife.me"), null);
    assert.equal(resolveTurnstileSiteKey(undefined, "preview.vercel.app"), null);
  });

  it("handles server verification responses, invalid JSON, and network failures cleanly", async () => {
    const okRes = await verifyCaptchaWithServer("tok-1", "register", async (url, init) => {
      assert.equal(url, "/api/auth/verify-captcha");
      assert.equal(init.method, "POST");
      assert.deepEqual(JSON.parse(init.body), { token: "tok-1", action: "register" });
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    });
    assert.deepEqual(okRes, { ok: true });

    const errRes = await verifyCaptchaWithServer("tok-2", "password_reset", async () =>
      new Response(JSON.stringify({ ok: false, error: "Expired" }), { status: 403 })
    );
    assert.deepEqual(errRes, { ok: false, error: "Expired" });

    const badJsonRes = await verifyCaptchaWithServer("tok-3", "register", async () =>
      new Response("<html>502</html>", { status: 502 })
    );
    assert.equal(badJsonRes.ok, false);
    assert.match(badJsonRes.error, /unexpected response/i);

    const netRes = await verifyCaptchaWithServer("tok-4", "register", async () => {
      throw new Error("offline");
    });
    assert.equal(netRes.ok, false);
    assert.match(netRes.error, /could not verify captcha/i);
  });
});

describe("Turnstile Static Security & Integration Regression Suite", () => {
  it("allows https://challenges.cloudflare.com in script-src and frame-src without weakening production CSP", () => {
    const vercelConfig = fs.readFileSync(path.join(repoRoot, "vercel.json"), "utf8");
    const serverTs = fs.readFileSync(path.join(repoRoot, "server.ts"), "utf8");
    const authServiceJs = fs.readFileSync(path.join(repoRoot, "src/lib/authService.js"), "utf8");

    const vercelCsp = vercelConfig.match(/"Content-Security-Policy",\s*"value":\s*"([^"]+)"/);
    assert.ok(vercelCsp);
    const vercelDirectives = Object.fromEntries(
      vercelCsp[1].split(";").map((d) => {
        const trimmed = d.trim();
        const spaceIdx = trimmed.indexOf(" ");
        return [trimmed.slice(0, spaceIdx), trimmed.slice(spaceIdx + 1)];
      })
    );
    assert.ok(vercelDirectives["script-src"].includes("https://challenges.cloudflare.com"));
    assert.ok(vercelDirectives["frame-src"].includes("https://challenges.cloudflare.com"));
    assert.equal(vercelDirectives["script-src"].includes("'unsafe-inline'"), false);

    assert.match(
      serverTs,
      /isProd[\s\S]*?https:\/\/challenges\.cloudflare\.com[\s\S]*?https:\/\/challenges\.cloudflare\.com/
    );
    assert.match(serverTs, /frame-src[^"]*https:\/\/challenges\.cloudflare\.com/);
    assert.match(serverTs, /app\.post\('\/api\/auth\/verify-captcha'/);

    assert.match(authServiceJs, /script-src[^"]*https:\/\/challenges\.cloudflare\.com/);
    assert.match(authServiceJs, /frame-src[^"]*https:\/\/challenges\.cloudflare\.com/);
  });

  it("hardens api/auth/verify-captcha.ts with no-store and POST-only enforcement", () => {
    const handlerSrc = fs.readFileSync(
      path.join(repoRoot, "api/auth/verify-captcha.ts"),
      "utf8"
    );
    assert.ok(handlerSrc.includes('"Cache-Control", "no-store"'));
    assert.ok(handlerSrc.includes('req.method !== "POST"'));
    assert.ok(handlerSrc.includes("res.status(405)"));
    assert.ok(handlerSrc.includes("resolveTurnstileSecret(process.env)"));
  });

  it("gates only manual registration and password reset in AuthPage.tsx and leaves Sign in & OAuth untouched", () => {
    const authPage = fs.readFileSync(path.join(repoRoot, "src/pages/AuthPage.tsx"), "utf8");

    const regStart = authPage.indexOf("const handleRegisterSubmit");
    const regVerifyIdx = authPage.indexOf('verifyCaptchaWithServer(\n        regCaptchaToken,\n        "register"', regStart);
    const regFirebaseIdx = authPage.indexOf("createUserWithEmailAndPassword(", regStart);
    assert.ok(regStart !== -1 && regVerifyIdx !== -1 && regFirebaseIdx !== -1);
    assert.ok(
      regVerifyIdx < regFirebaseIdx,
      "Registration must verify CAPTCHA before calling createUserWithEmailAndPassword"
    );

    const resetStart = authPage.indexOf("const handlePasswordResetSubmit");
    const resetVerifyIdx = authPage.indexOf(
      'verifyCaptchaWithServer(\n        resetCaptchaToken,\n        "password_reset"',
      resetStart
    );
    const resetFirebaseIdx = authPage.indexOf("sendPasswordResetEmail(", resetStart);
    assert.ok(resetStart !== -1 && resetVerifyIdx !== -1 && resetFirebaseIdx !== -1);
    assert.ok(
      resetVerifyIdx < resetFirebaseIdx,
      "Password reset must verify CAPTCHA before calling sendPasswordResetEmail"
    );

    const loginStart = authPage.indexOf("const handleLoginSubmit");
    const loginEnd = authPage.indexOf("const handleOpenResetModal", loginStart);
    const loginBlock = authPage.slice(loginStart, loginEnd);
    assert.equal(loginBlock.includes("verifyCaptchaWithServer"), false);
    assert.equal(loginBlock.includes("Captcha"), false);

    const oauthStart = authPage.indexOf("const handleOAuthSignIn");
    const oauthEnd = authPage.indexOf("const handleImportOnboardingMoodleCourses", oauthStart);
    const oauthBlock = authPage.slice(oauthStart, oauthEnd);
    assert.equal(oauthBlock.includes("verifyCaptchaWithServer"), false);
    assert.equal(oauthBlock.includes("Captcha"), false);
  });

  it("documents Turnstile env vars in .env.example and discloses Turnstile in pages/privacy.html", () => {
    const envExample = fs.readFileSync(path.join(repoRoot, ".env.example"), "utf8");
    const privacyHtml = fs.readFileSync(path.join(repoRoot, "pages/privacy.html"), "utf8");

    assert.ok(envExample.includes("VITE_TURNSTILE_SITE_KEY="));
    assert.ok(envExample.includes("TURNSTILE_SECRET_KEY="));
    assert.equal(envExample.includes("VITE_TURNSTILE_SECRET_KEY"), false);
    assert.match(privacyHtml, /Cloudflare Turnstile/i);
  });
});
