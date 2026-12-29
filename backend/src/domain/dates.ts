/**
 * Calendar-date helpers (port of util/DateUtil.java and the java.time.LocalDate calls).
 * Dates are plain ISO strings (YYYY-MM-DD) so no time zone can shift them.
 */

function toUtcMs(iso: string): number {
  const [y, m, d] = iso.split('-').map(Number);
  return Date.UTC(y, m - 1, d);
}

export function isIsoDate(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const ms = toUtcMs(value);
  return !Number.isNaN(ms) && new Date(ms).toISOString().slice(0, 10) === value;
}

/** ChronoUnit.DAYS.between(from, to). Negative when `to` is before `from`. */
export function daysBetween(fromIso: string, toIso: string): number {
  return Math.round((toUtcMs(toIso) - toUtcMs(fromIso)) / 86_400_000);
}

/** DateUtil.daysRemaining(deadline) with an explicit "today". */
export function daysRemaining(deadlineIso: string, todayIso: string): number {
  return daysBetween(todayIso, deadlineIso);
}

/** LocalDate.plusDays(n) (n may be negative). */
export function addDays(iso: string, days: number): string {
  return new Date(toUtcMs(iso) + days * 86_400_000).toISOString().slice(0, 10);
}

/** LocalDate.isAfter. ISO dates compare correctly as strings. */
export function isAfter(a: string, b: string): boolean {
  return a > b;
}

/**
 * LocalDate.now() for a given IANA time zone. The desktop app used the computer's zone;
 * a server usually runs in UTC, so the zone is configurable (APP_TIMEZONE).
 */
export function todayInTimeZone(timeZone?: string, now: Date = new Date()): string {
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: timeZone || undefined,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(now);
    const get = (type: string) => parts.find((p) => p.type === type)?.value ?? '';
    return `${get('year')}-${get('month')}-${get('day')}`;
  } catch {
    return now.toISOString().slice(0, 10);
  }
}
