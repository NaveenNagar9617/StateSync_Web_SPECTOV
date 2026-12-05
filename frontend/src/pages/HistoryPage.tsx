import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, CheckCircle2, AlertTriangle, XCircle, ChevronLeft, ChevronRight, RefreshCw } from 'lucide-react';
import { workspaceApi } from '../api/client';
import type { HistoryPageResponse } from '../api/types';
import { useAppStore } from '../store/useAppStore';

export function HistoryPage() {
  const { workspaceId } = useParams<{ workspaceId: string }>();
  const token = useAppStore((s) => s.token);
  const lastSeq = useAppStore((s) => s.lastSeq);

  const [data, setData] = useState<HistoryPageResponse | null>(null);
  const [page, setPage] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = async (pageNum: number) => {
    if (!token || !workspaceId) return;
    setLoading(true);
    setError(null);
    try {
      const res = await workspaceApi.history(token, workspaceId, pageNum, 15);
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load operation timeline');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load(page);
  }, [token, workspaceId, page, lastSeq]);

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100">
      <header className="border-b border-slate-800 bg-slate-900/80">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-3 px-4 py-4 sm:px-6">
          <div className="flex items-center gap-3">
            <Link
              to={`/workspaces/${workspaceId}`}
              className="flex h-11 w-11 items-center justify-center rounded-xl border border-slate-700 bg-slate-950 text-slate-300 hover:bg-slate-800"
            >
              <ArrowLeft className="h-4 w-4" />
            </Link>
            <div>
              <h1 className="text-lg font-bold text-white">Sync &amp; Audit Timeline</h1>
              <p className="text-xs text-slate-400">
                Every op processed by the server across devices ({data?.totalElements ?? 0} total)
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => void load(page)}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2 text-xs font-medium text-slate-200 hover:bg-slate-800"
          >
            <RefreshCw className="h-4 w-4" />
            Refresh
          </button>
        </div>
      </header>

      <main className="mx-auto max-w-5xl space-y-5 px-4 py-6 sm:px-6">
        {loading && (
          <div className="rounded-2xl border border-slate-800 bg-slate-900/50 p-10 text-center text-slate-400">
            Loading operation history...
          </div>
        )}

        {error && (
          <div className="rounded-2xl border border-rose-500/30 bg-rose-500/10 p-5 text-sm text-rose-200">
            {error}
          </div>
        )}

        {!loading && !error && data && data.items.length === 0 && (
          <div className="rounded-2xl border border-dashed border-slate-700 bg-slate-900/40 p-10 text-center text-slate-400">
            No operations logged yet. Make an edit in the builder to populate the timeline.
          </div>
        )}

        {!loading && !error && data && data.items.length > 0 && (
          <>
            <div className="space-y-3">
              {data.items.map((item) => {
                const statusBadge =
                  item.status === 'APPLIED'
                    ? 'border-emerald-500/35 bg-emerald-500/15 text-emerald-300'
                    : item.status === 'CONFLICT'
                      ? 'border-rose-500/35 bg-rose-500/15 text-rose-300'
                      : 'border-amber-500/35 bg-amber-500/15 text-amber-300';

                return (
                  <div
                    key={item.opId}
                    className="rounded-2xl border border-slate-800 bg-slate-900/75 p-4"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${statusBadge}`}
                        >
                          {item.status === 'APPLIED' && <CheckCircle2 className="h-3.5 w-3.5" />}
                          {item.status === 'CONFLICT' && <AlertTriangle className="h-3.5 w-3.5" />}
                          {item.status === 'REJECTED' && <XCircle className="h-3.5 w-3.5" />}
                          {item.status}
                        </span>
                        <span className="rounded-md bg-slate-800 px-2 py-0.5 font-mono text-xs text-slate-200">
                          {item.type}
                        </span>
                        <span className="font-mono text-xs text-indigo-300">{item.path}</span>
                      </div>
                      <span className="text-xs text-slate-400">
                        {item.seq ? `Seq #${item.seq} · ` : ''}
                        {new Date(item.createdAt).toLocaleString()}
                      </span>
                    </div>

                    <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-300">
                      <span>
                        By <strong className="text-white">{item.userEmail}</strong> on{' '}
                        <span className="text-indigo-200">{item.deviceName}</span>
                      </span>
                      <span>
                        base v{item.baseVersion ?? 0}
                        {item.newVersion !== null ? ` → v${item.newVersion}` : ''}
                      </span>
                    </div>

                    {item.value !== null && item.value !== undefined && (
                      <pre className="mt-2 overflow-x-auto rounded-xl bg-slate-950/75 px-3 py-2 font-mono text-xs text-slate-200">
                        {JSON.stringify(item.value)}
                      </pre>
                    )}

                    {item.reason && (
                      <p className="mt-2 text-xs text-slate-400">Note: {item.reason}</p>
                    )}
                  </div>
                );
              })}
            </div>

            <div className="flex items-center justify-between pt-2">
              <button
                type="button"
                disabled={page <= 0}
                onClick={() => setPage((p) => Math.max(0, p - 1))}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 px-4 py-2 text-sm text-slate-200 hover:bg-slate-800 disabled:opacity-40"
              >
                <ChevronLeft className="h-4 w-4" />
                Previous
              </button>
              <span className="text-xs text-slate-400">
                Page {data.page + 1} of {Math.max(1, data.totalPages)}
              </span>
              <button
                type="button"
                disabled={page + 1 >= data.totalPages}
                onClick={() => setPage((p) => p + 1)}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 px-4 py-2 text-sm text-slate-200 hover:bg-slate-800 disabled:opacity-40"
              >
                Next
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          </>
        )}
      </main>
    </div>
  );
}
