import { AlertTriangle, CheckCircle2, RefreshCw, WifiOff } from 'lucide-react';

interface SyncBadgeProps {
  isOffline: boolean;
  isSyncing: boolean;
  pendingCount: number;
  conflictCount: number;
  rejectedCount?: number;
}

export function SyncBadge({
  isOffline,
  isSyncing,
  pendingCount,
  conflictCount,
  rejectedCount = 0,
}: SyncBadgeProps) {
  if (conflictCount > 0) {
    return (
      <span className="inline-flex min-h-[36px] items-center gap-1.5 rounded-full border border-rose-500/40 bg-rose-500/15 px-3 py-1 text-xs font-semibold text-rose-200">
        <AlertTriangle className="h-3.5 w-3.5 text-rose-400" />
        Conflicts ({conflictCount})
      </span>
    );
  }

  if (isOffline) {
    return (
      <span className="inline-flex min-h-[36px] items-center gap-1.5 rounded-full border border-amber-500/40 bg-amber-500/15 px-3 py-1 text-xs font-semibold text-amber-200">
        <WifiOff className="h-3.5 w-3.5 text-amber-400" />
        Offline ({pendingCount} pending)
      </span>
    );
  }

  if (isSyncing) {
    return (
      <span className="inline-flex min-h-[36px] items-center gap-1.5 rounded-full border border-indigo-500/40 bg-indigo-500/15 px-3 py-1 text-xs font-semibold text-indigo-200">
        <RefreshCw className="h-3.5 w-3.5 animate-spin text-indigo-400" />
        Syncing{pendingCount > 0 ? ` (${pendingCount})` : '...'}
      </span>
    );
  }

  if (rejectedCount > 0) {
    return (
      <span className="inline-flex min-h-[36px] items-center gap-1.5 rounded-full border border-amber-500/40 bg-amber-500/15 px-3 py-1 text-xs font-semibold text-amber-200">
        <AlertTriangle className="h-3.5 w-3.5 text-amber-400" />
        {rejectedCount} rejected draft{rejectedCount > 1 ? 's' : ''}
      </span>
    );
  }

  if (pendingCount > 0) {
    return (
      <span className="inline-flex min-h-[36px] items-center gap-1.5 rounded-full border border-indigo-500/40 bg-indigo-500/15 px-3 py-1 text-xs font-semibold text-indigo-200">
        <RefreshCw className="h-3.5 w-3.5 text-indigo-400" />
        Syncing ({pendingCount} pending)
      </span>
    );
  }

  return (
    <span className="inline-flex min-h-[36px] items-center gap-1.5 rounded-full border border-emerald-500/35 bg-emerald-500/15 px-3 py-1 text-xs font-semibold text-emerald-200">
      <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
      Synced
    </span>
  );
}
