import type { Request, Response } from 'express';
import * as fileService from '../services/file.service';
import { authOf, idParam, orgOf, paging, parseInput } from '../utils/http';
import { fileListQuery, uploadFields } from '../validators/work.schema';

/** RFC 5987 file name for Content-Disposition (keeps non-ASCII names intact). */
function disposition(kind: 'attachment' | 'inline', name: string): string {
  const ascii = name.replace(/[^\x20-\x7e]/g, '_').replace(/["\\]/g, '_');
  return `${kind}; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(name)}`;
}

/**
 * The path is built by the server from a generated name, so a folder whose name starts with a dot
 * (for example UPLOAD_DIR=/srv/.data/uploads) is fine. Without this option Express answers
 * "not found" for every file below such a folder.
 */
const SEND_OPTIONS = { dotfiles: 'allow' as const };

export const fileController = {
  async list(req: Request, res: Response) {
    const { page, pageSize, limit, offset } = paging(req.query);
    const filter = parseInput(fileListQuery, req.query);
    const result = await fileService.listFiles(orgOf(req), authOf(req).user, { ...filter, limit, offset });
    res.json({ items: result.files, total: result.total, page, pageSize, allowedExtensions: fileService.ALLOWED_EXTENSIONS, maxBytes: fileService.maxUploadBytes() });
  },

  async upload(req: Request, res: Response) {
    const target = parseInput(uploadFields, req.body);
    const file = await fileService.uploadFile(orgOf(req), authOf(req).user, req.file, target);
    res.status(201).json({ file });
  },

  async download(req: Request, res: Response) {
    const { file, fullPath } = await fileService.openFile(orgOf(req), authOf(req).user, idParam(req, 'fileId'));
    res.setHeader('Content-Type', file.mimeType);
    res.setHeader('Content-Disposition', disposition('attachment', file.originalName));
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'private, no-store');
    res.sendFile(fullPath, SEND_OPTIONS);
  },

  /** Inline preview for images, PDF and text only; everything else is offered as a download. */
  async preview(req: Request, res: Response) {
    const { file, fullPath, preview } = await fileService.openFile(orgOf(req), authOf(req).user, idParam(req, 'fileId'));
    const contentType = preview === 'text' ? 'text/plain; charset=utf-8' : file.mimeType;
    res.setHeader('Content-Type', preview ? contentType : 'application/octet-stream');
    res.setHeader('Content-Disposition', disposition(preview ? 'inline' : 'attachment', file.originalName));
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Security-Policy', "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; sandbox");
    res.setHeader('Cache-Control', 'private, no-store');
    res.sendFile(fullPath, SEND_OPTIONS);
  },

  async remove(req: Request, res: Response) {
    await fileService.deleteFile(orgOf(req), authOf(req).user, idParam(req, 'fileId'));
    res.json({ ok: true });
  },
};
