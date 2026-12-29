/**
 * "GitHub" tab of a project: the linked repository with its recent commits, pull requests and
 * branches (read live from GitHub), and the commits and pull requests that were linked to tasks.
 */
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { ExternalLink, GitBranch, GitCommitHorizontal, GitPullRequest, Link2, Lock, RefreshCw, Search, Star, Unlink } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { ConfirmDialog } from '@/components/Modal';
import { Chip } from '@/components/badges';
import { EmptyState, ErrorState, Field, InlineAlert, LoadingBlock, Panel, Spinner, Tabs } from '@/components/ui';
import { useOrg } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import { useDebounce } from '@/hooks/useDebounce';
import { api, errorMessage } from '@/services/api';
import type { GithubEvent, ProjectGithub as ProjectGithubData } from '@/types';
import { formatDate, plural, timeAgo } from '@/utils/format';
import { connectUrl, needsConnection, pullState, useGithubRepositories, useGithubStatus, useProjectGithub } from './api';

type View = 'commits' | 'pulls' | 'branches' | 'linked';
const REPO_NAME = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;

function ExternalTitle({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <a href={href} target="_blank" rel="noreferrer" className="text-sm font-medium text-ink hover:underline">
      {children}
    </a>
  );
}

/** Commits and pull requests that somebody attached to a task of this project. */
export function LinkedEventList({ events, showTask = true }: { events: GithubEvent[]; showTask?: boolean }) {
  return (
    <ul className="divide-y divide-line">
      {events.map((e) => {
        const isPull = e.eventType === 'PULL_REQUEST';
        const state = isPull ? pullState(e.state) : null;
        return (
          <li key={e.id} className="flex items-start gap-3 px-5 py-3">
            <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-sunken text-muted">{isPull ? <GitPullRequest className="h-3.5 w-3.5" aria-hidden /> : <GitCommitHorizontal className="h-3.5 w-3.5" aria-hidden />}</span>
            <div className="min-w-0 flex-1">
              <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <ExternalTitle href={e.url}>{e.title}</ExternalTitle>
                {state && <Chip tone={state.tone}>{state.label}</Chip>}
              </p>
              <p className="text-xs text-muted">
                {isPull ? `Pull request #${e.externalId}` : <>Commit <span className="font-mono">{e.externalId.slice(0, 7)}</span></>}
                {e.author ? ` by ${e.author}` : ''}
                {showTask && (
                  <>
                    , linked to{' '}
                    <Link to={`/tasks/${e.taskId}`} className="link">
                      {e.taskTitle}
                    </Link>
                  </>
                )}
                {e.linkedByName ? ` by ${e.linkedByName}` : ''}
              </p>
            </div>
          </li>
        );
      })}
    </ul>
  );
}

function LinkRepository({ projectId, onLinked }: { projectId: number; onLinked: () => void }) {
  const { base } = useOrg();
  const toast = useToast();
  const [name, setName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const term = useDebounce(name.trim(), 300);
  const repos = useGithubRepositories({ search: '', page: 1, enabled: true });
  const suggestions = (repos.data?.repositories ?? []).filter((r) => term === '' || r.fullName.toLowerCase().includes(term.toLowerCase())).slice(0, 6);
  const link = useMutation({
    mutationFn: (repoFullName: string) => api.put(`${base}/projects/${projectId}/github`, { repoFullName }),
    onSuccess: (_r, repoFullName) => {
      toast.success(`${repoFullName} is now linked to this project.`);
      onLinked();
    },
    onError: (e) => setError(errorMessage(e)),
  });
  const submit = (value = name.trim()) => {
    if (!REPO_NAME.test(value)) return setError('Write the repository as owner/name, for example octocat/hello-world.');
    setError(null);
    link.mutate(value);
  };

  return (
    <form
      className="max-w-xl space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      <Field label="Repository" required error={error ?? undefined} hint="Write it as owner/name, or choose one of your repositories below.">
        {(props) => (
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" aria-hidden />
            <input {...props} className="input pl-9" placeholder="owner/name" autoComplete="off" spellCheck={false} value={name} onChange={(e) => setName(e.target.value)} />
          </div>
        )}
      </Field>
      {repos.isLoading && <p className="text-[0.8125rem] text-muted">Reading your repositories from GitHub…</p>}
      {suggestions.length > 0 && (
        <ul className="divide-y divide-line rounded-control border border-line" aria-label="Your repositories">
          {suggestions.map((r) => (
            <li key={r.id}>
              <button type="button" className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm hover:bg-ink/[0.03]" onClick={() => setName(r.fullName)} aria-pressed={name === r.fullName}>
                <GitBranch className="h-3.5 w-3.5 shrink-0 text-muted" aria-hidden />
                <span className="min-w-0 flex-1 truncate text-ink">{r.fullName}</span>
                {r.isPrivate && <span className="shrink-0 text-xs text-muted">Private</span>}
              </button>
            </li>
          ))}
        </ul>
      )}
      <InlineAlert tone="info">Everyone in this project will see the recent commits, pull requests and branches of this repository here, including people who cannot open it on GitHub.</InlineAlert>
      <button type="submit" className="btn-primary" disabled={link.isPending || name.trim() === ''}>
        {link.isPending ? <Spinner className="h-4 w-4 text-current" /> : <Link2 className="h-4 w-4" />}
        Link repository
      </button>
    </form>
  );
}

function RepositoryView({ data, canManage, onChanged, refetch, refreshing }: { data: ProjectGithubData; canManage: boolean; onChanged: () => void; refetch: () => void; refreshing: boolean }) {
  const { base } = useOrg();
  const toast = useToast();
  const [view, setView] = useState<View>('commits');
  const [unlinking, setUnlinking] = useState(false);
  const link = data.link!;
  const repo = data.repository;
  const here = `/projects/${link.projectId}/github`;
  const unlink = useMutation({
    mutationFn: () => api.del(`${base}/projects/${link.projectId}/github`),
    onSuccess: () => {
      toast.success('The repository was unlinked.');
      onChanged();
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  return (
    <div className="space-y-6">
      <Panel>
        <div className="flex flex-wrap items-start gap-x-4 gap-y-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-control bg-sunken text-muted">
            <GitBranch className="h-5 w-5" aria-hidden />
          </span>
          <div className="min-w-0 flex-1">
            <h2 className="flex flex-wrap items-center gap-2 font-sans text-base font-semibold">
              <span className="truncate">{link.repoFullName}</span>
              {link.isPrivate && (
                <Chip>
                  <Lock className="h-3 w-3" aria-hidden /> Private
                </Chip>
              )}
            </h2>
            {repo?.description && <p className="mt-0.5 text-sm text-body">{repo.description}</p>}
            <p className="mt-1 text-[0.8125rem] text-muted">
              Linked{link.linkedByName ? ` by ${link.linkedByName}` : ''} {timeAgo(link.linkedAt)}
              {link.defaultBranch ? `, default branch ${link.defaultBranch}` : ''}
            </p>
            {repo && (
              <p className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-[0.8125rem] text-muted">
                {repo.language && <span>{repo.language}</span>}
                <span className="flex items-center gap-1">
                  <Star className="h-3.5 w-3.5" aria-hidden /> {plural(repo.stars, 'star')}
                </span>
                <span>{plural(repo.forks, 'fork')}</span>
                <span>{plural(repo.openIssues, 'open issue')}</span>
                {repo.pushedAt && <span>Last push {formatDate(repo.pushedAt, true)}</span>}
              </p>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" className="btn-icon" onClick={refetch} disabled={refreshing} aria-label="Read again from GitHub">
              {refreshing ? <Spinner className="h-4 w-4" /> : <RefreshCw className="h-4 w-4" />}
            </button>
            {link.htmlUrl && (
              <a href={link.htmlUrl} target="_blank" rel="noreferrer" className="btn-secondary btn-sm">
                Open on GitHub <ExternalLink className="h-3.5 w-3.5" />
              </a>
            )}
            {canManage && (
              <button type="button" className="btn-secondary btn-sm" onClick={() => setUnlinking(true)}>
                <Unlink className="h-4 w-4" /> Unlink
              </button>
            )}
          </div>
        </div>
        {data.error && (
          <div className="mt-4 space-y-3">
            <InlineAlert tone={needsConnection(data.errorCode) ? 'warn' : 'danger'}>{data.error}</InlineAlert>
            {needsConnection(data.errorCode) ? (
              <a href={connectUrl(here)} className="btn-primary btn-sm">
                <GitBranch className="h-4 w-4" /> Connect GitHub
              </a>
            ) : (
              <button type="button" className="btn-secondary btn-sm" onClick={refetch}>
                Try again
              </button>
            )}
          </div>
        )}
      </Panel>

      <Panel flush>
        <div className="px-5 pt-2">
          <Tabs
            label="Repository activity"
            value={view}
            onChange={setView}
            tabs={[
              { id: 'commits', label: 'Commits', count: data.commits.length },
              { id: 'pulls', label: 'Pull requests', count: data.pullRequests.length },
              { id: 'branches', label: 'Branches', count: data.branches.length },
              { id: 'linked', label: 'Linked to tasks', count: data.linkedEvents.length },
            ]}
          />
        </div>
        <div className="-mt-5" role="tabpanel">
          {view === 'commits' &&
            (data.commits.length === 0 ? (
              <EmptyState icon={GitCommitHorizontal} title="No commits to show">
                {data.error ? 'The commits could not be read from GitHub.' : 'This repository has no commits on its default branch yet.'}
              </EmptyState>
            ) : (
              <ul className="divide-y divide-line" aria-label="Recent commits">
                {data.commits.map((c) => (
                  <li key={c.sha} className="flex items-start gap-3 px-5 py-3">
                    <GitCommitHorizontal className="mt-1 h-4 w-4 shrink-0 text-muted" aria-hidden />
                    <div className="min-w-0 flex-1">
                      <ExternalTitle href={c.url}>{c.message}</ExternalTitle>
                      <p className="text-xs text-muted">
                        {c.author ?? 'Unknown author'}
                        {c.date ? `, ${timeAgo(c.date)}` : ''}
                      </p>
                    </div>
                    <code className="shrink-0 rounded bg-sunken px-1.5 py-0.5 font-mono text-xs text-body" title={c.sha}>
                      {c.shortSha}
                    </code>
                  </li>
                ))}
              </ul>
            ))}

          {view === 'pulls' &&
            (data.pullRequests.length === 0 ? (
              <EmptyState icon={GitPullRequest} title="No pull requests to show">
                {data.error ? 'The pull requests could not be read from GitHub.' : 'Nobody has opened a pull request in this repository yet.'}
              </EmptyState>
            ) : (
              <ul className="divide-y divide-line" aria-label="Pull requests">
                {data.pullRequests.map((p) => {
                  const state = pullState(p.state);
                  return (
                    <li key={p.number} className="flex items-start gap-3 px-5 py-3">
                      <GitPullRequest className="mt-1 h-4 w-4 shrink-0 text-muted" aria-hidden />
                      <div className="min-w-0 flex-1">
                        <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
                          <ExternalTitle href={p.url}>{p.title}</ExternalTitle>
                          <Chip tone={state.tone}>{state.label}</Chip>
                        </p>
                        <p className="text-xs text-muted">
                          #{p.number}
                          {p.author ? ` by ${p.author}` : ''}, <span className="font-mono">{p.head}</span> into <span className="font-mono">{p.base}</span>, updated {timeAgo(p.updatedAt)}
                        </p>
                      </div>
                    </li>
                  );
                })}
              </ul>
            ))}

          {view === 'branches' &&
            (data.branches.length === 0 ? (
              <EmptyState icon={GitBranch} title="No branches to show">
                {data.error ? 'The branches could not be read from GitHub.' : 'This repository has no branches yet.'}
              </EmptyState>
            ) : (
              <ul className="divide-y divide-line" aria-label="Branches">
                {data.branches.map((b) => (
                  <li key={b.name} className="flex items-center gap-3 px-5 py-2.5">
                    <GitBranch className="h-4 w-4 shrink-0 text-muted" aria-hidden />
                    <span className="min-w-0 flex-1 truncate font-mono text-[0.8125rem] text-ink">{b.name}</span>
                    {b.isDefault && <Chip tone="brand">Default</Chip>}
                    {b.protected && (
                      <Chip>
                        <Lock className="h-3 w-3" aria-hidden /> Protected
                      </Chip>
                    )}
                  </li>
                ))}
              </ul>
            ))}

          {view === 'linked' &&
            (data.linkedEvents.length === 0 ? (
              <EmptyState icon={Link2} title="Nothing is linked to a task yet">
                Open a task of this project and link a commit or a pull request to it. It then appears here and in the history of the task.
              </EmptyState>
            ) : (
              <LinkedEventList events={data.linkedEvents} />
            ))}
        </div>
      </Panel>

      <ConfirmDialog open={unlinking} onClose={() => setUnlinking(false)} onConfirm={() => unlink.mutateAsync()} title={`Unlink ${link.repoFullName}?`} confirmLabel="Unlink repository">
        The project stops showing commits, pull requests and branches. Links that were already made to tasks stay in the history. Nothing changes on GitHub.
      </ConfirmDialog>
    </div>
  );
}

export default function ProjectGithub({ projectId, canManage }: { projectId: number; canManage: boolean }) {
  const { orgId } = useOrg();
  const queryClient = useQueryClient();
  const data = useProjectGithub(projectId);
  const status = useGithubStatus();
  const here = `/projects/${projectId}/github`;
  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ['org', orgId, 'github'] });
    void queryClient.invalidateQueries({ queryKey: ['org', orgId, 'tasks'] });
  };

  // Coming back from GitHub's consent page: say so once and take the flag out of the address.
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const toast = useToast();
  const connectedJustNow = params.get('github') === 'connected';
  const handled = useRef(false);
  useEffect(() => {
    if (!connectedJustNow || handled.current) return;
    handled.current = true;
    toast.success('GitHub connected.');
    void queryClient.invalidateQueries({ queryKey: ['github'] });
    navigate(here, { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [connectedJustNow]);

  if (data.isLoading || status.isLoading) return <LoadingBlock label="Reading from GitHub" />;
  if (data.isError || !data.data) return <ErrorState message={errorMessage(data.error)} onRetry={() => data.refetch()} />;
  if (data.data.link) return <RepositoryView data={data.data} canManage={canManage} onChanged={refresh} refetch={() => void data.refetch()} refreshing={data.isFetching} />;

  // ---- no repository linked yet
  const configured = status.data?.configured ?? data.data.configured;
  const connected = status.data?.connected ?? false;
  return (
    <div className="space-y-6">
      <Panel title="GitHub repository" description="Link one repository to follow its commits, pull requests and branches from here.">
        {!configured ? (
          <EmptyState icon={GitBranch} title="GitHub is not set up on this server yet" action={<Link to="/github" className="btn-secondary">See what is needed</Link>}>
            The server needs GitHub credentials before a repository can be linked.
          </EmptyState>
        ) : !canManage ? (
          <EmptyState icon={GitBranch} title="No repository is linked to this project">
            A manager of this project can link one.
          </EmptyState>
        ) : !connected ? (
          <EmptyState
            icon={GitBranch}
            title="Connect your GitHub account first"
            action={
              <a href={connectUrl(here)} className="btn-primary">
                <GitBranch className="h-4 w-4" /> Connect GitHub
              </a>
            }
          >
            You sign in on GitHub and come back to this page. This application never sees your GitHub password.
          </EmptyState>
        ) : (
          <LinkRepository projectId={projectId} onLinked={refresh} />
        )}
      </Panel>
      {data.data.linkedEvents.length > 0 && (
        <Panel title="Linked to tasks earlier" flush>
          <LinkedEventList events={data.data.linkedEvents} />
        </Panel>
      )}
    </div>
  );
}
