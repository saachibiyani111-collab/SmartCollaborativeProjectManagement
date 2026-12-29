/**
 * Shared chart parts (Recharts): tooltip, axis styling and the legend used under charts.
 * Marks follow one specification: bars at most 24px thick with a 4px rounded data end, hairline
 * grid lines, text in the normal text colours (never in a series colour).
 */
import type { ReactNode } from 'react';
import { ScrollX } from './ui';

export const AXIS_TICK = { fill: 'rgb(var(--muted))', fontSize: 12 } as const;
export const GRID_STROKE = 'rgb(var(--line))';
export const AXIS_STROKE = 'rgb(var(--line-strong))';
export const BAR_SIZE = 18;

/** Colours of chart series that are not a scoring factor and not a status. */
export const SERIES = { primary: 'rgb(var(--brand))', context: 'rgb(var(--line-strong))' } as const;
export const STATUS_FILL = { ok: 'rgb(var(--ok))', warn: 'rgb(var(--warn))', danger: 'rgb(var(--danger))', critical: 'rgb(var(--critical))' } as const;

interface TooltipEntry {
  name?: string | number;
  value?: string | number;
  color?: string;
  payload?: Record<string, unknown>;
}

/** Tooltip body: the value leads, the series name follows. */
export function ChartTooltip({ active, payload, label, unit = '', describe }: { active?: boolean; payload?: TooltipEntry[]; label?: string | number; unit?: string; describe?: (row: Record<string, unknown>) => ReactNode }) {
  if (!active || !payload || payload.length === 0) return null;
  const row = payload[0]?.payload ?? {};
  return (
    <div className="rounded-control border border-line bg-surface px-3 py-2 text-xs shadow-raised">
      <p className="mb-1 font-semibold text-ink">{label}</p>
      {payload.map((entry) => (
        <p key={String(entry.name)} className="flex items-center gap-2 text-body">
          <span className="h-0.5 w-3 rounded-full" style={{ background: entry.color }} aria-hidden />
          <span className="font-semibold text-ink">
            {typeof entry.value === 'number' ? Math.round(entry.value * 10) / 10 : entry.value}
            {unit}
          </span>
          <span className="text-muted">{entry.name}</span>
        </p>
      ))}
      {describe && <div className="mt-1 text-muted">{describe(row)}</div>}
    </div>
  );
}

export function ChartLegend({ items }: { items: { label: string; color: string; shape?: 'box' | 'line' }[] }) {
  return (
    <ul className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted">
      {items.map((item) => (
        <li key={item.label} className="flex items-center gap-1.5">
          <span className={item.shape === 'line' ? 'h-0.5 w-3.5' : 'h-2.5 w-2.5 rounded-sm'} style={{ background: item.color }} aria-hidden />
          {item.label}
        </li>
      ))}
    </ul>
  );
}

/** A table with the same numbers as a chart, for people who cannot or prefer not to read the chart. */
export function DataTableToggle({ caption, children }: { caption: string; children: ReactNode }) {
  return (
    <details className="mt-3 text-[0.8125rem]">
      <summary className="cursor-pointer select-none font-medium text-brand hover:underline">Show these numbers as a table</summary>
      <ScrollX label={caption} className="mt-2 rounded-control border border-line">
        <table className="w-full border-collapse">
          <caption className="sr-only">{caption}</caption>
          {children}
        </table>
      </ScrollX>
    </details>
  );
}
