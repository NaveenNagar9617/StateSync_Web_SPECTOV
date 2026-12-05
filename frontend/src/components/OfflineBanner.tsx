import { WifiOff } from 'lucide-react';

interface OfflineBannerProps {
  visible: boolean;
  pendingCount: number;
  manualOffline: boolean;
}

export function OfflineBanner({ visible, pendingCount, manualOffline }: OfflineBannerProps) {
  if (!visible) return null;
  return (
    <div className="border-b border-amber-500/30 bg-amber-500/15 px-4 py-2.5 text-amber-100">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2 text-xs sm:text-sm">
        <div className="flex items-center gap-2 font-medium">
          <WifiOff className="h-4 w-4 shrink-0 text-amber-300" />
          <span>
            Offline. Changes are safe on this device.
            {pendingCount > 0 ? ` (${pendingCount} queued in IndexedDB)` : ''}
          </span>
        </div>
        {manualOffline && (
          <span className="rounded-md bg-amber-500/20 px-2 py-0.5 text-xs text-amber-200">
            Demo Offline Mode active
          </span>
        )}
      </div>
    </div>
  );
}
