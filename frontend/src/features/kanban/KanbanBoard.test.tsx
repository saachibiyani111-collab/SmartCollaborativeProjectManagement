import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError, api } from '@/services/api';
import { contributorAccess, makeTask, managerAccess } from '@/test/fixtures';
import { authValue, renderApp } from '@/test/utils';
import type { Task } from '@/types';
import { KanbanBoard, columnOf, positionBetween } from './KanbanBoard';

let userId = 2;
vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => authValue('PROJECT_MANAGER'),
  useOrg: () => ({ ...authValue('PROJECT_MANAGER'), user: { ...authValue('PROJECT_MANAGER').user, id: userId } }),
}));

const tasks: Task[] = [
  makeTask({ id: 1, title: 'Database Design', status: 'COMPLETED', progress: 100, isCompleted: true, position: 1000 }),
  makeTask({ id: 2, title: 'Backend Development', status: 'IN_PROGRESS', progress: 35, position: 2000, assignedUserId: 3 }),
  makeTask({ id: 4, title: 'API Integration', status: 'NOT_STARTED', progress: 0, position: 4000, assignedUserId: null, assignedUserName: null, blocked: true, blockedBy: [{ id: 2, title: 'Backend Development' }], prerequisiteIds: [2] }),
  makeTask({ id: 6, title: 'Cloud Deployment', status: 'BLOCKED', progress: 0, position: 6000, assignedUserId: 6, assignedUserName: 'Vikram Singh' }),
  makeTask({ id: 9, title: 'Code review', status: 'IN_REVIEW', progress: 80, position: 9000, assignedUserId: 3 }),
];
const column = (name: RegExp) => screen.getByRole('region', { name });

describe('board helpers', () => {
  it('puts every task in one of the four columns', () => {
    expect(columnOf({ status: 'NOT_STARTED', isCompleted: false })).toBe('NOT_STARTED');
    expect(columnOf({ status: 'BLOCKED', isCompleted: false })).toBe('NOT_STARTED');
    expect(columnOf({ status: 'IN_PROGRESS', isCompleted: false })).toBe('IN_PROGRESS');
    expect(columnOf({ status: 'IN_REVIEW', isCompleted: false })).toBe('IN_REVIEW');
    expect(columnOf({ status: 'COMPLETED', isCompleted: true })).toBe('COMPLETED');
    expect(columnOf({ status: 'IN_PROGRESS', isCompleted: true })).toBe('COMPLETED'); // progress 100 counts as done
  });

  it('finds a position between two neighbours', () => {
    expect(positionBetween(undefined, undefined)).toBe(1000);
    expect(positionBetween(undefined, 4000)).toBe(3000);
    expect(positionBetween(4000, undefined)).toBe(5000);
    expect(positionBetween(1000, 2000)).toBe(1500);
    expect(positionBetween(1000, 1000)).toBeGreaterThan(1000);
  });
});

describe('KanbanBoard', () => {
  beforeEach(() => {
    userId = 2;
    vi.restoreAllMocks();
  });

  it('shows the tasks in their columns with counts, and what a task is waiting for', () => {
    renderApp(<KanbanBoard projectId={1} tasks={tasks} access={managerAccess} />);
    expect(within(column(/^To do, 2 tasks/)).getByText('API Integration')).toBeInTheDocument();
    expect(within(column(/^To do, 2 tasks/)).getByText('Marked as blocked')).toBeInTheDocument();
    expect(within(column(/^In progress, 1 tasks/)).getByText('Backend Development')).toBeInTheDocument();
    expect(within(column(/^In review, 1 tasks/)).getByText('Code review')).toBeInTheDocument();
    expect(within(column(/^Done, 1 tasks/)).getByText('Database Design')).toBeInTheDocument();
    expect(screen.getByText('Waiting for: Backend Development')).toBeInTheDocument();
  });

  it('filters by title, priority and owner', async () => {
    renderApp(<KanbanBoard projectId={1} tasks={[...tasks, makeTask({ id: 11, title: 'Write docs', priority: 'LOW', status: 'NOT_STARTED', progress: 0, assignedUserId: 2, assignedUserName: 'Priya Sharma', position: 11000 })]} access={managerAccess} />);
    await userEvent.type(screen.getByLabelText('Filter tasks by title'), 'cloud');
    expect(screen.getByText('Showing 1 of 6 tasks')).toBeInTheDocument();
    expect(screen.queryByText('Backend Development')).not.toBeInTheDocument();
    await userEvent.clear(screen.getByLabelText('Filter tasks by title'));
    await userEvent.selectOptions(screen.getByLabelText('Filter by priority'), 'LOW');
    expect(screen.getByText('Showing 1 of 6 tasks')).toBeInTheDocument();
    await userEvent.selectOptions(screen.getByLabelText('Filter by priority'), '');
    await userEvent.click(screen.getByLabelText('Only my tasks'));
    expect(screen.getByText('Write docs')).toBeInTheDocument();
    expect(screen.queryByText('Code review')).not.toBeInTheDocument();
  });

  it('moving a card saves the new status and a position after the last card of the column', async () => {
    const post = vi.spyOn(api, 'post').mockResolvedValue({ task: tasks[1] });
    renderApp(<KanbanBoard projectId={1} tasks={tasks} access={managerAccess} />);
    await userEvent.click(screen.getByRole('button', { name: 'Move "Backend Development" to another column' }));
    await userEvent.click(screen.getByRole('menuitem', { name: 'In review' }));
    await waitFor(() => expect(post).toHaveBeenCalledWith('/orgs/1/tasks/2/progress', { status: 'IN_REVIEW', position: 10000 }));
  });

  it('shows the server\'s reason when a move is refused', async () => {
    vi.spyOn(api, 'post').mockRejectedValue(new ApiError("Cannot advance progress because prerequisite task #2 ('Backend Development') is not completed.", 409, 'DEPENDENCY_BLOCKED'));
    renderApp(<KanbanBoard projectId={1} tasks={tasks} access={managerAccess} />);
    await userEvent.click(screen.getByRole('button', { name: 'Move "API Integration" to another column' }));
    await userEvent.click(screen.getByRole('menuitem', { name: 'Done' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Cannot advance progress because prerequisite task #2');
    expect(within(column(/^To do/)).getByText('API Integration')).toBeInTheDocument();
  });

  it('a team member can move only the tasks assigned to them', () => {
    userId = 3; // Aarav owns "Backend Development" and "Code review"
    renderApp(<KanbanBoard projectId={1} tasks={tasks} access={contributorAccess} />);
    expect(screen.getByRole('button', { name: 'Move "Backend Development" to another column' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Move "Code review" to another column' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Move "Cloud Deployment" to another column' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Add a task' })).not.toBeInTheDocument();
  });
});
