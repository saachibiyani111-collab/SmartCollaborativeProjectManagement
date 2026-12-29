import { lazy, Suspense, type ReactNode } from 'react';
import { Navigate, Outlet, Route, Routes, useLocation } from 'react-router-dom';
import { useAuth } from './contexts/AuthContext';
import { AppLayout } from './layouts/AppLayout';
import { FullScreenLoader, NoAccess, NotFoundInApp, NotFoundPage } from './pages/StatusPages';

const LandingPage = lazy(() => import('./pages/LandingPage'));
const LoginPage = lazy(() => import('./features/auth/LoginPage'));
const RegisterPage = lazy(() => import('./features/auth/RegisterPage'));
const ForgotPasswordPage = lazy(() => import('./features/auth/PasswordPages').then((m) => ({ default: m.ForgotPasswordPage })));
const ResetPasswordPage = lazy(() => import('./features/auth/PasswordPages').then((m) => ({ default: m.ResetPasswordPage })));
const InvitePage = lazy(() => import('./features/auth/InvitationPages').then((m) => ({ default: m.InvitePage })));
const OnboardingPage = lazy(() => import('./features/auth/InvitationPages').then((m) => ({ default: m.OnboardingPage })));
const InvitationsPage = lazy(() => import('./features/auth/InvitationPages').then((m) => ({ default: m.InvitationsPage })));
const DashboardPage = lazy(() => import('./features/dashboard/DashboardPage'));
const ProjectsPage = lazy(() => import('./features/projects/ProjectsPage'));
const ProjectPage = lazy(() => import('./features/projects/ProjectPage'));
const ReportsPage = lazy(() => import('./features/projects/ReportsPage'));
const BoardPage = lazy(() => import('./features/kanban/BoardPage'));
const TaskPage = lazy(() => import('./features/tasks/TaskPage'));
const MyTasksPage = lazy(() => import('./features/tasks/MyTasksPage'));
const TeamPage = lazy(() => import('./features/team/TeamPages').then((m) => ({ default: m.TeamPage })));
const TeamMemberPage = lazy(() => import('./features/team/TeamPages').then((m) => ({ default: m.TeamMemberPage })));
const AllocationPage = lazy(() => import('./features/allocation/AllocationPage'));
const WorkloadPage = lazy(() => import('./features/workload/WorkloadPage'));
const WhatIfPage = lazy(() => import('./features/workload/WhatIfPage'));
const RiskPage = lazy(() => import('./features/risk/RiskPage'));
const SkillGapPage = lazy(() => import('./features/skills/SkillGapPage'));
const SettingsPage = lazy(() => import('./features/settings/SettingsPage'));
const MessagesPage = lazy(() => import('./features/chat/MessagesPage'));
const FilesPage = lazy(() => import('./features/files/FilesPage'));
const NotificationsPage = lazy(() => import('./features/notifications/NotificationsPage'));
const GithubPage = lazy(() => import('./features/github/GithubPage'));

/** Pages for visitors: a signed-in user is sent to the dashboard instead. */
function GuestOnly() {
  const { status } = useAuth();
  const location = useLocation();
  if (status === 'loading') return <FullScreenLoader />;
  if (status === 'ready') {
    const from = (location.state as { from?: string } | null)?.from;
    return <Navigate to={from ?? '/dashboard'} replace />;
  }
  return <Outlet />;
}

/** Pages that need a session: a visitor is sent to the sign-in page and comes back afterwards. */
function RequireAuth() {
  const { status } = useAuth();
  const location = useLocation();
  if (status === 'loading') return <FullScreenLoader />;
  if (status === 'guest') return <Navigate to="/login" replace state={{ from: location.pathname + location.search }} />;
  return <Outlet />;
}

/** The app shell needs an organization; without one the user creates or joins one first. */
function RequireOrg() {
  const { org } = useAuth();
  if (!org) return <Navigate to="/onboarding" replace />;
  return <Outlet />;
}

/** Wraps a page that only administrators and project managers may open. */
export function ManagersOnly({ children, what }: { children: ReactNode; what?: string }) {
  const { isManager } = useAuth();
  return isManager ? <>{children}</> : <NoAccess what={what} />;
}

export default function App() {
  return (
    <Suspense fallback={<FullScreenLoader />}>
      <Routes>
        <Route path="/" element={<LandingPage />} />
        <Route element={<GuestOnly />}>
          <Route path="/login" element={<LoginPage />} />
          <Route path="/register" element={<RegisterPage />} />
          <Route path="/forgot-password" element={<ForgotPasswordPage />} />
        </Route>
        <Route path="/reset-password" element={<ResetPasswordPage />} />
        <Route path="/invite/:token" element={<InvitePage />} />

        <Route element={<RequireAuth />}>
          <Route path="/onboarding" element={<OnboardingPage />} />
          <Route element={<RequireOrg />}>
            <Route element={<AppLayout />}>
              <Route path="/dashboard" element={<DashboardPage />} />
              <Route path="/invitations" element={<InvitationsPage />} />
              <Route path="/my-tasks" element={<MyTasksPage />} />
              <Route path="/projects" element={<ProjectsPage />} />
              <Route path="/projects/:projectId" element={<ProjectPage />} />
              <Route path="/projects/:projectId/:tab" element={<ProjectPage />} />
              <Route path="/board" element={<BoardPage />} />
              <Route path="/board/:projectId" element={<BoardPage />} />
              <Route path="/tasks/:taskId" element={<TaskPage />} />
              <Route path="/team" element={<TeamPage />} />
              <Route path="/team/:userId" element={<TeamMemberPage />} />
              <Route path="/workload" element={<WorkloadPage />} />
              <Route path="/allocation" element={<ManagersOnly what="Smart allocation"><AllocationPage /></ManagersOnly>} />
              <Route path="/risk" element={<ManagersOnly what="The risk monitor"><RiskPage /></ManagersOnly>} />
              <Route path="/skill-gap" element={<ManagersOnly what="Skill gap analysis"><SkillGapPage /></ManagersOnly>} />
              <Route path="/what-if" element={<ManagersOnly what="What-if simulation"><WhatIfPage /></ManagersOnly>} />
              <Route path="/reports" element={<ManagersOnly what="Reports"><ReportsPage /></ManagersOnly>} />
              <Route path="/settings" element={<SettingsPage />} />
              <Route path="/settings/:section" element={<SettingsPage />} />
              <Route path="/messages" element={<MessagesPage />} />
              <Route path="/messages/:conversationId" element={<MessagesPage />} />
              <Route path="/files" element={<FilesPage />} />
              <Route path="/notifications" element={<NotificationsPage />} />
              <Route path="/github" element={<GithubPage />} />
              <Route path="*" element={<NotFoundInApp />} />
            </Route>
          </Route>
        </Route>

        <Route path="*" element={<NotFoundPage />} />
      </Routes>
    </Suspense>
  );
}
