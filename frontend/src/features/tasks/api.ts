/**
 * Task data access shared by the board, lists and the task page.
 * Every mutation refreshes the organization's task-related data; errors surface as a toast
 * unless the caller handles them.
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useOrg } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import { api, errorMessage } from '@/services/api';
import type { Label, Priority, ProjectAccess, Task, TaskDetail, TaskStatus } from '@/types';

export interface TaskInput {
  title: string;
  description?: string | null;
  priority: Priority;
  complexity: number;
  estimatedHours: number;
  deadline: string;
  requiredSkills: { name: string; level: number }[];
  prerequisiteIds?: number[];
  labelIds: number[];
  assignedUserId?: number | null;
}

export function useProjectTasks(projectId: number | null) {
  const { orgId, base } = useOrg();
  return useQuery({
    queryKey: ['org', orgId, 'tasks', 'project', projectId],
    queryFn: () => api.get<{ tasks: Task[]; access: ProjectAccess }>(`${base}/projects/${projectId}/tasks`),
    enabled: projectId !== null,
  });
}

export function useTaskDetail(taskId: number) {
  const { orgId, base } = useOrg();
  return useQuery({ queryKey: ['org', orgId, 'task', taskId], queryFn: () => api.get<TaskDetail>(`${base}/tasks/${taskId}`), enabled: Number.isInteger(taskId) && taskId > 0 });
}

export function useProjectLabels(projectId: number | null) {
  const { orgId, base } = useOrg();
  return useQuery({
    queryKey: ['org', orgId, 'project', projectId, 'labels'],
    queryFn: async () => (await api.get<{ labels: Label[] }>(`${base}/projects/${projectId}/labels`)).labels,
    enabled: projectId !== null,
  });
}

/** Refreshes everything that depends on tasks (lists, boards, dashboards, analytics). */
export function useRefreshTasks() {
  const queryClient = useQueryClient();
  const { orgId } = useOrg();
  return () => {
    for (const area of ['tasks', 'task', 'projects', 'project', 'dashboard', 'analytics', 'allocation', 'team', 'activity']) {
      void queryClient.invalidateQueries({ queryKey: ['org', orgId, area] });
    }
  };
}

export function useTaskMutations() {
  const { base } = useOrg();
  const toast = useToast();
  const refresh = useRefreshTasks();
  const onError = (error: unknown) => toast.error(errorMessage(error));

  return {
    create: useMutation({
      mutationFn: ({ projectId, input }: { projectId: number; input: TaskInput }) => api.post<{ task: Task }>(`${base}/projects/${projectId}/tasks`, input),
      onSuccess: ({ task }) => {
        refresh();
        toast.success(`Task "${task.title}" created.`);
      },
    }),
    update: useMutation({
      mutationFn: ({ taskId, patch }: { taskId: number; patch: Partial<TaskInput> }) => api.patch<{ task: Task }>(`${base}/tasks/${taskId}`, patch),
      onSuccess: () => {
        refresh();
        toast.success('Task saved.');
      },
    }),
    remove: useMutation({
      mutationFn: (taskId: number) => api.del(`${base}/tasks/${taskId}`),
      onSuccess: () => {
        refresh();
        toast.success('Task deleted.');
      },
      onError,
    }),
    progress: useMutation({
      mutationFn: ({ taskId, ...body }: { taskId: number; status?: TaskStatus; progress?: number; position?: number }) => api.post<{ task: Task }>(`${base}/tasks/${taskId}/progress`, body),
      onSuccess: refresh,
      onError,
    }),
    assign: useMutation({
      mutationFn: ({ taskId, userId }: { taskId: number; userId: number | null }) => api.put<{ task: Task }>(`${base}/tasks/${taskId}/assignee`, { userId }),
      onSuccess: ({ task }) => {
        refresh();
        toast.success(task.assignedUserName ? `Assigned to ${task.assignedUserName}.` : 'Task is now unassigned.');
      },
      onError,
    }),
    addDependency: useMutation({
      mutationFn: ({ taskId, dependsOnTaskId }: { taskId: number; dependsOnTaskId: number }) => api.post(`${base}/tasks/${taskId}/dependencies`, { dependsOnTaskId }),
      onSuccess: () => {
        refresh();
        toast.success('Dependency added.');
      },
      onError,
    }),
    removeDependency: useMutation({
      mutationFn: ({ taskId, dependsOnTaskId }: { taskId: number; dependsOnTaskId: number }) => api.del(`${base}/tasks/${taskId}/dependencies/${dependsOnTaskId}`),
      onSuccess: () => {
        refresh();
        toast.success('Dependency removed.');
      },
      onError,
    }),
  };
}
