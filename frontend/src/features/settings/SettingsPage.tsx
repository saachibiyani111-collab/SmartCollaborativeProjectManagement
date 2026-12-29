/**
 * Settings: my profile and password, notification preferences, and (for administrators and
 * project managers) the organization, its members and its workspaces.
 */
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import clsx from 'clsx';
import { lazy, Suspense, useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { NavLink, Navigate, useParams } from 'react-router-dom';
import { z } from 'zod';
import { AVATAR_COLORS, Avatar, ErrorState, Field, InlineAlert, LoadingBlock, PageHeader, Panel, Spinner, Toggle } from '@/components/ui';
import { useOrg } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import { NoAccess } from '@/pages/StatusPages';
import { api, errorMessage } from '@/services/api';
import type { MemberSkill, NotificationPreferences, User } from '@/types';
import { PASSWORD_HINT, PasswordInput, applyServerErrors, passwordSchema } from '../auth/shared';
import { SkillsEditor } from '../team/TeamPages';

const MembersSettings = lazy(() => import('./AdminSettings').then((m) => ({ default: m.MembersSettings })));
const WorkspacesSettings = lazy(() => import('./AdminSettings').then((m) => ({ default: m.WorkspacesSettings })));
const PlatformSettings = lazy(() => import('./AdminSettings').then((m) => ({ default: m.PlatformSettings })));

type Section = 'profile' | 'notifications' | 'organization' | 'members' | 'workspaces' | 'platform';

// ---------------------------------------------------------------- profile
const profileSchema = z.object({
  fullName: z.string().trim().min(2, 'Please enter your full name.').max(100),
  jobTitle: z.string().trim().max(100),
  bio: z.string().trim().max(500, 'Use at most 500 characters.'),
  weeklyCapacityHours: z.number({ message: 'Enter the hours as a number.' }).min(10, 'Use at least 10 hours.').max(80, 'Use at most 80 hours.'),
});
type ProfileValues = z.infer<typeof profileSchema>;

function ProfileSection() {
  const { orgId, base, user, role, refresh } = useOrg();
  const toast = useToast();
  const queryClient = useQueryClient();
  const [color, setColor] = useState(user.avatarColor ?? 'slate');
  const [formError, setFormError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting, isDirty },
    reset,
  } = useForm<ProfileValues>({
    resolver: zodResolver(profileSchema),
    defaultValues: { fullName: user.fullName, jobTitle: user.jobTitle ?? '', bio: user.bio ?? '', weeklyCapacityHours: user.weeklyCapacityHours },
  });

  const invalidate = () => {
    for (const area of ['team', 'members', 'analytics', 'allocation', 'dashboard']) void queryClient.invalidateQueries({ queryKey: ['org', orgId, area] });
  };
  const onSubmit = handleSubmit(async (values) => {
    setFormError(null);
    try {
      const { user: saved } = await api.patch<{ user: User }>('/users/me', { ...values, avatarColor: color });
      await refresh();
      invalidate();
      reset({ fullName: saved.fullName, jobTitle: saved.jobTitle ?? '', bio: saved.bio ?? '', weeklyCapacityHours: saved.weeklyCapacityHours });
      toast.success('Profile saved.');
    } catch (error) {
      if (!applyServerErrors(error, setError, ['fullName', 'jobTitle', 'bio', 'weeklyCapacityHours'])) setFormError(errorMessage(error));
    }
  });

  const availability = useMutation({
    mutationFn: (isAvailable: boolean) => api.put(`${base}/team/${user.id}/availability`, { isAvailable }),
    onSuccess: async (_r, isAvailable) => {
      await refresh();
      invalidate();
      toast.success(isAvailable ? 'You are marked as available.' : 'You are marked as unavailable.');
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  const skills = useQuery({
    queryKey: ['org', orgId, 'team', 'member', user.id],
    queryFn: () => api.get<{ skills: MemberSkill[] }>(`${base}/team/${user.id}`),
  });

  return (
    <div className="space-y-6">
      <Panel title="My profile" description="Your name and title are shown to the people in your organizations.">
        <form onSubmit={onSubmit} noValidate className="space-y-4">
          {formError && <InlineAlert>{formError}</InlineAlert>}
          <div className="flex flex-wrap items-center gap-4">
            <Avatar name={user.fullName} color={color} size="lg" />
            <div>
              <p className="label">Avatar colour</p>
              <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Avatar colour">
                {AVATAR_COLORS.map((c) => (
                  <button key={c} type="button" role="radio" aria-checked={color === c} aria-label={c} onClick={() => setColor(c)} className={clsx('rounded-full', color === c && 'ring-2 ring-brand ring-offset-2 ring-offset-surface')}>
                    <Avatar name=" " color={c} size="sm" />
                  </button>
                ))}
              </div>
            </div>
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field label="Full name" error={errors.fullName?.message} required>
              {(props) => <input {...props} {...register('fullName')} type="text" autoComplete="name" className={clsx('input', errors.fullName && 'input-error')} />}
            </Field>
            <Field label="Job title" error={errors.jobTitle?.message}>
              {(props) => <input {...props} {...register('jobTitle')} type="text" autoComplete="organization-title" className="input" />}
            </Field>
          </div>
          <Field label="About me" error={errors.bio?.message} hint="Optional, up to 500 characters.">
            {(props) => <textarea {...props} {...register('bio')} rows={3} className={clsx('input', errors.bio && 'input-error')} />}
          </Field>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field label="Working hours per week" error={errors.weeklyCapacityHours?.message} hint="Shown next to your remaining task hours on the workload page." required>
              {(props) => <input {...props} {...register('weeklyCapacityHours', { valueAsNumber: true })} type="number" min={10} max={80} step={1} className={clsx('input', errors.weeklyCapacityHours && 'input-error')} />}
            </Field>
            <Field label="E-mail address" hint="The e-mail address is the sign-in name and cannot be changed here.">
              {(props) => <input {...props} type="email" value={user.email} readOnly disabled className="input" />}
            </Field>
          </div>
          <button type="submit" className="btn-primary" disabled={isSubmitting || (!isDirty && color === (user.avatarColor ?? 'slate'))}>
            {isSubmitting && <Spinner className="h-4 w-4 text-current" />}
            Save profile
          </button>
        </form>
      </Panel>

      {role === 'TEAM_MEMBER' && (
        <Panel title="Availability">
          <Toggle
            label="Available for new tasks"
            description="Turn this off when you are on leave. Smart allocation then scores your availability as 0 and managers are told to consider someone else."
            checked={user.isAvailable}
            disabled={availability.isPending}
            onChange={(next) => availability.mutate(next)}
          />
        </Panel>
      )}

      {skills.isLoading ? <LoadingBlock label="Loading your skills" /> : skills.data ? <SkillsEditor userId={user.id} skills={skills.data.skills} canEdit onChanged={invalidate} /> : null}

      <PasswordPanel />
    </div>
  );
}

const passwordFormSchema = z
  .object({ currentPassword: z.string().min(1, 'Please enter your current password.'), newPassword: passwordSchema, confirmPassword: z.string().min(1, 'Please repeat the new password.') })
  .refine((v) => v.newPassword === v.confirmPassword, { path: ['confirmPassword'], message: 'The two passwords are not the same.' });
type PasswordValues = z.infer<typeof passwordFormSchema>;

function PasswordPanel() {
  const toast = useToast();
  const [formError, setFormError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    setError,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<PasswordValues>({ resolver: zodResolver(passwordFormSchema), defaultValues: { currentPassword: '', newPassword: '', confirmPassword: '' } });
  const onSubmit = handleSubmit(async (values) => {
    setFormError(null);
    try {
      await api.post('/auth/change-password', { currentPassword: values.currentPassword, newPassword: values.newPassword });
      reset();
      toast.success('Password changed. Other devices were signed out.');
    } catch (error) {
      if (!applyServerErrors(error, setError, ['currentPassword', 'newPassword'])) setFormError(errorMessage(error));
    }
  });
  return (
    <Panel title="Password" description="Changing the password signs you out on every other device.">
      <form onSubmit={onSubmit} noValidate className="max-w-md space-y-4">
        {formError && <InlineAlert>{formError}</InlineAlert>}
        <Field label="Current password" error={errors.currentPassword?.message} required>
          {(props) => <PasswordInput {...props} {...register('currentPassword')} autoComplete="current-password" invalid={Boolean(errors.currentPassword)} />}
        </Field>
        <Field label="New password" error={errors.newPassword?.message} hint={PASSWORD_HINT} required>
          {(props) => <PasswordInput {...props} {...register('newPassword')} autoComplete="new-password" invalid={Boolean(errors.newPassword)} />}
        </Field>
        <Field label="Repeat new password" error={errors.confirmPassword?.message} required>
          {(props) => <PasswordInput {...props} {...register('confirmPassword')} autoComplete="new-password" invalid={Boolean(errors.confirmPassword)} />}
        </Field>
        <button type="submit" className="btn-primary" disabled={isSubmitting}>
          {isSubmitting && <Spinner className="h-4 w-4 text-current" />}
          Change password
        </button>
      </form>
    </Panel>
  );
}

// ---------------------------------------------------------------- notification preferences
const PREFERENCES: { key: keyof NotificationPreferences; label: string; description: string }[] = [
  { key: 'taskAssignments', label: 'Task assignments', description: 'A task is assigned to you or taken away from you.' },
  { key: 'deadlineReminders', label: 'Deadline reminders', description: 'One of your tasks is due today or tomorrow, or deadlines in your project moved.' },
  { key: 'riskAlerts', label: 'Risk alerts', description: 'A task you own or manage becomes high risk.' },
  { key: 'projectUpdates', label: 'Project updates', description: 'Comments, completed tasks, team changes and status changes in your projects.' },
  { key: 'allocationDecisions', label: 'Allocation decisions', description: 'A recommendation in a project you manage is approved or rejected.' },
  { key: 'chatMessages', label: 'Chat messages', description: 'Somebody writes to you while you are offline.' },
  { key: 'invitations', label: 'Invitations', description: 'You are invited to an organization, or your invitation is accepted.' },
];

export function NotificationPreferencesPanel() {
  const toast = useToast();
  const queryClient = useQueryClient();
  const prefs = useQuery({ queryKey: ['notifications', 'preferences'], queryFn: async () => (await api.get<{ preferences: NotificationPreferences }>('/notifications/preferences')).preferences });
  const save = useMutation({
    mutationFn: (next: NotificationPreferences) => api.put<{ preferences: NotificationPreferences }>('/notifications/preferences', next),
    onMutate: (next) => queryClient.setQueryData(['notifications', 'preferences'], next),
    onSuccess: () => toast.success('Notification preferences saved.'),
    onError: (e) => {
      toast.error(errorMessage(e));
      void queryClient.invalidateQueries({ queryKey: ['notifications', 'preferences'] });
    },
  });
  if (prefs.isLoading) return <LoadingBlock label="Loading your preferences" />;
  if (prefs.isError) return <ErrorState message={errorMessage(prefs.error)} onRetry={() => prefs.refetch()} />;
  const value = prefs.data as NotificationPreferences;
  return (
    <Panel title="Notification preferences" description="Choose which events create a notification for you. Account messages, such as a role change, are always sent.">
      <div className="-my-3 divide-y divide-line">
        {PREFERENCES.map((p) => (
          <Toggle key={p.key} label={p.label} description={p.description} checked={value[p.key]} disabled={save.isPending} onChange={(next) => save.mutate({ ...value, [p.key]: next })} />
        ))}
      </div>
    </Panel>
  );
}

// ---------------------------------------------------------------- organization
const orgSchema = z.object({
  name: z.string().trim().min(2, 'Use at least 2 characters.').max(120),
  description: z.string().trim().max(2000),
  website: z.string().trim().max(255).refine((v) => v === '' || /^https?:\/\/\S+\.\S+/.test(v), 'Enter a web address that starts with https://'),
});
type OrgValues = z.infer<typeof orgSchema>;

function OrganizationSection() {
  const { orgId, base, refresh } = useOrg();
  const toast = useToast();
  const queryClient = useQueryClient();
  const [formError, setFormError] = useState<string | null>(null);
  const org = useQuery({ queryKey: ['org', orgId, 'organization'], queryFn: async () => (await api.get<{ organization: { name: string; slug: string; description: string | null; website: string | null; createdAt: string } }>(base)).organization });
  const {
    register,
    handleSubmit,
    reset,
    setError,
    formState: { errors, isSubmitting, isDirty },
  } = useForm<OrgValues>({ resolver: zodResolver(orgSchema), defaultValues: { name: '', description: '', website: '' } });
  useEffect(() => {
    if (org.data) reset({ name: org.data.name, description: org.data.description ?? '', website: org.data.website ?? '' });
  }, [org.data, reset]);

  const onSubmit = handleSubmit(async (values) => {
    setFormError(null);
    try {
      await api.patch(base, { name: values.name, description: values.description || null, website: values.website || null });
      await refresh();
      void queryClient.invalidateQueries({ queryKey: ['org', orgId, 'organization'] });
      toast.success('Organization saved.');
    } catch (error) {
      if (!applyServerErrors(error, setError, ['name', 'description', 'website'])) setFormError(errorMessage(error));
    }
  });

  if (org.isLoading) return <LoadingBlock label="Loading the organization" />;
  if (org.isError) return <ErrorState message={errorMessage(org.error)} onRetry={() => org.refetch()} />;
  return (
    <Panel title="Organization" description="Shown to every member. Only administrators can change it.">
      <form onSubmit={onSubmit} noValidate className="max-w-xl space-y-4">
        {formError && <InlineAlert>{formError}</InlineAlert>}
        <Field label="Name" error={errors.name?.message} required>
          {(props) => <input {...props} {...register('name')} type="text" className={clsx('input', errors.name && 'input-error')} />}
        </Field>
        <Field label="Description" error={errors.description?.message}>
          {(props) => <textarea {...props} {...register('description')} rows={3} className="input" />}
        </Field>
        <Field label="Website" error={errors.website?.message} hint="Optional.">
          {(props) => <input {...props} {...register('website')} type="url" placeholder="https://" className={clsx('input', errors.website && 'input-error')} />}
        </Field>
        <button type="submit" className="btn-primary" disabled={isSubmitting || !isDirty}>
          {isSubmitting && <Spinner className="h-4 w-4 text-current" />}
          Save organization
        </button>
      </form>
    </Panel>
  );
}

// ---------------------------------------------------------------- page
export default function SettingsPage() {
  const { section } = useParams();
  const { isAdmin, isManager, user, org } = useOrg();
  const sections: { id: Section; label: string; show: boolean }[] = [
    { id: 'profile', label: 'My profile', show: true },
    { id: 'notifications', label: 'Notifications', show: true },
    { id: 'organization', label: 'Organization', show: isAdmin },
    { id: 'members', label: 'Members and invitations', show: isManager },
    { id: 'workspaces', label: 'Workspaces', show: isAdmin },
    { id: 'platform', label: 'Platform', show: user.isPlatformAdmin },
  ];
  if (!section) return <Navigate to="/settings/profile" replace />;
  const current = sections.find((s) => s.id === section);
  const label = current?.label ?? 'Settings';

  return (
    <>
      <PageHeader title="Settings" description={`Your account and ${org.name}.`} crumbs={[{ label: 'Settings', to: '/settings/profile' }, { label }]} />
      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[13rem_minmax(0,1fr)]">
        <nav aria-label="Settings sections" className="flex gap-1 overflow-x-auto lg:flex-col">
          {sections
            .filter((s) => s.show)
            .map((s) => (
              <NavLink
                key={s.id}
                to={`/settings/${s.id}`}
                className={({ isActive }) => clsx('whitespace-nowrap rounded-control px-3 py-2 text-sm font-medium transition-colors', isActive ? 'bg-brand-soft text-brand' : 'text-body hover:bg-ink/5 hover:text-ink')}
              >
                {s.label}
              </NavLink>
            ))}
        </nav>
        <div className="min-w-0">
          {!current ? (
            <Navigate to="/settings/profile" replace />
          ) : !current.show ? (
            <NoAccess what="This settings page" />
          ) : (
            <Suspense fallback={<LoadingBlock />}>
              {section === 'profile' && <ProfileSection />}
              {section === 'notifications' && <NotificationPreferencesPanel />}
              {section === 'organization' && <OrganizationSection />}
              {section === 'members' && <MembersSettings />}
              {section === 'workspaces' && <WorkspacesSettings />}
              {section === 'platform' && <PlatformSettings />}
            </Suspense>
          )}
        </div>
      </div>
    </>
  );
}
