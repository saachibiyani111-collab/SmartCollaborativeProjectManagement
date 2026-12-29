-- ============================================================
-- SMART COLLABORATIVE PROJECT MANAGEMENT AND TASK ALLOCATION SYSTEM
-- Sample Data Setup
-- ============================================================

USE smart_project_management;

-- Clear previous data in reverse dependency order
SET FOREIGN_KEY_CHECKS = 0;
TRUNCATE TABLE collaboration_history;
TRUNCATE TABLE notifications;
TRUNCATE TABLE task_assignments;
TRUNCATE TABLE task_dependencies;
TRUNCATE TABLE task_skills;
TRUNCATE TABLE tasks;
TRUNCATE TABLE member_skills;
TRUNCATE TABLE skills;
TRUNCATE TABLE project_members;
TRUNCATE TABLE projects;
TRUNCATE TABLE users;
SET FOREIGN_KEY_CHECKS = 1;

-- 1. Insert Users (Admin, Project Manager, Team Members)
INSERT INTO users (user_id, username, password_hash, full_name, email, role, is_available) VALUES
(1, 'admin', 'admin123', 'System Administrator', 'admin@campus.edu', 'ADMIN', TRUE),
(2, 'manager', 'manager123', 'Priya Sharma', 'priya.sharma@campus.edu', 'PROJECT_MANAGER', TRUE),
(3, 'aarav', 'aarav123', 'Aarav Patel', 'aarav.patel@campus.edu', 'TEAM_MEMBER', TRUE),
(4, 'meera', 'meera123', 'Meera Sen', 'meera.sen@campus.edu', 'TEAM_MEMBER', TRUE),
(5, 'rohan', 'rohan123', 'Rohan Gupta', 'rohan.gupta@campus.edu', 'TEAM_MEMBER', TRUE),
(6, 'vikram', 'vikram123', 'Vikram Singh', 'vikram.singh@campus.edu', 'TEAM_MEMBER', TRUE);

-- 2. Insert Skills
INSERT INTO skills (skill_id, name, category) VALUES
(1, 'Java', 'Backend'),
(2, 'MySQL', 'Database'),
(3, 'UI/UX', 'Frontend'),
(4, 'Python', 'Backend'),
(5, 'ML', 'Analytics'),
(6, 'Cloud', 'Infrastructure'),
(7, 'Testing', 'Quality Assurance'),
(8, 'Documentation', 'Technical Writing');

-- 3. Insert Member Skills (Levels 1 to 5)
-- Aarav: Java 5, MySQL 4, Testing 3
INSERT INTO member_skills (user_id, skill_id, level, confidence) VALUES
(3, 1, 5, 4.8),
(3, 2, 4, 4.5),
(3, 7, 3, 3.5);

-- Meera: UI/UX 5, Java 3, Documentation 4
INSERT INTO member_skills (user_id, skill_id, level, confidence) VALUES
(4, 3, 5, 4.9),
(4, 1, 3, 3.2),
(4, 8, 4, 4.0);

-- Rohan: Python 5, ML 5, MySQL 3
INSERT INTO member_skills (user_id, skill_id, level, confidence) VALUES
(5, 4, 5, 4.9),
(5, 5, 5, 4.8),
(5, 2, 3, 3.0);

-- Vikram: Cloud 4, Java 4, Testing 4
INSERT INTO member_skills (user_id, skill_id, level, confidence) VALUES
(6, 6, 4, 4.2),
(6, 1, 4, 4.0),
(6, 7, 4, 4.1);

-- 4. Insert Sample Project
INSERT INTO projects (project_id, name, description, start_date, deadline, status, manager_id) VALUES
(1, 'Smart Campus Management System', 'A collaborative campus automation portal featuring attendance, gradebook, and facility reservations.', '2026-10-01', '2026-11-15', 'IN_PROGRESS', 2);

-- 5. Add Members to the Project
INSERT INTO project_members (project_id, user_id) VALUES
(1, 3), -- Aarav
(1, 4), -- Meera
(1, 5), -- Rohan
(1, 6); -- Vikram

-- 6. Insert Tasks
-- Dates are set relative to early October 2026
INSERT INTO tasks (task_id, project_id, title, description, priority, complexity, estimated_hours, progress, status, deadline, assigned_to_user_id) VALUES
(1, 1, 'Database Design', 'Design normalized relational schema and create initial tables', 'HIGH', 3, 20, 100, 'COMPLETED', '2026-10-10', 3),
(2, 1, 'Backend Development', 'Implement core service layer, DAO patterns, and business rules', 'HIGH', 4, 45, 35, 'IN_PROGRESS', '2026-10-25', 3),
(3, 1, 'Frontend UI Components', 'Design and implement user views, dashboards, and navigation', 'MEDIUM', 3, 30, 50, 'IN_PROGRESS', '2026-10-28', 4),
(4, 1, 'API Integration and Testing', 'Integrate frontend with backend APIs and run unit/integration tests', 'HIGH', 4, 35, 0, 'NOT_STARTED', '2026-11-05', NULL),
(5, 1, 'System Documentation', 'Prepare user manual, developer guide, and deployment manual', 'LOW', 2, 15, 0, 'NOT_STARTED', '2026-11-12', NULL),
(6, 1, 'Cloud Deployment Architecture', 'Configure containerization and cloud hosting pipeline', 'HIGH', 5, 25, 0, 'NOT_STARTED', '2026-11-02', NULL);

-- Assign Rohan extra active tasks so his workload is realistically HIGH
INSERT INTO tasks (task_id, project_id, title, description, priority, complexity, estimated_hours, progress, status, deadline, assigned_to_user_id) VALUES
(7, 1, 'ML Grade Predictor Module', 'Build predictive model for student course performance', 'HIGH', 5, 40, 20, 'IN_PROGRESS', '2026-10-20', 5),
(8, 1, 'Python Data Pipeline', 'Ingest and sanitize legacy student records', 'MEDIUM', 4, 30, 10, 'IN_PROGRESS', '2026-10-22', 5);

-- 7. Task Required Skills
-- Task 1: Database Design -> MySQL 3
INSERT INTO task_skills (task_id, skill_id, required_level) VALUES (1, 2, 3);
-- Task 2: Backend Development -> Java 4, MySQL 3
INSERT INTO task_skills (task_id, skill_id, required_level) VALUES (2, 1, 4), (2, 2, 3);
-- Task 3: Frontend UI Components -> UI/UX 4
INSERT INTO task_skills (task_id, skill_id, required_level) VALUES (3, 3, 4);
-- Task 4: API Integration & Testing -> Java 4, Testing 3
INSERT INTO task_skills (task_id, skill_id, required_level) VALUES (4, 1, 4), (4, 7, 3);
-- Task 5: System Documentation -> Documentation 3
INSERT INTO task_skills (task_id, skill_id, required_level) VALUES (5, 8, 3);
-- Task 6: Cloud Deployment Architecture -> Cloud 4
INSERT INTO task_skills (task_id, skill_id, required_level) VALUES (6, 6, 4);
-- Task 7: ML Grade Predictor Module -> Python 4, ML 4
INSERT INTO task_skills (task_id, skill_id, required_level) VALUES (7, 4, 4), (7, 5, 4);
-- Task 8: Python Data Pipeline -> Python 3, MySQL 3
INSERT INTO task_skills (task_id, skill_id, required_level) VALUES (8, 4, 3), (8, 2, 3);

-- 8. Task Dependencies
-- Backend Development depends on Database Design
INSERT INTO task_dependencies (task_id, depends_on_task_id, dependency_type) VALUES (2, 1, 'FINISH_TO_START');
-- Frontend UI depends on Database Design
INSERT INTO task_dependencies (task_id, depends_on_task_id, dependency_type) VALUES (3, 1, 'FINISH_TO_START');
-- API Integration depends on Backend Development AND Frontend UI
INSERT INTO task_dependencies (task_id, depends_on_task_id, dependency_type) VALUES (4, 2, 'FINISH_TO_START'), (4, 3, 'FINISH_TO_START');
-- System Documentation depends on API Integration
INSERT INTO task_dependencies (task_id, depends_on_task_id, dependency_type) VALUES (5, 4, 'FINISH_TO_START');
-- ML Grade Predictor depends on Database Design
INSERT INTO task_dependencies (task_id, depends_on_task_id, dependency_type) VALUES (7, 1, 'FINISH_TO_START');

-- 9. Initial Task Assignment Records
INSERT INTO task_assignments (task_id, user_id, assigned_by_user_id, score, reason, is_active) VALUES
(1, 3, 2, 94.5, 'Expert database match (MySQL 4) and immediate availability.', TRUE),
(2, 3, 2, 88.0, 'Strong Java competency and high continuity with Database Design.', TRUE),
(3, 4, 2, 95.0, 'Primary UI/UX specialist with light initial workload.', TRUE),
(7, 5, 2, 92.0, 'Dedicated Machine Learning expertise and Python background.', TRUE),
(8, 5, 2, 85.0, 'Assigned data transformation module to match Python expertise.', TRUE);

-- 10. Collaboration History Records
INSERT INTO collaboration_history (user1_id, user2_id, shared_tasks_count, successful_handoffs, delayed_handoffs, last_collaboration) VALUES
(3, 4, 4, 4, 0, '2026-09-20'), -- Aarav and Meera have great synergy
(3, 6, 3, 3, 0, '2026-09-15'), -- Aarav and Vikram
(4, 5, 2, 1, 1, '2026-08-30'); -- Meera and Rohan

-- 11. Notifications
INSERT INTO notifications (user_id, title, message, type, is_read) VALUES
(2, 'Project Initialized', 'Project "Smart Campus Management System" has been successfully created.', 'SYSTEM', TRUE),
(3, 'Task Assigned', 'You have been assigned to "Backend Development".', 'ASSIGNMENT', FALSE),
(4, 'Task Assigned', 'You have been assigned to "Frontend UI Components".', 'ASSIGNMENT', FALSE),
(5, 'Workload Warning', 'Your workload has reached HIGH level (2 active complex tasks).', 'WARNING', FALSE);
