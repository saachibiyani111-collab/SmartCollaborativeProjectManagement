import clsx from 'clsx';
import { useEffect, useRef, useState, type ReactNode } from 'react';

/**
 * Popover anchored to a trigger. Closes on outside click, Escape, or when an item is chosen.
 */
export function Popover({ trigger, children, align = 'end', width = 'w-56', label }: { trigger: (props: { open: boolean; toggle: () => void }) => ReactNode; children: (close: () => void) => ReactNode; align?: 'start' | 'end'; width?: string; label?: string }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  return (
    <div ref={ref} className="relative">
      {trigger({ open, toggle: () => setOpen((v) => !v) })}
      {open && (
        <div
          role="menu"
          aria-label={label}
          className={clsx('absolute z-40 mt-2 max-w-[calc(100vw-2rem)] animate-pop-in rounded-card border border-line bg-surface p-1 shadow-overlay', width, align === 'end' ? 'right-0' : 'left-0')}
        >
          {children(() => setOpen(false))}
        </div>
      )}
    </div>
  );
}

export function MenuItem({ children, onClick, icon, danger, disabled }: { children: ReactNode; onClick?: () => void; icon?: ReactNode; danger?: boolean; disabled?: boolean }) {
  return (
    <button
      type="button"
      role="menuitem"
      disabled={disabled}
      onClick={onClick}
      className={clsx('flex w-full items-center gap-2.5 rounded-[0.375rem] px-2.5 py-2 text-left text-sm transition-colors disabled:opacity-50', danger ? 'text-danger hover:bg-danger-soft' : 'text-body hover:bg-ink/5 hover:text-ink')}
    >
      {icon && <span className="shrink-0 text-muted">{icon}</span>}
      <span className="min-w-0 flex-1 truncate">{children}</span>
    </button>
  );
}
