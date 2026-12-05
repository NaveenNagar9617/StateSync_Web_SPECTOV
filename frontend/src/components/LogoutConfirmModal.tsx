import { AlertTriangle } from 'lucide-react';

interface LogoutConfirmModalProps {
  open: boolean;
  pendingCount: number;
  onCancel: () => void;
  onConfirm: () => void;
}

export function LogoutConfirmModal({
  open,
  pendingCount,
  onCancel,
  onConfirm,
}: LogoutConfirmModalProps) {
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-sm">
      <div className="w-full max-w-md rounded-2xl border border-amber-500/40 bg-slate-900 p-6 shadow-2xl">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-500/20 text-amber-300">
            <AlertTriangle className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-lg font-bold text-white">Unsynced Changes Remaining</h2>
            <p className="text-xs text-slate-400">
              {pendingCount} unsynced or rejected change{pendingCount === 1 ? '' : 's'} on this device.
            </p>
          </div>
        </div>

        <p className="mt-4 text-sm text-slate-300">
          Your local changes have not reached the server yet. Signing out keeps them stored safely in this browser&apos;s IndexedDB for when you sign back in, but other devices won&apos;t see them until synced.
        </p>

        <div className="mt-5 flex justify-end gap-2">
          <button
            type="button"
            onClick={onCancel}
            className="min-h-[44px] rounded-xl border border-slate-700 px-4 py-2 text-sm font-medium text-slate-200 hover:bg-slate-800"
          >
            Stay Signed In
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className="min-h-[44px] rounded-xl bg-amber-600 px-4 py-2 text-sm font-semibold text-white hover:bg-amber-500"
          >
            Sign Out Anyway
          </button>
        </div>
      </div>
    </div>
  );
}
