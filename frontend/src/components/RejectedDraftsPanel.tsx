import { AlertOctagon, RotateCw, Trash2 } from 'lucide-react';
import type { OutboxOpRecord } from '../sync/projection';

interface RejectedDraftsPanelProps {
  rejectedOps: OutboxOpRecord[];
  canEdit: boolean;
  onDismiss: (opId: string) => void;
  onRetry: (opId: string) => void;
}

export function RejectedDraftsPanel({
  rejectedOps,
  canEdit,
  onDismiss,
  onRetry,
}: RejectedDraftsPanelProps) {
  if (rejectedOps.length === 0) return null;

  return (
    <div className="rounded-2xl border border-amber-500/40 bg-amber-500/10 p-5 space-y-3">
      <div className="flex items-center gap-2.5 text-amber-200">
        <AlertOctagon className="h-5 w-5 shrink-0 text-amber-400" />
        <div>
          <h2 className="text-sm font-bold text-white">
            Rejected Changes Kept as Drafts ({rejectedOps.length})
          </h2>
          <p className="text-xs text-amber-200/80">
            The server rejected these edits (e.g., permission change). They are preserved locally so nothing is silently lost.
          </p>
        </div>
      </div>

      <div className="space-y-2">
        {rejectedOps.map((op) => (
          <div
            key={op.opId}
            className="flex flex-col gap-3 rounded-xl border border-amber-500/25 bg-slate-950/70 p-3.5 sm:flex-row sm:items-center sm:justify-between"
          >
            <div className="min-w-0">
              <p className="truncate font-mono text-xs text-slate-300">
                {op.type} {op.path} → {JSON.stringify(op.value)}
              </p>
              <p className="mt-1 text-xs text-rose-300">
                Reason: {op.reason ?? 'Rejected by server'}
              </p>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              {canEdit && (
                <button
                  type="button"
                  onClick={() => onRetry(op.opId)}
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-500"
                >
                  <RotateCw className="h-3.5 w-3.5" />
                  Retry
                </button>
              )}
              <button
                type="button"
                onClick={() => onDismiss(op.opId)}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-300 hover:bg-slate-800"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Discard
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
