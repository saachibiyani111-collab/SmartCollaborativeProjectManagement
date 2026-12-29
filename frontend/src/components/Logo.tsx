import clsx from 'clsx';

/** The mark is the product's idea in miniature: three ranked bars. */
export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={clsx('shrink-0', className ?? 'h-7 w-7')} aria-hidden>
      <rect width="32" height="32" rx="8" className="fill-ink dark:fill-brand-soft" />
      <rect x="6" y="9" width="20" height="4" rx="2" fill="#7C96FF" />
      <rect x="6" y="15" width="13" height="4" rx="2" fill="#AA91FA" />
      <rect x="6" y="21" width="8" height="4" rx="2" fill="#40C4D6" />
    </svg>
  );
}

export function Logo({ className }: { className?: string }) {
  return (
    <span className={clsx('inline-flex items-center gap-2.5', className)}>
      <LogoMark />
      <span className="font-display text-[1.0625rem] font-semibold tracking-tight text-ink">SmartCollab</span>
    </span>
  );
}
