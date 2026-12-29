import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import clsx from 'clsx';
import { Bell, Building2, Check, CheckCheck, ChevronsUpDown, FolderKanban, ListChecks, LogOut, Mail, Menu, Moon, Plus, Search, Settings, Sun, User } from 'lucide-react';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { MenuGroup, MenuItem, Popover } from '@/components/Menu';
import { Modal } from '@/components/Modal';
import { RoleBadge } from '@/components/badges';
import { Avatar, Breadcrumb, SegmentedControl, Spinner } from '@/components/ui';
import { useOrg } from '@/contexts/AuthContext';
import { useCrumbs } from '@/contexts/CrumbsContext';
import { useTheme, type ThemeChoice } from '@/contexts/ThemeContext';
import { useToast } from '@/contexts/ToastContext';
import { useDebounce } from '@/hooks/useDebounce';
import { useUnreadNotifications, useWorkspaces } from '@/hooks/queries';
import { api, errorMessage } from '@/services/api';
import type { AppNotification, OrgRole, ProjectStatus, TaskStatus } from '@/types';
import { PROJECT_STATUS_LABEL, ROLE_LABEL, STATUS_LABEL, initials, timeAgo } from '@/utils/format';

// ---------------------------------------------------------------- workspace switcher
function WorkspaceSwitcher() {
  const { org, organizations, workspaceId, setWorkspaceId, switchOrg, isAdmin } = useOrg();
  const workspaces = useWorkspaces();
  const navigate = useNavigate();
  const current = workspaces.data?.find((w) => w.id === workspaceId);

  // A stored workspace that no longer exists (deleted, or access removed) falls back to "all".
  useEffect(() => {
    if (workspaceId && workspaces.data && !workspaces.data.some((w) => w.id === workspaceId)) setWorkspaceId(null);
  }, [workspaceId, workspaces.data, setWorkspaceId]);

  return (
    <Popover
      align="start"
      width="w-72"
      label="Workspace"
      trigger={({ open, toggle }) => (
        <button
          type="button"
          onClick={toggle}
          aria-haspopup="menu"
          aria-expanded={open}
          className="flex h-9 max-w-[11rem] items-center gap-2 rounded-control border border-line-strong bg-surface px-2.5 text-left transition-colors hover:bg-sunken sm:max-w-[15rem]"
        >
          <Building2 className="h-4 w-4 shrink-0 text-muted" aria-hidden />
          <span className="min-w-0 flex-1 truncate text-sm font-medium text-ink">{current ? current.name : org.name}</span>
          <ChevronsUpDown className="h-3.5 w-3.5 shrink-0 text-muted" aria-hidden />
        </button>
      )}
    >
      {(close) => (
        <div>
          <MenuGroup title={`Workspaces in ${org.name}`}>
            <MenuItem
              icon={workspaceId === null ? <Check className="h-4 w-4 text-brand" /> : <span className="block h-4 w-4" />}
              onClick={() => {
                setWorkspaceId(null);
                close();
              }}
            >
              All workspaces
            </MenuItem>
            {workspaces.isLoading && (
              <div className="px-2.5 py-2">
                <Spinner className="h-4 w-4" />
              </div>
            )}
            {(workspaces.data ?? []).map((w) => (
              <MenuItem
                key={w.id}
                icon={workspaceId === w.id ? <Check className="h-4 w-4 text-brand" /> : <span className="block h-4 w-4" />}
                onClick={() => {
                  setWorkspaceId(w.id);
                  close();
                }}
              >
                {w.name}
                <span className="ml-2 text-xs text-muted">{w.projectCount === 1 ? '1 project' : `${w.projectCount} projects`}</span>
              </MenuItem>
            ))}
            {isAdmin && (
              <MenuItem
                icon={<Settings className="h-4 w-4" />}
                onClick={() => {
                  close();
                  navigate('/settings/workspaces');
                }}
              >
                Manage workspaces
              </MenuItem>
            )}
          </MenuGroup>

          <div className="my-1 border-t border-line" />
          <MenuGroup title="Organizations">
            {organizations.map((o) => (
              <MenuItem
                key={o.id}
                icon={o.id === org.id ? <Check className="h-4 w-4 text-brand" /> : <span className="block h-4 w-4" />}
                onClick={() => {
                  close();
                  if (o.id !== org.id) {
                    switchOrg(o.id);
                    navigate('/dashboard');
                  }
                }}
              >
                {o.name}
                <span className="ml-2 text-xs text-muted">{ROLE_LABEL[o.role]}</span>
              </MenuItem>
            ))}
            <MenuItem
              icon={<Plus className="h-4 w-4" />}
              onClick={() => {
                close();
                navigate('/onboarding?new=1');
              }}
            >
              Create organization
            </MenuItem>
          </MenuGroup>
        </div>
      )}
    </Popover>
  );
}

// ---------------------------------------------------------------- global search
interface SearchResults {
  projects: { id: number; name: string; status: ProjectStatus }[];
  tasks: { id: number; title: string; projectId: number; projectName: string; status: TaskStatus }[];
  people: { id: number; fullName: string; role: OrgRole; avatarColor: string | null }[];
}

interface SearchOption {
  key: string;
  group: string;
  title: string;
  meta: string;
  to: string;
  icon: 'project' | 'task' | 'person';
  color?: string | null;
}

function SearchBox({ autoFocus, onDone }: { autoFocus?: boolean; onDone?: () => void }) {
  const { orgId, base } = useOrg();
  const navigate = useNavigate();
  const listId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const term = useDebounce(query.trim(), 220);

  const search = useQuery({
    queryKey: ['org', orgId, 'search', term],
    queryFn: () => api.get<SearchResults>(`${base}/search`, { q: term }),
    enabled: term.length >= 2,
    staleTime: 10_000,
  });

  const options = useMemo<SearchOption[]>(() => {
    const r = search.data;
    if (!r) return [];
    return [
      ...r.projects.map((p) => ({ key: `p${p.id}`, group: 'Projects', title: p.name, meta: PROJECT_STATUS_LABEL[p.status], to: `/projects/${p.id}`, icon: 'project' as const })),
      ...r.tasks.map((t) => ({ key: `t${t.id}`, group: 'Tasks', title: t.title, meta: `${t.projectName}, ${STATUS_LABEL[t.status].toLowerCase()}`, to: `/tasks/${t.id}`, icon: 'task' as const })),
      ...r.people.map((p) => ({ key: `u${p.id}`, group: 'People', title: p.fullName, meta: ROLE_LABEL[p.role], to: `/team/${p.id}`, icon: 'person' as const, color: p.avatarColor })),
    ];
  }, [search.data]);

  useEffect(() => setActive(0), [term]);

  // "/" or Ctrl/Cmd+K jumps to the search field from anywhere.
  useEffect(() => {
    if (autoFocus) return;
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const typing = target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT' || target.isContentEditable);
      if ((e.key === 'k' && (e.ctrlKey || e.metaKey)) || (e.key === '/' && !typing)) {
        e.preventDefault();
        inputRef.current?.focus();
        inputRef.current?.select();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [autoFocus]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (boxRef.current && !boxRef.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [open]);

  const go = (option: SearchOption) => {
    setOpen(false);
    setQuery('');
    inputRef.current?.blur();
    navigate(option.to);
    onDone?.();
  };

  const showPanel = open && term.length >= 2;
  let lastGroup = '';

  return (
    <div ref={boxRef} className="relative w-full">
      <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" aria-hidden />
      <input
        ref={inputRef}
        type="search"
        role="combobox"
        aria-expanded={showPanel}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-label="Search projects, tasks and people"
        placeholder="Search projects, tasks, people"
        autoFocus={autoFocus}
        autoComplete="off"
        className="input pl-9"
        value={query}
        onChange={(e) => {
          setQuery(e.target.value);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown') {
            e.preventDefault();
            setActive((i) => Math.min(options.length - 1, i + 1));
          } else if (e.key === 'ArrowUp') {
            e.preventDefault();
            setActive((i) => Math.max(0, i - 1));
          } else if (e.key === 'Enter' && options[active]) {
            e.preventDefault();
            go(options[active]);
          } else if (e.key === 'Escape') {
            setOpen(false);
          }
        }}
      />
      {showPanel && (
        <div id={listId} role="listbox" aria-label="Search results" className="absolute inset-x-0 top-full z-40 mt-2 max-h-[min(26rem,70vh)] overflow-y-auto rounded-card border border-line bg-surface p-1 shadow-overlay">
          {search.isLoading && (
            <div className="flex items-center gap-2 px-3 py-3 text-sm text-muted">
              <Spinner className="h-4 w-4" /> Searching…
            </div>
          )}
          {search.isError && <p className="px-3 py-3 text-sm text-danger">{errorMessage(search.error)}</p>}
          {search.data && options.length === 0 && <p className="px-3 py-3 text-sm text-muted">Nothing matches “{term}”. Try a project name, a task title or a person.</p>}
          {options.map((option, index) => {
            const heading = option.group !== lastGroup ? option.group : null;
            lastGroup = option.group;
            return (
              <div key={option.key}>
                {heading && <p className="px-2.5 pb-1 pt-2 text-xs font-medium text-muted">{heading}</p>}
                <button
                  type="button"
                  role="option"
                  aria-selected={index === active}
                  onMouseEnter={() => setActive(index)}
                  onClick={() => go(option)}
                  className={clsx('flex w-full items-center gap-2.5 rounded-[0.375rem] px-2.5 py-2 text-left', index === active ? 'bg-brand-soft' : '')}
                >
                  {option.icon === 'person' ? (
                    <Avatar name={option.title} color={option.color} size="sm" />
                  ) : option.icon === 'project' ? (
                    <FolderKanban className="h-4 w-4 shrink-0 text-muted" aria-hidden />
                  ) : (
                    <ListChecks className="h-4 w-4 shrink-0 text-muted" aria-hidden />
                  )}
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium text-ink">{option.title}</span>
                    <span className="block truncate text-xs text-muted">{option.meta}</span>
                  </span>
                </button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------- notifications
function NotificationBell() {
  const unread = useUnreadNotifications();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const toast = useToast();
  const [opened, setOpened] = useState(false);

  const recent = useQuery({
    queryKey: ['notifications', 'recent'],
    queryFn: () => api.get<{ items: AppNotification[]; unread: number }>('/notifications', { pageSize: 8 }),
    enabled: opened,
  });

  const refresh = () => queryClient.invalidateQueries({ queryKey: ['notifications'] });
  const markAll = useMutation({ mutationFn: () => api.post('/notifications/read-all'), onSuccess: refresh, onError: (e) => toast.error(errorMessage(e)) });
  const markOne = useMutation({ mutationFn: (id: number) => api.post(`/notifications/${id}/read`), onSuccess: refresh });

  const count = unread.data ?? 0;
  return (
    <Popover
      width="w-[22rem]"
      label="Notifications"
      role="dialog"
      trigger={({ open, toggle }) => (
        <button
          type="button"
          className="btn-icon relative"
          aria-haspopup="dialog"
          aria-expanded={open}
          aria-label={count > 0 ? `Notifications, ${count} unread` : 'Notifications'}
          onClick={() => {
            setOpened(true);
            toggle();
          }}
        >
          <Bell className="h-[1.125rem] w-[1.125rem]" />
          {count > 0 && (
            <span className="absolute right-1 top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-danger px-1 text-[0.625rem] font-semibold leading-none text-white dark:text-canvas">
              {count > 9 ? '9+' : count}
            </span>
          )}
        </button>
      )}
    >
      {(close) => (
        <div>
          <div className="flex items-center justify-between px-2.5 py-2">
            <p className="text-sm font-semibold text-ink">Notifications</p>
            <button type="button" className="link flex items-center gap-1 text-xs disabled:opacity-50" disabled={count === 0 || markAll.isPending} onClick={() => markAll.mutate()}>
              <CheckCheck className="h-3.5 w-3.5" aria-hidden /> Mark all as read
            </button>
          </div>
          <div className="max-h-[22rem] overflow-y-auto">
            {recent.isLoading && (
              <div className="flex justify-center py-6">
                <Spinner />
              </div>
            )}
            {recent.isError && <p className="px-3 py-4 text-sm text-danger">{errorMessage(recent.error)}</p>}
            {recent.data && recent.data.items.length === 0 && <p className="px-3 py-6 text-center text-sm text-muted">You have no notifications yet.</p>}
            {(recent.data?.items ?? []).map((n) => (
              <button
                key={n.id}
                type="button"
                className="flex w-full items-start gap-2.5 rounded-[0.375rem] px-2.5 py-2 text-left hover:bg-ink/5"
                onClick={() => {
                  if (!n.isRead) markOne.mutate(n.id);
                  close();
                  navigate(n.link ?? '/notifications');
                }}
              >
                <span className={clsx('mt-1.5 h-2 w-2 shrink-0 rounded-full', n.isRead ? 'bg-transparent' : 'bg-brand')} aria-hidden />
                <span className="min-w-0 flex-1">
                  <span className={clsx('block truncate text-sm', n.isRead ? 'text-body' : 'font-semibold text-ink')}>{n.title}</span>
                  <span className="line-clamp-2 text-[0.8125rem] text-muted">{n.message}</span>
                  <span className="mt-0.5 block text-xs text-muted">
                    {n.isRead ? '' : 'Unread, '}
                    {timeAgo(n.createdAt)}
                  </span>
                </span>
              </button>
            ))}
          </div>
          <div className="border-t border-line p-1">
            <MenuItem
              onClick={() => {
                close();
                navigate('/notifications');
              }}
            >
              View all notifications
            </MenuItem>
          </div>
        </div>
      )}
    </Popover>
  );
}

// ---------------------------------------------------------------- profile menu
function UserMenu() {
  const { user, org, pendingInvitations, logout } = useOrg();
  const { choice, setChoice } = useTheme();
  const navigate = useNavigate();
  const toast = useToast();

  return (
    <Popover
      width="w-72"
      label="Account"
      role="dialog"
      trigger={({ open, toggle }) => (
        <button type="button" onClick={toggle} aria-haspopup="dialog" aria-expanded={open} aria-label={`${initials(user.fullName)}: Account menu for ${user.fullName}`} className="rounded-full">
          <Avatar name={user.fullName} color={user.avatarColor} />
        </button>
      )}
    >
      {(close) => (
        <div>
          <div className="flex items-center gap-3 px-2.5 py-2.5">
            <Avatar name={user.fullName} color={user.avatarColor} size="lg" />
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-ink">{user.fullName}</p>
              <p className="truncate text-xs text-muted">{user.email}</p>
              <div className="mt-1">
                <RoleBadge role={org.role} />
              </div>
            </div>
          </div>
          <div className="my-1 border-t border-line" />
          <MenuItem
            icon={<User className="h-4 w-4" />}
            onClick={() => {
              close();
              navigate('/settings/profile');
            }}
          >
            Profile and settings
          </MenuItem>
          {pendingInvitations.length > 0 && (
            <MenuItem
              icon={<Mail className="h-4 w-4" />}
              onClick={() => {
                close();
                navigate('/invitations');
              }}
            >
              Invitations ({pendingInvitations.length})
            </MenuItem>
          )}
          <div className="px-2.5 py-2">
            <p className="mb-1.5 text-xs font-medium text-muted">Theme</p>
            <SegmentedControl<ThemeChoice>
              label="Theme"
              value={choice}
              onChange={setChoice}
              options={[
                { value: 'light', label: 'Light' },
                { value: 'dark', label: 'Dark' },
                { value: 'system', label: 'System' },
              ]}
            />
          </div>
          <div className="my-1 border-t border-line" />
          <MenuItem
            icon={<LogOut className="h-4 w-4" />}
            onClick={() => {
              close();
              logout()
                .then(() => navigate('/login'))
                .catch((e) => toast.error(errorMessage(e)));
            }}
          >
            Sign out
          </MenuItem>
        </div>
      )}
    </Popover>
  );
}

// ---------------------------------------------------------------- top bar
export function Topbar({ onOpenNav }: { onOpenNav: () => void }) {
  const crumbs = useCrumbs();
  const { resolved, toggle } = useTheme();
  const [mobileSearch, setMobileSearch] = useState(false);

  return (
    <header className="sticky top-0 z-30 flex h-14 items-center gap-2 border-b border-line bg-surface/95 px-3 backdrop-blur sm:gap-3 sm:px-6 lg:px-8 print:hidden">
      <button type="button" className="btn-icon lg:hidden" onClick={onOpenNav} aria-label="Open navigation">
        <Menu className="h-5 w-5" />
      </button>
      <WorkspaceSwitcher />
      <div className="hidden min-w-0 flex-1 md:block">
        <Breadcrumb crumbs={crumbs} />
      </div>
      <div className="flex-1 md:hidden" />
      <div className="hidden w-full max-w-xs md:block lg:max-w-sm">
        <SearchBox />
      </div>
      <button type="button" className="btn-icon md:hidden" onClick={() => setMobileSearch(true)} aria-label="Search">
        <Search className="h-[1.125rem] w-[1.125rem]" />
      </button>
      <NotificationBell />
      <button type="button" className="btn-icon hidden sm:inline-flex" onClick={toggle} aria-label={resolved === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}>
        {resolved === 'dark' ? <Sun className="h-[1.125rem] w-[1.125rem]" /> : <Moon className="h-[1.125rem] w-[1.125rem]" />}
      </button>
      <UserMenu />

      <Modal open={mobileSearch} onClose={() => setMobileSearch(false)} title="Search">
        <div className="min-h-[18rem]">
          <SearchBox autoFocus onDone={() => setMobileSearch(false)} />
        </div>
      </Modal>
    </header>
  );
}

export { SearchBox };
