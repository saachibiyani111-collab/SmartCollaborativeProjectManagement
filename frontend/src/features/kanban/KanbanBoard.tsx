/**
 * Kanban board of one project.
 *
 * Dropping a card saves its column (status) and its place in the column on the server. The move
 * is shown immediately; if the server refuses it (for example because a prerequisite task is not
 * done yet) the card returns to where it was and the reason is shown.
 */
import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  closestCorners,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragOverEvent,
  type DragStartEvent,
  type UniqueIdentifier,
} from '@dnd-kit/core';
import { SortableContext, arrayMove, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import clsx from 'clsx';
import { Lock, MessageSquare, MoreHorizontal, Paperclip, Plus, Search, SquareCheck } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Popover, MenuItem } from '@/components/Menu';
import { DueText } from '@/components/data';
import { LabelChip, PriorityBadge } from '@/components/badges';
import { Avatar, ProgressBar } from '@/components/ui';
import { useOrg } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import { api, errorMessage } from '@/services/api';
import type { Priority, ProjectAccess, Task, TaskStatus } from '@/types';
import { useRefreshTasks } from '../tasks/api';

export type ColumnId = 'NOT_STARTED' | 'IN_PROGRESS' | 'IN_REVIEW' | 'COMPLETED';

export const COLUMNS: { id: ColumnId; title: string; hint: string }[] = [
  { id: 'NOT_STARTED', title: 'To do', hint: 'Not started yet' },
  { id: 'IN_PROGRESS', title: 'In progress', hint: 'Being worked on' },
  { id: 'IN_REVIEW', title: 'In review', hint: 'Waiting for review' },
  { id: 'COMPLETED', title: 'Done', hint: 'Completed' },
];

const droppableId = (column: ColumnId) => `column:${column}`;

export function columnOf(task: Pick<Task, 'status' | 'isCompleted'>): ColumnId {
  if (task.isCompleted || task.status === 'COMPLETED') return 'COMPLETED';
  if (task.status === 'BLOCKED') return 'NOT_STARTED';
  return task.status;
}

const byPosition = (a: Task, b: Task) => a.position - b.position || a.id - b.id;

/** A place between two neighbours (positions are spaced out by the server, so halving works). */
export function positionBetween(previous: number | undefined, next: number | undefined): number {
  if (previous === undefined && next === undefined) return 1000;
  if (previous === undefined) return (next as number) - 1000;
  if (next === undefined) return previous + 1000;
  if (next > previous) return (previous + next) / 2;
  return previous + 0.001;
}

/** What the server will store for a status-only move (same rule as the API), used for the instant preview. */
function previewStatus(task: Task, column: ColumnId): Pick<Task, 'status' | 'progress' | 'isCompleted'> {
  if (column === 'COMPLETED') return { status: 'COMPLETED', progress: 100, isCompleted: true };
  if (column === 'NOT_STARTED') return { status: 'NOT_STARTED', progress: 0, isCompleted: false };
  return { status: column, progress: task.progress === 100 ? 90 : task.progress, isCompleted: false };
}

// ---------------------------------------------------------------- card
function CardBody({ task, canMove, onMove }: { task: Task; canMove: boolean; onMove?: (column: ColumnId) => void }) {
  const current = columnOf(task);
  return (
    <>
      {task.labels.length > 0 && (
        <div className="mb-2 flex flex-wrap gap-1">
          {task.labels.map((label) => (
            <LabelChip key={label.id} name={label.name} color={label.color} />
          ))}
        </div>
      )}
      <div className="flex items-start gap-2">
        <Link to={`/tasks/${task.id}`} className="min-w-0 flex-1 text-sm font-medium leading-snug text-ink hover:text-brand hover:underline" onPointerDown={(e) => e.stopPropagation()}>
          {task.title}
        </Link>
        {canMove && onMove && (
          <div onPointerDown={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}>
            <Popover
              width="w-44"
              label={`Move ${task.title}`}
              trigger={({ open, toggle }) => (
                <button type="button" className="-mr-1 -mt-0.5 flex h-6 w-6 items-center justify-center rounded text-muted hover:bg-ink/5 hover:text-ink" onClick={toggle} aria-haspopup="menu" aria-expanded={open} aria-label={`Move "${task.title}" to another column`}>
                  <MoreHorizontal className="h-4 w-4" />
                </button>
              )}
            >
              {(close) => (
                <>
                  <p className="px-2.5 pb-1 pt-1.5 text-xs font-medium text-muted" aria-hidden>
                    Move to
                  </p>
                  {COLUMNS.map((column) => (
                    <MenuItem
                      key={column.id}
                      disabled={column.id === current}
                      onClick={() => {
                        close();
                        onMove(column.id);
                      }}
                    >
                      {column.title}
                    </MenuItem>
                  ))}
                </>
              )}
            </Popover>
          </div>
        )}
      </div>

      {task.blocked && (
        <p className="mt-2 flex items-start gap-1.5 rounded bg-warn-soft px-2 py-1 text-xs font-medium text-warn" title={task.blockedBy.map((b) => b.title).join(', ')}>
          <Lock className="mt-0.5 h-3 w-3 shrink-0" aria-hidden />
          <span className="min-w-0">Waiting for: {task.blockedBy.map((b) => b.title).join(', ')}</span>
        </p>
      )}
      {task.status === 'BLOCKED' && !task.blocked && <p className="mt-2 rounded bg-danger-soft px-2 py-1 text-xs font-medium text-danger">Marked as blocked</p>}

      {task.progress > 0 && !task.isCompleted && (
        <div className="mt-2.5 flex items-center gap-2">
          <ProgressBar value={task.progress} label={`Progress of ${task.title}`} />
          <span className="text-xs font-medium text-body">{task.progress}%</span>
        </div>
      )}

      <div className="mt-2.5 flex items-center justify-between gap-2">
        <div className="flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-1">
          <PriorityBadge priority={task.priority} />
          <DueText deadline={task.deadline} daysLeft={task.daysLeft} completed={task.isCompleted} />
        </div>
        {task.assignedUserName ? (
          <span title={`Assigned to ${task.assignedUserName}`}>
            <Avatar name={task.assignedUserName} size="sm" />
            <span className="sr-only">Assigned to {task.assignedUserName}</span>
          </span>
        ) : (
          <span className="text-xs text-muted">Unassigned</span>
        )}
      </div>

      {(task.subtaskCount > 0 || task.commentCount > 0 || task.attachmentCount > 0) && (
        <div className="mt-2 flex items-center gap-3 border-t border-line pt-2 text-xs text-muted">
          {task.subtaskCount > 0 && (
            <span className="flex items-center gap-1" title="Subtasks done">
              <SquareCheck className="h-3.5 w-3.5" aria-hidden />
              {task.subtaskDone}/{task.subtaskCount}
              <span className="sr-only"> subtasks done</span>
            </span>
          )}
          {task.commentCount > 0 && (
            <span className="flex items-center gap-1" title="Comments">
              <MessageSquare className="h-3.5 w-3.5" aria-hidden />
              {task.commentCount}
              <span className="sr-only"> comments</span>
            </span>
          )}
          {task.attachmentCount > 0 && (
            <span className="flex items-center gap-1" title="Attachments">
              <Paperclip className="h-3.5 w-3.5" aria-hidden />
              {task.attachmentCount}
              <span className="sr-only"> attachments</span>
            </span>
          )}
        </div>
      )}
    </>
  );
}

const CARD = 'rounded-card border border-line bg-surface p-3 shadow-panel';

function SortableCard({ task, canMove, onMove }: { task: Task; canMove: boolean; onMove: (column: ColumnId) => void }) {
  // The card keeps the role of a list item. The default of dnd-kit is "button", which would hide
  // the task link and the move menu inside the card from screen readers.
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: task.id, disabled: !canMove, attributes: { role: 'listitem' } });
  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      className={clsx(CARD, canMove ? 'cursor-grab touch-none active:cursor-grabbing' : '', isDragging && 'opacity-40')}
      data-task-id={task.id}
      {...attributes}
      {...listeners}
      aria-roledescription={canMove ? 'Draggable task' : undefined}
      title={canMove ? undefined : 'Only the assignee or a project manager can move this task'}
    >
      <CardBody task={task} canMove={canMove} onMove={onMove} />
    </li>
  );
}

function Column({ column, tasks, canAdd, onAdd, children }: { column: (typeof COLUMNS)[number]; tasks: Task[]; canAdd: boolean; onAdd?: () => void; children: React.ReactNode }) {
  const { setNodeRef, isOver } = useDroppable({ id: droppableId(column.id) });
  return (
    <section className="flex w-[17.5rem] shrink-0 flex-col rounded-panel bg-ink/[0.035] sm:w-auto sm:min-w-0 sm:flex-1" aria-label={`${column.title}, ${tasks.length} tasks`} data-column={column.id}>
      <header className="flex h-11 shrink-0 items-center justify-between gap-2 px-3">
        <h3 className="flex items-center gap-2 font-sans text-[0.8125rem] font-semibold text-ink">
          {column.title}
          <span className="rounded-full bg-ink/10 px-1.5 text-xs font-medium text-body">{tasks.length}</span>
        </h3>
        {canAdd && onAdd && (
          <button type="button" className="flex h-6 w-6 items-center justify-center rounded text-muted hover:bg-ink/10 hover:text-ink" onClick={onAdd} aria-label="Add a task">
            <Plus className="h-4 w-4" />
          </button>
        )}
      </header>
      <ul ref={setNodeRef} className={clsx('min-h-[7rem] flex-1 space-y-2 rounded-b-panel px-2 pb-2 transition-colors', isOver && 'bg-brand/[0.06]')}>
        {children}
        {tasks.length === 0 && <li className="rounded-card border border-dashed border-line-strong px-3 py-5 text-center text-xs text-muted">{column.hint}. Drop a task here.</li>}
      </ul>
    </section>
  );
}

// ---------------------------------------------------------------- board
type Order = Record<ColumnId, number[]>;

function arrange(tasks: Task[]): Order {
  const order: Order = { NOT_STARTED: [], IN_PROGRESS: [], IN_REVIEW: [], COMPLETED: [] };
  for (const task of [...tasks].sort(byPosition)) order[columnOf(task)].push(task.id);
  return order;
}

export function KanbanBoard({ projectId, tasks, access, onAddTask }: { projectId: number; tasks: Task[]; access: ProjectAccess; onAddTask?: () => void }) {
  const { orgId, base, user } = useOrg();
  const queryClient = useQueryClient();
  const toast = useToast();
  const refresh = useRefreshTasks();
  const queryKey = useMemo(() => ['org', orgId, 'tasks', 'project', projectId], [orgId, projectId]);

  const [search, setSearch] = useState('');
  const [mineOnly, setMineOnly] = useState(false);
  const [priority, setPriority] = useState<Priority | ''>('');
  const [activeId, setActiveId] = useState<number | null>(null);
  const [dragOrder, setDragOrder] = useState<Order | null>(null);

  const visible = useMemo(() => {
    const needle = search.trim().toLowerCase();
    return tasks.filter((t) => (!needle || t.title.toLowerCase().includes(needle)) && (!mineOnly || t.assignedUserId === user.id) && (!priority || t.priority === priority));
  }, [tasks, search, mineOnly, priority, user.id]);
  const byId = useMemo(() => new Map(visible.map((t) => [t.id, t])), [visible]);
  const order = dragOrder ?? arrange(visible);

  const canMove = (task: Task) => access.canManage || (access.canContribute && task.assignedUserId === user.id);

  const move = useMutation({
    mutationFn: (v: { taskId: number; status?: TaskStatus; position: number; previous: unknown }) => api.post(`${base}/tasks/${v.taskId}/progress`, { status: v.status, position: v.position }),
    onError: (error, v) => {
      queryClient.setQueryData(queryKey, v.previous); // put the card back
      toast.error(errorMessage(error));
    },
    onSettled: refresh,
  });

  /** Saves a card's new column and place; the board shows the result straight away. */
  const commit = (task: Task, column: ColumnId, position: number) => {
    const changedColumn = column !== columnOf(task);
    void queryClient.cancelQueries({ queryKey });
    const previous = queryClient.getQueryData(queryKey);
    queryClient.setQueryData<{ tasks: Task[]; access: ProjectAccess }>(queryKey, (old) =>
      old ? { ...old, tasks: old.tasks.map((t) => (t.id === task.id ? { ...t, position, ...(changedColumn ? previewStatus(t, column) : {}) } : t)) } : old,
    );
    move.mutate({ taskId: task.id, status: changedColumn ? column : undefined, position, previous });
  };

  const moveToColumn = (task: Task, column: ColumnId) => {
    const last = order[column].map((id) => byId.get(id)).filter((t): t is Task => Boolean(t) && t!.id !== task.id).at(-1);
    commit(task, column, positionBetween(last?.position, undefined));
  };

  // ---- drag and drop
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }), useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }));

  const findColumn = (id: UniqueIdentifier, source: Order): ColumnId | null => {
    if (typeof id === 'string' && id.startsWith('column:')) return id.slice(7) as ColumnId;
    return (Object.keys(source) as ColumnId[]).find((c) => source[c].includes(Number(id))) ?? null;
  };

  const onDragStart = (event: DragStartEvent) => {
    setActiveId(Number(event.active.id));
    setDragOrder(arrange(visible));
  };

  const onDragOver = (event: DragOverEvent) => {
    const { active, over } = event;
    if (!over) return;
    setDragOrder((current) => {
      if (!current) return current;
      const from = findColumn(active.id, current);
      const to = findColumn(over.id, current);
      if (!from || !to || from === to) return current;
      const id = Number(active.id);
      const overIndex = current[to].indexOf(Number(over.id));
      const insertAt = overIndex >= 0 ? overIndex : current[to].length;
      return { ...current, [from]: current[from].filter((x) => x !== id), [to]: [...current[to].slice(0, insertAt), id, ...current[to].slice(insertAt)] };
    });
  };

  const finish = () => {
    setActiveId(null);
    setDragOrder(null);
  };

  const onDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    const current = dragOrder;
    const task = byId.get(Number(active.id));
    if (!current || !task || !over) return finish();

    const column = findColumn(active.id, current);
    if (!column) return finish();
    let ids = current[column];
    const overIndex = ids.indexOf(Number(over.id));
    const ownIndex = ids.indexOf(task.id);
    if (overIndex >= 0 && overIndex !== ownIndex) ids = arrayMove(ids, ownIndex, overIndex);

    const index = ids.indexOf(task.id);
    const before = arrange(visible);
    const unchanged = column === columnOf(task) && before[column].indexOf(task.id) === index;
    finish();
    if (unchanged) return;
    const previousTask = index > 0 ? byId.get(ids[index - 1]) : undefined;
    const nextTask = index < ids.length - 1 ? byId.get(ids[index + 1]) : undefined;
    commit(task, column, positionBetween(previousTask?.position, nextTask?.position));
  };

  const activeTask = activeId ? byId.get(activeId) : undefined;
  const filtered = visible.length !== tasks.length;

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <div className="relative w-full sm:w-64">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" aria-hidden />
          <input type="search" className="input pl-9" placeholder="Filter by title" aria-label="Filter tasks by title" value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
        <select className="input w-auto" aria-label="Filter by priority" value={priority} onChange={(e) => setPriority(e.target.value as Priority | '')}>
          <option value="">Any priority</option>
          <option value="HIGH">High priority</option>
          <option value="MEDIUM">Medium priority</option>
          <option value="LOW">Low priority</option>
        </select>
        <label className="flex h-9 cursor-pointer items-center gap-2 rounded-control border border-line-strong bg-surface px-3 text-sm text-body">
          <input type="checkbox" className="h-4 w-4 accent-[rgb(var(--brand))]" checked={mineOnly} onChange={(e) => setMineOnly(e.target.checked)} />
          Only my tasks
        </label>
        {filtered && (
          <p className="text-[0.8125rem] text-muted" role="status">
            Showing {visible.length} of {tasks.length} tasks
          </p>
        )}
      </div>

      <DndContext sensors={sensors} collisionDetection={closestCorners} onDragStart={onDragStart} onDragOver={onDragOver} onDragEnd={onDragEnd} onDragCancel={finish}>
        <div className="relative -mx-4 flex gap-3 overflow-x-auto px-4 pb-4 sm:mx-0 sm:px-0" data-testid="kanban-board">
          {COLUMNS.map((column) => {
            const columnTasks = order[column.id].map((id) => byId.get(id)).filter((t): t is Task => Boolean(t));
            return (
              <SortableContext key={column.id} id={droppableId(column.id)} items={order[column.id]} strategy={verticalListSortingStrategy}>
                <Column column={column} tasks={columnTasks} canAdd={access.canManage && column.id === 'NOT_STARTED'} onAdd={onAddTask}>
                  {columnTasks.map((task) => (
                    <SortableCard key={task.id} task={task} canMove={canMove(task)} onMove={(target) => moveToColumn(task, target)} />
                  ))}
                </Column>
              </SortableContext>
            );
          })}
        </div>
        <DragOverlay>{activeTask ? <div className={clsx(CARD, 'w-[17rem] rotate-1 cursor-grabbing shadow-overlay')}>{<CardBody task={activeTask} canMove={false} />}</div> : null}</DragOverlay>
      </DndContext>
    </div>
  );
}
