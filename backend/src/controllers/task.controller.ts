import type { Request, Response } from 'express';
import * as githubService from '../services/github.service';
import * as taskService from '../services/task.service';
import { authOf, idParam, orgOf, parseInput } from '../utils/http';
import {
  assigneeSchema,
  commentSchema,
  dependencySchema,
  githubLinkSchema,
  progressSchema,
  subtaskPatchSchema,
  subtaskSchema,
  taskListQuery,
  taskPatchSchema,
} from '../validators/work.schema';

export const taskController = {
  async list(req: Request, res: Response) {
    res.json({ tasks: await taskService.listTasks(orgOf(req), authOf(req).user, parseInput(taskListQuery, req.query)) });
  },

  async detail(req: Request, res: Response) {
    res.json(await taskService.getTaskDetail(orgOf(req), authOf(req).user, idParam(req, 'taskId')));
  },

  async update(req: Request, res: Response) {
    const patch = parseInput(taskPatchSchema, req.body);
    const task = await taskService.updateTask(orgOf(req), authOf(req).user, idParam(req, 'taskId'), {
      ...patch,
      description: patch.description === undefined ? undefined : patch.description || null,
    });
    res.json({ task });
  },

  async remove(req: Request, res: Response) {
    await taskService.deleteTask(orgOf(req), authOf(req).user, idParam(req, 'taskId'));
    res.json({ ok: true });
  },

  /** Kanban move, progress slider or both. Prerequisite rules are enforced here on the server. */
  async progress(req: Request, res: Response) {
    const task = await taskService.changeProgress(orgOf(req), authOf(req).user, idParam(req, 'taskId'), parseInput(progressSchema, req.body));
    res.json({ task });
  },

  async assign(req: Request, res: Response) {
    const user = authOf(req).user;
    const { userId } = parseInput(assigneeSchema, req.body);
    const task = await taskService.assignTask(orgOf(req), user, idParam(req, 'taskId'), userId, { score: 0, reason: `Manual assignment by ${user.fullName}.` });
    res.json({ task });
  },

  async addDependency(req: Request, res: Response) {
    const { dependsOnTaskId } = parseInput(dependencySchema, req.body);
    res.status(201).json({ task: await taskService.addDependency(orgOf(req), authOf(req).user, idParam(req, 'taskId'), dependsOnTaskId) });
  },

  async removeDependency(req: Request, res: Response) {
    res.json({ task: await taskService.removeDependency(orgOf(req), authOf(req).user, idParam(req, 'taskId'), idParam(req, 'dependsOnTaskId')) });
  },

  async addSubtask(req: Request, res: Response) {
    const { title } = parseInput(subtaskSchema, req.body);
    res.status(201).json({ subtasks: await taskService.addSubtask(orgOf(req), authOf(req).user, idParam(req, 'taskId'), title) });
  },

  async updateSubtask(req: Request, res: Response) {
    const patch = parseInput(subtaskPatchSchema, req.body);
    res.json({ subtasks: await taskService.updateSubtask(orgOf(req), authOf(req).user, idParam(req, 'taskId'), idParam(req, 'subtaskId'), patch) });
  },

  async deleteSubtask(req: Request, res: Response) {
    res.json({ subtasks: await taskService.deleteSubtask(orgOf(req), authOf(req).user, idParam(req, 'taskId'), idParam(req, 'subtaskId')) });
  },

  async addComment(req: Request, res: Response) {
    const { body } = parseInput(commentSchema, req.body);
    res.status(201).json({ comments: await taskService.addComment(orgOf(req), authOf(req).user, idParam(req, 'taskId'), body) });
  },

  async editComment(req: Request, res: Response) {
    const { body } = parseInput(commentSchema, req.body);
    res.json({ comments: await taskService.editComment(orgOf(req), authOf(req).user, idParam(req, 'taskId'), idParam(req, 'commentId'), body) });
  },

  async deleteComment(req: Request, res: Response) {
    res.json({ comments: await taskService.deleteComment(orgOf(req), authOf(req).user, idParam(req, 'taskId'), idParam(req, 'commentId')) });
  },

  async linkGithub(req: Request, res: Response) {
    const links = await githubService.linkToTask(orgOf(req), authOf(req).user, idParam(req, 'taskId'), parseInput(githubLinkSchema, req.body));
    res.status(201).json({ links });
  },

  async unlinkGithub(req: Request, res: Response) {
    res.json({ links: await githubService.unlinkFromTask(orgOf(req), authOf(req).user, idParam(req, 'taskId'), idParam(req, 'eventId')) });
  },
};
