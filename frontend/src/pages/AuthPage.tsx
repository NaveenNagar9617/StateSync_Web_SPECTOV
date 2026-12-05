import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Laptop, Layers } from 'lucide-react';
import { useAppStore } from '../store/useAppStore';

export function AuthPage() {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [deviceName, setDeviceName] = useState('Laptop Browser');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const login = useAppStore((s) => s.login);
  const register = useAppStore((s) => s.register);
  const navigate = useNavigate();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      if (mode === 'login') {
        await login(email, password, deviceName);
      } else {
        await register(email, password, deviceName);
      }
      navigate('/workspaces');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <main className="min-h-screen bg-slate-950 text-slate-100 flex items-center justify-center p-4 sm:p-6">
      <div className="w-full max-w-md rounded-2xl border border-slate-800 bg-slate-900/90 p-6 sm:p-8 shadow-2xl">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-indigo-600 text-white">
            <Layers className="h-6 w-6" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-white">StateSync Web</h1>
            <p className="text-xs text-slate-400">Don&apos;t just save data. Resume the work.</p>
          </div>
        </div>

        <div className="mt-6 grid grid-cols-2 rounded-xl bg-slate-950 p-1">
          <button
            type="button"
            onClick={() => {
              setMode('login');
              setError(null);
            }}
            className={`min-h-[44px] rounded-lg text-sm font-semibold transition-colors ${
              mode === 'login' ? 'bg-indigo-600 text-white' : 'text-slate-400 hover:text-white'
            }`}
          >
            Sign In
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('register');
              setError(null);
            }}
            className={`min-h-[44px] rounded-lg text-sm font-semibold transition-colors ${
              mode === 'register' ? 'bg-indigo-600 text-white' : 'text-slate-400 hover:text-white'
            }`}
          >
            Create Account
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-6 space-y-4">
          <div>
            <label htmlFor="auth-email" className="block text-sm font-medium text-slate-300">
              Email
            </label>
            <input
              id="auth-email"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="alex@company.com"
              className="mt-1.5 w-full min-h-[44px] rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2 text-sm text-white placeholder-slate-500 focus:border-indigo-400 focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="auth-password" className="block text-sm font-medium text-slate-300">
              Password
            </label>
            <input
              id="auth-password"
              type="password"
              required
              minLength={6}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Minimum 6 characters"
              className="mt-1.5 w-full min-h-[44px] rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2 text-sm text-white placeholder-slate-500 focus:border-indigo-400 focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="auth-device" className="block text-sm font-medium text-slate-300">
              Device Name
            </label>
            <div className="relative mt-1.5">
              <Laptop className="pointer-events-none absolute left-3.5 top-3.5 h-4 w-4 text-slate-500" />
              <input
                id="auth-device"
                type="text"
                required
                value={deviceName}
                onChange={(e) => setDeviceName(e.target.value)}
                placeholder="e.g., MacBook Pro or iPad"
                className="w-full min-h-[44px] rounded-xl border border-slate-700 bg-slate-950 pl-10 pr-3.5 py-2 text-sm text-white placeholder-slate-500 focus:border-indigo-400 focus:outline-none"
              />
            </div>
            <p className="mt-1 text-xs text-slate-500">
              Used to identify where your unfinished work came from when resuming across devices.
            </p>
          </div>

          {error && (
            <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-sm text-rose-200">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="min-h-[48px] w-full rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-500 disabled:opacity-50"
          >
            {submitting
              ? 'Please wait...'
              : mode === 'login'
                ? 'Sign In & Register Device'
                : 'Create Account & Device'}
          </button>
        </form>

        {mode === 'login' && (
          <div className="mt-5 border-t border-slate-800 pt-4">
            <p className="text-xs font-medium text-slate-400">
              Local demo accounts (password: <code className="text-slate-200">password123</code>)
            </p>
            <div className="mt-2 grid grid-cols-3 gap-2">
              {[
                { label: 'Owner', email: 'owner@statesync.dev', dev: 'Owner Laptop' },
                { label: 'Editor', email: 'editor@statesync.dev', dev: 'Editor Tablet' },
                { label: 'Viewer', email: 'viewer@statesync.dev', dev: 'Viewer iPad' },
              ].map((demo) => (
                <button
                  key={demo.email}
                  type="button"
                  onClick={() => {
                    setEmail(demo.email);
                    setPassword('password123');
                    setDeviceName(demo.dev);
                  }}
                  className="min-h-[40px] rounded-lg border border-slate-700 bg-slate-950 px-2 py-1.5 text-xs font-medium text-slate-300 hover:border-indigo-400 hover:text-white"
                >
                  {demo.label}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </main>
  );
}
