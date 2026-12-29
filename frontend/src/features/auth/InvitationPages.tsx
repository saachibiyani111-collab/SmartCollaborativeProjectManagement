import { useMutation, useQuery } from '@tanstack/react-query';
import { zodResolver } from '@hookform/resolvers/zod';
import clsx from 'clsx';
import { Building2, LogOut, Mail } from 'lucide-react';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { z } from 'zod';
import { Logo } from '@/components/Logo';
import { RoleBadge } from '@/components/badges';
import { EmptyState, Field, InlineAlert, LoadingBlock, PageHeader, Panel, Spinner } from '@/components/ui';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import { AuthLayout } from '@/layouts/AuthLayout';
import { api, errorMessage } from '@/services/api';
import type { OrgRole, PendingInvitation } from '@/types';
import { ROLE_LABEL, formatDateTime } from '@/utils/format';
import { applyServerErrors } from './shared';

interface InvitationPreview {
  organizationName: string;
  workspaceName: string | null;
  email: string;
  role: OrgRole;
  inviterName: string | null;
  expiresAt: string;
  state: 'PENDING' | 'ACCEPTED' | 'REVOKED' | 'EXPIRED';
  accountExists: boolean;
}

/** Accepting moves the user into the organization straight away. */
function useAcceptInvitation() {
  const { refresh, switchOrg } = useAuth();
  const navigate = useNavigate();
  const toast = useToast();
  return useMutation({
    mutationFn: (target: { token: string } | { id: number }) =>
      api.post<{ organizationId: number; organizationName: string }>('token' in target ? `/invitations/${encodeURIComponent(target.token)}/accept` : `/invitations/by-id/${target.id}/accept`),
    onSuccess: async (result) => {
      await refresh();
      switchOrg(result.organizationId);
      toast.success(`You joined ${result.organizationName}.`);
      navigate('/dashboard', { replace: true });
    },
  });
}

// ---------------------------------------------------------------- /invite/:token (link from the invitation e-mail)
export function InvitePage() {
  const { token = '' } = useParams();
  const { status, user, logout } = useAuth();
  const navigate = useNavigate();
  const accept = useAcceptInvitation();
  const preview = useQuery({
    queryKey: ['invitation', token],
    queryFn: async () => (await api.get<{ invitation: InvitationPreview }>(`/invitations/${encodeURIComponent(token)}`)).invitation,
    retry: false,
  });

  if (preview.isLoading || status === 'loading') {
    return (
      <AuthLayout title="Opening your invitation">
        <LoadingBlock label="Loading the invitation" />
      </AuthLayout>
    );
  }

  const inv = preview.data;
  if (!inv) {
    return (
      <AuthLayout title="This invitation cannot be opened" description="The link is incomplete or the invitation no longer exists. Ask the person who invited you to send a new one.">
        <Link to="/" className="btn-secondary">
          Go to the start page
        </Link>
      </AuthLayout>
    );
  }

  if (inv.state !== 'PENDING') {
    const text = {
      ACCEPTED: 'This invitation has already been accepted. Sign in to open the organization.',
      REVOKED: 'This invitation was withdrawn. Ask the person who invited you to send a new one.',
      EXPIRED: 'This invitation has expired. Ask the person who invited you to send a new one.',
    }[inv.state];
    return (
      <AuthLayout title={`Invitation to ${inv.organizationName}`} description={text}>
        <Link to={user ? '/dashboard' : '/login'} className="btn-primary">
          {user ? 'Open dashboard' : 'Sign in'}
        </Link>
      </AuthLayout>
    );
  }

  const sameAccount = user && user.email.toLowerCase() === inv.email.toLowerCase();
  return (
    <AuthLayout
      title={`Join ${inv.organizationName}`}
      description={
        <>
          {inv.inviterName ?? 'A colleague'} invited <strong className="font-medium text-ink">{inv.email}</strong> as {ROLE_LABEL[inv.role].toLowerCase()}
          {inv.workspaceName ? ` in the workspace ${inv.workspaceName}` : ''}. The invitation is valid until {formatDateTime(inv.expiresAt)}.
        </>
      }
    >
      <div className="space-y-4">
        {accept.isError && <InlineAlert>{errorMessage(accept.error)}</InlineAlert>}
        {user && sameAccount && (
          <button type="button" className="btn-primary h-10 w-full" disabled={accept.isPending} onClick={() => accept.mutate({ token })}>
            {accept.isPending && <Spinner className="h-4 w-4 text-current" />}
            Accept invitation
          </button>
        )}
        {user && !sameAccount && (
          <>
            <InlineAlert tone="warn">
              You are signed in as {user.email}. This invitation was sent to {inv.email}.
            </InlineAlert>
            <button type="button" className="btn-secondary h-10 w-full" onClick={() => logout().then(() => navigate(0))}>
              Sign out and continue
            </button>
          </>
        )}
        {!user && inv.accountExists && (
          <button type="button" className="btn-primary h-10 w-full" onClick={() => navigate('/login', { state: { from: `/invite/${token}` } })}>
            Sign in to accept
          </button>
        )}
        {!user && !inv.accountExists && (
          <button
            type="button"
            className="btn-primary h-10 w-full"
            onClick={() => navigate(`/register?invite=${encodeURIComponent(token)}&email=${encodeURIComponent(inv.email)}&org=${encodeURIComponent(inv.organizationName)}`)}
          >
            Create account and join
          </button>
        )}
      </div>
    </AuthLayout>
  );
}

// ---------------------------------------------------------------- pending invitations of the signed-in user
function InvitationList({ invitations }: { invitations: PendingInvitation[] }) {
  const accept = useAcceptInvitation();
  return (
    <ul className="divide-y divide-line">
      {accept.isError && (
        <li className="p-3">
          <InlineAlert>{errorMessage(accept.error)}</InlineAlert>
        </li>
      )}
      {invitations.map((inv) => (
        <li key={inv.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-4">
          <div className="min-w-0">
            <p className="text-sm font-semibold text-ink">{inv.organizationName}</p>
            <p className="mt-0.5 flex flex-wrap items-center gap-2 text-[0.8125rem] text-muted">
              <RoleBadge role={inv.role} />
              <span>
                {inv.inviterName ? `Invited by ${inv.inviterName}, ` : ''}valid until {formatDateTime(inv.expiresAt)}
              </span>
            </p>
          </div>
          <button type="button" className="btn-primary btn-sm" disabled={accept.isPending} onClick={() => accept.mutate({ id: inv.id })}>
            Accept
          </button>
        </li>
      ))}
    </ul>
  );
}

export function InvitationsPage() {
  const { pendingInvitations } = useAuth();
  return (
    <>
      <PageHeader title="Invitations" description="Organizations that invited you. Accepting adds the organization to the switcher in the top bar." crumbs={[{ label: 'Invitations' }]} />
      <Panel flush>
        {pendingInvitations.length === 0 ? (
          <EmptyState icon={Mail} title="No open invitations">
            When somebody invites your e-mail address to an organization, the invitation appears here.
          </EmptyState>
        ) : (
          <InvitationList invitations={pendingInvitations} />
        )}
      </Panel>
    </>
  );
}

// ---------------------------------------------------------------- first steps: create or join an organization
const orgSchema = z.object({
  name: z.string().trim().min(2, 'Use at least 2 characters.').max(120),
  description: z.string().trim().max(2000),
});
type OrgValues = z.infer<typeof orgSchema>;

export function OnboardingPage() {
  const { user, organizations, pendingInvitations, refresh, switchOrg, logout } = useAuth();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const toast = useToast();
  const [formError, setFormError] = useState<string | null>(null);
  const addingAnother = params.get('new') === '1' && organizations.length > 0;
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<OrgValues>({ resolver: zodResolver(orgSchema), defaultValues: { name: '', description: '' } });

  const onSubmit = handleSubmit(async (values) => {
    setFormError(null);
    try {
      const { organization } = await api.post<{ organization: { id: number; name: string } }>('/orgs', { name: values.name, description: values.description || null });
      await refresh();
      switchOrg(organization.id);
      toast.success(`${organization.name} is ready.`);
      navigate('/dashboard', { replace: true });
    } catch (error) {
      if (!applyServerErrors(error, setError, ['name', 'description'])) setFormError(errorMessage(error));
    }
  });

  return (
    <div className="min-h-screen bg-canvas">
      <header className="flex h-14 items-center justify-between border-b border-line bg-surface px-5 sm:px-8">
        <Logo />
        <div className="flex items-center gap-2">
          {addingAnother && (
            <Link to="/dashboard" className="btn-ghost btn-sm">
              Back to dashboard
            </Link>
          )}
          <button type="button" className="btn-ghost btn-sm" onClick={() => logout().then(() => navigate('/login'))}>
            <LogOut className="h-4 w-4" /> Sign out
          </button>
        </div>
      </header>

      <main className="mx-auto max-w-2xl px-4 py-10 sm:px-6">
        <h1 className="text-2xl font-semibold tracking-tight">{addingAnother ? 'Create another organization' : `Welcome, ${user?.fullName.split(' ')[0] ?? 'there'}`}</h1>
        <p className="mt-1 text-sm text-muted">
          {addingAnother
            ? 'Each organization has its own members, workspaces and projects. You become its administrator.'
            : 'Your account is ready. To start working you need an organization: create one for your team or accept an invitation.'}
        </p>

        {pendingInvitations.length > 0 && (
          <Panel title="You have been invited" className="mt-8" flush>
            <InvitationList invitations={pendingInvitations} />
          </Panel>
        )}

        <Panel title="Create an organization" description="You can invite people and add workspaces afterwards." className="mt-6">
          <form onSubmit={onSubmit} noValidate className="space-y-4">
            {formError && <InlineAlert>{formError}</InlineAlert>}
            <Field label="Organization name" error={errors.name?.message} required>
              {(props) => (
                <div className="relative">
                  <Building2 className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" aria-hidden />
                  <input {...props} {...register('name')} type="text" autoComplete="organization" className={clsx('input pl-9', errors.name && 'input-error')} />
                </div>
              )}
            </Field>
            <Field label="What does it work on?" error={errors.description?.message} hint="Optional. Shown to members on the organization page.">
              {(props) => <textarea {...props} {...register('description')} rows={3} className={clsx('input', errors.description && 'input-error')} />}
            </Field>
            <button type="submit" className="btn-primary" disabled={isSubmitting}>
              {isSubmitting && <Spinner className="h-4 w-4 text-current" />}
              Create organization
            </button>
          </form>
        </Panel>
      </main>
    </div>
  );
}
