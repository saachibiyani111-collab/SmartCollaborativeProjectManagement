/**
 * Secure file sharing: validated uploads, permission-checked downloads, task / chat / project files.
 *
 *  - extension must be on the allow-list
 *  - declared MIME type must fit the extension
 *  - real content is checked (magic bytes for binary formats, valid UTF-8 for text)
 *  - size limit (MAX_UPLOAD_MB)
 *  - the stored file name is generated on the server; the original name is only metadata
 *  - files are never served from a public folder: every download goes through a permission check
 */
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { env } from '../config/env';
import { chatRepo } from '../repositories/chat.repo';
import { FileRow, FileScope, fileRepo } from '../repositories/file.repo';
import { realtime } from '../sockets/realtime';
import type { OrgContext, SessionUser } from '../types';
import { badRequest, forbidden, notFound, tooLarge } from '../utils/errors';
import { accessibleProjectIds, projectAccess, requireProject, requireTask } from './access.service';
import { logActivity } from './activity.service';
import { listConversations, requireConversation } from './chat.service';
import { projectRepo } from '../repositories/project.repo';
import { purgeFiles, removeStoredFile, storagePath } from './storage.service';

type Preview = 'image' | 'pdf' | 'text' | null;

interface FileType {
  mime: string; // canonical type that is stored and served
  accepted: string[]; // MIME types a browser may declare for this extension
  preview: Preview;
  check: (buffer: Buffer) => boolean;
}

const startsWith = (bytes: number[]) => (b: Buffer) => bytes.every((v, i) => b[i] === v);
const isZip = startsWith([0x50, 0x4b, 0x03, 0x04]);
const isOle = startsWith([0xd0, 0xcf, 0x11, 0xe0]);

/** Text files must be valid UTF-8 without NUL bytes. */
function isText(buffer: Buffer): boolean {
  if (buffer.includes(0)) return false;
  try {
    new TextDecoder('utf-8', { fatal: true }).decode(buffer);
    return true;
  } catch {
    return false;
  }
}

const LOOSE_TEXT = ['text/plain', 'application/octet-stream', ''];
const OPENXML = 'application/vnd.openxmlformats-officedocument';

export const FILE_TYPES: Record<string, FileType> = {
  png: { mime: 'image/png', accepted: ['image/png'], preview: 'image', check: startsWith([0x89, 0x50, 0x4e, 0x47]) },
  jpg: { mime: 'image/jpeg', accepted: ['image/jpeg', 'image/pjpeg'], preview: 'image', check: startsWith([0xff, 0xd8, 0xff]) },
  jpeg: { mime: 'image/jpeg', accepted: ['image/jpeg', 'image/pjpeg'], preview: 'image', check: startsWith([0xff, 0xd8, 0xff]) },
  gif: { mime: 'image/gif', accepted: ['image/gif'], preview: 'image', check: (b) => b.subarray(0, 4).toString('latin1') === 'GIF8' },
  webp: {
    mime: 'image/webp',
    accepted: ['image/webp'],
    preview: 'image',
    check: (b) => b.subarray(0, 4).toString('latin1') === 'RIFF' && b.subarray(8, 12).toString('latin1') === 'WEBP',
  },
  pdf: { mime: 'application/pdf', accepted: ['application/pdf'], preview: 'pdf', check: (b) => b.subarray(0, 5).toString('latin1') === '%PDF-' },
  txt: { mime: 'text/plain', accepted: LOOSE_TEXT, preview: 'text', check: isText },
  md: { mime: 'text/markdown', accepted: ['text/markdown', 'text/x-markdown', ...LOOSE_TEXT], preview: 'text', check: isText },
  csv: { mime: 'text/csv', accepted: ['text/csv', 'application/vnd.ms-excel', 'application/csv', ...LOOSE_TEXT], preview: 'text', check: isText },
  json: { mime: 'application/json', accepted: ['application/json', ...LOOSE_TEXT], preview: 'text', check: isText },
  doc: { mime: 'application/msword', accepted: ['application/msword', 'application/octet-stream'], preview: null, check: isOle },
  docx: { mime: `${OPENXML}.wordprocessingml.document`, accepted: [`${OPENXML}.wordprocessingml.document`, 'application/octet-stream'], preview: null, check: isZip },
  xls: { mime: 'application/vnd.ms-excel', accepted: ['application/vnd.ms-excel', 'application/octet-stream'], preview: null, check: isOle },
  xlsx: { mime: `${OPENXML}.spreadsheetml.sheet`, accepted: [`${OPENXML}.spreadsheetml.sheet`, 'application/octet-stream'], preview: null, check: isZip },
  ppt: { mime: 'application/vnd.ms-powerpoint', accepted: ['application/vnd.ms-powerpoint', 'application/octet-stream'], preview: null, check: isOle },
  pptx: { mime: `${OPENXML}.presentationml.presentation`, accepted: [`${OPENXML}.presentationml.presentation`, 'application/octet-stream'], preview: null, check: isZip },
  zip: { mime: 'application/zip', accepted: ['application/zip', 'application/x-zip-compressed', 'application/octet-stream'], preview: null, check: isZip },
};

export const ALLOWED_EXTENSIONS = Object.keys(FILE_TYPES);
export const maxUploadBytes = () => Math.floor(env.MAX_UPLOAD_MB * 1024 * 1024);

/** Keeps only the last path segment and removes characters that are unsafe in file names. */
export function sanitizeFileName(name: string): string {
  const base = name.replace(/\\/g, '/').split('/').pop() ?? 'file';
  // eslint-disable-next-line no-control-regex
  const clean = base.replace(/[\u0000-\u001f\u007f<>:"|?*]/g, '').trim().replace(/^\.+/, '');
  return (clean || 'file').slice(-200);
}

export interface IncomingFile {
  originalname: string;
  mimetype: string;
  size: number;
  buffer: Buffer;
}

/** Validates an upload and returns the canonical type information. Throws a user-readable error. */
export function validateUpload(file: IncomingFile): { originalName: string; extension: string; mime: string } {
  const originalName = sanitizeFileName(file.originalname);
  const extension = path.extname(originalName).slice(1).toLowerCase();
  const type = FILE_TYPES[extension];
  if (!type) {
    throw badRequest(`Files of type ".${extension || 'unknown'}" are not allowed. Allowed: ${ALLOWED_EXTENSIONS.join(', ')}.`);
  }
  if (file.size <= 0 || file.buffer.length === 0) throw badRequest('The file is empty.');
  if (file.size > maxUploadBytes()) throw tooLarge(`The file is larger than ${env.MAX_UPLOAD_MB} MB.`);
  const declared = (file.mimetype || '').toLowerCase().split(';')[0].trim();
  if (!type.accepted.includes(declared)) {
    throw badRequest(`The file type "${declared || 'unknown'}" does not match the ".${extension}" extension.`);
  }
  if (!type.check(file.buffer)) {
    throw badRequest(`The content of this file is not a valid .${extension} file.`);
  }
  return { originalName, extension, mime: type.mime };
}

export function toPublic(f: FileRow) {
  return {
    id: f.id,
    name: f.originalName,
    mimeType: f.mimeType,
    extension: f.extension,
    sizeBytes: f.sizeBytes,
    scope: f.scope,
    projectId: f.projectId,
    projectName: f.projectName,
    taskId: f.taskId,
    taskTitle: f.taskTitle,
    uploadedBy: f.uploadedBy,
    uploaderName: f.uploaderName,
    createdAt: f.createdAt,
    preview: FILE_TYPES[f.extension]?.preview ?? null,
  };
}

// ---------------------------------------------------------------- upload
export async function uploadFile(
  org: OrgContext,
  user: SessionUser,
  file: IncomingFile | undefined,
  target: { scope: FileScope; projectId?: number; taskId?: number; conversationId?: number },
) {
  if (!file) throw badRequest('Please choose a file to upload.');
  const checked = validateUpload(file);

  let projectId: number | null = null;
  let taskTitle: string | null = null;
  if (target.scope === 'TASK') {
    if (!target.taskId) throw badRequest('A task is required for a task attachment.');
    const found = await requireTask(org.id, user.id, org.role, target.taskId, 'contribute');
    projectId = found.project.id;
    taskTitle = found.task.title;
  } else if (target.scope === 'PROJECT') {
    if (!target.projectId) throw badRequest('A project is required for a project file.');
    projectId = (await requireProject(org.id, user.id, org.role, target.projectId, 'contribute')).project.id;
  } else {
    if (!target.conversationId) throw badRequest('A conversation is required for a chat attachment.');
    await requireConversation(org, user, target.conversationId);
  }

  const storedName = `${crypto.randomUUID()}.${checked.extension}`;
  const fullPath = storagePath(org.id, storedName);
  await fs.mkdir(path.dirname(fullPath), { recursive: true });
  await fs.writeFile(fullPath, file.buffer, { flag: 'wx' });

  let fileId: number;
  try {
    fileId = await fileRepo.create({
      orgId: org.id,
      projectId,
      uploadedBy: user.id,
      originalName: checked.originalName,
      storedName,
      mimeType: checked.mime,
      extension: checked.extension,
      sizeBytes: file.size,
      scope: target.scope,
    });
    if (target.scope === 'TASK' && target.taskId) await fileRepo.attachToTask(target.taskId, fileId);
  } catch (err) {
    await fs.rm(fullPath, { force: true }); // no orphan file when the database insert fails
    throw err;
  }

  if (projectId) {
    await logActivity({
      orgId: org.id,
      projectId,
      taskId: target.scope === 'TASK' ? target.taskId : null,
      actorId: user.id,
      action: 'file.uploaded',
      summary: `${user.fullName} uploaded "${checked.originalName}"${taskTitle ? ` to "${taskTitle}"` : ''}`,
    });
    realtime.toProject(projectId, 'files:changed', { projectId, taskId: target.taskId ?? null });
    if (target.scope === 'TASK' && target.taskId) realtime.toProject(projectId, 'task:updated', { projectId, taskId: target.taskId });
  }
  return toPublic((await fileRepo.findById(fileId)) as FileRow);
}

// ---------------------------------------------------------------- access
/** Loads a file and proves that the user may read it. Anything else is "not found". */
export async function requireFile(org: OrgContext, user: SessionUser, fileId: number): Promise<{ file: FileRow; canDelete: boolean }> {
  const file = await fileRepo.findById(fileId);
  if (!file || file.organizationId !== org.id) throw notFound('File');

  if (file.scope === 'CHAT') {
    const conversations = await fileRepo.conversationsOfFile(fileId);
    let allowed = file.uploadedBy === user.id && conversations.length === 0; // uploaded, not sent yet
    for (const conversationId of conversations) {
      if (await chatRepo.membership(conversationId, user.id)) {
        allowed = true;
        break;
      }
    }
    if (!allowed) throw notFound('File');
    return { file, canDelete: file.uploadedBy === user.id || org.role === 'ADMIN' };
  }

  if (!file.projectId) throw notFound('File');
  const project = await projectRepo.findInOrg(org.id, file.projectId);
  if (!project) throw notFound('File');
  const access = await projectAccess(user.id, org.role, project);
  if (!access.canView) throw notFound('File');
  return { file, canDelete: access.canManage || file.uploadedBy === user.id };
}

export async function openFile(org: OrgContext, user: SessionUser, fileId: number) {
  const { file } = await requireFile(org, user, fileId);
  const fullPath = storagePath(file.organizationId, file.storedName);
  try {
    await fs.access(fullPath);
  } catch {
    throw notFound('File');
  }
  return { file, fullPath, preview: FILE_TYPES[file.extension]?.preview ?? null };
}

export async function deleteFile(org: OrgContext, user: SessionUser, fileId: number) {
  const { file, canDelete } = await requireFile(org, user, fileId);
  if (!canDelete) throw forbidden('Only the uploader or a project manager can delete this file.');
  await fileRepo.delete(fileId);
  await removeStoredFile(file.organizationId, file.storedName);
  if (file.projectId) {
    await logActivity({ orgId: org.id, projectId: file.projectId, taskId: file.taskId, actorId: user.id, action: 'file.deleted', summary: `${user.fullName} deleted "${file.originalName}"` });
    realtime.toProject(file.projectId, 'files:changed', { projectId: file.projectId, taskId: file.taskId });
    if (file.taskId) realtime.toProject(file.projectId, 'task:updated', { projectId: file.projectId, taskId: file.taskId });
  }
}

/**
 * Housekeeping: a file that was attached in the message box but never sent (the tab was closed)
 * would stay in storage for ever. Such uploads are removed after a day.
 */
export async function purgeUnsentChatUploads(olderThanHours = 24): Promise<number> {
  const ids = await fileRepo.staleUnsentChatFiles(olderThanHours);
  await purgeFiles(ids);
  return ids.length;
}

// ---------------------------------------------------------------- listing
export async function listFiles(
  org: OrgContext,
  user: SessionUser,
  opts: { projectId?: number; source: 'projects' | 'chats'; search?: string; limit: number; offset: number },
) {
  if (opts.source === 'chats') {
    // Only conversations the person belongs to; their names are the ones this person sees in Messages.
    const conversations = new Map((await listConversations(org, user)).map((c) => [c.id, c.name]));
    const { rows, total } = await fileRepo.listForConversations(org.id, [...conversations.keys()], opts);
    const sharedIn = await fileRepo.conversationsOfFiles(rows.map((f) => f.id));
    return {
      files: rows.map((f) => {
        const conversationId = (sharedIn.get(f.id) ?? []).find((id) => conversations.has(id)) ?? null;
        return {
          ...toPublic(f),
          conversationId,
          conversationName: conversationId ? (conversations.get(conversationId) ?? null) : null,
          canDelete: f.uploadedBy === user.id || org.role === 'ADMIN',
        };
      }),
      total,
    };
  }
  let projectIds = await accessibleProjectIds(org.id, user.id, org.role, 'view');
  if (opts.projectId) projectIds = projectIds.includes(opts.projectId) ? [opts.projectId] : [];
  const manageable = new Set(await accessibleProjectIds(org.id, user.id, org.role, 'manage'));
  const { rows, total } = await fileRepo.listForProjects(org.id, projectIds, opts);
  return {
    files: rows.map((f) => ({ ...toPublic(f), canDelete: f.uploadedBy === user.id || (f.projectId !== null && manageable.has(f.projectId)) })),
    total,
  };
}
