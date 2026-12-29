import clsx from 'clsx';
import { Columns3, Files, FlaskConical, Gauge, GitBranch, MessageSquare, Puzzle, ShieldAlert, type LucideIcon } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Logo } from '@/components/Logo';
import { FACTORS, FactorLegend, ScoreBar, TallScoreBar, overallOf } from '@/components/ScoreBar';
import { SkillChip } from '@/components/badges';
import { Avatar, SegmentedControl } from '@/components/ui';
import { useAuth } from '@/contexts/AuthContext';
import type { Weights } from '@/types';

// ---------------------------------------------------------------- the example in the hero
type Preset = 'default' | 'skills' | 'balance';

const PRESETS: Record<Preset, { label: string; weights: Weights; note: string }> = {
  default: { label: 'Default', weights: { skill: 0.4, workload: 0.25, availability: 0.2, deadline: 0.15 }, note: 'The weights every organization starts with.' },
  skills: { label: 'Skills first', weights: { skill: 0.6, workload: 0.15, availability: 0.1, deadline: 0.15 }, note: 'For specialist work, where the wrong skills cost more than a busy week.' },
  balance: { label: 'Balance workload', weights: { skill: 0.2, workload: 0.45, availability: 0.2, deadline: 0.15 }, note: 'For teams that want to spread work and avoid overload.' },
};

const SAMPLE_CANDIDATES = [
  { name: 'Vikram Singh', color: 'indigo', title: 'Backend developer', skill: 100, workload: 82, availability: 90, deadline: 95, handoff: 0 },
  { name: 'Meera Nair', color: 'teal', title: 'Full-stack developer', skill: 60, workload: 97, availability: 100, deadline: 95, handoff: 0 },
  { name: 'Aarav Mehta', color: 'amber', title: 'Java developer', skill: 88, workload: 55, availability: 75, deadline: 80, handoff: 0 },
];

function AllocationExample() {
  const [preset, setPreset] = useState<Preset>('default');
  const weights = PRESETS[preset].weights;
  const ranked = useMemo(() => SAMPLE_CANDIDATES.map((c) => ({ ...c, overall: overallOf(c, weights) })).sort((a, b) => b.overall - a.overall), [weights]);
  const best = ranked[0];

  return (
    <figure className="panel shadow-raised">
      <figcaption className="flex items-center justify-between gap-3 border-b border-line px-5 py-3.5">
        <span className="text-sm font-semibold text-ink">Who should take this task?</span>
        <span className="chip bg-ink/[0.07] text-body">Example with sample data</span>
      </figcaption>

      <div className="space-y-5 p-5">
        <div>
          <p className="text-[0.9375rem] font-semibold text-ink">Build attendance REST API</p>
          <p className="mt-1.5 flex flex-wrap items-center gap-2 text-xs text-muted">
            <SkillChip name="Java" level={4} />
            <SkillChip name="SQL" level={3} />
            <span>18 hours of work, due in 6 days</span>
          </p>
        </div>

        <div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-[0.8125rem] font-medium text-ink">Weights</p>
            <SegmentedControl<Preset> label="Weights" value={preset} onChange={setPreset} options={(Object.keys(PRESETS) as Preset[]).map((p) => ({ value: p, label: PRESETS[p].label }))} />
          </div>
          <p className="mt-1.5 text-xs text-muted">{PRESETS[preset].note}</p>
          <FactorLegend weights={weights} showBonus={false} className="mt-2.5" />
        </div>

        <div className="rounded-card border border-line bg-sunken p-4">
          <div className="flex items-center gap-3">
            <Avatar name={best.name} color={best.color} size="lg" />
            <div className="min-w-0 flex-1">
              <p className="text-xs font-medium text-muted">Recommended</p>
              <p className="truncate text-[0.9375rem] font-semibold text-ink">{best.name}</p>
            </div>
            <p className="figure text-[2rem] leading-none" aria-label={`Score ${best.overall.toFixed(1)} of 100`}>
              {best.overall.toFixed(1)}
            </p>
          </div>
          <div className="mt-3">
            <TallScoreBar scores={best} weights={weights} />
          </div>
        </div>

        <ol className="space-y-3" aria-label="Other candidates">
          {ranked.slice(1).map((c, i) => (
            <li key={c.name} className="flex items-center gap-3">
              <span className="w-4 text-center text-xs font-medium text-muted">{i + 2}</span>
              <Avatar name={c.name} color={c.color} size="sm" />
              <span className="w-28 shrink-0 truncate text-sm text-ink sm:w-32">{c.name}</span>
              <span className="min-w-0 flex-1">
                <ScoreBar scores={c} weights={weights} />
              </span>
              <span className="w-10 shrink-0 text-right text-sm font-semibold text-ink">{c.overall.toFixed(1)}</span>
            </li>
          ))}
        </ol>
      </div>
    </figure>
  );
}

// ---------------------------------------------------------------- content
const FEATURES: { icon: LucideIcon; title: string; text: string }[] = [
  { icon: Columns3, title: 'Kanban board', text: 'Drag tasks through To do, In progress, In review and Done. A task cannot move ahead of the tasks it depends on.' },
  { icon: Gauge, title: 'Workload analytics', text: 'Effective workload for each person from open tasks, remaining hours, urgency and dependency overhead.' },
  { icon: ShieldAlert, title: 'Risk monitor', text: 'Tasks likely to miss their deadline, with the reason and a recommended action.' },
  { icon: Puzzle, title: 'Skill gap analysis', text: 'Skills a project needs that nobody on the team has at a proficient level, or that only one person covers.' },
  { icon: FlaskConical, title: 'What-if simulation', text: 'See what happens if someone becomes unavailable, a task slips or the deadline moves, before you decide.' },
  { icon: MessageSquare, title: 'Team chat', text: 'Direct, group and project conversations with read receipts, typing indicators and presence.' },
  { icon: Files, title: 'Files', text: 'Attach files to projects, tasks and messages. Only people with access to the project can download them.' },
  { icon: GitBranch, title: 'GitHub', text: 'Connect a repository to a project and link commits and pull requests to tasks.' },
];

const ROLES = [
  {
    name: 'Administrator',
    points: ['Invites people and sets their roles', 'Creates workspaces and decides who belongs to each', 'Sets the four allocation weights for the organization'],
  },
  {
    name: 'Project manager',
    points: ['Creates projects, tasks and dependencies', 'Reviews recommendations and approves or overrides them', 'Watches workload, risk and skill gaps'],
  },
  {
    name: 'Team member',
    points: ['Updates progress on assigned tasks', 'Keeps skills and availability up to date', 'Talks to the team and shares files'],
  },
];

export default function LandingPage() {
  const { status } = useAuth();
  const signedIn = status === 'ready';
  useEffect(() => {
    document.title = 'SmartCollab | Project management with explainable task allocation';
  }, []);

  return (
    <div className="min-h-screen bg-canvas">
      <header className="mx-auto flex h-16 max-w-6xl items-center justify-between px-5 sm:px-8">
        <Logo />
        <nav className="flex items-center gap-2" aria-label="Account">
          {signedIn ? (
            <Link to="/dashboard" className="btn-primary">
              Open dashboard
            </Link>
          ) : (
            <>
              <Link to="/login" className="btn-ghost">
                Sign in
              </Link>
              <Link to="/register" className="btn-primary">
                Create account
              </Link>
            </>
          )}
        </nav>
      </header>

      <main>
        <section className="mx-auto grid grid-cols-1 max-w-6xl items-center gap-10 px-5 pb-16 pt-8 sm:px-8 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] lg:gap-14 lg:pb-24 lg:pt-14">
          <div>
            <h1 className="text-[clamp(2.25rem,5vw,3.5rem)] font-semibold leading-[1.05] tracking-[-0.02em]">The right person for every task, with the reasons shown.</h1>
            <p className="mt-5 max-w-[34rem] text-base leading-relaxed text-body">
              SmartCollab is project management with an allocation engine. It scores each team member on skills, workload, availability and deadline fit. A manager sees the ranking and the explanation, then approves the assignment.
            </p>
            <div className="mt-7 flex flex-wrap gap-3">
              {signedIn ? (
                <Link to="/dashboard" className="btn-primary h-11 px-5 text-[0.9375rem]">
                  Open dashboard
                </Link>
              ) : (
                <>
                  <Link to="/register" className="btn-primary h-11 px-5 text-[0.9375rem]">
                    Create your organization
                  </Link>
                  <Link to="/login" className="btn-secondary h-11 px-5 text-[0.9375rem]">
                    Sign in
                  </Link>
                </>
              )}
            </div>
            <p className="mt-5 text-[0.8125rem] text-muted">Runs in the browser. Nothing to install for your team.</p>
          </div>
          <AllocationExample />
        </section>

        <section className="border-y border-line bg-surface" aria-labelledby="how-heading">
          <div className="mx-auto grid grid-cols-1 max-w-6xl gap-10 px-5 py-16 sm:px-8 lg:grid-cols-[minmax(0,4fr)_minmax(0,7fr)] lg:gap-16 lg:py-20">
            <div>
              <h2 id="how-heading" className="text-[1.75rem] font-semibold leading-tight tracking-tight">
                How a recommendation is made
              </h2>
              <p className="mt-3 max-w-md text-sm leading-relaxed text-body">Every candidate gets four scores from 0 to 100. Each score is multiplied by its weight and the results are added up. The person with the highest total is recommended.</p>
              <p className="mt-5 rounded-card border border-line bg-sunken px-4 py-3 text-[0.8125rem] leading-relaxed text-body">
                Overall = skill × 40% + workload × 25% + availability × 20% + deadline × 15% + handoff bonus
              </p>
              <p className="mt-3 text-xs text-muted">The percentages are the defaults. An administrator can change them; they always add up to 100.</p>
            </div>

            <dl className="divide-y divide-line">
              {FACTORS.map((f) => (
                <div key={f.key} className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 py-4 first:pt-0">
                  <dt className="col-span-2 flex items-center gap-2.5 text-[0.9375rem] font-semibold text-ink">
                    <span className={clsx('h-3 w-3 rounded-sm', f.bar)} aria-hidden />
                    {f.long}
                  </dt>
                  <dd className="col-span-2 mt-1 pl-[1.375rem] text-sm leading-relaxed text-body">{f.help}</dd>
                </div>
              ))}
              <div className="py-4">
                <dt className="flex items-center gap-2.5 text-[0.9375rem] font-semibold text-ink">
                  <span className="hatch h-3 w-3 rounded-sm" aria-hidden />
                  Handoff bonus
                </dt>
                <dd className="mt-1 pl-[1.375rem] text-sm leading-relaxed text-body">Up to 10 extra points when the task follows another task: 8 if the same person did the earlier task, otherwise up to 5 based on how often the two people have handed work over on time.</dd>
              </div>
              <div className="py-4 last:pb-0">
                <dt className="text-[0.9375rem] font-semibold text-ink">A manager decides</dt>
                <dd className="mt-1 text-sm leading-relaxed text-body">Nothing is assigned automatically. The manager approves the recommendation, picks another candidate or rejects it, and every decision is kept with its scores.</dd>
              </div>
            </dl>
          </div>
        </section>

        <section className="mx-auto max-w-6xl px-5 py-16 sm:px-8 lg:py-20" aria-labelledby="features-heading">
          <h2 id="features-heading" className="text-[1.75rem] font-semibold leading-tight tracking-tight">
            Everything around the assignment
          </h2>
          <p className="mt-2 max-w-xl text-sm text-body">Planning, tracking and talking happen in the same place, so the engine always works on current data.</p>
          <ul className="mt-9 grid grid-cols-1 gap-x-10 gap-y-8 sm:grid-cols-2 lg:grid-cols-4">
            {FEATURES.map((feature) => (
              <li key={feature.title}>
                <feature.icon className="h-5 w-5 text-brand" aria-hidden />
                <h3 className="mt-3 font-sans text-[0.9375rem] font-semibold">{feature.title}</h3>
                <p className="mt-1 text-sm leading-relaxed text-muted">{feature.text}</p>
              </li>
            ))}
          </ul>
        </section>

        <section className="border-t border-line bg-surface" aria-labelledby="roles-heading">
          <div className="mx-auto max-w-6xl px-5 py-16 sm:px-8 lg:py-20">
            <h2 id="roles-heading" className="text-[1.75rem] font-semibold leading-tight tracking-tight">
              Three roles, each with its own dashboard
            </h2>
            <div className="mt-9 grid grid-cols-1 gap-8 md:grid-cols-3">
              {ROLES.map((role) => (
                <div key={role.name} className="border-t-2 border-ink pt-4">
                  <h3 className="font-sans text-base font-semibold">{role.name}</h3>
                  <ul className="mt-3 space-y-2 text-sm text-body">
                    {role.points.map((point) => (
                      <li key={point} className="flex gap-2.5">
                        <span className="mt-2 h-1 w-1 shrink-0 rounded-full bg-muted" aria-hidden />
                        {point}
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>

            <div className="mt-14 flex flex-wrap items-center justify-between gap-5 rounded-panel border border-line bg-canvas px-6 py-6">
              <div>
                <p className="font-display text-xl font-semibold tracking-tight text-ink">Set up your organization in a minute.</p>
                <p className="mt-1 text-sm text-muted">Create an account, name your organization and invite your team.</p>
              </div>
              <Link to={signedIn ? '/dashboard' : '/register'} className="btn-primary h-11 px-5 text-[0.9375rem]">
                {signedIn ? 'Open dashboard' : 'Create account'}
              </Link>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-line">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-5 py-6 text-[0.8125rem] text-muted sm:px-8">
          <span>Smart Collaborative Project Management and Task Allocation System</span>
          <span className="flex gap-4">
            <Link to="/login" className="hover:text-ink hover:underline">
              Sign in
            </Link>
            <Link to="/register" className="hover:text-ink hover:underline">
              Create account
            </Link>
          </span>
        </div>
      </footer>
    </div>
  );
}
