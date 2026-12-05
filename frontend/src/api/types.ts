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

export interface ApiErrorBody {
  status: number;
  error: string;
  message: string;
  path: string;
  timestamp: string;
  details?: Record<string, unknown> | null;
}
