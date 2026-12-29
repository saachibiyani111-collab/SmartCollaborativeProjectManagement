import type { Request, Response } from 'express';
import * as chatService from '../services/chat.service';
import { authOf, idParam, orgOf, parseInput } from '../utils/http';
import {
  directSchema,
  groupMembersSchema,
  groupPatchSchema,
  groupSchema,
  messageEditSchema,
  messageSchema,
  messageSearchQuery,
  messagesQuery,
  readSchema,
} from '../validators/work.schema';

export const chatController = {
  async list(req: Request, res: Response) {
    res.json({ conversations: await chatService.listConversations(orgOf(req), authOf(req).user) });
  },

  async get(req: Request, res: Response) {
    res.json({ conversation: await chatService.getConversation(orgOf(req), authOf(req).user, idParam(req, 'conversationId')) });
  },

  async openDirect(req: Request, res: Response) {
    const { userId } = parseInput(directSchema, req.body);
    res.status(201).json({ conversation: await chatService.openDirect(orgOf(req), authOf(req).user, userId) });
  },

  async createGroup(req: Request, res: Response) {
    res.status(201).json({ conversation: await chatService.createGroup(orgOf(req), authOf(req).user, parseInput(groupSchema, req.body)) });
  },

  async updateGroup(req: Request, res: Response) {
    const conversation = await chatService.updateGroup(orgOf(req), authOf(req).user, idParam(req, 'conversationId'), parseInput(groupPatchSchema, req.body));
    res.json({ conversation });
  },

  async addMembers(req: Request, res: Response) {
    const { userIds } = parseInput(groupMembersSchema, req.body);
    res.json({ conversation: await chatService.addGroupMembers(orgOf(req), authOf(req).user, idParam(req, 'conversationId'), userIds) });
  },

  async removeMember(req: Request, res: Response) {
    await chatService.removeGroupMember(orgOf(req), authOf(req).user, idParam(req, 'conversationId'), idParam(req, 'userId'));
    res.json({ ok: true });
  },

  async messages(req: Request, res: Response) {
    const { beforeId, limit } = parseInput(messagesQuery, req.query);
    res.json(await chatService.listMessages(orgOf(req), authOf(req).user, idParam(req, 'conversationId'), { beforeId: beforeId ?? null, limit }));
  },

  async send(req: Request, res: Response) {
    const message = await chatService.sendMessage(orgOf(req), authOf(req).user, idParam(req, 'conversationId'), parseInput(messageSchema, req.body));
    res.status(201).json({ message });
  },

  async read(req: Request, res: Response) {
    const { messageId } = parseInput(readSchema, req.body ?? {});
    res.json(await chatService.markRead(orgOf(req), authOf(req).user, idParam(req, 'conversationId'), messageId));
  },

  async edit(req: Request, res: Response) {
    const { body } = parseInput(messageEditSchema, req.body);
    res.json({ message: await chatService.editMessage(orgOf(req), authOf(req).user, idParam(req, 'messageId'), body) });
  },

  async remove(req: Request, res: Response) {
    await chatService.deleteMessage(orgOf(req), authOf(req).user, idParam(req, 'messageId'));
    res.json({ ok: true });
  },

  async search(req: Request, res: Response) {
    const { q, conversationId } = parseInput(messageSearchQuery, req.query);
    res.json({ messages: await chatService.searchMessages(orgOf(req), authOf(req).user, q, conversationId) });
  },
};
