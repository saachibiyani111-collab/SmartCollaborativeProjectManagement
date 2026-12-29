import { useQuery } from '@tanstack/react-query';
import { Download, FileJson, FileText, Printer } from 'lucide-react';
import { useEffect, useState } from 'react';
import { EmptyState, ErrorState, LoadingBlock, PageHeader, Panel } from '@/components/ui';
import { useOrg } from '@/contexts/AuthContext';
import { useProjects } from '@/hooks/queries';
import { API_BASE, api, errorMessage } from '@/services/api';

type ReportType = 'summary' | 'workload' | 'task-status' | 'risk' | 'skill-gap';
const TYPES: { id: ReportType; label: string; about: string }[] = [
  { id: 'summary', label: 'Project summary', about: 'Dates, manager, progress, team and every task.' },
  { id: 'task-status', label: 'Task status', about: 'Tasks grouped by status with assignee and progress.' },
  { id: 'workload', label: 'Team workload', about: 'Effective workload and class of every team member.' },
  { id: 'risk', label: 'Deadline risk', about: 'Risk level, score and explanation for every task.' },
  { id: 'skill-gap', label: 'Skill gap', about: 'Required skills against the skills of the team.' },
];

interface Report {
  type: ReportType;
  title: string;
  projectName: string;
  generatedAt: string;
  text: string;
  filename: string;
}

/** The five text reports of the original desktop application, generated from live data. */
export default function ReportsPage() {
  const { orgId, base } = useOrg();
  const projects = useProjects();
  const manageable = (projects.data ?? []).filter((p) => p.canManage);
  const [projectId, setProjectId] = useState<number | null>(null);
  const [type, setType] = useState<ReportType>('summary');
  useEffect(() => {
    if (projectId === null && manageable.length > 0) setProjectId(manageable[0].id);
  }, [projectId, manageable]);

  const report = useQuery({
    queryKey: ['org', orgId, 'project', projectId, 'report', type],
    queryFn: async () => (await api.get<{ report: Report }>(`${base}/projects/${projectId}/reports/${type}`)).report,
    enabled: projectId !== null,
    staleTime: 0,
  });
  const url = `${API_BASE}/orgs/${orgId}/projects/${projectId}`;

  return (
    <>
      <div className="print:hidden">
        <PageHeader
          title="Reports"
          description="Plain-text reports for a project, generated from the current data. Download them, print them or export the whole project as JSON."
          crumbs={[{ label: 'Reports' }]}
          actions={
            manageable.length > 0 && (
              <>
                <label htmlFor="report-project" className="sr-only">
                  Project
                </label>
                <select id="report-project" className="input w-auto max-w-[18rem]" value={projectId ?? ''} onChange={(e) => setProjectId(Number(e.target.value))}>
                  {manageable.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
                <a className="btn-secondary" href={`${url}/export`} download>
                  <FileJson className="h-4 w-4" /> Export project as JSON
                </a>
              </>
            )
          }
        />
      </div>

      {projects.isLoading && <LoadingBlock />}
      {projects.data && manageable.length === 0 && (
        <Panel flush>
          <EmptyState icon={FileText} title="No project to report on">
            Reports are available for the projects you manage.
          </EmptyState>
        </Panel>
      )}

      {manageable.length > 0 && (
        <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
          <Panel title="Report" className="print:hidden lg:col-span-4" flush>
            <div role="radiogroup" aria-label="Report type" className="divide-y divide-line">
              {TYPES.map((t) => (
                <div key={t.id}>
                  <button type="button" role="radio" aria-checked={type === t.id} onClick={() => setType(t.id)} className={`block w-full px-5 py-3 text-left transition-colors ${type === t.id ? 'bg-brand-soft' : 'hover:bg-ink/[0.03]'}`}>
                    <span className="block text-sm font-medium text-ink">{t.label}</span>
                    <span className="block text-xs text-muted">{t.about}</span>
                  </button>
                </div>
              ))}
            </div>
          </Panel>

          <Panel
            className="lg:col-span-8 print:col-span-12 print:border-0 print:shadow-none"
            title={report.data ? `${report.data.title}: ${report.data.projectName}` : 'Report'}
            description={report.data ? `Generated ${report.data.generatedAt}` : undefined}
            actions={
              report.data && (
                <span className="flex gap-2 print:hidden">
                  <button type="button" className="btn-secondary btn-sm" onClick={() => window.print()}>
                    <Printer className="h-4 w-4" /> Print
                  </button>
                  <a className="btn-primary btn-sm" href={`${url}/reports/${type}?download=1`} download={report.data.filename}>
                    <Download className="h-4 w-4" /> Download .txt
                  </a>
                </span>
              )
            }
            flush
          >
            {report.isLoading && <LoadingBlock label="Generating the report" />}
            {report.isError && <ErrorState message={errorMessage(report.error)} onRetry={() => report.refetch()} />}
            {report.data && (
              // Fixed-width text: the report keeps the column layout of the original application.
              <pre className="overflow-x-auto p-5 font-mono text-[0.78125rem] leading-relaxed text-body" tabIndex={0} aria-label={`${report.data.title} report text`}>
                {report.data.text}
              </pre>
            )}
          </Panel>
        </div>
      )}
    </>
  );
}
