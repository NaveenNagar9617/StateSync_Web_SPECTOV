import { useEffect, useState } from 'react';

interface HealthResponse {
  status: string;
  database: string;
  service: string;
  timestamp: string;
}

export default function App() {
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const checkHealth = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/health');
      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }
      const data: HealthResponse = await res.json();
      setHealth(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to reach backend');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void checkHealth();
  }, []);

  return (
    <main className="min-h-screen bg-slate-950 text-slate-100 flex items-center justify-center p-6">
      <div className="w-full max-w-lg rounded-2xl border border-slate-800 bg-slate-900/90 p-8 shadow-2xl">
        <div className="flex items-center justify-between gap-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-widest text-indigo-400">
              StateSync Web
            </p>
            <h1 className="mt-1 text-2xl font-bold text-white">
              Don&apos;t just save data. Resume the work.
            </h1>
          </div>
          <span
            className={`inline-flex items-center gap-2 rounded-full px-3 py-1 text-xs font-medium ${
              health?.status === 'UP'
                ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                : 'bg-amber-500/15 text-amber-300 border border-amber-500/30'
            }`}
          >
            <span
              className={`h-2 w-2 rounded-full ${
                health?.status === 'UP' ? 'bg-emerald-400' : 'bg-amber-400'
              }`}
            />
            {loading ? 'Checking...' : health?.status ?? 'Unavailable'}
          </span>
        </div>

        <div className="mt-6 rounded-xl border border-slate-800 bg-slate-950/70 p-4 text-sm">
          <div className="flex items-center justify-between text-slate-400">
            <span>Backend Health (`/api/health`)</span>
            <button
              type="button"
              onClick={() => void checkHealth()}
              className="rounded-lg bg-slate-800 px-3 py-1 text-xs font-medium text-slate-200 hover:bg-slate-700"
            >
              Refresh
            </button>
          </div>
          {loading && <p className="mt-3 text-slate-400">Connecting to Spring Boot backend...</p>}
          {error && <p className="mt-3 text-rose-400">Error: {error}</p>}
          {health && (
            <pre className="mt-3 overflow-x-auto text-xs text-emerald-300">
              {JSON.stringify(health, null, 2)}
            </pre>
          )}
        </div>
      </div>
    </main>
  );
}
