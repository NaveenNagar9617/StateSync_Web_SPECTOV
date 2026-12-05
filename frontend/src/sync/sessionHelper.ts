import type { DeviceSessionView, SessionStatePayload, WidgetDraft } from '../api/types';
import type { WidgetView } from './projection';

export const STALE_DEVICE_MS = 30_000;

export function makeResumeKey(session: DeviceSessionView): string {
  return `${session.deviceId}:${session.clientRev}`;
}

export function pickLatestOtherDeviceSession(
  sessions: DeviceSessionView[],
  currentDeviceId: string | null | undefined,
  dismissedKey?: string,
): DeviceSessionView | null {
  const candidates = sessions.filter(
    (s) => s.deviceId !== currentDeviceId && s.state !== null && s.clientRev > 0,
  );
  if (candidates.length === 0) return null;

  candidates.sort((a, b) => {
    const tA = Date.parse(a.updatedAt ?? a.lastSeenAt);
    const tB = Date.parse(b.updatedAt ?? b.lastSeenAt);
    return tB - tA;
  });

  const latest = candidates[0];
  if (dismissedKey && makeResumeKey(latest) === dismissedKey) {
    return null;
  }
  return latest;
}

export function isSessionSourceStale(session: DeviceSessionView, nowMs = Date.now()): boolean {
  const lastSeenMs = Date.parse(session.lastSeenAt);
  if (Number.isNaN(lastSeenMs)) return true;
  return nowMs - lastSeenMs > STALE_DEVICE_MS;
}

export interface RestoredSessionResult {
  route: string;
  step: 1 | 2 | 3 | 4;
  selectedWidgetId: string | null;
  openPanel: string | null;
  drafts: Record<string, WidgetDraft>;
  pendingAction: { type: 'PUBLISH'; checked: string[] };
  deletedWidgetNotice: string | null;
}

export function buildRestoredSession(
  session: DeviceSessionView,
  currentWidgets: WidgetView[],
): RestoredSessionResult {
  const state: SessionStatePayload = session.state ?? {
    route: '',
    step: 1,
    selectedWidgetId: null,
    openPanel: null,
    drafts: {},
    pendingAction: { type: 'PUBLISH', checked: [] },
  };

  const activeWidgetIds = new Set(currentWidgets.map((w) => w.id));
  const keptDrafts: Record<string, WidgetDraft> = {};
  const droppedWidgetIds: string[] = [];

  for (const [wid, draft] of Object.entries(state.drafts ?? {})) {
    if (activeWidgetIds.has(wid)) {
      keptDrafts[wid] = draft;
    } else {
      droppedWidgetIds.push(wid);
    }
  }

  let selectedWidgetId = state.selectedWidgetId ?? null;
  let selectionMissing = false;
  if (selectedWidgetId && !activeWidgetIds.has(selectedWidgetId)) {
    selectionMissing = true;
    selectedWidgetId = currentWidgets[0]?.id ?? null;
  }

  let deletedWidgetNotice: string | null = null;
  if (selectionMissing || droppedWidgetIds.length > 0) {
    deletedWidgetNotice = `The widget you were configuring on ${session.deviceName} was deleted. Remaining step, drafts, and checklist items have been restored.`;
  }

  const validStep: 1 | 2 | 3 | 4 =
    state.step === 1 || state.step === 2 || state.step === 3 || state.step === 4
      ? state.step
      : 1;

  return {
    route: state.route || '',
    step: validStep,
    selectedWidgetId,
    openPanel: state.openPanel ?? null,
    drafts: keptDrafts,
    pendingAction: state.pendingAction ?? { type: 'PUBLISH', checked: [] },
    deletedWidgetNotice,
  };
}
