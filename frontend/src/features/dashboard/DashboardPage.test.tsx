import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError, api } from '@/services/api';
import { authValue, renderApp } from '@/test/utils';
import DashboardPage from './DashboardPage';

let role: 'ADMIN' | 'PROJECT_MANAGER' | 'TEAM_MEMBER' = 'PROJECT_MANAGER';
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => authValue(role), useOrg: () => authValue(role) }));

const task = { id: 5, title: 'ML Grade Predictor Module', projectId: 1, projectName: 'Smart Campus Management System', priority: 'HIGH', status: 'IN_PROGRESS', progress: 20, deadline: '2026-11-22', daysLeft: 2, assignedUserName: 'Rohan Gupta' };

const managerData = {
  role: 'PROJECT_MANAGER',
  today: '2026-11-20',
  organization: { id: 1, name: 'Smart Campus Labs' },
  manager: {
    totals: { projects: 1, tasks: 8, completed: 1, pending: 7, overdue: 0, highRisk: 2, unassigned: 3 },
    projects: [{ id: 1, name: 'Smart Campus Management System', status: 'IN_PROGRESS', deadline: '2026-12-30', daysLeft: 40, progress: 26.9, totalTasks: 8, completedTasks: 1 }],
    tasksByStatus: { NOT_STARTED: 3, IN_PROGRESS: 4, IN_REVIEW: 0, BLOCKED: 0, COMPLETED: 1 },
    highRiskTasks: [{ ...task, riskScore: 75, explanation: 'Critical deadline window (2 day(s) left) with only 20% progress completed.' }],
    upcomingDeadlines: [task],
    teamWorkload: [{ memberId: 5, fullName: 'Rohan Gupta', avatarColor: 'amber', available: true, score: 63.08, classification: 'MODERATE', label: 'Moderate', activeTaskCount: 2 }],
    recommendations: [{ task: { ...task, id: 4, title: 'Cloud Deployment Architecture', assignedUserName: null }, recommendedMemberId: 6, recommendedMemberName: 'Vikram Singh', recommendedMemberColor: 'indigo', overallScore: 97.0 }],
    activity: [{ id: 1, projectId: 1, projectName: 'Smart Campus Management System', taskId: 5, actorId: 5, actorName: 'Rohan Gupta', actorColor: 'amber', action: 'comment.added', summary: 'Rohan Gupta commented on "ML Grade Predictor Module"', createdAt: new Date().toISOString() }],
  },
};

const memberData = {
  role: 'TEAM_MEMBER',
  today: '2026-11-20',
  organization: { id: 1, name: 'Smart Campus Labs' },
  member: {
    totals: { assigned: 2, open: 1, completed: 1, overdue: 0, dueThisWeek: 0, averageProgress: 35 },
    myTasks: [{ ...task, id: 2, title: 'Backend Development', progress: 35, daysLeft: 10, assignedUserName: 'Aarav Patel' }],
    upcomingDeadlines: [],
    workload: { score: 26.67, classification: 'LOW', label: 'Low', activeTaskCount: 1, volumeScore: 10, effortScore: 16.67, remainingHours: 29.25 },
    notifications: [{ id: 9, title: 'Task Assigned', message: 'You have been assigned to "Backend Development".', type: 'ASSIGNMENT', isRead: false, link: '/tasks/2', createdAt: new Date().toISOString() }],
    unreadNotifications: 1,
    conversations: [],
    activity: [],
  },
};

describe('DashboardPage', () => {
  beforeEach(() => {
    role = 'PROJECT_MANAGER';
    vi.restoreAllMocks();
  });

  it('shows a loading state, then the project manager figures from the API', async () => {
    const get = vi.spyOn(api, 'get').mockResolvedValue(managerData);
    renderApp(<DashboardPage />);
    expect(screen.getByRole('status', { name: 'Loading the dashboard' })).toBeInTheDocument();

    expect(await screen.findByText('Project progress')).toBeInTheDocument();
    expect(get).toHaveBeenCalledWith('/orgs/1/dashboard');
    expect(screen.queryByRole('status', { name: 'Loading the dashboard' })).not.toBeInTheDocument();

    const highRisk = screen.getByText('High risk', { selector: 'p' }).closest('a') as HTMLElement;
    expect(within(highRisk).getByText('2')).toBeInTheDocument();
    expect(highRisk).toHaveAttribute('href', '/risk');
    expect(screen.getByText('63.1%')).toBeInTheDocument();
    expect(screen.getByText('Vikram Singh')).toBeInTheDocument();
    expect(screen.getByText('97.0')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Review' })).toHaveAttribute('href', '/allocation?task=4');
    expect(screen.getByRole('img', { name: '8 tasks: To do 3, In progress 4, In review 0, Blocked 0, Done 1' })).toBeInTheDocument();
  });

  it('shows the team member dashboard for a team member', async () => {
    role = 'TEAM_MEMBER';
    vi.spyOn(api, 'get').mockResolvedValue(memberData);
    renderApp(<DashboardPage />);
    expect(await screen.findByText('My workload')).toBeInTheDocument();
    expect(screen.getByText('26.7%')).toBeInTheDocument();
    expect(screen.getByRole('meter', { name: 'Effective workload 26.7%' })).toHaveAttribute('aria-valuenow', '27');
    expect(screen.getByText('Backend Development')).toBeInTheDocument();
    expect(screen.getByText('Task Assigned')).toBeInTheDocument();
    expect(screen.queryByText('Team workload')).not.toBeInTheDocument();
  });

  it('explains a failure and retries on request', async () => {
    const get = vi.spyOn(api, 'get').mockRejectedValueOnce(new ApiError('Cannot reach the server. Check your connection and try again.', 0, 'NETWORK')).mockResolvedValue(managerData);
    renderApp(<DashboardPage />);
    expect(await screen.findByRole('alert')).toHaveTextContent('Cannot reach the server');
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('Project progress')).toBeInTheDocument();
    expect(get).toHaveBeenCalledTimes(2);
  });
});
