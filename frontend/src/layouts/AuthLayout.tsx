import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Logo } from '@/components/Logo';
import { FactorLegend, TallScoreBar, overallOf } from '@/components/ScoreBar';
import type { Weights } from '@/types';

const WEIGHTS: Weights = { skill: 0.4, workload: 0.25, availability: 0.2, deadline: 0.15 };
const PARTS = { skill: 100, workload: 82, availability: 90, deadline: 95, handoff: 3 };
const EXAMPLE = { ...PARTS, overall: overallOf(PARTS, WEIGHTS) };

/** Sign-in, registration and password pages: the form on the left, the product's core idea on the right. */
export function AuthLayout({ title, description, children, footer }: { title: string; description?: ReactNode; children: ReactNode; footer?: ReactNode }) {
  return (
    <div className="grid grid-cols-1 min-h-screen lg:grid-cols-[minmax(0,1fr)_minmax(0,28rem)] xl:grid-cols-[minmax(0,1fr)_minmax(0,34rem)]">
      <div className="flex flex-col bg-surface px-5 py-6 sm:px-10">
        <Link to="/" aria-label="SmartCollab home" className="self-start">
          <Logo />
        </Link>
        <main className="mx-auto flex w-full max-w-[25rem] flex-1 flex-col justify-center py-10">
          <h1 className="text-[1.75rem] font-semibold leading-tight tracking-tight">{title}</h1>
          {description && <p className="mt-2 text-sm text-muted">{description}</p>}
          <div className="mt-7">{children}</div>
          {footer && <div className="mt-6 text-sm text-muted">{footer}</div>}
        </main>
      </div>

      <aside className="hidden flex-col justify-center border-l border-line bg-canvas px-10 lg:flex" aria-label="How a recommendation looks">
        <p className="font-display text-2xl font-semibold leading-snug tracking-tight text-ink">Every assignment comes with its reasons.</p>
        <p className="mt-3 max-w-sm text-sm text-muted">
          Each candidate is scored on four weighted factors. The manager sees the ranking and the explanation, then approves or picks someone else.
        </p>

        <figure className="panel mt-8 p-5">
          <figcaption className="flex items-baseline justify-between gap-3">
            <span className="text-sm font-semibold text-ink">Example recommendation</span>
            <span className="text-xs text-muted">Sample data</span>
          </figcaption>
          <p className="mt-3 text-[0.8125rem] text-muted">Task</p>
          <p className="text-sm font-medium text-ink">Build attendance REST API</p>
          <div className="mt-4 flex items-baseline justify-between">
            <span className="text-sm text-body">Best match: Vikram Singh</span>
            <span className="figure text-2xl">{EXAMPLE.overall.toFixed(1)}</span>
          </div>
          <div className="mt-2">
            <TallScoreBar scores={EXAMPLE} weights={WEIGHTS} />
          </div>
          <FactorLegend weights={WEIGHTS} className="mt-3" />
        </figure>
      </aside>
    </div>
  );
}
