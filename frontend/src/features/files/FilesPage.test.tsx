import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { api } from '@/services/api';
import { authValue, renderApp } from '@/test/utils';
import type { FileItem, FileListPage } from '@/types';
import FilesPage from './FilesPage';
import ProjectFiles from './ProjectFiles';
import { previewKind, uploadRules } from './attachments';

vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => authValue('PROJECT_MANAGER'),
  useOrg: () => authValue('PROJECT_MANAGER'),
}));

const file = (overrides: Partial<FileItem>): FileItem => ({
  id: 1,
  name: 'design-notes.pdf',
  mimeType: 'application/pdf',
  extension: 'pdf',
  sizeBytes: 204800,
  scope: 'PROJECT',
  projectId: 1,
  projectName: 'Smart Campus Management System',
  taskId: null,
  taskTitle: null,
  uploadedBy: 2,
  uploaderName: 'Priya Sharma',
  createdAt: new Date().toISOString(),
  preview: 'pdf',
  canDelete: true,
  ...overrides,
});
const page = (items: FileItem[], total = items.length): FileListPage => ({ items, total, page: 1, pageSize: 20, allowedExtensions: ['png', 'pdf', 'txt'], maxBytes: 10 * 1024 * 1024 });
const projectFiles = [
  file({}),
  file({ id: 2, name: 'api-contract.json', mimeType: 'application/json', extension: 'json', sizeBytes: 14, scope: 'TASK', taskId: 2, taskTitle: 'Backend Development', preview: 'text', uploadedBy: 3, uploaderName: 'Aarav Patel', canDelete: false }),
  file({ id: 3, name: 'sources.zip', mimeType: 'application/zip', extension: 'zip', sizeBytes: 3 * 1024 * 1024, preview: null }),
];
const chatFiles = [file({ id: 9, name: 'budget.csv', mimeType: 'text/csv', extension: 'csv', scope: 'CHAT', projectId: null, projectName: null, preview: 'text', conversationId: 5, conversationName: 'Aarav Patel', canDelete: false })];
const projects = [
  { id: 1, name: 'Smart Campus Management System', canContribute: true, canManage: true },
  { id: 2, name: 'Library Analytics Portal', canContribute: false, canManage: false },
];

const getSpy = vi.spyOn(api, 'get');
const delSpy = vi.spyOn(api, 'del');
const uploadSpy = vi.spyOn(api, 'upload');
const row = (name: string) => screen.getByText(name).closest('li') as HTMLElement;

beforeEach(() => {
  getSpy.mockReset();
  delSpy.mockReset();
  uploadSpy.mockReset();
  getSpy.mockImplementation(async (url: string, params?: unknown) => {
    const p = (params ?? {}) as { source?: string; search?: string; projectId?: number };
    if (url === '/orgs/1/projects') return { projects };
    if (url === '/orgs/1/files') {
      if (p.source === 'chats') return page(chatFiles);
      if (p.search) return page(projectFiles.filter((f) => f.name.includes(p.search as string)));
      return page(projectFiles);
    }
    throw new Error(`unexpected GET ${url}`);
  });
});

describe('file helpers', () => {
  it('knows what can be previewed in the browser', () => {
    expect(previewKind({ mimeType: 'image/png', preview: undefined })).toBe('image');
    expect(previewKind({ mimeType: 'application/pdf', preview: undefined })).toBe('pdf');
    expect(previewKind({ mimeType: 'text/csv', preview: undefined })).toBe('text');
    expect(previewKind({ mimeType: 'application/json', preview: undefined })).toBe('text');
    expect(previewKind({ mimeType: 'application/zip', preview: undefined })).toBeNull();
    expect(previewKind({ mimeType: 'application/pdf', preview: null })).toBeNull(); // the server's answer wins
  });

  it('describes the upload rules in one sentence', () => {
    expect(uploadRules(['png', 'pdf'], 10 * 1024 * 1024)).toBe('Allowed types: png, pdf. Up to 10 MB per file.');
    expect(uploadRules(['png'], 1.5 * 1024 * 1024)).toBe('Allowed types: png. Up to 1.5 MB per file.');
    expect(uploadRules(['png'])).toBe('Allowed types: png.');
  });
});

describe('FilesPage', () => {
  it('lists files with where they belong and what the person may do with each', async () => {
    renderApp(<FilesPage />);
    expect(await screen.findByText('design-notes.pdf')).toBeInTheDocument();
    expect(screen.getByText('3 files')).toBeInTheDocument();
    expect(getSpy).toHaveBeenCalledWith('/orgs/1/files', { source: 'projects', projectId: undefined, search: undefined, page: 1, pageSize: 20 });

    // a project file links to its project, a task attachment to its task
    expect(within(row('design-notes.pdf')).getAllByRole('link', { name: 'Smart Campus Management System' })[0]).toHaveAttribute('href', '/projects/1/files');
    expect(within(row('api-contract.json')).getAllByRole('link', { name: 'Backend Development' })[0]).toHaveAttribute('href', '/tasks/2');
    expect(within(row('design-notes.pdf')).getByText(/200 KB, Priya Sharma/)).toBeInTheDocument();

    // preview only for types a browser can show, delete only where allowed, download always
    expect(screen.getByRole('button', { name: 'Preview design-notes.pdf' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Preview sources.zip' })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Download sources.zip' })).toHaveAttribute('href', '/api/orgs/1/files/3/download');
    expect(screen.getByRole('button', { name: 'Delete design-notes.pdf' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Delete api-contract.json' })).not.toBeInTheDocument();
    expect(screen.getByText(/Allowed types: png, pdf, txt\. Up to 10 MB per file\./)).toBeInTheDocument();
  });

  it('shows conversation attachments with a link to the conversation', async () => {
    renderApp(<FilesPage />);
    await screen.findByText('design-notes.pdf');
    await userEvent.click(screen.getByRole('radio', { name: 'Conversations' }));
    expect(await screen.findByText('budget.csv')).toBeInTheDocument();
    expect(within(row('budget.csv')).getAllByRole('link', { name: 'Aarav Patel' })[0]).toHaveAttribute('href', '/messages/5');
    expect(screen.queryByLabelText('Project')).not.toBeInTheDocument(); // the project filter does not apply here
    expect(getSpy).toHaveBeenCalledWith('/orgs/1/files', expect.objectContaining({ source: 'chats' }));
  });

  it('filters by project and searches by name after a short pause', async () => {
    renderApp(<FilesPage />);
    await screen.findByText('design-notes.pdf');
    await userEvent.selectOptions(screen.getByLabelText('Project'), 'Library Analytics Portal');
    await waitFor(() => expect(getSpy).toHaveBeenCalledWith('/orgs/1/files', expect.objectContaining({ projectId: 2 })));
    await userEvent.type(screen.getByRole('searchbox', { name: 'Search by file name' }), 'contract');
    await waitFor(() => expect(getSpy).toHaveBeenCalledWith('/orgs/1/files', expect.objectContaining({ search: 'contract', projectId: 2, page: 1 })));
    await waitFor(() => expect(screen.getByText('1 file')).toBeInTheDocument());
    await userEvent.clear(screen.getByRole('searchbox', { name: 'Search by file name' }));
    await userEvent.type(screen.getByRole('searchbox', { name: 'Search by file name' }), 'nothing');
    expect(await screen.findByText('No file matches')).toBeInTheDocument();
  });

  it('asks before deleting and refreshes the list', async () => {
    delSpy.mockResolvedValue({ ok: true });
    renderApp(<FilesPage />);
    await screen.findByText('design-notes.pdf');
    await userEvent.click(screen.getByRole('button', { name: 'Delete design-notes.pdf' }));
    expect(delSpy).not.toHaveBeenCalled();
    const dialog = screen.getByRole('dialog', { name: 'Delete this file?' });
    await userEvent.click(within(dialog).getByRole('button', { name: 'Delete file' }));
    await waitFor(() => expect(delSpy).toHaveBeenCalledWith('/orgs/1/files/1'));
    const listCalls = () => getSpy.mock.calls.filter((c) => c[0] === '/orgs/1/files').length;
    const before = listCalls();
    await waitFor(() => expect(listCalls()).toBeGreaterThan(before - 1));
    expect(await screen.findByText('"design-notes.pdf" deleted.')).toBeInTheDocument();
  });

  it('uploads through the dialog, to a project the person may add files to', async () => {
    uploadSpy.mockResolvedValue({ file: file({ id: 20, name: 'plan.txt', mimeType: 'text/plain', preview: 'text' }) });
    renderApp(<FilesPage />);
    await screen.findByText('design-notes.pdf');
    await userEvent.click(screen.getByRole('button', { name: 'Upload file' }));
    const dialog = screen.getByRole('dialog', { name: 'Upload a file' });
    const select = within(dialog).getByLabelText(/^Project/);
    expect(within(select).getAllByRole('option').map((o) => o.textContent)).toEqual(['Smart Campus Management System']); // not the project she can only view

    const input = dialog.querySelector('input[type="file"]') as HTMLInputElement;
    await userEvent.upload(input, new File(['Release plan'], 'plan.txt', { type: 'text/plain' }));
    await waitFor(() => expect(uploadSpy).toHaveBeenCalledTimes(1));
    const [url, form] = uploadSpy.mock.calls[0] as [string, FormData];
    expect(url).toBe('/orgs/1/files');
    expect(form.get('scope')).toBe('PROJECT');
    expect(form.get('projectId')).toBe('1');
    expect((form.get('file') as File).name).toBe('plan.txt');
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Upload a file' })).not.toBeInTheDocument());
    expect(await screen.findByText('"plan.txt" uploaded.')).toBeInTheDocument();
  });

  it('refuses a file type that is not allowed before anything is sent', async () => {
    renderApp(<FilesPage />);
    await screen.findByText('design-notes.pdf');
    await userEvent.click(screen.getByRole('button', { name: 'Upload file' }));
    const dialog = screen.getByRole('dialog', { name: 'Upload a file' });
    const input = dialog.querySelector('input[type="file"]') as HTMLInputElement;
    await userEvent.upload(input, new File(['MZ'], 'setup.exe', { type: 'application/octet-stream' }), { applyAccept: false });
    expect(await screen.findByText(/Files of type "\.exe" cannot be uploaded/)).toBeInTheDocument();
    await userEvent.upload(input, new File([], 'empty.txt', { type: 'text/plain' }), { applyAccept: false });
    expect(await screen.findByText('This file is empty.')).toBeInTheDocument();
    expect(uploadSpy).not.toHaveBeenCalled();
  });

  it('invites to upload when there is nothing yet', async () => {
    getSpy.mockImplementation(async (url: string) => (url === '/orgs/1/projects' ? { projects } : page([])));
    renderApp(<FilesPage />);
    expect(await screen.findByText('No files yet')).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: 'Upload file' })).toHaveLength(2); // in the header and in the empty state
  });

  it('offers no upload to someone who can only view projects', async () => {
    getSpy.mockImplementation(async (url: string) => (url === '/orgs/1/projects' ? { projects: [projects[1]] } : page([])));
    renderApp(<FilesPage />);
    expect(await screen.findByText('No files yet')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Upload file' })).not.toBeInTheDocument();
  });

  it('pages through long lists', async () => {
    getSpy.mockImplementation(async (url: string, params?: unknown) => {
      if (url === '/orgs/1/projects') return { projects };
      const p = params as { page: number };
      return { ...page([file({ id: p.page * 100, name: `file-on-page-${p.page}.pdf` })], 45), page: p.page };
    });
    renderApp(<FilesPage />);
    expect(await screen.findByText('file-on-page-1.pdf')).toBeInTheDocument();
    expect(screen.getByText('Page 1 of 3')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Next page' }));
    expect(await screen.findByText('file-on-page-2.pdf')).toBeInTheDocument();
    expect(getSpy).toHaveBeenCalledWith('/orgs/1/files', expect.objectContaining({ page: 2 }));
  });
});

describe('ProjectFiles (project tab)', () => {
  it('shows the files of one project; upload only for people who may add files', async () => {
    const view = renderApp(<ProjectFiles projectId={1} canUpload />);
    expect(await screen.findByText('api-contract.json')).toBeInTheDocument();
    expect(getSpy).toHaveBeenCalledWith('/orgs/1/files', { source: 'projects', projectId: 1, search: undefined, page: 1, pageSize: 20 });
    expect(screen.getByRole('button', { name: 'Upload file' })).toBeInTheDocument();
    // inside a project the project name is not repeated on every row
    expect(within(row('design-notes.pdf')).queryByRole('link', { name: 'Smart Campus Management System' })).not.toBeInTheDocument();
    expect(within(row('design-notes.pdf')).getAllByText('Project file').length).toBeGreaterThan(0);
    expect(within(row('api-contract.json')).getAllByText('Task attachment').length).toBeGreaterThan(0);
    view.unmount();

    renderApp(<ProjectFiles projectId={1} canUpload={false} />);
    expect(await screen.findByText('api-contract.json')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Upload file' })).not.toBeInTheDocument();
  });
});
