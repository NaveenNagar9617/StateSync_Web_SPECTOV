import { useEffect } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, History, Users, ShieldAlert, Wifi, WifiOff, AlertCircle, AlertTriangle, X } from 'lucide-react';
import { useAppStore } from '../store/useAppStore';
import { SyncBadge } from '../components/SyncBadge';
import { OfflineBanner } from '../components/OfflineBanner';
import { ResumeCard } from '../components/ResumeCard';
import { ConflictDialog } from '../components/ConflictDialog';
import { RejectedDraftsPanel } from '../components/RejectedDraftsPanel';
import { StepData } from '../components/wizard/StepData';
import { StepWidgets } from '../components/wizard/StepWidgets';
import { StepConfigure } from '../components/wizard/StepConfigure';
import { StepPublish } from '../components/wizard/StepPublish';

const STEPS: { id: 1 | 2 | 3 | 4; label: string }[] = [
  { id: 1, label: '1. Data' },
  { id: 2, label: '2. Widgets' },
  { id: 3, label: '3. Configure' },
  { id: 4, label: '4. Publish' },
];

export function BuilderPage() {
  const { workspaceId } = useParams<{ workspaceId: string }>();
  const location = useLocation();
  const navigate = useNavigate();

  const openWorkspace = useAppStore((s) => s.openWorkspace);
  const closeWorkspace = useAppStore((s) => s.closeWorkspace);
  const setRoute = useAppStore((s) => s.setRoute);
  const loading = useAppStore((s) => s.workspaceLoading);
  const error = useAppStore((s) => s.workspaceError);
  const role = useAppStore((s) => s.activeRole);
  const lastSeq = useAppStore((s) => s.lastSeq);
  const dashboard = useAppStore((s) => s.dashboard);
  const outboxOps = useAppStore((s) => s.outboxOps);
  const conflicts = useAppStore((s) => s.conflicts);
  const browserOnline = useAppStore((s) => s.browserOnline);
  const manualOffline = useAppStore((s) => s.manualOffline);
  const isSyncing = useAppStore((s) => s.isSyncing);
  const syncError = useAppStore((s) => s.syncError);
  const toggleManualOffline = useAppStore((s) => s.toggleManualOffline);

  const wizardStep = useAppStore((s) => s.wizardStep);
  const selectedWidgetId = useAppStore((s) => s.selectedWidgetId);
  const drafts = useAppStore((s) => s.drafts);
  const pendingAction = useAppStore((s) => s.pendingAction);

  const resumeCandidate = useAppStore((s) => s.resumeCandidate);
  const resumeNotice = useAppStore((s) => s.resumeNotice);
  const scrollToWidgetId = useAppStore((s) => s.scrollToWidgetId);
  const resumeFromCandidate = useAppStore((s) => s.resumeFromCandidate);
  const dismissResumeCard = useAppStore((s) => s.dismissResumeCard);
  const clearResumeNotice = useAppStore((s) => s.clearResumeNotice);
  const clearScrollToWidget = useAppStore((s) => s.clearScrollToWidget);

  const conflictDialogOpen = useAppStore((s) => s.conflictDialogOpen);
  const resolvingConflict = useAppStore((s) => s.resolvingConflict);
  const conflictError = useAppStore((s) => s.conflictError);
  const setConflictDialogOpen = useAppStore((s) => s.setConflictDialogOpen);
  const resolveConflict = useAppStore((s) => s.resolveConflict);

  const publishing = useAppStore((s) => s.publishing);
  const publishError = useAppStore((s) => s.publishError);
  const publishDashboard = useAppStore((s) => s.publishDashboard);
  const dismissRejectedOp = useAppStore((s) => s.dismissRejectedOp);
  const retryRejectedOp = useAppStore((s) => s.retryRejectedOp);

  const setWizardStep = useAppStore((s) => s.setWizardStep);
  const setSelectedWidgetId = useAppStore((s) => s.setSelectedWidgetId);
  const updateDashboardTitle = useAppStore((s) => s.updateDashboardTitle);
  const selectDataSource = useAppStore((s) => s.selectDataSource);
  const addWidget = useAppStore((s) => s.addWidget);
  const moveWidget = useAppStore((s) => s.moveWidget);
  const deleteWidget = useAppStore((s) => s.deleteWidget);
  const updateWidgetDraft = useAppStore((s) => s.updateWidgetDraft);
  const applyWidgetDraft = useAppStore((s) => s.applyWidgetDraft);
  const discardWidgetDraft = useAppStore((s) => s.discardWidgetDraft);
  const togglePublishCheck = useAppStore((s) => s.togglePublishCheck);

  useEffect(() => {
    if (workspaceId) {
      void openWorkspace(workspaceId, location.pathname);
    }
    return () => {
      closeWorkspace();
    };
  }, [workspaceId, openWorkspace, closeWorkspace]);

  useEffect(() => {
    if (workspaceId) {
      setRoute(location.pathname);
    }
  }, [location.pathname, workspaceId, setRoute]);

  useEffect(() => {
    if (!scrollToWidgetId) return;
    const timer = window.setTimeout(() => {
      const el = document.getElementById(`widget-card-${scrollToWidgetId}`);
      el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      clearScrollToWidget();
    }, 100);
    return () => window.clearTimeout(timer);
  }, [scrollToWidgetId, wizardStep, clearScrollToWidget]);

  const handleResume = async () => {
    const targetRoute = await resumeFromCandidate();
    if (targetRoute && targetRoute !== location.pathname) {
      navigate(targetRoute);
    }
  };

  const canEdit = role === 'OWNER' || role === 'EDITOR';
  const effectiveOffline = manualOffline || !browserOnline;
  const pendingOps = outboxOps.filter((o) => o.status === 'PENDING' || o.status === 'INFLIGHT');
  const rejectedOps = outboxOps.filter((o) => o.status === 'REJECTED');
  const openConflicts = conflicts.filter((c) => !c.resolvedAt);
  const conflictedPaths = new Set(openConflicts.map((c) => c.path));

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100">
      <header className="border-b border-slate-800 bg-slate-900/80 backdrop-blur">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3.5 sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <Link
              to="/workspaces"
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-slate-700 bg-slate-950 text-slate-300 hover:bg-slate-800"
              aria-label="Back to workspaces"
            >
              <ArrowLeft className="h-4 w-4" />
            </Link>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="truncate text-base font-bold text-white sm:text-lg">
                  {dashboard.title}
                </h1>
                <span className="rounded-full border border-indigo-500/30 bg-indigo-500/10 px-2.5 py-0.5 text-xs font-medium text-indigo-300">
                  {role}
                </span>
                <span
                  className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${
                    dashboard.status === 'PUBLISHED'
                      ? 'border border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
                      : 'border border-amber-500/30 bg-amber-500/10 text-amber-300'
                  }`}
                >
                  {dashboard.status}
                </span>
              </div>
              <p className="text-xs text-slate-400">Seq #{lastSeq}</p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <SyncBadge
              isOffline={effectiveOffline}
              isSyncing={isSyncing}
              pendingCount={pendingOps.length}
              conflictCount={openConflicts.length}
              rejectedCount={rejectedOps.length}
            />

            {openConflicts.length > 0 && (
              <button
                type="button"
                onClick={() => setConflictDialogOpen(true)}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-rose-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-rose-500"
              >
                <AlertTriangle className="h-4 w-4" />
                Resolve ({openConflicts.length})
              </button>
            )}

            <button
              type="button"
              onClick={toggleManualOffline}
              className={`inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-semibold transition-colors ${
                manualOffline
                  ? 'border-amber-500/50 bg-amber-500/20 text-amber-200'
                  : 'border-slate-700 bg-slate-950 text-slate-300 hover:bg-slate-800'
              }`}
            >
              {effectiveOffline ? <WifiOff className="h-4 w-4" /> : <Wifi className="h-4 w-4 text-emerald-400" />}
              {manualOffline ? 'Go Online' : 'Go Offline'}
            </button>

            <Link
              to={`/workspaces/${workspaceId}/history`}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2 text-xs font-medium text-slate-200 hover:bg-slate-800"
            >
              <History className="h-4 w-4" />
              History
            </Link>
            {role === 'OWNER' && (
              <Link
                to={`/workspaces/${workspaceId}/members`}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2 text-xs font-medium text-slate-200 hover:bg-slate-800"
              >
                <Users className="h-4 w-4" />
                Members
              </Link>
            )}
          </div>
        </div>

        <nav className="mx-auto grid max-w-6xl grid-cols-4 gap-2 px-4 pb-3 sm:px-6">
          {STEPS.map((s) => (
            <button
              key={s.id}
              type="button"
              onClick={() => setWizardStep(s.id)}
              className={`min-h-[44px] rounded-xl px-3 py-2 text-xs font-semibold transition-all sm:text-sm ${
                wizardStep === s.id
                  ? 'bg-indigo-600 text-white shadow'
                  : 'border border-slate-800 bg-slate-950/70 text-slate-400 hover:border-slate-700 hover:text-slate-200'
              }`}
            >
              {s.label}
            </button>
          ))}
        </nav>
      </header>

      <OfflineBanner
        visible={effectiveOffline}
        pendingCount={pendingOps.length}
        manualOffline={manualOffline}
      />

      <main className="mx-auto max-w-6xl space-y-6 px-4 py-6 sm:px-6">
        {openConflicts.length > 0 && (
          <div className="flex flex-col gap-3 rounded-2xl border border-rose-500/40 bg-rose-500/15 p-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-2.5 text-sm text-rose-100">
              <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-rose-300" />
              <div>
                <p className="font-semibold">
                  {openConflicts.length} open conflict{openConflicts.length === 1 ? '' : 's'} detected
                </p>
                <p className="text-xs text-rose-200/80">
                  Conflicted fields are temporarily locked until resolved.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setConflictDialogOpen(true)}
              className="min-h-[44px] shrink-0 rounded-xl bg-rose-600 px-4 py-2 text-sm font-semibold text-white hover:bg-rose-500"
            >
              Review &amp; Resolve
            </button>
          </div>
        )}

        <RejectedDraftsPanel
          rejectedOps={rejectedOps}
          canEdit={canEdit}
          onDismiss={(id) => void dismissRejectedOp(id)}
          onRetry={(id) => void retryRejectedOp(id)}
        />

        {resumeCandidate && (
          <ResumeCard
            session={resumeCandidate}
            widgets={dashboard.widgets}
            onResume={() => void handleResume()}
            onStartFresh={() => void dismissResumeCard()}
          />
        )}

        {resumeNotice && (
          <div className="flex items-start justify-between gap-3 rounded-xl border border-amber-500/40 bg-amber-500/15 px-4 py-3 text-sm text-amber-100">
            <div className="flex items-start gap-2.5">
              <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-amber-300" />
              <span>{resumeNotice}</span>
            </div>
            <button
              type="button"
              aria-label="Dismiss notice"
              onClick={clearResumeNotice}
              className="rounded-lg p-1 text-amber-200 hover:bg-amber-500/20"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        )}

        {syncError && !effectiveOffline && (
          <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-2.5 text-xs text-amber-200">
            Sync notice: {syncError}
          </div>
        )}

        {!canEdit && !loading && (
          <div className="flex items-center gap-2.5 rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-sm text-amber-200">
            <ShieldAlert className="h-5 w-5 shrink-0" />
            <span>Read-only mode ({role}). Editing controls are disabled on this workspace.</span>
          </div>
        )}

        {loading && (
          <div className="rounded-2xl border border-slate-800 bg-slate-900/50 p-12 text-center text-slate-400">
            Loading dashboard workspace...
          </div>
        )}

        {error && (
          <div className="rounded-2xl border border-rose-500/30 bg-rose-500/10 p-6 text-sm text-rose-200">
            {error}
          </div>
        )}

        {!loading && !error && (
          <>
            {wizardStep === 1 && (
              <StepData
                title={dashboard.title}
                dataSource={dashboard.dataSource}
                canEdit={canEdit && !conflictedPaths.has('dashboard/title') && !conflictedPaths.has('dashboard/dataSource')}
                onTitleChange={(t) => void updateDashboardTitle(t)}
                onSelectDataSource={(ds) => void selectDataSource(ds)}
                onNext={() => setWizardStep(2)}
              />
            )}

            {wizardStep === 2 && (
              <StepWidgets
                widgets={dashboard.widgets}
                dataSource={dashboard.dataSource}
                selectedWidgetId={selectedWidgetId}
                canEdit={canEdit}
                onAddWidget={(type) => void addWidget(type)}
                onMoveWidget={(id, dir) => void moveWidget(id, dir)}
                onDeleteWidget={(id) => void deleteWidget(id)}
                onSelectWidget={setSelectedWidgetId}
                onConfigureWidget={(id) => {
                  setSelectedWidgetId(id);
                  setWizardStep(3);
                }}
                onBack={() => setWizardStep(1)}
                onNext={() => setWizardStep(3)}
              />
            )}

            {wizardStep === 3 && (
              <StepConfigure
                widgets={dashboard.widgets}
                dataSource={dashboard.dataSource}
                selectedWidgetId={selectedWidgetId}
                drafts={drafts}
                canEdit={canEdit}
                conflictedPaths={conflictedPaths}
                onSelectWidget={setSelectedWidgetId}
                onUpdateDraft={updateWidgetDraft}
                onApplyDraft={(id) => void applyWidgetDraft(id)}
                onDiscardDraft={discardWidgetDraft}
                onBack={() => setWizardStep(2)}
                onNext={() => setWizardStep(4)}
              />
            )}

            {wizardStep === 4 && (
              <StepPublish
                title={dashboard.title}
                dataSource={dashboard.dataSource}
                status={dashboard.status}
                widgets={dashboard.widgets}
                role={role}
                checkedItems={pendingAction.checked}
                hasPendingOutbox={pendingOps.length > 0}
                openConflictCount={openConflicts.length}
                isOffline={effectiveOffline}
                publishing={publishing}
                publishError={publishError}
                onToggleCheck={togglePublishCheck}
                onPublish={() => void publishDashboard()}
                onBack={() => setWizardStep(3)}
              />
            )}
          </>
        )}
      </main>

      <ConflictDialog
        open={conflictDialogOpen}
        conflicts={openConflicts}
        isOffline={effectiveOffline}
        canEdit={canEdit}
        resolving={resolvingConflict}
        error={conflictError}
        onClose={() => setConflictDialogOpen(false)}
        onResolve={resolveConflict}
      />
    </div>
  );
}
