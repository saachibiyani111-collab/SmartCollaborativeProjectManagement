/** Types of the data exchanged with the API. They mirror the backend responses. */

export type OrgRole = 'ADMIN' | 'PROJECT_MANAGER' | 'TEAM_MEMBER';
export type ProjectRole = 'MANAGER' | 'CONTRIBUTOR' | 'VIEWER';
export type ProjectStatus = 'PLANNING' | 'IN_PROGRESS' | 'COMPLETED' | 'ON_HOLD';
export type Priority = 'LOW' | 'MEDIUM' | 'HIGH';
export type TaskStatus = 'NOT_STARTED' | 'IN_PROGRESS' | 'IN_REVIEW' | 'COMPLETED' | 'BLOCKED';
export type WorkloadClass = 'LOW' | 'MODERATE' | 'HIGH' | 'CRITICAL';
export type RiskLevel = 'LOW_RISK' | 'MEDIUM_RISK' | 'HIGH_RISK';
export type CandidatePool = 'ORGANIZATION' | 'PROJECT';

export interface User {
  id: number;
  username: string;
  fullName: string;
  email: string;
  jobTitle: string | null;
  bio: string | null;
  avatarColor: string | null;
  isAvailable: boolean;
  isPlatformAdmin: boolean;
  weeklyCapacityHours: number;
}

export interface OrgSummary {
  id: number;
  name: string;
  slug: string;
  role: OrgRole;
}

export interface PendingInvitation {
  id: number;
  organizationName: string;
  workspaceName?: string | null;
  role: OrgRole;
  inviterName: string | null;
  expiresAt: string;
}

export interface Bootstrap {
  user: User;
  organizations: OrgSummary[];
  pendingInvitations: PendingInvitation[];
  features: { github: boolean; email: boolean };
}

export interface Workspace {
  id: number;
  name: string;
  description: string | null;
  isDefault: boolean;
  memberCount: number;
  projectCount: number;
}

export interface ProjectStats {
  totalTasks: number;
  completedTasks: number;
  overdueTasks: number;
  unassignedTasks: number;
  progress: number;
}

export interface Project {
  id: number;
  organizationId: number;
  workspaceId: number;
  name: string;
  description: string | null;
  startDate: string;
  deadline: string;
  status: ProjectStatus;
  managerId: number;
  managerName: string | null;
  createdAt: string;
}

export interface ProjectListItem extends Project {
  stats: ProjectStats;
  memberCount: number;
  canManage: boolean;
  canContribute: boolean;
}

export interface ProjectAccess {
  canView: boolean;
  canContribute: boolean;
  canManage: boolean;
  projectRole: ProjectRole | 'ADMIN' | null;
}

export interface ProjectMember {
  id: number;
  fullName: string;
  email: string;
  jobTitle: string | null;
  avatarColor: string | null;
  isAvailable: boolean;
  orgRole: OrgRole;
  projectRole: ProjectRole;
  joinedAt: string;
}

export interface ProjectOverview {
  project: Project & { workspaceName: string | null };
  access: ProjectAccess;
  stats: ProjectStats;
  members: ProjectMember[];
  tasksByStatus: Record<TaskStatus, number>;
  tasksByPriority: Record<Priority, number>;
  upcomingTasks: { id: number; title: string; deadline: string; progress: number; status: TaskStatus; assignedUserName: string | null; priority: Priority }[];
  today: string;
}

export interface TaskSkill {
  skillId: number;
  name: string;
  level: number;
}

export interface Label {
  id: number;
  name: string;
  color: string;
}

export interface Task {
  id: number;
  projectId: number;
  projectName: string;
  title: string;
  description: string | null;
  priority: Priority;
  complexity: number;
  estimatedHours: number;
  progress: number;
  status: TaskStatus;
  deadline: string;
  assignedUserId: number | null;
  assignedUserName: string | null;
  position: number;
  createdAt: string;
  updatedAt: string | null;
  completedAt: string | null;
  requiredSkills: TaskSkill[];
  prerequisiteIds: number[];
  labels: Label[];
  subtaskCount: number;
  subtaskDone: number;
  commentCount: number;
  attachmentCount: number;
  isCompleted: boolean;
  isOverdue: boolean;
  daysLeft: number;
  blocked: boolean;
  blockedBy: { id: number; title: string }[];
}

export interface Subtask {
  id: number;
  title: string;
  isDone: boolean;
  position: number;
}

export interface Comment {
  id: number;
  userId: number | null;
  authorName: string | null;
  avatarColor: string | null;
  body: string;
  createdAt: string;
  updatedAt: string | null;
}

export interface FileItem {
  id: number;
  name: string;
  mimeType: string;
  extension?: string;
  sizeBytes: number;
  scope?: 'PROJECT' | 'TASK' | 'CHAT';
  projectId?: number | null;
  projectName?: string | null;
  taskId?: number | null;
  taskTitle?: string | null;
  uploadedBy: number | null;
  uploaderName: string | null;
  createdAt: string;
  preview?: 'image' | 'pdf' | 'text' | null;
  canDelete?: boolean;
  /** Chat attachments in the file list: where the file was shared. */
  conversationId?: number | null;
  conversationName?: string | null;
}

export interface FileListPage {
  items: FileItem[];
  total: number;
  page: number;
  pageSize: number;
  allowedExtensions: string[];
  maxBytes: number;
}

export interface Activity {
  id: number;
  projectId: number | null;
  projectName: string | null;
  taskId: number | null;
  actorId: number | null;
  actorName: string | null;
  actorColor: string | null;
  action: string;
  summary: string;
  createdAt: string;
}

export interface GithubEvent {
  id: number;
  taskId: number;
  taskTitle: string;
  repoFullName: string;
  eventType: 'COMMIT' | 'PULL_REQUEST';
  externalId: string;
  title: string;
  url: string;
  author: string | null;
  state: string | null;
  occurredAt: string | null;
  linkedByName: string | null;
}

export interface GithubStatus {
  configured: boolean;
  connected: boolean;
  login: string | null;
  avatarUrl: string | null;
  scope: string | null;
  connectedAt: string | null;
  /** Names of server settings that are still missing (never their values). */
  missing: string[];
  callbackUrl: string;
  homepageUrl: string;
  webUrl: string;
  requestedScope: string;
  setupHint: string | null;
}

export interface GithubRepository {
  id: number;
  fullName: string;
  description: string | null;
  isPrivate: boolean;
  htmlUrl: string;
  defaultBranch: string;
  stars: number;
  forks: number;
  openIssues: number;
  language: string | null;
  pushedAt: string | null;
  updatedAt: string | null;
}

export interface GithubCommit {
  sha: string;
  shortSha: string;
  message: string;
  author: string | null;
  avatarUrl: string | null;
  date: string | null;
  url: string;
}

export interface GithubPull {
  number: number;
  title: string;
  state: string; // open, draft, merged or closed
  author: string | null;
  avatarUrl: string | null;
  createdAt: string;
  updatedAt: string;
  head: string;
  base: string;
  url: string;
}

export interface GithubBranch {
  name: string;
  protected: boolean;
  isDefault: boolean;
}

export interface GithubRepoLink {
  id: number;
  projectId: number;
  repoFullName: string;
  defaultBranch: string | null;
  htmlUrl: string | null;
  isPrivate: boolean;
  linkedBy: number | null;
  linkedByName: string | null;
  linkedAt: string;
}

export interface ProjectGithub {
  configured: boolean;
  link: GithubRepoLink | null;
  repository: GithubRepository | null;
  commits: GithubCommit[];
  pullRequests: GithubPull[];
  branches: GithubBranch[];
  linkedEvents: GithubEvent[];
  error: string | null;
  errorCode?: string;
}

export interface GithubProjectLink {
  projectId: number;
  projectName: string;
  canManage: boolean;
  repoFullName: string | null;
  htmlUrl: string | null;
}

export interface TaskDetail {
  task: Task;
  project: { id: number; name: string; deadline: string; managerId: number };
  subtasks: Subtask[];
  comments: Comment[];
  attachments: FileItem[];
  assignments: { id: number; userId: number; userName: string; assignedByName: string | null; assignedAt: string; score: number; reason: string | null; isActive: boolean }[];
  activity: Activity[];
  prerequisites: { id: number; title: string; status: TaskStatus; progress: number; completed: boolean }[];
  successors: { id: number; title: string }[];
  projectLabels: Label[];
  projectMembers: ProjectMember[];
  githubLinks: GithubEvent[];
  githubRepo: { repoFullName: string; htmlUrl: string | null } | null;
  permissions: { canManage: boolean; canUpdateProgress: boolean; canComment: boolean; canAttach: boolean };
}

export interface MemberSkill {
  skillId: number;
  name: string;
  category: string;
  level: number;
  confidence: number;
}

export interface TeamMember {
  id: number;
  fullName: string;
  email: string;
  username: string;
  jobTitle: string | null;
  avatarColor: string | null;
  role: OrgRole;
  isAvailable: boolean;
  joinedAt: string;
  lastSeenAt: string | null;
  online: boolean;
  weeklyCapacityHours: number;
  skills: MemberSkill[];
  workload: { score: number; classification: WorkloadClass; label: string; activeTaskCount: number } | null;
}

export interface OrgMember {
  id: number;
  username: string;
  fullName: string;
  email: string;
  jobTitle: string | null;
  avatarColor: string | null;
  isAvailable: boolean;
  role: OrgRole;
  isActive: boolean;
  joinedAt: string;
  lastSeenAt: string | null;
  online?: boolean;
}

export interface Weights {
  skill: number;
  workload: number;
  availability: number;
  deadline: number;
}

export interface Candidate {
  memberId: number;
  fullName: string;
  available: boolean;
  overallScore: number;
  skillMatch: number;
  workloadScore: number;
  availabilityScore: number;
  deadlineFit: number;
  handoffBonus: number;
  summaryReason: string;
  effectiveWorkload: number;
  workloadClass: WorkloadClass;
  activeTaskCount: number;
  inProject: boolean;
  overloaded: boolean;
  jobTitle: string | null;
  avatarColor: string | null;
}

export interface Recommendation {
  taskId: number;
  recommendedMemberId: number | null;
  recommendedMemberName: string | null;
  overallScore: number;
  skillScore: number;
  workloadScore: number;
  availabilityScore: number;
  deadlineScore: number;
  handoffBonus: number;
  detailedReason: string;
  candidates: Candidate[];
}

export interface AllocationHints {
  topIsUnavailable: boolean;
  topIsOverloaded: boolean;
  topIsCurrentAssignee: boolean;
  nextBestAvailable: { memberId: number; fullName: string; overallScore: number } | null;
}

export interface AllocatableTask {
  id: number;
  title: string;
  projectId: number;
  projectName: string;
  priority: Priority;
  complexity: number;
  estimatedHours: number;
  progress: number;
  status: TaskStatus;
  deadline: string;
  daysLeft: number;
  requiredSkills: { name: string; level: number }[];
  prerequisiteIds: number[];
  assignedUserId: number | null;
  assignedUserName: string | null;
  unassigned: boolean;
}

export interface Evaluation {
  task: AllocatableTask;
  pool: CandidatePool;
  weights: Weights;
  recommendation: Recommendation;
  hints: AllocationHints;
  evaluatedOn: string;
}

export interface Decision {
  id: number;
  projectId: number;
  projectName: string;
  taskId: number;
  taskTitle: string;
  decision: 'APPROVED' | 'REJECTED';
  recommendedUserName: string | null;
  chosenUserName: string | null;
  decidedByName: string | null;
  overallScore: number;
  skillScore: number;
  workloadScore: number;
  availabilityScore: number;
  deadlineScore: number;
  handoffBonus: number;
  weights: Weights | null;
  candidates: Pick<Candidate, 'memberId' | 'fullName' | 'overallScore' | 'skillMatch' | 'workloadScore' | 'availabilityScore' | 'deadlineFit' | 'handoffBonus' | 'summaryReason'>[] | null;
  explanation: string | null;
  triggerReason: string | null;
  note: string | null;
  createdAt: string;
}

export interface ReallocationSuggestion {
  task: AllocatableTask;
  triggers: string[];
  triggerReason: string;
  assigneeWorkload: number;
  recommendation: Recommendation;
  hints: AllocationHints;
}

export interface WorkloadMember {
  memberId: number;
  fullName: string;
  jobTitle: string | null;
  avatarColor: string | null;
  available: boolean;
  score: number;
  classification: WorkloadClass;
  label: string;
  activeTaskCount: number;
  volumeScore: number;
  effortScore: number;
  effortScoreUncapped: number;
  remainingHours: number;
  weeklyCapacityHours: number;
  availableCapacity: number;
  explanation: string;
  tasks: {
    taskId: number | null;
    title: string;
    projectName: string | null;
    effort: number;
    urgency: number;
    dependencyOverhead: number;
    total: number;
    daysLeft: number;
    priority: Priority | null;
    progress: number | null;
    deadline: string | null;
  }[];
  skills: { name: string; level: number; confidence: number; category?: string }[];
}

export interface WorkloadAnalytics {
  today: string;
  /** SELF: a team member sees only their own row. */
  scope: 'SELF' | 'TEAM';
  summary: { members: number; averageWorkload: number; low: number; moderate: number; high: number; critical: number; overloaded: number; unavailable: number; activeTasks: number; remainingHours: number };
  members: WorkloadMember[];
}

export interface RiskItem {
  taskId: number;
  title: string;
  projectId: number;
  projectName: string;
  priority: Priority;
  status: TaskStatus;
  progress: number;
  deadline: string;
  assignedUserId: number | null;
  assignedUserName: string | null;
  riskLevel: RiskLevel;
  riskLabel: string;
  riskScore: number;
  explanation: string;
  daysLeft: number;
  overdue: boolean;
  deadlinePressure: 'NONE' | 'LAGGING' | 'IMMINENT' | 'CRITICAL' | 'OVERDUE';
  unassigned: boolean;
  blockingPrerequisite: { id: number; title: string } | null;
  recommendedAction: string;
}

export interface RiskAnalytics {
  today: string;
  summary: { total: number; high: number; medium: number; low: number; overdue: number; dependencyRisks: number; unassigned: number; dueThisWeek: number };
  items: RiskItem[];
}

export interface SkillGapAnalytics {
  projectId: number;
  projectName: string;
  pool: CandidatePool;
  report: {
    skillNames: string[];
    memberIds: number[];
    memberNames: string[];
    skillMatrix: number[][];
    missingSkills: string[];
    underCapacitySkills: string[];
    requiredSkillCounts: Record<string, number>;
    availableSkillProficientCounts: Record<string, number>;
    hasGaps: boolean;
  };
  skills: { name: string; demand: number; proficientMembers: number; membersWithSkill: number; highestLevel: number; averageLevel: number; highestRequiredLevel: number; status: 'MISSING' | 'UNDER_CAPACITY' | 'COVERED' }[];
  summary: { requiredSkills: number; covered: number; missing: number; underCapacity: number; members: number };
}

export interface ChatMember {
  userId: number;
  fullName: string;
  avatarColor: string | null;
  jobTitle: string | null;
  memberRole: 'OWNER' | 'MEMBER';
  lastReadMessageId: number;
  online: boolean;
  lastSeenAt: string | null;
}

export interface Conversation {
  id: number;
  type: 'DIRECT' | 'GROUP' | 'PROJECT';
  name: string;
  description: string | null;
  projectId: number | null;
  otherUserId: number | null;
  memberRole: 'OWNER' | 'MEMBER';
  createdAt: string;
  lastMessageAt: string | null;
  unreadCount: number;
  lastMessage: { id: number; senderId: number | null; senderName: string | null; body: string; type: 'TEXT' | 'SYSTEM'; createdAt: string } | null;
  members: ChatMember[];
}

export interface Message {
  id: number;
  conversationId: number;
  senderId: number | null;
  senderName: string | null;
  senderColor: string | null;
  body: string;
  type: 'TEXT' | 'SYSTEM';
  createdAt: string;
  editedAt: string | null;
  deleted: boolean;
  attachments: { id: number; name: string; mimeType: string; sizeBytes: number }[];
}

export interface AppNotification {
  id: number;
  title: string;
  message: string;
  type: string;
  isRead: boolean;
  link: string | null;
  createdAt: string;
}

export interface NotificationPreferences {
  taskAssignments: boolean;
  deadlineReminders: boolean;
  riskAlerts: boolean;
  projectUpdates: boolean;
  chatMessages: boolean;
  invitations: boolean;
  allocationDecisions: boolean;
}

export interface Invitation {
  id: number;
  email: string;
  role: OrgRole;
  workspaceName: string | null;
  inviterName: string | null;
  expiresAt: string;
  createdAt: string;
  state: 'PENDING' | 'ACCEPTED' | 'REVOKED' | 'EXPIRED';
}

export interface ApiErrorShape {
  message: string;
  code: string;
  status: number;
  fieldErrors?: Record<string, string>;
  details?: Record<string, unknown>;
}
