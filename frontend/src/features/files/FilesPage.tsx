/**
 * File manager: every file the signed-in person may open, from their projects (project files and
 * task attachments) or from their conversations. The server decides what is listed; this page
 * never asks for a file by anything other than its id.
 */
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import { FolderOpen, Search, Upload } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Modal } from '@/components/Modal';
import { EmptyState, ErrorState, Field, LoadingBlock, PageHeader, Pagination, Panel, SegmentedControl } from '@/components/ui';
import { useOrg } from '@/contexts/AuthContext';
import { useDebounce } from '@/hooks/useDebounce';
import { useProjects } from '@/hooks/queries';
import { api, errorMessage } from '@/services/api';
import type { FileListPage } from '@/types';
import { plural } from '@/utils/format';
import { DropZone, FileList, uploadRules } from './attachments';

type Source = 'projects' | 'chats';
const PAGE_SIZE = 20;

function UploadDialog({ open, onClose, initialProjectId, rules }: { open: boolean; onClose: () => void; initialProjectId: number | null; rules: string }) {
  const projects = useProjects();
  const options = useMemo(() => (projects.data ?? []).filter((p) => p.canContribute), [projects.data]);
  const [projectId, setProjectId] = useState<number | null>(null);
  useEffect(() => {
    if (open) setProjectId(initialProjectId && options.some((p) => p.id === initialProjectId) ? initialProjectId : (options[0]?.id ?? null));
  }, [open, initialProjectId, options]);

  return (
    <Modal open={open} onClose={onClose} title="Upload a file" description="The file is visible to everyone who can see the project.">
      {projects.isLoading ? (
        <LoadingBlock label="Loading projects" />
      ) : options.length === 0 ? (
        <p className="text-sm text-muted">You can upload to projects in which you are a manager or contributor. You are not in such a project yet.</p>
      ) : (
        <div className="space-y-4">
          <Field label="Project" required>
            {(props) => (
              <select {...props} className="input" value={projectId ?? ''} onChange={(e) => setProjectId(Number(e.target.value))} data-autofocus>
                {options.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            )}
          </Field>
          {projectId !== null && <DropZone key={projectId} target={{ scope: 'PROJECT', projectId }} onUploaded={onClose} hint={rules} />}
        </div>
      )}
    </Modal>
  );
}

export default function FilesPage() {
  const { orgId, base } = useOrg();
  const queryClient = useQueryClient();
  const projects = useProjects();
  const [source, setSource] = useState<Source>('projects');
  const [projectId, setProjectId] = useState<number | null>(null);
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [uploading, setUploading] = useState(false);
  const term = useDebounce(search.trim(), 300);

  // A new filter starts at the first page again.
  useEffect(() => setPage(1), [source, projectId, term]);

  const params = { source, projectId: source === 'projects' && projectId ? projectId : undefined, search: term || undefined, page, pageSize: PAGE_SIZE };
  const files = useQuery({
    queryKey: ['org', orgId, 'files', params],
    queryFn: () => api.get<FileListPage>(`${base}/files`, params),
    placeholderData: keepPreviousData,
  });
  const refresh = () => void queryClient.invalidateQueries({ queryKey: ['org', orgId, 'files'] });

  const items = files.data?.items ?? [];
  const total = files.data?.total ?? 0;
  const filtered = term !== '' || (source === 'projects' && projectId !== null);
  const canUploadSomewhere = (projects.data ?? []).some((p) => p.canContribute);
  const rules = uploadRules(files.data?.allowedExtensions, files.data?.maxBytes);

  return (
    <>
      <PageHeader
        title="Files"
        description="Files from your projects and conversations. A file can be opened only by people who can see the project or conversation it belongs to."
        crumbs={[{ label: 'Files' }]}
        actions={
          canUploadSomewhere && (
            <button type="button" className="btn-primary" onClick={() => setUploading(true)}>
              <Upload className="h-4 w-4" /> Upload file
            </button>
          )
        }
      />

      <div className="mb-4 flex flex-wrap items-center gap-3">
        <SegmentedControl
          label="Where the files come from"
          value={source}
          onChange={setSource}
          options={[
            { value: 'projects', label: 'Projects and tasks' },
            { value: 'chats', label: 'Conversations' },
          ]}
        />
        {source === 'projects' && (
          <select className="input w-auto min-w-[12rem] max-w-full" aria-label="Project" value={projectId ?? ''} onChange={(e) => setProjectId(e.target.value ? Number(e.target.value) : null)}>
            <option value="">All projects</option>
            {(projects.data ?? []).map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        )}
        <div className="relative min-w-[12rem] flex-1 sm:max-w-xs">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" aria-hidden />
          <input type="search" className="input pl-9" placeholder="Search by file name" aria-label="Search by file name" value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
      </div>

      <Panel flush>
        {files.isLoading ? (
          <LoadingBlock label="Loading files" />
        ) : files.isError ? (
          <ErrorState message={errorMessage(files.error)} onRetry={() => files.refetch()} />
        ) : items.length === 0 ? (
          <EmptyState
            icon={FolderOpen}
            title={filtered ? 'No file matches' : source === 'projects' ? 'No files yet' : 'No files in your conversations yet'}
            action={
              !filtered && source === 'projects' && canUploadSomewhere ? (
                <button type="button" className="btn-secondary" onClick={() => setUploading(true)}>
                  <Upload className="h-4 w-4" /> Upload file
                </button>
              ) : undefined
            }
          >
            {filtered ? 'Try another name or another project.' : source === 'projects' ? 'Upload a file to a project, or attach one to a task from the task page.' : 'Files that are sent in a direct, group or project conversation appear here.'}
          </EmptyState>
        ) : (
          <>
            <p className="border-b border-line px-5 py-2.5 text-[0.8125rem] text-muted" aria-live="polite">
              {plural(total, 'file')}
            </p>
            <FileList files={items} canDelete={(f) => f.canDelete === true} onChanged={refresh} showContext />
            <div className="border-t border-line empty:hidden">
              <Pagination page={page} pageSize={PAGE_SIZE} total={total} onChange={setPage} />
            </div>
          </>
        )}
      </Panel>
      <p className="mt-3 text-xs text-muted">{rules} The content of every upload is checked on the server.</p>

      <UploadDialog open={uploading} onClose={() => setUploading(false)} initialProjectId={projectId} rules={rules} />
    </>
  );
}
