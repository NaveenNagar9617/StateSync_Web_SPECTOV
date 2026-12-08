import { create } from 'zustand';
import { ApiHttpError, authApi, workspaceApi } from '../api/client';
import type {
  DataSourceId,
  DeviceSessionView,
  DeviceSummary,
  PendingPublishAction,
  Role,
  SessionStatePayload,
  UserSummary,
  WidgetDraft,
  WidgetType,
  WorkspaceSummary,
} from '../api/types';
import { DATASETS } from '../data/datasets';
import { closeUserDb, getUserDb } from '../db/dexieDb';
import {
  buildRestoredSession,
  makeResumeKey,
  pickLatestOtherDeviceSession,
} from '../sync/sessionHelper';
import {
  computeOrderBetween,
  projectDashboardState,
  WIDGET_COLORS,
  type ConflictRecord,
  type DashboardView,
  type FieldRecord,
  type OutboxOpRecord,
} from '../sync/projection';
import {
  countActivePendingOpsForUser,
  countUnsentOpsForUser,
  enqueueOutboxEdits,
  loadWorkspaceLocalState,
  syncWorkspaceOnce,
  type PendingEditInput,
  type SyncTransport,
} from '../sync/syncEngine';
import { RealtimeWsClient, type WsNotice } from '../sync/wsClient';

export type { WidgetDraft, PendingPublishAction };

interface StoredAuth {
  token: string;
  user: UserSummary;
  device: DeviceSummary | null;
}

const AUTH_STORAGE_KEY = 'statesync.auth.v1';
const DEVICE_STORAGE_PREFIX = 'statesync.device.';
const MANUAL_OFFLINE_KEY = 'statesync.manualOffline.v1';

function loadManualOffline(): boolean {
  try {
    return localStorage.getItem(MANUAL_OFFLINE_KEY) === 'true';
  } catch {
    return false;
  }
}

function loadStoredAuth(): StoredAuth | null {
  try {
    const raw = localStorage.getItem(AUTH_STORAGE_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as StoredAuth;
  } catch {
    return null;
  }
}

function saveStoredAuth(auth: StoredAuth | null) {
  if (!auth) {
    localStorage.removeItem(AUTH_STORAGE_KEY);
    return;
  }
  localStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(auth));
  if (auth.device) {
    localStorage.setItem(`${DEVICE_STORAGE_PREFIX}${auth.user.id}`, JSON.stringify(auth.device));
  }
}

export function getSavedDeviceForUser(userId: string): DeviceSummary | null {
  try {
    const raw = localStorage.getItem(`${DEVICE_STORAGE_PREFIX}${userId}`);
    return raw ? (JSON.parse(raw) as DeviceSummary) : null;
  } catch {
    return null;
  }
}

interface AppState {
  token: string | null;
  user: UserSummary | null;
  device: DeviceSummary | null;
  authExpired: boolean;

  browserOnline: boolean;
  manualOffline: boolean;
  isSyncing: boolean;
  syncError: string | null;
  backoffAttempt: number;

  workspaces: WorkspaceSummary[];
  workspacesLoading: boolean;
  workspacesError: string | null;

  activeWorkspaceId: string | null;
  activeRole: Role;
  lastSeq: number;
  confirmedFields: FieldRecord[];
  outboxOps: OutboxOpRecord[];
  conflicts: ConflictRecord[];
  dashboard: DashboardView;

  currentRoute: string;
  wizardStep: 1 | 2 | 3 | 4;
  selectedWidgetId: string | null;
  openPanel: string | null;
  drafts: Record<string, WidgetDraft>;
  pendingAction: PendingPublishAction;

  remoteSessions: DeviceSessionView[];
  resumeCandidate: DeviceSessionView | null;
  dismissedResumeKey?: string;
  resumeNotice: string | null;
  scrollToWidgetId: string | null;

  workspaceLoading: boolean;
  workspaceError: string | null;
  lastNoticeTick: number;
  conflictDialogOpen: boolean;
  resolvingConflict: boolean;
  conflictError: string | null;
  publishing: boolean;
  publishError: string | null;

  login: (email: string, password: string, deviceName?: string) => Promise<void>;
  register: (email: string, password: string, deviceName: string) => Promise<void>;
  getPendingLogoutCount: () => Promise<number>;
  forceLogout: () => void;

  setBrowserOnline: (online: boolean) => void;
  toggleManualOffline: () => void;

  loadWorkspaces: () => Promise<void>;
  createWorkspace: (name: string) => Promise<WorkspaceSummary>;
  openWorkspace: (workspaceId: string, route?: string) => Promise<void>;
  closeWorkspace: () => void;
  syncNow: () => Promise<void>;
  scheduleSyncSoon: () => void;
  refreshLocalProjection: () => Promise<void>;

  setRoute: (route: string) => void;
  setWizardStep: (step: 1 | 2 | 3 | 4) => void;
  setSelectedWidgetId: (widgetId: string | null) => void;
  setOpenPanel: (panel: string | null) => void;

  updateDashboardTitle: (title: string) => Promise<void>;
  selectDataSource: (dataSource: DataSourceId) => Promise<void>;
  addWidget: (type: WidgetType) => Promise<string>;
  moveWidget: (widgetId: string, direction: 'up' | 'down') => Promise<void>;
  deleteWidget: (widgetId: string) => Promise<void>;

  updateWidgetDraft: (widgetId: string, patch: Partial<WidgetDraft['values']>) => void;
  applyWidgetDraft: (widgetId: string) => Promise<void>;
  discardWidgetDraft: (widgetId: string) => void;

  togglePublishCheck: (itemId: string) => void;

  fetchSessions: () => Promise<void>;
  resumeFromCandidate: () => Promise<string | null>;
  dismissResumeCard: () => Promise<void>;
  clearResumeNotice: () => void;
  clearScrollToWidget: () => void;

  setConflictDialogOpen: (open: boolean) => void;
  resolveConflict: (
    conflict: ConflictRecord,
    choice: 'MINE' | 'THEIRS' | 'CUSTOM',
    value?: unknown,
  ) => Promise<void>;
  publishDashboard: () => Promise<void>;
  dismissRejectedOp: (opId: string) => Promise<void>;
  retryRejectedOp: (opId: string) => Promise<void>;
}

const initialAuth = loadStoredAuth();
const initialManualOffline = loadManualOffline();
const emptyDashboard: DashboardView = projectDashboardState([], [], []);

let debounceSyncTimer: number | null = null;
let debounceSessionTimer: number | null = null;
let backoffTimer: number | null = null;
let periodicSyncTimer: number | null = null;
let heartbeatTimer: number | null = null;
let listenersBound = false;

const wsClient = new RealtimeWsClient(
  (notice: WsNotice) => {
    const state = useAppStore.getState();
    if (notice.workspaceId !== state.activeWorkspaceId) return;

    if (notice.type === 'changed') {
      if (!notice.latestSeq || notice.latestSeq > state.lastSeq) {
        void state.syncNow();
      }
    } else if (notice.type === 'session_changed') {
      if (notice.deviceId !== state.device?.id) {
        void state.fetchSessions();
      }
    } else if (notice.type === 'membership_changed') {
      useAppStore.setState({ lastNoticeTick: Date.now() });
      void state.syncNow();
    }
  },
  () => {
    useAppStore.setState({ authExpired: true });
  },
);

function clearSyncTimers() {
  if (debounceSyncTimer !== null) {
    window.clearTimeout(debounceSyncTimer);
    debounceSyncTimer = null;
  }
  if (debounceSessionTimer !== null) {
    window.clearTimeout(debounceSessionTimer);
    debounceSessionTimer = null;
  }
  if (backoffTimer !== null) {
    window.clearTimeout(backoffTimer);
    backoffTimer = null;
  }
}

async function sendHeartbeatNow() {
  const { token, user, device, manualOffline, browserOnline, authExpired } = useAppStore.getState();
  if (!token || !user || !device || manualOffline || !browserOnline || authExpired) return;
  try {
    const db = getUserDb(user.id);
    const pendingCount = await countActivePendingOpsForUser(db);
    await authApi.heartbeat(token, device.id, pendingCount);
  } catch (err) {
    if (err instanceof ApiHttpError && err.status === 401) {
      useAppStore.setState({ authExpired: true });
    }
  }
}

function bindGlobalSyncListeners() {
  if (listenersBound || typeof window === 'undefined') return;
  listenersBound = true;

  window.addEventListener('online', () => {
    useAppStore.getState().setBrowserOnline(true);
  });
  window.addEventListener('offline', () => {
    useAppStore.getState().setBrowserOnline(false);
  });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      const s = useAppStore.getState();
      if (s.activeWorkspaceId && s.token && !s.manualOffline && s.browserOnline) {
        void s.syncNow();
        void s.fetchSessions();
      }
      void sendHeartbeatNow();
    }
  });
  periodicSyncTimer = window.setInterval(() => {
    const s = useAppStore.getState();
    if (s.activeWorkspaceId && s.token && !s.manualOffline && s.browserOnline && !s.authExpired) {
      void s.syncNow();
      void s.fetchSessions();
    }
  }, 15_000);
  heartbeatTimer = window.setInterval(() => {
    void sendHeartbeatNow();
  }, 10_000);
}

export const useAppStore = create<AppState>((set, get) => {
  bindGlobalSyncListeners();
  if (initialAuth?.token) {
    wsClient.configure(initialAuth.token, initialManualOffline);
  }

  const buildSessionPayload = (): SessionStatePayload => {
    const s = get();
    return {
      route: s.currentRoute || `/workspaces/${s.activeWorkspaceId ?? ''}`,
      step: s.wizardStep,
      selectedWidgetId: s.selectedWidgetId,
      openPanel: s.openPanel,
      drafts: s.drafts,
      pendingAction: s.pendingAction,
    };
  };

  const uploadSessionIfDirty = async () => {
    const { user, token, device, activeWorkspaceId, manualOffline, browserOnline, authExpired } = get();
    if (!user || !token || !device || !activeWorkspaceId) return;
    if (manualOffline || !browserOnline || authExpired) return;
    const db = getUserDb(user.id);
    const row = await db.sessions.get([activeWorkspaceId, device.id]);
    if (!row || !row.dirty) return;
    try {
      await workspaceApi.putSession(
        token,
        activeWorkspaceId,
        device.id,
        row.clientRev,
        row.state as SessionStatePayload,
      );
      await db.sessions.put({ ...row, dirty: 0 });
    } catch (err) {
      if (err instanceof ApiHttpError && err.status === 401) {
        set({ authExpired: true });
      }
    }
  };

  const captureSessionLocally = async () => {
    const { user, device, activeWorkspaceId } = get();
    if (!user || !device || !activeWorkspaceId) return;
    const db = getUserDb(user.id);
    const payload = buildSessionPayload();

    await db.transaction('rw', db.sessions, async () => {
      const existing = await db.sessions.get([activeWorkspaceId, device.id]);
      const nextRev = (existing?.clientRev ?? 0) + 1;
      await db.sessions.put({
        workspaceId: activeWorkspaceId,
        deviceId: device.id,
        state: payload,
        clientRev: nextRev,
        updatedAt: new Date().toISOString(),
        dirty: 1,
      });
    });

    if (debounceSessionTimer !== null) {
      window.clearTimeout(debounceSessionTimer);
    }
    debounceSessionTimer = window.setTimeout(() => {
      debounceSessionTimer = null;
      void uploadSessionIfDirty();
    }, 1000);
  };

  const enqueueAndSync = async (edits: PendingEditInput[]) => {
    const { user, activeWorkspaceId, activeRole } = get();
    if (!user || !activeWorkspaceId || activeRole === 'VIEWER') return;
    const db = getUserDb(user.id);
    await enqueueOutboxEdits(db, activeWorkspaceId, edits);
    await get().refreshLocalProjection();
    get().scheduleSyncSoon();
    void sendHeartbeatNow();
  };

  return {
    token: initialAuth?.token ?? null,
    user: initialAuth?.user ?? null,
    device: initialAuth?.device ?? null,
    authExpired: false,

    browserOnline: typeof navigator !== 'undefined' ? navigator.onLine : true,
    manualOffline: initialManualOffline,
    isSyncing: false,
    syncError: null,
    backoffAttempt: 0,

    workspaces: [],
    workspacesLoading: false,
    workspacesError: null,

    activeWorkspaceId: null,
    activeRole: 'VIEWER',
    lastSeq: 0,
    confirmedFields: [],
    outboxOps: [],
    conflicts: [],
    dashboard: emptyDashboard,

    currentRoute: '',
    wizardStep: 1,
    selectedWidgetId: null,
    openPanel: null,
    drafts: {},
    pendingAction: { type: 'PUBLISH', checked: [] },

    remoteSessions: [],
    resumeCandidate: null,
    dismissedResumeKey: undefined,
    resumeNotice: null,
    scrollToWidgetId: null,

    workspaceLoading: false,
    workspaceError: null,
    lastNoticeTick: 0,
    conflictDialogOpen: false,
    resolvingConflict: false,
    conflictError: null,
    publishing: false,
    publishError: null,

    async login(email, password, deviceName) {
      const savedPre = loadStoredAuth();
      const res = await authApi.login(email, password, deviceName, savedPre?.device?.id);
      let device = res.device;
      if (!device) {
        const saved = getSavedDeviceForUser(res.user.id);
        device = await authApi.createDevice(
          res.accessToken,
          deviceName?.trim() || saved?.name || 'Web Browser',
          saved?.id,
        );
      }
      const auth: StoredAuth = { token: res.accessToken, user: res.user, device };
      saveStoredAuth(auth);
      set({ token: res.accessToken, user: res.user, device, authExpired: false });
      wsClient.configure(res.accessToken, get().manualOffline || !get().browserOnline);
      if (get().activeWorkspaceId) {
        void get().syncNow();
        void uploadSessionIfDirty();
      }
    },

    async register(email, password, deviceName) {
      const res = await authApi.register(email, password, deviceName);
      const device =
        res.device ?? (await authApi.createDevice(res.accessToken, deviceName || 'Web Browser'));
      const auth: StoredAuth = { token: res.accessToken, user: res.user, device };
      saveStoredAuth(auth);
      set({ token: res.accessToken, user: res.user, device, authExpired: false });
      wsClient.configure(res.accessToken, get().manualOffline || !get().browserOnline);
    },

    async getPendingLogoutCount() {
      const user = get().user;
      if (!user) return 0;
      const db = getUserDb(user.id);
      return countUnsentOpsForUser(db);
    },

    forceLogout() {
      const prevUser = get().user;
      clearSyncTimers();
      wsClient.disconnect();
      if (prevUser) {
        closeUserDb(prevUser.id);
      }
      saveStoredAuth(null);
      try {
        localStorage.removeItem(MANUAL_OFFLINE_KEY);
      } catch {
        // ignore
      }
      set({
        token: null,
        user: null,
        device: null,
        authExpired: false,
        manualOffline: false,
        workspaces: [],
        activeWorkspaceId: null,
        confirmedFields: [],
        outboxOps: [],
        conflicts: [],
        dashboard: emptyDashboard,
        drafts: {},
        remoteSessions: [],
        resumeCandidate: null,
      });
    },

    setBrowserOnline(online) {
      set({ browserOnline: online });
      const { token, manualOffline, activeWorkspaceId } = get();
      wsClient.configure(token, manualOffline || !online);
      if (online && !manualOffline && activeWorkspaceId) {
        void get().syncNow();
        void uploadSessionIfDirty();
        void get().fetchSessions();
        void sendHeartbeatNow();
      }
    },

    toggleManualOffline() {
      const nextManual = !get().manualOffline;
      try {
        localStorage.setItem(MANUAL_OFFLINE_KEY, String(nextManual));
      } catch {
        // ignore storage restrictions
      }
      set({ manualOffline: nextManual });
      const { token, browserOnline, activeWorkspaceId } = get();
      wsClient.configure(token, nextManual || !browserOnline);
      if (!nextManual && browserOnline && activeWorkspaceId) {
        set({ backoffAttempt: 0 });
        void get().syncNow();
        void uploadSessionIfDirty();
        void get().fetchSessions();
        void sendHeartbeatNow();
      }
    },

    async loadWorkspaces() {
      const token = get().token;
      if (!token) return;
      set({ workspacesLoading: true, workspacesError: null });
      try {
        const list = await workspaceApi.list(token);
        set({ workspaces: list, workspacesLoading: false });
      } catch (err) {
        if (err instanceof ApiHttpError && err.status === 401) {
          set({ authExpired: true, workspacesLoading: false });
          return;
        }
        set({
          workspacesLoading: false,
          workspacesError: err instanceof Error ? err.message : 'Failed to load workspaces',
        });
      }
    },

    async createWorkspace(name) {
      const token = get().token;
      if (!token) throw new Error('Not authenticated');
      const created = await workspaceApi.create(token, name);
      set((s) => ({ workspaces: [created, ...s.workspaces] }));
      return created;
    },

    async openWorkspace(workspaceId, route) {
      const { user, token, device, manualOffline, browserOnline } = get();
      if (!user || !token) return;

      clearSyncTimers();
      set({
        workspaceLoading: true,
        workspaceError: null,
        activeWorkspaceId: workspaceId,
        currentRoute: route ?? `/workspaces/${workspaceId}`,
        resumeNotice: null,
        resumeCandidate: null,
      });

      const db = getUserDb(user.id);
      const local = await loadWorkspaceLocalState(db, workspaceId);
      const localDashboard = projectDashboardState(local.fields, local.outbox, local.conflicts);
      const ownSession = device ? await db.sessions.get([workspaceId, device.id]) : undefined;
      const savedState = ownSession?.state as SessionStatePayload | undefined;

      set({
        activeRole: local.role,
        lastSeq: local.lastSeq,
        confirmedFields: local.fields,
        outboxOps: local.outbox,
        conflicts: local.conflicts,
        dashboard: localDashboard,
        dismissedResumeKey: local.dismissedResumeKey,
        wizardStep: savedState?.step ?? (localDashboard.dataSource ? 2 : 1),
        selectedWidgetId: savedState?.selectedWidgetId ?? (localDashboard.widgets[0]?.id ?? null),
        openPanel: savedState?.openPanel ?? null,
        drafts: savedState?.drafts ?? {},
        pendingAction: savedState?.pendingAction ?? { type: 'PUBLISH', checked: [] },
        workspaceLoading: local.fields.length === 0 && !manualOffline && browserOnline,
      });

      wsClient.configure(token, manualOffline || !browserOnline);

      if (!manualOffline && browserOnline) {
        await Promise.all([
          get().syncNow(),
          get().fetchSessions(),
          uploadSessionIfDirty(),
          sendHeartbeatNow(),
        ]);
      }
      set({ workspaceLoading: false });
    },

    closeWorkspace() {
      clearSyncTimers();
      set({ activeWorkspaceId: null, remoteSessions: [], resumeCandidate: null });
    },

    async refreshLocalProjection() {
      const { user, activeWorkspaceId } = get();
      if (!user || !activeWorkspaceId) return;
      const db = getUserDb(user.id);
      const local = await loadWorkspaceLocalState(db, activeWorkspaceId);
      const dashboard = projectDashboardState(local.fields, local.outbox, local.conflicts);
      set({
        activeRole: local.role,
        lastSeq: local.lastSeq,
        confirmedFields: local.fields,
        outboxOps: local.outbox,
        conflicts: local.conflicts,
        dismissedResumeKey: local.dismissedResumeKey,
        dashboard,
      });
    },

    scheduleSyncSoon() {
      if (debounceSyncTimer !== null) {
        window.clearTimeout(debounceSyncTimer);
      }
      debounceSyncTimer = window.setTimeout(() => {
        debounceSyncTimer = null;
        void get().syncNow();
      }, 500);
    },

    async syncNow() {
      const {
        user,
        token,
        device,
        activeWorkspaceId,
        manualOffline,
        browserOnline,
        authExpired,
      } = get();
      if (!user || !token || !device || !activeWorkspaceId) return;
      if (manualOffline || !browserOnline || authExpired) return;

      const db = getUserDb(user.id);
      set({ isSyncing: true, syncError: null });

      const transport: SyncTransport = {
        sync: (wsId, payload) => workspaceApi.sync(get().token!, wsId, payload),
        fetchConflicts: (wsId) => workspaceApi.conflicts(get().token!, wsId, get().device?.id),
      };

      try {
        const { remainingPendingCount } = await syncWorkspaceOnce(
          db,
          activeWorkspaceId,
          device.id,
          transport,
        );
        await get().refreshLocalProjection();
        set((s) => ({
          isSyncing: false,
          backoffAttempt: 0,
          syncError: null,
          selectedWidgetId:
            s.selectedWidgetId && s.dashboard.widgets.some((w) => w.id === s.selectedWidgetId)
              ? s.selectedWidgetId
              : (s.dashboard.widgets[0]?.id ?? null),
        }));

        if (remainingPendingCount > 0) {
          get().scheduleSyncSoon();
        }
      } catch (err) {
        await get().refreshLocalProjection();
        if (err instanceof ApiHttpError) {
          if (err.status === 401) {
            set({ isSyncing: false, authExpired: true, syncError: 'Session expired' });
            return;
          }
          if (err.status === 403 || err.status === 404) {
            set({ isSyncing: false, workspaceError: err.message, syncError: err.message });
            return;
          }
        }
        const attempt = get().backoffAttempt;
        const delay = Math.min(30_000, 1000 * Math.pow(2, attempt));
        set({
          isSyncing: false,
          backoffAttempt: Math.min(attempt + 1, 5),
          syncError: err instanceof Error ? err.message : 'Sync failed; retrying',
        });
        if (backoffTimer === null && !get().manualOffline && get().browserOnline) {
          backoffTimer = window.setTimeout(() => {
            backoffTimer = null;
            void get().syncNow();
          }, delay);
        }
      }
    },

    setRoute(route) {
      set({ currentRoute: route });
      void captureSessionLocally();
    },

    setWizardStep(step) {
      set({ wizardStep: step });
      void captureSessionLocally();
    },

    setSelectedWidgetId(widgetId) {
      set({ selectedWidgetId: widgetId });
      void captureSessionLocally();
    },

    setOpenPanel(panel) {
      set({ openPanel: panel });
      void captureSessionLocally();
    },

    async updateDashboardTitle(title) {
      await enqueueAndSync([{ type: 'SET', path: 'dashboard/title', value: title }]);
    },

    async selectDataSource(dataSource) {
      await enqueueAndSync([{ type: 'SET', path: 'dashboard/dataSource', value: dataSource }]);
    },

    async addWidget(type) {
      const { activeRole, dashboard } = get();
      if (activeRole === 'VIEWER') return '';
      const widgetId = crypto.randomUUID();
      const ds = DATASETS[dashboard.dataSource ?? 'sales'];
      const lastOrder = dashboard.widgets[dashboard.widgets.length - 1]?.order;
      const order = computeOrderBetween(lastOrder, undefined);
      const defaultTitle: Record<WidgetType, string> = {
        kpi: `${ds.metrics[0].label} KPI`,
        bar: `${ds.metrics[0].label} by ${ds.groupBys[0].label}`,
        line: `${ds.metrics[0].label} Trend`,
        table: `${ds.name} Breakdown`,
      };
      const color = WIDGET_COLORS[dashboard.widgets.length % WIDGET_COLORS.length];

      set({ selectedWidgetId: widgetId });
      await enqueueAndSync([
        { type: 'SET', path: `widgets/${widgetId}/_exists`, value: true },
        { type: 'SET', path: `widgets/${widgetId}/type`, value: type },
        { type: 'SET', path: `widgets/${widgetId}/title`, value: defaultTitle[type] },
        { type: 'SET', path: `widgets/${widgetId}/metric`, value: ds.metrics[0].id },
        { type: 'SET', path: `widgets/${widgetId}/groupBy`, value: ds.groupBys[0].id },
        { type: 'SET', path: `widgets/${widgetId}/color`, value: color },
        { type: 'SET', path: `widgets/${widgetId}/order`, value: order },
      ]);
      void captureSessionLocally();
      return widgetId;
    },

    async moveWidget(widgetId, direction) {
      const { activeRole, dashboard } = get();
      if (activeRole === 'VIEWER') return;
      const idx = dashboard.widgets.findIndex((w) => w.id === widgetId);
      if (idx < 0) return;

      let newOrder: number;
      if (direction === 'up') {
        if (idx === 0) return;
        const prev2 = idx >= 2 ? dashboard.widgets[idx - 2].order : undefined;
        const prev1 = dashboard.widgets[idx - 1].order;
        newOrder = computeOrderBetween(prev2, prev1);
      } else {
        if (idx === dashboard.widgets.length - 1) return;
        const next1 = dashboard.widgets[idx + 1].order;
        const next2 =
          idx + 2 < dashboard.widgets.length ? dashboard.widgets[idx + 2].order : undefined;
        newOrder = computeOrderBetween(next1, next2);
      }

      await enqueueAndSync([
        { type: 'SET', path: `widgets/${widgetId}/order`, value: newOrder },
      ]);
    },

    async deleteWidget(widgetId) {
      const { activeRole, drafts, selectedWidgetId } = get();
      if (activeRole === 'VIEWER') return;
      const nextDrafts = { ...drafts };
      delete nextDrafts[widgetId];
      set({ drafts: nextDrafts });

      await enqueueAndSync([
        { type: 'DELETE', path: `widgets/${widgetId}`, value: null },
      ]);
      if (selectedWidgetId === widgetId) {
        const remaining = get().dashboard.widgets;
        set({ selectedWidgetId: remaining[0]?.id ?? null });
      }
      void captureSessionLocally();
    },

    updateWidgetDraft(widgetId, patch) {
      const { activeRole, dashboard, drafts } = get();
      if (activeRole === 'VIEWER') return;
      const widget = dashboard.widgets.find((w) => w.id === widgetId);
      if (!widget) return;

      const existing = drafts[widgetId] ?? { values: {}, baseVersions: {} };
      const nextValues = { ...existing.values, ...patch };
      const nextBase = { ...existing.baseVersions };
      if (patch.title !== undefined && nextBase.title === undefined) nextBase.title = widget.versions.title;
      if (patch.metric !== undefined && nextBase.metric === undefined) nextBase.metric = widget.versions.metric;
      if (patch.groupBy !== undefined && nextBase.groupBy === undefined) nextBase.groupBy = widget.versions.groupBy;
      if (patch.color !== undefined && nextBase.color === undefined) nextBase.color = widget.versions.color;

      set({
        drafts: {
          ...drafts,
          [widgetId]: { values: nextValues, baseVersions: nextBase },
        },
      });
      void captureSessionLocally();
    },

    async applyWidgetDraft(widgetId) {
      const { activeRole, drafts } = get();
      if (activeRole === 'VIEWER') return;
      const draft = drafts[widgetId];
      if (!draft) return;

      const edits: PendingEditInput[] = [];
      if (draft.values.title !== undefined) {
        edits.push({
          type: 'SET',
          path: `widgets/${widgetId}/title`,
          value: draft.values.title,
          baseVersionOverride: draft.baseVersions.title,
        });
      }
      if (draft.values.metric !== undefined) {
        edits.push({
          type: 'SET',
          path: `widgets/${widgetId}/metric`,
          value: draft.values.metric,
          baseVersionOverride: draft.baseVersions.metric,
        });
      }
      if (draft.values.groupBy !== undefined) {
        edits.push({
          type: 'SET',
          path: `widgets/${widgetId}/groupBy`,
          value: draft.values.groupBy,
          baseVersionOverride: draft.baseVersions.groupBy,
        });
      }
      if (draft.values.color !== undefined) {
        edits.push({
          type: 'SET',
          path: `widgets/${widgetId}/color`,
          value: draft.values.color,
          baseVersionOverride: draft.baseVersions.color,
        });
      }

      const nextDrafts = { ...drafts };
      delete nextDrafts[widgetId];
      set({ drafts: nextDrafts });

      if (edits.length > 0) {
        await enqueueAndSync(edits);
      }
      void captureSessionLocally();
    },

    discardWidgetDraft(widgetId) {
      const nextDrafts = { ...get().drafts };
      delete nextDrafts[widgetId];
      set({ drafts: nextDrafts });
      void captureSessionLocally();
    },

    togglePublishCheck(itemId) {
      const { pendingAction } = get();
      const exists = pendingAction.checked.includes(itemId);
      const checked = exists
        ? pendingAction.checked.filter((id) => id !== itemId)
        : [...pendingAction.checked, itemId];
      set({ pendingAction: { type: 'PUBLISH', checked } });
      void captureSessionLocally();
    },

    async fetchSessions() {
      const { token, activeWorkspaceId, device, manualOffline, browserOnline, authExpired, dismissedResumeKey } = get();
      if (!token || !activeWorkspaceId || manualOffline || !browserOnline || authExpired) return;
      try {
        const sessions = await workspaceApi.sessions(token, activeWorkspaceId);
        const candidate = pickLatestOtherDeviceSession(sessions, device?.id, dismissedResumeKey);
        set({ remoteSessions: sessions, resumeCandidate: candidate });
      } catch (err) {
        if (err instanceof ApiHttpError && err.status === 401) {
          set({ authExpired: true });
        }
      }
    },

    async resumeFromCandidate() {
      const { user, activeWorkspaceId, resumeCandidate, dashboard } = get();
      if (!user || !activeWorkspaceId || !resumeCandidate) return null;

      const restored = buildRestoredSession(resumeCandidate, dashboard.widgets);
      const key = makeResumeKey(resumeCandidate);

      const db = getUserDb(user.id);
      const prevMeta = await db.meta.get(activeWorkspaceId);
      if (prevMeta) {
        await db.meta.put({ ...prevMeta, dismissedResumeKey: key });
      } else {
        await db.meta.put({
          workspaceId: activeWorkspaceId,
          lastSeq: get().lastSeq,
          role: get().activeRole,
          dismissedResumeKey: key,
        });
      }

      set({
        wizardStep: restored.step,
        selectedWidgetId: restored.selectedWidgetId,
        openPanel: restored.openPanel,
        drafts: restored.drafts,
        pendingAction: restored.pendingAction,
        dismissedResumeKey: key,
        resumeCandidate: null,
        resumeNotice: restored.deletedWidgetNotice,
        scrollToWidgetId: restored.selectedWidgetId,
      });
      await captureSessionLocally();
      return restored.route || null;
    },

    async dismissResumeCard() {
      const { user, activeWorkspaceId, resumeCandidate } = get();
      if (!user || !activeWorkspaceId || !resumeCandidate) return;
      const key = makeResumeKey(resumeCandidate);
      const db = getUserDb(user.id);
      const prevMeta = await db.meta.get(activeWorkspaceId);
      if (prevMeta) {
        await db.meta.put({ ...prevMeta, dismissedResumeKey: key });
      } else {
        await db.meta.put({
          workspaceId: activeWorkspaceId,
          lastSeq: get().lastSeq,
          role: get().activeRole,
          dismissedResumeKey: key,
        });
      }
      set({ dismissedResumeKey: key, resumeCandidate: null });
    },

    clearResumeNotice() {
      set({ resumeNotice: null });
    },

    clearScrollToWidget() {
      set({ scrollToWidgetId: null });
    },

    setConflictDialogOpen(open) {
      set({ conflictDialogOpen: open, conflictError: null });
    },

    async resolveConflict(conflict, choice, value) {
      const { token, user, activeWorkspaceId, manualOffline, browserOnline } = get();
      if (!token || !user || !activeWorkspaceId || manualOffline || !browserOnline) return;
      set({ resolvingConflict: true, conflictError: null });
      const db = getUserDb(user.id);
      try {
        await workspaceApi.resolveConflict(
          token,
          conflict.id,
          choice,
          conflict.theirsVersion,
          value,
        );
        await db.conflicts.delete(conflict.id);
        await get().refreshLocalProjection();
        await get().syncNow();
        const remaining = get().conflicts.filter((c) => !c.resolvedAt).length;
        set({
          resolvingConflict: false,
          conflictDialogOpen: remaining > 0,
        });
      } catch (err) {
        if (err instanceof ApiHttpError && err.status === 401) {
          set({ resolvingConflict: false, authExpired: true });
          return;
        }
        if (err instanceof ApiHttpError && err.status === 409 && err.details) {
          const currentVersion = Number(err.details.currentVersion ?? conflict.theirsVersion);
          const currentValue = err.details.currentValue;
          await db.conflicts.put({
            ...conflict,
            theirs: currentValue,
            theirsVersion: currentVersion,
          });
          await get().refreshLocalProjection();
          set({
            resolvingConflict: false,
            conflictError: 'Server value changed while you were reviewing. Review the updated server value and apply again.',
          });
          return;
        }
        set({
          resolvingConflict: false,
          conflictError: err instanceof Error ? err.message : 'Failed to resolve conflict',
        });
      }
    },

    async publishDashboard() {
      const { token, device, activeWorkspaceId, lastSeq, manualOffline, browserOnline } = get();
      if (!token || !activeWorkspaceId || manualOffline || !browserOnline) return;
      set({ publishing: true, publishError: null });
      try {
        await workspaceApi.publish(token, activeWorkspaceId, lastSeq, device?.id);
        await get().syncNow();
        set({ publishing: false });
      } catch (err) {
        if (err instanceof ApiHttpError && err.status === 401) {
          set({ publishing: false, authExpired: true });
          return;
        }
        set({
          publishing: false,
          publishError: err instanceof Error ? err.message : 'Publish failed',
        });
        if (err instanceof ApiHttpError && err.status === 409) {
          void get().syncNow();
        }
      }
    },

    async dismissRejectedOp(opId) {
      const { user } = get();
      if (!user) return;
      const db = getUserDb(user.id);
      await db.outbox.delete(opId);
      await get().refreshLocalProjection();
    },

    async retryRejectedOp(opId) {
      const { user, activeWorkspaceId } = get();
      if (!user || !activeWorkspaceId) return;
      const db = getUserDb(user.id);
      const op = await db.outbox.get(opId);
      if (!op) return;
      const field = await db.fields.get([activeWorkspaceId, op.path]);
      await db.outbox.put({
        ...op,
        status: 'PENDING',
        reason: null,
        baseVersion: field?.version ?? 0,
      });
      await get().refreshLocalProjection();
      void get().syncNow();
    },
  };
});

export function cleanupTimersForTests() {
  if (periodicSyncTimer !== null) {
    window.clearInterval(periodicSyncTimer);
    periodicSyncTimer = null;
  }
  if (heartbeatTimer !== null) {
    window.clearInterval(heartbeatTimer);
    heartbeatTimer = null;
  }
}
