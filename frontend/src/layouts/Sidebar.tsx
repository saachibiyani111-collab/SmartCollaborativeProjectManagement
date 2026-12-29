import clsx from 'clsx';
import {
  Columns3,
  FileText,
  Files,
  FlaskConical,
  FolderKanban,
  Gauge,
  GitBranch,
  LayoutDashboard,
  ListChecks,
  MessageSquare,
  Puzzle,
  Settings,
  ShieldAlert,
  UserCheck,
  Users,
  X,
  type LucideIcon,
} from 'lucide-react';
import { NavLink } from 'react-router-dom';
import { Logo } from '@/components/Logo';
import { useAuth } from '@/contexts/AuthContext';
import { useRealtime } from '@/contexts/RealtimeContext';
import { useConversations } from '@/hooks/queries';

interface NavItem {
  to: string;
  label: string;
  icon: LucideIcon;
  /** Shown to administrators and project managers only. */
  managers?: boolean;
  badge?: number;
}

function NavRow({ item, onNavigate }: { item: NavItem; onNavigate?: () => void }) {
  const Icon = item.icon;
  return (
    <NavLink
      to={item.to}
      onClick={onNavigate}
      className={({ isActive }) =>
        clsx(
          'group flex h-9 items-center gap-3 rounded-control px-2.5 text-sm font-medium transition-colors',
          isActive ? 'bg-brand-soft text-brand' : 'text-body hover:bg-ink/5 hover:text-ink',
        )
      }
    >
      <Icon className="h-[1.125rem] w-[1.125rem] shrink-0" aria-hidden />
      <span className="min-w-0 flex-1 truncate">{item.label}</span>
      {item.badge ? (
        <span className="rounded-full bg-brand px-1.5 text-2xs font-semibold leading-5 text-white dark:text-canvas" aria-label={`${item.badge} unread`}>
          {item.badge > 99 ? '99+' : item.badge}
        </span>
      ) : null}
    </NavLink>
  );
}

export function Sidebar({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { isManager } = useAuth();
  const { connected } = useRealtime();
  const conversations = useConversations();
  const unreadMessages = (conversations.data ?? []).reduce((sum, c) => sum + c.unreadCount, 0);

  const groups: { title: string; items: NavItem[] }[] = [
    {
      title: 'Work',
      items: [
        { to: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
        { to: '/my-tasks', label: 'My tasks', icon: ListChecks },
        { to: '/projects', label: 'Projects', icon: FolderKanban },
        { to: '/board', label: 'Kanban board', icon: Columns3 },
      ],
    },
    {
      title: 'Insights',
      items: [
        { to: '/allocation', label: 'Smart allocation', icon: UserCheck, managers: true },
        { to: '/workload', label: 'Workload analytics', icon: Gauge },
        { to: '/risk', label: 'Risk monitor', icon: ShieldAlert, managers: true },
        { to: '/skill-gap', label: 'Skill gap analysis', icon: Puzzle, managers: true },
        { to: '/what-if', label: 'What-if simulation', icon: FlaskConical, managers: true },
        { to: '/reports', label: 'Reports', icon: FileText, managers: true },
      ],
    },
    {
      title: 'Collaborate',
      items: [
        { to: '/team', label: 'Team', icon: Users },
        { to: '/messages', label: 'Messages', icon: MessageSquare, badge: unreadMessages },
        { to: '/files', label: 'Files', icon: Files },
        { to: '/github', label: 'GitHub', icon: GitBranch },
      ],
    },
  ];

  return (
    <>
      {/* Backdrop for the mobile drawer */}
      <div className={clsx('fixed inset-0 z-40 bg-ink/40 transition-opacity lg:hidden', open ? 'opacity-100' : 'pointer-events-none opacity-0')} onClick={onClose} aria-hidden />
      <aside
        className={clsx(
          'fixed inset-y-0 left-0 z-40 flex w-[15.5rem] flex-col border-r border-line bg-surface transition-[transform,visibility] duration-200 lg:visible lg:translate-x-0 print:hidden',
          // A closed drawer is also taken out of the tab order and away from screen readers.
          open ? 'visible translate-x-0 shadow-overlay' : 'invisible -translate-x-full',
        )}
        aria-label="Sidebar"
      >
        <div className="flex h-14 shrink-0 items-center justify-between px-4">
          <NavLink to="/dashboard" onClick={onClose} aria-label="SmartCollab, go to dashboard">
            <Logo />
          </NavLink>
          <button type="button" className="btn-icon lg:hidden" onClick={onClose} aria-label="Close navigation">
            <X className="h-4 w-4" />
          </button>
        </div>

        <nav aria-label="Main navigation" className="min-h-0 flex-1 space-y-5 overflow-y-auto px-3 pb-4 pt-2">
          {groups.map((group) => {
            const items = group.items.filter((i) => !i.managers || isManager);
            if (items.length === 0) return null;
            return (
              <div key={group.title}>
                <p className="mb-1 px-2.5 text-xs font-medium text-muted">{group.title}</p>
                <div className="space-y-0.5">
                  {items.map((item) => (
                    <NavRow key={item.to} item={item} onNavigate={onClose} />
                  ))}
                </div>
              </div>
            );
          })}
        </nav>

        <div className="shrink-0 space-y-2 border-t border-line p-3">
          <NavRow item={{ to: '/settings', label: 'Settings', icon: Settings }} onNavigate={onClose} />
          <p className="flex items-center gap-2 px-2.5 text-xs text-muted" role="status">
            <span className={clsx('h-1.5 w-1.5 rounded-full', connected ? 'bg-ok' : 'bg-warn')} aria-hidden />
            {connected ? 'Live updates on' : 'Reconnecting'}
          </p>
        </div>
      </aside>
    </>
  );
}
