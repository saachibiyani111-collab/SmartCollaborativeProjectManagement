/**
 * Secure file sharing: upload validation, storage, permission-checked downloads, deletion and
 * housekeeping. Runs against the real Express app, MySQL and a temporary upload folder.
 * (The test configuration limits uploads to 1 MB.)
 */
import fs from 'node:fs';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { runMonitorCycle } from '../../src/jobs/monitors';
import { purgeUnsentChatUploads, sanitizeFileName, validateUpload } from '../../src/services/file.service';
import { storagePath } from '../../src/services/storage.service';
import { Agent, agent as visitor, closeDatabase, db, demo, env, registerWithOrg, resetDatabase } from '../helpers';

const ORG = '/api/orgs/1';
const iso = (daysFromToday: number) => new Date(Date.now() + daysFromToday * 86_400_000).toISOString().slice(0, 10);
let manager: Agent; // manager of project 1
let aarav: Agent; // contributor in project 1
let meera: Agent; // contributor in project 1
let kabir: Agent; // project manager of project 2, not in project 1
let ishita: Agent; // project 2 only
let admin: Agent;
let outsider: Agent; // another organization
let outsiderOrg = 0;

// ---- small real files
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
const JPG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]), Buffer.from('JFIF\0'), Buffer.alloc(32, 1)]);
const PDF = Buffer.from('%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\ntrailer\n<< /Root 1 0 R >>\n%%EOF\n');
const ZIP = Buffer.concat([Buffer.from([0x50, 0x4b, 0x03, 0x04]), Buffer.alloc(40, 0)]);
const TEXT = Buffer.from('Release plan\n- freeze on Friday\n');

function upload(agent: Agent, fields: Record<string, string | number>, name: string, content: Buffer, contentType: string, base = ORG) {
  let req = agent.post(`${base}/files`);
  for (const [key, value] of Object.entries(fields)) req = req.field(key, String(value));
  return req.attach('file', content, { filename: name, contentType });
}
const toProject = (agent: Agent, name: string, content: Buffer, contentType: string, projectId = 1) => upload(agent, { scope: 'PROJECT', projectId }, name, content, contentType);
const storedNameOf = async (fileId: number) => (await db.one<{ storedName: string }>('SELECT stored_name AS storedName FROM files WHERE file_id = ?', [fileId]))?.storedName ?? null;
const onDisk = (storedName: string, orgId = 1) => fs.existsSync(path.join(env.uploadDir, String(orgId), storedName));

beforeAll(async () => {
  await resetDatabase();
  [manager, aarav, meera, kabir, ishita, admin] = await Promise.all([demo.manager(), demo.aarav(), demo.meera(), demo.kabir(), demo.ishita(), demo.admin()]);
  const other = await registerWithOrg('Olivia Outsider', 'olivia@other.example', 'Other Company');
  outsider = other.agent;
  outsiderOrg = other.orgId;
});

afterAll(async () => {
  await closeDatabase();
});

describe('upload validation', () => {
  it('cleans the original file name and never trusts it as a path', () => {
    expect(sanitizeFileName('../../etc/passwd.txt')).toBe('passwd.txt');
    expect(sanitizeFileName('C:\\Users\\me\\report final.pdf')).toBe('report final.pdf');
    expect(sanitizeFileName('..\\..\\secret.md')).toBe('secret.md');
    expect(sanitizeFileName('...hidden.txt')).toBe('hidden.txt');
    expect(sanitizeFileName('bad<name>:"|?*.txt')).toBe('badname.txt');
    expect(sanitizeFileName('line\nbreak\u0000.txt')).toBe('linebreak.txt');
    expect(sanitizeFileName('')).toBe('file');
    expect(sanitizeFileName('a'.repeat(300) + '.pdf')).toHaveLength(200);
    expect(sanitizeFileName('a'.repeat(300) + '.pdf').endsWith('.pdf')).toBe(true);
    expect(() => storagePath(1, '../../../etc/passwd')).toThrow('Invalid file path.');
    expect(() => storagePath(1, '..')).toThrow('Invalid file path.');
    expect(storagePath(1, 'abc.txt')).toBe(path.join(env.uploadDir, '1', 'abc.txt'));
  });

  it('checks extension, declared type, real content and size', () => {
    const check = (originalname: string, mimetype: string, buffer: Buffer, size = buffer.length) => () => validateUpload({ originalname, mimetype, buffer, size });
    expect(check('photo.png', 'image/png', PNG)()).toEqual({ originalName: 'photo.png', extension: 'png', mime: 'image/png' });
    expect(check('PHOTO.JPG', 'image/jpeg', JPG)().mime).toBe('image/jpeg');
    expect(check('notes.md', 'application/octet-stream', TEXT)().mime).toBe('text/markdown');
    expect(check('table.csv', 'application/vnd.ms-excel', Buffer.from('a,b\n1,2\n'))().mime).toBe('text/csv');
    expect(check('archive.zip', 'application/x-zip-compressed', ZIP)().mime).toBe('application/zip');
    expect(check('deck.pptx', 'application/octet-stream', ZIP)().extension).toBe('pptx');

    expect(check('tool.exe', 'application/octet-stream', Buffer.from('MZ'))).toThrow('Files of type ".exe" are not allowed.');
    expect(check('page.html', 'text/html', Buffer.from('<script>alert(1)</script>'))).toThrow('Files of type ".html" are not allowed.');
    expect(check('image.svg', 'image/svg+xml', Buffer.from('<svg onload="alert(1)"/>'))).toThrow('Files of type ".svg" are not allowed.');
    expect(check('script.js', 'text/javascript', Buffer.from('alert(1)'))).toThrow('are not allowed');
    expect(check('noextension', 'text/plain', TEXT)).toThrow('Files of type ".unknown" are not allowed.');
    expect(check('double.png.exe', 'image/png', PNG)).toThrow('Files of type ".exe" are not allowed.');
    // the declared type must fit the extension
    expect(check('photo.png', 'text/html', PNG)).toThrow('The file type "text/html" does not match the ".png" extension.');
    expect(check('report.pdf', 'image/png', PDF)).toThrow('does not match the ".pdf" extension');
    // the content must be what the extension says
    expect(check('photo.png', 'image/png', Buffer.from('<html><script>alert(1)</script></html>'))).toThrow('The content of this file is not a valid .png file.');
    expect(check('report.pdf', 'application/pdf', PNG)).toThrow('not a valid .pdf file');
    expect(check('sheet.xlsx', 'application/octet-stream', Buffer.from('plain text'))).toThrow('not a valid .xlsx file');
    expect(check('notes.txt', 'text/plain', Buffer.from([0x48, 0x00, 0x49]))).toThrow('not a valid .txt file'); // binary content
    expect(check('notes.txt', 'text/plain', Buffer.from([0xff, 0xfe, 0xfd]))).toThrow('not a valid .txt file'); // not UTF-8
    expect(check('empty.txt', 'text/plain', Buffer.alloc(0))).toThrow('The file is empty.');
    expect(check('big.txt', 'text/plain', TEXT, 5 * 1024 * 1024)).toThrow('larger than');
  });

  it('refuses bad uploads over HTTP and stores nothing', async () => {
    const before = (await db.one<{ n: number }>('SELECT COUNT(*) AS n FROM files'))?.n;
    const wrongType = await toProject(manager, 'tool.exe', Buffer.from('MZ fake'), 'application/octet-stream');
    expect(wrongType.status).toBe(400);
    expect(wrongType.body.error.message).toContain('Files of type ".exe" are not allowed');
    expect((await toProject(manager, 'fake.png', Buffer.from('not an image'), 'image/png')).status).toBe(400);
    expect((await toProject(manager, 'renamed.pdf', PNG, 'application/pdf')).status).toBe(400);
    expect((await toProject(manager, 'empty.txt', Buffer.alloc(0), 'text/plain')).status).toBe(400);

    const tooBig = await toProject(manager, 'huge.txt', Buffer.alloc(1024 * 1024 + 10, 0x61), 'text/plain');
    expect(tooBig.status).toBe(413);
    expect(tooBig.body.error.code).toBe('TOO_LARGE');

    const noFile = await manager.post(`${ORG}/files`).field('scope', 'PROJECT').field('projectId', '1');
    expect(noFile.status).toBe(400);
    expect(noFile.body.error.message).toBe('Please choose a file to upload.');
    expect((await upload(manager, { scope: 'SOMEWHERE', projectId: 1 }, 'a.txt', TEXT, 'text/plain')).status).toBe(400);
    expect((await upload(manager, { scope: 'PROJECT' }, 'a.txt', TEXT, 'text/plain')).status).toBe(400); // no project
    expect((await upload(manager, { scope: 'TASK' }, 'a.txt', TEXT, 'text/plain')).status).toBe(400);
    expect((await upload(manager, { scope: 'CHAT' }, 'a.txt', TEXT, 'text/plain')).status).toBe(400);

    expect((await db.one<{ n: number }>('SELECT COUNT(*) AS n FROM files'))?.n).toBe(before);
    const folder = path.join(env.uploadDir, '1');
    expect(fs.existsSync(folder) ? fs.readdirSync(folder) : []).toEqual([]);
  });

  it('needs a session', async () => {
    expect((await upload(visitor(), { scope: 'PROJECT', projectId: 1 }, 'a.txt', TEXT, 'text/plain')).status).toBe(401);
    expect((await visitor().get(`${ORG}/files`)).status).toBe(401);
    expect((await visitor().get(`${ORG}/files/1/download`)).status).toBe(401);
  });
});

describe('project and task files', () => {
  let textId = 0;
  let pngId = 0;
  let pdfId = 0;
  let zipId = 0;
  let taskFileId = 0;

  it('stores a file under a generated name, outside any public folder', async () => {
    const res = await toProject(manager, '../../Release plan.txt', TEXT, 'text/plain');
    expect(res.status).toBe(201);
    textId = res.body.file.id;
    expect(res.body.file).toMatchObject({ name: 'Release plan.txt', mimeType: 'text/plain', extension: 'txt', sizeBytes: TEXT.length, scope: 'PROJECT', projectId: 1, uploaderName: 'Priya Sharma', preview: 'text' });
    expect(res.body.file).not.toHaveProperty('storedName'); // the place on disk is never told to the browser

    const stored = (await storedNameOf(textId)) as string;
    expect(stored).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.txt$/);
    expect(fs.readFileSync(path.join(env.uploadDir, '1', stored))).toEqual(TEXT);
    // the upload folder is not served: only the API, after a permission check, hands out a file
    expect((await manager.get(`/uploads/1/${stored}`)).status).toBe(404);
    expect((await manager.get(`/api/uploads/1/${stored}`)).status).toBe(404);

    pngId = (await toProject(manager, 'diagram.png', PNG, 'image/png')).body.file.id;
    pdfId = (await toProject(aarav, 'spec.pdf', PDF, 'application/pdf')).body.file.id;
    zipId = (await toProject(aarav, 'sources.zip', ZIP, 'application/zip')).body.file.id;
    const activity = (await manager.get(`${ORG}/projects/1/activity`)).body;
    expect(JSON.stringify(activity)).toContain('Priya Sharma uploaded \\"Release plan.txt\\"');
  });

  it('downloads the exact bytes with safe headers', async () => {
    const res = await aarav.get(`${ORG}/files/${textId}/download`).buffer(true).parse((r, cb) => {
      const chunks: Buffer[] = [];
      r.on('data', (c: Buffer) => chunks.push(c));
      r.on('end', () => cb(null, Buffer.concat(chunks)));
    });
    expect(res.status).toBe(200);
    expect(res.body).toEqual(TEXT);
    expect(res.headers['content-type']).toContain('text/plain');
    expect(res.headers['content-disposition']).toBe(`attachment; filename="Release plan.txt"; filename*=UTF-8''Release%20plan.txt`);
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['cache-control']).toBe('private, no-store');
  });

  it('previews images, PDF and text inline and locks the response down; other types are downloads', async () => {
    const image = await aarav.get(`${ORG}/files/${pngId}/preview`);
    expect(image.status).toBe(200);
    expect(image.headers['content-type']).toBe('image/png');
    expect(image.headers['content-disposition']).toContain('inline; filename="diagram.png"');
    expect(image.headers['content-security-policy']).toBe("default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; sandbox");
    expect(image.headers['x-content-type-options']).toBe('nosniff');

    const pdf = await aarav.get(`${ORG}/files/${pdfId}/preview`);
    expect(pdf.headers['content-type']).toBe('application/pdf');
    expect(pdf.headers['content-disposition']).toContain('inline;');

    const text = await aarav.get(`${ORG}/files/${textId}/preview`);
    expect(text.headers['content-type']).toBe('text/plain; charset=utf-8');
    expect(text.text).toContain('freeze on Friday');

    const zip = await aarav.get(`${ORG}/files/${zipId}/preview`);
    expect(zip.headers['content-type']).toBe('application/octet-stream');
    expect(zip.headers['content-disposition']).toContain('attachment;');
  });

  it('a markdown or JSON file is shown as plain text, never as a page', async () => {
    const md = await toProject(manager, 'readme.md', Buffer.from('# Title\n<script>alert(1)</script>\n'), 'text/markdown');
    const preview = await manager.get(`${ORG}/files/${md.body.file.id}/preview`);
    expect(preview.headers['content-type']).toBe('text/plain; charset=utf-8');
    expect(preview.headers['content-security-policy']).toContain("default-src 'none'");
    expect(preview.headers['content-security-policy']).toContain('sandbox');
    await manager.delete(`${ORG}/files/${md.body.file.id}`);
  });

  it('attaches a file to a task; the task shows it', async () => {
    const res = await upload(aarav, { scope: 'TASK', taskId: 2 }, 'api-contract.json', Buffer.from('{"version": 1}'), 'application/json');
    expect(res.status).toBe(201);
    taskFileId = res.body.file.id;
    expect(res.body.file).toMatchObject({ scope: 'TASK', projectId: 1, taskId: 2, taskTitle: 'Backend Development', preview: 'text' });
    const task = (await meera.get(`${ORG}/tasks/2`)).body;
    expect(task.attachments.map((f: { name: string }) => f.name)).toEqual(['api-contract.json']);
    expect((await upload(aarav, { scope: 'TASK', taskId: 99999 }, 'x.txt', TEXT, 'text/plain')).status).toBe(404);
  });

  it('lists files with search, paging and the right to delete', async () => {
    const all = (await manager.get(`${ORG}/files`)).body;
    expect(all.total).toBe(5);
    expect(all.items.map((f: { name: string }) => f.name)).toEqual(['api-contract.json', 'sources.zip', 'spec.pdf', 'diagram.png', 'Release plan.txt']); // newest first
    expect(all.items.every((f: { canDelete: boolean }) => f.canDelete)).toBe(true); // the manager may delete every project file
    expect(all.allowedExtensions).toContain('pdf');
    expect(all.maxBytes).toBe(1024 * 1024);

    const forAarav = (await aarav.get(`${ORG}/files`)).body.items as { name: string; canDelete: boolean }[];
    expect(forAarav.filter((f) => f.canDelete).map((f) => f.name).sort()).toEqual(['api-contract.json', 'sources.zip', 'spec.pdf']); // only his own

    expect((await manager.get(`${ORG}/files?search=SPEC`)).body.items.map((f: { name: string }) => f.name)).toEqual(['spec.pdf']);
    expect((await manager.get(`${ORG}/files?search=${encodeURIComponent('%')}`)).body.total).toBe(0); // % is not a wildcard for the user
    expect((await manager.get(`${ORG}/files?search=${encodeURIComponent('_')}`)).body.total).toBe(0);
    const page2 = (await manager.get(`${ORG}/files?page=2&pageSize=2`)).body;
    expect(page2.items.map((f: { name: string }) => f.name)).toEqual(['spec.pdf', 'diagram.png']);
    expect(page2).toMatchObject({ total: 5, page: 2, pageSize: 2 });
    expect((await manager.get(`${ORG}/files?projectId=1`)).body.total).toBe(5);
    expect((await manager.get(`${ORG}/files?projectId=2`)).body.total).toBe(0); // not her project
    expect((await manager.get(`${ORG}/files?source=elsewhere`)).status).toBe(400);
  });

  it('a file of a project is closed to people outside the project, whatever they try', async () => {
    for (const person of [kabir, ishita]) {
      expect((await person.get(`${ORG}/files/${textId}/download`)).status).toBe(404);
      expect((await person.get(`${ORG}/files/${textId}/preview`)).status).toBe(404);
      expect((await person.delete(`${ORG}/files/${textId}`)).status).toBe(404);
      expect((await person.get(`${ORG}/files?projectId=1`)).body.total).toBe(0);
      expect((await person.get(`${ORG}/files?search=Release`)).body.total).toBe(0);
      expect((await toProject(person, 'intruder.txt', TEXT, 'text/plain')).status).toBe(404);
      expect((await upload(person, { scope: 'TASK', taskId: 2 }, 'intruder.txt', TEXT, 'text/plain')).status).toBe(404);
    }
    // an administrator of the organization sees all its projects
    expect((await admin.get(`${ORG}/files/${textId}/download`)).status).toBe(200);
    expect((await admin.get(`${ORG}/files?projectId=1`)).body.total).toBe(5);
  });

  it('another organization cannot reach a file, not even through its own organization address', async () => {
    const own = `/api/orgs/${outsiderOrg}`;
    expect((await outsider.get(`${ORG}/files/${textId}/download`)).status).toBe(404); // not a member of organization 1
    expect((await outsider.get(`${own}/files/${textId}/download`)).status).toBe(404); // right organization, foreign file id
    expect((await outsider.get(`${own}/files/${textId}/preview`)).status).toBe(404);
    expect((await outsider.delete(`${own}/files/${textId}`)).status).toBe(404);
    expect((await outsider.get(`${own}/files`)).body.total).toBe(0);
    expect((await upload(outsider, { scope: 'PROJECT', projectId: 1 }, 'x.txt', TEXT, 'text/plain', own)).status).toBe(404); // project of another organization
    expect((await upload(outsider, { scope: 'TASK', taskId: 2 }, 'x.txt', TEXT, 'text/plain', own)).status).toBe(404);
    expect((await storedNameOf(textId)) !== null).toBe(true);
  });

  it('path tricks in the address do not reach the disk', async () => {
    const stored = (await storedNameOf(textId)) as string;
    for (const tail of ['..%2F..%2F..%2Fetc%2Fpasswd', `..%2F1%2F${stored}`, '%2e%2e%2f%2e%2e%2f.env', 'abc', '1e3', '-1', '0', `${textId}%00.txt`, `${textId}/../../../.env`]) {
      const res = await manager.get(`${ORG}/files/${tail}/download`);
      expect([400, 404], `download ${tail}`).toContain(res.status);
      expect(res.headers['content-disposition']).toBeUndefined();
    }
    expect((await manager.get(`${ORG}/files/${textId}/download/../../../../.env`)).status).toBe(404);
    expect((await manager.get(`${ORG}/files/..%2F..%2F.env`)).status).toBe(404);
  });

  it('a viewer may open files but not add or delete them', async () => {
    await manager.post(`${ORG}/projects/1/members`).send({ userId: 8, role: 'VIEWER' });
    expect((await ishita.get(`${ORG}/files/${textId}/download`)).status).toBe(200);
    expect((await ishita.get(`${ORG}/files?projectId=1`)).body.items.every((f: { canDelete: boolean }) => !f.canDelete)).toBe(true);
    const refused = await toProject(ishita, 'note.txt', TEXT, 'text/plain');
    expect(refused.status).toBe(403);
    expect((await upload(ishita, { scope: 'TASK', taskId: 2 }, 'note.txt', TEXT, 'text/plain')).status).toBe(403);
    expect((await ishita.delete(`${ORG}/files/${textId}`)).status).toBe(403);
    await manager.delete(`${ORG}/projects/1/members/8`);
    expect((await ishita.get(`${ORG}/files/${textId}/download`)).status).toBe(404); // access ends with the membership
  });

  it('only the uploader or a project manager deletes a file; the stored file goes too', async () => {
    const refused = await meera.delete(`${ORG}/files/${pdfId}`); // Aarav's file
    expect(refused.status).toBe(403);
    expect(refused.body.error.message).toBe('Only the uploader or a project manager can delete this file.');
    const stored = (await storedNameOf(pdfId)) as string;
    expect(onDisk(stored)).toBe(true);
    expect((await aarav.delete(`${ORG}/files/${pdfId}`)).status).toBe(200); // his own
    expect(onDisk(stored)).toBe(false);
    expect(await storedNameOf(pdfId)).toBeNull();
    expect((await aarav.get(`${ORG}/files/${pdfId}/download`)).status).toBe(404);
    expect((await aarav.delete(`${ORG}/files/${pdfId}`)).status).toBe(404);

    const zipStored = (await storedNameOf(zipId)) as string;
    expect((await manager.delete(`${ORG}/files/${zipId}`)).status).toBe(200); // the manager removes somebody else's file
    expect(onDisk(zipStored)).toBe(false);
    expect((await manager.get(`${ORG}/files`)).body.total).toBe(3);
  });

  it('a file whose stored copy is missing is reported as not found, not as a server error', async () => {
    const res = await toProject(manager, 'temp.txt', TEXT, 'text/plain');
    const stored = (await storedNameOf(res.body.file.id)) as string;
    fs.rmSync(path.join(env.uploadDir, '1', stored));
    expect((await manager.get(`${ORG}/files/${res.body.file.id}/download`)).status).toBe(404);
    expect((await manager.delete(`${ORG}/files/${res.body.file.id}`)).status).toBe(200);
  });

  it('deleting a task removes its attachments', async () => {
    const created = await manager.post(`${ORG}/projects/1/tasks`).send({ title: 'Temporary task', priority: 'LOW', complexity: 2, estimatedHours: 2, deadline: iso(20) });
    expect(created.status).toBe(201);
    const taskId = created.body.task.id;
    const file = (await upload(manager, { scope: 'TASK', taskId }, 'scratch.txt', TEXT, 'text/plain')).body.file;
    const stored = (await storedNameOf(file.id)) as string;
    expect(onDisk(stored)).toBe(true);
    expect((await manager.delete(`${ORG}/tasks/${taskId}`)).status).toBe(200);
    expect(await storedNameOf(file.id)).toBeNull();
    expect(onDisk(stored)).toBe(false);
    expect((await manager.get(`${ORG}/files/${file.id}/download`)).status).toBe(404);
    expect(await storedNameOf(taskFileId)).not.toBeNull(); // attachments of other tasks are untouched
  });
});

describe('chat attachments', () => {
  let directId = 0;
  let fileId = 0;

  it('an upload for a conversation is private to the uploader until it is sent', async () => {
    directId = (await aarav.post(`${ORG}/conversations/direct`).send({ userId: 4 })).body.conversation.id;
    const res = await upload(aarav, { scope: 'CHAT', conversationId: directId }, 'budget.csv', Buffer.from('item,cost\nserver,120\n'), 'text/csv');
    expect(res.status).toBe(201);
    fileId = res.body.file.id;
    expect(res.body.file).toMatchObject({ scope: 'CHAT', projectId: null, preview: 'text' });
    expect((await aarav.get(`${ORG}/files/${fileId}/download`)).status).toBe(200);
    expect((await meera.get(`${ORG}/files/${fileId}/download`)).status).toBe(404); // not sent yet
    expect((await upload(manager, { scope: 'CHAT', conversationId: directId }, 'x.txt', TEXT, 'text/plain')).status).toBe(404); // not her conversation
  });

  it('only own, unsent uploads can be attached to a message', async () => {
    // Meera cannot send Aarav's upload as her own attachment
    const stolen = await meera.post(`${ORG}/conversations/${directId}/messages`).send({ body: 'mine now', attachmentIds: [fileId] });
    expect(stolen.status).toBe(400);
    expect(stolen.body.error.message).toBe('One of the attachments could not be found. Please upload it again.');
    // a project file id is not a chat attachment
    const projectFile = (await manager.get(`${ORG}/files`)).body.items[0].id;
    expect((await aarav.post(`${ORG}/conversations/${directId}/messages`).send({ body: 'x', attachmentIds: [projectFile] })).status).toBe(400);
    expect((await aarav.post(`${ORG}/conversations/${directId}/messages`).send({ body: 'x', attachmentIds: [999999] })).status).toBe(400);

    const sent = await aarav.post(`${ORG}/conversations/${directId}/messages`).send({ body: '', attachmentIds: [fileId] });
    expect(sent.status).toBe(201);
    expect(sent.body.message.attachments).toEqual([{ id: fileId, name: 'budget.csv', mimeType: 'text/csv', sizeBytes: 21 }]);
    // the same upload cannot be attached a second time
    expect((await aarav.post(`${ORG}/conversations/${directId}/messages`).send({ body: 'again', attachmentIds: [fileId] })).status).toBe(400);
  });

  it('after sending, the members of the conversation can open it and nobody else', async () => {
    expect((await meera.get(`${ORG}/files/${fileId}/download`)).status).toBe(200);
    expect((await meera.get(`${ORG}/files/${fileId}/preview`)).text).toContain('server,120');
    for (const person of [manager, kabir, ishita]) {
      expect((await person.get(`${ORG}/files/${fileId}/download`)).status).toBe(404);
      expect((await person.get(`${ORG}/files/${fileId}/preview`)).status).toBe(404);
    }
    expect((await outsider.get(`/api/orgs/${outsiderOrg}/files/${fileId}/download`)).status).toBe(404);
    // the administrator is not a member of this private conversation either
    expect((await admin.get(`${ORG}/files/${fileId}/download`)).status).toBe(404);
  });

  it('lists conversation files separately, with the conversation they belong to', async () => {
    const forMeera = (await meera.get(`${ORG}/files?source=chats`)).body;
    expect(forMeera.items).toHaveLength(1);
    expect(forMeera.items[0]).toMatchObject({ id: fileId, name: 'budget.csv', conversationId: directId, conversationName: 'Aarav Patel', canDelete: false });
    expect((await aarav.get(`${ORG}/files?source=chats`)).body.items[0]).toMatchObject({ conversationName: 'Meera Sen', canDelete: true });
    expect((await manager.get(`${ORG}/files?source=chats`)).body.total).toBe(0);
    expect((await meera.get(`${ORG}/files`)).body.items.some((f: { id: number }) => f.id === fileId)).toBe(false); // not among project files
    expect((await meera.get(`${ORG}/files?source=chats&search=budget`)).body.total).toBe(1);
    expect((await meera.get(`${ORG}/files?source=chats&search=nothing`)).body.total).toBe(0);
  });

  it('only the sender deletes the attachment; the other member cannot', async () => {
    expect((await meera.delete(`${ORG}/files/${fileId}`)).status).toBe(403);
    expect((await manager.delete(`${ORG}/files/${fileId}`)).status).toBe(404);
  });

  it('deleting the message removes its attachments from the database and from disk', async () => {
    const stored = (await storedNameOf(fileId)) as string;
    expect(onDisk(stored)).toBe(true);
    const message = (await aarav.get(`${ORG}/conversations/${directId}/messages`)).body.messages.find((m: { attachments: unknown[] }) => m.attachments.length > 0);
    expect((await aarav.delete(`${ORG}/messages/${message.id}`)).status).toBe(200);
    expect(await storedNameOf(fileId)).toBeNull();
    expect(onDisk(stored)).toBe(false);
    expect((await meera.get(`${ORG}/files/${fileId}/download`)).status).toBe(404);
    expect((await aarav.get(`${ORG}/files/${fileId}/download`)).status).toBe(404);
    const after = (await meera.get(`${ORG}/conversations/${directId}/messages`)).body.messages.find((m: { id: number }) => m.id === message.id);
    expect(after).toMatchObject({ deleted: true, attachments: [] });
  });

  it('an upload that was never sent is removed after a day', async () => {
    const fresh = (await upload(aarav, { scope: 'CHAT', conversationId: directId }, 'fresh.txt', TEXT, 'text/plain')).body.file.id;
    const old = (await upload(aarav, { scope: 'CHAT', conversationId: directId }, 'forgotten.txt', TEXT, 'text/plain')).body.file.id;
    const sentOld = (await upload(aarav, { scope: 'CHAT', conversationId: directId }, 'sent-long-ago.txt', TEXT, 'text/plain')).body.file.id;
    await aarav.post(`${ORG}/conversations/${directId}/messages`).send({ body: 'old but sent', attachmentIds: [sentOld] });
    const projectOld = (await toProject(manager, 'old-project-file.txt', TEXT, 'text/plain')).body.file.id;
    await db.execute('UPDATE files SET created_at = UTC_TIMESTAMP() - INTERVAL 30 HOUR WHERE file_id IN (?)', [[old, sentOld, projectOld]]);
    const oldStored = (await storedNameOf(old)) as string;

    expect(await purgeUnsentChatUploads()).toBe(1);
    expect(await storedNameOf(old)).toBeNull();
    expect(onDisk(oldStored)).toBe(false);
    expect(await storedNameOf(fresh)).not.toBeNull(); // still being written, perhaps
    expect(await storedNameOf(sentOld)).not.toBeNull(); // part of a message
    expect(await storedNameOf(projectOld)).not.toBeNull(); // not a chat upload at all
    expect((await runMonitorCycle()).unsentUploadsRemoved).toBe(0); // the monitor runs the same clean-up; nothing is left
  });
});

describe('deleting a project', () => {
  it('removes the stored files of the project and of its tasks', async () => {
    const created = await admin.post(`${ORG}/projects`).send({ workspaceId: 1, name: 'Short-lived project', startDate: iso(0), deadline: iso(40), managerId: 2 });
    expect(created.status).toBe(201);
    const projectId = created.body.project.id;
    const projectFile = (await toProject(manager, 'plan.txt', TEXT, 'text/plain', projectId)).body.file.id;
    const task = await manager.post(`${ORG}/projects/${projectId}/tasks`).send({ title: 'Only task', priority: 'LOW', complexity: 1, estimatedHours: 1, deadline: iso(20) });
    const taskFile = (await upload(manager, { scope: 'TASK', taskId: task.body.task.id }, 'detail.txt', TEXT, 'text/plain')).body.file.id;
    const names = [(await storedNameOf(projectFile)) as string, (await storedNameOf(taskFile)) as string];
    expect(names.every((n) => onDisk(n))).toBe(true);

    expect((await manager.delete(`${ORG}/projects/${projectId}`)).status).toBe(200);
    expect(names.some((n) => onDisk(n))).toBe(false);
    expect(await storedNameOf(projectFile)).toBeNull();
    expect(await storedNameOf(taskFile)).toBeNull();
  });
});
