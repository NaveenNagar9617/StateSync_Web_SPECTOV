import { useEffect, useState } from 'react';
import { AlertTriangle, Check, Trash2, X } from 'lucide-react';
import type { ConflictRecord } from '../sync/projection';

interface ConflictDialogProps {
  open: boolean;
  conflicts: ConflictRecord[];
  isOffline: boolean;
  canEdit: boolean;
  resolving: boolean;
  error: string | null;
  onClose: () => void;
  onResolve: (
    conflict: ConflictRecord,
    choice: 'MINE' | 'THEIRS' | 'CUSTOM',
    value?: unknown,
  ) => Promise<void>;
}

function formatConflictValue(val: unknown): string {
  if (val === undefined || val === null) return '—';
  if (typeof val === 'string' || typeof val === 'number' || typeof val === 'boolean') {
    return String(val);
  }
  return JSON.stringify(val, null, 2);
}

export function ConflictDialog({
  open,
  conflicts,
  isOffline,
  canEdit,
  resolving,
  error,
  onClose,
  onResolve,
}: ConflictDialogProps) {
  const active = conflicts[0] ?? null;
  const [customInput, setCustomInput] = useState('');

  useEffect(() => {
    if (active) {
      setCustomInput(
        typeof active.mine === 'string' || typeof active.mine === 'number'
          ? String(active.mine)
          : '',
      );
    }
  }, [active?.id, active?.mine]);

  if (!open || !active) return null;

  const isEditOnDeleted = active.type === 'EDIT_ON_DELETED';
  const isDeleteOnEdited = active.type === 'DELETE_ON_EDITED';
  const isValue = active.type === 'VALUE';

  const handleCustomSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    let parsed: unknown = customInput;
    if (active.path.endsWith('/order')) {
      const n = Number(customInput);
      if (!Number.isFinite(n)) return;
      parsed = n;
    }
    void onResolve(active, 'CUSTOM', parsed);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-sm">
      <div className="w-full max-w-2xl rounded-2xl border border-rose-500/40 bg-slate-900 p-6 shadow-2xl space-y-5">
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-rose-500/20 text-rose-300">
              <AlertTriangle className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-white">
                Resolve Sync Conflict ({conflicts.length} remaining)
              </h2>
              <p className="text-xs font-mono text-slate-400">
                {active.path} · {active.type}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close conflict dialog"
            className="flex h-10 w-10 items-center justify-center rounded-xl border border-slate-700 text-slate-300 hover:bg-slate-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {isOffline && (
          <div className="rounded-xl border border-amber-500/35 bg-amber-500/15 p-3 text-sm text-amber-200">
            Conflict resolution is online-only. Switch back online to resolve.
          </div>
        )}

        {error && (
          <div className="rounded-xl border border-rose-500/35 bg-rose-500/15 p-3 text-sm text-rose-200">
            {error}
          </div>
        )}

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="rounded-xl border border-indigo-500/30 bg-indigo-500/10 p-4">
            <p className="text-xs font-semibold uppercase tracking-wider text-indigo-300">
              {isDeleteOnEdited ? 'Your Action (Mine)' : 'Your Value (Mine)'}
            </p>
            <pre className="mt-2 whitespace-pre-wrap break-words font-mono text-sm text-white">
              {isDeleteOnEdited ? 'Delete widget' : formatConflictValue(active.mine)}
            </pre>
          </div>

          <div className="rounded-xl border border-slate-700 bg-slate-950/80 p-4">
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              {isEditOnDeleted
                ? 'Server State (Theirs)'
                : `Server Value (Theirs · v${active.theirsVersion})`}
            </p>
            <pre className="mt-2 whitespace-pre-wrap break-words font-mono text-sm text-slate-200">
              {isEditOnDeleted
                ? 'Widget was deleted on another device'
                : formatConflictValue(active.theirs)}
            </pre>
          </div>
        </div>

        {isValue && (
          <form onSubmit={handleCustomSubmit} className="space-y-2 rounded-xl border border-slate-800 bg-slate-950/60 p-4">
            <label htmlFor="conflict-custom-input" className="block text-xs font-semibold uppercase tracking-wider text-slate-400">
              Or Enter Custom Value
            </label>
            <div className="flex flex-col gap-2 sm:flex-row">
              <input
                id="conflict-custom-input"
                type="text"
                disabled={isOffline || !canEdit || resolving}
                value={customInput}
                onChange={(e) => setCustomInput(e.target.value)}
                className="min-h-[44px] flex-1 rounded-xl border border-slate-700 bg-slate-900 px-3.5 py-2 text-sm text-white focus:border-indigo-400 focus:outline-none disabled:opacity-50"
              />
              <button
                type="submit"
                disabled={isOffline || !canEdit || resolving}
                className="min-h-[44px] rounded-xl bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-500 disabled:opacity-45"
              >
                Apply Custom
              </button>
            </div>
          </form>
        )}

        <div className="flex flex-wrap items-center justify-end gap-3">
          {isEditOnDeleted && (
            <>
              <button
                type="button"
                disabled={isOffline || resolving}
                onClick={() => void onResolve(active, 'THEIRS')}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-rose-500/40 bg-rose-500/15 px-4 py-2 text-sm font-semibold text-rose-200 hover:bg-rose-500/25 disabled:opacity-45"
              >
                <Trash2 className="h-4 w-4" />
                Delete Widget
              </button>
              <button
                type="button"
                disabled={isOffline || !canEdit || resolving}
                onClick={() => void onResolve(active, 'MINE')}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-indigo-600 px-5 py-2 text-sm font-semibold text-white hover:bg-indigo-500 disabled:opacity-45"
              >
                <Check className="h-4 w-4" />
                Keep Widget &amp; Apply Mine
              </button>
            </>
          )}

          {isDeleteOnEdited && (
            <>
              <button
                type="button"
                disabled={isOffline || resolving}
                onClick={() => void onResolve(active, 'THEIRS')}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-slate-700 bg-slate-950 px-4 py-2 text-sm font-semibold text-slate-200 hover:bg-slate-800 disabled:opacity-45"
              >
                <Check className="h-4 w-4" />
                Keep Widget (Accept Theirs)
              </button>
              <button
                type="button"
                disabled={isOffline || !canEdit || resolving}
                onClick={() => void onResolve(active, 'MINE')}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-rose-600 px-5 py-2 text-sm font-semibold text-white hover:bg-rose-500 disabled:opacity-45"
              >
                <Trash2 className="h-4 w-4" />
                Delete Widget
              </button>
            </>
          )}

          {isValue && (
            <>
              <button
                type="button"
                disabled={isOffline || resolving}
                onClick={() => void onResolve(active, 'THEIRS')}
                className="min-h-[44px] rounded-xl border border-slate-700 bg-slate-950 px-4 py-2 text-sm font-semibold text-slate-200 hover:bg-slate-800 disabled:opacity-45"
              >
                Use Theirs
              </button>
              <button
                type="button"
                disabled={isOffline || !canEdit || resolving}
                onClick={() => void onResolve(active, 'MINE')}
                className="min-h-[44px] rounded-xl bg-indigo-600 px-5 py-2 text-sm font-semibold text-white hover:bg-indigo-500 disabled:opacity-45"
              >
                Keep Mine
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
