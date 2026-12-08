import Dexie, { type Table } from 'dexie';
import type { Role } from '../api/types';
import type { ConflictRecord, OutboxOpRecord } from '../sync/projection';

export interface DexieFieldRow {
  workspaceId: string;
  path: string;
  value: unknown;
  version: number;
  seq: number;
}

export interface DexieSessionRow {
  workspaceId: string;
  deviceId: string;
  state: unknown;
  clientRev: number;
  updatedAt: string;
  dirty?: number;
}

export interface DexieMetaRow {
  workspaceId: string;
  lastSeq: number;
  role: Role;
  dismissedResumeKey?: string;
}

export class StateSyncDb extends Dexie {
  fields!: Table<DexieFieldRow, [string, string]>;
  outbox!: Table<OutboxOpRecord, string>;
  conflicts!: Table<ConflictRecord, string>;
  sessions!: Table<DexieSessionRow, [string, string]>;
  meta!: Table<DexieMetaRow, string>;

  constructor(userId: string) {
    super(`statesync_user_${userId}`);
    this.version(1).stores({
      fields: '[workspaceId+path], workspaceId',
      outbox: 'opId, workspaceId, [workspaceId+status], [workspaceId+path+status], createdAt',
      conflicts: 'id, workspaceId, [workspaceId+resolvedAt]',
      sessions: '[workspaceId+deviceId], workspaceId',
      meta: 'workspaceId',
    });
    this.version(2).stores({
      fields: '[workspaceId+path], workspaceId',
      outbox: 'opId, workspaceId, status, [workspaceId+status], [workspaceId+path+status], createdAt',
      conflicts: 'id, workspaceId, [workspaceId+resolvedAt]',
      sessions: '[workspaceId+deviceId], workspaceId',
      meta: 'workspaceId',
    });
  }
}

const dbCache = new Map<string, StateSyncDb>();

export function getUserDb(userId: string): StateSyncDb {
  let existing = dbCache.get(userId);
  if (!existing || !existing.isOpen()) {
    existing = new StateSyncDb(userId);
    dbCache.set(userId, existing);
  }
  return existing;
}

export function closeUserDb(userId: string): void {
  const existing = dbCache.get(userId);
  if (existing) {
    existing.close();
    dbCache.delete(userId);
  }
}
