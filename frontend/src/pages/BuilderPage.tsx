import { useEffect } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, History, Users, ShieldAlert } from 'lucide-react';
import { useAppStore } from '../store/useAppStore';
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

  const openWorkspace = useAppStore((s) => s.openWorkspace);
  const loading = useAppStore((s) => s.workspaceLoading);
  const error = useAppStore((s) => s.workspaceError);
  const role = useAppStore((s) => s.activeRole);
  const lastSeq = useAppStore((s) => s.lastSeq);
  const dashboard = useAppStore((s) => s.dashboard);
  const wizardStep = useAppStore((s) => s.wizardStep);
  const selectedWidgetId = useAppStore((s) => s.selectedWidgetId);
  const drafts = useAppStore((s) => s.drafts);
  const pendingAction = useAppStore((s) => s.pendingAction);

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
  const markPublishedLocal = useAppStore((s) => s.markPublishedLocal);

  useEffect(() => {
    if (workspaceId) {
      void openWorkspace(workspaceId);
    }
  }, [workspaceId, openWorkspace]);

  const canEdit = role === 'OWNER' || role === 'EDITOR';

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100">
      <header className="border-b border-slate-800 bg-slate-900/80 backdrop-blur">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3.5 sm:px-6">
          <div className="flex items-center gap-3 min-w-0">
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
            <Link
              to={`/workspaces/${workspaceId}/history`}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2 text-xs font-medium text-slate-200 hover:bg-slate-800"
            >
              <History className="h-4 w-4" />
              History
            </Link>
            <Link
              to={`/workspaces/${workspaceId}/members`}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2 text-xs font-medium text-slate-200 hover:bg-slate-800"
            >
              <Users className="h-4 w-4" />
              Members
            </Link>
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

      <main className="mx-auto max-w-6xl space-y-6 px-4 py-6 sm:px-6">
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
                canEdit={canEdit}
                onTitleChange={updateDashboardTitle}
                onSelectDataSource={selectDataSource}
                onNext={() => setWizardStep(2)}
              />
            )}

            {wizardStep === 2 && (
              <StepWidgets
                widgets={dashboard.widgets}
                dataSource={dashboard.dataSource}
                selectedWidgetId={selectedWidgetId}
                canEdit={canEdit}
                onAddWidget={addWidget}
                onMoveWidget={moveWidget}
                onDeleteWidget={deleteWidget}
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
                onSelectWidget={setSelectedWidgetId}
                onUpdateDraft={updateWidgetDraft}
                onApplyDraft={applyWidgetDraft}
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
                hasPendingOutbox={false}
                openConflictCount={0}
                isOffline={false}
                publishing={false}
                publishError={null}
                onToggleCheck={togglePublishCheck}
                onPublish={markPublishedLocal}
                onBack={() => setWizardStep(3)}
              />
            )}
          </>
        )}
      </main>
    </div>
  );
}
