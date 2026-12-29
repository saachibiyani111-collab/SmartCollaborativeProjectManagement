import type { Request, Response } from 'express';
import * as allocationService from '../services/allocation.service';
import * as analyticsService from '../services/analytics.service';
import * as whatIfService from '../services/whatIf.service';
import { authOf, idParam, orgOf, paging, parseInput } from '../utils/http';
import { analyticsQuery, approveSchema, evaluateSchema, rejectSchema, skillGapQuery, weightsSchema, whatIfSchema } from '../validators/work.schema';

export const allocationController = {
  async tasks(req: Request, res: Response) {
    const { projectId } = parseInput(analyticsQuery, req.query);
    res.json({ tasks: await allocationService.listAllocatableTasks(orgOf(req), authOf(req).user, projectId) });
  },

  async evaluate(req: Request, res: Response) {
    const body = parseInput(evaluateSchema, req.body ?? {});
    res.json(await allocationService.evaluateTask(orgOf(req), authOf(req).user, idParam(req, 'taskId'), body.pool, body.triggerReason));
  },

  async approve(req: Request, res: Response) {
    res.json(await allocationService.approveAllocation(orgOf(req), authOf(req).user, idParam(req, 'taskId'), parseInput(approveSchema, req.body ?? {})));
  },

  async reject(req: Request, res: Response) {
    res.json(await allocationService.rejectAllocation(orgOf(req), authOf(req).user, idParam(req, 'taskId'), parseInput(rejectSchema, req.body ?? {})));
  },

  async decisions(req: Request, res: Response) {
    const { page, pageSize, limit, offset } = paging(req.query);
    const { projectId } = parseInput(analyticsQuery, req.query);
    const result = await allocationService.listDecisions(orgOf(req), authOf(req).user, { projectId, limit, offset });
    res.json({ items: result.rows, total: result.total, page, pageSize });
  },

  async getWeights(req: Request, res: Response) {
    res.json(await allocationService.getWeights(orgOf(req).id));
  },

  async setWeights(req: Request, res: Response) {
    res.json(await allocationService.setWeights(orgOf(req), authOf(req).user, parseInput(weightsSchema, req.body)));
  },

  async reallocation(req: Request, res: Response) {
    const { projectId, pool } = parseInput(analyticsQuery, req.query);
    res.json(await allocationService.reallocationSuggestions(orgOf(req), authOf(req).user, { projectId, pool }));
  },
};

export const analyticsController = {
  async workload(req: Request, res: Response) {
    const { projectId } = parseInput(analyticsQuery, req.query);
    res.json(await analyticsService.workloadAnalytics(orgOf(req), authOf(req).user, { projectId }));
  },

  async risk(req: Request, res: Response) {
    const { projectId, includeCompleted } = parseInput(analyticsQuery, req.query);
    res.json(await analyticsService.riskAnalytics(orgOf(req), authOf(req).user, { projectId, includeCompleted }));
  },

  async skillGap(req: Request, res: Response) {
    res.json(await analyticsService.skillGapAnalytics(orgOf(req), authOf(req).user, parseInput(skillGapQuery, req.query)));
  },

  async whatIfRun(req: Request, res: Response) {
    res.json(await whatIfService.runWhatIf(orgOf(req), authOf(req).user, parseInput(whatIfSchema, req.body)));
  },

  async whatIfApply(req: Request, res: Response) {
    res.json(await whatIfService.applyWhatIf(orgOf(req), authOf(req).user, parseInput(whatIfSchema, req.body)));
  },
};
