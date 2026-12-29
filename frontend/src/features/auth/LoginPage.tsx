import { zodResolver } from '@hookform/resolvers/zod';
import clsx from 'clsx';
import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { z } from 'zod';
import { Field, InlineAlert, Spinner } from '@/components/ui';
import { useAuth } from '@/contexts/AuthContext';
import { AuthLayout } from '@/layouts/AuthLayout';
import { errorMessage } from '@/services/api';
import { PasswordInput } from './shared';

const schema = z.object({
  identifier: z.string().trim().min(1, 'Please enter your e-mail address or username.').max(100),
  password: z.string().min(1, 'Please enter your password.').max(200),
});
type Values = z.infer<typeof schema>;

/** Accounts created by the demo seed (database/seed.sql). Shown on development builds only. */
const DEMO_ACCOUNTS = [
  { label: 'Administrator', identifier: 'admin', password: 'admin123' },
  { label: 'Project manager', identifier: 'manager', password: 'manager123' },
  { label: 'Team member', identifier: 'aarav', password: 'aarav123' },
];

export default function LoginPage() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const state = location.state as { from?: string; notice?: string } | null;
  const [formError, setFormError] = useState<string | null>(null);
  // A message left by the previous page (for example after choosing a new password).
  const [notice] = useState<string | null>(() => state?.notice ?? window.sessionStorage.getItem('scpm.notice'));
  useEffect(() => window.sessionStorage.removeItem('scpm.notice'), []);
  const {
    register,
    handleSubmit,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm<Values>({ resolver: zodResolver(schema), defaultValues: { identifier: '', password: '' } });

  const onSubmit = handleSubmit(async (values) => {
    setFormError(null);
    try {
      await login(values.identifier, values.password);
      navigate(state?.from && state.from !== '/login' ? state.from : '/dashboard', { replace: true });
    } catch (error) {
      setFormError(errorMessage(error));
    }
  });

  return (
    <AuthLayout
      title="Sign in"
      description="Use the e-mail address or username of your account."
      footer={
        <>
          New to SmartCollab?{' '}
          <Link to="/register" className="link">
            Create an account
          </Link>
        </>
      }
    >
      <form onSubmit={onSubmit} noValidate className="space-y-4">
        {notice && <InlineAlert tone="ok">{notice}</InlineAlert>}
        {formError && <InlineAlert>{formError}</InlineAlert>}
        <Field label="E-mail or username" error={errors.identifier?.message} required>
          {(props) => <input {...props} {...register('identifier')} type="text" autoComplete="username" autoFocus className={clsx('input', errors.identifier && 'input-error')} />}
        </Field>
        <Field label="Password" error={errors.password?.message} required>
          {(props) => <PasswordInput {...props} {...register('password')} autoComplete="current-password" invalid={Boolean(errors.password)} />}
        </Field>
        <div className="flex justify-end">
          <Link to="/forgot-password" className="link text-[0.8125rem]">
            Forgot your password?
          </Link>
        </div>
        <button type="submit" className="btn-primary h-10 w-full" disabled={isSubmitting}>
          {isSubmitting && <Spinner className="h-4 w-4 text-current" />}
          Sign in
        </button>
      </form>

      {import.meta.env.DEV && (
        <div className="mt-8 rounded-card border border-dashed border-line-strong p-3.5">
          <p className="text-[0.8125rem] font-medium text-ink">Demo accounts</p>
          <p className="mt-0.5 text-xs text-muted">Created by the seed script. This box is only shown on development builds.</p>
          <div className="mt-2.5 flex flex-wrap gap-2">
            {DEMO_ACCOUNTS.map((account) => (
              <button
                key={account.identifier}
                type="button"
                className="btn-secondary btn-sm"
                onClick={() => {
                  setValue('identifier', account.identifier, { shouldValidate: true });
                  setValue('password', account.password, { shouldValidate: true });
                }}
              >
                Fill in {account.label.toLowerCase()}
              </button>
            ))}
          </div>
        </div>
      )}
    </AuthLayout>
  );
}
