import { Columns3 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { EmptyState, ErrorState, LoadingBlock, PageHeader, Panel } from '@/components/ui';
import { useOrg } from '@/contexts/AuthContext';
import { useProjects } from '@/hooks/queries';
import { errorMessage } from '@/services/api';
import { TaskFormModal } from '../tasks/TaskFormModal';
import { useProjectTasks } from '../tasks/api';
import { KanbanBoard } from './KanbanBoard';

const lastKey = (orgId: number) => `scpm.board.${orgId}`;

/** The Kanban board from the sidebar: pick a project, the choice is remembered. */
export default function BoardPage() {
  const { orgId, workspaceId } = useOrg();
  const navigate = useNavigate();
  const params = useParams();
  const projects = useProjects({ workspaceId });
  const list = projects.data ?? [];
  const requested = Number(params.projectId);
  const [adding, setAdding] = useState(false);

  let remembered: number | null = null;
  try {
    remembered = Number(localStorage.getItem(lastKey(orgId))) || null;
  } catch {
    remembered = null;
  }
  const projectId = list.some((p) => p.id === requested) ? requested : list.some((p) => p.id === remembered) ? (remembered as number) : (list[0]?.id ?? null);
  const project = list.find((p) => p.id === projectId);
  const tasks = useProjectTasks(projectId);

  useEffect(() => {
    if (!projectId) return;
    try {
      localStorage.setItem(lastKey(orgId), String(projectId));
    } catch {
      /* ignore */
    }
  }, [orgId, projectId]);

  return (
    <>
      <PageHeader
        title="Kanban board"
        description="Drag a task to change its status. A task that waits for another task cannot move forward until that task is done."
        crumbs={project ? [{ label: 'Kanban board', to: '/board' }, { label: project.name }] : [{ label: 'Kanban board' }]}
        actions={
          list.length > 0 && (
            <>
              <label htmlFor="board-project" className="sr-only">
                Project
              </label>
              <select id="board-project" className="input w-auto max-w-[18rem]" value={projectId ?? ''} onChange={(e) => navigate(`/board/${e.target.value}`)}>
                {list.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
              {project && (
                <Link to={`/projects/${project.id}`} className="btn-secondary">
                  Open project
                </Link>
              )}
            </>
          )
        }
      />
      {(projects.isLoading || (projectId !== null && tasks.isLoading)) && <LoadingBlock label="Loading the board" />}
      {projects.isError && (
        <Panel flush>
          <ErrorState message={errorMessage(projects.error)} onRetry={() => projects.refetch()} />
        </Panel>
      )}
      {tasks.isError && (
        <Panel flush>
          <ErrorState message={errorMessage(tasks.error)} onRetry={() => tasks.refetch()} />
        </Panel>
      )}
      {projects.data && list.length === 0 && (
        <Panel flush>
          <EmptyState
            icon={Columns3}
            title="No project to show"
            action={
              <Link to="/projects" className="btn-secondary">
                Go to projects
              </Link>
            }
          >
            A board belongs to a project. Create a project first, or switch to another workspace in the top bar.
          </EmptyState>
        </Panel>
      )}
      {project && tasks.data && (
        <>
          <KanbanBoard projectId={project.id} tasks={tasks.data.tasks} access={tasks.data.access} onAddTask={() => setAdding(true)} />
          <TaskFormModal open={adding} onClose={() => setAdding(false)} projectId={project.id} projectDeadline={project.deadline} projectTasks={tasks.data.tasks} />
        </>
      )}
    </>
  );
}
