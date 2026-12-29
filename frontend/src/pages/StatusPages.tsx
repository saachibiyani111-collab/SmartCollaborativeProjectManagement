import { Compass, Lock } from 'lucide-react';
import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { Logo } from '@/components/Logo';
import { EmptyState, Panel, Spinner } from '@/components/ui';
import { useAuth } from '@/contexts/AuthContext';

/** Shown inside the app shell when the address does not match a page. */
export function NotFoundInApp() {
  useEffect(() => {
    document.title = 'Page not found | SmartCollab';
  }, []);
  return (
    <Panel flush>
      <EmptyState
        icon={Compass}
        title="This page does not exist"
        action={
          <Link to="/dashboard" className="btn-primary">
            Go to dashboard
          </Link>
        }
      >
        The address may be mistyped, or the item was deleted or belongs to another organization.
      </EmptyState>
    </Panel>
  );
}

/** Shown when a signed-in user opens a page their role cannot use. */
export function NoAccess({ what = 'This page' }: { what?: string }) {
  return (
    <Panel flush>
      <EmptyState
        icon={Lock}
        title="You do not have access"
        action={
          <Link to="/dashboard" className="btn-secondary">
            Go to dashboard
          </Link>
        }
      >
        {what} is available to project managers and administrators. Ask an administrator of your organization if you need it.
      </EmptyState>
    </Panel>
  );
}

export function NotFoundPage() {
  const { status } = useAuth();
  useEffect(() => {
    document.title = 'Page not found | SmartCollab';
  }, []);
  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-canvas px-5 text-center">
      <Logo />
      <h1 className="mt-8 text-2xl font-semibold tracking-tight">This page does not exist</h1>
      <p className="mt-2 max-w-sm text-sm text-muted">The address may be mistyped or the page may have moved.</p>
      <Link to={status === 'ready' ? '/dashboard' : '/'} className="btn-primary mt-6">
        {status === 'ready' ? 'Go to dashboard' : 'Go to the start page'}
      </Link>
    </div>
  );
}

export function FullScreenLoader() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-canvas" role="status" aria-label="Loading">
      <Spinner className="h-6 w-6" />
    </div>
  );
}
