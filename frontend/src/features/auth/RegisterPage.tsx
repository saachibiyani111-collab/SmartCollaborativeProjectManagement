import { zodResolver } from '@hookform/resolvers/zod';
import clsx from 'clsx';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { z } from 'zod';
import { Field, InlineAlert, Spinner } from '@/components/ui';
import { useAuth } from '@/contexts/AuthContext';
import { AuthLayout } from '@/layouts/AuthLayout';
import { errorMessage } from '@/services/api';
import { PASSWORD_HINT, PasswordInput, applyServerErrors, emailSchema, passwordSchema } from './shared';

const schema = z
  .object({
    fullName: z.string().trim().min(2, 'Please enter your full name.').max(100),
    email: emailSchema,
    password: passwordSchema,
    confirmPassword: z.string().min(1, 'Please repeat the password.'),
    organizationName: z.string().trim().max(120).refine((v) => v === '' || v.length >= 2, 'Use at least 2 characters.'),
  })
  .refine((v) => v.password === v.confirmPassword, { path: ['confirmPassword'], message: 'The two passwords are not the same.' });
type Values = z.infer<typeof schema>;

export default function RegisterPage() {
  const { register: createAccount } = useAuth();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const inviteToken = params.get('invite') ?? undefined;
  const invitedEmail = params.get('email') ?? '';
  const invitedOrg = params.get('org') ?? '';
  const [formError, setFormError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<Values>({ resolver: zodResolver(schema), defaultValues: { fullName: '', email: invitedEmail, password: '', confirmPassword: '', organizationName: '' } });

  const onSubmit = handleSubmit(async (values) => {
    setFormError(null);
    try {
      await createAccount({
        fullName: values.fullName,
        email: values.email,
        password: values.password,
        organizationName: inviteToken ? undefined : values.organizationName || undefined,
        inviteToken,
      });
      navigate('/dashboard', { replace: true });
    } catch (error) {
      if (!applyServerErrors(error, setError, ['fullName', 'email', 'password', 'organizationName'])) setFormError(errorMessage(error));
    }
  });

  return (
    <AuthLayout
      title={inviteToken ? 'Create your account to join' : 'Create your account'}
      description={inviteToken ? `You were invited${invitedOrg ? ` to ${invitedOrg}` : ''}. Register with the e-mail address the invitation was sent to.` : 'Set up an organization for your team, or join one later with an invitation.'}
      footer={
        <>
          Already have an account?{' '}
          <Link to="/login" className="link">
            Sign in
          </Link>
        </>
      }
    >
      <form onSubmit={onSubmit} noValidate className="space-y-4">
        {formError && <InlineAlert>{formError}</InlineAlert>}
        <Field label="Full name" error={errors.fullName?.message} required>
          {(props) => <input {...props} {...register('fullName')} type="text" autoComplete="name" autoFocus className={clsx('input', errors.fullName && 'input-error')} />}
        </Field>
        <Field label="E-mail address" error={errors.email?.message} required>
          {(props) => <input {...props} {...register('email')} type="email" autoComplete="email" readOnly={Boolean(inviteToken && invitedEmail)} className={clsx('input', errors.email && 'input-error')} />}
        </Field>
        <Field label="Password" error={errors.password?.message} hint={PASSWORD_HINT} required>
          {(props) => <PasswordInput {...props} {...register('password')} autoComplete="new-password" invalid={Boolean(errors.password)} />}
        </Field>
        <Field label="Repeat password" error={errors.confirmPassword?.message} required>
          {(props) => <PasswordInput {...props} {...register('confirmPassword')} autoComplete="new-password" invalid={Boolean(errors.confirmPassword)} />}
        </Field>
        {!inviteToken && (
          <Field label="Organization name" error={errors.organizationName?.message} hint="Optional. You become its administrator. Leave this empty if you are waiting for an invitation.">
            {(props) => <input {...props} {...register('organizationName')} type="text" autoComplete="organization" className={clsx('input', errors.organizationName && 'input-error')} />}
          </Field>
        )}
        <button type="submit" className="btn-primary h-10 w-full" disabled={isSubmitting}>
          {isSubmitting && <Spinner className="h-4 w-4 text-current" />}
          Create account
        </button>
      </form>
    </AuthLayout>
  );
}
