import { ArrowDown, ArrowUp, BarChart3, Hash, LineChart as LineIcon, Table2, Trash2, SlidersHorizontal } from 'lucide-react';
import type { DataSourceId, WidgetType } from '../../api/types';
import type { WidgetView } from '../../sync/projection';
import { WidgetRenderer } from '../WidgetRenderer';

interface StepWidgetsProps {
  widgets: WidgetView[];
  dataSource: DataSourceId | null;
  selectedWidgetId: string | null;
  canEdit: boolean;
  onAddWidget: (type: WidgetType) => void;
  onMoveWidget: (id: string, dir: 'up' | 'down') => void;
  onDeleteWidget: (id: string) => void;
  onSelectWidget: (id: string) => void;
  onConfigureWidget: (id: string) => void;
  onBack: () => void;
  onNext: () => void;
}

const WIDGET_PALETTE: { type: WidgetType; label: string; icon: typeof Hash }[] = [
  { type: 'kpi', label: 'Add KPI Card', icon: Hash },
  { type: 'bar', label: 'Add Bar Chart', icon: BarChart3 },
  { type: 'line', label: 'Add Line Chart', icon: LineIcon },
  { type: 'table', label: 'Add Table', icon: Table2 },
];

export function StepWidgets({
  widgets,
  dataSource,
  selectedWidgetId,
  canEdit,
  onAddWidget,
  onMoveWidget,
  onDeleteWidget,
  onSelectWidget,
  onConfigureWidget,
  onBack,
  onNext,
}: StepWidgetsProps) {
  return (
    <section className="space-y-6">
      <div className="rounded-2xl border border-slate-800 bg-slate-900/75 p-5">
        <h2 className="text-lg font-semibold text-white">2. Add &amp; Arrange Widgets</h2>
        <p className="mt-1 text-sm text-slate-400">
          Add KPI cards, bar charts, line charts, or data tables. Reorder using Up/Down controls.
        </p>
        <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
          {WIDGET_PALETTE.map(({ type, label, icon: Icon }) => (
            <button
              key={type}
              type="button"
              disabled={!canEdit}
              onClick={() => onAddWidget(type)}
              className="flex min-h-[48px] items-center justify-center gap-2 rounded-xl border border-slate-700 bg-slate-950/70 px-3 py-2.5 text-sm font-medium text-slate-100 hover:border-indigo-400 hover:bg-indigo-500/10 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Icon className="h-4 w-4 text-indigo-400" />
              <span>{label}</span>
            </button>
          ))}
        </div>
      </div>

      {widgets.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-700 bg-slate-900/40 p-10 text-center">
          <p className="text-base font-medium text-slate-300">No widgets yet</p>
          <p className="mt-1 text-sm text-slate-500">
            Use the palette above to add your first KPI card, chart, or breakdown table.
          </p>
        </div>
      ) : (
        <div className="grid gap-6 lg:grid-cols-12">
          <div className="space-y-3 lg:col-span-5">
            {widgets.map((w, index) => (
              <div
                key={w.id}
                onClick={() => onSelectWidget(w.id)}
                className={`flex items-center justify-between gap-3 rounded-xl border p-3.5 transition-all ${
                  selectedWidgetId === w.id
                    ? 'border-indigo-400 bg-indigo-500/10'
                    : 'border-slate-800 bg-slate-900/70 hover:border-slate-700'
                }`}
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span
                      className="h-2.5 w-2.5 shrink-0 rounded-full"
                      style={{ backgroundColor: w.color }}
                    />
                    <span className="truncate font-medium text-white">{w.title}</span>
                  </div>
                  <p className="mt-0.5 text-xs uppercase text-slate-400">
                    {w.type} · order {Number(w.order.toFixed(2))}
                  </p>
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    aria-label="Move widget up"
                    disabled={!canEdit || index === 0}
                    onClick={(e) => {
                      e.stopPropagation();
                      onMoveWidget(w.id, 'up');
                    }}
                    className="flex h-11 w-11 items-center justify-center rounded-lg border border-slate-700 bg-slate-950 text-slate-200 hover:bg-slate-800 disabled:opacity-35"
                  >
                    <ArrowUp className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    aria-label="Move widget down"
                    disabled={!canEdit || index === widgets.length - 1}
                    onClick={(e) => {
                      e.stopPropagation();
                      onMoveWidget(w.id, 'down');
                    }}
                    className="flex h-11 w-11 items-center justify-center rounded-lg border border-slate-700 bg-slate-950 text-slate-200 hover:bg-slate-800 disabled:opacity-35"
                  >
                    <ArrowDown className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    aria-label="Configure widget"
                    onClick={(e) => {
                      e.stopPropagation();
                      onConfigureWidget(w.id);
                    }}
                    className="flex h-11 w-11 items-center justify-center rounded-lg border border-slate-700 bg-slate-950 text-indigo-300 hover:bg-slate-800"
                  >
                    <SlidersHorizontal className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    aria-label="Delete widget"
                    disabled={!canEdit}
                    onClick={(e) => {
                      e.stopPropagation();
                      onDeleteWidget(w.id);
                    }}
                    className="flex h-11 w-11 items-center justify-center rounded-lg border border-rose-500/30 bg-rose-500/10 text-rose-300 hover:bg-rose-500/20 disabled:opacity-35"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>

          <div className="grid gap-4 sm:grid-cols-2 lg:col-span-7">
            {widgets.map((w) => (
              <WidgetRenderer
                key={w.id}
                widget={w}
                dataSource={dataSource}
                isSelected={w.id === selectedWidgetId}
                onSelect={() => onSelectWidget(w.id)}
              />
            ))}
          </div>
        </div>
      )}

      <div className="flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBack}
          className="min-h-[44px] rounded-xl border border-slate-700 bg-slate-900 px-5 py-2.5 text-sm font-medium text-slate-200 hover:bg-slate-800"
        >
          ← Back to Data
        </button>
        <button
          type="button"
          onClick={onNext}
          className="min-h-[44px] rounded-xl bg-indigo-600 px-6 py-2.5 text-sm font-semibold text-white hover:bg-indigo-500"
        >
          Continue to Configure →
        </button>
      </div>
    </section>
  );
}
