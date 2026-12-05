import type {
  AuthResponse,
  DeviceSessionView,
  DeviceSummary,
  HistoryPageResponse,
  MemberView,
  Role,
  SessionStatePayload,
  SyncRequestPayload,
  SyncResponsePayload,
  UserSummary,
  WorkspaceDetail,
  WorkspaceSummary,
  WsTicketResponse,
  ApiErrorBody,
} from './types';
import type { ConflictRecord } from '../sync/projection';

export class ApiHttpError extends Error {
  status: number;
  details?: Record<string, unknown> | null;

  constructor(status: number, message: string, details?: Record<string, unknown> | null) {
    super(message);
    this.name = 'ApiHttpError';
    this.status = status;
    this.details = details;
  }
}

export async function apiRequest<T>(
  url: string,
  options: RequestInit = {},
  token?: string | null,
): Promise<T> {
  const headers = new Headers(options.headers);
  if (options.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }

  const res = await fetch(url, { ...options, headers });
  const text = await res.text();
  let parsed: unknown = null;
  if (text) {
    try {
      parsed = JSON.parse(text);
    } catch {
      parsed = text;
    }
  }

  if (!res.ok) {
    const errBody = parsed as Partial<ApiErrorBody> | null;
    const message =
      (errBody && typeof errBody === 'object' && errBody.message) ||
      `Request failed with status ${res.status}`;
    const details =
      errBody && typeof errBody === 'object' ? (errBody.details ?? null) : null;
    throw new ApiHttpError(res.status, message, details);
  }

  return parsed as T;
}

export const authApi = {
  register(email: string, password: string, deviceName: string, deviceId?: string) {
    return apiRequest<AuthResponse>('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify({ email, password, deviceName, deviceId }),
    });
  },
  login(email: string, password: string, deviceName?: string, deviceId?: string) {
    return apiRequest<AuthResponse>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password, deviceName, deviceId }),
    });
  },
  me(token: string) {
    return apiRequest<UserSummary>('/api/auth/me', {}, token);
  },
  createDevice(token: string, name: string, deviceId?: string) {
    return apiRequest<DeviceSummary>(
      '/api/devices',
      { method: 'POST', body: JSON.stringify({ name, deviceId }) },
      token,
    );
  },
  heartbeat(token: string, deviceId: string, pendingCount: number) {
    return apiRequest<DeviceSummary>(
      `/api/devices/${deviceId}/heartbeat`,
      { method: 'POST', body: JSON.stringify({ pendingCount }) },
      token,
    );
  },
};

export const workspaceApi = {
  list(token: string) {
    return apiRequest<WorkspaceSummary[]>('/api/workspaces', {}, token);
  },
  create(token: string, name: string) {
    return apiRequest<WorkspaceSummary>(
      '/api/workspaces',
      { method: 'POST', body: JSON.stringify({ name }) },
      token,
    );
  },
  get(token: string, workspaceId: string) {
    return apiRequest<WorkspaceDetail>(`/api/workspaces/${workspaceId}`, {}, token);
  },
  sync(token: string, workspaceId: string, payload: SyncRequestPayload) {
    return apiRequest<SyncResponsePayload>(
      `/api/workspaces/${workspaceId}/sync`,
      { method: 'POST', body: JSON.stringify(payload) },
      token,
    );
  },
  conflicts(token: string, workspaceId: string, deviceId?: string) {
    const query = deviceId ? `?deviceId=${encodeURIComponent(deviceId)}` : '';
    return apiRequest<ConflictRecord[]>(`/api/workspaces/${workspaceId}/conflicts${query}`, {}, token);
  },
  resolveConflict(
    token: string,
    conflictId: string,
    choice: 'MINE' | 'THEIRS' | 'CUSTOM',
    theirsVersion: number,
    value?: unknown,
  ) {
    return apiRequest<{ conflict: ConflictRecord; latestSeq: number }>(
      `/api/conflicts/${conflictId}/resolve`,
      { method: 'POST', body: JSON.stringify({ choice, theirsVersion, value }) },
      token,
    );
  },
  publish(token: string, workspaceId: string, lastSeq: number, deviceId?: string) {
    return apiRequest<WorkspaceSummary>(
      `/api/workspaces/${workspaceId}/publish`,
      { method: 'POST', body: JSON.stringify({ lastSeq, deviceId }) },
      token,
    );
  },
  listMembers(token: string, workspaceId: string) {
    return apiRequest<MemberView[]>(`/api/workspaces/${workspaceId}/members`, {}, token);
  },
  updateMember(token: string, workspaceId: string, email: string, role: Role | 'REMOVE') {
    return apiRequest<MemberView[]>(
      `/api/workspaces/${workspaceId}/members`,
      { method: 'PUT', body: JSON.stringify({ email, role }) },
      token,
    );
  },
  removeMember(token: string, workspaceId: string, memberUserId: string) {
    return apiRequest<MemberView[]>(
      `/api/workspaces/${workspaceId}/members/${memberUserId}`,
      { method: 'DELETE' },
      token,
    );
  },
  history(token: string, workspaceId: string, page = 0, size = 20) {
    return apiRequest<HistoryPageResponse>(
      `/api/workspaces/${workspaceId}/history?page=${page}&size=${size}`,
      {},
      token,
    );
  },
  sessions(token: string, workspaceId: string) {
    return apiRequest<DeviceSessionView[]>(`/api/workspaces/${workspaceId}/sessions`, {}, token);
  },
  putSession(
    token: string,
    workspaceId: string,
    deviceId: string,
    clientRev: number,
    state: SessionStatePayload,
  ) {
    return apiRequest<DeviceSessionView>(
      `/api/workspaces/${workspaceId}/sessions/${deviceId}`,
      { method: 'PUT', body: JSON.stringify({ clientRev, state }) },
      token,
    );
  },
  wsTicket(token: string) {
    return apiRequest<WsTicketResponse>('/api/ws-ticket', { method: 'POST', body: '{}' }, token);
  },
};
