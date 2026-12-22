import { describe, it } from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { verifyFirebaseIdTokenJwt } from "../../api/_lib/firebaseAuthGuard.ts";
import { isPrivateOrReservedIp } from "./ssrfGuard.js";
import { parseIcsText, extractCoursesFromMoodleIcs } from "./icsUtils.js";
import { generateSquadCode, canManageSquad } from "./telemetry.js";

const repoRoot = path.resolve(import.meta.dirname || ".", "../..");

function toBase64Url(input) {
  return Buffer.from(input)
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/g, "");
}

function createSignedRs256Jwt(payload, privateKey, kid = "test-kid-1") {
  const headerSegment = toBase64Url(JSON.stringify({ alg: "RS256", typ: "JWT", kid }));
  const payloadSegment = toBase64Url(JSON.stringify(payload));
  const signingInput = `${headerSegment}.${payloadSegment}`;
  const signature = crypto.sign("RSA-SHA256", Buffer.from(signingInput), privateKey);
  return `${signingInput}.${toBase64Url(signature)}`;
}

describe("Security Hardening Regression Suite", () => {
  it("verifies RS256 Firebase ID tokens, rejects expired/wrong-aud/unverified-password/tampered tokens", async () => {
    const { publicKey, privateKey } = crypto.generateKeyPairSync("rsa", {
      modulusLength: 2048,
      publicKeyEncoding: { type: "spki", format: "pem" },
      privateKeyEncoding: { type: "pkcs8", format: "pem" },
    });
    const projectId = "unisphere-test-proj";
    const nowSec = 1_750_000_000;
    const getCerts = async () => ({ "test-kid-1": publicKey });

    const validJwt = createSignedRs256Jwt(
      {
        iss: `https://securetoken.google.com/${projectId}`,
        aud: projectId,
        sub: "uid-verified-student",
        user_id: "uid-verified-student",
        email: "student@uniroma3.it",
        email_verified: true,
        auth_time: nowSec - 60,
        iat: nowSec - 30,
        exp: nowSec + 3600,
        firebase: { sign_in_provider: "password" },
      },
      privateKey
    );
    const okRes = await verifyFirebaseIdTokenJwt(validJwt, {
      projectId,
      getCerts,
      nowSeconds: nowSec,
    });
    assert.equal(okRes.ok, true);
    assert.equal(okRes.uid, "uid-verified-student");
    assert.equal(okRes.email, "student@uniroma3.it");

    // Reject unverified password account
    const unverifiedJwt = createSignedRs256Jwt(
      {
        iss: `https://securetoken.google.com/${projectId}`,
        aud: projectId,
        sub: "uid-unverified",
        email: "newbie@uniroma3.it",
        email_verified: false,
        auth_time: nowSec - 60,
        iat: nowSec - 30,
        exp: nowSec + 3600,
        firebase: { sign_in_provider: "password" },
      },
      privateKey
    );
    const unverifiedRes = await verifyFirebaseIdTokenJwt(unverifiedJwt, {
      projectId,
      getCerts,
      nowSeconds: nowSec,
    });
    assert.equal(unverifiedRes.ok, false);
    assert.match(unverifiedRes.error || "", /verify your email/i);

    // Reject expired token
    const expiredJwt = createSignedRs256Jwt(
      {
        iss: `https://securetoken.google.com/${projectId}`,
        aud: projectId,
        sub: "uid-expired",
        auth_time: nowSec - 7200,
        iat: nowSec - 7000,
        exp: nowSec - 10,
        firebase: { sign_in_provider: "google.com" },
      },
      privateKey
    );
    const expiredRes = await verifyFirebaseIdTokenJwt(expiredJwt, {
      projectId,
      getCerts,
      nowSeconds: nowSec,
    });
    assert.equal(expiredRes.ok, false);

    // Reject wrong audience
    const wrongAudJwt = createSignedRs256Jwt(
      {
        iss: `https://securetoken.google.com/${projectId}`,
        aud: "attacker-project",
        sub: "uid-aud",
        auth_time: nowSec - 60,
        iat: nowSec - 30,
        exp: nowSec + 3600,
        firebase: { sign_in_provider: "google.com" },
      },
      privateKey
    );
    const wrongAudRes = await verifyFirebaseIdTokenJwt(wrongAudJwt, {
      projectId,
      getCerts,
      nowSeconds: nowSec,
    });
    assert.equal(wrongAudRes.ok, false);

    // Reject tampered payload signature
    const parts = validJwt.split(".");
    const tamperedPayload = toBase64Url(
      JSON.stringify({
        iss: `https://securetoken.google.com/${projectId}`,
        aud: projectId,
        sub: "uid-admin-spoof",
        auth_time: nowSec - 60,
        iat: nowSec - 30,
        exp: nowSec + 3600,
        firebase: { sign_in_provider: "google.com" },
      })
    );
    const tamperedRes = await verifyFirebaseIdTokenJwt(
      `${parts[0]}.${tamperedPayload}.${parts[2]}`,
      { projectId, getCerts, nowSeconds: nowSec }
    );
    assert.equal(tamperedRes.ok, false);
  });

  it("blocks reserved IPv4 and complex IPv6 ranges (NAT64, hex IPv4-mapped, ULA, link-local, 6to4 private)", () => {
    const blocked = [
      "127.0.0.1",
      "10.0.0.1",
      "172.16.5.10",
      "192.168.1.5",
      "169.254.169.254",
      "100.64.1.1",
      "192.0.0.1",
      "192.0.2.1",
      "198.18.0.1",
      "198.51.100.1",
      "203.0.113.1",
      "::1",
      "fd12:3456:789a::1",
      "fe80::1",
      "ff02::1",
      "::ffff:127.0.0.1",
      "::ffff:7f00:1",
      "64:ff9b::7f00:1",
      "2001:db8::1",
      "2001::1",
      "2002:0a00:0001::1",
    ];
    for (const ip of blocked) {
      assert.equal(isPrivateOrReservedIp(ip), true, `Expected ${ip} to be blocked`);
    }

    const allowed = ["1.1.1.1", "8.8.8.8", "193.204.165.1", "2606:4700:4700::1111"];
    for (const ip of allowed) {
      assert.equal(isPrivateOrReservedIp(ip), false, `Expected ${ip} to be allowed`);
    }
  });

  it("strips dangerous URL schemes (javascript:, data:) from ICS and Moodle feeds while preserving https:", () => {
    const ics = [
      "BEGIN:VCALENDAR",
      "VERSION:2.0",
      "BEGIN:VEVENT",
      "UID:evt-xss-1",
      "DTSTART:20261015T090000",
      "DTEND:20261015T110000",
      "SUMMARY:Analisi 1 Lecture",
      "CATEGORIES:Analisi 1",
      "URL:javascript:alert(document.domain)",
      "END:VEVENT",
      "BEGIN:VEVENT",
      "UID:evt-safe-2",
      "DTSTART:20261016T090000",
      "DTEND:20261016T110000",
      "SUMMARY:Fisica 1 Lecture",
      "CATEGORIES:Fisica 1",
      "URL:https://moodle.uniroma3.it/course/view.php?id=42",
      "END:VEVENT",
      "END:VCALENDAR",
    ].join("\r\n");

    const parsed = parseIcsText(ics);
    assert.equal(parsed.length, 2);
    assert.equal(parsed[0].url, undefined);
    assert.equal(parsed[1].url, "https://moodle.uniroma3.it/course/view.php?id=42");

    const extracted = extractCoursesFromMoodleIcs(ics);
    assert.equal(extracted.length, 2);
    const analisi = extracted.find((c) => c.name.includes("Analisi"));
    const fisica = extracted.find((c) => c.name.includes("Fisica"));
    assert.equal(analisi?.url, "");
    assert.equal(fisica?.url, "https://moodle.uniroma3.it/course/view.php?id=42");
  });

  it("enforces CSPRNG squad codes & feed tokens and rejects displayName-based squad management", () => {
    const code = generateSquadCode();
    assert.match(code, /^[A-Z2-9]{8}$/);

    const appleSrc = fs.readFileSync(
      path.join(repoRoot, "src/lib/appleCalendarService.ts"),
      "utf8"
    );
    assert.ok(appleSrc.includes("crypto.getRandomValues"));
    assert.ok(appleSrc.includes("Cryptographically secure random generator is unavailable."));
    assert.equal(appleSrc.includes("Math.random"), false);

    // canManageSquad must not trust displayName spoofing when UID differs
    assert.equal(
      canManageSquad(
        { createdBy: "uid-real-creator", creatorName: "Alice" },
        "uid-impersonator",
        { displayName: "Alice" }
      ),
      false
    );
    assert.equal(
      canManageSquad(
        { createdBy: "uid-real-creator", creatorName: "Alice" },
        "uid-real-creator"
      ),
      true
    );
  });

  it("verifies critical privacy and security invariants across rules, vercel CSP, and store", () => {
    const rules = fs.readFileSync(path.join(repoRoot, "firestore.rules"), "utf8");
    assert.match(rules, /sign_in_provider != 'password' \|\|\s+request\.auth\.token\.email_verified == true/);
    assert.match(rules, /'socialDiscoveryEnabled'/);
    assert.match(rules, /match \/private\/\{docId\}/);
    assert.match(rules, /docId == 'calendarSecrets'/);
    assert.match(rules, /'googleRefreshTokenEnc'/);
    assert.match(rules, /!\('googleRefreshTokenEnc' in calInt\)/);
    assert.match(rules, /allow list: if false/);
    assert.match(rules, /lastJoinCode == resource\.data\.code/);

    // Enforce Firebase Rules compiler limit: <= 10 `let` variables per function
    const fnRegex = /^\s*function\s+([A-Za-z0-9_]+)\s*\([^)]*\)\s*\{([\s\S]*?)^\s*\}/gm;
    let fnMatch;
    const letCounts = new Map();
    while ((fnMatch = fnRegex.exec(rules)) !== null) {
      const fnName = fnMatch[1];
      const body = fnMatch[2];
      const count = (body.match(/^\s*let\s+/gm) || []).length;
      letCounts.set(fnName, count);
      assert.ok(
        count <= 10,
        `Firestore rules function ${fnName} has ${count} let declarations (max 10)`
      );
    }
    assert.ok((letCounts.get("isValidPreferences") ?? 99) <= 5);

    const callbackSrc = fs.readFileSync(
      path.join(repoRoot, "api/calendar/google/callback.ts"),
      "utf8"
    );
    assert.ok(callbackSrc.includes('"no-store"'));
    assert.ok(callbackSrc.includes('/gcal-callback.js'));
    assert.equal(/<script(?![^>]*(?:type="application\/json"|src="\/gcal-callback\.js"))/.test(callbackSrc), false);

    const vercelConfig = fs.readFileSync(path.join(repoRoot, "vercel.json"), "utf8");
    const cspMatch = vercelConfig.match(/"Content-Security-Policy",\s*"value":\s*"([^"]+)"/);
    assert.ok(cspMatch, "Expected Content-Security-Policy header in vercel.json");
    const scriptSrc = cspMatch[1]
      .split(";")
      .map((s) => s.trim())
      .find((d) => d.startsWith("script-src "));
    assert.ok(scriptSrc && !scriptSrc.includes("'unsafe-inline'"), "script-src must not allow unsafe-inline");
    assert.ok(cspMatch[1].includes("frame-ancestors 'self'"), "CSP must include frame-ancestors 'self'");

    const feedHandler = fs.readFileSync(path.join(repoRoot, "api/calendar/feed.ts"), "utf8");
    assert.ok(feedHandler.includes("private, no-store"));

    const storeSrc = fs.readFileSync(path.join(repoRoot, "src/state/useAcademicStore.ts"), "utf8");
    assert.ok(storeSrc.includes("socialDiscoveryEnabled"));
    assert.ok(storeSrc.includes("clearAllUserBrowserStorage"));
    assert.ok(storeSrc.includes("appleFeedToken"));
  });

  it("restricts non-creator squad memberUids updates to atomic self-removal", () => {
    const rules = fs.readFileSync(path.join(repoRoot, "firestore.rules"), "utf8");
    assert.ok(
      rules.includes("affectedKeys().hasOnly(['nextSession', 'updatedAt'])"),
      "Non-creators may update nextSession/updatedAt without mutating memberUids"
    );
    assert.ok(
      rules.includes("resource.data.memberUids.hasAll(request.resource.data.memberUids)"),
      "Non-creators must not be allowed to add UIDs when leaving"
    );
    assert.ok(
      rules.includes("!(request.auth.uid in request.resource.data.memberUids)"),
      "Non-creators must remove their own UID when modifying memberUids"
    );
    assert.ok(
      rules.includes(".hasAll(resource.data.memberUids)"),
      "Non-creators must preserve all other members (prevents duplicate-UID substitution)"
    );
    assert.equal(
      rules.includes("hasOnly(['memberUids', 'memberCount', 'nextSession', 'updatedAt'])"),
      false,
      "Overly broad non-creator memberUids update rule must be removed"
    );
  });
});
