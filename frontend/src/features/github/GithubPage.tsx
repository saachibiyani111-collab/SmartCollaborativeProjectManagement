/**
 * GitHub integration overview: connect or disconnect the own GitHub account, see which
 * project is linked to which repository, and browse the repositories of the connected account.
 *
 * Repositories are not hosted here. Commits, pull requests and branches are read from GitHub
 * through its official API whenever a page needs them.
 */
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Check, Copy, ExternalLink, GitBranch, Lock, RefreshCw, Search, Star, Unplug } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { ConfirmDialog } from '@/components/Modal';
import { Chip } from '@/components/badges';
import { EmptyState, ErrorState, InlineAlert, LoadingBlock, PageHeader, Panel, Spinner } from '@/components/ui';
import { useOrg } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import { useDebounce } from '@/hooks/useDebounce';
import { ApiError, api, errorMessage } from '@/services/api';
import type { GithubStatus } from '@/types';
import { formatDate, timeAgo } from '@/utils/format';
import { connectUrl, needsConnection, useGithubProjectLinks, useGithubRepositories, useGithubStatus } from './api';

/** A value the administrator has to copy somewhere else, with a copy button. */
function CopyValue({ label, value }: { label: string; value: string }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false); // no clipboard access: the value can still be selected by hand
    }
  };
  return (
    <div className="mt-2 flex items-center gap-2">
      <span className="w-40 shrink-0 text-[0.8125rem] text-muted">{label}</span>
      <code className="min-w-0 flex-1 truncate rounded-control border border-line bg-sunken px-2.5 py-1.5 font-mono text-xs text-ink">{value}</code>
      <button type="button" className="btn-icon h-8 w-8" onClick={copy} aria-label={`Copy ${label.toLowerCase()}`}>
        {copied ? <Check className="h-4 w-4 text-ok" /> : <Copy className="h-4 w-4" />}
      </button>
    </div>
  );
}

const SETTING_HELP: Record<string, string> = {
  GITHUB_CLIENT_ID: 'the Client ID of the OAuth App',
  GITHUB_CLIENT_SECRET: 'a client secret that you generate on the page of the OAuth App',
  TOKEN_ENCRYPTION_KEY: '64 hexadecimal characters; it encrypts the GitHub tokens in the database',
};

function NotConfigured({ status, technical }: { status: GithubStatus; technical: boolean }) {
  if (!technical) {
    return (
      <Panel>
        <EmptyState icon={GitBranch} title="GitHub is not set up on this server yet">
          The person who runs this installation has to add GitHub credentials first. Until then repositories cannot be linked to projects.
        </EmptyState>
      </Panel>
    );
  }
  return (
    <Panel title="GitHub is not set up on this server yet" description="These steps are done once by whoever runs the server. Nothing here asks for a GitHub password.">
      <ol className="list-decimal space-y-5 pl-5 text-sm text-body marker:font-semibold marker:text-muted">
        <li>
          Create an OAuth App on GitHub: Settings, Developer settings, OAuth Apps, New OAuth App.
          <CopyValue label="Homepage URL" value={status.homepageUrl} />
          <CopyValue label="Authorization callback URL" value={status.callbackUrl} />
        </li>
        <li>
          Add the missing {status.missing.length === 1 ? 'setting' : 'settings'} to the <code className="font-mono text-[0.8125rem]">.env</code> file in the project folder:
          <ul className="mt-2 space-y-1.5">
            {status.missing.map((name) => (
              <li key={name} className="flex flex-wrap items-baseline gap-x-2">
                <code className="rounded bg-sunken px-1.5 py-0.5 font-mono text-xs text-ink">{name}</code>
                <span className="text-[0.8125rem] text-muted">{SETTING_HELP[name] ?? ''}</span>
              </li>
            ))}
          </ul>
        </li>
        <li>Restart the API server. This page then offers “Connect GitHub”.</li>
      </ol>
      <p className="mt-5 text-[0.8125rem] text-muted">
        The full walkthrough is in <code className="font-mono">docs/GITHUB_SETUP.md</code>.
      </p>
    </Panel>
  );
}

function ConnectPanel({ status }: { status: GithubStatus }) {
  return (
    <Panel title="Connect your GitHub account">
      <div className="max-w-[65ch] space-y-3 text-sm text-body">
        <p>Connecting lets you link a repository to a project and see its commits, pull requests and branches next to the tasks.</p>
        <ul className="list-disc space-y-1.5 pl-5 text-[0.8125rem] text-muted">
          <li>You sign in on GitHub itself. This application never sees your GitHub password.</li>
          <li>
            GitHub will ask you to allow: <code className="font-mono text-ink">{status.requestedScope}</code>. This application only reads; it never pushes, merges or changes a repository.
          </li>
          <li>The access token is stored encrypted on the server and is never sent to a browser. You can disconnect at any time.</li>
        </ul>
        <a href={connectUrl('/github')} className="btn-primary mt-2">
          <GitBranch className="h-4 w-4" /> Connect GitHub
        </a>
      </div>
    </Panel>
  );
}

function AccountPanel({ status }: { status: GithubStatus }) {
  const queryClient = useQueryClient();
  const toast = useToast();
  const [confirming, setConfirming] = useState(false);
  const [avatarFailed, setAvatarFailed] = useState(false);
  const disconnect = useMutation({
    mutationFn: () => api.del<{ revoked: boolean }>('/github/connection'),
    onSuccess: ({ revoked }) => {
      void queryClient.invalidateQueries({ queryKey: ['github'] });
      void queryClient.invalidateQueries({ predicate: (q) => q.queryKey[2] === 'github' });
      toast.success(revoked ? 'GitHub disconnected. The access token was revoked at GitHub.' : 'GitHub disconnected here. The token could not be revoked at GitHub; you can remove the app in your GitHub settings.');
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
  return (
    <Panel title="Your GitHub account">
      <div className="flex flex-wrap items-center gap-4">
        {status.avatarUrl && !avatarFailed ? (
          <img src={status.avatarUrl} alt="" className="h-11 w-11 rounded-full border border-line" referrerPolicy="no-referrer" onError={() => setAvatarFailed(true)} />
        ) : (
          <span className="flex h-11 w-11 items-center justify-center rounded-full bg-sunken text-muted">
            <GitBranch className="h-5 w-5" aria-hidden />
          </span>
        )}
        <div className="min-w-0 flex-1">
          <p className="text-[0.9375rem] font-semibold text-ink">{status.login}</p>
          <p className="text-[0.8125rem] text-muted">
            Connected{status.connectedAt ? ` ${timeAgo(status.connectedAt)}` : ''}
            {status.scope ? `, access: ${status.scope.split(',').join(', ')}` : ''}
          </p>
        </div>
        <a href={`${status.webUrl}/settings/applications`} target="_blank" rel="noreferrer" className="btn-secondary btn-sm">
          Manage on GitHub <ExternalLink className="h-3.5 w-3.5" />
        </a>
        <button type="button" className="btn-secondary btn-sm" onClick={() => setConfirming(true)}>
          <Unplug className="h-4 w-4" /> Disconnect
        </button>
      </div>
      <ConfirmDialog open={confirming} onClose={() => setConfirming(false)} onConfirm={() => disconnect.mutateAsync()} title="Disconnect GitHub?" confirmLabel="Disconnect">
        The access token is revoked and deleted. Repositories that you linked stay linked, but project members can only see their commits and pull requests while somebody with access is connected.
      </ConfirmDialog>
    </Panel>
  );
}

function ProjectLinksPanel({ connected }: { connected: boolean }) {
  const links = useGithubProjectLinks();
  return (
    <Panel title="Projects and repositories" description="One repository can be linked to each project." flush>
      {links.isLoading ? (
        <LoadingBlock label="Loading projects" />
      ) : links.isError ? (
        <ErrorState message={errorMessage(links.error)} onRetry={() => links.refetch()} />
      ) : (links.data ?? []).length === 0 ? (
        <EmptyState icon={GitBranch} title="You are not in a project yet">
          When you are a member of a project, its repository appears here.
        </EmptyState>
      ) : (
        <ul className="divide-y divide-line" aria-label="Projects and their repositories">
          {(links.data ?? []).map((p) => (
            <li key={p.projectId} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-5 py-3">
              <div className="min-w-0 flex-1">
                <Link to={`/projects/${p.projectId}/github`} className="block truncate text-sm font-medium text-ink hover:underline">
                  {p.projectName}
                </Link>
                {p.repoFullName ? (
                  <p className="truncate text-[0.8125rem] text-muted">
                    Linked to{' '}
                    {p.htmlUrl ? (
                      <a href={p.htmlUrl} target="_blank" rel="noreferrer" className="link">
                        {p.repoFullName}
                      </a>
                    ) : (
                      p.repoFullName
                    )}
                  </p>
                ) : (
                  <p className="text-[0.8125rem] text-muted">No repository linked</p>
                )}
              </div>
              <Link to={`/projects/${p.projectId}/github`} className="btn-secondary btn-sm">
                {p.repoFullName ? 'Open' : p.canManage && connected ? 'Link a repository' : 'Open'}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

function RepositoriesPanel() {
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const term = useDebounce(search.trim(), 300);
  useEffect(() => setPage(1), [term]);
  const repos = useGithubRepositories({ search: term, page, enabled: true });
  const list = repos.data?.repositories ?? [];
  const code = repos.error instanceof ApiError ? repos.error.code : undefined;

  return (
    <Panel
      title="Your repositories"
      description="Read from GitHub just now, most recently updated first."
      flush
      actions={
        <>
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" aria-hidden />
            <input type="search" className="input h-8 w-44 pl-8 text-[0.8125rem] sm:w-56" placeholder="Filter by name" aria-label="Filter repositories by name" value={search} onChange={(e) => setSearch(e.target.value)} />
          </div>
          <button type="button" className="btn-icon h-8 w-8" onClick={() => repos.refetch()} disabled={repos.isFetching} aria-label="Read again from GitHub">
            {repos.isFetching ? <Spinner className="h-4 w-4" /> : <RefreshCw className="h-4 w-4" />}
          </button>
        </>
      }
    >
      {repos.isLoading ? (
        <LoadingBlock label="Reading your repositories from GitHub" />
      ) : repos.isError ? (
        <div className="space-y-3 p-5">
          <InlineAlert>{errorMessage(repos.error)}</InlineAlert>
          {needsConnection(code) ? (
            <a href={connectUrl('/github')} className="btn-primary btn-sm">
              Connect GitHub again
            </a>
          ) : (
            <button type="button" className="btn-secondary btn-sm" onClick={() => repos.refetch()}>
              Try again
            </button>
          )}
        </div>
      ) : list.length === 0 ? (
        <EmptyState icon={GitBranch} title={term ? 'No repository matches' : page > 1 ? 'No more repositories' : 'This account has no repositories'}>
          {term ? 'The filter looks at the repositories on this page. Try another name.' : 'Repositories that the connected account can read appear here.'}
        </EmptyState>
      ) : (
        <ul className="divide-y divide-line" aria-label="Repositories">
          {list.map((r) => (
            <li key={r.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-5 py-3">
              <div className="min-w-0 flex-1">
                <p className="flex items-center gap-2">
                  <a href={r.htmlUrl} target="_blank" rel="noreferrer" className="truncate text-sm font-medium text-ink hover:underline">
                    {r.fullName}
                  </a>
                  {r.isPrivate && (
                    <Chip>
                      <Lock className="h-3 w-3" aria-hidden /> Private
                    </Chip>
                  )}
                </p>
                <p className="truncate text-[0.8125rem] text-muted">{r.description ?? 'No description'}</p>
              </div>
              <p className="flex shrink-0 items-center gap-3 text-xs text-muted">
                {r.language && <span>{r.language}</span>}
                <span className="flex items-center gap-1">
                  <Star className="h-3.5 w-3.5" aria-hidden />
                  {r.stars}
                  <span className="sr-only"> stars</span>
                </span>
                {r.pushedAt && <span>Updated {formatDate(r.pushedAt, true)}</span>}
              </p>
            </li>
          ))}
        </ul>
      )}
      {(page > 1 || repos.data?.hasMore) && !repos.isError && (
        <div className="flex items-center justify-between border-t border-line px-5 py-3 text-[0.8125rem] text-muted">
          <span>Page {page}</span>
          <div className="flex gap-2">
            <button type="button" className="btn-secondary btn-sm" disabled={page <= 1 || repos.isFetching} onClick={() => setPage((p) => p - 1)}>
              Previous
            </button>
            <button type="button" className="btn-secondary btn-sm" disabled={!repos.data?.hasMore || repos.isFetching} onClick={() => setPage((p) => p + 1)}>
              Next
            </button>
          </div>
        </div>
      )}
    </Panel>
  );
}

export default function GithubPage() {
  const { isAdmin, user } = useOrg();
  const status = useGithubStatus();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const toast = useToast();
  const [notice, setNotice] = useState<{ tone: 'ok' | 'warn' | 'danger'; text: string } | null>(null);

  // The API sends people back here after GitHub's consent page, with the outcome in the address.
  const outcome = params.get('github');
  const outcomeMessage = params.get('message');
  const handled = useRef(false); // the outcome is reported once, also when React runs the effect twice in development
  useEffect(() => {
    if (!outcome || handled.current) return;
    handled.current = true;
    if (outcome === 'connected') {
      toast.success('GitHub connected.');
      setNotice(null);
    } else if (outcome === 'denied') {
      setNotice({ tone: 'warn', text: 'GitHub was not connected because access was not approved on GitHub.' });
    } else {
      setNotice({ tone: 'danger', text: outcomeMessage || 'GitHub could not be connected. Please try again.' });
    }
    navigate('/github', { replace: true }); // keep the outcome out of the address and the history
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [outcome]);

  return (
    <>
      <PageHeader
        title="GitHub"
        description="Link a repository to a project and follow its commits, pull requests and branches next to the tasks. The code stays on GitHub; nothing is copied or hosted here."
        crumbs={[{ label: 'GitHub' }]}
      />
      {notice && (
        <div className="mb-4">
          <InlineAlert tone={notice.tone}>{notice.text}</InlineAlert>
        </div>
      )}
      {status.isLoading ? (
        <LoadingBlock label="Checking the GitHub connection" />
      ) : status.isError || !status.data ? (
        <ErrorState message={errorMessage(status.error)} onRetry={() => status.refetch()} />
      ) : !status.data.configured ? (
        <NotConfigured status={status.data} technical={isAdmin || user.isPlatformAdmin} />
      ) : (
        <div className="space-y-6">
          {status.data.connected ? <AccountPanel status={status.data} /> : <ConnectPanel status={status.data} />}
          <ProjectLinksPanel connected={status.data.connected} />
          {status.data.connected && <RepositoriesPanel />}
        </div>
      )}
    </>
  );
}
