import type {
  Role,
  SyncRequestPayload,
  SyncResponsePayload,
} from '../api/types';
import type { DexieFieldRow, StateSyncDb } from '../db/dexieDb';
import type { ConflictRecord, OutboxOpRecord } from './projection';

export interface SyncTransport {
  sync(workspaceId: string, payload: SyncRequestPayload): Promise<SyncResponsePayload>;
  fetchConflicts?(workspaceId: string): Promise<ConflictRecord[]>;
}

export interface PendingEditInput {
  type: 'SET' | 'DELETE';
  path: string;
  value: unknown;
  baseVersionOverride?: number;
}

const fallbackLockChains = new Map<string, Promise<unknown>>();

export async function withWorkspaceSyncLock<T>(
  lockName: string,
  fn: () => Promise<T>,
): Promise<T> {
  if (typeof navigator !== 'undefined' && navigator.locks?.request) {
    return navigator.locks.request(lockName, async () => fn());
  }
  const prev = fallbackLockChains.get(lockName) ?? Promise.resolve();
  const next = prev.then(fn, fn);
  fallbackLockChains.set(
    lockName,
    next.finally(() => {
      if (fallbackLockChains.get(lockName) === next) {
        fallbackLockChains.delete(lockName);
      }
    }),
  );
  return next;
}

export async function enqueueOutboxEdit(
  db: StateSyncDb,
  workspaceId: string,
  edit: PendingEditInput,
): Promise<OutboxOpRecord> {
  const [result] = await enqueueOutboxEdits(db, workspaceId, [edit]);
  return result;
}

export async function enqueueOutboxEdits(
  db: StateSyncDb,
  workspaceId: string,
  edits: PendingEditInput[],
): Promise<OutboxOpRecord[]> {
  return db.transaction('rw', db.fields, db.outbox, db.meta, async () => {
    const meta = await db.meta.get(workspaceId);
    const baseSeq = meta?.lastSeq ?? 0;
    const saved: OutboxOpRecord[] = [];

    for (let i = 0; i < edits.length; i++) {
      const edit = edits[i];
      const existingPending = await db.outbox
        .where('[workspaceId+path+status]')
        .equals([workspaceId, edit.path, 'PENDING'])
        .first();

      if (existingPending && existingPending.type === edit.type) {
        const updated: OutboxOpRecord = {
          ...existingPending,
          value: edit.value,
          createdAt: Date.now() + i,
        };
        await db.outbox.put(updated);
        saved.push(updated);
        continue;
      }

      // Never touch an INFLIGHT op; create a fresh PENDING op with confirmed field baseVersion
      const field = await db.fields.get([workspaceId, edit.path]);
      const baseVersion = edit.baseVersionOverride ?? field?.version ?? 0;
      const op: OutboxOpRecord = {
        opId: crypto.randomUUID(),
        workspaceId,
        type: edit.type,
        path: edit.path,
        value: edit.value,
        baseVersion,
        baseSeq,
        status: 'PENDING',
        reason: null,
        createdAt: Date.now() + i,
      };
      await db.outbox.put(op);
      saved.push(op);
    }

    return saved;
  });
}

export async function loadWorkspaceLocalState(
  db: StateSyncDb,
  workspaceId: string,
): Promise<{
  fields: DexieFieldRow[];
  outbox: OutboxOpRecord[];
  conflicts: ConflictRecord[];
  lastSeq: number;
  role: Role;
  dismissedResumeKey?: string;
}> {
  const [fields, outbox, conflicts, meta] = await Promise.all([
    db.fields.where('workspaceId').equals(workspaceId).toArray(),
    db.outbox.where('workspaceId').equals(workspaceId).sortBy('createdAt'),
    db.conflicts
      .where('workspaceId')
      .equals(workspaceId)
      .filter((c) => !c.resolvedAt)
      .toArray(),
    db.meta.get(workspaceId),
  ]);
  return {
    fields,
    outbox,
    conflicts,
    lastSeq: meta?.lastSeq ?? 0,
    role: meta?.role ?? 'VIEWER',
    dismissedResumeKey: meta?.dismissedResumeKey,
  };
}

export async function syncWorkspaceOnce(
  db: StateSyncDb,
  workspaceId: string,
  deviceId: string,
  transport: SyncTransport,
): Promise<{
  response: SyncResponsePayload;
  hasConflict: boolean;
  remainingPendingCount: number;
}> {
  return withWorkspaceSyncLock(`statesync-sync-${db.name}-${workspaceId}`, async () => {
    // Prepare batch inside transaction: keep INFLIGHT ops with same opId and promote PENDING -> INFLIGHT
    const { sinceSeq, opsToSend } = await db.transaction('rw', db.outbox, db.meta, async () => {
      const meta = await db.meta.get(workspaceId);
      const inflight = await db.outbox
        .where('[workspaceId+status]')
        .equals([workspaceId, 'INFLIGHT'])
        .sortBy('createdAt');
      const pending = await db.outbox
        .where('[workspaceId+status]')
        .equals([workspaceId, 'PENDING'])
        .sortBy('createdAt');

      for (const op of pending) {
        await db.outbox.put({ ...op, status: 'INFLIGHT' });
      }

      const combined = [...inflight, ...pending].sort((a, b) => a.createdAt - b.createdAt);
      return {
        sinceSeq: meta?.lastSeq ?? 0,
        opsToSend: combined,
      };
    });

    const response = await transport.sync(workspaceId, {
      deviceId,
      sinceSeq,
      ops: opsToSend.map((op) => ({
        opId: op.opId,
        type: op.type,
        path: op.path,
        value: op.value,
        baseVersion: op.baseVersion,
        baseSeq: op.baseSeq,
      })),
    });

    let hasConflict = false;
    const remainingPendingCount = await db.transaction(
      'rw',
      db.fields,
      db.outbox,
      db.meta,
      async () => {
        const appliedNewVersionByPath = new Map<string, number>();

        for (const res of response.results) {
          const op = await db.outbox.get(res.opId);
          if (!op) continue;

          if (res.status === 'APPLIED') {
            if (op.type === 'SET') {
              await db.fields.put({
                workspaceId,
                path: op.path,
                value: op.value,
                version: res.newVersion ?? op.baseVersion + 1,
                seq: response.latestSeq,
              });
            } else if (op.type === 'DELETE' && op.path.startsWith('widgets/')) {
              await db.fields.put({
                workspaceId,
                path: `${op.path}/_exists`,
                value: false,
                version: res.newVersion ?? op.baseVersion + 1,
                seq: response.latestSeq,
              });
            }
            await db.outbox.delete(op.opId);
            if (res.newVersion !== null && res.newVersion !== undefined) {
              appliedNewVersionByPath.set(op.path, res.newVersion);
            }
          } else if (res.status === 'CONFLICT') {
            hasConflict = true;
            await db.outbox.delete(op.opId);
          } else if (res.status === 'REJECTED') {
            await db.outbox.put({
              ...op,
              status: 'REJECTED',
              reason: res.reason ?? 'Rejected by server',
            });
          }
        }

        // Update baseVersion ONLY for PENDING ops on paths where THIS push applied an op.
        // Never update a pending op's baseVersion from another device's changes.
        for (const [path, newVersion] of appliedNewVersionByPath.entries()) {
          const pendingForPath = await db.outbox
            .where('[workspaceId+path+status]')
            .equals([workspaceId, path, 'PENDING'])
            .toArray();
          for (const pendingOp of pendingForPath) {
            await db.outbox.put({ ...pendingOp, baseVersion: newVersion });
          }
        }

        // Apply confirmed server changes
        for (const change of response.changes) {
          const existing = await db.fields.get([workspaceId, change.path]);
          if (!existing || change.seq >= existing.seq || change.version >= existing.version) {
            await db.fields.put({
              workspaceId,
              path: change.path,
              value: change.value,
              version: change.version,
              seq: change.seq,
            });
          }
        }

        const prevMeta = await db.meta.get(workspaceId);
        await db.meta.put({
          workspaceId,
          lastSeq: Math.max(prevMeta?.lastSeq ?? 0, response.latestSeq),
          role: response.role,
          dismissedResumeKey: prevMeta?.dismissedResumeKey,
        });

        return db.outbox
          .where('[workspaceId+status]')
          .equals([workspaceId, 'PENDING'])
          .count();
      },
    );

    if (transport.fetchConflicts) {
      try {
        const serverConflicts = await transport.fetchConflicts(workspaceId);
        await db.transaction('rw', db.conflicts, async () => {
          await db.conflicts.where('workspaceId').equals(workspaceId).delete();
          if (serverConflicts.length > 0) {
            await db.conflicts.bulkPut(serverConflicts);
          }
        });
      } catch {
        // Ignore if conflicts endpoint is unreachable right now; next sync retries
      }
    }

    return { response, hasConflict, remainingPendingCount };
  });
}

export async function countUnsentOpsForUser(db: StateSyncDb): Promise<number> {
  const all = await db.outbox.toArray();
  return all.filter(
    (op) => op.status === 'PENDING' || op.status === 'INFLIGHT' || op.status === 'REJECTED',
  ).length;
}

export async function countActivePendingOpsForUser(db: StateSyncDb): Promise<number> {
  const all = await db.outbox.toArray();
  return all.filter((op) => op.status === 'PENDING' || op.status === 'INFLIGHT').length;
}
