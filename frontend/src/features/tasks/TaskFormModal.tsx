import { zodResolver } from '@hookform/resolvers/zod';
import { useQuery } from '@tanstack/react-query';
import clsx from 'clsx';
import { Check, Plus, Trash2 } from 'lucide-react';
import { useId, useState } from 'react';
import { useFieldArray, useForm } from 'react-hook-form';
import { z } from 'zod';
import { Modal } from '@/components/Modal';
import { LabelChip } from '@/components/badges';
import { Field, Hint, InlineAlert, Spinner } from '@/components/ui';
import { useOrg } from '@/contexts/AuthContext';
import { api, errorMessage } from '@/services/api';
import type { Task } from '@/types';
import { addDaysIso, formatDate, todayIso } from '@/utils/format';
import { applyServerErrors } from '../auth/shared';
import { useProjectLabels, useTaskMutations } from './api';

const schema = z.object({
  title: z.string().trim().min(1, 'Please enter a title.').max(150, 'Use at most 150 characters.'),
  description: z.string().trim().max(5000),
  priority: z.enum(['LOW', 'MEDIUM', 'HIGH']),
  complexity: z.number({ message: 'Choose a complexity from 1 to 5.' }).int().min(1, 'Choose a complexity from 1 to 5.').max(5, 'Choose a complexity from 1 to 5.'),
  estimatedHours: z.number({ message: 'Enter the estimated hours as a whole number.' }).int('Enter a whole number of hours.').min(1, 'Estimated hours must be greater than zero.').max(2000, 'Use at most 2000 hours.'),
  deadline: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Please choose a deadline.'),
  requiredSkills: z
    .array(z.object({ name: z.string().trim().min(1, 'Enter a skill name.').max(50), level: z.number().int().min(1).max(5) }))
    .max(20)
    .refine((list) => new Set(list.map((s) => s.name.trim().toLowerCase())).size === list.length, 'Each skill can be listed once.'),
});
type Values = z.infer<typeof schema>;

const COMPLEXITY = ['1, very simple', '2, simple', '3, moderate', '4, complex', '5, very complex'];

interface Props {
  open: boolean;
  onClose: () => void;
  projectId: number;
  projectDeadline?: string;
  projectTasks?: Task[];
  task?: Task;
  onCreated?: (task: Task) => void;
}

/**
 * Create a task in a project, or edit an existing one. Dependencies of an existing task are
 * managed on the task page, where each change is validated for cycles.
 */
export function TaskFormModal({ open, ...form }: Props) {
  // The form exists only while the dialog is open. Every opening starts with its values from the
  // first render on, and nothing is reset afterwards. (A reset right after opening made the form
  // library ignore, and then erase, what was typed in that same instant.)
  if (!open) return null;
  return <TaskForm key={form.task?.id ?? 'new'} {...form} />;
}

function TaskForm({ onClose, projectId, projectDeadline, projectTasks, task, onCreated }: Omit<Props, 'open'>) {
  const { orgId, base } = useOrg();
  const listId = useId();
  const { create, update } = useTaskMutations();
  const labels = useProjectLabels(projectId);
  const skills = useQuery({
    queryKey: ['org', orgId, 'skills'],
    queryFn: async () => (await api.get<{ skills: { id: number; name: string }[] }>(`${base}/skills`)).skills,
    staleTime: 60_000,
  });
  const [labelIds, setLabelIds] = useState<number[]>(() => (task ? task.labels.map((l) => l.id) : []));
  const [prerequisiteIds, setPrerequisiteIds] = useState<number[]>([]);
  const [formError, setFormError] = useState<string | null>(null);

  const {
    register,
    control,
    handleSubmit,
    setError,
    watch,
    formState: { errors, isSubmitting },
  } = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: {
      title: task?.title ?? '',
      description: task?.description ?? '',
      priority: task?.priority ?? 'MEDIUM',
      complexity: task?.complexity ?? 3,
      estimatedHours: task?.estimatedHours ?? 8,
      deadline: task?.deadline ?? addDaysIso(todayIso(), 7),
      requiredSkills: task ? task.requiredSkills.map((s) => ({ name: s.name, level: s.level })) : [],
    },
  });
  const skillRows = useFieldArray({ control, name: 'requiredSkills' });

  const deadline = watch('deadline');
  const afterProject = projectDeadline && deadline && deadline > projectDeadline;

  const onSubmit = handleSubmit(async (values) => {
    setFormError(null);
    const input = { ...values, description: values.description || null, labelIds };
    try {
      if (task) {
        await update.mutateAsync({ taskId: task.id, patch: input });
      } else {
        const result = await create.mutateAsync({ projectId, input: { ...input, prerequisiteIds } });
        onCreated?.(result.task);
      }
      onClose();
    } catch (error) {
      if (!applyServerErrors(error, setError, ['title', 'description', 'estimatedHours', 'deadline', 'complexity'])) setFormError(errorMessage(error));
    }
  });

  const toggle = (list: number[], id: number) => (list.includes(id) ? list.filter((x) => x !== id) : [...list, id]);
  const candidates = (projectTasks ?? []).filter((t) => t.id !== task?.id);

  return (
    <Modal
      open
      onClose={onClose}
      size="lg"
      title={task ? 'Edit task' : 'New task'}
      description={task ? undefined : 'The skills and effort you enter here are what the allocation engine scores candidates against.'}
      footer={
        <>
          <button type="button" className="btn-secondary" onClick={onClose} disabled={isSubmitting}>
            Cancel
          </button>
          <button type="submit" form={`${listId}-form`} className="btn-primary" disabled={isSubmitting}>
            {isSubmitting && <Spinner className="h-4 w-4 text-current" />}
            {task ? 'Save changes' : 'Create task'}
          </button>
        </>
      }
    >
      <form id={`${listId}-form`} onSubmit={onSubmit} noValidate className="space-y-4">
        {formError && <InlineAlert>{formError}</InlineAlert>}
        <Field label="Title" error={errors.title?.message} required>
          {(props) => <input {...props} {...register('title')} type="text" data-autofocus className={clsx('input', errors.title && 'input-error')} />}
        </Field>
        <Field label="Description" error={errors.description?.message}>
          {(props) => <textarea {...props} {...register('description')} rows={3} className="input" />}
        </Field>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label="Priority" error={errors.priority?.message} required>
            {(props) => (
              <select {...props} {...register('priority')} className="input">
                <option value="LOW">Low</option>
                <option value="MEDIUM">Medium</option>
                <option value="HIGH">High</option>
              </select>
            )}
          </Field>
          <Field label="Complexity" error={errors.complexity?.message} required>
            {(props) => (
              <select {...props} {...register('complexity', { valueAsNumber: true })} className="input">
                {COMPLEXITY.map((label, i) => (
                  <option key={label} value={i + 1}>
                    {label}
                  </option>
                ))}
              </select>
            )}
          </Field>
          <Field label="Estimated hours" error={errors.estimatedHours?.message} required>
            {(props) => <input {...props} {...register('estimatedHours', { valueAsNumber: true })} type="number" min={1} max={2000} step={1} inputMode="numeric" className={clsx('input', errors.estimatedHours && 'input-error')} />}
          </Field>
          <Field label="Deadline" error={errors.deadline?.message} hint={afterProject ? `This is after the project deadline (${formatDate(projectDeadline)}).` : undefined} required>
            {(props) => <input {...props} {...register('deadline')} type="date" className={clsx('input', errors.deadline && 'input-error')} />}
          </Field>
        </div>

        <fieldset>
          <legend className="label flex items-center gap-1.5">
            Required skills <Hint text="Each skill has the minimum level the task needs, from 1 (beginner) to 5 (expert). A task without skills gives every candidate a skill score of 85." />
          </legend>
          <datalist id={listId}>
            {(skills.data ?? []).map((s) => (
              <option key={s.id} value={s.name} />
            ))}
          </datalist>
          <div className="space-y-2">
            {skillRows.fields.map((row, index) => (
              <div key={row.id} className="flex items-start gap-2">
                <div className="min-w-0 flex-1">
                  <input
                    {...register(`requiredSkills.${index}.name`)}
                    type="text"
                    list={listId}
                    placeholder="Skill, for example Java"
                    aria-label={`Skill ${index + 1} name`}
                    className={clsx('input', errors.requiredSkills?.[index]?.name && 'input-error')}
                  />
                  {errors.requiredSkills?.[index]?.name && <p className="mt-1 text-xs font-medium text-danger">{errors.requiredSkills[index]?.name?.message}</p>}
                </div>
                <select {...register(`requiredSkills.${index}.level`, { valueAsNumber: true })} aria-label={`Skill ${index + 1} minimum level`} className="input w-28">
                  {[1, 2, 3, 4, 5].map((level) => (
                    <option key={level} value={level}>
                      Level {level}
                    </option>
                  ))}
                </select>
                <button type="button" className="btn-icon" onClick={() => skillRows.remove(index)} aria-label={`Remove skill ${index + 1}`}>
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            ))}
          </div>
          {errors.requiredSkills?.root?.message && <p className="mt-1 text-xs font-medium text-danger">{errors.requiredSkills.root.message}</p>}
          {typeof errors.requiredSkills?.message === 'string' && <p className="mt-1 text-xs font-medium text-danger">{errors.requiredSkills.message}</p>}
          <button type="button" className="btn-ghost btn-sm mt-2" onClick={() => skillRows.append({ name: '', level: 3 })} disabled={skillRows.fields.length >= 20}>
            <Plus className="h-4 w-4" /> Add skill
          </button>
        </fieldset>

        {!task && candidates.length > 0 && (
          <fieldset>
            <legend className="label flex items-center gap-1.5">
              Depends on <Hint text="This task cannot be started, reviewed or completed until every task ticked here is done." />
            </legend>
            <div className="max-h-40 space-y-0.5 overflow-y-auto rounded-control border border-line p-1.5">
              {candidates.map((t) => (
                <label key={t.id} className="flex cursor-pointer items-center gap-2.5 rounded px-2 py-1.5 text-sm hover:bg-ink/5">
                  <input type="checkbox" className="h-4 w-4 accent-[rgb(var(--brand))]" checked={prerequisiteIds.includes(t.id)} onChange={() => setPrerequisiteIds((list) => toggle(list, t.id))} />
                  <span className="min-w-0 flex-1 truncate text-body">{t.title}</span>
                  <span className="text-xs text-muted">{t.isCompleted ? 'Done' : `${t.progress}%`}</span>
                </label>
              ))}
            </div>
          </fieldset>
        )}

        {(labels.data ?? []).length > 0 && (
          <fieldset>
            <legend className="label">Labels</legend>
            <div className="flex flex-wrap gap-2">
              {(labels.data ?? []).map((label) => {
                const on = labelIds.includes(label.id);
                return (
                  <button key={label.id} type="button" role="checkbox" aria-checked={on} onClick={() => setLabelIds((list) => toggle(list, label.id))} className={clsx('inline-flex items-center gap-1 rounded-full ring-offset-1 ring-offset-surface transition-shadow', on ? 'pl-1.5 ring-2 ring-brand' : 'ring-1 ring-line-strong hover:ring-2')}>
                    {on && <Check className="h-3.5 w-3.5 text-brand" aria-hidden />}
                    <LabelChip name={label.name} color={label.color} />
                  </button>
                );
              })}
            </div>
          </fieldset>
        )}
      </form>
    </Modal>
  );
}
