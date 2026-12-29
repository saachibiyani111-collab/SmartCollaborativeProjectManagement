/**
 * "Files" tab of a project: files uploaded to the project and attachments of its tasks.
 */
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import { FolderOpen, Search } from 'lucide-react';
import { useEffect, useState } from 'react';
import { EmptyState, ErrorState, LoadingBlock, Pagination, Panel } from '@/components/ui';
import { useOrg } from '@/contexts/AuthContext';
import { useDebounce } from '@/hooks/useDebounce';
import { api, errorMessage } from '@/services/api';
import type { FileListPage } from '@/types';
import { FileList, UploadButton, uploadRules } from './attachments';

const PAGE_SIZE = 20;

export default function ProjectFiles({ projectId, canUpload }: { projectId: number; canUpload: boolean }) {
  const { orgId, base } = useOrg();
  const queryClient = useQueryClient();
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const term = useDebounce(search.trim(), 300);
  useEffect(() => setPage(1), [term, projectId]);

  const params = { source: 'projects' as const, projectId, search: term || undefined, page, pageSize: PAGE_SIZE };
  const files = useQuery({
    queryKey: ['org', orgId, 'files', params],
    queryFn: () => api.get<FileListPage>(`${base}/files`, params),
    placeholderData: keepPreviousData,
  });
  const refresh = () => void queryClient.invalidateQueries({ queryKey: ['org', orgId, 'files'] });
  const items = files.data?.items ?? [];
  const total = files.data?.total ?? 0;

  return (
    <Panel
      title="Files"
      description="Files of this project and attachments of its tasks."
      flush
      actions={
        <>
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" aria-hidden />
            <input type="search" className="input h-8 w-40 pl-8 text-[0.8125rem] sm:w-52" placeholder="Search by file name" aria-label="Search by file name" value={search} onChange={(e) => setSearch(e.target.value)} />
          </div>
          {canUpload && <UploadButton target={{ scope: 'PROJECT', projectId }} onUploaded={refresh} />}
        </>
      }
    >
      {files.isLoading ? (
        <LoadingBlock label="Loading files" />
      ) : files.isError ? (
        <ErrorState message={errorMessage(files.error)} onRetry={() => files.refetch()} />
      ) : items.length === 0 ? (
        <EmptyState icon={FolderOpen} title={term ? 'No file matches' : 'No files in this project yet'}>
          {term ? 'Try another name.' : canUpload ? `Upload a file here, or attach one to a task. ${uploadRules(files.data?.allowedExtensions, files.data?.maxBytes)}` : 'Files uploaded by the project team appear here.'}
        </EmptyState>
      ) : (
        <>
          <FileList files={items} canDelete={(f) => f.canDelete === true} onChanged={refresh} showContext="within-project" />
          <div className="border-t border-line empty:hidden">
            <Pagination page={page} pageSize={PAGE_SIZE} total={total} onChange={setPage} />
          </div>
        </>
      )}
    </Panel>
  );
}
