import type {
  AuthResponse,
  DeviceSummary,
  UserSummary,
  WorkspaceDetail,
  WorkspaceSummary,
  ApiErrorBody,
} from './types';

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
};
