import { zodResolver } from '@hookform/resolvers/zod';
import clsx from 'clsx';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { z } from 'zod';
import { Field, InlineAlert, Spinner } from '@/components/ui';
import { AuthLayout } from '@/layouts/AuthLayout';
import { api, errorMessage } from '@/services/api';
import { PASSWORD_HINT, PasswordInput, applyServerErrors, emailSchema, passwordSchema } from './shared';

// ---------------------------------------------------------------- forgot password
const forgotSchema = z.object({ email: emailSchema });
type ForgotValues = z.infer<typeof forgotSchema>;

export function ForgotPasswordPage() {
  const [result, setResult] = useState<{ message: string; devResetUrl?: string } | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<ForgotValues>({ resolver: zodResolver(forgotSchema), defaultValues: { email: '' } });

  const onSubmit = handleSubmit(async (values) => {
    setFormError(null);
    try {
      setResult(await api.post<{ message: string; devResetUrl?: string }>('/auth/forgot-password', values));
    } catch (error) {
      setFormError(errorMessage(error));
    }
  });

  const backToSignIn = (
    <Link to="/login" className="link">
      Back to sign in
    </Link>
  );

  if (result) {
    // Outside production, without a mail server, the API returns the link so the flow can be finished locally.
    const devPath = result.devResetUrl ? new URL(result.devResetUrl).pathname + new URL(result.devResetUrl).search : null;
    return (
      <AuthLayout title="Check your inbox" description={result.message} footer={backToSignIn}>
        <p className="text-sm text-body">The link is valid for a limited time and can be used once.</p>
        {devPath && (
          <div className="mt-5 rounded-card border border-dashed border-line-strong p-3.5">
            <p className="text-[0.8125rem] font-medium text-ink">No mail server is configured</p>
            <p className="mt-0.5 text-xs text-muted">On a development server the reset link is shown here instead of being e-mailed.</p>
            <Link to={devPath} className="btn-secondary btn-sm mt-2.5">
              Open the reset link
            </Link>
          </div>
        )}
      </AuthLayout>
    );
  }

  return (
    <AuthLayout title="Reset your password" description="Enter the e-mail address of your account. We will send a link to choose a new password." footer={backToSignIn}>
      <form onSubmit={onSubmit} noValidate className="space-y-4">
        {formError && <InlineAlert>{formError}</InlineAlert>}
        <Field label="E-mail address" error={errors.email?.message} required>
          {(props) => <input {...props} {...register('email')} type="email" autoComplete="email" autoFocus className={clsx('input', errors.email && 'input-error')} />}
        </Field>
        <button type="submit" className="btn-primary h-10 w-full" disabled={isSubmitting}>
          {isSubmitting && <Spinner className="h-4 w-4 text-current" />}
          Send reset link
        </button>
      </form>
    </AuthLayout>
  );
}

// ---------------------------------------------------------------- choose a new password
const resetSchema = z
  .object({ password: passwordSchema, confirmPassword: z.string().min(1, 'Please repeat the password.') })
  .refine((v) => v.password === v.confirmPassword, { path: ['confirmPassword'], message: 'The two passwords are not the same.' });
type ResetValues = z.infer<typeof resetSchema>;

export function ResetPasswordPage() {
  const [params] = useSearchParams();
  const token = params.get('token') ?? '';
  const navigate = useNavigate();
  const [formError, setFormError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<ResetValues>({ resolver: zodResolver(resetSchema), defaultValues: { password: '', confirmPassword: '' } });

  const onSubmit = handleSubmit(async (values) => {
    setFormError(null);
    try {
      const result = await api.post<{ message: string }>('/auth/reset-password', { token, password: values.password });
      // The server signs the account out everywhere; a full reload clears the local session state too.
      window.sessionStorage.setItem('scpm.notice', result.message);
      window.location.assign('/login');
    } catch (error) {
      if (!applyServerErrors(error, setError, ['password'])) setFormError(errorMessage(error));
    }
  });

  if (token.length < 20) {
    return (
      <AuthLayout title="This link is not valid" description="The reset link is incomplete or has already been used.">
        <button type="button" className="btn-primary" onClick={() => navigate('/forgot-password')}>
          Request a new link
        </button>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout title="Choose a new password" description="After saving you are signed out on every device and sign in again with the new password.">
      <form onSubmit={onSubmit} noValidate className="space-y-4">
        {formError && (
          <InlineAlert>
            {formError}{' '}
            <Link to="/forgot-password" className="underline">
              Request a new link
            </Link>
          </InlineAlert>
        )}
        <Field label="New password" error={errors.password?.message} hint={PASSWORD_HINT} required>
          {(props) => <PasswordInput {...props} {...register('password')} autoComplete="new-password" autoFocus invalid={Boolean(errors.password)} />}
        </Field>
        <Field label="Repeat new password" error={errors.confirmPassword?.message} required>
          {(props) => <PasswordInput {...props} {...register('confirmPassword')} autoComplete="new-password" invalid={Boolean(errors.confirmPassword)} />}
        </Field>
        <button type="submit" className="btn-primary h-10 w-full" disabled={isSubmitting}>
          {isSubmitting && <Spinner className="h-4 w-4 text-current" />}
          Save new password
        </button>
      </form>
    </AuthLayout>
  );
}
