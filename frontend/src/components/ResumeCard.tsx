import { useEffect, useState } from 'react';
import { AlertTriangle, Laptop, Play, Sparkles, X } from 'lucide-react';
import type { DeviceSessionView } from '../api/types';
import type { WidgetView } from '../sync/projection';
import { isSessionSourceStale } from '../sync/sessionHelper';

interface ResumeCardProps {
  session: DeviceSessionView;
  widgets: WidgetView[];
  onResume: () => void;
  onStartFresh: () => void;
}

const STEP_VERBS: Record<number, string> = {
  1: 'choosing a dataset in',
  2: 'arranging widgets in',
  3: 'configuring',
  4: 'reviewing publish checklist in',
};

export function ResumeCard({ session, widgets, onResume, onStartFresh }: ResumeCardProps) {
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 5000);
    return () => window.clearInterval(id);
  }, []);

  if (!session.state) return null;

  const { step, selectedWidgetId, drafts, pendingAction } = session.state;
  const widget = selectedWidgetId ? widgets.find((w) => w.id === selectedWidgetId) : undefined;
  const widgetWasDeleted = !!selectedWidgetId && !widget;

  const draftEntries = Object.entries(drafts ?? {});
  const draftFieldCount = draftEntries.reduce(
    (sum, [, d]) => sum + Object.values(d.values ?? {}).filter((v) => v !== undefined).length,
    0,
  );
  const checkedCount = pendingAction?.checked?.length ?? 0;

  const stale = isSessionSourceStale(session, now);
  const secondsAgo = Math.max(0, Math.round((now - Date.parse(session.lastSeenAt)) / 1000));

  let activityText: string;
  if (step === 3 && selectedWidgetId) {
    activityText = widget
      ? `On ${session.deviceName} you were configuring ${widget.title}, step 3 of 4`
      : `On ${session.deviceName} you were configuring a deleted widget, step 3 of 4`;
  } else if (widget) {
    activityText = `On ${session.deviceName} you were ${STEP_VERBS[step] ?? 'working on'} ${widget.title}, step ${step} of 4`;
  } else {
    activityText = `On ${session.deviceName} you were on step ${step} of 4`;
  }

  return (
    <div className="rounded-2xl border border-indigo-500/40 bg-gradient-to-r from-indigo-950/80 via-slate-900 to-slate-900 p-5 shadow-lg">
      <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-indigo-500/20 px-2.5 py-0.5 text-xs font-semibold text-indigo-300">
              <Sparkles className="h-3.5 w-3.5" />
              Resume Across Devices
            </span>
            <span className="inline-flex items-center gap-1 text-xs text-slate-400">
              <Laptop className="h-3.5 w-3.5" />
              {session.deviceName} · {secondsAgo}s ago
            </span>
          </div>

          <h2 className="text-base font-semibold text-white">{activityText}</h2>

          <div className="flex flex-wrap gap-2 text-xs text-slate-300">
            {draftFieldCount > 0 && (
              <span className="rounded-lg border border-amber-500/30 bg-amber-500/15 px-2.5 py-1 text-amber-200">
                {draftFieldCount} unapplied draft field{draftFieldCount === 1 ? '' : 's'}
              </span>
            )}
            {checkedCount > 0 && (
              <span className="rounded-lg border border-emerald-500/30 bg-emerald-500/15 px-2.5 py-1 text-emerald-200">
                {checkedCount} publish checklist item{checkedCount === 1 ? '' : 's'} checked
              </span>
            )}
            {widgetWasDeleted && (
              <span className="rounded-lg border border-rose-500/30 bg-rose-500/15 px-2.5 py-1 text-rose-200">
                Referenced widget was deleted
              </span>
            )}
          </div>

          {(stale || session.pendingCount > 0) && (
            <div className="flex items-start gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" />
              <span>
                {stale
                  ? `${session.deviceName} was last seen ${secondsAgo}s ago — it may be offline and may hold changes not shown here.`
                  : ''}
                {session.pendingCount > 0
                  ? `${stale ? ' ' : ''}(${session.pendingCount} unsent pending op${session.pendingCount === 1 ? '' : 's'} reported.)`
                  : ''}
              </span>
            </div>
          )}
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={onResume}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-indigo-500"
          >
            <Play className="h-4 w-4" />
            Resume
          </button>
          <button
            type="button"
            onClick={onStartFresh}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-950 px-4 py-2.5 text-sm font-medium text-slate-300 hover:bg-slate-800"
          >
            <X className="h-4 w-4" />
            Start fresh
          </button>
        </div>
      </div>
    </div>
  );
}
