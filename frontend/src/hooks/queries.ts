/**
 * Data hooks shared by several pages. Query keys always start with ['org', orgId, <area>] so
 * live events can refresh one area for the organization that is open.
 */
import { useQuery } from '@tanstack/react-query';
import { useAuth, useOrg } from '@/contexts/AuthContext';
import { api } from '@/services/api';
import type { OrgMember, ProjectListItem, TeamMember, Weights, Workspace } from '@/types';

export function useWorkspaces() {
  const { orgId, base } = useOrg();
  return useQuery({
    queryKey: ['org', orgId, 'workspaces'],
    queryFn: async () => (await api.get<{ workspaces: Workspace[] }>(`${base}/workspaces`)).workspaces,
    staleTime: 60_000,
  });
}

export function useProjects(filters: { workspaceId?: number | null; status?: string; search?: string } = {}) {
  const { orgId, base } = useOrg();
  const params = { workspaceId: filters.workspaceId ?? undefined, status: filters.status || undefined, search: filters.search || undefined };
  return useQuery({
    queryKey: ['org', orgId, 'projects', params],
    queryFn: async () => (await api.get<{ projects: ProjectListItem[] }>(`${base}/projects`, params)).projects,
  });
}

export function useOrgMembers() {
  const { orgId, base } = useOrg();
  return useQuery({
    queryKey: ['org', orgId, 'members'],
    queryFn: async () => (await api.get<{ members: OrgMember[] }>(`${base}/members`)).members,
    staleTime: 30_000,
  });
}

export function useTeam() {
  const { orgId, base } = useOrg();
  return useQuery({
    queryKey: ['org', orgId, 'team'],
    queryFn: async () => (await api.get<{ members: TeamMember[] }>(`${base}/team`)).members,
  });
}

export function useWeights() {
  const { orgId, base } = useOrg();
  return useQuery({
    queryKey: ['org', orgId, 'allocation', 'weights'],
    queryFn: () => api.get<{ weights: Weights; defaults: Weights; percentages: Weights }>(`${base}/allocation/weights`),
    staleTime: 60_000,
  });
}

export function useUnreadNotifications() {
  const { status } = useAuth();
  return useQuery({
    queryKey: ['notifications', 'unread'],
    queryFn: async () => (await api.get<{ unread: number }>('/notifications/unread-count')).unread,
    enabled: status === 'ready',
    refetchInterval: 120_000,
  });
}

export function useConversations() {
  const { orgId, base } = useOrg();
  return useQuery({
    queryKey: ['org', orgId, 'conversations'],
    queryFn: async () => (await api.get<{ conversations: import('@/types').Conversation[] }>(`${base}/conversations`)).conversations,
    staleTime: 10_000,
  });
}
