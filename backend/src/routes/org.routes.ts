import { Router } from 'express';
import { chatController } from '../controllers/chat.controller';
import { fileController } from '../controllers/file.controller';
import { githubController } from '../controllers/github.controller';
import { allocationController, analyticsController } from '../controllers/insight.controller';
import { orgController } from '../controllers/org.controller';
import { projectController } from '../controllers/project.controller';
import { taskController } from '../controllers/task.controller';
import { loadProject, requireAuth, requireOrg, requireRole } from '../middleware/auth';
import { uploadLimiter } from '../middleware/security';
import { singleFile } from '../middleware/upload';

const ADMIN = requireRole('ADMIN');
const MANAGERS = requireRole('ADMIN', 'PROJECT_MANAGER');

export const orgRouter = Router();
orgRouter.use(requireAuth);
orgRouter.get('/', orgController.listMine);
orgRouter.post('/', orgController.create);

/** Everything below is scoped to one organization the user belongs to. */
const scoped = Router({ mergeParams: true });
orgRouter.use('/:orgId', requireOrg, scoped);

// ---------------------------------------------------------------- organization
scoped.get('/', orgController.get);
scoped.patch('/', ADMIN, orgController.update);
scoped.get('/dashboard', orgController.dashboard);
scoped.get('/activity', orgController.activity);
scoped.get('/search', orgController.search);

scoped.get('/members', orgController.members);
scoped.patch('/members/:userId', ADMIN, orgController.patchMember);

scoped.get('/workspaces', orgController.workspaces);
scoped.post('/workspaces', ADMIN, orgController.createWorkspace);
scoped.patch('/workspaces/:workspaceId', ADMIN, orgController.updateWorkspace);
scoped.delete('/workspaces/:workspaceId', ADMIN, orgController.deleteWorkspace);
scoped.get('/workspaces/:workspaceId/members', orgController.workspaceMembers);
scoped.put('/workspaces/:workspaceId/members', ADMIN, orgController.setWorkspaceMembers);

scoped.get('/invitations', MANAGERS, orgController.invitations);
scoped.post('/invitations', MANAGERS, orgController.invite);
scoped.delete('/invitations/:invitationId', MANAGERS, orgController.revokeInvitation);

// ---------------------------------------------------------------- team and skills
scoped.get('/team', orgController.team);
scoped.get('/team/:userId', orgController.teamMember);
scoped.put('/team/:userId/skills', orgController.saveSkill);
scoped.delete('/team/:userId/skills/:skillId', orgController.removeSkill);
scoped.put('/team/:userId/availability', orgController.setAvailability);
scoped.get('/skills', orgController.skills);

// ---------------------------------------------------------------- projects
scoped.get('/projects', projectController.list);
scoped.post('/projects', MANAGERS, projectController.create);
scoped.get('/projects/:projectId', loadProject('view'), projectController.overview);
scoped.patch('/projects/:projectId', loadProject('manage'), projectController.update);
scoped.delete('/projects/:projectId', loadProject('manage'), projectController.remove);
scoped.post('/projects/:projectId/members', loadProject('manage'), projectController.addMember);
scoped.delete('/projects/:projectId/members/:userId', loadProject('manage'), projectController.removeMember);
scoped.get('/projects/:projectId/activity', loadProject('view'), projectController.activity);
scoped.get('/projects/:projectId/tasks', loadProject('view'), projectController.tasks);
scoped.post('/projects/:projectId/tasks', loadProject('manage'), projectController.createTask);
scoped.get('/projects/:projectId/labels', loadProject('view'), projectController.labels);
scoped.post('/projects/:projectId/labels', loadProject('manage'), projectController.createLabel);
scoped.delete('/projects/:projectId/labels/:labelId', loadProject('manage'), projectController.deleteLabel);
scoped.get('/projects/:projectId/conversation', loadProject('view'), projectController.conversation);
scoped.get('/projects/:projectId/reports/:type', loadProject('manage'), projectController.report);
scoped.get('/projects/:projectId/export', loadProject('manage'), projectController.exportJson);
scoped.get('/github/projects', githubController.projectLinks);
scoped.get('/projects/:projectId/github', loadProject('view'), githubController.projectRepository);
scoped.put('/projects/:projectId/github', loadProject('manage'), githubController.linkRepository);
scoped.delete('/projects/:projectId/github', loadProject('manage'), githubController.unlinkRepository);

// ---------------------------------------------------------------- tasks (permissions are checked per task in the service)
scoped.get('/tasks', taskController.list);
scoped.get('/tasks/:taskId', taskController.detail);
scoped.patch('/tasks/:taskId', taskController.update);
scoped.delete('/tasks/:taskId', taskController.remove);
scoped.post('/tasks/:taskId/progress', taskController.progress);
scoped.put('/tasks/:taskId/assignee', taskController.assign);
scoped.post('/tasks/:taskId/dependencies', taskController.addDependency);
scoped.delete('/tasks/:taskId/dependencies/:dependsOnTaskId', taskController.removeDependency);
scoped.post('/tasks/:taskId/subtasks', taskController.addSubtask);
scoped.patch('/tasks/:taskId/subtasks/:subtaskId', taskController.updateSubtask);
scoped.delete('/tasks/:taskId/subtasks/:subtaskId', taskController.deleteSubtask);
scoped.post('/tasks/:taskId/comments', taskController.addComment);
scoped.patch('/tasks/:taskId/comments/:commentId', taskController.editComment);
scoped.delete('/tasks/:taskId/comments/:commentId', taskController.deleteComment);
scoped.post('/tasks/:taskId/github-links', taskController.linkGithub);
scoped.delete('/tasks/:taskId/github-links/:eventId', taskController.unlinkGithub);

// ---------------------------------------------------------------- smart allocation
scoped.get('/allocation/tasks', MANAGERS, allocationController.tasks);
scoped.post('/allocation/tasks/:taskId/evaluate', MANAGERS, allocationController.evaluate);
scoped.post('/allocation/tasks/:taskId/approve', MANAGERS, allocationController.approve);
scoped.post('/allocation/tasks/:taskId/reject', MANAGERS, allocationController.reject);
scoped.get('/allocation/decisions', MANAGERS, allocationController.decisions);
scoped.get('/allocation/reallocation', MANAGERS, allocationController.reallocation);
scoped.get('/allocation/weights', allocationController.getWeights);
scoped.put('/allocation/weights', ADMIN, allocationController.setWeights);

// ---------------------------------------------------------------- analytics
scoped.get('/analytics/workload', analyticsController.workload);
scoped.get('/analytics/risk', MANAGERS, analyticsController.risk);
scoped.get('/analytics/skill-gap', MANAGERS, analyticsController.skillGap);
scoped.post('/analytics/what-if/run', MANAGERS, analyticsController.whatIfRun);
scoped.post('/analytics/what-if/apply', MANAGERS, analyticsController.whatIfApply);

// ---------------------------------------------------------------- chat
scoped.get('/conversations', chatController.list);
scoped.post('/conversations/direct', chatController.openDirect);
scoped.post('/conversations/group', chatController.createGroup);
scoped.get('/messages/search', chatController.search);
scoped.patch('/messages/:messageId', chatController.edit);
scoped.delete('/messages/:messageId', chatController.remove);
scoped.get('/conversations/:conversationId', chatController.get);
scoped.patch('/conversations/:conversationId', chatController.updateGroup);
scoped.post('/conversations/:conversationId/members', chatController.addMembers);
scoped.delete('/conversations/:conversationId/members/:userId', chatController.removeMember);
scoped.get('/conversations/:conversationId/messages', chatController.messages);
scoped.post('/conversations/:conversationId/messages', chatController.send);
scoped.post('/conversations/:conversationId/read', chatController.read);

// ---------------------------------------------------------------- files
scoped.get('/files', fileController.list);
scoped.post('/files', uploadLimiter, singleFile, fileController.upload);
scoped.get('/files/:fileId/download', fileController.download);
scoped.get('/files/:fileId/preview', fileController.preview);
scoped.delete('/files/:fileId', fileController.remove);
