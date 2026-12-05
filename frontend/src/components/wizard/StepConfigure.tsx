import { AlertTriangle, Check, RotateCcw } from 'lucide-react';
import type { DataSourceId } from '../../api/types';
import { DATASETS } from '../../data/datasets';
import { WIDGET_COLORS, type WidgetView } from '../../sync/projection';
import type { WidgetDraft } from '../../store/useAppStore';
import { WidgetRenderer } from '../WidgetRenderer';

interface StepConfigureProps {
  widgets: WidgetView[];
  dataSource: DataSourceId | null;
  selectedWidgetId: string | null;
  drafts: Record<string, WidgetDraft>;
  canEdit: boolean;
  conflictedPaths?: Set<string>;
  onSelectWidget: (id: string) => void;
  onUpdateDraft: (widgetId: string, patch: Partial<WidgetDraft['values']>) => void;
  onApplyDraft: (widgetId: string) => void;
  onDiscardDraft: (widgetId: string) => void;
  onBack: () => void;
  onNext: () => void;
}

export function StepConfigure({
  widgets,
  dataSource,
  selectedWidgetId,
  drafts,
  canEdit,
  conflictedPaths,
  onSelectWidget,
  onUpdateDraft,
  onApplyDraft,
  onDiscardDraft,
  onBack,
  onNext,
}: StepConfigureProps) {
  const ds = DATASETS[dataSource ?? 'sales'];
  const selected = widgets.find((w) => w.id === selectedWidgetId) ?? widgets[0] ?? null;
  const draft = selected ? drafts[selected.id] : undefined;
  const hasDraft =
    !!draft && Object.values(draft.values).some((v) => v !== undefined);

  const currentTitle = selected ? (draft?.values.title ?? selected.title) : '';
  const currentMetric = selected ? (draft?.values.metric ?? selected.metric) : ds.metrics[0].id;
  const currentGroupBy = selected ? (draft?.values.groupBy ?? selected.groupBy) : ds.groupBys[0].id;
  const currentColor = selected ? (draft?.values.color ?? selected.color) : WIDGET_COLORS[0];

  const isFieldConflicted = (field: string) =>
    selected ? !!conflictedPaths?.has(`widgets/${selected.id}/${field}`) : false;

  return (
    <section className="space-y-6">
      {!selected ? (
        <div className="rounded-2xl border border-dashed border-slate-700 bg-slate-900/40 p-10 text-center">
          <p className="text-base font-medium text-slate-300">No widget available to configure</p>
          <p className="mt-1 text-sm text-slate-500">
            Go back to Step 2 and add a widget first.
          </p>
        </div>
      ) : (
        <div className="grid gap-6 lg:grid-cols-12">
          <div className="space-y-4 lg:col-span-5">
            <div className="rounded-2xl border border-slate-800 bg-slate-900/75 p-4">
              <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                Select Widget
              </p>
              <div className="mt-2.5 flex flex-wrap gap-2">
                {widgets.map((w) => {
                  const hasWidgetDraft = !!drafts[w.id];
                  return (
                    <button
                      key={w.id}
                      type="button"
                      onClick={() => onSelectWidget(w.id)}
                      className={`min-h-[44px] rounded-xl border px-3.5 py-2 text-sm font-medium transition-all ${
                        w.id === selected.id
                          ? 'border-indigo-400 bg-indigo-500/15 text-white'
                          : 'border-slate-800 bg-slate-950/70 text-slate-300 hover:border-slate-700'
                      }`}
                    >
                      {w.title}
                      {hasWidgetDraft && (
                        <span className="ml-2 inline-block h-2 w-2 rounded-full bg-amber-400" title="Unapplied draft" />
                      )}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="rounded-2xl border border-slate-800 bg-slate-900/75 p-5 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-lg font-semibold text-white">3. Configure Widget</h2>
                {hasDraft && (
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-500/30 bg-amber-500/15 px-3 py-1 text-xs font-medium text-amber-200">
                    <AlertTriangle className="h-3.5 w-3.5" />
                    Unapplied Draft
                  </span>
                )}
              </div>

              <div>
                <label htmlFor="widget-title" className="block text-sm font-medium text-slate-300">
                  Widget Title
                </label>
                <input
                  id="widget-title"
                  type="text"
                  disabled={!canEdit || isFieldConflicted('title')}
                  value={currentTitle}
                  onChange={(e) => onUpdateDraft(selected.id, { title: e.target.value })}
                  className="mt-1.5 w-full min-h-[44px] rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2 text-sm text-white focus:border-indigo-400 focus:outline-none disabled:opacity-55"
                />
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="widget-metric" className="block text-sm font-medium text-slate-300">
                    Metric
                  </label>
                  <select
                    id="widget-metric"
                    disabled={!canEdit || isFieldConflicted('metric')}
                    value={currentMetric}
                    onChange={(e) => onUpdateDraft(selected.id, { metric: e.target.value })}
                    className="mt-1.5 w-full min-h-[44px] rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white focus:border-indigo-400 focus:outline-none disabled:opacity-55"
                  >
                    {ds.metrics.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="widget-groupby" className="block text-sm font-medium text-slate-300">
                    Group By
                  </label>
                  <select
                    id="widget-groupby"
                    disabled={!canEdit || isFieldConflicted('groupBy')}
                    value={currentGroupBy}
                    onChange={(e) => onUpdateDraft(selected.id, { groupBy: e.target.value })}
                    className="mt-1.5 w-full min-h-[44px] rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white focus:border-indigo-400 focus:outline-none disabled:opacity-55"
                  >
                    {ds.groupBys.map((g) => (
                      <option key={g.id} value={g.id}>
                        {g.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <span className="block text-sm font-medium text-slate-300">Accent Color</span>
                <div className="mt-2 flex flex-wrap gap-2.5">
                  {WIDGET_COLORS.map((hex) => (
                    <button
                      key={hex}
                      type="button"
                      disabled={!canEdit || isFieldConflicted('color')}
                      aria-label={`Color ${hex}`}
                      onClick={() => onUpdateDraft(selected.id, { color: hex })}
                      className={`h-11 w-11 rounded-xl border-2 transition-transform ${
                        currentColor === hex
                          ? 'scale-105 border-white ring-2 ring-white/30'
                          : 'border-slate-700'
                      } disabled:opacity-50`}
                      style={{ backgroundColor: hex }}
                    />
                  ))}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-3 pt-2">
                <button
                  type="button"
                  disabled={!canEdit || !hasDraft}
                  onClick={() => onApplyDraft(selected.id)}
                  className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-500 disabled:cursor-not-allowed disabled:opacity-45"
                >
                  <Check className="h-4 w-4" />
                  Apply Changes
                </button>
                <button
                  type="button"
                  disabled={!canEdit || !hasDraft}
                  onClick={() => onDiscardDraft(selected.id)}
                  className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-slate-700 bg-slate-950 px-4 py-2.5 text-sm font-medium text-slate-200 hover:bg-slate-800 disabled:opacity-45"
                >
                  <RotateCcw className="h-4 w-4" />
                  Discard
                </button>
              </div>
              <p className="text-xs text-slate-400">
                Changes stay as an unapplied draft (captured across your devices) until you click Apply.
              </p>
            </div>
          </div>

          <div className="lg:col-span-7">
            <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-400">
              Live Preview {hasDraft ? '(showing unapplied draft)' : ''}
            </p>
            <WidgetRenderer
              widget={selected}
              dataSource={dataSource}
              draftOverride={draft?.values}
              isSelected
            />
          </div>
        </div>
      )}

      <div className="flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBack}
          className="min-h-[44px] rounded-xl border border-slate-700 bg-slate-900 px-5 py-2.5 text-sm font-medium text-slate-200 hover:bg-slate-800"
        >
          ← Back to Widgets
        </button>
        <button
          type="button"
          onClick={onNext}
          className="min-h-[44px] rounded-xl bg-indigo-600 px-6 py-2.5 text-sm font-semibold text-white hover:bg-indigo-500"
        >
          Continue to Publish →
        </button>
      </div>
    </section>
  );
}
