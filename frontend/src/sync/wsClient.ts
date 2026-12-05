import { workspaceApi } from '../api/client';

export interface WsNotice {
  type: 'changed' | 'session_changed' | 'membership_changed';
  workspaceId: string;
  latestSeq?: number;
  deviceId?: string;
}

export class RealtimeWsClient {
  private ws: WebSocket | null = null;
  private stopped = false;
  private reconnectTimer: number | null = null;
  private attempt = 0;

  private token: string | null = null;
  private offline = false;
  private onNotice: (notice: WsNotice) => void;
  private onUnauthorized: () => void;

  constructor(onNotice: (notice: WsNotice) => void, onUnauthorized: () => void) {
    this.onNotice = onNotice;
    this.onUnauthorized = onUnauthorized;
  }

  configure(token: string | null, offline: boolean) {
    const changed = this.token !== token || this.offline !== offline;
    this.token = token;
    this.offline = offline;
    if (!changed && this.ws && this.ws.readyState === WebSocket.OPEN) {
      return;
    }
    this.disconnect();
    if (this.token && !this.offline) {
      this.stopped = false;
      this.attempt = 0;
      void this.connect();
    }
  }

  disconnect() {
    this.stopped = true;
    if (this.reconnectTimer !== null) {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.ws) {
      const target = this.ws;
      this.ws = null;
      try {
        target.close();
      } catch {
        // ignore
      }
    }
  }

  private async connect() {
    if (this.stopped || !this.token || this.offline) return;
    try {
      const { ticket } = await workspaceApi.wsTicket(this.token);
      if (this.stopped || this.offline) return;
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const url = `${proto}//${window.location.host}/ws?ticket=${encodeURIComponent(ticket)}`;
      const ws = new WebSocket(url);
      this.ws = ws;

      ws.onopen = () => {
        this.attempt = 0;
      };

      ws.onmessage = (event) => {
        try {
          const notice = JSON.parse(String(event.data)) as WsNotice;
          if (notice && notice.workspaceId) {
            this.onNotice(notice);
          }
        } catch {
          // ignore malformed messages
        }
      };

      ws.onclose = () => {
        if (this.ws === ws) {
          this.ws = null;
        }
        if (!this.stopped && !this.offline && this.token) {
          this.scheduleReconnect();
        }
      };

      ws.onerror = () => {
        // onclose handles reconnect
      };
    } catch (err: unknown) {
      if (
        err &&
        typeof err === 'object' &&
        'status' in err &&
        (err as { status: number }).status === 401
      ) {
        this.onUnauthorized();
        return;
      }
      if (!this.stopped && !this.offline && this.token) {
        this.scheduleReconnect();
      }
    }
  }

  private scheduleReconnect() {
    if (this.reconnectTimer !== null) return;
    const delayMs = Math.min(30_000, 1000 * Math.pow(2, this.attempt));
    this.attempt = Math.min(this.attempt + 1, 5);
    this.reconnectTimer = window.setTimeout(() => {
      this.reconnectTimer = null;
      void this.connect();
    }, delayMs);
  }
}
