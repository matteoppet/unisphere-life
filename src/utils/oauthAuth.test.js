import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  getOAuthProviderKey,
  hasPasswordAuthProvider,
  isAcademicProfileComplete,
  isOAuthProviderUser,
  isUserAuthVerified,
  sanitizeExistingUserDocForRules,
  writeOnboardingUserDoc,
} from '../lib/authService.js';
import { deleteCurrentUserAccount } from '../lib/accountDeletionService.js';
import { computeWorkspaceMediaSummary } from './examEsoneri.js';

describe('OAuth provider & onboarding helpers', () => {
  it('identifies Google and GitHub OAuth providers and verification status', () => {
    const googleUser = {
      uid: 'g-1',
      emailVerified: true,
      providerData: [{ providerId: 'google.com' }],
    };
    const githubUnverifiedEmailUser = {
      uid: 'gh-1',
      emailVerified: false,
      providerData: [{ providerId: 'github.com' }],
    };
    const passwordUnverifiedUser = {
      uid: 'pw-1',
      emailVerified: false,
      providerData: [{ providerId: 'password' }],
    };
    const passwordVerifiedUser = {
      uid: 'pw-2',
      emailVerified: true,
      providerData: [{ providerId: 'password' }],
    };

    assert.equal(getOAuthProviderKey(googleUser), 'google');
    assert.equal(isOAuthProviderUser(googleUser), true);
    assert.equal(hasPasswordAuthProvider(googleUser), false);
    assert.equal(isUserAuthVerified(googleUser), true);

    assert.equal(getOAuthProviderKey(githubUnverifiedEmailUser), 'github');
    assert.equal(isOAuthProviderUser(githubUnverifiedEmailUser), true);
    assert.equal(hasPasswordAuthProvider(githubUnverifiedEmailUser), false);
    assert.equal(isUserAuthVerified(githubUnverifiedEmailUser), true);

    assert.equal(getOAuthProviderKey(passwordUnverifiedUser), null);
    assert.equal(isOAuthProviderUser(passwordUnverifiedUser), false);
    assert.equal(hasPasswordAuthProvider(passwordUnverifiedUser), true);
    assert.equal(isUserAuthVerified(passwordUnverifiedUser), false);
    assert.equal(isUserAuthVerified(passwordVerifiedUser), true);
    assert.equal(isUserAuthVerified(null), false);
  });

  it('checks academic profile completeness for OAuth onboarding', () => {
    assert.equal(isAcademicProfileComplete(null), false);
    assert.equal(isAcademicProfileComplete({}), false);
    assert.equal(isAcademicProfileComplete({ institution: 'Roma Tre', degreeName: '   ' }), false);
    assert.equal(isAcademicProfileComplete({ institution: '', degreeName: 'CS' }), false);
    assert.equal(
      isAcademicProfileComplete({ institution: 'Roma Tre', degreeName: 'Computer Science' }),
      true
    );
  });

  it('allows OAuth-only users (including GitHub without email) to delete their account without a password', async () => {
    const events = [];
    const res = await deleteCurrentUserAccount({
      authUser: {
        uid: 'gh-uid-99',
        email: '',
        displayName: 'Octo Student',
        providerData: [{ providerId: 'github.com' }],
      },
      password: '',
      cleanupActiveListeners: () => events.push('cleanup'),
      clearBrowserStorage: () => events.push('clearStorage'),
      ops: {
        reauthenticate: async (u) => events.push(`reauth:${u.uid}`),
        queryUserSquads: async () => [],
        deleteFriendshipsForUser: async (id) => events.push(`delFriendships:${id}`),
        deleteFriendLookup: async () => events.push('delLookup'),
        deleteFriendProfile: async (uid) => events.push(`delFriendProfile:${uid}`),
        deleteUserDoc: async (uid) => events.push(`delUser:${uid}`),
        deleteAuthUser: async (u) => events.push(`delAuth:${u.uid}`),
      },
    });

    assert.equal(res.ok, true);
    assert.deepEqual(events, [
      'reauth:gh-uid-99',
      'cleanup',
      'delFriendships:gh-uid-99',
      'delFriendProfile:gh-uid-99',
      'delUser:gh-uid-99',
      'delAuth:gh-uid-99',
      'clearStorage',
    ]);
  });

  it('classifies OAuth re-authentication popup errors cleanly during account deletion', async () => {
    const oauthUser = {
      uid: 'g-uid-42',
      email: 'student@uni.edu',
      displayName: 'Student',
      providerData: [{ providerId: 'google.com' }],
    };

    const cases = [
      {
        code: 'auth/popup-closed-by-user',
        expected: /popup was closed/i,
      },
      {
        code: 'auth/popup-blocked',
        expected: /pop-up was blocked/i,
      },
      {
        code: 'auth/user-mismatch',
        expected: /same account/i,
      },
    ];

    for (const testCase of cases) {
      const res = await deleteCurrentUserAccount({
        authUser: oauthUser,
        password: '',
        ops: {
          reauthenticate: async () => {
            const err = new Error('OAuth popup error');
            err.code = testCase.code;
            throw err;
          },
        },
      });
      assert.equal(res.ok, false);
      assert.match(res.error, testCase.expected);
    }
  });

  it('computes CFU and grade summary metrics for dashboard display across IT and US grading systems', () => {
    const itSummary = computeWorkspaceMediaSummary(
      [
        { id: 'e1', courseId: 'c1', completed: true, grade: 30 },
        { id: 'e2', courseId: 'c2', completed: true, grade: 24 },
        { id: 'e3', courseId: 'c3', completed: false, grade: null },
      ],
      [
        { id: 'c1', credits: 12 },
        { id: 'c2', credits: 6 },
        { id: 'c3', credits: 9 },
      ],
      'IT'
    );
    assert.equal(itSummary.totalGradedCFU, 18);
    assert.equal(itSummary.gradedExamsCount, 2);
    assert.equal(itSummary.weightedAverage, 28);
    assert.equal(itSummary.primaryAverageText, '28 / 30');
    assert.match(itSummary.secondarySummaryText, /102\.67/);

    const usSummary = computeWorkspaceMediaSummary(
      [{ id: 'e4', courseId: 'c4', completed: true, grade: 3.7 }],
      [{ id: 'c4', credits: 4 }],
      'US'
    );
    assert.equal(usSummary.totalGradedCFU, 4);
    assert.equal(usSummary.gradedExamsCount, 1);
    assert.equal(usSummary.weightedAverage, 3.7);
    assert.equal(usSummary.primaryAverageText, '3.70 / 4.0');
  });

  it('sanitizes existing user documents for Firestore rules without keeping passwordHash, unknown keys, or invalid email', () => {
    const cleaned = sanitizeExistingUserDocForRules({
      uid: 'uid-1',
      email: null,
      name: 'Matteo',
      passwordHash: 'pbkdf2$100000$abc$def',
      unknownLegacyKey: 'drop-me',
      totalTargetCFU: 9999,
      weeklyGoalHours: -5,
      enrolledYear: 2025,
      courses: [{ id: 'c1', title: 'Analisi 1' }],
      studyLogs: [{ id: 'l1', courseName: 'Analisi 1' }],
      assignments: [{ id: 'a1', title: 'Exam' }],
      squadIds: ['sq-1'],
      preferences: { theme: 'dark', injected: 'bad' },
      createdAt: '2026-10-01T10:00:00.000Z',
    });

    assert.equal('passwordHash' in cleaned, false);
    assert.equal('unknownLegacyKey' in cleaned, false);
    assert.equal('email' in cleaned, false);
    assert.equal(cleaned.totalTargetCFU, 1000);
    assert.equal(cleaned.weeklyGoalHours, 0);
    assert.equal(cleaned.enrolledYear, 2025);
    assert.deepEqual(cleaned.courses, [{ id: 'c1', title: 'Analisi 1' }]);
    assert.deepEqual(cleaned.studyLogs, [{ id: 'l1', courseName: 'Analisi 1' }]);
    assert.deepEqual(cleaned.assignments, [{ id: 'a1', title: 'Exam' }]);
    assert.deepEqual(cleaned.squadIds, ['sq-1']);
    assert.equal(cleaned.preferences.theme, 'dark');
    assert.equal('injected' in cleaned.preferences, false);
    assert.equal(cleaned.createdAt, '2026-10-01T10:00:00.000Z');

    const shortEmailCleaned = sanitizeExistingUserDocForRules({ email: 'a@b' });
    assert.equal('email' in shortEmailCleaned, false);
  });

  it('writes onboarding profile in Tier 1 merge, Tier 2 non-merge cleanup, Tier 3 compat fallback, and propagates non-permission errors', async () => {
    const baseRecord = {
      uid: 'uid-1',
      authUid: 'uid-1',
      email: 'matteo@example.com',
      name: 'Matteo',
      authProvider: 'google',
      emailVerified: true,
      country: 'IT',
      customGrading: null,
      degreeName: 'Test',
      institution: 'Gest',
      degreeLevel: '3 years',
      degreeType: 'Laurea Triennale',
      totalTargetCFU: 180,
      academicYear: 'Year 1',
      updatedAt: 1796881500000,
    };

    // Tier 1 success
    const tier1Calls = [];
    const res1 = await writeOnboardingUserDoc({
      newRecord: baseRecord,
      existingDoc: null,
      setUserDoc: async (data, options) => {
        tier1Calls.push({ data, options });
      },
    });
    assert.equal(res1.tier, 1);
    assert.equal(tier1Calls.length, 1);
    assert.deepEqual(tier1Calls[0].options, { merge: true });

    // Tier 2 non-merge fallback strips disallowed legacy fields and preserves courses + createdAt
    const tier2Calls = [];
    const res2 = await writeOnboardingUserDoc({
      newRecord: baseRecord,
      existingDoc: {
        uid: 'uid-1',
        passwordHash: 'legacy-hash',
        legacyFlag: true,
        courses: [{ id: 'c1', title: 'Algebra' }],
        createdAt: '2026-09-01T00:00:00.000Z',
      },
      setUserDoc: async (data, options) => {
        tier2Calls.push({ data, options });
        if (options?.merge) {
          const err = new Error('Missing or insufficient permissions.');
          err.code = 'permission-denied';
          throw err;
        }
      },
    });
    assert.equal(res2.tier, 2);
    assert.equal(tier2Calls.length, 2);
    assert.equal(tier2Calls[1].options, undefined);
    assert.equal('passwordHash' in tier2Calls[1].data, false);
    assert.equal('legacyFlag' in tier2Calls[1].data, false);
    assert.deepEqual(tier2Calls[1].data.courses, [{ id: 'c1', title: 'Algebra' }]);
    assert.equal(tier2Calls[1].data.createdAt, '2026-09-01T00:00:00.000Z');

    // Falsy existing createdAt (e.g. "", 0, null) or invalid existing createdAt preserves/omits without overwriting
    for (const falsyCreatedAt of ['', 0, null]) {
      const falsyCalls = [];
      await writeOnboardingUserDoc({
        newRecord: { ...baseRecord, createdAt: '2026-12-10T00:00:00.000Z' },
        existingDoc: { uid: 'uid-1', createdAt: falsyCreatedAt },
        setUserDoc: async (data, options) => {
          falsyCalls.push({ data, options });
          if (options?.merge) {
            const err = new Error('Missing or insufficient permissions.');
            err.code = 'permission-denied';
            throw err;
          }
        },
      });
      assert.equal(falsyCalls[1].data.createdAt, falsyCreatedAt);
    }

    const invalidCreatedAtCalls = [];
    await writeOnboardingUserDoc({
      newRecord: { ...baseRecord, createdAt: '2026-12-10T00:00:00.000Z' },
      existingDoc: { uid: 'uid-1', createdAt: { invalid: true } },
      setUserDoc: async (data, options) => {
        invalidCreatedAtCalls.push({ data, options });
        if (options?.merge) {
          const err = new Error('Missing or insufficient permissions.');
          err.code = 'permission-denied';
          throw err;
        }
      },
    });
    assert.equal('createdAt' in invalidCreatedAtCalls[1].data, false);

    // Tier 3 compat fallback omits country, customGrading, preferences
    const tier3Calls = [];
    const res3 = await writeOnboardingUserDoc({
      newRecord: { ...baseRecord, preferences: { theme: 'dark' } },
      existingDoc: null,
      setUserDoc: async (data, options) => {
        tier3Calls.push({ data, options });
        if (tier3Calls.length <= 2) {
          const err = new Error('Missing or insufficient permissions.');
          err.code = 'permission-denied';
          throw err;
        }
      },
    });
    assert.equal(res3.tier, 3);
    assert.equal(tier3Calls.length, 3);
    assert.equal('country' in tier3Calls[2].data, false);
    assert.equal('customGrading' in tier3Calls[2].data, false);
    assert.equal('preferences' in tier3Calls[2].data, false);

    // Non-permission-denied errors propagate immediately without retrying
    let attempts = 0;
    await assert.rejects(
      () =>
        writeOnboardingUserDoc({
          newRecord: baseRecord,
          existingDoc: null,
          setUserDoc: async () => {
            attempts += 1;
            const err = new Error('Service unavailable');
            err.code = 'unavailable';
            throw err;
          },
        }),
      /Service unavailable/
    );
    assert.equal(attempts, 1);
  });

  it('keeps OAuth onboarding payload keys allowlisted and authEmail() token-safe in firestore.rules', () => {
    const repoRoot = path.resolve(import.meta.dirname || '.', '../..');
    const rules = fs.readFileSync(path.join(repoRoot, 'firestore.rules'), 'utf8');

    const userPayloadMatch = rules.match(
      /function isValidUserPayload\(data,\s*userId\)\s*\{[\s\S]*?let allowedKeys = \[([\s\S]*?)\];/
    );
    assert.ok(userPayloadMatch, 'isValidUserPayload allowedKeys list must exist');
    const allowedKeys = Array.from(userPayloadMatch[1].matchAll(/'([^']+)'/g)).map((m) => m[1]);
    const allowedSet = new Set(allowedKeys);

    const oauthPayloadKeys = [
      'uid',
      'authUid',
      'email',
      'name',
      'studentId',
      'authProvider',
      'emailVerified',
      'avatarUrl',
      'country',
      'customGrading',
      'degreeName',
      'institution',
      'degreeLevel',
      'degreeType',
      'totalTargetCFU',
      'academicYear',
      'courses',
      'studyLogs',
      'assignments',
      'quickNotes',
      'checklist',
      'resourceLinks',
      'createdAt',
      'updatedAt',
    ];
    for (const key of oauthPayloadKeys) {
      assert.ok(allowedSet.has(key), `firestore.rules isValidUserPayload must allowlist ${key}`);
    }

    const authEmailMatch = rules.match(/function authEmail\(\)\s*\{[\s\S]*?\n\s*\}/);
    assert.ok(authEmailMatch, 'authEmail() helper must exist in firestore.rules');
    assert.match(authEmailMatch[0], /'email' in request\.auth\.token/);
  });
});
