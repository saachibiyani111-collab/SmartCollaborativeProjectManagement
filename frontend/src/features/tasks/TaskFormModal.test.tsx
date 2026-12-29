import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError, api } from '@/services/api';
import { makeTask } from '@/test/fixtures';
import { authValue, renderApp } from '@/test/utils';
import { TaskFormModal } from './TaskFormModal';

vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => authValue('PROJECT_MANAGER'), useOrg: () => authValue('PROJECT_MANAGER') }));

describe('TaskFormModal', () => {
  let post: ReturnType<typeof vi.spyOn>;
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.spyOn(api, 'get').mockImplementation(async (url: string) => (url.endsWith('/labels') ? { labels: [{ id: 1, name: 'backend', color: 'blue' }] } : { skills: [{ id: 1, name: 'Java' }] }));
    post = vi.spyOn(api, 'post').mockResolvedValue({ task: makeTask({ id: 20, title: 'Attendance export' }) });
  });

  it('validates the form before anything is sent', async () => {
    renderApp(<TaskFormModal open onClose={() => undefined} projectId={1} />);
    await userEvent.clear(screen.getByLabelText(/^Estimated hours/));
    await userEvent.click(screen.getByRole('button', { name: 'Create task' }));
    expect(await screen.findByText('Please enter a title.')).toBeInTheDocument();
    expect(screen.getByText('Enter the estimated hours as a whole number.')).toBeInTheDocument();
    expect(post).not.toHaveBeenCalled();
  });

  it('sends the task with skills, prerequisites and labels', async () => {
    const onClose = vi.fn();
    const others = [makeTask({ id: 1, title: 'Database Design', isCompleted: true, progress: 100 }), makeTask({ id: 2, title: 'Backend Development' })];
    renderApp(<TaskFormModal open onClose={onClose} projectId={1} projectTasks={others} />);
    await userEvent.type(screen.getByLabelText(/^Title/), 'Attendance export');
    await userEvent.selectOptions(screen.getByLabelText(/^Priority/), 'HIGH');
    await userEvent.clear(screen.getByLabelText(/^Estimated hours/));
    await userEvent.type(screen.getByLabelText(/^Estimated hours/), '6');
    await userEvent.clear(screen.getByLabelText(/^Deadline/));
    await userEvent.type(screen.getByLabelText(/^Deadline/), '2026-12-01');
    await userEvent.click(screen.getByRole('button', { name: 'Add skill' }));
    await userEvent.type(screen.getByLabelText('Skill 1 name'), 'Java');
    await userEvent.selectOptions(screen.getByLabelText('Skill 1 minimum level'), '4');
    await userEvent.click(screen.getByRole('checkbox', { name: /Backend Development/ }));
    await userEvent.click(await screen.findByRole('checkbox', { name: 'backend' }));
    await userEvent.click(screen.getByRole('button', { name: 'Create task' }));

    await waitFor(() =>
      expect(post).toHaveBeenCalledWith('/orgs/1/projects/1/tasks', {
        title: 'Attendance export',
        description: null,
        priority: 'HIGH',
        complexity: 3,
        estimatedHours: 6,
        deadline: '2026-12-01',
        requiredSkills: [{ name: 'Java', level: 4 }],
        labelIds: [1],
        prerequisiteIds: [2],
      }),
    );
    await waitFor(() => expect(onClose).toHaveBeenCalled());
  });

  it('refuses the same skill twice and shows server errors next to the field', async () => {
    post.mockRejectedValue(new ApiError('Task title cannot be empty.', 400, 'VALIDATION', { fieldErrors: { title: 'Task title cannot be empty.' } }));
    renderApp(<TaskFormModal open onClose={() => undefined} projectId={1} />);
    await userEvent.type(screen.getByLabelText(/^Title/), 'X');
    await userEvent.click(screen.getByRole('button', { name: 'Add skill' }));
    await userEvent.click(screen.getByRole('button', { name: 'Add skill' }));
    await userEvent.type(screen.getByLabelText('Skill 1 name'), 'Java');
    await userEvent.type(screen.getByLabelText('Skill 2 name'), 'java');
    await userEvent.click(screen.getByRole('button', { name: 'Create task' }));
    expect(await screen.findByText('Each skill can be listed once.')).toBeInTheDocument();
    expect(post).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole('button', { name: 'Remove skill 2' }));
    await userEvent.click(screen.getByRole('button', { name: 'Create task' }));
    expect(await screen.findByText('Task title cannot be empty.')).toBeInTheDocument();
  });

  it('opens with the values of the task when editing and saves with PATCH', async () => {
    const patch = vi.spyOn(api, 'patch').mockResolvedValue({ task: makeTask() });
    renderApp(<TaskFormModal open onClose={() => undefined} projectId={1} task={makeTask({ id: 2, title: 'Backend Development', estimatedHours: 45 })} />);
    expect(screen.getByRole('dialog', { name: 'Edit task' })).toBeInTheDocument();
    expect(screen.getByLabelText(/^Title/)).toHaveValue('Backend Development');
    expect(screen.getByLabelText('Skill 1 name')).toHaveValue('Java');
    await userEvent.clear(screen.getByLabelText(/^Estimated hours/));
    await userEvent.type(screen.getByLabelText(/^Estimated hours/), '50');
    await userEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    await waitFor(() => expect(patch).toHaveBeenCalledWith('/orgs/1/tasks/2', expect.objectContaining({ title: 'Backend Development', estimatedHours: 50, requiredSkills: [{ name: 'Java', level: 4 }] })));
  });
});
