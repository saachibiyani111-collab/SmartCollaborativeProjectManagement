import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { Weights } from '@/types';
import { FactorLegend, ScoreBar, contributions, overallOf } from './ScoreBar';

const weights: Weights = { skill: 0.4, workload: 0.25, availability: 0.2, deadline: 0.15 };

describe('ScoreBar', () => {
  it('uses the allocation formula: each factor score times its weight', () => {
    const scores = { skill: 100, workload: 82, availability: 90, deadline: 95, handoff: 0, overall: 0 };
    expect(contributions(scores, weights)).toEqual({ skill: 40, workload: 20.5, availability: 18, deadline: 14.25 });
    expect(overallOf(scores, weights)).toBeCloseTo(92.75, 10);
  });

  it('adds the handoff bonus and never exceeds 100', () => {
    expect(overallOf({ skill: 100, workload: 100, availability: 100, deadline: 100, handoff: 8 }, weights)).toBe(100);
    expect(overallOf({ skill: 50, workload: 50, availability: 50, deadline: 50, handoff: 4 }, weights)).toBeCloseTo(54, 10);
  });

  it('describes the score for screen readers and draws no block for a factor at zero', () => {
    const scores = { skill: 80, workload: 60, availability: 0, deadline: 60, handoff: 2.5, overall: 58.5 };
    const { container } = render(<ScoreBar scores={scores} weights={weights} />);
    const bar = screen.getByRole('img');
    expect(bar).toHaveAccessibleName('Score 58.5 of 100. Skill 32.0, Workload 15.0, Availability 0.0, Deadline 9.0, handoff bonus 2.5.');
    expect(container.querySelector('.bg-factor-availability')).toBeNull();
    expect(container.querySelector('.bg-factor-skill')).toHaveStyle({ width: '32%' });
    expect(container.querySelector('.hatch')).toHaveStyle({ width: '2.5%' });
  });

  it('names every factor with its weight in the legend', () => {
    render(<FactorLegend weights={weights} />);
    for (const text of ['Skill', 'Workload', 'Availability', 'Deadline', 'Handoff bonus', '40%', '25%', '20%', '15%']) {
      expect(screen.getByText(text)).toBeInTheDocument();
    }
  });
});
