import { describe, expect, it } from 'vitest';
import { addDaysIso, dueLabel, fileSize, formatDate, initials, plural, timeAgo } from './format';

describe('format helpers', () => {
  it('formats calendar dates without shifting them by the time zone', () => {
    expect(formatDate('2026-11-25')).toBe('25 Nov 2026');
    expect(formatDate('2026-01-01', true)).toBe('1 Jan');
    expect(formatDate(null)).toBe('');
  });

  it('describes how far away a deadline is', () => {
    expect(dueLabel(5)).toBe('5 days left');
    expect(dueLabel(1)).toBe('Due tomorrow');
    expect(dueLabel(0)).toBe('Due today');
    expect(dueLabel(-1)).toBe('Overdue by 1 day');
    expect(dueLabel(-4)).toBe('Overdue by 4 days');
    expect(dueLabel(-4, true)).toBe('Completed');
  });

  it('formats file sizes', () => {
    expect(fileSize(512)).toBe('512 B');
    expect(fileSize(2048)).toBe('2.0 KB');
    expect(fileSize(350 * 1024)).toBe('350 KB');
    expect(fileSize(5 * 1024 * 1024)).toBe('5.0 MB');
  });

  it('builds initials from the first and last name', () => {
    expect(initials('Priya Sharma')).toBe('PS');
    expect(initials('Vikram')).toBe('V');
    expect(initials('  Anna Maria  Lopez ')).toBe('AL');
    expect(initials('')).toBe('?');
  });

  it('describes elapsed time', () => {
    const ago = (ms: number) => new Date(Date.now() - ms).toISOString();
    expect(timeAgo(ago(5_000))).toBe('just now');
    expect(timeAgo(ago(5 * 60_000))).toBe('5 min ago');
    expect(timeAgo(ago(3 * 3_600_000))).toBe('3 h ago');
    expect(timeAgo(ago(30 * 3_600_000))).toBe('yesterday');
    expect(timeAgo(null)).toBe('');
  });

  it('adds days to a calendar date and pluralises', () => {
    expect(addDaysIso('2026-12-30', 3)).toBe('2027-01-02');
    expect(plural(1, 'task')).toBe('1 task');
    expect(plural(0, 'task')).toBe('0 tasks');
  });
});
