import { describe, expect, it } from 'vitest';
import type { DeviceSessionView } from '../api/types';
import {
  buildRestoredSession,
  isSessionSourceStale,
  pickLatestOtherDeviceSession,
} from './sessionHelper';

describe('Phase 4 session capture & resume helpers', () => {
  const now = Date.parse('2026-12-06T00:00:00Z');

  it('picks latest session from another device and respects dismissed key', () => {
    const sessions: DeviceSessionView[] = [
      {
        deviceId: 'dev-me',
        deviceName: 'Tablet B',
        lastSeenAt: '2026-12-05T23:59:58Z',
        pendingCount: 0,
        clientRev: 4,
        updatedAt: '2026-12-05T23:59:58Z',
        state: {
          route: '/workspaces/ws1',
          step: 1,
          selectedWidgetId: null,
          openPanel: null,
          drafts: {},
          pendingAction: { type: 'PUBLISH', checked: [] },
        },
      },
      {
        deviceId: 'dev-laptop',
        deviceName: 'Laptop A',
        lastSeenAt: '2026-12-05T23:59:50Z',
        pendingCount: 0,
        clientRev: 3,
        updatedAt: '2026-12-05T23:59:50Z',
        state: {
          route: '/workspaces/ws1',
          step: 3,
          selectedWidgetId: 'w1',
          openPanel: null,
          drafts: { w1: { values: { title: 'Draft' }, baseVersions: { title: 1 } } },
          pendingAction: { type: 'PUBLISH', checked: [] },
        },
      },
    ];

    const candidate = pickLatestOtherDeviceSession(sessions, 'dev-me');
    expect(candidate?.deviceId).toBe('dev-laptop');

    const dismissed = pickLatestOtherDeviceSession(sessions, 'dev-me', 'dev-laptop:3');
    expect(dismissed).toBeNull();
  });

  it('flags devices unseen for over 30 seconds as potentially offline', () => {
    const fresh: DeviceSessionView = {
      deviceId: 'd1',
      deviceName: 'Laptop A',
      lastSeenAt: '2026-12-05T23:59:45Z',
      pendingCount: 0,
      clientRev: 1,
      updatedAt: '2026-12-05T23:59:45Z',
      state: null,
    };
    const stale: DeviceSessionView = {
      ...fresh,
      lastSeenAt: '2026-12-05T23:59:20Z',
    };

    expect(isSessionSourceStale(fresh, now)).toBe(false);
    expect(isSessionSourceStale(stale, now)).toBe(true);
  });

  it('handles deleted widgets cleanly when restoring a remote session', () => {
    const source: DeviceSessionView = {
      deviceId: 'dev-laptop',
      deviceName: 'Laptop A',
      lastSeenAt: '2026-12-05T23:59:55Z',
      pendingCount: 0,
      clientRev: 5,
      updatedAt: '2026-12-05T23:59:55Z',
      state: {
        route: '/workspaces/ws1',
        step: 3,
        selectedWidgetId: 'deleted-widget-id',
        openPanel: null,
        drafts: {
          'deleted-widget-id': { values: { title: 'Half Typed' }, baseVersions: { title: 1 } },
        },
        pendingAction: { type: 'PUBLISH', checked: ['verify_title'] },
      },
    };

    const restored = buildRestoredSession(source, []);
    expect(restored.step).toBe(3);
    expect(restored.selectedWidgetId).toBeNull();
    expect(restored.drafts).toEqual({});
    expect(restored.pendingAction.checked).toEqual(['verify_title']);
    expect(restored.deletedWidgetNotice).toContain('deleted');
  });
});
