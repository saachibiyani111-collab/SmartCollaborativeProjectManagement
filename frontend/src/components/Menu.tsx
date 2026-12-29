import clsx from 'clsx';
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';

/**
 * What a popover is for assistive technology:
 *   menu    only a list of actions (every child is a MenuItem, optionally in a MenuGroup)
 *   dialog  anything else: text, a heading, other controls next to the actions
 */
type PopoverRole = 'menu' | 'dialog';
const PopoverRoleContext = createContext<PopoverRole>('menu');

/**
 * Popover anchored to a trigger. Closes on outside click, Escape, or when an item is chosen.
 * The trigger should announce the same kind of popup: aria-haspopup="menu" or "dialog".
 */
export function Popover({
  trigger,
  children,
  align = 'end',
  width = 'w-56',
  label,
  role = 'menu',
}: {
  trigger: (props: { open: boolean; toggle: () => void }) => ReactNode;
  children: (close: () => void) => ReactNode;
  align?: 'start' | 'end';
  width?: string;
  label?: string;
  role?: PopoverRole;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      // Focus that was inside the popover goes back to the button that opened it, not to nowhere.
      const inside = ref.current?.contains(document.activeElement) ?? false;
      setOpen(false);
      if (inside) ref.current?.querySelector<HTMLElement>('button, [href], [tabindex]')?.focus();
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
          role={role}
          aria-label={label}
          className={clsx('absolute z-40 mt-2 max-w-[calc(100vw-2rem)] animate-pop-in rounded-card border border-line bg-surface p-1 shadow-overlay', width, align === 'end' ? 'right-0' : 'left-0')}
        >
          <PopoverRoleContext.Provider value={role}>{children(() => setOpen(false))}</PopoverRoleContext.Provider>
        </div>
      )}
    </div>
  );
}

/** A titled set of menu items. The title is announced as the name of the group. */
export function MenuGroup({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div role="group" aria-label={title}>
      <p className="px-2.5 pb-1 pt-1.5 text-xs font-medium text-muted" aria-hidden>
        {title}
      </p>
      {children}
    </div>
  );
}

/** One action. A menu item inside a menu, a normal button inside a dialog popover. */
export function MenuItem({ children, onClick, icon, danger, disabled }: { children: ReactNode; onClick?: () => void; icon?: ReactNode; danger?: boolean; disabled?: boolean }) {
  const inMenu = useContext(PopoverRoleContext) === 'menu';
  return (
    <button
      type="button"
      role={inMenu ? 'menuitem' : undefined}
      disabled={disabled}
      onClick={onClick}
      className={clsx('flex w-full items-center gap-2.5 rounded-[0.375rem] px-2.5 py-2 text-left text-sm transition-colors disabled:opacity-50', danger ? 'text-danger hover:bg-danger-soft' : 'text-body hover:bg-ink/5 hover:text-ink')}
    >
      {icon && <span className="shrink-0 text-muted">{icon}</span>}
      <span className="min-w-0 flex-1 truncate">{children}</span>
    </button>
  );
}
