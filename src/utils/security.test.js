import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import * as authService from '../lib/authService.js';
import {
  clearMemberLiveStatus,
  setMemberLiveStatus,
} from '../lib/squadService.js';
import { buildFriendProfilePayload } from './telemetry.js';
import {
  hashPassword,
  verifyPassword,
  generateVerificationCode,
  computeSaltedOtpHash,
  hashEmailForLookup,
  redactEmail,
  createRateLimiter,
  getSecurityHeaders,
  sanitizeResourceUrl,
  sanitizeCsvCell,
  sanitizeUserProfile,
  sanitizeResourceLinksList,
  escapeHtml,
  sanitizeTextInput,
  sanitizeEmailInput,
  sanitizeCourseItem,
  sanitizeStudyLogItem,
  sanitizeAssignmentItem,
  stripUndefinedDeep,
  reconcileStudyLogs,
} from '../lib/authService.js';

describe('Password Hashing & Verification (PBKDF2 + Legacy Compatibility)', () => {
  it('generates a salted PBKDF2 hash with distinct salts for identical passwords', async () => {
    const hash1 = await hashPassword('CorrectHorseBatteryStaple!');
    const hash2 = await hashPassword('CorrectHorseBatteryStaple!');

    assert.ok(hash1.startsWith('pbkdf2$'), `Expected pbkdf2$ prefix, got: ${hash1}`);
    assert.ok(hash2.startsWith('pbkdf2$'), `Expected pbkdf2$ prefix, got: ${hash2}`);
    assert.notEqual(hash1, hash2, 'Salted hashes for the same password must differ');
  });

  it('verifies a valid PBKDF2 password and rejects an invalid one', async () => {
    const hash = await hashPassword('MySecurePass123');
    const isValid = await verifyPassword('MySecurePass123', hash);
    const isInvalid = await verifyPassword('WrongPass123', hash);

    assert.equal(isValid, true);
    assert.equal(isInvalid, false);
  });

  it('supports verifying legacy unsalted 64-char hex SHA-256 hashes for existing users', async () => {
    const legacyHash = '70f96d6b05c701164a47f869021831d526bf4291322481d800bf35c0a8b1a7a5';
    const enc = new TextEncoder().encode('secret123');
    const buf = await globalThis.crypto.subtle.digest('SHA-256', enc);
    const hex = Array.from(new Uint8Array(buf))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');

    assert.equal(await verifyPassword('secret123', hex), true);
    assert.equal(await verifyPassword('wrong', hex), false);
    assert.equal(await verifyPassword('anything', legacyHash), false);
  });
});

describe('CSPRNG Verification Code & Salted OTP Hashing (#30)', () => {
  it('generates a 6-digit numeric string', () => {
    for (let i = 0; i < 25; i++) {
      const code = generateVerificationCode();
      assert.match(code, /^\d{6}$/);
      const num = Number(code);
      assert.ok(num >= 100000 && num <= 999999);
    }
  });

  it('produces domain-separated, email-salted OTP hashes that differ across emails and salts', async () => {
    const h1 = await computeSaltedOtpHash('alice@uni.edu', '123456', 'saltA');
    const h2 = await computeSaltedOtpHash('bob@uni.edu', '123456', 'saltA');
    const h3 = await computeSaltedOtpHash('alice@uni.edu', '123456', 'saltB');
    const h1Repeat = await computeSaltedOtpHash('ALICE@uni.edu ', ' 123456 ', 'saltA');

    assert.equal(h1.length, 64);
    assert.notEqual(h1, h2);
    assert.notEqual(h1, h3);
    assert.equal(h1, h1Repeat);
  });

  it('redacts email addresses to prevent PII exposure in logs', () => {
    assert.equal(redactEmail('student@uniroma3.it'), 's***@uniroma3.it');
    assert.equal(redactEmail('invalid'), '***');
  });
});

describe('Sliding-Window Rate Limiter', () => {
  it('allows requests within the limit and blocks once maxAttempts is reached', () => {
    let now = 1000000;
    const limiter = createRateLimiter({
      windowMs: 60_000,
      maxAttempts: 3,
      nowFn: () => now,
    });

    assert.equal(limiter.check('user@uni.edu').allowed, true);
    assert.equal(limiter.consume('user@uni.edu').allowed, true);
    assert.equal(limiter.consume('user@uni.edu').allowed, true);
    assert.equal(limiter.consume('user@uni.edu').allowed, true);

    const fourth = limiter.consume('user@uni.edu');
    assert.equal(fourth.allowed, false);
    assert.ok(fourth.retryAfterSeconds > 0);
  });

  it('resets allowance after windowMs expires or when reset() is called', () => {
    let now = 1000000;
    const limiter = createRateLimiter({
      windowMs: 60_000,
      maxAttempts: 2,
      nowFn: () => now,
    });

    limiter.consume('ip-1');
    limiter.consume('ip-1');
    assert.equal(limiter.consume('ip-1').allowed, false);

    now += 61_000;
    assert.equal(limiter.consume('ip-1').allowed, true);

    limiter.consume('ip-1');
    assert.equal(limiter.consume('ip-1').allowed, false);
    limiter.reset('ip-1');
    assert.equal(limiter.consume('ip-1').allowed, true);
  });
});

describe('Security Headers, URL Sanitization, CSV Injection & Profile Stripping (#30)', () => {
  it('returns standard security headers including CSP, HSTS, X-Frame-Options, and nosniff', () => {
    const headers = getSecurityHeaders();
    assert.equal(headers['X-Content-Type-Options'], 'nosniff');
    assert.equal(headers['X-Frame-Options'], 'SAMEORIGIN');
    assert.equal(headers['Referrer-Policy'], 'strict-origin-when-cross-origin');
    assert.ok(headers['Strict-Transport-Security'].includes('max-age='));
    assert.ok(headers['Content-Security-Policy'].includes("default-src 'self'"));
    assert.ok(headers['Content-Security-Policy'].includes("media-src 'self'"));
    assert.doesNotMatch(
      headers['Content-Security-Policy'],
      /accounts\.google\.com|apis\.google\.com/
    );
  });

  it('rejects javascript:, data:, vbscript:, file:, and blob: URLs while allowing http: and https:', () => {
    assert.equal(sanitizeResourceUrl('javascript:alert(1)'), null);
    assert.equal(sanitizeResourceUrl('data:text/html,<script>alert(1)</script>'), null);
    assert.equal(sanitizeResourceUrl('blob:https://evil.example/123'), null);
    assert.equal(sanitizeResourceUrl('https://gomp.uniroma3.it/'), 'https://gomp.uniroma3.it/');
    assert.equal(sanitizeResourceUrl('gomp.uniroma3.it'), 'https://gomp.uniroma3.it/');
  });

  it('filters malicious URLs from imported or synced resourceLinks arrays', () => {
    const cleaned = sanitizeResourceLinksList([
      { id: '1', title: 'XSS', url: 'javascript:alert(document.cookie)' },
      { id: '2', title: 'Safe Portal', url: 'https://gomp.uniroma3.it/' },
    ]);
    assert.equal(cleaned.length, 1);
    assert.equal(cleaned[0].url, 'https://gomp.uniroma3.it/');
  });

  it('neutralizes CSV formula injection payloads in exported log cells', () => {
    assert.equal(sanitizeCsvCell("=cmd|' /C calc'!A0"), `"'=cmd|' /C calc'!A0"`);
    assert.equal(sanitizeCsvCell('+SUM(A1:A2)'), `"'+SUM(A1:A2)"`);
    assert.equal(sanitizeCsvCell('-1+1'), `"'-1+1"`);
    assert.equal(sanitizeCsvCell('@IMPORTXML()'), `"'@IMPORTXML()"`);
    assert.equal(sanitizeCsvCell('Normal notes "quoted"'), `"Normal notes ""quoted"""`);
  });

  it('strips passwordHash, authUid, and unexpected fields when sanitizing user profiles', () => {
    const dirtyProfile = {
      name: 'Mario Rossi',
      email: 'spoofed@evil.com',
      studentId: '123456',
      passwordHash: 'pbkdf2$100000$deadbeef$secret',
      authUid: 'internal-uid-999',
      isAdmin: true,
    };
    const sanitized = sanitizeUserProfile(
      dirtyProfile,
      { degreeType: 'Laurea Triennale' },
      'mario@uni.edu'
    );

    assert.equal(sanitized.name, 'Mario Rossi');
    assert.equal(sanitized.email, 'mario@uni.edu');
    assert.equal('passwordHash' in sanitized, false);
    assert.equal('authUid' in sanitized, false);
    assert.equal('isAdmin' in sanitized, false);
  });
});

describe('Firebase Config Fallback, Login Binding & Firestore Rules Hardening (#30, #31)', () => {
  const repoRoot = path.resolve(import.meta.dirname || '.', '../..');

  it('ensures src/lib/firebase.js reads strictly from VITE_FIREBASE_* env vars and never hardcodes exposed AIzaSy API keys or fallback credentials (#31)', () => {
    const firebaseSrc = fs.readFileSync(path.join(repoRoot, 'src/lib/firebase.js'), 'utf8');
    assert.ok(
      firebaseSrc.includes('VITE_FIREBASE_API_KEY'),
      'firebase.js must support VITE_FIREBASE_* environment variables'
    );
    assert.ok(
      !firebaseSrc.includes('AIzaSy'),
      'firebase.js must not contain hardcoded AIzaSy API keys'
    );
    assert.ok(
      !firebaseSrc.includes('decodeBase64'),
      'firebase.js must not contain obfuscated base64 credential fallbacks'
    );
    assert.ok(
      !firebaseSrc.includes('DEFAULT_FIREBASE_CONFIG'),
      'firebase.js must not ship hardcoded DEFAULT_FIREBASE_CONFIG production credentials'
    );
    assert.equal(
      fs.existsSync(path.join(repoRoot, 'firebase-applet-config.json')),
      false,
      'firebase-applet-config.json with exposed keys must not be present in the repository'
    );
  });

  it('ensures src/app.js uses WeakSet (boundElements) instead of dataset.bound so cached login HTML retains working listeners', () => {
    const appSrc = fs.readFileSync(path.join(repoRoot, 'src/app.js'), 'utf8');
    assert.ok(
      appSrc.includes('const boundElements = new WeakSet()'),
      'app.js must track bound DOM elements in a WeakSet so pageHtmlCache never serializes data-bound="true"'
    );
    assert.ok(
      !appSrc.includes('dataset.bound'),
      'app.js must not use dataset.bound which breaks event binding after pageHtmlCache restore'
    );
  });

  it('verifies firestore.rules enforces strict authentication everywhere, prevents enumeration, and locks legacy collections', () => {
    const rulesContent = fs.readFileSync(path.join(repoRoot, 'firestore.rules'), 'utf8');

    assert.equal(
      /\ballow\s+[^;]*\bif\s+true\s*;/.test(rulesContent),
      false,
      'firestore.rules must contain zero unauthenticated `if true` allow clauses'
    );
    assert.equal(
      rulesContent.includes('isValidDocId(userId)'),
      false,
      'firestore.rules must not allow unauthenticated isValidDocId(userId) user reads'
    );
    assert.equal(
      rulesContent.includes('allow delete: if false;'),
      false,
      'firestore.rules must allow creator/self session deletion for GDPR Art. 17 erasure'
    );

    assert.match(rulesContent, /allow list:\s*if false;/);
    assert.match(rulesContent, /!\('passwordHash' in request\.resource\.data\)/);
    assert.match(rulesContent, /match\s+\/friendLookups\/\{emailHash\}/);
    assert.match(rulesContent, /match\s+\/friendProfiles\/\{userId\}/);
    assert.match(rulesContent, /isAcceptedFriendOf/);
    assert.match(rulesContent, /match\s+\/squadInvites\/\{code\}/);
    assert.match(rulesContent, /match\s+\/emailVerifications\/\{docId\}[\s\S]*?allow read, write:\s*if false;/);
    assert.match(rulesContent, /match\s+\/mail\/\{docId\}[\s\S]*?allow read, write:\s*if false;/);
    assert.match(rulesContent, /match\s+\/test\/\{docId\}[\s\S]*?allow read, write:\s*if false;/);
  });
});

describe('Form Input Sanitization & XSS Protection (#31)', () => {
  it('escapes HTML entities in untrusted strings via escapeHtml', () => {
    assert.equal(
      escapeHtml('<img src=x onerror="alert(1)">\'&'),
      '&lt;img src=x onerror=&quot;alert(1)&quot;&gt;&#39;&amp;'
    );
  });

  it('sanitizes text inputs by stripping control characters, script/HTML tags, and enforcing length limits', () => {
    assert.equal(
      sanitizeTextInput('  <script>alert("xss")</script>Analisi\u0000 1  ', 50),
      'Analisi 1'
    );
    assert.equal(
      sanitizeTextInput('<b>Prof.</b> <img src=x onerror=alert(1)>Rossi', 100),
      'Prof. Rossi'
    );
    assert.equal(sanitizeTextInput('A'.repeat(500), 20).length, 20);
  });

  it('validates and normalizes email inputs via sanitizeEmailInput', () => {
    assert.equal(sanitizeEmailInput('  Student@UniRoma3.IT '), 'student@uniroma3.it');
    assert.equal(sanitizeEmailInput('not-an-email'), '');
    assert.equal(sanitizeEmailInput('evil<script>@uni.it'), '');
  });

  it('sanitizes course, study log, and assignment form/import payloads against XSS and invalid ranges', () => {
    const cleanCourse = sanitizeCourseItem({
      id: 'course-1',
      title: '<script>evil()</script>Fisica 1',
      status: 'invalid-status',
      cfu: 999,
      year: -2,
      semester: 5,
      email: 'javascript:alert(1)',
      officeHours: '<b>Mon 10-12</b>',
      notes: '<svg onload=alert(1)>Mechanics',
    });
    assert.equal(cleanCourse.title, 'Fisica 1');
    assert.equal(cleanCourse.status, 'active');
    assert.equal(cleanCourse.cfu, 60);
    assert.equal(cleanCourse.year, 1);
    assert.equal(cleanCourse.semester, 2);
    assert.equal(cleanCourse.email, '');
    assert.equal(cleanCourse.officeHours, 'Mon 10-12');
    assert.equal(cleanCourse.notes, 'Mechanics');

    const cleanLog = sanitizeStudyLogItem({
      id: 'log-1',
      courseName: '<img src=x onerror=alert(1)>Analisi 1',
      durationMinutes: 9999,
      date: '2026-11-07',
      tag: '<script>hack</script>',
      notes: 'Derivatives <iframe>bad</iframe>',
    });
    assert.equal(cleanLog.courseName, 'Analisi 1');
    assert.equal(cleanLog.durationMinutes, 720);
    assert.equal(cleanLog.tag, 'Deep Work');
    assert.equal(cleanLog.notes, 'Derivatives');

    const cleanAsg = sanitizeAssignmentItem({
      id: 'asg-1',
      title: '<b>Midterm 1</b>',
      courseName: '<script>x</script>Analisi 1',
      type: 'UnknownType',
      dueDate: '2026-11-20',
      status: 'hacked',
      grade: 45,
      notes: '<a href="javascript:alert(1)">Room A</a>',
    });
    assert.equal(cleanAsg.title, 'Midterm 1');
    assert.equal(cleanAsg.courseName, 'Analisi 1');
    assert.equal(cleanAsg.type, 'Exam');
    assert.equal(cleanAsg.status, 'todo');
    assert.equal(cleanAsg.grade, 30);
    assert.equal(cleanAsg.notes, 'Room A');
  });

  it('never produces undefined property values in sanitizeStudyLogItem or sanitizeAssignmentItem so Firestore setDoc never rejects payloads', () => {
    const logWithoutCourseId = sanitizeStudyLogItem({
      id: 'log-mobile-1',
      courseName: 'Analisi 1',
      durationMinutes: 90,
      date: '2026-11-09',
    });
    assert.equal('courseId' in logWithoutCourseId, false);
    for (const [, val] of Object.entries(logWithoutCourseId)) {
      assert.notEqual(val, undefined);
    }

    const ungradedAsg = sanitizeAssignmentItem({
      id: 'asg-ungraded',
      title: 'Exam 1',
      courseName: 'Analisi 1',
      dueDate: '2026-11-25',
    });
    assert.equal('grade' in ungradedAsg, false);
    assert.equal('examParts' in ungradedAsg, false);
    assert.equal('completedAt' in ungradedAsg, false);
    for (const [, val] of Object.entries(ungradedAsg)) {
      assert.notEqual(val, undefined);
    }

    const stripped = stripUndefinedDeep({
      a: 1,
      b: undefined,
      nested: [{ x: 'ok', y: undefined }],
    });
    assert.deepEqual(stripped, { a: 1, nested: [{ x: 'ok' }] });
  });
});

describe('Instant Multi-Device Cloud Sync & Mobile-to-PC Log Reconciliation', () => {
  const repoRoot = path.resolve(import.meta.dirname || '.', '../..');

  it('gracefully enters local mode without initializing Firebase when VITE_FIREBASE_* env vars are unset', async () => {
    const fb = await import('../lib/firebase.js');
    assert.equal(fb.isFirebaseConfigured, false);
    assert.equal(fb.db, null);
    assert.equal(fb.auth, null);
    assert.equal(fb.firebaseConfig.projectId, '');
    assert.equal(fb.firebaseConfig.firestoreDatabaseId, '(default)');
  });

  it('preserves unsynced mobile study logs during initial cloud hydration and flags them for immediate push', () => {
    const remoteLogs = [
      {
        id: 'log-1000',
        courseName: 'Analisi 1',
        durationMinutes: 60,
        date: '2026-11-07',
        timestamp: 1000,
      },
    ];
    const localMobileLogs = [
      {
        id: 'log-2000',
        courseName: 'Fisica 1',
        durationMinutes: 90,
        date: '2026-11-09',
        timestamp: 2000,
      },
      ...remoteLogs,
    ];

    const result = reconcileStudyLogs(localMobileLogs, remoteLogs, 1500, false, null);
    assert.equal(result.hasUnsyncedLocalAdditions, true);
    assert.equal(result.logs.length, 2);
    assert.equal(result.logs[0].id, 'log-2000');
    assert.equal(result.logs[1].id, 'log-1000');
  });

  it('does not resurrect logs that were previously synced and then deleted on another device', () => {
    const remoteLogsAfterDelete = [
      {
        id: 'log-1000',
        courseName: 'Analisi 1',
        durationMinutes: 60,
        date: '2026-11-07',
        timestamp: 1000,
      },
    ];
    const staleLocalLogs = [
      {
        id: 'log-1500',
        courseName: 'Fisica 1',
        durationMinutes: 45,
        date: '2026-11-08',
        timestamp: 1500,
      },
      ...remoteLogsAfterDelete,
    ];

    const result = reconcileStudyLogs(
      staleLocalLogs,
      remoteLogsAfterDelete,
      3000,
      false,
      ['log-1500', 'log-1000']
    );
    assert.equal(result.hasUnsyncedLocalAdditions, false);
    assert.equal(result.logs.length, 1);
    assert.equal(result.logs[0].id, 'log-1000');
  });

  it('wires instant server sync on visibilitychange, focus, online, and storage events in src/app.js', () => {
    const appSrc = fs.readFileSync(path.join(repoRoot, 'src/app.js'), 'utf8');
    assert.ok(appSrc.includes('getDocFromServer'), 'app.js must use getDocFromServer for instant cloud pull');
    assert.ok(appSrc.includes('visibilitychange'), 'app.js must sync on visibilitychange');
    assert.ok(appSrc.includes("addEventListener('focus'"), 'app.js must sync on window focus');
    assert.ok(appSrc.includes("addEventListener('online'"), 'app.js must sync on network online');
    assert.ok(appSrc.includes('reconcileStudyLogs'), 'app.js must reconcile unsynced study logs');
  });
});

describe('Strict Auth Hardening, Email Lookup Hash & Probe Removal (Milestone 2)', () => {
  const repoRoot = path.resolve(import.meta.dirname || '.', '../..');

  it('removes formatGoogleAuthError and exposes deterministic SHA-256 hashEmailForLookup', async () => {
    assert.equal('formatGoogleAuthError' in authService, false);
    const h1 = await hashEmailForLookup('Alex.Rossi@Example.EDU ');
    const h2 = await hashEmailForLookup('alex.rossi@example.edu');
    assert.match(h1, /^[a-f0-9]{64}$/);
    assert.equal(h1, h2);
    assert.equal(await hashEmailForLookup('   '), '');
  });

  it('permits Google and GitHub OAuth origins in vercel.json and server.ts CSP and removes unauthenticated probes', () => {
    const vercelCfg = fs.readFileSync(path.join(repoRoot, 'vercel.json'), 'utf8');
    const serverTs = fs.readFileSync(path.join(repoRoot, 'server.ts'), 'utf8');
    const firebaseSrc = fs.readFileSync(path.join(repoRoot, 'src/lib/firebase.js'), 'utf8');
    const authSrc = fs.readFileSync(path.join(repoRoot, 'src/lib/authService.js'), 'utf8');

    assert.match(vercelCfg, /https:\/\/apis\.google\.com/);
    assert.match(vercelCfg, /https:\/\/accounts\.google\.com/);
    assert.match(vercelCfg, /https:\/\/github\.com/);
    assert.match(serverTs, /https:\/\/apis\.google\.com/);
    assert.match(serverTs, /https:\/\/accounts\.google\.com/);
    assert.match(serverTs, /https:\/\/github\.com/);
    assert.doesNotMatch(firebaseSrc, /testConnection|doc\(db,\s*'test',\s*'connection'\)/);
    assert.doesNotMatch(authSrc, /'emailVerifications'|collection\(dbInstance,\s*'mail'\)/);
  });
});

describe('Clean New User Registration Without Pre-Loaded Data (#35)', () => {
  const repoRoot = path.resolve(import.meta.dirname || '.', '../..');

  it('does not pre-load starter courses, study logs, or resources for new users in src/app.js', () => {
    const appSrc = fs.readFileSync(path.join(repoRoot, 'src/app.js'), 'utf8');

    assert.ok(
      !appSrc.includes('DEFAULT_STARTER_COURSES'),
      'app.js must not define or use DEFAULT_STARTER_COURSES'
    );
    assert.ok(
      !appSrc.includes('DEFAULT_STARTER_LOGS'),
      'app.js must not define or use DEFAULT_STARTER_LOGS'
    );
    assert.ok(
      !appSrc.includes('DEFAULT_STARTER_RESOURCES'),
      'app.js must not define or use DEFAULT_STARTER_RESOURCES'
    );
    assert.ok(
      !appSrc.includes('Limits, continuity, and derivatives review.'),
      'app.js must not contain pre-loaded starter study log entries'
    );
  });

  it('initializes new accounts with empty courses, studyLogs, assignments, and resourceLinks on registration', () => {
    const appSrc = fs.readFileSync(path.join(repoRoot, 'src/app.js'), 'utf8');

    const regIndex = appSrc.indexOf('const newRecord = {');
    assert.notEqual(regIndex, -1, 'newRecord declaration must exist in registration handler');
    const regBlock = appSrc.slice(regIndex, regIndex + 900);

    assert.ok(regBlock.includes('courses: []'), 'newRecord must initialize courses to []');
    assert.ok(regBlock.includes('studyLogs: []'), 'newRecord must initialize studyLogs to []');
    assert.ok(regBlock.includes('assignments: []'), 'newRecord must initialize assignments to []');
    assert.ok(
      regBlock.includes('resourceLinks: []'),
      'newRecord must initialize resourceLinks to []'
    );
  });
});

describe('Email Verification Code Dispatch & Fallback Resilience', () => {
  const repoRoot = path.resolve(import.meta.dirname || '.', '../..');

  it('never leaks plaintext verification codes in dispatchVerificationCode response when email provider is unconfigured', async () => {
    const { dispatchVerificationCode, verifyEmailCode } = await import('../lib/authService.js');
    const testEmail = `otp.test.${Date.now()}@uniroma3.it`;

    const dispatchRes = await dispatchVerificationCode(testEmail, null);
    assert.equal(dispatchRes.success, true);
    assert.equal(dispatchRes.emailSent, false);
    assert.equal('code' in dispatchRes, false);
    assert.equal('fallbackCode' in dispatchRes, false);

    const badVerify = await verifyEmailCode(testEmail, '000000', null);
    assert.equal(badVerify.success, false);
  });

  it('enforces Firebase Auth email verification, shows #modal-registration-complete, enables long-polling, hardens /api/send-email, and serializes sync/logout', () => {
    const appSrc = fs.readFileSync(path.join(repoRoot, 'src/app.js'), 'utf8');
    const loginHtml = fs.readFileSync(path.join(repoRoot, 'pages/login.html'), 'utf8');
    const fbSrc = fs.readFileSync(path.join(repoRoot, 'src/lib/firebase.js'), 'utf8');

    assert.ok(appSrc.includes('sendEmailVerification'), 'src/app.js must import and call sendEmailVerification');
    assert.ok(appSrc.includes('emailVerified'), 'src/app.js must enforce emailVerified on login and auth state change');
    assert.ok(appSrc.includes('modal-registration-complete'), 'src/app.js must open #modal-registration-complete');
    assert.equal(appSrc.includes('fallbackCode'), false, 'src/app.js must never reference fallbackCode');

    assert.ok(loginHtml.includes('id="modal-registration-complete"'), 'pages/login.html must include #modal-registration-complete');
    assert.ok(loginHtml.includes('id="btn-reg-complete-resend"'), 'pages/login.html must include #btn-reg-complete-resend');
    assert.ok(loginHtml.includes('id="btn-reg-complete-signin"'), 'pages/login.html must include #btn-reg-complete-signin');
    assert.ok(loginHtml.includes('id="btn-resend-verification"'), 'pages/login.html must include #btn-resend-verification');
    assert.equal(loginHtml.includes('id="auth-reg-code"'), false, 'pages/login.html must remove optional #auth-reg-code bypass');

    assert.ok(
      fbSrc.includes('experimentalAutoDetectLongPolling: true'),
      'src/lib/firebase.js must enable experimentalAutoDetectLongPolling for mobile/tablet networks'
    );

    assert.ok(appSrc.includes('isLoggingOut'), 'src/app.js must guard handleLogout with isLoggingOut');
    assert.ok(
      appSrc.includes('isPushInFlight') && appSrc.includes('hasQueuedPush'),
      'src/app.js must serialize pushWorkstationToCloud with a single-flight queue'
    );
  });
});

describe('Global Grading System Sanitization, Migration & Firestore Rules', () => {
  const repoRoot = path.resolve(import.meta.dirname || '.', '../..');

  it('sanitizes country and customGrading in sanitizeUserProfile and strips unknown/malicious keys', () => {
    const customProf = sanitizeUserProfile({
      name: 'Ada',
      country: 'CUSTOM',
      customGrading: {
        countryName: '<b>Poland</b>',
        direction: 'desc',
        min: 1,
        max: 5,
        passing: 3,
        isPercentage: false,
        creditLabel: 'ECTS',
        midtermLabel: '<script>x()</script>Kolokwium',
        injected: 'evil',
      },
    });
    assert.equal(customProf.country, 'CUSTOM');
    assert.equal(customProf.customGrading.countryName, 'Poland');
    assert.equal(customProf.customGrading.midtermLabel, 'Kolokwium');
    assert.equal('injected' in customProf.customGrading, false);

    const unknownCountry = sanitizeUserProfile({ country: 'MARS' }, { country: 'IT' });
    assert.equal(unknownCountry.country, 'IT');
  });

  it('supports non-clamping sanitization for switching countries while preserving 1-arg IT clamping', () => {
    const legacyPreserved = sanitizeAssignmentItem(
      { id: 'a1', courseName: 'Analisi 1', type: 'Exam', dueDate: '2026-06-01', grade: 28 },
      { gradingSystem: 'DE', clampOutOfRange: false }
    );
    assert.equal(legacyPreserved.grade, 28);

    const clampedDe = sanitizeAssignmentItem(
      { id: 'a2', courseName: 'Info 1', type: 'Exam', dueDate: '2026-06-01', grade: 28 },
      { gradingSystem: 'DE', clampOutOfRange: true }
    );
    assert.equal(clampedDe.grade, 5);

    const usLetter = sanitizeAssignmentItem(
      { id: 'a3', courseName: 'CS 101', type: 'Exam', dueDate: '2026-06-01', grade: 'A-' },
      { gradingSystem: 'US', clampOutOfRange: false }
    );
    assert.equal(usLetter.grade, 3.7);
  });

  it('allowlists country and customGrading in migrationService.js and firestore.rules while keeping friendProfiles grade-free', () => {
    const migSrc = fs.readFileSync(path.join(repoRoot, 'src/lib/migrationService.js'), 'utf8');
    assert.ok(migSrc.includes("'country'"), 'migrationService must allow country');
    assert.ok(migSrc.includes("'customGrading'"), 'migrationService must allow customGrading');

    const rulesContent = fs.readFileSync(path.join(repoRoot, 'firestore.rules'), 'utf8');
    assert.match(rulesContent, /'country'/);
    assert.match(rulesContent, /'customGrading'/);
    const friendProfileMatch = rulesContent.match(/function isValidFriendProfilePayload[\s\S]*?\n\s*\}/);
    assert.ok(friendProfileMatch);
    assert.equal(friendProfileMatch[0].includes('customGrading'), false);
    assert.equal(friendProfileMatch[0].includes('grades'), false);
  });
});

describe('Settings Preferences Rules, Sanitization & Presence Sync', () => {
  const repoRoot = path.resolve(import.meta.dirname || '.', '../..');

  it('enforces isValidPreferences and allowlists preferences in isValidUserPayload inside firestore.rules while keeping friendProfiles untouched', () => {
    const rulesContent = fs.readFileSync(path.join(repoRoot, 'firestore.rules'), 'utf8');

    const prefsFnMatch = rulesContent.match(/function isValidPreferences\(prefs\)\s*\{[\s\S]*?\n\s*\}/);
    assert.ok(prefsFnMatch, 'firestore.rules must define isValidPreferences(prefs)');
    const prefsFn = prefsFnMatch[0];

    for (const key of [
      'theme',
      'density',
      'reducedMotion',
      'startOfWeek',
      'defaultStudyView',
      'examUrgentDays',
      'examWarnDays',
      'timerMode',
      'pomodoroPreset',
      'pomodoroFocusMinutes',
      'pomodoroBreakMinutes',
      'timerSound',
      'defaultSessionMinutes',
      'hideLiveStatus',
    ]) {
      assert.ok(prefsFn.includes(`'${key}'`), `isValidPreferences must allowlist ${key}`);
    }
    assert.ok(prefsFn.includes("'her'"), 'isValidPreferences must allow her theme');
    assert.ok(prefsFn.includes('prefs.examWarnDays > prefs.examUrgentDays'), 'isValidPreferences must enforce examWarnDays > examUrgentDays');

    const userPayloadMatch = rulesContent.match(/function isValidUserPayload\(data,\s*userId\)\s*\{[\s\S]*?\n\s*\}/);
    assert.ok(userPayloadMatch, 'firestore.rules must define isValidUserPayload');
    assert.ok(userPayloadMatch[0].includes("'preferences'"), 'isValidUserPayload must allowlist preferences');
    assert.ok(userPayloadMatch[0].includes('isValidPreferences(data.preferences)'), 'isValidUserPayload must validate preferences via isValidPreferences');

    const friendProfileMatch = rulesContent.match(/function isValidFriendProfilePayload[\s\S]*?\n\s*\}/);
    assert.ok(friendProfileMatch);
    assert.equal(friendProfileMatch[0].includes('preferences'), false);
  });

  it('ships firebase.json and .firebaserc.example while ignoring .firebaserc', () => {
    const firebaseJson = JSON.parse(fs.readFileSync(path.join(repoRoot, 'firebase.json'), 'utf8'));
    const firebasercExample = JSON.parse(
      fs.readFileSync(path.join(repoRoot, '.firebaserc.example'), 'utf8')
    );
    const gitignore = fs.readFileSync(path.join(repoRoot, '.gitignore'), 'utf8');
    assert.equal(firebaseJson?.firestore?.rules, 'firestore.rules');
    assert.equal(firebasercExample?.projects?.default, 'your-firebase-project-id');
    assert.ok(/^\.firebaserc\r?$/m.test(gitignore), '.gitignore must ignore .firebaserc');
  });

  it('allowlists and sanitizes preferences inside sanitizeUserProfile while stripping unknown keys', () => {
    const cleaned = sanitizeUserProfile({
      name: 'Ada Lovelace',
      preferences: {
        theme: 'her',
        density: 'compact',
        reducedMotion: 'on',
        startOfWeek: 'sun',
        defaultStudyView: 'month',
        examUrgentDays: 20,
        examWarnDays: 10,
        liquidGlass: true,
        calendarSyncClasses: false,
        calendarSyncExams: true,
        calendarSyncSessions: true,
        defaultSessionMinutes: 10,
        hideLiveStatus: true,
        injected: 'evil',
      },
    });

    assert.equal(cleaned.preferences.theme, 'her');
    assert.equal('density' in cleaned.preferences, false);
    assert.equal(cleaned.preferences.startOfWeek, 'sun');
    assert.equal(cleaned.preferences.examUrgentDays, 20);
    assert.equal(cleaned.preferences.examWarnDays, 21);
    assert.equal('liquidGlass' in cleaned.preferences, false);
    assert.equal(cleaned.preferences.calendarSyncClasses, false);
    assert.equal(cleaned.preferences.calendarSyncExams, true);
    assert.equal(cleaned.preferences.calendarSyncSessions, true);
    assert.equal(cleaned.preferences.defaultSessionMinutes, 15);
    assert.equal(cleaned.preferences.hideLiveStatus, true);
    assert.equal('injected' in cleaned.preferences, false);

    const nullPrefs = sanitizeUserProfile({ preferences: null });
    assert.equal(nullPrefs.preferences, null);
  });

  it('supports presenceStatus override and hideLiveStatus in buildFriendProfilePayload while preserving Enrolled default', () => {
    const defaultPayload = buildFriendProfilePayload({
      uid: 'Uid1',
      profile: { name: 'Ada', status: 'Enrolled' },
    });
    assert.equal(defaultPayload.status, 'Enrolled');

    const studyingPayload = buildFriendProfilePayload({
      uid: 'Uid1',
      profile: { name: 'Ada', status: 'Enrolled' },
      presenceStatus: 'studying',
    });
    assert.equal(studyingPayload.status, 'studying');

    const hiddenByPrefPayload = buildFriendProfilePayload({
      uid: 'Uid1',
      profile: { name: 'Ada', status: 'Enrolled', preferences: { hideLiveStatus: true } },
    });
    assert.equal(hiddenByPrefPayload.status, 'offline');
  });

  it('updates live and cleared squad member status cleanly via setMemberLiveStatus and clearMemberLiveStatus', async () => {
    const events = [];
    const ops = {
      setPresenceDoc: async (squadId, uid, docData) => {
        events.push({ op: 'setPresence', squadId, uid, docData });
      },
      deletePresenceDoc: async (squadId, uid) => {
        events.push({ op: 'deletePresence', squadId, uid });
      },
      setMemberDoc: async (squadId, uid, patch) => {
        events.push({ op: 'setMember', squadId, uid, patch });
      },
    };

    await setMemberLiveStatus('sq-1', {
      uid: 'Uid1',
      displayName: '<b>Ada</b>',
      subject: '<script>x()</script>Calculus',
      ops,
    });
    assert.equal(events[0].op, 'setPresence');
    assert.equal(events[0].docData.subject, 'Calculus');
    assert.equal(events[1].op, 'setMember');
    assert.equal(events[1].patch.status, 'live');
    assert.equal(events[1].patch.liveSubject, 'Calculus');

    events.length = 0;
    await clearMemberLiveStatus('sq-1', 'Uid1', 'offline', ops);
    assert.equal(events[0].op, 'deletePresence');
    assert.equal(events[1].op, 'setMember');
    assert.equal(events[1].patch.status, 'offline');
    assert.equal(events[1].patch.liveSubject, null);
    assert.equal(events[1].patch.liveStartedAt, null);

    events.length = 0;
    await clearMemberLiveStatus('sq-1', 'Uid1', undefined, ops);
    assert.equal(events[1].patch.status, 'online');
  });
});



