-- ============================================================
-- Migration 002 - Web platform extension
-- Extends the legacy 11-table schema for the multi-user web application.
-- Nothing is dropped except three legacy UNIQUE indexes that are replaced by
-- organization-scoped UNIQUE indexes. No table and no row is deleted.
-- ============================================================

-- ------------------------------------------------------------
-- 1. Organizations, workspaces, membership, invitations
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS organizations (
    organization_id INT AUTO_INCREMENT PRIMARY KEY,
    name VARCHAR(120) NOT NULL,
    slug VARCHAR(140) NOT NULL,
    description TEXT NULL,
    website VARCHAR(255) NULL,
    created_by INT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    UNIQUE KEY uq_org_slug (slug),
    CONSTRAINT fk_org_creator FOREIGN KEY (created_by) REFERENCES users(user_id) ON DELETE SET NULL
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS organization_members (
    organization_id INT NOT NULL,
    user_id INT NOT NULL,
    role ENUM('ADMIN', 'PROJECT_MANAGER', 'TEAM_MEMBER') NOT NULL DEFAULT 'TEAM_MEMBER',
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    joined_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (organization_id, user_id),
    KEY idx_orgmember_user (user_id),
    CONSTRAINT fk_orgmember_org FOREIGN KEY (organization_id) REFERENCES organizations(organization_id) ON DELETE CASCADE,
    CONSTRAINT fk_orgmember_user FOREIGN KEY (user_id) REFERENCES users(user_id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS workspaces (
    workspace_id INT AUTO_INCREMENT PRIMARY KEY,
    organization_id INT NOT NULL,
    name VARCHAR(100) NOT NULL,
    description VARCHAR(500) NULL,
    is_default BOOLEAN NOT NULL DEFAULT FALSE,
    created_by INT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    UNIQUE KEY uq_workspace_org_name (organization_id, name),
    CONSTRAINT fk_workspace_org FOREIGN KEY (organization_id) REFERENCES organizations(organization_id) ON DELETE CASCADE,
    CONSTRAINT fk_workspace_creator FOREIGN KEY (created_by) REFERENCES users(user_id) ON DELETE SET NULL
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS workspace_members (
    workspace_id INT NOT NULL,
    user_id INT NOT NULL,
    added_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (workspace_id, user_id),
    KEY idx_wsmember_user (user_id),
    CONSTRAINT fk_wsmember_ws FOREIGN KEY (workspace_id) REFERENCES workspaces(workspace_id) ON DELETE CASCADE,
    CONSTRAINT fk_wsmember_user FOREIGN KEY (user_id) REFERENCES users(user_id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS invitations (
    invitation_id INT AUTO_INCREMENT PRIMARY KEY,
    organization_id INT NOT NULL,
    workspace_id INT NULL,
    email VARCHAR(100) NOT NULL,
    role ENUM('ADMIN', 'PROJECT_MANAGER', 'TEAM_MEMBER') NOT NULL DEFAULT 'TEAM_MEMBER',
    token_hash CHAR(64) NOT NULL,
    status ENUM('PENDING', 'ACCEPTED', 'REVOKED') NOT NULL DEFAULT 'PENDING',
    invited_by INT NULL,
    expires_at DATETIME NOT NULL,
    accepted_by INT NULL,
    accepted_at DATETIME NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    UNIQUE KEY uq_invitation_token (token_hash),
    KEY idx_invitation_email (email),
    KEY idx_invitation_org_status (organization_id, status),
    CONSTRAINT fk_invitation_org FOREIGN KEY (organization_id) REFERENCES organizations(organization_id) ON DELETE CASCADE,
    CONSTRAINT fk_invitation_ws FOREIGN KEY (workspace_id) REFERENCES workspaces(workspace_id) ON DELETE SET NULL,
    CONSTRAINT fk_invitation_inviter FOREIGN KEY (invited_by) REFERENCES users(user_id) ON DELETE SET NULL,
    CONSTRAINT fk_invitation_accepter FOREIGN KEY (accepted_by) REFERENCES users(user_id) ON DELETE SET NULL
) ENGINE=InnoDB;

-- ------------------------------------------------------------
-- 2. Authentication: sessions and password reset
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS sessions (
    session_id BIGINT AUTO_INCREMENT PRIMARY KEY,
    user_id INT NOT NULL,
    token_hash CHAR(64) NOT NULL,
    user_agent VARCHAR(255) NULL,
    ip_address VARCHAR(64) NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    last_used_at DATETIME NULL,
    expires_at DATETIME NOT NULL,
    revoked_at DATETIME NULL,
    UNIQUE KEY uq_session_token (token_hash),
    KEY idx_session_user (user_id),
    CONSTRAINT fk_session_user FOREIGN KEY (user_id) REFERENCES users(user_id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS password_reset_tokens (
    reset_id BIGINT AUTO_INCREMENT PRIMARY KEY,
    user_id INT NOT NULL,
    token_hash CHAR(64) NOT NULL,
    expires_at DATETIME NOT NULL,
    used_at DATETIME NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    UNIQUE KEY uq_reset_token (token_hash),
    KEY idx_reset_user (user_id),
    CONSTRAINT fk_reset_user FOREIGN KEY (user_id) REFERENCES users(user_id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS email_outbox (
    email_id BIGINT AUTO_INCREMENT PRIMARY KEY,
    to_email VARCHAR(150) NOT NULL,
    subject VARCHAR(255) NOT NULL,
    body TEXT NOT NULL,
    status ENUM('LOGGED', 'SENT', 'FAILED') NOT NULL DEFAULT 'LOGGED',
    error VARCHAR(500) NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;

-- ------------------------------------------------------------
-- 3. Users: wider password hash, profile fields, account flags
-- ------------------------------------------------------------
ALTER TABLE users MODIFY password_hash VARCHAR(255) NOT NULL;
ALTER TABLE users ADD COLUMN job_title VARCHAR(100) NULL;
ALTER TABLE users ADD COLUMN bio VARCHAR(500) NULL;
ALTER TABLE users ADD COLUMN avatar_color VARCHAR(20) NULL;
ALTER TABLE users ADD COLUMN weekly_capacity_hours DECIMAL(5,1) NOT NULL DEFAULT 40.0;
ALTER TABLE users ADD COLUMN is_active BOOLEAN NOT NULL DEFAULT TRUE;
ALTER TABLE users ADD COLUMN is_platform_admin BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE users ADD COLUMN last_seen_at DATETIME NULL;
ALTER TABLE users ADD COLUMN updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP;
UPDATE users SET email = CONCAT(username, '@placeholder.invalid') WHERE email IS NULL OR TRIM(email) = '';
UPDATE users SET email = LOWER(TRIM(email));
ALTER TABLE users ADD UNIQUE KEY uq_users_email (email);
UPDATE users SET is_platform_admin = TRUE WHERE role = 'ADMIN';

-- ------------------------------------------------------------
-- 4. Wrap legacy data in a default organization and workspace
-- ------------------------------------------------------------
INSERT INTO organizations (name, slug, description, created_by)
SELECT 'Default Organization', 'default-organization',
       'Created automatically for data migrated from the desktop application.',
       (SELECT MIN(u.user_id) FROM users u WHERE u.role = 'ADMIN')
FROM DUAL
WHERE EXISTS (SELECT 1 FROM users) AND NOT EXISTS (SELECT 1 FROM organizations);

INSERT INTO workspaces (organization_id, name, description, is_default, created_by)
SELECT o.organization_id, 'General', 'Default workspace', TRUE, o.created_by
FROM organizations o
WHERE NOT EXISTS (SELECT 1 FROM workspaces w WHERE w.organization_id = o.organization_id);

INSERT IGNORE INTO organization_members (organization_id, user_id, role)
SELECT o.organization_id, u.user_id, u.role
FROM users u
JOIN organizations o ON o.slug = 'default-organization'
WHERE NOT EXISTS (SELECT 1 FROM organization_members om WHERE om.user_id = u.user_id);

INSERT IGNORE INTO workspace_members (workspace_id, user_id)
SELECT w.workspace_id, om.user_id
FROM workspaces w
JOIN organization_members om ON om.organization_id = w.organization_id
WHERE w.is_default = TRUE;

-- ------------------------------------------------------------
-- 5. Projects become organization/workspace scoped
-- ------------------------------------------------------------
ALTER TABLE projects ADD COLUMN organization_id INT NULL;
ALTER TABLE projects ADD COLUMN workspace_id INT NULL;
ALTER TABLE projects ADD COLUMN created_by INT NULL;
ALTER TABLE projects ADD COLUMN updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP;
UPDATE projects SET organization_id = (SELECT MIN(o.organization_id) FROM organizations o) WHERE organization_id IS NULL;
UPDATE projects p
JOIN workspaces w ON w.organization_id = p.organization_id AND w.is_default = TRUE
SET p.workspace_id = w.workspace_id
WHERE p.workspace_id IS NULL;
ALTER TABLE projects MODIFY organization_id INT NOT NULL;
ALTER TABLE projects MODIFY workspace_id INT NOT NULL;
ALTER TABLE projects DROP INDEX name;
ALTER TABLE projects ADD UNIQUE KEY uq_project_org_name (organization_id, name);
ALTER TABLE projects ADD KEY idx_project_workspace (workspace_id);
ALTER TABLE projects ADD CONSTRAINT fk_project_org FOREIGN KEY (organization_id) REFERENCES organizations(organization_id) ON DELETE CASCADE;
ALTER TABLE projects ADD CONSTRAINT fk_project_workspace FOREIGN KEY (workspace_id) REFERENCES workspaces(workspace_id) ON DELETE RESTRICT;
ALTER TABLE projects ADD CONSTRAINT fk_project_creator FOREIGN KEY (created_by) REFERENCES users(user_id) ON DELETE SET NULL;

ALTER TABLE project_members ADD COLUMN role ENUM('MANAGER', 'CONTRIBUTOR', 'VIEWER') NOT NULL DEFAULT 'CONTRIBUTOR';
INSERT INTO project_members (project_id, user_id, role)
SELECT p.project_id, p.manager_id, 'MANAGER' FROM projects p
ON DUPLICATE KEY UPDATE role = 'MANAGER';

-- ------------------------------------------------------------
-- 6. Skills become organization scoped
-- ------------------------------------------------------------
ALTER TABLE skills ADD COLUMN organization_id INT NULL;
UPDATE skills SET organization_id = (SELECT MIN(o.organization_id) FROM organizations o) WHERE organization_id IS NULL;
ALTER TABLE skills MODIFY organization_id INT NOT NULL;
ALTER TABLE skills DROP INDEX name;
ALTER TABLE skills ADD UNIQUE KEY uq_skill_org_name (organization_id, name);
ALTER TABLE skills ADD CONSTRAINT fk_skill_org FOREIGN KEY (organization_id) REFERENCES organizations(organization_id) ON DELETE CASCADE;

-- ------------------------------------------------------------
-- 7. Tasks: In Review column, board ordering, audit columns
-- ------------------------------------------------------------
ALTER TABLE tasks MODIFY status ENUM('NOT_STARTED', 'IN_PROGRESS', 'IN_REVIEW', 'COMPLETED', 'BLOCKED') NOT NULL DEFAULT 'NOT_STARTED';
ALTER TABLE tasks ADD COLUMN position DOUBLE NOT NULL DEFAULT 0;
ALTER TABLE tasks ADD COLUMN created_by INT NULL;
ALTER TABLE tasks ADD COLUMN completed_at DATETIME NULL;
ALTER TABLE tasks ADD COLUMN updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP;
UPDATE tasks SET position = task_id * 1000 WHERE position = 0;
ALTER TABLE tasks ADD KEY idx_task_project_status (project_id, status);
ALTER TABLE tasks ADD KEY idx_task_deadline (deadline);
ALTER TABLE tasks ADD CONSTRAINT fk_task_creator FOREIGN KEY (created_by) REFERENCES users(user_id) ON DELETE SET NULL;

CREATE TABLE IF NOT EXISTS task_subtasks (
    subtask_id INT AUTO_INCREMENT PRIMARY KEY,
    task_id INT NOT NULL,
    title VARCHAR(200) NOT NULL,
    is_done BOOLEAN NOT NULL DEFAULT FALSE,
    position INT NOT NULL DEFAULT 0,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    KEY idx_subtask_task (task_id),
    CONSTRAINT fk_subtask_task FOREIGN KEY (task_id) REFERENCES tasks(task_id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS labels (
    label_id INT AUTO_INCREMENT PRIMARY KEY,
    project_id INT NOT NULL,
    name VARCHAR(40) NOT NULL,
    color VARCHAR(20) NOT NULL DEFAULT 'slate',
    UNIQUE KEY uq_label_project_name (project_id, name),
    CONSTRAINT fk_label_project FOREIGN KEY (project_id) REFERENCES projects(project_id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS task_labels (
    task_id INT NOT NULL,
    label_id INT NOT NULL,
    PRIMARY KEY (task_id, label_id),
    CONSTRAINT fk_tasklabel_task FOREIGN KEY (task_id) REFERENCES tasks(task_id) ON DELETE CASCADE,
    CONSTRAINT fk_tasklabel_label FOREIGN KEY (label_id) REFERENCES labels(label_id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS task_comments (
    comment_id INT AUTO_INCREMENT PRIMARY KEY,
    task_id INT NOT NULL,
    user_id INT NULL,
    body TEXT NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NULL,
    KEY idx_comment_task (task_id, created_at),
    CONSTRAINT fk_comment_task FOREIGN KEY (task_id) REFERENCES tasks(task_id) ON DELETE CASCADE,
    CONSTRAINT fk_comment_user FOREIGN KEY (user_id) REFERENCES users(user_id) ON DELETE SET NULL
) ENGINE=InnoDB;

-- ------------------------------------------------------------
-- 8. Smart allocation: per-organization weights and decision history
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS allocation_settings (
    organization_id INT PRIMARY KEY,
    weight_skill DECIMAL(6,4) NOT NULL DEFAULT 0.4000,
    weight_workload DECIMAL(6,4) NOT NULL DEFAULT 0.2500,
    weight_availability DECIMAL(6,4) NOT NULL DEFAULT 0.2000,
    weight_deadline DECIMAL(6,4) NOT NULL DEFAULT 0.1500,
    updated_by INT NULL,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    CONSTRAINT fk_allocsettings_org FOREIGN KEY (organization_id) REFERENCES organizations(organization_id) ON DELETE CASCADE,
    CONSTRAINT fk_allocsettings_user FOREIGN KEY (updated_by) REFERENCES users(user_id) ON DELETE SET NULL
) ENGINE=InnoDB;

INSERT IGNORE INTO allocation_settings (organization_id) SELECT organization_id FROM organizations;

CREATE TABLE IF NOT EXISTS allocation_decisions (
    decision_id INT AUTO_INCREMENT PRIMARY KEY,
    organization_id INT NOT NULL,
    project_id INT NOT NULL,
    task_id INT NOT NULL,
    decision ENUM('APPROVED', 'REJECTED') NOT NULL,
    recommended_user_id INT NULL,
    chosen_user_id INT NULL,
    decided_by INT NULL,
    overall_score DOUBLE NOT NULL DEFAULT 0,
    skill_score DOUBLE NOT NULL DEFAULT 0,
    workload_score DOUBLE NOT NULL DEFAULT 0,
    availability_score DOUBLE NOT NULL DEFAULT 0,
    deadline_score DOUBLE NOT NULL DEFAULT 0,
    handoff_bonus DOUBLE NOT NULL DEFAULT 0,
    weights JSON NULL,
    candidates JSON NULL,
    explanation TEXT NULL,
    trigger_reason VARCHAR(255) NULL,
    note VARCHAR(500) NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    KEY idx_decision_org_created (organization_id, created_at),
    KEY idx_decision_task (task_id),
    CONSTRAINT fk_decision_org FOREIGN KEY (organization_id) REFERENCES organizations(organization_id) ON DELETE CASCADE,
    CONSTRAINT fk_decision_project FOREIGN KEY (project_id) REFERENCES projects(project_id) ON DELETE CASCADE,
    CONSTRAINT fk_decision_task FOREIGN KEY (task_id) REFERENCES tasks(task_id) ON DELETE CASCADE,
    CONSTRAINT fk_decision_recommended FOREIGN KEY (recommended_user_id) REFERENCES users(user_id) ON DELETE SET NULL,
    CONSTRAINT fk_decision_chosen FOREIGN KEY (chosen_user_id) REFERENCES users(user_id) ON DELETE SET NULL,
    CONSTRAINT fk_decision_decider FOREIGN KEY (decided_by) REFERENCES users(user_id) ON DELETE SET NULL
) ENGINE=InnoDB;

ALTER TABLE task_assignments ADD KEY idx_assignment_task_active (task_id, is_active);

-- Collaboration history: organization scoped, pair stored as (lower id, higher id)
ALTER TABLE collaboration_history ADD COLUMN organization_id INT NULL;
UPDATE collaboration_history SET organization_id = (SELECT MIN(o.organization_id) FROM organizations o) WHERE organization_id IS NULL;
UPDATE IGNORE collaboration_history
SET user1_id = user1_id + user2_id, user2_id = user1_id - user2_id, user1_id = user1_id - user2_id
WHERE user1_id > user2_id;
ALTER TABLE collaboration_history ADD UNIQUE KEY uq_collab_org_pair (organization_id, user1_id, user2_id);
ALTER TABLE collaboration_history ADD KEY idx_collab_user1 (user1_id);
ALTER TABLE collaboration_history DROP INDEX uq_collab_pair;
ALTER TABLE collaboration_history ADD CONSTRAINT fk_collab_org FOREIGN KEY (organization_id) REFERENCES organizations(organization_id) ON DELETE CASCADE;

-- ------------------------------------------------------------
-- 9. Files and attachments
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS files (
    file_id INT AUTO_INCREMENT PRIMARY KEY,
    organization_id INT NOT NULL,
    project_id INT NULL,
    uploaded_by INT NULL,
    original_name VARCHAR(255) NOT NULL,
    stored_name VARCHAR(120) NOT NULL,
    mime_type VARCHAR(120) NOT NULL,
    extension VARCHAR(12) NOT NULL,
    size_bytes BIGINT NOT NULL,
    scope ENUM('PROJECT', 'TASK', 'CHAT') NOT NULL DEFAULT 'PROJECT',
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    UNIQUE KEY uq_file_stored (stored_name),
    KEY idx_file_org (organization_id, created_at),
    KEY idx_file_project (project_id),
    CONSTRAINT fk_file_org FOREIGN KEY (organization_id) REFERENCES organizations(organization_id) ON DELETE CASCADE,
    CONSTRAINT fk_file_project FOREIGN KEY (project_id) REFERENCES projects(project_id) ON DELETE CASCADE,
    CONSTRAINT fk_file_uploader FOREIGN KEY (uploaded_by) REFERENCES users(user_id) ON DELETE SET NULL
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS task_attachments (
    task_id INT NOT NULL,
    file_id INT NOT NULL,
    PRIMARY KEY (task_id, file_id),
    CONSTRAINT fk_taskattach_task FOREIGN KEY (task_id) REFERENCES tasks(task_id) ON DELETE CASCADE,
    CONSTRAINT fk_taskattach_file FOREIGN KEY (file_id) REFERENCES files(file_id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- ------------------------------------------------------------
-- 10. Conversations and messages (one-to-one, group, project chat)
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS conversations (
    conversation_id INT AUTO_INCREMENT PRIMARY KEY,
    organization_id INT NOT NULL,
    type ENUM('DIRECT', 'GROUP', 'PROJECT') NOT NULL,
    name VARCHAR(120) NULL,
    description VARCHAR(500) NULL,
    project_id INT NULL,
    direct_key VARCHAR(60) NULL,
    created_by INT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    last_message_at DATETIME NULL,
    UNIQUE KEY uq_conversation_direct (direct_key),
    UNIQUE KEY uq_conversation_project (project_id),
    KEY idx_conversation_org (organization_id),
    CONSTRAINT fk_conversation_org FOREIGN KEY (organization_id) REFERENCES organizations(organization_id) ON DELETE CASCADE,
    CONSTRAINT fk_conversation_project FOREIGN KEY (project_id) REFERENCES projects(project_id) ON DELETE CASCADE,
    CONSTRAINT fk_conversation_creator FOREIGN KEY (created_by) REFERENCES users(user_id) ON DELETE SET NULL
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS messages (
    message_id BIGINT AUTO_INCREMENT PRIMARY KEY,
    conversation_id INT NOT NULL,
    sender_id INT NULL,
    body TEXT NOT NULL,
    message_type ENUM('TEXT', 'SYSTEM') NOT NULL DEFAULT 'TEXT',
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    edited_at DATETIME NULL,
    deleted_at DATETIME NULL,
    KEY idx_message_conversation (conversation_id, message_id),
    CONSTRAINT fk_message_conversation FOREIGN KEY (conversation_id) REFERENCES conversations(conversation_id) ON DELETE CASCADE,
    CONSTRAINT fk_message_sender FOREIGN KEY (sender_id) REFERENCES users(user_id) ON DELETE SET NULL
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS conversation_members (
    conversation_id INT NOT NULL,
    user_id INT NOT NULL,
    member_role ENUM('OWNER', 'MEMBER') NOT NULL DEFAULT 'MEMBER',
    joined_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    last_read_message_id BIGINT NOT NULL DEFAULT 0,
    last_read_at DATETIME NULL,
    PRIMARY KEY (conversation_id, user_id),
    KEY idx_convmember_user (user_id),
    CONSTRAINT fk_convmember_conversation FOREIGN KEY (conversation_id) REFERENCES conversations(conversation_id) ON DELETE CASCADE,
    CONSTRAINT fk_convmember_user FOREIGN KEY (user_id) REFERENCES users(user_id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS message_attachments (
    message_id BIGINT NOT NULL,
    file_id INT NOT NULL,
    PRIMARY KEY (message_id, file_id),
    CONSTRAINT fk_msgattach_message FOREIGN KEY (message_id) REFERENCES messages(message_id) ON DELETE CASCADE,
    CONSTRAINT fk_msgattach_file FOREIGN KEY (file_id) REFERENCES files(file_id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- ------------------------------------------------------------
-- 11. Notifications, preferences, presence, activity
-- ------------------------------------------------------------
ALTER TABLE notifications ADD COLUMN organization_id INT NULL;
ALTER TABLE notifications ADD COLUMN link VARCHAR(255) NULL;
ALTER TABLE notifications ADD COLUMN read_at DATETIME NULL;
ALTER TABLE notifications ADD KEY idx_notification_user (user_id, is_read, created_at);
ALTER TABLE notifications ADD CONSTRAINT fk_notification_org FOREIGN KEY (organization_id) REFERENCES organizations(organization_id) ON DELETE CASCADE;

CREATE TABLE IF NOT EXISTS notification_preferences (
    user_id INT PRIMARY KEY,
    task_assignments BOOLEAN NOT NULL DEFAULT TRUE,
    deadline_reminders BOOLEAN NOT NULL DEFAULT TRUE,
    risk_alerts BOOLEAN NOT NULL DEFAULT TRUE,
    project_updates BOOLEAN NOT NULL DEFAULT TRUE,
    chat_messages BOOLEAN NOT NULL DEFAULT TRUE,
    invitations BOOLEAN NOT NULL DEFAULT TRUE,
    allocation_decisions BOOLEAN NOT NULL DEFAULT TRUE,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    CONSTRAINT fk_notifpref_user FOREIGN KEY (user_id) REFERENCES users(user_id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS user_presence (
    user_id INT PRIMARY KEY,
    status ENUM('ONLINE', 'OFFLINE') NOT NULL DEFAULT 'OFFLINE',
    connections INT NOT NULL DEFAULT 0,
    last_seen_at DATETIME NULL,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    CONSTRAINT fk_presence_user FOREIGN KEY (user_id) REFERENCES users(user_id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS activity_logs (
    activity_id BIGINT AUTO_INCREMENT PRIMARY KEY,
    organization_id INT NOT NULL,
    project_id INT NULL,
    task_id INT NULL,
    actor_id INT NULL,
    action VARCHAR(60) NOT NULL,
    summary VARCHAR(500) NOT NULL,
    metadata JSON NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    KEY idx_activity_org (organization_id, activity_id),
    KEY idx_activity_project (project_id, activity_id),
    KEY idx_activity_task (task_id, activity_id),
    CONSTRAINT fk_activity_org FOREIGN KEY (organization_id) REFERENCES organizations(organization_id) ON DELETE CASCADE,
    CONSTRAINT fk_activity_project FOREIGN KEY (project_id) REFERENCES projects(project_id) ON DELETE CASCADE,
    CONSTRAINT fk_activity_task FOREIGN KEY (task_id) REFERENCES tasks(task_id) ON DELETE SET NULL,
    CONSTRAINT fk_activity_actor FOREIGN KEY (actor_id) REFERENCES users(user_id) ON DELETE SET NULL
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS risk_alerts (
    task_id INT NOT NULL,
    alert_date DATE NOT NULL,
    alert_kind VARCHAR(20) NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (task_id, alert_date, alert_kind),
    CONSTRAINT fk_riskalert_task FOREIGN KEY (task_id) REFERENCES tasks(task_id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- ------------------------------------------------------------
-- 12. GitHub integration
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS github_integrations (
    integration_id INT AUTO_INCREMENT PRIMARY KEY,
    user_id INT NOT NULL,
    github_user_id BIGINT NOT NULL,
    github_login VARCHAR(100) NOT NULL,
    avatar_url VARCHAR(255) NULL,
    access_token_enc TEXT NOT NULL,
    scope VARCHAR(255) NULL,
    connected_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    UNIQUE KEY uq_github_user (user_id),
    CONSTRAINT fk_github_user FOREIGN KEY (user_id) REFERENCES users(user_id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS github_repositories (
    repo_link_id INT AUTO_INCREMENT PRIMARY KEY,
    organization_id INT NOT NULL,
    project_id INT NOT NULL,
    repo_full_name VARCHAR(200) NOT NULL,
    repo_id BIGINT NULL,
    default_branch VARCHAR(100) NULL,
    html_url VARCHAR(255) NULL,
    is_private BOOLEAN NOT NULL DEFAULT FALSE,
    linked_by INT NULL,
    linked_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    UNIQUE KEY uq_github_repo_project (project_id),
    CONSTRAINT fk_githubrepo_org FOREIGN KEY (organization_id) REFERENCES organizations(organization_id) ON DELETE CASCADE,
    CONSTRAINT fk_githubrepo_project FOREIGN KEY (project_id) REFERENCES projects(project_id) ON DELETE CASCADE,
    CONSTRAINT fk_githubrepo_linker FOREIGN KEY (linked_by) REFERENCES users(user_id) ON DELETE SET NULL
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS github_events (
    event_id INT AUTO_INCREMENT PRIMARY KEY,
    organization_id INT NOT NULL,
    project_id INT NOT NULL,
    task_id INT NOT NULL,
    repo_full_name VARCHAR(200) NOT NULL,
    event_type ENUM('COMMIT', 'PULL_REQUEST') NOT NULL,
    external_id VARCHAR(100) NOT NULL,
    title VARCHAR(500) NOT NULL,
    url VARCHAR(500) NOT NULL,
    author VARCHAR(100) NULL,
    state VARCHAR(30) NULL,
    occurred_at DATETIME NULL,
    linked_by INT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    UNIQUE KEY uq_github_event (task_id, event_type, external_id),
    KEY idx_github_event_project (project_id, created_at),
    CONSTRAINT fk_githubevent_org FOREIGN KEY (organization_id) REFERENCES organizations(organization_id) ON DELETE CASCADE,
    CONSTRAINT fk_githubevent_project FOREIGN KEY (project_id) REFERENCES projects(project_id) ON DELETE CASCADE,
    CONSTRAINT fk_githubevent_task FOREIGN KEY (task_id) REFERENCES tasks(task_id) ON DELETE CASCADE,
    CONSTRAINT fk_githubevent_linker FOREIGN KEY (linked_by) REFERENCES users(user_id) ON DELETE SET NULL
) ENGINE=InnoDB;
