import { create } from 'zustand';
import { authApi, workspaceApi } from '../api/client';
import type {
  DashboardStatus,
  DataSourceId,
  DeviceSummary,
  Role,
  UserSummary,
  WidgetType,
  WorkspaceSummary,
} from '../api/types';
import { DATASETS } from '../data/datasets';
import {
  computeOrderBetween,
  projectDashboardState,
  WIDGET_COLORS,
  type ConflictRecord,
  type DashboardView,
  type FieldRecord,
  type OutboxOpRecord,
} from '../sync/projection';

export interface WidgetDraft {
  values: {
    title?: string;
    metric?: string;
    groupBy?: string;
    color?: string;
  };
  baseVersions: {
    title?: number;
    metric?: number;
    groupBy?: number;
    color?: number;
  };
}

export interface PendingPublishAction {
  type: 'PUBLISH';
  checked: string[];
}

interface StoredAuth {
  token: string;
  user: UserSummary;
  device: DeviceSummary | null;
}

const AUTH_STORAGE_KEY = 'statesync.auth.v1';
const DEVICE_STORAGE_PREFIX = 'statesync.device.';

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

  wizardStep: 1 | 2 | 3 | 4;
  selectedWidgetId: string | null;
  openPanel: string | null;
  drafts: Record<string, WidgetDraft>;
  pendingAction: PendingPublishAction;

  workspaceLoading: boolean;
  workspaceError: string | null;

  login: (email: string, password: string, deviceName?: string) => Promise<void>;
  register: (email: string, password: string, deviceName: string) => Promise<void>;
  logout: () => void;

  loadWorkspaces: () => Promise<void>;
  createWorkspace: (name: string) => Promise<WorkspaceSummary>;
  openWorkspace: (workspaceId: string) => Promise<void>;

  setWizardStep: (step: 1 | 2 | 3 | 4) => void;
  setSelectedWidgetId: (widgetId: string | null) => void;
  setOpenPanel: (panel: string | null) => void;

  updateDashboardTitle: (title: string) => void;
  selectDataSource: (dataSource: DataSourceId) => void;
  addWidget: (type: WidgetType) => string;
  moveWidget: (widgetId: string, direction: 'up' | 'down') => void;
  deleteWidget: (widgetId: string) => void;

  updateWidgetDraft: (
    widgetId: string,
    patch: Partial<WidgetDraft['values']>,
  ) => void;
  applyWidgetDraft: (widgetId: string) => void;
  discardWidgetDraft: (widgetId: string) => void;

  togglePublishCheck: (itemId: string) => void;
  markPublishedLocal: () => void;
}

const initialAuth = loadStoredAuth();

const emptyDashboard: DashboardView = projectDashboardState([], [], []);

function recompute(
  confirmedFields: FieldRecord[],
  outboxOps: OutboxOpRecord[],
  conflicts: ConflictRecord[],
): DashboardView {
  return projectDashboardState(confirmedFields, outboxOps, conflicts);
}

export const useAppStore = create<AppState>((set, get) => ({
  token: initialAuth?.token ?? null,
  user: initialAuth?.user ?? null,
  device: initialAuth?.device ?? null,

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

  wizardStep: 1,
  selectedWidgetId: null,
  openPanel: null,
  drafts: {},
  pendingAction: { type: 'PUBLISH', checked: [] },

  workspaceLoading: false,
  workspaceError: null,

  async login(email, password, deviceName) {
    const res = await authApi.login(email, password, deviceName);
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
    set({ token: res.accessToken, user: res.user, device });
  },

  async register(email, password, deviceName) {
    const res = await authApi.register(email, password, deviceName);
    const device =
      res.device ?? (await authApi.createDevice(res.accessToken, deviceName || 'Web Browser'));
    const auth: StoredAuth = { token: res.accessToken, user: res.user, device };
    saveStoredAuth(auth);
    set({ token: res.accessToken, user: res.user, device });
  },

  logout() {
    saveStoredAuth(null);
    set({
      token: null,
      user: null,
      device: null,
      workspaces: [],
      activeWorkspaceId: null,
      confirmedFields: [],
      outboxOps: [],
      conflicts: [],
      dashboard: emptyDashboard,
      drafts: {},
    });
  },

  async loadWorkspaces() {
    const token = get().token;
    if (!token) return;
    set({ workspacesLoading: true, workspacesError: null });
    try {
      const list = await workspaceApi.list(token);
      set({ workspaces: list, workspacesLoading: false });
    } catch (err) {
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

  async openWorkspace(workspaceId) {
    const token = get().token;
    if (!token) return;
    set({ workspaceLoading: true, workspaceError: null, activeWorkspaceId: workspaceId });
    try {
      const detail = await workspaceApi.get(token, workspaceId);
      const confirmed: FieldRecord[] = detail.fields.map((f) => ({
        path: f.path,
        value: f.value,
        version: f.version,
        seq: f.seq,
      }));
      const dashboard = recompute(confirmed, [], []);
      set({
        activeRole: detail.role,
        lastSeq: detail.lastSeq,
        confirmedFields: confirmed,
        outboxOps: [],
        conflicts: [],
        dashboard,
        selectedWidgetId: dashboard.widgets[0]?.id ?? null,
        wizardStep: dashboard.dataSource ? (dashboard.widgets.length > 0 ? 2 : 2) : 1,
        drafts: {},
        pendingAction: { type: 'PUBLISH', checked: [] },
        workspaceLoading: false,
      });
    } catch (err) {
      set({
        workspaceLoading: false,
        workspaceError: err instanceof Error ? err.message : 'Failed to open workspace',
      });
    }
  },

  setWizardStep(step) {
    set({ wizardStep: step });
  },

  setSelectedWidgetId(widgetId) {
    set({ selectedWidgetId: widgetId });
  },

  setOpenPanel(panel) {
    set({ openPanel: panel });
  },

  updateDashboardTitle(title) {
    const { activeRole, confirmedFields, outboxOps, conflicts } = get();
    if (activeRole === 'VIEWER') return;
    const nextFields = upsertField(confirmedFields, 'dashboard/title', title);
    set({
      confirmedFields: nextFields,
      dashboard: recompute(nextFields, outboxOps, conflicts),
    });
  },

  selectDataSource(dataSource) {
    const { activeRole, confirmedFields, outboxOps, conflicts } = get();
    if (activeRole === 'VIEWER') return;
    let nextFields = upsertField(confirmedFields, 'dashboard/dataSource', dataSource);
    nextFields = markDraftIfPublished(nextFields);
    set({
      confirmedFields: nextFields,
      dashboard: recompute(nextFields, outboxOps, conflicts),
    });
  },

  addWidget(type) {
    const { activeRole, confirmedFields, outboxOps, conflicts, dashboard } = get();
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

    let nextFields = confirmedFields;
    nextFields = upsertField(nextFields, `widgets/${widgetId}/_exists`, true);
    nextFields = upsertField(nextFields, `widgets/${widgetId}/type`, type);
    nextFields = upsertField(nextFields, `widgets/${widgetId}/title`, defaultTitle[type]);
    nextFields = upsertField(nextFields, `widgets/${widgetId}/metric`, ds.metrics[0].id);
    nextFields = upsertField(nextFields, `widgets/${widgetId}/groupBy`, ds.groupBys[0].id);
    nextFields = upsertField(nextFields, `widgets/${widgetId}/color`, color);
    nextFields = upsertField(nextFields, `widgets/${widgetId}/order`, order);
    nextFields = markDraftIfPublished(nextFields);

    set({
      confirmedFields: nextFields,
      dashboard: recompute(nextFields, outboxOps, conflicts),
      selectedWidgetId: widgetId,
    });
    return widgetId;
  },

  moveWidget(widgetId, direction) {
    const { activeRole, confirmedFields, outboxOps, conflicts, dashboard } = get();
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
      const next2 = idx + 2 < dashboard.widgets.length ? dashboard.widgets[idx + 2].order : undefined;
      newOrder = computeOrderBetween(next1, next2);
    }

    let nextFields = upsertField(confirmedFields, `widgets/${widgetId}/order`, newOrder);
    nextFields = markDraftIfPublished(nextFields);
    set({
      confirmedFields: nextFields,
      dashboard: recompute(nextFields, outboxOps, conflicts),
    });
  },

  deleteWidget(widgetId) {
    const { activeRole, confirmedFields, outboxOps, conflicts, selectedWidgetId, drafts } = get();
    if (activeRole === 'VIEWER') return;
    let nextFields = upsertField(confirmedFields, `widgets/${widgetId}/_exists`, false);
    nextFields = markDraftIfPublished(nextFields);
    const nextDrafts = { ...drafts };
    delete nextDrafts[widgetId];
    const nextDashboard = recompute(nextFields, outboxOps, conflicts);
    set({
      confirmedFields: nextFields,
      dashboard: nextDashboard,
      drafts: nextDrafts,
      selectedWidgetId:
        selectedWidgetId === widgetId ? (nextDashboard.widgets[0]?.id ?? null) : selectedWidgetId,
    });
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
  },

  applyWidgetDraft(widgetId) {
    const { activeRole, drafts, confirmedFields, outboxOps, conflicts } = get();
    if (activeRole === 'VIEWER') return;
    const draft = drafts[widgetId];
    if (!draft) return;

    let nextFields = confirmedFields;
    if (draft.values.title !== undefined) {
      nextFields = upsertField(nextFields, `widgets/${widgetId}/title`, draft.values.title);
    }
    if (draft.values.metric !== undefined) {
      nextFields = upsertField(nextFields, `widgets/${widgetId}/metric`, draft.values.metric);
    }
    if (draft.values.groupBy !== undefined) {
      nextFields = upsertField(nextFields, `widgets/${widgetId}/groupBy`, draft.values.groupBy);
    }
    if (draft.values.color !== undefined) {
      nextFields = upsertField(nextFields, `widgets/${widgetId}/color`, draft.values.color);
    }
    nextFields = markDraftIfPublished(nextFields);

    const nextDrafts = { ...drafts };
    delete nextDrafts[widgetId];
    set({
      confirmedFields: nextFields,
      dashboard: recompute(nextFields, outboxOps, conflicts),
      drafts: nextDrafts,
    });
  },

  discardWidgetDraft(widgetId) {
    const nextDrafts = { ...get().drafts };
    delete nextDrafts[widgetId];
    set({ drafts: nextDrafts });
  },

  togglePublishCheck(itemId) {
    const { pendingAction } = get();
    const exists = pendingAction.checked.includes(itemId);
    const checked = exists
      ? pendingAction.checked.filter((id) => id !== itemId)
      : [...pendingAction.checked, itemId];
    set({ pendingAction: { type: 'PUBLISH', checked } });
  },

  markPublishedLocal() {
    const { activeRole, confirmedFields, outboxOps, conflicts } = get();
    if (activeRole !== 'OWNER') return;
    const nextFields = upsertField(
      confirmedFields,
      'dashboard/status',
      'PUBLISHED' satisfies DashboardStatus,
    );
    set({
      confirmedFields: nextFields,
      dashboard: recompute(nextFields, outboxOps, conflicts),
    });
  },
}));

function upsertField(fields: FieldRecord[], path: string, value: unknown): FieldRecord[] {
  const idx = fields.findIndex((f) => f.path === path);
  if (idx >= 0) {
    const copy = [...fields];
    copy[idx] = { ...copy[idx], value, version: copy[idx].version + 1 };
    return copy;
  }
  return [...fields, { path, value, version: 1, seq: 0 }];
}

function markDraftIfPublished(fields: FieldRecord[]): FieldRecord[] {
  const statusField = fields.find((f) => f.path === 'dashboard/status');
  if (statusField && statusField.value === 'PUBLISHED') {
    return upsertField(fields, 'dashboard/status', 'DRAFT');
  }
  return fields;
}
