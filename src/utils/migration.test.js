import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  migrateLegacyUserDoc,
  migrateLegacySquadsForUser,
  runOneTimeLegacyMigration,
} from '../lib/migrationService.js';

describe('One-Time Legacy Email-to-UID Migration Service (Milestone 2)', () => {
  it('migrates legacy /users/<emailSlug> doc to /users/<uid>, strips passwordHash, and deletes legacy doc', async () => {
    const store = new Map([
      [
        'users/alex.rossi@uni.edu',
        {
          uid: 'alex.rossi@uni.edu',
          email: 'Alex.Rossi@Uni.EDU',
          name: 'Alex Rossi',
          passwordHash: 'pbkdf2$secret$hash',
          courses: [{ id: 'c1', title: 'Analisi 1' }],
        },
      ],
    ]);
    const deletedPaths = [];
    const writes = [];

    const ops = {
      async getUserDoc(docId) {
        return store.get(`users/${docId}`) || null;
      },
      async setUserDoc(docId, data) {
        writes.push({ docId, data });
        store.set(`users/${docId}`, data);
      },
      async deleteUserDoc(docId) {
        deletedPaths.push(`users/${docId}`);
        store.delete(`users/${docId}`);
      },
    };

    const res = await migrateLegacyUserDoc({
      uid: 'UidAlex99',
      email: 'Alex.Rossi@Uni.EDU',
      ops,
    });

    assert.equal(res.migrated, true);
    assert.equal(res.deletedLegacy, true);
    assert.equal(writes.length, 1);
    assert.equal(writes[0].docId, 'UidAlex99');
    assert.equal(writes[0].data.uid, 'UidAlex99');
    assert.equal(writes[0].data.email, 'alex.rossi@uni.edu');
    assert.equal(writes[0].data.migratedFromEmailId, 'alex.rossi@uni.edu');
    assert.equal('passwordHash' in writes[0].data, false);
    assert.deepEqual(writes[0].data.courses, [{ id: 'c1', title: 'Analisi 1' }]);
    assert.deepEqual(deletedPaths, ['users/alex.rossi@uni.edu']);
  });

  it('is idempotent and never overwrites an existing /users/<uid> document', async () => {
    const existingNew = { uid: 'UidAlex99', name: 'New Workspace', courses: [{ id: 'new-1' }] };
    const store = new Map([
      ['users/UidAlex99', existingNew],
      ['users/alex@uni.edu', { uid: 'alex@uni.edu', name: 'Stale Old Workspace', passwordHash: 'old' }],
    ]);
    let setCalled = 0;

    const ops = {
      async getUserDoc(docId) {
        return store.get(`users/${docId}`) || null;
      },
      async setUserDoc() {
        setCalled += 1;
      },
      async deleteUserDoc() {},
    };

    const res = await migrateLegacyUserDoc({
      uid: 'UidAlex99',
      email: 'alex@uni.edu',
      ops,
    });

    assert.equal(res.migrated, false);
    assert.equal(setCalled, 0);
    assert.deepEqual(store.get('users/UidAlex99'), existingNew);
  });

  it('propagates transient getUserDoc(uid) read errors and strips unknown legacy fields + recreates /squadInvites/{code}', async () => {
    await assert.rejects(
      () =>
        migrateLegacyUserDoc({
          uid: 'UidAlex99',
          email: 'alex@uni.edu',
          ops: {
            getUserDoc: async () => {
              throw new Error('unavailable');
            },
            setUserDoc: async () => {},
            deleteUserDoc: async () => {},
          },
        }),
      /unavailable/
    );

    const written = [];
    await migrateLegacyUserDoc({
      uid: 'UidAlex99',
      email: 'alex@uni.edu',
      ops: {
        getUserDoc: async (id) =>
          id === 'alex@uni.edu'
            ? {
                name: 'Matteo',
                displayName: 'ShouldBeStripped',
                photoURL: 'https://stale.example/a.png',
                passwordHash: 'secret',
              }
            : null,
        setUserDoc: async (_id, data) => written.push(data),
        deleteUserDoc: async () => {},
      },
    });
    assert.equal('displayName' in written[0], false);
    assert.equal('photoURL' in written[0], false);
    assert.equal('passwordHash' in written[0], false);

    const createdInvites = [];
    await migrateLegacySquadsForUser({
      uid: 'UidAlex99',
      email: 'alex@uni.edu',
      ops: {
        querySquadsByMember: async () => [
          {
            id: 'sq-inv',
            code: 'ABC123',
            createdBy: 'alex@uni.edu',
            memberUids: ['alex@uni.edu'],
          },
        ],
        updateSquadDoc: async () => {},
        getSquadMember: async () => null,
        setSquadMember: async () => {},
        deleteSquadMember: async () => {},
        getSquadPresence: async () => null,
        setSquadPresence: async () => {},
        deleteSquadPresence: async () => {},
        ensureSquadInvite: async (code, squadId, createdBy) =>
          createdInvites.push({ code, squadId, createdBy }),
      },
    });
    assert.deepEqual(createdInvites, [
      { code: 'ABC123', squadId: 'sq-inv', createdBy: 'UidAlex99' },
    ]);
  });

  it('migrates legacy email-keyed Squads, transferring createdBy + memberUids BEFORE subdocs and cleanup', async () => {
    const callOrder = [];
    const squadDoc = {
      id: 'sq-1',
      name: 'Meccanica',
      createdBy: 'alex@uni.edu',
      memberUids: ['alex@uni.edu', 'UidFriend2'],
      memberCount: 2,
      nextSession: {
        title: 'Review',
        when: 'Fri 10:00',
        attendees: ['Matteo', 'Friend'],
        attendeeUids: ['alex@uni.edu', 'UidFriend2'],
      },
    };
    const legacyMember = { uid: 'alex@uni.edu', displayName: 'Alex', elo: 1200 };
    const legacyPresence = { uid: 'alex@uni.edu', status: 'live', subject: 'Analisi 1' };

    const ops = {
      async querySquadsByMember(legacyId) {
        assert.equal(legacyId, 'alex@uni.edu');
        return [structuredClone(squadDoc)];
      },
      async updateSquadDoc(squadId, patch) {
        callOrder.push({ step: 'updateSquadDoc', squadId, patch });
      },
      async getSquadMember(squadId, memberId) {
        if (memberId === 'alex@uni.edu') return structuredClone(legacyMember);
        return null;
      },
      async setSquadMember(squadId, memberId, data) {
        callOrder.push({ step: 'setSquadMember', squadId, memberId, data });
      },
      async deleteSquadMember(squadId, memberId) {
        callOrder.push({ step: 'deleteSquadMember', squadId, memberId });
      },
      async getSquadPresence(squadId, memberId) {
        if (memberId === 'alex@uni.edu') return structuredClone(legacyPresence);
        return null;
      },
      async setSquadPresence(squadId, memberId, data) {
        callOrder.push({ step: 'setSquadPresence', squadId, memberId, data });
      },
      async deleteSquadPresence(squadId, memberId) {
        callOrder.push({ step: 'deleteSquadPresence', squadId, memberId });
      },
    };

    const res = await migrateLegacySquadsForUser({
      uid: 'UidAlex99',
      email: 'alex@uni.edu',
      ops,
    });

    assert.deepEqual(res.migratedSquadIds, ['sq-1']);
    const stepNames = callOrder.map((c) => c.step);
    // First squad update grants uid ownership/membership BEFORE touching members/presence
    assert.equal(stepNames[0], 'updateSquadDoc');
    assert.equal(callOrder[0].patch.createdBy, 'UidAlex99');
    assert.ok(callOrder[0].patch.addMemberUids.includes('UidAlex99'));

    const setMemberIdx = callOrder.findIndex((c) => c.step === 'setSquadMember');
    const delMemberIdx = callOrder.findIndex((c) => c.step === 'deleteSquadMember');
    const finalSquadUpdateIdx = callOrder.length - 1;
    assert.ok(setMemberIdx > 0 && delMemberIdx > setMemberIdx);
    assert.equal(callOrder[finalSquadUpdateIdx].step, 'updateSquadDoc');
    assert.deepEqual(callOrder[finalSquadUpdateIdx].patch.removeMemberUids, ['alex@uni.edu']);
    assert.deepEqual(callOrder[finalSquadUpdateIdx].patch.nextSession.attendeeUids, [
      'UidFriend2',
      'UidAlex99',
    ]);
  });

  it('runOneTimeLegacyMigration orchestrates user doc, squad migration, and friendProfile lookup sync', async () => {
    const syncCalls = [];
    const res = await runOneTimeLegacyMigration({
      authUser: { uid: 'UidAlex99', email: 'alex@uni.edu', displayName: 'Alex' },
      profile: { name: 'Alex' },
      courses: [],
      studyLogs: [],
      assignments: [],
      ops: {
        getUserDoc: async (id) =>
          id === 'alex@uni.edu' ? { name: 'Alex', email: 'alex@uni.edu' } : null,
        setUserDoc: async () => {},
        deleteUserDoc: async () => {},
        querySquadsByMember: async () => [],
        syncFriendProfileAndLookup: async (arg) => {
          syncCalls.push(arg);
        },
      },
    });

    assert.equal(res.userMigrated, true);
    assert.equal(syncCalls.length, 1);
    assert.equal(syncCalls[0].uid, 'UidAlex99');
    assert.equal(syncCalls[0].email, 'alex@uni.edu');
  });
});
