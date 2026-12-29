/**
 * Multipart upload parsing. The file is kept in memory (size-limited) so its real content can be
 * validated before anything is written to disk.
 */
import multer from 'multer';
import { maxUploadBytes } from '../services/file.service';

export const singleFile = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: maxUploadBytes(), files: 1, fields: 10 },
}).single('file');
