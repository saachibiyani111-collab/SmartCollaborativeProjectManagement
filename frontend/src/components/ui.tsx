/**
 * Small building blocks used on every page: page header, panels, states, avatars, progress,
 * tabs, pagination, form field wrapper and hint.
 */
import clsx from 'clsx';
import { AlertCircle, ChevronLeft, ChevronRight, HelpCircle, Inbox, Loader2 } from 'lucide-react';
import { useEffect, useId, useRef, useState, type ComponentType, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { useRegisterCrumbs, type Crumb } from '@/contexts/CrumbsContext';
import { initials } from '@/utils/format';

// ---------------------------------------------------------------- layout
export type { Crumb } from '@/contexts/CrumbsContext';

const APP_NAME = 'SmartCollab';

/**
 * Title block of a page. The breadcrumb is shown in the top bar on wide screens and above the
 * title on small ones; the browser tab takes the page title.
 */
export function PageHeader({ title, description, actions, crumbs }: { title: string; description?: ReactNode; actions?: ReactNode; crumbs?: Crumb[] }) {
  useRegisterCrumbs(crumbs);
  useEffect(() => {
    document.title = `${title} | ${APP_NAME}`;
  }, [title]);
  return (
    <header className="mb-6">
      {crumbs && crumbs.length > 0 && (
        <div className="mb-2 md:hidden">
          <Breadcrumb crumbs={crumbs} />
        </div>
      )}
      <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
        <div className="min-w-0">
          <h1 className="text-2xl font-semibold leading-tight tracking-tight">{title}</h1>
          {description && <p className="mt-1 max-w-[70ch] text-sm text-muted">{description}</p>}
        </div>
        {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
      </div>
    </header>
  );
}

export function Breadcrumb({ crumbs }: { crumbs: Crumb[] }) {
  if (crumbs.length === 0) return null;
  return (
    <nav aria-label="Breadcrumb" className="flex min-w-0 items-center gap-1 text-[0.8125rem] text-muted">
      {crumbs.map((c, i) => (
        <span key={`${c.label}-${i}`} className="flex min-w-0 items-center gap-1">
          {i > 0 && <ChevronRight className="h-3.5 w-3.5 shrink-0" aria-hidden />}
          {c.to ? (
            <Link to={c.to} className="truncate hover:text-ink hover:underline">
              {c.label}
            </Link>
          ) : (
            <span aria-current="page" className="truncate font-medium text-ink">
              {c.label}
            </span>
          )}
        </span>
      ))}
    </nav>
  );
}

export function Panel({ title, description, actions, children, className, flush }: { title?: ReactNode; description?: ReactNode; actions?: ReactNode; children: ReactNode; className?: string; flush?: boolean }) {
  return (
    <section className={clsx('panel', className)}>
      {(title || actions) && (
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-3.5">
          <div className="min-w-0">
            {title && <h2 className="panel-title">{title}</h2>}
            {description && <p className="mt-0.5 text-[0.8125rem] text-muted">{description}</p>}
          </div>
          {actions && <div className="flex items-center gap-2">{actions}</div>}
        </div>
      )}
      <div className={flush ? '' : 'p-5'}>{children}</div>
    </section>
  );
}

// ---------------------------------------------------------------- states
export function Spinner({ className }: { className?: string }) {
  return <Loader2 className={clsx('animate-spin text-muted', className ?? 'h-5 w-5')} aria-hidden />;
}

export function LoadingBlock({ label = 'Loading' }: { label?: string }) {
  return (
    <div className="flex items-center justify-center gap-3 py-16 text-muted" role="status" aria-live="polite">
      <Spinner />
      <span>{label}…</span>
    </div>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={clsx('animate-pulse rounded-control bg-ink/[0.07]', className)} aria-hidden />;
}

export function EmptyState({ icon: Icon = Inbox, title, children, action }: { icon?: ComponentType<{ className?: string }>; title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center px-6 py-12 text-center">
      <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-full bg-sunken text-muted">
        <Icon className="h-5 w-5" />
      </div>
      <h3 className="font-sans text-[0.9375rem] font-semibold">{title}</h3>
      {children && <p className="mt-1 max-w-sm text-sm text-muted">{children}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div className="flex flex-col items-center px-6 py-12 text-center" role="alert">
      <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-full bg-danger-soft text-danger">
        <AlertCircle className="h-5 w-5" />
      </div>
      <h3 className="font-sans text-[0.9375rem] font-semibold">This could not be loaded</h3>
      <p className="mt-1 max-w-sm text-sm text-muted">{message}</p>
      {onRetry && (
        <button type="button" className="btn-secondary mt-4" onClick={onRetry}>
          Try again
        </button>
      )}
    </div>
  );
}

export function InlineAlert({ tone = 'danger', children }: { tone?: 'danger' | 'warn' | 'info' | 'ok'; children: ReactNode }) {
  const tones = {
    danger: 'border-danger/30 bg-danger-soft text-danger',
    warn: 'border-warn/30 bg-warn-soft text-warn',
    info: 'border-brand/25 bg-brand-soft text-brand',
    ok: 'border-ok/30 bg-ok-soft text-ok',
  };
  return (
    <div role={tone === 'danger' ? 'alert' : 'status'} className={clsx('rounded-control border px-3 py-2 text-[0.8125rem] font-medium', tones[tone])}>
      {children}
    </div>
  );
}

// ---------------------------------------------------------------- people
const AVATAR_TONES: Record<string, string> = {
  slate: 'bg-slate-200 text-slate-700 dark:bg-slate-700 dark:text-slate-100',
  indigo: 'bg-indigo-100 text-indigo-700 dark:bg-indigo-900/70 dark:text-indigo-100',
  emerald: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/70 dark:text-emerald-100',
  rose: 'bg-rose-100 text-rose-700 dark:bg-rose-900/70 dark:text-rose-100',
  amber: 'bg-amber-100 text-amber-800 dark:bg-amber-900/70 dark:text-amber-100',
  sky: 'bg-sky-100 text-sky-700 dark:bg-sky-900/70 dark:text-sky-100',
  violet: 'bg-violet-100 text-violet-700 dark:bg-violet-900/70 dark:text-violet-100',
  teal: 'bg-teal-100 text-teal-700 dark:bg-teal-900/70 dark:text-teal-100',
  orange: 'bg-orange-100 text-orange-700 dark:bg-orange-900/70 dark:text-orange-100',
  pink: 'bg-pink-100 text-pink-700 dark:bg-pink-900/70 dark:text-pink-100',
  cyan: 'bg-cyan-100 text-cyan-700 dark:bg-cyan-900/70 dark:text-cyan-100',
};
export const AVATAR_COLORS = Object.keys(AVATAR_TONES);

export function Avatar({ name, color, size = 'md', online }: { name: string; color?: string | null; size?: 'sm' | 'md' | 'lg'; online?: boolean }) {
  const sizes = { sm: 'h-6 w-6 text-2xs', md: 'h-8 w-8 text-xs', lg: 'h-11 w-11 text-sm' };
  return (
    <span className="relative inline-flex shrink-0">
      <span className={clsx('inline-flex items-center justify-center rounded-full font-semibold', sizes[size], AVATAR_TONES[color ?? 'slate'] ?? AVATAR_TONES.slate)} aria-hidden>
        {initials(name)}
      </span>
      {online !== undefined && (
        <span
          className={clsx('absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full border-2 border-surface', online ? 'bg-ok' : 'bg-line-strong')}
          title={online ? 'Online' : 'Offline'}
        >
          <span className="sr-only">{online ? 'Online' : 'Offline'}</span>
        </span>
      )}
    </span>
  );
}

/**
 * A horizontally scrollable area for a wide table. While the content does not fit, the area can
 * be focused so that the arrow keys scroll it; when everything fits it is not a stop for the Tab key.
 */
export function ScrollX({ label, className, children }: { label: string; className?: string; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [overflows, setOverflows] = useState(false);
  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    const measure = () => setOverflows(element.scrollWidth > element.clientWidth + 1);
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    if (element.firstElementChild) observer.observe(element.firstElementChild);
    return () => observer.disconnect();
  }, []);
  return (
    <div ref={ref} className={clsx('overflow-x-auto focus-visible:ring-inset focus-visible:ring-offset-0', className)} {...(overflows ? { tabIndex: 0, role: 'group', 'aria-label': label } : {})}>
      {children}
    </div>
  );
}

// ---------------------------------------------------------------- data display
export function ProgressBar({ value, tone = 'brand', label }: { value: number; tone?: 'brand' | 'ok' | 'warn' | 'danger'; label?: string }) {
  const clamped = Math.max(0, Math.min(100, value));
  const tones = { brand: 'bg-brand', ok: 'bg-ok', warn: 'bg-warn', danger: 'bg-danger' };
  return (
    <div className="h-1.5 w-full overflow-hidden rounded-full bg-ink/10" role="progressbar" aria-valuenow={Math.round(clamped)} aria-valuemin={0} aria-valuemax={100} aria-label={label ?? 'Progress'}>
      <div className={clsx('h-full rounded-full transition-[width] duration-300', tones[tone])} style={{ width: `${clamped}%` }} />
    </div>
  );
}

export function StatTile({ label, value, hint, tone, to }: { label: string; value: ReactNode; hint?: ReactNode; tone?: 'danger' | 'warn' | 'ok'; to?: string }) {
  const body = (
    <>
      <p className="text-[0.8125rem] font-medium text-muted">{label}</p>
      <p className={clsx('figure mt-1 text-[1.75rem] leading-none', tone === 'danger' ? '!text-danger' : tone === 'warn' ? '!text-warn' : tone === 'ok' ? '!text-ok' : '')}>{value}</p>
      {hint && <p className="mt-1.5 text-xs text-muted">{hint}</p>}
    </>
  );
  const cls = 'panel block p-4';
  return to ? (
    <Link to={to} className={clsx(cls, 'transition-colors hover:border-line-strong')}>
      {body}
    </Link>
  ) : (
    <div className={cls}>{body}</div>
  );
}

export function Tabs<T extends string>({ tabs, value, onChange, label }: { tabs: { id: T; label: string; count?: number }[]; value: T; onChange: (id: T) => void; label: string }) {
  return (
    <div role="tablist" aria-label={label} className="mb-5 flex gap-1 overflow-x-auto border-b border-line">
      {tabs.map((tab) => (
        <button
          key={tab.id}
          type="button"
          role="tab"
          aria-selected={value === tab.id}
          onClick={() => onChange(tab.id)}
          className={clsx(
            '-mb-px flex items-center gap-2 whitespace-nowrap border-b-2 px-3 py-2.5 text-sm font-medium transition-colors',
            value === tab.id ? 'border-brand text-ink' : 'border-transparent text-muted hover:text-ink',
          )}
        >
          {tab.label}
          {tab.count !== undefined && <span className="rounded-full bg-ink/[0.07] px-1.5 text-xs text-muted">{tab.count}</span>}
        </button>
      ))}
    </div>
  );
}

export function Pagination({ page, pageSize, total, onChange }: { page: number; pageSize: number; total: number; onChange: (page: number) => void }) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  if (total <= pageSize) return null;
  const from = (page - 1) * pageSize + 1;
  const to = Math.min(total, page * pageSize);
  return (
    <nav className="flex items-center justify-between gap-3 px-5 py-3 text-[0.8125rem] text-muted" aria-label="Pagination">
      <span>
        Showing {from} to {to} of {total}
      </span>
      <div className="flex items-center gap-1">
        <button type="button" className="btn-icon h-8 w-8" onClick={() => onChange(page - 1)} disabled={page <= 1} aria-label="Previous page">
          <ChevronLeft className="h-4 w-4" />
        </button>
        <span className="px-2 text-body">
          Page {page} of {pages}
        </span>
        <button type="button" className="btn-icon h-8 w-8" onClick={() => onChange(page + 1)} disabled={page >= pages} aria-label="Next page">
          <ChevronRight className="h-4 w-4" />
        </button>
      </div>
    </nav>
  );
}

// ---------------------------------------------------------------- forms
/** Label + control + error text, wired together for screen readers. */
export function Field({ label, error, hint, required, children }: { label: string; error?: string; hint?: ReactNode; required?: boolean; children: (props: { id: string; 'aria-invalid': boolean; 'aria-describedby'?: string; 'aria-required'?: boolean }) => ReactNode }) {
  const id = useId();
  const describedBy = error ? `${id}-error` : hint ? `${id}-hint` : undefined;
  return (
    <div>
      <label htmlFor={id} className="label">
        {label}
        {required && (
          <span className="ml-0.5 text-danger" aria-hidden>
            *
          </span>
        )}
      </label>
      {children({ id, 'aria-invalid': Boolean(error), 'aria-describedby': describedBy, 'aria-required': required || undefined })}
      {error ? (
        <p id={`${id}-error`} className="mt-1 text-xs font-medium text-danger">
          {error}
        </p>
      ) : hint ? (
        <p id={`${id}-hint`} className="mt-1 text-xs text-muted">
          {hint}
        </p>
      ) : null}
    </div>
  );
}

/** A small "?" that explains an unfamiliar term on hover or keyboard focus. */
export function Hint({ text }: { text: string }) {
  const id = useId();
  return (
    <span className="group relative inline-flex align-middle">
      <button type="button" className="rounded-full text-muted hover:text-ink" aria-describedby={id} aria-label="More information">
        <HelpCircle className="h-3.5 w-3.5" />
      </button>
      <span
        id={id}
        role="tooltip"
        className="pointer-events-none absolute bottom-full left-1/2 z-50 mb-2 hidden w-60 -translate-x-1/2 rounded-control border border-line bg-surface p-2.5 text-left text-xs font-normal leading-relaxed text-body shadow-raised group-focus-within:block group-hover:block"
      >
        {text}
      </span>
    </span>
  );
}

export function Toggle({ checked, onChange, label, description, disabled }: { checked: boolean; onChange: (next: boolean) => void; label: string; description?: string; disabled?: boolean }) {
  const id = useId();
  return (
    <div className="flex items-start justify-between gap-4 py-3">
      <div className="min-w-0">
        <label htmlFor={id} className="text-sm font-medium text-ink">
          {label}
        </label>
        {description && <p className="mt-0.5 text-[0.8125rem] text-muted">{description}</p>}
      </div>
      <button
        id={id}
        type="button"
        role="switch"
        aria-checked={checked}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={clsx('relative h-6 w-10 shrink-0 rounded-full transition-colors disabled:opacity-50', checked ? 'bg-brand' : 'bg-line-strong')}
      >
        <span className={clsx('absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-[left]', checked ? 'left-[1.125rem]' : 'left-0.5')} />
      </button>
    </div>
  );
}

export function SegmentedControl<T extends string>({ value, onChange, options, label }: { value: T; onChange: (v: T) => void; options: { value: T; label: string }[]; label: string }) {
  return (
    <div role="radiogroup" aria-label={label} className="inline-flex rounded-control border border-line-strong bg-sunken p-0.5">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={value === o.value}
          onClick={() => onChange(o.value)}
          className={clsx('rounded-[0.375rem] px-3 py-1 text-[0.8125rem] font-medium transition-colors', value === o.value ? 'bg-surface text-ink shadow-panel' : 'text-muted hover:text-ink')}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}
