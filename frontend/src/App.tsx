import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthPage } from './pages/AuthPage';
import { WorkspaceListPage } from './pages/WorkspaceListPage';
import { BuilderPage } from './pages/BuilderPage';
import { HistoryPage } from './pages/HistoryPage';
import { MembersPage } from './pages/MembersPage';
import { ReauthModal } from './components/ReauthModal';
import { useAppStore } from './store/useAppStore';

function RequireAuth({ children }: { children: React.ReactNode }) {
  const token = useAppStore((s) => s.token);
  if (!token) {
    return <Navigate to="/login" replace />;
  }
  return <>{children}</>;
}

export default function App() {
  const token = useAppStore((s) => s.token);

  return (
    <BrowserRouter>
      <ReauthModal />
      <Routes>
        <Route path="/login" element={<AuthPage />} />
        <Route
          path="/workspaces"
          element={
            <RequireAuth>
              <WorkspaceListPage />
            </RequireAuth>
          }
        />
        <Route
          path="/workspaces/:workspaceId"
          element={
            <RequireAuth>
              <BuilderPage />
            </RequireAuth>
          }
        />
        <Route
          path="/workspaces/:workspaceId/history"
          element={
            <RequireAuth>
              <HistoryPage />
            </RequireAuth>
          }
        />
        <Route
          path="/workspaces/:workspaceId/members"
          element={
            <RequireAuth>
              <MembersPage />
            </RequireAuth>
          }
        />
        <Route
          path="*"
          element={<Navigate to={token ? '/workspaces' : '/login'} replace />}
        />
      </Routes>
    </BrowserRouter>
  );
}
