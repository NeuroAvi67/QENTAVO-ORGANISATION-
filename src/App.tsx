import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { ErrorBoundary } from './components/ErrorBoundary';
import { LoadingSkeleton } from './components/UIPrimitives';
import { AuthProvider, useAuth } from './context/AuthContext';
import { WorkspaceProvider } from './context/WorkspaceContext';
import { CommandLayout } from './layouts/CommandLayout';
import { ActivityHistoryPage } from './pages/ActivityHistoryPage';
import { AdminControlCentrePage } from './pages/AdminControlCentrePage';
import { AIAssistantPage } from './pages/AIAssistantPage';
import { AnalyticsPage } from './pages/AnalyticsPage';
import { AnnouncementsPage } from './pages/AnnouncementsPage';
import { DailyReportsPage } from './pages/DailyReportsPage';
import { IdeasPage } from './pages/IdeasPage';
import { LoginPage } from './pages/LoginPage';
import { MyWorkspacePage } from './pages/MyWorkspacePage';
import { OverviewPage } from './pages/OverviewPage';
import { ProjectsPage } from './pages/ProjectsPage';
import { SettingsPage } from './pages/SettingsPage';
import { TasksPage } from './pages/TasksPage';
import { TeamPage } from './pages/TeamPage';

function AppRoutes() {
  const { user, authReady, isAdmin } = useAuth();

  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#060911] p-8 max-w-4xl mx-auto flex flex-col justify-center">
        <LoadingSkeleton rows={4} />
      </div>
    );
  }

  if (!user) {
    return <LoginPage />;
  }

  return (
    <CommandLayout>
      <Routes>
        <Route path="/" element={<OverviewPage />} />
        <Route path="/workspace" element={<MyWorkspacePage />} />
        <Route path="/team" element={<TeamPage />} />
        <Route path="/tasks" element={<TasksPage />} />
        <Route path="/projects" element={<ProjectsPage />} />
        <Route path="/reports" element={<DailyReportsPage />} />
        <Route path="/ideas" element={<IdeasPage />} />
        <Route path="/announcements" element={<AnnouncementsPage />} />
        <Route path="/analytics" element={<AnalyticsPage />} />
        <Route path="/activity" element={<ActivityHistoryPage />} />
        <Route path="/assistant" element={<AIAssistantPage />} />
        <Route
          path="/control-centre"
          element={isAdmin ? <AdminControlCentrePage /> : <Navigate to="/" replace />}
        />
        <Route path="/settings" element={<SettingsPage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </CommandLayout>
  );
}

export default function App() {
  const basename = import.meta.env.BASE_URL || '/';

  return (
    <ErrorBoundary>
      <BrowserRouter basename={basename}>
        <AuthProvider>
          <WorkspaceProvider>
            <AppRoutes />
          </WorkspaceProvider>
        </AuthProvider>
      </BrowserRouter>
    </ErrorBoundary>
  );
}
