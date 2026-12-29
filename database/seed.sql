-- ============================================================
-- Demonstration data for LOCAL development ("npm run seed").
--
-- * Based on the original sample_data.sql and the in-memory seed of the Java application
--   (same people, skills, project, 8 tasks, dependencies and collaboration history).
-- * Dates are relative to the day the seed runs, exactly like the desktop application did.
--   That day is @today: "npm run db:seed" sets it to the application's date (APP_TIMEZONE), so
--   "due in 2 days" in this file is "2 days left" in the app at any hour. Run by hand in a MySQL
--   client, the file falls back to the date of the MySQL server.
-- * There is NO TRUNCATE. The seed script refuses to run when the database already has users.
-- * Demo accounts only. Passwords are stored as bcrypt hashes. Demo logins:
--     admin / admin123      manager / manager123    aarav / aarav123    meera / meera123
--     rohan / rohan123      vikram / vikram123      kabir / kabir123    ishita / ishita123
--   Change or delete these accounts before any real use.
-- ============================================================

SET @today = CAST(COALESCE(@today, CURDATE()) AS DATE);

-- 1. Users
INSERT INTO users (user_id, username, password_hash, full_name, email, role, is_available, job_title, avatar_color, is_platform_admin) VALUES
(1, 'admin',   '$2b$10$1Ksx5NtSrvju4vOKjpE5v.ScSV3lZ1khvCeB/FKmKIRX8wekqSJTG', 'System Administrator', 'admin@campus.edu',         'ADMIN',           TRUE, 'Administrator',        'slate',   TRUE),
(2, 'manager', '$2b$10$5JPfIWn.Mh8lksnjub.ykeP8ZA/AXaJO8U9cZ8Uakl/MNzW6Pq/OO', 'Priya Sharma',         'priya.sharma@campus.edu',  'PROJECT_MANAGER', TRUE, 'Project Manager',      'indigo',  FALSE),
(3, 'aarav',   '$2b$10$3MMGbIGb9dE5QZjYibMa1uYPxg6K1iaQSSpNQ6nLxaj9kGLF3plQu', 'Aarav Patel',          'aarav.patel@campus.edu',   'TEAM_MEMBER',     TRUE, 'Backend Developer',    'emerald', FALSE),
(4, 'meera',   '$2b$10$pUAKQNcr9YfJPt46r7EF8emNmLrvV9ow7ZZ0U2SJJrOS84tMyL9d6', 'Meera Sen',            'meera.sen@campus.edu',     'TEAM_MEMBER',     TRUE, 'UI/UX Designer',       'rose',    FALSE),
(5, 'rohan',   '$2b$10$flwuh6TvdDl0gr3j0Uix9eRBnzn00fNusPShSjX7qDT.utabJZPqq', 'Rohan Gupta',          'rohan.gupta@campus.edu',   'TEAM_MEMBER',     TRUE, 'Data and ML Engineer', 'amber',   FALSE),
(6, 'vikram',  '$2b$10$Xy/.P7lCy6hUi4L88gHu7OxhVw4MpSIcMpkPRCnycg8VQmzXdb25C', 'Vikram Singh',         'vikram.singh@campus.edu',  'TEAM_MEMBER',     TRUE, 'Cloud Engineer',       'sky',     FALSE),
(7, 'kabir',   '$2b$10$v.OHzTQEPBnQW.3IPKERxe0EfXbdXgDfzvJvx2bertqeR9Ctsd8gq', 'Kabir Malhotra',       'kabir.malhotra@campus.edu','PROJECT_MANAGER', TRUE, 'Project Manager',      'violet',  FALSE),
(8, 'ishita',  '$2b$10$/ds3TZ25YYmpZyKJaWsyJuQydj/XDNJGzWC7PKyT6tpORt.Pct3.K', 'Ishita Rao',           'ishita.rao@campus.edu',    'TEAM_MEMBER',     TRUE, 'Frontend Developer',   'teal',    FALSE);

-- 2. Organization, workspaces, membership
INSERT INTO organizations (organization_id, name, slug, description, created_by) VALUES
(1, 'Smart Campus Labs', 'smart-campus-labs', 'Student project teams building campus automation tools.', 1);

INSERT INTO workspaces (workspace_id, organization_id, name, description, is_default, created_by) VALUES
(1, 1, 'Product Engineering', 'Campus portal and core platform projects.', TRUE, 1),
(2, 1, 'Research and Analytics', 'Data, analytics and machine learning projects.', FALSE, 1);

INSERT INTO organization_members (organization_id, user_id, role) VALUES
(1, 1, 'ADMIN'), (1, 2, 'PROJECT_MANAGER'), (1, 3, 'TEAM_MEMBER'), (1, 4, 'TEAM_MEMBER'),
(1, 5, 'TEAM_MEMBER'), (1, 6, 'TEAM_MEMBER'), (1, 7, 'PROJECT_MANAGER'), (1, 8, 'TEAM_MEMBER');

INSERT INTO workspace_members (workspace_id, user_id) VALUES
(1, 1), (1, 2), (1, 3), (1, 4), (1, 5), (1, 6), (1, 8),
(2, 1), (2, 7), (2, 5), (2, 8);

INSERT INTO allocation_settings (organization_id) VALUES (1);

-- 3. Skills (original 8 + 2)
INSERT INTO skills (skill_id, organization_id, name, category) VALUES
(1, 1, 'Java', 'Backend'), (2, 1, 'MySQL', 'Database'), (3, 1, 'UI/UX', 'Frontend'), (4, 1, 'Python', 'Backend'),
(5, 1, 'ML', 'Analytics'), (6, 1, 'Cloud', 'Infrastructure'), (7, 1, 'Testing', 'Quality Assurance'),
(8, 1, 'Documentation', 'Technical Writing'), (9, 1, 'React', 'Frontend'), (10, 1, 'DevOps', 'Infrastructure');

-- 4. Member skills (level 1-5, confidence 0-5) - original values
INSERT INTO member_skills (user_id, skill_id, level, confidence) VALUES
(3, 1, 5, 4.8), (3, 2, 4, 4.5), (3, 7, 3, 3.5),
(4, 3, 5, 4.9), (4, 1, 3, 3.2), (4, 8, 4, 4.0),
(5, 4, 5, 4.9), (5, 5, 5, 4.8), (5, 2, 3, 3.0),
(6, 6, 4, 4.2), (6, 1, 4, 4.0), (6, 7, 4, 4.1),
(8, 9, 4, 3.8), (8, 3, 3, 3.1), (8, 7, 2, 2.4);

-- 5. Projects
INSERT INTO projects (project_id, organization_id, workspace_id, name, description, start_date, deadline, status, manager_id, created_by) VALUES
(1, 1, 1, 'Smart Campus Management System', 'A collaborative campus automation portal featuring attendance, gradebook, and facility reservations.',
    @today - INTERVAL 5 DAY, @today + INTERVAL 40 DAY, 'IN_PROGRESS', 2, 2),
(2, 1, 2, 'Library Analytics Portal', 'Usage analytics and reading recommendations for the campus library.',
    @today - INTERVAL 2 DAY, @today + INTERVAL 30 DAY, 'PLANNING', 7, 7);

INSERT INTO project_members (project_id, user_id, role) VALUES
(1, 2, 'MANAGER'), (1, 3, 'CONTRIBUTOR'), (1, 4, 'CONTRIBUTOR'), (1, 5, 'CONTRIBUTOR'), (1, 6, 'CONTRIBUTOR'),
(2, 7, 'MANAGER'), (2, 5, 'CONTRIBUTOR'), (2, 8, 'CONTRIBUTOR');

-- 6. Tasks (project 1 = the original eight tasks)
INSERT INTO tasks (task_id, project_id, title, description, priority, complexity, estimated_hours, progress, status, deadline, assigned_to_user_id, position, created_by, completed_at) VALUES
(1, 1, 'Database Design', 'Design normalized relational schema and create initial tables', 'HIGH', 3, 20, 100, 'COMPLETED', @today + INTERVAL 5 DAY, 3, 1000, 2, NOW() - INTERVAL 1 DAY),
(2, 1, 'Backend Development', 'Implement core service layer, DAO patterns, and business rules', 'HIGH', 4, 45, 35, 'IN_PROGRESS', @today + INTERVAL 10 DAY, 3, 2000, 2, NULL),
(3, 1, 'Frontend UI Components', 'Design and implement user views, dashboards, and navigation', 'MEDIUM', 3, 30, 50, 'IN_PROGRESS', @today + INTERVAL 12 DAY, 4, 3000, 2, NULL),
(4, 1, 'API Integration and Testing', 'Integrate frontend with backend APIs and run unit/integration tests', 'HIGH', 4, 35, 0, 'NOT_STARTED', @today + INTERVAL 15 DAY, NULL, 4000, 2, NULL),
(5, 1, 'System Documentation', 'Prepare user manual, developer guide, and deployment manual', 'LOW', 2, 15, 0, 'NOT_STARTED', @today + INTERVAL 20 DAY, NULL, 5000, 2, NULL),
(6, 1, 'Cloud Deployment Architecture', 'Configure containerization and cloud hosting pipeline', 'HIGH', 5, 25, 0, 'NOT_STARTED', @today + INTERVAL 8 DAY, NULL, 6000, 2, NULL),
(7, 1, 'ML Grade Predictor Module', 'Build predictive model for student course performance', 'HIGH', 5, 40, 20, 'IN_PROGRESS', @today + INTERVAL 2 DAY, 5, 7000, 2, NULL),
(8, 1, 'Python Data Pipeline', 'Ingest and sanitize legacy student records', 'MEDIUM', 4, 30, 10, 'IN_PROGRESS', @today + INTERVAL 4 DAY, 5, 8000, 2, NULL),
(9, 2, 'Usage Data Warehouse', 'Model and load borrowing history into an analytics schema', 'HIGH', 4, 30, 0, 'NOT_STARTED', @today + INTERVAL 14 DAY, NULL, 9000, 7, NULL),
(10, 2, 'Borrowing Trends Dashboard', 'Interactive charts for borrowing trends by department', 'MEDIUM', 3, 24, 0, 'NOT_STARTED', @today + INTERVAL 21 DAY, NULL, 10000, 7, NULL),
(11, 2, 'Recommendation Model Prototype', 'Prototype a reading recommendation model', 'HIGH', 5, 40, 0, 'NOT_STARTED', @today + INTERVAL 24 DAY, NULL, 11000, 7, NULL),
(12, 2, 'Accessibility Review', 'Review the portal screens against accessibility guidelines', 'LOW', 2, 10, 0, 'NOT_STARTED', @today + INTERVAL 25 DAY, 8, 12000, 7, NULL);

-- 7. Required skills per task
INSERT INTO task_skills (task_id, skill_id, required_level) VALUES
(1, 2, 3), (2, 1, 4), (2, 2, 3), (3, 3, 4), (4, 1, 4), (4, 7, 3), (5, 8, 3), (6, 6, 4),
(7, 4, 4), (7, 5, 4), (8, 4, 3), (8, 2, 3),
(9, 2, 3), (9, 4, 3), (10, 9, 3), (10, 3, 3), (11, 4, 4), (11, 5, 4), (12, 3, 3), (12, 8, 2);

-- 8. Dependencies (task depends on ...)
INSERT INTO task_dependencies (task_id, depends_on_task_id, dependency_type) VALUES
(2, 1, 'FINISH_TO_START'), (3, 1, 'FINISH_TO_START'), (4, 2, 'FINISH_TO_START'), (4, 3, 'FINISH_TO_START'),
(5, 4, 'FINISH_TO_START'), (7, 1, 'FINISH_TO_START'), (10, 9, 'FINISH_TO_START'), (11, 9, 'FINISH_TO_START');

-- 9. Assignment history
INSERT INTO task_assignments (task_id, user_id, assigned_by_user_id, score, reason, is_active) VALUES
(1, 3, 2, 94.5, 'Expert database match (MySQL 4) and immediate availability.', TRUE),
(2, 3, 2, 88.0, 'Strong Java competency and high continuity with Database Design.', TRUE),
(3, 4, 2, 95.0, 'Primary UI/UX specialist with light initial workload.', TRUE),
(7, 5, 2, 92.0, 'Dedicated Machine Learning expertise and Python background.', TRUE),
(8, 5, 2, 85.0, 'Assigned data transformation module to match Python expertise.', TRUE),
(12, 8, 7, 78.5, 'Assigned for UI/UX review experience.', TRUE);

-- 10. Collaboration (handoff) history
INSERT INTO collaboration_history (organization_id, user1_id, user2_id, shared_tasks_count, successful_handoffs, delayed_handoffs, last_collaboration) VALUES
(1, 3, 4, 4, 4, 0, @today - INTERVAL 15 DAY),
(1, 3, 6, 3, 3, 0, @today - INTERVAL 20 DAY),
(1, 4, 5, 2, 1, 1, @today - INTERVAL 30 DAY);

-- 11. Labels, subtasks, comments
INSERT INTO labels (label_id, project_id, name, color) VALUES
(1, 1, 'backend', 'blue'), (2, 1, 'frontend', 'violet'), (3, 1, 'infrastructure', 'amber'),
(4, 1, 'documentation', 'slate'), (5, 1, 'data', 'emerald'), (6, 2, 'data', 'emerald'), (7, 2, 'frontend', 'violet');

INSERT INTO task_labels (task_id, label_id) VALUES
(1, 1), (2, 1), (3, 2), (4, 1), (5, 4), (6, 3), (7, 5), (8, 5), (9, 6), (10, 7), (11, 6), (12, 7);

INSERT INTO task_subtasks (task_id, title, is_done, position) VALUES
(2, 'Service layer', TRUE, 1), (2, 'Data access layer', TRUE, 2), (2, 'Business rules and validation', FALSE, 3),
(3, 'Dashboard layout', TRUE, 1), (3, 'Navigation and forms', FALSE, 2);

INSERT INTO task_comments (task_id, user_id, body, created_at) VALUES
(2, 3, 'Service layer is ready for review.', NOW() - INTERVAL 2 DAY),
(2, 2, 'Looks good. Please add the validation rules next.', NOW() - INTERVAL 1 DAY),
(7, 5, 'Training data is still being cleaned, the model is at risk for this deadline.', NOW() - INTERVAL 5 HOUR);

-- 12. Conversations and messages
INSERT INTO conversations (conversation_id, organization_id, type, name, description, project_id, direct_key, created_by, last_message_at) VALUES
(1, 1, 'PROJECT', 'Smart Campus Management System', 'Project chat', 1, NULL, 2, NOW() - INTERVAL 3 HOUR),
(2, 1, 'PROJECT', 'Library Analytics Portal', 'Project chat', 2, NULL, 7, NULL),
(3, 1, 'GROUP', 'Design Sync', 'Weekly design and frontend sync', NULL, NULL, 2, NOW() - INTERVAL 1 DAY),
(4, 1, 'DIRECT', NULL, NULL, NULL, '1:2:3', 2, NOW() - INTERVAL 2 HOUR);

INSERT INTO conversation_members (conversation_id, user_id, member_role) VALUES
(1, 2, 'OWNER'), (1, 3, 'MEMBER'), (1, 4, 'MEMBER'), (1, 5, 'MEMBER'), (1, 6, 'MEMBER'),
(2, 7, 'OWNER'), (2, 5, 'MEMBER'), (2, 8, 'MEMBER'),
(3, 2, 'OWNER'), (3, 3, 'MEMBER'), (3, 4, 'MEMBER'),
(4, 2, 'MEMBER'), (4, 3, 'MEMBER');

INSERT INTO messages (message_id, conversation_id, sender_id, body, created_at) VALUES
(1, 1, 2, 'Welcome to the project chat. Please post blockers here as soon as they appear.', NOW() - INTERVAL 2 DAY),
(2, 1, 3, 'Database design is complete. Backend work has started.', NOW() - INTERVAL 1 DAY),
(3, 1, 5, 'The grade predictor is behind schedule, I may need help with data cleaning.', NOW() - INTERVAL 3 HOUR),
(4, 3, 4, 'Dashboard mockups are in the project files.', NOW() - INTERVAL 1 DAY),
(5, 4, 2, 'Aarav, can you share an estimate for the API layer?', NOW() - INTERVAL 3 HOUR),
(6, 4, 3, 'About four more days. I will update the task progress tonight.', NOW() - INTERVAL 2 HOUR);

UPDATE conversation_members SET last_read_message_id = 3, last_read_at = NOW() WHERE conversation_id = 1 AND user_id = 5;
UPDATE conversation_members SET last_read_message_id = 2, last_read_at = NOW() WHERE conversation_id = 1 AND user_id IN (2, 3);
UPDATE conversation_members SET last_read_message_id = 4, last_read_at = NOW() WHERE conversation_id = 3 AND user_id = 4;
UPDATE conversation_members SET last_read_message_id = 6, last_read_at = NOW() WHERE conversation_id = 4 AND user_id = 3;
UPDATE conversation_members SET last_read_message_id = 5, last_read_at = NOW() WHERE conversation_id = 4 AND user_id = 2;

-- 13. Notifications (the original four + one)
INSERT INTO notifications (user_id, organization_id, title, message, type, is_read, link, created_at) VALUES
(2, 1, 'Project Initialized', 'Project "Smart Campus Management System" has been successfully created.', 'SYSTEM', TRUE, '/projects/1', NOW() - INTERVAL 3 DAY),
(3, 1, 'Task Assigned', 'You have been assigned to "Backend Development".', 'ASSIGNMENT', FALSE, '/tasks/2', NOW() - INTERVAL 2 DAY),
(4, 1, 'Task Assigned', 'You have been assigned to "Frontend UI Components".', 'ASSIGNMENT', FALSE, '/tasks/3', NOW() - INTERVAL 2 DAY),
(5, 1, 'Workload Warning', 'Your workload has reached HIGH level (2 active complex tasks).', 'WARNING', FALSE, '/workload', NOW() - INTERVAL 5 HOUR),
(8, 1, 'Task Assigned', 'You have been assigned to "Accessibility Review".', 'ASSIGNMENT', FALSE, '/tasks/12', NOW() - INTERVAL 1 DAY);

-- 14. Activity history
INSERT INTO activity_logs (organization_id, project_id, task_id, actor_id, action, summary, created_at) VALUES
(1, 1, NULL, 2, 'project.created', 'Priya Sharma created the project', NOW() - INTERVAL 5 DAY),
(1, 1, 1, 3, 'task.completed', 'Aarav Patel completed "Database Design"', NOW() - INTERVAL 1 DAY),
(1, 1, 2, 3, 'task.progress', 'Aarav Patel updated "Backend Development" to 35%', NOW() - INTERVAL 20 HOUR),
(1, 1, 7, 5, 'task.commented', 'Rohan Gupta commented on "ML Grade Predictor Module"', NOW() - INTERVAL 5 HOUR),
(1, 2, NULL, 7, 'project.created', 'Kabir Malhotra created the project', NOW() - INTERVAL 2 DAY);
