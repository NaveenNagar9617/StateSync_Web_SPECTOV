import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { closeUserDb, getUserDb } from '../db/dexieDb';
import type { SyncRequestPayload, SyncResponsePayload } from '../api/types';
import { projectDashboardState } from './projection';
import {
  countActivePendingOpsForUser,
  countUnsentOpsForUser,
  enqueueOutboxEdit,
  loadWorkspaceLocalState,
  syncWorkspaceOnce,
  type SyncTransport,
} from './syncEngine';

describe('Phase 3 Dexie outbox, sync engine, and projection tests', () => {
  const userId = 'user-test-1';
  const wsId = 'ws-test-1';
  const deviceId = 'dev-test-1';

  beforeEach(async () => {
    closeUserDb(userId);
    const db = getUserDb(userId);
    await db.delete();
    closeUserDb(userId);
  });

  it('five offline edits to one field merge into one op with no false conflict', async () => {
    const db = getUserDb(userId);
    await db.fields.put({ workspaceId: wsId, path: 'dashboard/title', value: 'Initial', version: 1, seq: 1 });
    await db.meta.put({ workspaceId: wsId, lastSeq: 1, role: 'OWNER' });

    for (let i = 1; i <= 5; i++) {
      await enqueueOutboxEdit(db, wsId, {
        type: 'SET',
        path: 'dashboard/title',
        value: `Draft Title ${i}`,
      });
    }

    const outbox = await db.outbox.where('workspaceId').equals(wsId).toArray();
    expect(outbox).toHaveLength(1);
    expect(outbox[0].status).toBe('PENDING');
    expect(outbox[0].baseVersion).toBe(1);
    expect(outbox[0].value).toBe('Draft Title 5');

    let capturedPayload: SyncRequestPayload | null = null;
    const transport: SyncTransport = {
      async sync(_id, payload) {
        capturedPayload = payload;
        return {
          results: [{ opId: payload.ops[0].opId, status: 'APPLIED', newVersion: 2, reason: null }],
          changes: [{ path: 'dashboard/title', value: 'Draft Title 5', version: 2, seq: 2 }],
          latestSeq: 2,
          role: 'OWNER',
        };
      },
    };

    const res = await syncWorkspaceOnce(db, wsId, deviceId, transport);
    expect(capturedPayload!.ops).toHaveLength(1);
    expect(res.remainingPendingCount).toBe(0);

    const remainingOutbox = await db.outbox.where('workspaceId').equals(wsId).toArray();
    expect(remainingOutbox).toHaveLength(0);
    const field = await db.fields.get([wsId, 'dashboard/title']);
    expect(field?.version).toBe(2);
    expect(field?.value).toBe('Draft Title 5');
  });

  it('editing during a push keeps INFLIGHT immutable and updates PENDING baseVersion without false conflict', async () => {
    const db = getUserDb(userId);
    await db.fields.put({ workspaceId: wsId, path: 'dashboard/title', value: 'V1', version: 1, seq: 1 });
    await db.meta.put({ workspaceId: wsId, lastSeq: 1, role: 'OWNER' });

    const op1 = await enqueueOutboxEdit(db, wsId, {
      type: 'SET',
      path: 'dashboard/title',
      value: 'V2',
    });

    let resolvePush!: (val: SyncResponsePayload) => void;
    let pushStartedResolve!: () => void;
    const pushStarted = new Promise<void>((r) => {
      pushStartedResolve = r;
    });

    const sentPayloads: SyncRequestPayload[] = [];
    const transport: SyncTransport = {
      async sync(_id, payload) {
        sentPayloads.push(payload);
        if (sentPayloads.length === 1) {
          pushStartedResolve();
          return new Promise<SyncResponsePayload>((r) => {
            resolvePush = r;
          });
        }
        return {
          results: [{ opId: payload.ops[0].opId, status: 'APPLIED', newVersion: 3, reason: null }],
          changes: [{ path: 'dashboard/title', value: 'V3', version: 3, seq: 3 }],
          latestSeq: 3,
          role: 'OWNER',
        };
      },
    };

    const firstPushPromise = syncWorkspaceOnce(db, wsId, deviceId, transport);
    await pushStarted;

    // Edit while op1 is INFLIGHT
    const op2 = await enqueueOutboxEdit(db, wsId, {
      type: 'SET',
      path: 'dashboard/title',
      value: 'V3',
    });
    expect(op2.opId).not.toBe(op1.opId);
    expect(op2.baseVersion).toBe(1);

    // INFLIGHT op1 was not mutated
    const inflightRow = await db.outbox.get(op1.opId);
    expect(inflightRow?.status).toBe('INFLIGHT');
    expect(inflightRow?.value).toBe('V2');

    // Finish op1 push -> op2's baseVersion must be bumped to 2
    resolvePush({
      results: [{ opId: op1.opId, status: 'APPLIED', newVersion: 2, reason: null }],
      changes: [{ path: 'dashboard/title', value: 'V2', version: 2, seq: 2 }],
      latestSeq: 2,
      role: 'OWNER',
    });

    const push1Result = await firstPushPromise;
    expect(push1Result.remainingPendingCount).toBe(1);

    const updatedOp2 = await db.outbox.get(op2.opId);
    expect(updatedOp2?.baseVersion).toBe(2);

    // Second sync pushes op2 with baseVersion=2 -> APPLIED
    await syncWorkspaceOnce(db, wsId, deviceId, transport);
    expect(sentPayloads[1].ops[0].baseVersion).toBe(2);
    expect(sentPayloads[1].ops[0].value).toBe('V3');
  });

  it('never updates a pending op baseVersion from another device change', async () => {
    const db = getUserDb(userId);
    await db.fields.put({ workspaceId: wsId, path: 'dashboard/title', value: 'V1', version: 1, seq: 1 });
    await db.meta.put({ workspaceId: wsId, lastSeq: 1, role: 'OWNER' });

    let resolveSync!: (val: SyncResponsePayload) => void;
    let startedResolve!: () => void;
    const syncStarted = new Promise<void>((r) => {
      startedResolve = r;
    });

    // Trigger a pull sync (0 ops) that pauses while user edits title locally
    const pullPromise = syncWorkspaceOnce(db, wsId, deviceId, {
      async sync() {
        startedResolve();
        return new Promise<SyncResponsePayload>((r) => {
          resolveSync = r;
        });
      },
    });
    await syncStarted;

    const pendingOp = await enqueueOutboxEdit(db, wsId, {
      type: 'SET',
      path: 'dashboard/title',
      value: 'My Offline Title',
    });
    expect(pendingOp.baseVersion).toBe(1);

    // Server responds with another device's edit to dashboard/title at version 5
    resolveSync({
      results: [],
      changes: [{ path: 'dashboard/title', value: 'Remote V5', version: 5, seq: 5 }],
      latestSeq: 5,
      role: 'OWNER',
    });
    await pullPromise;

    const after = await db.outbox.get(pendingOp.opId);
    expect(after?.status).toBe('PENDING');
    expect(after?.baseVersion).toBe(1);
    const serverField = await db.fields.get([wsId, 'dashboard/title']);
    expect(serverField?.version).toBe(5);
  });

  it('offline edit survives closing and reopening Dexie database (simulated tab close)', async () => {
    let db = getUserDb(userId);
    await db.fields.put({ workspaceId: wsId, path: 'dashboard/title', value: 'Server Title', version: 1, seq: 1 });
    await db.meta.put({ workspaceId: wsId, lastSeq: 1, role: 'OWNER' });

    await enqueueOutboxEdit(db, wsId, {
      type: 'SET',
      path: 'dashboard/title',
      value: 'Offline Tab Edit',
    });

    // Close DB (simulating tab close) and reopen fresh Dexie handle
    closeUserDb(userId);
    db = getUserDb(userId);

    const local = await loadWorkspaceLocalState(db, wsId);
    expect(local.outbox).toHaveLength(1);
    const projected = projectDashboardState(local.fields, local.outbox, local.conflicts);
    expect(projected.title).toBe('Offline Tab Edit');
  });

  it('resends leftover INFLIGHT ops with identical opId on startup', async () => {
    const db = getUserDb(userId);
    const inflightId = '11111111-1111-4111-8111-111111111111';
    await db.meta.put({ workspaceId: wsId, lastSeq: 1, role: 'OWNER' });
    await db.outbox.put({
      opId: inflightId,
      workspaceId: wsId,
      type: 'SET',
      path: 'dashboard/title',
      value: 'Recovered Edit',
      baseVersion: 1,
      baseSeq: 1,
      status: 'INFLIGHT',
      reason: null,
      createdAt: 1000,
    });

    const resentIds: string[] = [];
    await syncWorkspaceOnce(db, wsId, deviceId, {
      async sync(_id, payload) {
        for (const o of payload.ops) resentIds.push(o.opId);
        return {
          results: [{ opId: inflightId, status: 'APPLIED', newVersion: 2, reason: null }],
          changes: [{ path: 'dashboard/title', value: 'Recovered Edit', version: 2, seq: 2 }],
          latestSeq: 2,
          role: 'OWNER',
        };
      },
    });

    expect(resentIds).toEqual([inflightId]);
    expect(await db.outbox.count()).toBe(0);
  });

  it('counts unsent and active pending ops cleanly for logout warning and heartbeat', async () => {
    const db = getUserDb(userId);
    expect(await countUnsentOpsForUser(db)).toBe(0);
    expect(await countActivePendingOpsForUser(db)).toBe(0);

    await enqueueOutboxEdit(db, wsId, { type: 'SET', path: 'dashboard/title', value: 'Pending 1' });
    await db.outbox.put({
      opId: '22222222-2222-4222-8222-222222222222',
      workspaceId: wsId,
      type: 'SET',
      path: 'dashboard/dataSource',
      value: 'sales',
      baseVersion: 0,
      baseSeq: 1,
      status: 'REJECTED',
      reason: 'VIEWER',
      createdAt: 2000,
    });

    expect(await countUnsentOpsForUser(db)).toBe(2);
    expect(await countActivePendingOpsForUser(db)).toBe(1);
  });
});
