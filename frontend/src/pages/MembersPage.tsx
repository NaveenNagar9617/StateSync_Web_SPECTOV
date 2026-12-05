import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, Shield, Trash2, UserPlus } from 'lucide-react';
import { workspaceApi } from '../api/client';
import type { MemberView, Role } from '../api/types';
import { useAppStore } from '../store/useAppStore';

export function MembersPage() {
  const { workspaceId } = useParams<{ workspaceId: string }>();
  const token = useAppStore((s) => s.token);
  const currentUser = useAppStore((s) => s.user);
  const lastNoticeTick = useAppStore((s) => s.lastNoticeTick);

  const [members, setMembers] = useState<MemberView[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteRole, setInviteRole] = useState<Role>('EDITOR');
  const [saving, setSaving] = useState(false);

  const load = async () => {
    if (!token || !workspaceId) return;
    setLoading(true);
    setError(null);
    try {
      const list = await workspaceApi.listMembers(token, workspaceId);
      setMembers(list);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load workspace members');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, [token, workspaceId, lastNoticeTick]);

  const ownerCount = members.filter((m) => m.role === 'OWNER').length;

  const handleInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token || !workspaceId || !inviteEmail.trim()) return;
    setSaving(true);
    setActionError(null);
    try {
      const updated = await workspaceApi.updateMember(token, workspaceId, inviteEmail.trim(), inviteRole);
      setMembers(updated);
      setInviteEmail('');
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to update member');
    } finally {
      setSaving(false);
    }
  };

  const handleRoleChange = async (email: string, nextRole: Role) => {
    if (!token || !workspaceId) return;
    setActionError(null);
    try {
      const updated = await workspaceApi.updateMember(token, workspaceId, email, nextRole);
      setMembers(updated);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to change role');
    }
  };

  const handleRemove = async (userId: string) => {
    if (!token || !workspaceId) return;
    setActionError(null);
    try {
      const updated = await workspaceApi.removeMember(token, workspaceId, userId);
      setMembers(updated);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to remove member');
    }
  };

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100">
      <header className="border-b border-slate-800 bg-slate-900/80">
        <div className="mx-auto flex max-w-4xl items-center gap-3 px-4 py-4 sm:px-6">
          <Link
            to={`/workspaces/${workspaceId}`}
            className="flex h-11 w-11 items-center justify-center rounded-xl border border-slate-700 bg-slate-950 text-slate-300 hover:bg-slate-800"
          >
            <ArrowLeft className="h-4 w-4" />
          </Link>
          <div>
            <h1 className="text-lg font-bold text-white">Workspace Members &amp; Roles</h1>
            <p className="text-xs text-slate-400">
              Only OWNER can invite, change roles, or remove members. The last OWNER cannot be removed.
            </p>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-4xl space-y-6 px-4 py-6 sm:px-6">
        {loading && (
          <div className="rounded-2xl border border-slate-800 bg-slate-900/50 p-10 text-center text-slate-400">
            Loading members...
          </div>
        )}

        {error && (
          <div className="flex items-center gap-2.5 rounded-2xl border border-rose-500/30 bg-rose-500/10 p-5 text-sm text-rose-200">
            <Shield className="h-5 w-5 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {!loading && !error && (
          <>
            <form
              onSubmit={handleInvite}
              className="rounded-2xl border border-slate-800 bg-slate-900/75 p-5 space-y-3"
            >
              <h2 className="text-sm font-semibold text-white">Add or Update Member by Email</h2>
              <div className="flex flex-col gap-3 sm:flex-row">
                <input
                  type="email"
                  required
                  value={inviteEmail}
                  onChange={(e) => setInviteEmail(e.target.value)}
                  placeholder="teammate@company.com"
                  className="min-h-[44px] flex-1 rounded-xl border border-slate-700 bg-slate-950 px-4 py-2 text-sm text-white placeholder-slate-500 focus:border-indigo-400 focus:outline-none"
                />
                <select
                  value={inviteRole}
                  onChange={(e) => setInviteRole(e.target.value as Role)}
                  className="min-h-[44px] rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2 text-sm text-white focus:border-indigo-400 focus:outline-none"
                >
                  <option value="EDITOR">EDITOR</option>
                  <option value="VIEWER">VIEWER</option>
                  <option value="OWNER">OWNER</option>
                </select>
                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-indigo-600 px-5 py-2 text-sm font-semibold text-white hover:bg-indigo-500 disabled:opacity-50"
                >
                  <UserPlus className="h-4 w-4" />
                  {saving ? 'Saving...' : 'Add / Set Role'}
                </button>
              </div>
              {actionError && (
                <p className="text-sm text-rose-300">{actionError}</p>
              )}
            </form>

            <div className="divide-y divide-slate-800 rounded-2xl border border-slate-800 bg-slate-900/75">
              {members.map((m) => {
                const isLastOwner = m.role === 'OWNER' && ownerCount <= 1;
                return (
                  <div
                    key={m.userId}
                    className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div>
                      <p className="font-medium text-white">
                        {m.email}
                        {m.userId === currentUser?.id ? (
                          <span className="ml-2 text-xs text-indigo-300">(You)</span>
                        ) : null}
                      </p>
                      <p className="text-xs text-slate-400">{m.userId}</p>
                    </div>

                    <div className="flex items-center gap-2">
                      <select
                        value={m.role}
                        disabled={isLastOwner}
                        onChange={(e) => void handleRoleChange(m.email, e.target.value as Role)}
                        className="min-h-[44px] rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white disabled:opacity-50"
                      >
                        <option value="OWNER">OWNER</option>
                        <option value="EDITOR">EDITOR</option>
                        <option value="VIEWER">VIEWER</option>
                      </select>
                      <button
                        type="button"
                        disabled={isLastOwner}
                        title={isLastOwner ? 'Last owner cannot be removed' : 'Remove member'}
                        onClick={() => void handleRemove(m.userId)}
                        className="flex h-11 w-11 items-center justify-center rounded-xl border border-rose-500/30 bg-rose-500/10 text-rose-300 hover:bg-rose-500/20 disabled:opacity-35"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </>
        )}
      </main>
    </div>
  );
}
