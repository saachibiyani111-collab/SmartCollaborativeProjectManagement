/**
 * "GitHub" panel of a task: commits and pull requests of the project's repository that belong
 * to this task. The server checks with GitHub that the commit or pull request really exists.
 */
import { useMutation } from '@tanstack/react-query';
import { GitCommitHorizontal, GitPullRequest, Link2, X } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Chip } from '@/components/badges';
import { Panel, SegmentedControl, Spinner } from '@/components/ui';
import { useAuth, useOrg } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import { api, errorMessage } from '@/services/api';
import type { GithubEvent, TaskDetail } from '@/types';
import { pullState } from './api';

type Kind = 'COMMIT' | 'PULL_REQUEST';

export default function TaskGithubLinks({ detail, onChanged }: { detail: TaskDetail; onChanged: () => void }) {
  const { base } = useOrg();
  const { features } = useAuth();
  const toast = useToast();
  const [kind, setKind] = useState<Kind>('COMMIT');
  const [ref, setRef] = useState('');
  const [error, setError] = useState<string | null>(null);
  const taskId = detail.task.id;
  const links = detail.githubLinks;
  const canEdit = detail.permissions.canAttach;
  const url = `${base}/tasks/${taskId}/github-links`;

  const add = useMutation({
    mutationFn: (input: { type: Kind; ref: string }) => api.post<{ links: GithubEvent[] }>(url, input),
    onSuccess: (_r, input) => {
      setRef('');
      setError(null);
      toast.success(input.type === 'COMMIT' ? 'Commit linked to this task.' : 'Pull request linked to this task.');
      onChanged();
    },
    onError: (e) => setError(errorMessage(e)),
  });
  const remove = useMutation({
    mutationFn: (eventId: number) => api.del(`${url}/${eventId}`),
    onSuccess: onChanged,
    onError: (e) => toast.error(errorMessage(e)),
  });

  const submit = () => {
    const value = ref.trim().replace(/^#/, '');
    if (kind === 'COMMIT' && !/^[0-9a-fA-F]{7,40}$/.test(value)) return setError('A commit is identified by its SHA: 7 to 40 characters, digits and the letters a to f.');
    if (kind === 'PULL_REQUEST' && !/^\d+$/.test(value)) return setError('A pull request is identified by its number, for example 12.');
    setError(null);
    add.mutate({ type: kind, ref: value });
  };

  // Nothing to show and nothing that could be done: leave the panel out.
  if (links.length === 0 && (!features.github || (!detail.githubRepo && !detail.permissions.canManage))) return null;

  return (
    <Panel title="GitHub" description={detail.githubRepo ? `Repository ${detail.githubRepo.repoFullName}` : undefined}>
      {links.length > 0 && (
        <ul className="-mt-1 mb-4 divide-y divide-line" aria-label="Linked commits and pull requests">
          {links.map((l) => {
            const isPull = l.eventType === 'PULL_REQUEST';
            const state = isPull ? pullState(l.state) : null;
            return (
              <li key={l.id} className="flex items-start gap-2.5 py-2.5">
                {isPull ? <GitPullRequest className="mt-0.5 h-4 w-4 shrink-0 text-muted" aria-hidden /> : <GitCommitHorizontal className="mt-0.5 h-4 w-4 shrink-0 text-muted" aria-hidden />}
                <div className="min-w-0 flex-1">
                  <a href={l.url} target="_blank" rel="noreferrer" className="block truncate text-[0.8125rem] font-medium text-ink hover:underline" title={l.title}>
                    {l.title}
                  </a>
                  <p className="flex flex-wrap items-center gap-x-2 text-xs text-muted">
                    {isPull ? `#${l.externalId}` : <span className="font-mono">{l.externalId.slice(0, 7)}</span>}
                    {l.author && <span>{l.author}</span>}
                    {state && <Chip tone={state.tone}>{state.label}</Chip>}
                  </p>
                </div>
                {canEdit && (
                  <button type="button" className="btn-icon h-7 w-7" onClick={() => remove.mutate(l.id)} disabled={remove.isPending} aria-label={`Remove the link to ${isPull ? `pull request #${l.externalId}` : `commit ${l.externalId.slice(0, 7)}`}`}>
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {!detail.githubRepo ? (
        <p className="text-sm text-muted">
          No repository is linked to this project.{' '}
          {detail.permissions.canManage && (
            <Link to={`/projects/${detail.project.id}/github`} className="link">
              Link a repository
            </Link>
          )}
        </p>
      ) : canEdit ? (
        <form
          className="space-y-2.5"
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
        >
          <SegmentedControl
            label="What to link"
            value={kind}
            onChange={(k) => {
              setKind(k);
              setError(null);
            }}
            options={[
              { value: 'COMMIT', label: 'Commit' },
              { value: 'PULL_REQUEST', label: 'Pull request' },
            ]}
          />
          <div className="flex gap-2">
            <input
              className="input min-w-0 flex-1"
              value={ref}
              onChange={(e) => setRef(e.target.value)}
              placeholder={kind === 'COMMIT' ? 'Commit SHA, for example a1b2c3d' : 'Number, for example 12'}
              aria-label={kind === 'COMMIT' ? 'Commit SHA' : 'Pull request number'}
              aria-invalid={error !== null}
              autoComplete="off"
              spellCheck={false}
            />
            <button type="submit" className="btn-secondary shrink-0" disabled={add.isPending || ref.trim() === ''}>
              {add.isPending ? <Spinner className="h-4 w-4" /> : <Link2 className="h-4 w-4" />}
              Link
            </button>
          </div>
          {error && (
            <p className="text-[0.8125rem] text-danger" role="alert">
              {error}
            </p>
          )}
        </form>
      ) : links.length === 0 ? (
        <p className="text-sm text-muted">No commit or pull request is linked to this task.</p>
      ) : null}
    </Panel>
  );
}
