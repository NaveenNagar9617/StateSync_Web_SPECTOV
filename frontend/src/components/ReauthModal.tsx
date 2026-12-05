import { useState } from 'react';
import { Lock } from 'lucide-react';
import { useAppStore } from '../store/useAppStore';

export function ReauthModal() {
  const authExpired = useAppStore((s) => s.authExpired);
  const user = useAppStore((s) => s.user);
  const device = useAppStore((s) => s.device);
  const outboxOps = useAppStore((s) => s.outboxOps);
  const login = useAppStore((s) => s.login);
  const forceLogout = useAppStore((s) => s.forceLogout);

  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  if (!authExpired || !user) return null;

  const pendingCount = outboxOps.filter(
    (o) => o.status === 'PENDING' || o.status === 'INFLIGHT',
  ).length;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      await login(user.email, password, device?.name);
      setPassword('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Re-authentication failed');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-sm">
      <div className="w-full max-w-md rounded-2xl border border-amber-500/40 bg-slate-900 p-6 shadow-2xl">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-500/20 text-amber-300">
            <Lock className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-lg font-bold text-white">Session Expired (401)</h2>
            <p className="text-xs text-slate-400">
              Sign in again as <span className="text-slate-200">{user.email}</span> to resume syncing.
            </p>
          </div>
        </div>

        <p className="mt-3 rounded-xl border border-slate-800 bg-slate-950/70 p-3 text-xs text-slate-300">
          Your local outbox ({pendingCount} pending edit{pendingCount === 1 ? '' : 's'}) and drafts are safely preserved on this device.
        </p>

        <form onSubmit={handleSubmit} className="mt-4 space-y-4">
          <div>
            <label htmlFor="reauth-password" className="block text-sm font-medium text-slate-300">
              Password
            </label>
            <input
              id="reauth-password"
              type="password"
              required
              autoFocus
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="mt-1.5 w-full min-h-[44px] rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2 text-sm text-white focus:border-indigo-400 focus:outline-none"
            />
          </div>

          {error && (
            <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-sm text-rose-200">
              {error}
            </div>
          )}

          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={forceLogout}
              className="min-h-[44px] rounded-xl border border-slate-700 px-4 py-2 text-sm text-slate-300 hover:bg-slate-800"
            >
              Switch Account
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="min-h-[44px] rounded-xl bg-indigo-600 px-5 py-2 text-sm font-semibold text-white hover:bg-indigo-500 disabled:opacity-50"
            >
              {submitting ? 'Signing in...' : 'Sign In & Sync'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
