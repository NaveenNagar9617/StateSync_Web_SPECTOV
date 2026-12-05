import { CheckSquare, Rocket, Square } from 'lucide-react';
import type { DashboardStatus, DataSourceId, Role } from '../../api/types';
import type { WidgetView } from '../../sync/projection';
import { WidgetRenderer } from '../WidgetRenderer';

export const PUBLISH_CHECKLIST_ITEMS = [
  { id: 'verify_title', label: 'Dashboard title accurately describes the report' },
  { id: 'verify_metrics', label: 'All widget metrics & groupings match audience expectations' },
  { id: 'verify_layout', label: 'Widget ordering and color accents reviewed on tablet/laptop' },
];

interface StepPublishProps {
  title: string;
  dataSource: DataSourceId | null;
  status: DashboardStatus;
  widgets: WidgetView[];
  role: Role;
  checkedItems: string[];
  hasPendingOutbox: boolean;
  openConflictCount: number;
  isOffline: boolean;
  publishing: boolean;
  publishError: string | null;
  onToggleCheck: (id: string) => void;
  onPublish: () => void;
  onBack: () => void;
}

export function StepPublish({
  title,
  dataSource,
  status,
  widgets,
  role,
  checkedItems,
  hasPendingOutbox,
  openConflictCount,
  isOffline,
  publishing,
  publishError,
  onToggleCheck,
  onPublish,
  onBack,
}: StepPublishProps) {
  const readyGuards = [
    { label: 'Dashboard has a title', ok: title.trim().length > 0 },
    { label: 'Dataset selected', ok: dataSource !== null },
    { label: 'At least one widget added', ok: widgets.length > 0 },
    { label: 'All edits synced online', ok: !hasPendingOutbox && !isOffline },
    { label: 'Zero open conflicts', ok: openConflictCount === 0 },
  ];

  const allGuardsOk = readyGuards.every((g) => g.ok);
  const canPublish = role === 'OWNER' && allGuardsOk && !publishing;

  return (
    <section className="space-y-6">
      <div className="grid gap-6 lg:grid-cols-12">
        <div className="rounded-2xl border border-slate-800 bg-slate-900/75 p-5 space-y-5 lg:col-span-5">
          <div>
            <h2 className="text-lg font-semibold text-white">4. Publish Checklist</h2>
            <p className="mt-1 text-sm text-slate-400">
              Checklist progress is saved with your device session so you can finish publishing on another device.
            </p>
          </div>

          <div className="space-y-2">
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              System Readiness
            </p>
            {readyGuards.map((g) => (
              <div
                key={g.label}
                className={`flex items-center justify-between rounded-xl border px-3.5 py-2.5 text-sm ${
                  g.ok
                    ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-200'
                    : 'border-amber-500/30 bg-amber-500/10 text-amber-200'
                }`}
              >
                <span>{g.label}</span>
                <span className="text-xs font-semibold">{g.ok ? 'READY' : 'PENDING'}</span>
              </div>
            ))}
          </div>

          <div className="space-y-2">
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              Reviewer Sign-Off
            </p>
            {PUBLISH_CHECKLIST_ITEMS.map((item) => {
              const checked = checkedItems.includes(item.id);
              return (
                <button
                  key={item.id}
                  type="button"
                  disabled={role === 'VIEWER'}
                  onClick={() => onToggleCheck(item.id)}
                  className="flex min-h-[44px] w-full items-center gap-3 rounded-xl border border-slate-800 bg-slate-950/70 px-3.5 py-2.5 text-left text-sm text-slate-200 hover:border-slate-700 disabled:opacity-60"
                >
                  {checked ? (
                    <CheckSquare className="h-5 w-5 shrink-0 text-indigo-400" />
                  ) : (
                    <Square className="h-5 w-5 shrink-0 text-slate-500" />
                  )}
                  <span>{item.label}</span>
                </button>
              );
            })}
          </div>

          {publishError && (
            <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-sm text-rose-200">
              {publishError}
            </div>
          )}

          <button
            type="button"
            disabled={!canPublish}
            onClick={onPublish}
            className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 px-5 py-3 text-sm font-semibold text-white hover:bg-indigo-500 disabled:cursor-not-allowed disabled:opacity-45"
          >
            <Rocket className="h-4 w-4" />
            {publishing
              ? 'Publishing...'
              : status === 'PUBLISHED'
                ? 'Published (Re-publish)'
                : role === 'OWNER'
                  ? 'Publish Dashboard'
                  : 'Only OWNER can publish'}
          </button>
        </div>

        <div className="space-y-4 lg:col-span-7">
          <div className="flex items-center justify-between">
            <h3 className="text-base font-semibold text-white">
              Dashboard Preview: {title}
            </h3>
            <span
              className={`rounded-full px-3 py-1 text-xs font-semibold ${
                status === 'PUBLISHED'
                  ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                  : 'bg-amber-500/15 text-amber-300 border border-amber-500/30'
              }`}
            >
              {status}
            </span>
          </div>
          {widgets.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-700 bg-slate-900/40 p-10 text-center text-slate-400">
              Add widgets in Step 2 to preview the full dashboard.
            </div>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2">
              {widgets.map((w) => (
                <WidgetRenderer key={w.id} widget={w} dataSource={dataSource} />
              ))}
            </div>
          )}
        </div>
      </div>

      <div className="flex justify-start">
        <button
          type="button"
          onClick={onBack}
          className="min-h-[44px] rounded-xl border border-slate-700 bg-slate-900 px-5 py-2.5 text-sm font-medium text-slate-200 hover:bg-slate-800"
        >
          ← Back to Configure
        </button>
      </div>
    </section>
  );
}
