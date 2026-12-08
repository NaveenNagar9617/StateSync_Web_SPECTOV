import { useEffect, useRef, useState } from 'react';
import { Database, CheckCircle2 } from 'lucide-react';
import { DATASETS } from '../../data/datasets';
import type { DataSourceId } from '../../api/types';

interface StepDataProps {
  title: string;
  dataSource: DataSourceId | null;
  canEdit: boolean;
  onTitleChange: (title: string) => void;
  onSelectDataSource: (ds: DataSourceId) => void;
  onNext: () => void;
}

export function StepData({
  title,
  dataSource,
  canEdit,
  onTitleChange,
  onSelectDataSource,
  onNext,
}: StepDataProps) {
  const [localTitle, setLocalTitle] = useState(title);
  const isFocusedRef = useRef(false);

  useEffect(() => {
    if (!isFocusedRef.current) {
      setLocalTitle(title);
    }
  }, [title]);

  return (
    <section className="space-y-6">
      <div className="rounded-2xl border border-slate-800 bg-slate-900/75 p-6">
        <label htmlFor="dashboard-title-input" className="block text-sm font-medium text-slate-300">
          Dashboard Title
        </label>
        <input
          id="dashboard-title-input"
          type="text"
          value={localTitle}
          disabled={!canEdit}
          onFocus={() => {
            isFocusedRef.current = true;
          }}
          onBlur={() => {
            isFocusedRef.current = false;
          }}
          onChange={(e) => {
            const next = e.target.value;
            setLocalTitle(next);
            onTitleChange(next);
          }}
          placeholder="e.g., Executive Growth Overview"
          className="mt-2 w-full min-h-[44px] rounded-xl border border-slate-700 bg-slate-950 px-4 py-2.5 text-base text-white placeholder-slate-500 focus:border-indigo-400 focus:outline-none disabled:opacity-60"
        />
      </div>

      <div>
        <h2 className="text-lg font-semibold text-white">1. Choose a Sample Dataset</h2>
        <p className="mt-1 text-sm text-slate-400">
          Select which built-in dataset feeds your KPIs, charts, and breakdowns.
        </p>

        <div className="mt-4 grid gap-4 md:grid-cols-2">
          {(Object.keys(DATASETS) as DataSourceId[]).map((id) => {
            const ds = DATASETS[id];
            const selected = dataSource === id;
            return (
              <button
                key={id}
                type="button"
                disabled={!canEdit}
                onClick={() => onSelectDataSource(id)}
                className={`min-h-[140px] rounded-2xl border p-5 text-left transition-all disabled:cursor-not-allowed disabled:opacity-65 ${
                  selected
                    ? 'border-indigo-400 bg-indigo-500/10 ring-2 ring-indigo-500/30'
                    : 'border-slate-800 bg-slate-900/70 hover:border-slate-700'
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-500/20 text-indigo-300">
                      <Database className="h-5 w-5" />
                    </div>
                    <div>
                      <h3 className="font-semibold text-white">{ds.name}</h3>
                      <span className="text-xs uppercase tracking-wider text-slate-400">
                        {ds.rows.length} sample rows · {ds.metrics.length} metrics
                      </span>
                    </div>
                  </div>
                  {selected && <CheckCircle2 className="h-6 w-6 shrink-0 text-indigo-400" />}
                </div>
                <p className="mt-3 text-sm text-slate-300">{ds.description}</p>
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {ds.metrics.map((m) => (
                    <span
                      key={m.id}
                      className="rounded-md bg-slate-800/90 px-2 py-0.5 text-xs text-slate-300"
                    >
                      {m.label}
                    </span>
                  ))}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      <div className="flex justify-end">
        <button
          type="button"
          onClick={onNext}
          className="min-h-[44px] rounded-xl bg-indigo-600 px-6 py-2.5 text-sm font-semibold text-white hover:bg-indigo-500"
        >
          Continue to Widgets →
        </button>
      </div>
    </section>
  );
}
