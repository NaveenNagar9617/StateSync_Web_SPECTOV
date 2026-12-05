export type Role = 'OWNER' | 'EDITOR' | 'VIEWER';
export type DataSourceId = 'sales' | 'signups';
export type WidgetType = 'kpi' | 'bar' | 'line' | 'table';
export type DashboardStatus = 'DRAFT' | 'PUBLISHED';

export interface UserSummary {
  id: string;
  email: string;
}

export interface DeviceSummary {
  id: string;
  name: string;
  lastSeenAt: string;
  pendingCount: number;
}

export interface AuthResponse {
  accessToken: string;
  user: UserSummary;
  device: DeviceSummary | null;
}

export interface WorkspaceSummary {
  id: string;
  name: string;
  role: Role;
  lastSeq: number;
  status: DashboardStatus;
  title: string;
  createdAt: string;
}

export interface FieldSnapshot {
  path: string;
  value: unknown;
  version: number;
  seq: number;
}

export interface WorkspaceDetail extends WorkspaceSummary {
  fields: FieldSnapshot[];
}

export interface SyncOpPayload {
  opId: string;
  type: 'SET' | 'DELETE';
  path: string;
  value: unknown;
  baseVersion: number;
  baseSeq: number;
}

export interface SyncRequestPayload {
  deviceId: string;
  sinceSeq: number;
  ops: SyncOpPayload[];
}

export interface SyncOpResult {
  opId: string;
  status: 'APPLIED' | 'CONFLICT' | 'REJECTED';
  newVersion: number | null;
  reason: string | null;
}

export interface SyncResponsePayload {
  results: SyncOpResult[];
  changes: FieldSnapshot[];
  latestSeq: number;
  role: Role;
}

export interface WsTicketResponse {
  ticket: string;
  expiresInSeconds: number;
}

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

export interface SessionStatePayload {
  route: string;
  step: 1 | 2 | 3 | 4;
  selectedWidgetId: string | null;
  openPanel: string | null;
  drafts: Record<string, WidgetDraft>;
  pendingAction: PendingPublishAction;
}

export interface DeviceSessionView {
  deviceId: string;
  deviceName: string;
  lastSeenAt: string;
  pendingCount: number;
  clientRev: number;
  updatedAt: string | null;
  state: SessionStatePayload | null;
}

export interface MemberView {
  userId: string;
  email: string;
  role: Role;
}

export interface HistoryItem {
  opId: string;
  seq: number | null;
  userId: string;
  userEmail: string;
  deviceId: string;
  deviceName: string;
  type: 'SET' | 'DELETE';
  path: string;
  value: unknown;
  baseVersion: number | null;
  baseSeq: number | null;
  status: 'APPLIED' | 'CONFLICT' | 'REJECTED';
  newVersion: number | null;
  reason: string | null;
  createdAt: string;
}

export interface HistoryPageResponse {
  items: HistoryItem[];
  page: number;
  size: number;
  totalElements: number;
  totalPages: number;
}

export interface ApiErrorBody {
  status: number;
  error: string;
  message: string;
  path: string;
  timestamp: string;
  details?: Record<string, unknown> | null;
}
