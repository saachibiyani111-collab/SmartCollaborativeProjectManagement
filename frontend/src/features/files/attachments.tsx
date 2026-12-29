/**
 * Building blocks for files: upload button, file rows with preview / download / delete, and the
 * preview dialog. Files are only ever fetched through the API, which checks the user's access to
 * the project, task or conversation on every request.
 */
import { useMutation } from '@tanstack/react-query';
import clsx from 'clsx';
import { Download, Eye, File as FileIcon, FileText, Image as ImageIcon, Trash2, Upload } from 'lucide-react';
import { type DragEvent, type ReactNode, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ConfirmDialog, Modal } from '@/components/Modal';
import { LoadingBlock, Spinner } from '@/components/ui';
import { useOrg } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import { api, errorMessage, fileUrl, http } from '@/services/api';
import type { FileItem } from '@/types';
import { fileSize, timeAgo } from '@/utils/format';

/** The same list the server enforces (it also checks the content of every upload). */
export const ALLOWED_EXTENSIONS = ['png', 'jpg', 'jpeg', 'gif', 'webp', 'pdf', 'txt', 'md', 'csv', 'json', 'doc', 'docx', 'xls', 'xlsx', 'ppt', 'pptx', 'zip'];
export const ACCEPT = ALLOWED_EXTENSIONS.map((e) => `.${e}`).join(',');

/** One sentence about what may be uploaded; the numbers come from the server when they are known. */
export function uploadRules(extensions: string[] = ALLOWED_EXTENSIONS, maxBytes?: number): string {
  const megabytes = maxBytes ? maxBytes / (1024 * 1024) : 0;
  const limit = maxBytes ? (Number.isInteger(megabytes) ? `${megabytes} MB` : fileSize(maxBytes)) : '';
  return `Allowed types: ${extensions.join(', ')}.${limit ? ` Up to ${limit} per file.` : ''}`;
}

export type UploadTarget = { scope: 'PROJECT'; projectId: number } | { scope: 'TASK'; taskId: number } | { scope: 'CHAT'; conversationId: number };

export function previewKind(file: Pick<FileItem, 'mimeType' | 'preview'>): 'image' | 'pdf' | 'text' | null {
  if (file.preview !== undefined) return file.preview;
  if (file.mimeType.startsWith('image/')) return 'image';
  if (file.mimeType === 'application/pdf') return 'pdf';
  if (file.mimeType.startsWith('text/') || file.mimeType === 'application/json') return 'text';
  return null;
}

export function useUpload(target: UploadTarget, onUploaded?: (file: FileItem) => void) {
  const { base } = useOrg();
  const toast = useToast();
  const [progress, setProgress] = useState<number | null>(null);
  const mutation = useMutation({
    mutationFn: async (file: File) => {
      const extension = file.name.includes('.') ? (file.name.split('.').pop() ?? '').toLowerCase() : '';
      if (!ALLOWED_EXTENSIONS.includes(extension)) {
        throw new Error(`Files of type ".${extension || 'unknown'}" cannot be uploaded. Allowed: ${ALLOWED_EXTENSIONS.join(', ')}.`);
      }
      if (file.size === 0) throw new Error('This file is empty.');
      const form = new FormData();
      form.append('scope', target.scope);
      if (target.scope === 'PROJECT') form.append('projectId', String(target.projectId));
      if (target.scope === 'TASK') form.append('taskId', String(target.taskId));
      if (target.scope === 'CHAT') form.append('conversationId', String(target.conversationId));
      form.append('file', file);
      setProgress(0);
      return (await api.upload<{ file: FileItem }>(`${base}/files`, form, setProgress)).file;
    },
    onSuccess: (file) => {
      if (target.scope !== 'CHAT') toast.success(`"${file.name}" uploaded.`);
      onUploaded?.(file);
    },
    onError: (error) => toast.error(errorMessage(error)),
    onSettled: () => setProgress(null),
  });
  return { upload: mutation.mutateAsync, uploading: mutation.isPending, progress };
}

export function UploadButton({ target, onUploaded, label = 'Upload file', className = 'btn-secondary btn-sm' }: { target: UploadTarget; onUploaded?: (file: FileItem) => void; label?: string; className?: string }) {
  const input = useRef<HTMLInputElement>(null);
  const { upload, uploading, progress } = useUpload(target, onUploaded);
  return (
    <>
      <input
        ref={input}
        type="file"
        className="sr-only"
        tabIndex={-1}
        aria-hidden
        accept={ACCEPT}
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          if (file) void upload(file).catch(() => undefined);
        }}
      />
      <button type="button" className={className} disabled={uploading} onClick={() => input.current?.click()}>
        {uploading ? <Spinner className="h-4 w-4 text-current" /> : <Upload className="h-4 w-4" />}
        {uploading ? `Uploading${progress !== null ? ` ${progress}%` : ''}` : label}
      </button>
    </>
  );
}

/**
 * A place to drop a file, with a button for people who prefer to choose one. Used where uploading
 * is the main thing to do (the upload dialog), not next to every list.
 */
export function DropZone({ target, onUploaded, hint }: { target: UploadTarget; onUploaded?: (file: FileItem) => void; hint?: ReactNode }) {
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const { upload, uploading, progress } = useUpload(target, onUploaded);
  const take = (file: File | undefined) => {
    if (file && !uploading) void upload(file).catch(() => undefined);
  };
  const onDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setOver(false);
    take(e.dataTransfer.files?.[0]);
  };
  return (
    <div
      onDragOver={(e) => {
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={onDrop}
      className={clsx('flex flex-col items-center rounded-panel border border-dashed px-6 py-8 text-center transition-colors', over ? 'border-brand bg-brand-soft' : 'border-line-strong bg-sunken/60')}
    >
      <input
        ref={input}
        type="file"
        className="sr-only"
        tabIndex={-1}
        aria-hidden
        accept={ACCEPT}
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          take(file);
        }}
      />
      <Upload className="mb-2 h-5 w-5 text-muted" aria-hidden />
      <p className="text-sm text-body">{uploading ? `Uploading${progress !== null ? ` ${progress}%` : ''}` : 'Drop a file here, or'}</p>
      <button type="button" className="btn-secondary btn-sm mt-3" disabled={uploading} onClick={() => input.current?.click()}>
        {uploading ? <Spinner className="h-4 w-4 text-current" /> : null}
        Choose a file
      </button>
      {hint && <p className="mt-3 max-w-md text-xs text-muted">{hint}</p>}
    </div>
  );
}

function iconFor(file: Pick<FileItem, 'mimeType' | 'preview'>) {
  const kind = previewKind(file);
  if (kind === 'image') return ImageIcon;
  if (kind === 'pdf' || kind === 'text') return FileText;
  return FileIcon;
}

/** Shows an image, a PDF or a text file inside the app; other types are offered as a download. */
export function FilePreviewModal({ file, onClose }: { file: FileItem | null; onClose: () => void }) {
  const { orgId } = useOrg();
  const [text, setText] = useState<string | null>(null);
  const [pdfUrl, setPdfUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const kind = file ? previewKind(file) : null;

  // Text and PDF are fetched with the session and shown from memory. A PDF could also be framed
  // straight from the API, but that breaks as soon as the API lives on another host than the app.
  useEffect(() => {
    setText(null);
    setPdfUrl(null);
    setFailed(false);
    if (!file || (kind !== 'text' && kind !== 'pdf')) return;
    let cancelled = false;
    let objectUrl: string | null = null;
    const url = `/orgs/${orgId}/files/${file.id}/preview`;
    const fail = () => {
      if (!cancelled) setFailed(true);
    };
    if (kind === 'text') {
      http
        .get<string>(url, { responseType: 'text', transformResponse: (v) => v })
        .then((res) => {
          if (!cancelled) setText(typeof res.data === 'string' ? res.data.slice(0, 200_000) : '');
        })
        .catch(fail);
    } else {
      http
        .get<Blob>(url, { responseType: 'blob' })
        .then((res) => {
          if (cancelled) return;
          objectUrl = URL.createObjectURL(new Blob([res.data], { type: 'application/pdf' }));
          setPdfUrl(objectUrl);
        })
        .catch(fail);
    }
    return () => {
      cancelled = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [file, kind, orgId]);

  if (!file) return null;
  const preview = fileUrl(orgId, file.id, 'preview');
  return (
    <Modal
      open
      onClose={onClose}
      title={file.name}
      description={`${fileSize(file.sizeBytes)}${file.uploaderName ? `, uploaded by ${file.uploaderName}` : ''}`}
      size="xl"
      footer={
        <a href={fileUrl(orgId, file.id)} className="btn-primary" download>
          <Download className="h-4 w-4" /> Download
        </a>
      }
    >
      {kind === 'image' && <img src={preview} alt={file.name} className="mx-auto max-h-[65vh] rounded-control" />}
      {(kind === 'pdf' || kind === 'text') && failed && <p className="text-sm text-danger">The preview could not be loaded. You can still download the file.</p>}
      {kind === 'pdf' && !failed && (pdfUrl === null ? <LoadingBlock label="Loading the preview" /> : <iframe src={`${pdfUrl}#navpanes=0`} title={file.name} className="h-[65vh] w-full rounded-control border border-line" />)}
      {kind === 'text' && !failed && (text === null ? <LoadingBlock label="Loading the preview" /> : <pre className="max-h-[65vh] overflow-auto whitespace-pre-wrap break-words rounded-control bg-sunken p-4 text-[0.8125rem] leading-relaxed text-body">{text || 'This file is empty.'}</pre>)}
      {kind === null && <p className="text-sm text-muted">This type of file cannot be shown in the browser. Download it to open it.</p>}
    </Modal>
  );
}

/** Where a file belongs: its task, its project or the conversation it was shared in. */
function FileContext({ file, withinProject }: { file: FileItem; withinProject: boolean }) {
  if (withinProject && !file.taskId) return <span className="block truncate text-xs text-muted">Project file</span>;
  if (file.taskId && file.taskTitle) {
    return (
      <>
        <Link to={`/tasks/${file.taskId}`} className="block truncate text-[0.8125rem] font-medium text-ink hover:underline" title={file.taskTitle}>
          {file.taskTitle}
        </Link>
        <span className="block truncate text-xs text-muted">Task{file.projectName && !withinProject ? ` in ${file.projectName}` : ' attachment'}</span>
      </>
    );
  }
  if (file.projectId && file.projectName) {
    return (
      <>
        <Link to={`/projects/${file.projectId}/files`} className="block truncate text-[0.8125rem] font-medium text-ink hover:underline" title={file.projectName}>
          {file.projectName}
        </Link>
        <span className="block truncate text-xs text-muted">Project file</span>
      </>
    );
  }
  if (file.conversationId && file.conversationName) {
    return (
      <>
        <Link to={`/messages/${file.conversationId}`} className="block truncate text-[0.8125rem] font-medium text-ink hover:underline" title={file.conversationName}>
          {file.conversationName}
        </Link>
        <span className="block truncate text-xs text-muted">Conversation</span>
      </>
    );
  }
  return null;
}

/** A list of files with preview, download and (when allowed) delete. */
export function FileList({ files, canDelete, onChanged, compact = false, showContext = false }: { files: FileItem[]; canDelete: (file: FileItem) => boolean; onChanged: () => void; compact?: boolean; showContext?: boolean | 'within-project' }) {
  const { orgId, base } = useOrg();
  const toast = useToast();
  const [previewing, setPreviewing] = useState<FileItem | null>(null);
  const [deleting, setDeleting] = useState<FileItem | null>(null);
  const remove = useMutation({
    mutationFn: (file: FileItem) => api.del(`${base}/files/${file.id}`),
    onSuccess: (_r, file) => {
      toast.success(`"${file.name}" deleted.`);
      onChanged();
    },
    onError: (error) => toast.error(errorMessage(error)),
  });

  return (
    <>
      <ul className={clsx('divide-y divide-line', compact && '-my-2')}>
        {files.map((file) => {
          const Icon = iconFor(file);
          const kind = previewKind(file);
          return (
            <li key={file.id} className={clsx('flex items-center gap-3', compact ? 'py-2' : 'px-5 py-3')}>
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-control bg-sunken text-muted">
                <Icon className="h-4 w-4" aria-hidden />
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium text-ink" title={file.name}>
                  {file.name}
                </p>
                <p className="truncate text-xs text-muted">
                  {fileSize(file.sizeBytes)}
                  {file.uploaderName ? `, ${file.uploaderName}` : ''}, {timeAgo(file.createdAt)}
                </p>
                {showContext && (
                  <div className="mt-1 md:hidden">
                    <FileContext file={file} withinProject={showContext === 'within-project'} />
                  </div>
                )}
              </div>
              {showContext && (
                <div className="hidden w-56 shrink-0 md:block lg:w-72">
                  <FileContext file={file} withinProject={showContext === 'within-project'} />
                </div>
              )}
              {kind && (
                <button type="button" className="btn-icon" onClick={() => setPreviewing(file)} aria-label={`Preview ${file.name}`}>
                  <Eye className="h-4 w-4" />
                </button>
              )}
              <a href={fileUrl(orgId, file.id)} className="btn-icon" download aria-label={`Download ${file.name}`}>
                <Download className="h-4 w-4" />
              </a>
              {canDelete(file) && (
                <button type="button" className="btn-icon" onClick={() => setDeleting(file)} aria-label={`Delete ${file.name}`}>
                  <Trash2 className="h-4 w-4" />
                </button>
              )}
            </li>
          );
        })}
      </ul>
      <FilePreviewModal file={previewing} onClose={() => setPreviewing(null)} />
      <ConfirmDialog open={deleting !== null} onClose={() => setDeleting(null)} onConfirm={() => (deleting ? remove.mutateAsync(deleting) : undefined)} title="Delete this file?" confirmLabel="Delete file">
        “{deleting?.name}” is removed for everyone who could see it. This cannot be undone.
      </ConfirmDialog>
    </>
  );
}
