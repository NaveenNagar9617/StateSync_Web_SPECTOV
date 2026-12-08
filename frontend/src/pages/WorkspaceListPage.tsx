import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { FolderPlus, Laptop, Layers, LogOut, ArrowRight, Wifi, WifiOff } from 'lucide-react';
import { useAppStore } from '../store/useAppStore';
import { LogoutConfirmModal } from '../components/LogoutConfirmModal';

export function WorkspaceListPage() {
  const user = useAppStore((s) => s.user);
  const device = useAppStore((s) => s.device);
  const workspaces = useAppStore((s) => s.workspaces);
  const loading = useAppStore((s) => s.workspacesLoading);
  const error = useAppStore((s) => s.workspacesError);
  const manualOffline = useAppStore((s) => s.manualOffline);
  const browserOnline = useAppStore((s) => s.browserOnline);
  const toggleManualOffline = useAppStore((s) => s.toggleManualOffline);
  const loadWorkspaces = useAppStore((s) => s.loadWorkspaces);
  const createWorkspace = useAppStore((s) => s.createWorkspace);
  const getPendingLogoutCount = useAppStore((s) => s.getPendingLogoutCount);
  const forceLogout = useAppStore((s) => s.forceLogout);

  const [newName, setNewName] = useState('');
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const [logoutPendingCount, setLogoutPendingCount] = useState<number | null>(null);
  const navigate = useNavigate();

  useEffect(() => {
    void loadWorkspaces();
  }, [loadWorkspaces]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) return;
    setCreating(true);
    setCreateError(null);
    try {
      const ws = await createWorkspace(newName.trim());
      setNewName('');
      navigate(`/workspaces/${ws.id}`);
    } catch (err) {
      setCreateError(err instanceof Error ? err.message : 'Could not create workspace');
    } finally {
      setCreating(false);
    }
  };

  const handleLogoutClick = async () => {
    try {
      const count = await getPendingLogoutCount();
      if (count > 0) {
        setLogoutPendingCount(count);
        return;
      }
    } catch {
      // Proceed with logout even if IndexedDB inspection fails
    }
    forceLogout();
    navigate('/login');
  };

  const effectiveOffline = manualOffline || !browserOnline;

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100">
      <header className="border-b border-slate-800 bg-slate-900/70">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-4 px-4 py-4 sm:px-6">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-600 text-white">
              <Layers className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-lg font-bold text-white">StateSync Dashboards</h1>
              <p className="text-xs text-slate-400">
                {user?.email}
                {device ? ` · ${device.name}` : ''}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {device && (
              <span className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs text-slate-300">
                <Laptop className="h-3.5 w-3.5 text-indigo-400" />
                {device.name}
              </span>
            )}
            <button
              type="button"
              onClick={toggleManualOffline}
              className={`inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-semibold ${
                effectiveOffline
                  ? 'border-amber-500/40 bg-amber-500/15 text-amber-200'
                  : 'border-slate-700 bg-slate-900 text-slate-300 hover:bg-slate-800'
              }`}
            >
              {effectiveOffline ? <WifiOff className="h-4 w-4" /> : <Wifi className="h-4 w-4 text-emerald-400" />}
              {manualOffline ? 'Offline Mode: ON' : 'Online'}
            </button>
            <button
              type="button"
              onClick={() => void handleLogoutClick()}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-slate-700 bg-slate-900 px-4 py-2 text-sm font-medium text-slate-200 hover:bg-slate-800"
            >
              <LogOut className="h-4 w-4" />
              Sign Out
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-5xl space-y-6 px-4 py-8 sm:px-6">
        <form
          onSubmit={handleCreate}
          className="rounded-2xl border border-slate-800 bg-slate-900/75 p-5"
        >
          <label htmlFor="new-workspace-name" className="block text-sm font-semibold text-white">
            Create New Dashboard Workspace
          </label>
          <div className="mt-3 flex flex-col gap-3 sm:flex-row">
            <input
              id="new-workspace-name"
              type="text"
              required
              disabled={effectiveOffline}
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="e.g., Q4 Revenue & Funnel Review"
              className="min-h-[44px] flex-1 rounded-xl border border-slate-700 bg-slate-950 px-4 py-2 text-sm text-white placeholder-slate-500 focus:border-indigo-400 focus:outline-none disabled:opacity-50"
            />
            <button
              type="submit"
              disabled={creating || effectiveOffline}
              className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-indigo-500 disabled:opacity-50"
            >
              <FolderPlus className="h-4 w-4" />
              {creating ? 'Creating...' : 'New Dashboard'}
            </button>
          </div>
          {createError && <p className="mt-2 text-sm text-rose-400">{createError}</p>}
        </form>

        {loading && (
          <div className="rounded-2xl border border-slate-800 bg-slate-900/50 p-10 text-center text-slate-400">
            Loading your dashboards...
          </div>
        )}

        {error && (
          <div className="rounded-2xl border border-rose-500/30 bg-rose-500/10 p-5 text-sm text-rose-200">
            {error}
          </div>
        )}

        {!loading && !error && workspaces.length === 0 && (
          <div className="rounded-2xl border border-dashed border-slate-700 bg-slate-900/40 p-10 text-center">
            <p className="text-base font-medium text-slate-200">No dashboards yet</p>
            <p className="mt-1 text-sm text-slate-400">
              Create your first workspace above to launch the 4-step dashboard builder.
            </p>
          </div>
        )}

        {!loading && workspaces.length > 0 && (
          <div className="grid gap-4 sm:grid-cols-2">
            {workspaces.map((ws) => (
              <button
                key={ws.id}
                type="button"
                onClick={() => navigate(`/workspaces/${ws.id}`)}
                className="group rounded-2xl border border-slate-800 bg-slate-900/75 p-5 text-left transition-all hover:border-indigo-400/70 hover:bg-slate-900"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h2 className="truncate text-base font-semibold text-white">{ws.title || ws.name}</h2>
                    <p className="mt-1 text-xs text-slate-400">
                      Seq #{ws.lastSeq} · Created {new Date(ws.createdAt).toLocaleDateString()}
                    </p>
                  </div>
                  <ArrowRight className="h-5 w-5 shrink-0 text-slate-500 transition-transform group-hover:translate-x-1 group-hover:text-indigo-400" />
                </div>

                <div className="mt-4 flex flex-wrap items-center gap-2">
                  <span className="rounded-full border border-indigo-500/30 bg-indigo-500/10 px-2.5 py-0.5 text-xs font-medium text-indigo-300">
                    {ws.role}
                  </span>
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${
                      ws.status === 'PUBLISHED'
                        ? 'border border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
                        : 'border border-amber-500/30 bg-amber-500/10 text-amber-300'
                    }`}
                  >
                    {ws.status}
                  </span>
                </div>
              </button>
            ))}
          </div>
        )}
      </main>

      <LogoutConfirmModal
        open={logoutPendingCount !== null}
        pendingCount={logoutPendingCount ?? 0}
        onCancel={() => setLogoutPendingCount(null)}
        onConfirm={() => {
          setLogoutPendingCount(null);
          forceLogout();
          navigate('/login');
        }}
      />
    </div>
  );
}
