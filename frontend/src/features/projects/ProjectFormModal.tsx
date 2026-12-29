import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import clsx from 'clsx';
import { useEffect, useId, useState } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { Modal } from '@/components/Modal';
import { Avatar, Field, InlineAlert, Spinner } from '@/components/ui';
import { useOrg } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import { useOrgMembers, useWorkspaces } from '@/hooks/queries';
import { api, errorMessage } from '@/services/api';
import type { Project } from '@/types';
import { PROJECT_STATUS_LABEL, addDaysIso, todayIso } from '@/utils/format';
import { applyServerErrors } from '../auth/shared';

const dateField = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Please choose a date.');
const schema = z
  .object({
    name: z.string().trim().min(2, 'Use at least 2 characters.').max(100, 'Use at most 100 characters.'),
    description: z.string().trim().max(5000),
    workspaceId: z.number({ message: 'Please choose a workspace.' }).int().positive('Please choose a workspace.'),
    startDate: dateField,
    deadline: dateField,
    status: z.enum(['PLANNING', 'IN_PROGRESS', 'COMPLETED', 'ON_HOLD']),
    managerId: z.number().int().positive(),
  })
  .refine((v) => v.deadline >= v.startDate, { path: ['deadline'], message: 'The deadline cannot be earlier than the start date.' });
type Values = z.infer<typeof schema>;

interface Props {
  open: boolean;
  onClose: () => void;
  project?: Project;
  onSaved?: (project: Project) => void;
}

/** Create a project (managers and administrators) or edit one. */
export function ProjectFormModal({ open, ...form }: Props) {
  // The two lists of the form are loaded with the page, so they are usually there when it opens.
  useWorkspaces();
  useOrgMembers();
  // The form itself exists only while the dialog is open. Every opening starts with its values
  // from the first render on, and nothing is reset afterwards. (A reset right after opening
  // made the form library ignore, and then erase, what was typed in that same instant.)
  if (!open) return null;
  return <ProjectForm key={form.project?.id ?? 'new'} {...form} />;
}

function ProjectForm({ onClose, project, onSaved }: Omit<Props, 'open'>) {
  const { orgId, base, user, isAdmin, workspaceId: currentWorkspace } = useOrg();
  const formId = useId();
  const toast = useToast();
  const queryClient = useQueryClient();
  const workspaces = useWorkspaces();
  const members = useOrgMembers();
  const [memberIds, setMemberIds] = useState<number[]>([]);
  const [formError, setFormError] = useState<string | null>(null);

  const defaultWorkspace = currentWorkspace ?? workspaces.data?.find((w) => w.isDefault)?.id ?? workspaces.data?.[0]?.id;
  const {
    register,
    handleSubmit,
    setError,
    getValues,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: {
      name: project?.name ?? '',
      description: project?.description ?? '',
      workspaceId: project?.workspaceId ?? defaultWorkspace,
      startDate: project?.startDate ?? todayIso(),
      deadline: project?.deadline ?? addDaysIso(todayIso(), 60),
      status: project?.status ?? 'PLANNING',
      managerId: project?.managerId ?? user.id,
    },
  });

  // A select can only show a value once its options exist, and both lists (workspaces, people)
  // can arrive after the dialog was opened. When a list arrives, only its own field is set again:
  // to what was chosen, else to the value of the project, else to the default. Text that the
  // person has typed in the meantime stays.
  useEffect(() => {
    if (!workspaces.data) return;
    const wanted = getValues('workspaceId') || project?.workspaceId || defaultWorkspace;
    if (wanted !== undefined) setValue('workspaceId', wanted);
  }, [project, workspaces.data, defaultWorkspace, getValues, setValue]);
  useEffect(() => {
    if (!members.data) return;
    setValue('managerId', getValues('managerId') || project?.managerId || user.id);
  }, [project, members.data, getValues, setValue, user.id]);

  // Nothing can be saved correctly before the lists of the two selects are there.
  const listsLoading = workspaces.isLoading || (isAdmin && members.isLoading);

  const save = useMutation({
    mutationFn: (values: Values) => {
      const body = { ...values, description: values.description || null, managerId: isAdmin ? values.managerId : undefined };
      return project
        ? api.patch<{ project: Project }>(`${base}/projects/${project.id}`, { ...body, workspaceId: isAdmin ? values.workspaceId : undefined })
        : api.post<{ project: Project }>(`${base}/projects`, { ...body, memberIds });
    },
    onSuccess: ({ project: saved }) => {
      for (const area of ['projects', 'project', 'dashboard', 'workspaces', 'conversations']) void queryClient.invalidateQueries({ queryKey: ['org', orgId, area] });
      toast.success(project ? 'Project saved.' : `Project "${saved.name}" created.`);
      onSaved?.(saved);
      onClose();
    },
  });

  const onSubmit = handleSubmit(async (values) => {
    setFormError(null);
    try {
      await save.mutateAsync(values);
    } catch (error) {
      if (!applyServerErrors(error, setError, ['name', 'description', 'startDate', 'deadline'])) setFormError(errorMessage(error));
    }
  });

  const managers = (members.data ?? []).filter((m) => m.isActive && m.role !== 'TEAM_MEMBER');
  const teamMembers = (members.data ?? []).filter((m) => m.isActive && m.role === 'TEAM_MEMBER');

  return (
    <Modal
      open
      onClose={onClose}
      size="lg"
      title={project ? 'Edit project' : 'New project'}
      footer={
        <>
          <button type="button" className="btn-secondary" onClick={onClose} disabled={isSubmitting}>
            Cancel
          </button>
          <button type="submit" form={formId} className="btn-primary" disabled={isSubmitting || listsLoading}>
            {isSubmitting && <Spinner className="h-4 w-4 text-current" />}
            {project ? 'Save changes' : 'Create project'}
          </button>
        </>
      }
    >
      <form id={formId} onSubmit={onSubmit} noValidate className="space-y-4">
        {formError && <InlineAlert>{formError}</InlineAlert>}
        <Field label="Project name" error={errors.name?.message} required>
          {(props) => <input {...props} {...register('name')} type="text" data-autofocus className={clsx('input', errors.name && 'input-error')} />}
        </Field>
        <Field label="Description" error={errors.description?.message}>
          {(props) => <textarea {...props} {...register('description')} rows={3} className="input" />}
        </Field>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label="Workspace" error={errors.workspaceId?.message} hint={project && !isAdmin ? 'Only an administrator can move a project to another workspace.' : undefined} required>
            {(props) => (
              <select {...props} {...register('workspaceId', { valueAsNumber: true })} disabled={Boolean(project) && !isAdmin} className={clsx('input', errors.workspaceId && 'input-error')}>
                {(workspaces.data ?? []).map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.name}
                  </option>
                ))}
              </select>
            )}
          </Field>
          <Field label="Status" error={errors.status?.message} required>
            {(props) => (
              <select {...props} {...register('status')} className="input">
                {(['PLANNING', 'IN_PROGRESS', 'ON_HOLD', 'COMPLETED'] as const).map((s) => (
                  <option key={s} value={s}>
                    {PROJECT_STATUS_LABEL[s]}
                  </option>
                ))}
              </select>
            )}
          </Field>
          <Field label="Start date" error={errors.startDate?.message} required>
            {(props) => <input {...props} {...register('startDate')} type="date" className={clsx('input', errors.startDate && 'input-error')} />}
          </Field>
          <Field label="Deadline" error={errors.deadline?.message} required>
            {(props) => <input {...props} {...register('deadline')} type="date" className={clsx('input', errors.deadline && 'input-error')} />}
          </Field>
        </div>

        {isAdmin && (
          <Field label="Project manager" error={errors.managerId?.message} hint="Administrators and project managers can manage a project." required>
            {(props) => (
              <select {...props} {...register('managerId', { valueAsNumber: true })} className="input">
                {managers.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.fullName}
                    {m.id === user.id ? ' (you)' : ''}
                  </option>
                ))}
              </select>
            )}
          </Field>
        )}

        {!project && teamMembers.length > 0 && (
          <fieldset>
            <legend className="label">Team members</legend>
            <p className="-mt-1 mb-2 text-xs text-muted">Optional. You can add or remove people later on the project's team tab.</p>
            <div className="max-h-48 space-y-0.5 overflow-y-auto rounded-control border border-line p-1.5">
              {teamMembers.map((m) => (
                <label key={m.id} className="flex cursor-pointer items-center gap-2.5 rounded px-2 py-1.5 text-sm hover:bg-ink/5">
                  <input type="checkbox" className="h-4 w-4 accent-[rgb(var(--brand))]" checked={memberIds.includes(m.id)} onChange={() => setMemberIds((list) => (list.includes(m.id) ? list.filter((x) => x !== m.id) : [...list, m.id]))} />
                  <Avatar name={m.fullName} color={m.avatarColor} size="sm" />
                  <span className="min-w-0 flex-1 truncate text-ink">{m.fullName}</span>
                  <span className="truncate text-xs text-muted">{m.jobTitle ?? ''}</span>
                </label>
              ))}
            </div>
          </fieldset>
        )}
      </form>
    </Modal>
  );
}
