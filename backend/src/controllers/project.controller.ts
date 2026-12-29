import type { Request, Response } from 'express';
import { activityRepo } from '../repositories/notification.repo';
import { taskRepo } from '../repositories/task.repo';
import * as chatService from '../services/chat.service';
import * as projectService from '../services/project.service';
import * as reportService from '../services/report.service';
import * as taskService from '../services/task.service';
import { badRequest } from '../utils/errors';
import { authOf, idParam, orgOf, parseInput, projectOf } from '../utils/http';
import { labelSchema, projectCreateSchema, projectListQuery, projectMemberSchema, projectPatchSchema, taskCreateSchema } from '../validators/work.schema';
import { positiveId } from '../validators/common';
import { z } from 'zod';

export const projectController = {
  async list(req: Request, res: Response) {
    const filter = parseInput(projectListQuery, req.query);
    res.json({ projects: await projectService.listProjects(orgOf(req), authOf(req).user, filter) });
  },

  async create(req: Request, res: Response) {
    const project = await projectService.createProject(orgOf(req), authOf(req).user, parseInput(projectCreateSchema, req.body));
    res.status(201).json({ project });
  },

  async overview(req: Request, res: Response) {
    res.json(await projectService.getProjectOverview(projectOf(req)));
  },

  async update(req: Request, res: Response) {
    const patch = parseInput(projectPatchSchema, req.body);
    const project = await projectService.updateProject(orgOf(req), authOf(req).user, projectOf(req), {
      ...patch,
      description: patch.description === undefined ? undefined : patch.description || null,
    });
    res.json({ project });
  },

  async remove(req: Request, res: Response) {
    await projectService.deleteProject(orgOf(req), authOf(req).user, projectOf(req));
    res.json({ ok: true });
  },

  async addMember(req: Request, res: Response) {
    const members = await projectService.addProjectMember(orgOf(req), authOf(req).user, projectOf(req), parseInput(projectMemberSchema, req.body));
    res.status(201).json({ members });
  },

  async removeMember(req: Request, res: Response) {
    res.json(await projectService.removeProjectMember(orgOf(req), authOf(req).user, projectOf(req), idParam(req, 'userId')));
  },

  async activity(req: Request, res: Response) {
    const before = parseInput(z.object({ beforeId: positiveId.optional() }), req.query).beforeId ?? null;
    res.json({ items: await activityRepo.listForProject(projectOf(req).project.id, 40, before) });
  },

  async tasks(req: Request, res: Response) {
    const ctx = projectOf(req);
    res.json({ tasks: await taskService.listProjectTasks(ctx.project), access: ctx.access });
  },

  async createTask(req: Request, res: Response) {
    const task = await taskService.createTask(orgOf(req), authOf(req).user, projectOf(req).project.id, parseInput(taskCreateSchema, req.body));
    res.status(201).json({ task });
  },

  async labels(req: Request, res: Response) {
    res.json({ labels: await taskRepo.listLabels(projectOf(req).project.id) });
  },

  async createLabel(req: Request, res: Response) {
    const body = parseInput(labelSchema, req.body);
    res.status(201).json({ labels: await taskService.createLabel(projectOf(req).project.id, body.name, body.color) });
  },

  async deleteLabel(req: Request, res: Response) {
    res.json({ labels: await taskService.deleteLabel(projectOf(req).project.id, idParam(req, 'labelId')) });
  },

  /** Opens (and if needed creates) the project's chat; an administrator joins it on first use. */
  async conversation(req: Request, res: Response) {
    const org = orgOf(req);
    const user = authOf(req).user;
    const { project } = projectOf(req);
    const conversationId = await chatService.syncProjectConversation(project);
    await chatService.joinProjectConversation(conversationId, user.id);
    res.json({ conversation: await chatService.getConversation(org, user, conversationId) });
  },

  async report(req: Request, res: Response) {
    const type = String(req.params.type) as reportService.ReportType;
    if (!reportService.REPORT_TYPES.includes(type)) throw badRequest('Unknown report type.');
    const report = await reportService.generateReport(projectOf(req), type);
    if (req.query.download === '1') {
      res.setHeader('Content-Type', 'text/plain; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="${report.filename}"`);
      res.send(report.text);
      return;
    }
    res.json({ report });
  },

  async exportJson(req: Request, res: Response) {
    const data = await reportService.exportProject(projectOf(req));
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="project-${data.project.id}-export.json"`);
    res.send(JSON.stringify(data, null, 2));
  },
};
