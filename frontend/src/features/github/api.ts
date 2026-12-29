/**
 * GitHub integration: data hooks and small shared pieces. The browser never sees a GitHub
 * token; it only talks to this application's API.
 */
import { useQuery } from '@tanstack/react-query';
import { useOrg } from '@/contexts/AuthContext';
import { API_BASE, api } from '@/services/api';
import type { GithubProjectLink, GithubRepository, GithubStatus, ProjectGithub } from '@/types';

/** Starting the connection is a page navigation: the API redirects to GitHub's consent page. */
export const connectUrl = (returnTo: string) => `${API_BASE}/github/oauth/start?returnTo=${encodeURIComponent(returnTo)}`;

export function useGithubStatus() {
  return useQuery({ queryKey: ['github', 'status'], queryFn: () => api.get<GithubStatus>('/github/status'), staleTime: 30_000 });
}

export function useGithubRepositories(options: { search: string; page: number; enabled: boolean }) {
  return useQuery({
    queryKey: ['github', 'repos', options.search, options.page],
    queryFn: () => api.get<{ repositories: GithubRepository[]; hasMore: boolean; page: number }>('/github/repos', { search: options.search || undefined, page: options.page }),
    enabled: options.enabled,
    staleTime: 60_000,
    retry: false,
  });
}

export function useProjectGithub(projectId: number) {
  const { orgId, base } = useOrg();
  return useQuery({
    queryKey: ['org', orgId, 'github', 'project', projectId],
    queryFn: () => api.get<ProjectGithub>(`${base}/projects/${projectId}/github`),
    staleTime: 60_000,
  });
}

export function useGithubProjectLinks() {
  const { orgId, base } = useOrg();
  return useQuery({
    queryKey: ['org', orgId, 'github', 'projects'],
    queryFn: async () => (await api.get<{ projects: GithubProjectLink[] }>(`${base}/github/projects`)).projects,
  });
}

/** What a pull request state is called and which tone its chip gets (the label always carries the meaning). */
export const PULL_STATE: Record<string, { label: string; tone: 'ok' | 'neutral' | 'brand' | 'danger' }> = {
  open: { label: 'Open', tone: 'ok' },
  draft: { label: 'Draft', tone: 'neutral' },
  merged: { label: 'Merged', tone: 'brand' },
  closed: { label: 'Closed', tone: 'danger' },
};
export const pullState = (state: string | null) => PULL_STATE[state ?? ''] ?? { label: state ?? 'Unknown', tone: 'neutral' as const };

/** Errors after which connecting (again) is what helps. */
export const needsConnection = (code: string | undefined) => code === 'GITHUB_NOT_CONNECTED' || code === 'GITHUB_RECONNECT';
