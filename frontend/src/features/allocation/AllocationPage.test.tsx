import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { api } from '@/services/api';
import { makeCandidate, makeEvaluation } from '@/test/fixtures';
import { authValue, renderApp } from '@/test/utils';
import AllocationPage from './AllocationPage';

vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => authValue('PROJECT_MANAGER'), useOrg: () => authValue('PROJECT_MANAGER') }));

const vikram = makeCandidate();
const aarav = makeCandidate({ memberId: 3, fullName: 'Aarav Patel', overallScore: 61.3, skillMatch: 0, workloadScore: 73, availabilityScore: 90, deadlineFit: 80, handoffBonus: 8, effectiveWorkload: 26.7, activeTaskCount: 1, jobTitle: 'Backend Developer' });
const rohan = makeCandidate({ memberId: 5, fullName: 'Rohan Gupta', overallScore: 38.7, skillMatch: 0, workloadScore: 12, availabilityScore: 75, deadlineFit: 35, effectiveWorkload: 92, workloadClass: 'CRITICAL', activeTaskCount: 2, overloaded: true });
const evaluation = makeEvaluation([vikram, aarav, rohan]);

describe('AllocationPage', () => {
  let post: ReturnType<typeof vi.spyOn>;
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.spyOn(api, 'get').mockImplementation(async (url: string) => {
      if (url.endsWith('/allocation/tasks')) return { tasks: [evaluation.task] };
      if (url.endsWith('/projects')) return { projects: [] };
      return {};
    });
    post = vi.spyOn(api, 'post').mockImplementation(async (url: string) => {
      if (url.endsWith('/evaluate')) return evaluation;
      if (url.endsWith('/approve')) return { chosen: { fullName: 'Aarav Patel', overallScore: 61.3 }, overridden: true };
      return { rejected: true };
    });
  });

  it('asks for a task first; nothing is evaluated until one is chosen', async () => {
    renderApp(<AllocationPage />, '/allocation');
    expect(await screen.findByText('Choose a task to evaluate')).toBeInTheDocument();
    expect(await screen.findByRole('button', { name: /Cloud Deployment Architecture/ })).toBeInTheDocument();
    expect(post).not.toHaveBeenCalled();
  });

  it('shows the recommendation, the ranked candidates and their factor scores', async () => {
    renderApp(<AllocationPage />, '/allocation?task=6');
    const recommended = await screen.findByRole('region', { name: 'Recommended candidate' });
    expect(within(recommended).getByText('Vikram Singh')).toBeInTheDocument();
    expect(within(recommended).getByLabelText('Overall score 97.0 of 100')).toBeInTheDocument();
    expect(post).toHaveBeenCalledWith('/orgs/1/allocation/tasks/6/evaluate', { pool: 'ORGANIZATION', triggerReason: null });

    const rows = within(screen.getByRole('region', { name: 'All candidates' })).getAllByRole('row').slice(1);
    expect(rows.map((r) => within(r).getByRole('link').textContent)).toEqual(['Vikram Singh', 'Aarav Patel', 'Rohan Gupta']);
    expect(within(rows[1]).getByText('61.3')).toBeInTheDocument();
    expect(within(rows[1]).getByText('+8.0')).toBeInTheDocument();
    // a person at 90 % workload or more cannot be chosen
    expect(within(rows[2]).getByText('Workload 90% or more')).toBeInTheDocument();
    expect(within(rows[2]).getByRole('radio')).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Approve and assign to Vikram Singh' })).toBeEnabled();
  });

  it('lets the manager choose another candidate and sends that choice with the note', async () => {
    renderApp(<AllocationPage />, '/allocation?task=6');
    await userEvent.click(await screen.findByRole('radio', { name: 'Choose Aarav Patel' }));
    expect(screen.getByText('Your choice differs from the recommendation')).toBeInTheDocument();
    await userEvent.type(screen.getByLabelText('Note for the decision record'), 'Knows the module');
    await userEvent.click(screen.getByRole('button', { name: 'Approve and assign to Aarav Patel' }));
    await waitFor(() => expect(post).toHaveBeenCalledWith('/orgs/1/allocation/tasks/6/approve', { pool: 'ORGANIZATION', userId: 3, note: 'Knows the module', triggerReason: null }));
    expect(await screen.findByText(/Assigned to Aarav Patel \(your choice/)).toBeInTheDocument();
  });

  it('rejecting records the decision without assigning', async () => {
    renderApp(<AllocationPage />, '/allocation?task=6');
    await userEvent.click(await screen.findByRole('button', { name: 'Reject recommendation' }));
    await waitFor(() => expect(post).toHaveBeenCalledWith('/orgs/1/allocation/tasks/6/reject', { pool: 'ORGANIZATION', note: null, triggerReason: null }));
    expect(await screen.findByText('Recommendation rejected. The assignment was not changed.')).toBeInTheDocument();
  });

  it('re-evaluates with the project team when the pool is switched', async () => {
    renderApp(<AllocationPage />, '/allocation?task=6');
    await userEvent.click(await screen.findByRole('radio', { name: 'Project team' }));
    await waitFor(() => expect(post).toHaveBeenCalledWith('/orgs/1/allocation/tasks/6/evaluate', { pool: 'PROJECT', triggerReason: null }));
  });
});
