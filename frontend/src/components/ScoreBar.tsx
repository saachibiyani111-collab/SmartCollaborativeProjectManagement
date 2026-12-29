/**
 * The scoring formula, drawn.
 *
 *   overall = skill x Ws + workload suitability x Ww + availability x Wa + deadline fit x Wd (+ handoff bonus)
 *
 * Each factor always has the same colour and the same position. A segment's width is what that
 * factor contributes to the overall score (its 0-100 score multiplied by its weight); the hatched
 * part is the handoff bonus and the grey track is the room left up to 100.
 *
 * Two forms: a thin bar that sits beside its figures (tables, lists) and a tall bar that prints
 * each contribution on its block (the recommended candidate).
 */
import clsx from 'clsx';
import { useEffect, useRef, useState } from 'react';
import type { Weights } from '@/types';

export const FACTORS = [
  { key: 'skill', label: 'Skill', long: 'Skill compatibility', bar: 'bg-factor-skill', onFill: 'text-white', help: "How well the member's skill levels meet the levels the task needs." },
  { key: 'workload', label: 'Workload', long: 'Workload suitability', bar: 'bg-factor-workload', onFill: 'text-[#0b1220]', help: "100 minus the member's effective workload. Above 80% load a further 25 points are removed." },
  { key: 'availability', label: 'Availability', long: 'Availability', bar: 'bg-factor-availability', onFill: 'text-[#0b1220]', help: '0 when the member is unavailable; otherwise 100, 90, 75, 50 or 20 depending on the number of open tasks.' },
  { key: 'deadline', label: 'Deadline', long: 'Deadline suitability', bar: 'bg-factor-deadline', onFill: 'text-white', help: "95, 80, 60 or 35 depending on the days left after the estimated working days and on the member's current load; 30 when the task is already overdue." },
] as const;

export type FactorKey = (typeof FACTORS)[number]['key'];

export interface FactorScores {
  skill: number;
  workload: number;
  availability: number;
  deadline: number;
  handoff: number;
  overall: number;
}

export function contributions(scores: FactorScores, weights: Weights): Record<FactorKey, number> {
  return {
    skill: scores.skill * weights.skill,
    workload: scores.workload * weights.workload,
    availability: scores.availability * weights.availability,
    deadline: scores.deadline * weights.deadline,
  };
}

function describe(scores: FactorScores, weights: Weights): string {
  const parts = contributions(scores, weights);
  const list = FACTORS.map((f) => `${f.label} ${parts[f.key].toFixed(1)}`).join(', ');
  return `Score ${scores.overall.toFixed(1)} of 100. ${list}${scores.handoff > 0 ? `, handoff bonus ${scores.handoff.toFixed(1)}` : ''}.`;
}

const segmentTitle = (f: (typeof FACTORS)[number], scores: FactorScores, weights: Weights, part: number) =>
  `${f.long}: ${scores[f.key].toFixed(1)} x ${(weights[f.key] * 100).toFixed(0)}% = ${part.toFixed(1)} points`;

/** Thin bar (8px, or 4px in dense rows). The figures are printed beside it by the caller. */
export function ScoreBar({ scores, weights, dense = false, animate = false }: { scores: FactorScores; weights: Weights; dense?: boolean; animate?: boolean }) {
  const parts = contributions(scores, weights);
  const base = parts.skill + parts.workload + parts.availability + parts.deadline;
  const bonus = Math.max(0, Math.min(scores.handoff, 100 - base));
  return (
    <div className={clsx('flex w-full gap-[2px] overflow-hidden rounded-full', dense ? 'h-1' : 'h-2')} role="img" aria-label={describe(scores, weights)}>
      {FACTORS.map((f, i) =>
        parts[f.key] > 0 ? (
          <div
            key={f.key}
            className={clsx('h-full origin-left transition-[width] duration-300', f.bar, animate && 'animate-grow')}
            style={{ width: `${parts[f.key]}%`, animationDelay: animate ? `${i * 110}ms` : undefined }}
            title={segmentTitle(f, scores, weights, parts[f.key])}
          />
        ) : null,
      )}
      {bonus > 0 && <div className={clsx('hatch h-full origin-left', animate && 'animate-grow')} style={{ width: `${bonus}%`, animationDelay: animate ? '440ms' : undefined }} title={`Handoff bonus: +${scores.handoff.toFixed(1)} points`} />}
      <div className="h-full min-w-0 flex-1 bg-ink/10" />
    </div>
  );
}

function useWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    setWidth(el.getBoundingClientRect().width);
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver((entries) => setWidth(entries[0].contentRect.width));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  return [ref, width] as const;
}

/** Tall bar (28px): every block prints its contribution when the number fits; the legend names the blocks. */
export function TallScoreBar({ scores, weights, animate = false }: { scores: FactorScores; weights: Weights; animate?: boolean }) {
  const parts = contributions(scores, weights);
  const base = parts.skill + parts.workload + parts.availability + parts.deadline;
  const bonus = Math.max(0, Math.min(scores.handoff, 100 - base));
  const [ref, width] = useWidth<HTMLDivElement>();
  const fits = (share: number, text: string) => width > 0 && (width * share) / 100 >= text.length * 7.2 + 14;

  return (
    <div ref={ref} className="flex h-7 w-full gap-[2px]" role="img" aria-label={describe(scores, weights)}>
      {FACTORS.map((f, i) => {
        const part = parts[f.key];
        if (part <= 0) return null;
        const text = part.toFixed(1);
        return (
          <div
            key={f.key}
            className={clsx('flex h-full origin-left items-center rounded px-1.5 text-xs font-semibold transition-[width] duration-300', f.bar, f.onFill, animate && 'animate-grow')}
            style={{ width: `${part}%`, animationDelay: animate ? `${i * 110}ms` : undefined }}
            title={segmentTitle(f, scores, weights, part)}
          >
            {fits(part, text) ? text : null}
          </div>
        );
      })}
      {bonus > 0 && (
        <div className={clsx('hatch flex h-full origin-left items-center rounded px-1 text-xs font-semibold text-ink', animate && 'animate-grow')} style={{ width: `${bonus}%`, animationDelay: animate ? '440ms' : undefined }} title={`Handoff bonus: +${scores.handoff.toFixed(1)} points`}>
          {fits(bonus, `+${scores.handoff.toFixed(1)}`) ? `+${scores.handoff.toFixed(1)}` : null}
        </div>
      )}
      <div className="h-full min-w-0 flex-1 rounded bg-ink/[0.07]" />
    </div>
  );
}

/** Names the blocks (colour is never the only way to tell the factors apart). */
export function FactorLegend({ weights, className, showBonus = true }: { weights: Weights; className?: string; showBonus?: boolean }) {
  return (
    <ul className={clsx('flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted', className)}>
      {FACTORS.map((f) => (
        <li key={f.key} className="flex items-center gap-1.5">
          <span className={clsx('h-2 w-2 rounded-sm', f.bar)} aria-hidden />
          {f.label} <span className="text-body">{(weights[f.key] * 100).toFixed(0)}%</span>
        </li>
      ))}
      {showBonus && (
        <li className="flex items-center gap-1.5">
          <span className="hatch h-2 w-3 rounded-sm" aria-hidden />
          Handoff bonus
        </li>
      )}
    </ul>
  );
}

/** overall = sum of (factor score x weight) + handoff bonus, capped at 100 (same arithmetic as the server). */
export function overallOf(scores: Omit<FactorScores, 'overall'>, weights: Weights): number {
  const base = scores.skill * weights.skill + scores.workload * weights.workload + scores.availability * weights.availability + scores.deadline * weights.deadline;
  return Math.min(100, base + scores.handoff);
}
