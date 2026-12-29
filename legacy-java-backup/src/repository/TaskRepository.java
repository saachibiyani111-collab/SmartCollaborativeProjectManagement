package repository;

import model.*;
import exception.DatabaseOperationException;

import java.sql.*;
import java.time.LocalDate;
import java.util.*;
import java.util.concurrent.ConcurrentHashMap;

/**
 * Repository for Task entity management, including required skills,
 * task dependencies, and assignment history tracking.
 * Demonstrates Unit 6 (JDBC PreparedStatement, ResultSet, transactions).
 */
public class TaskRepository {
    private final DatabaseConnection dbConn;
    private final Map<Integer, Task> taskCache = new ConcurrentHashMap<>();
    private int nextTaskId = 20;

    public TaskRepository() {
        this.dbConn = DatabaseConnection.getInstance();
        seedDefaultTasks();
    }

    private void seedDefaultTasks() {
        // Project 1 Tasks
        Task t1 = new Task(1, 1, "Database Design", "Design normalized relational schema and create initial tables",
                TaskPriority.HIGH, 3, 20, 100, TaskStatus.COMPLETED, LocalDate.now().plusDays(5), 3, "Aarav Patel");
        t1.addRequiredSkill(new Skill(2, "MySQL", 3));

        Task t2 = new Task(2, 1, "Backend Development", "Implement core service layer, DAO patterns, and business rules",
                TaskPriority.HIGH, 4, 45, 35, TaskStatus.IN_PROGRESS, LocalDate.now().plusDays(10), 3, "Aarav Patel");
        t2.addRequiredSkill(new Skill(1, "Java", 4));
        t2.addRequiredSkill(new Skill(2, "MySQL", 3));
        t2.addPrerequisite(1);

        Task t3 = new Task(3, 1, "Frontend UI Components", "Design and implement user views, dashboards, and navigation",
                TaskPriority.MEDIUM, 3, 30, 50, TaskStatus.IN_PROGRESS, LocalDate.now().plusDays(12), 4, "Meera Sen");
        t3.addRequiredSkill(new Skill(3, "UI/UX", 4));
        t3.addPrerequisite(1);

        Task t4 = new Task(4, 1, "API Integration and Testing", "Integrate frontend with backend APIs and run unit/integration tests",
                TaskPriority.HIGH, 4, 35, 0, TaskStatus.NOT_STARTED, LocalDate.now().plusDays(15), null, "Unassigned");
        t4.addRequiredSkill(new Skill(1, "Java", 4));
        t4.addRequiredSkill(new Skill(7, "Testing", 3));
        t4.addPrerequisite(2);
        t4.addPrerequisite(3);

        Task t5 = new Task(5, 1, "System Documentation", "Prepare user manual, developer guide, and deployment manual",
                TaskPriority.LOW, 2, 15, 0, TaskStatus.NOT_STARTED, LocalDate.now().plusDays(20), null, "Unassigned");
        t5.addRequiredSkill(new Skill(8, "Documentation", 3));
        t5.addPrerequisite(4);

        Task t6 = new Task(6, 1, "Cloud Deployment Architecture", "Configure containerization and cloud hosting pipeline",
                TaskPriority.HIGH, 5, 25, 0, TaskStatus.NOT_STARTED, LocalDate.now().plusDays(8), null, "Unassigned");
        t6.addRequiredSkill(new Skill(6, "Cloud", 4));

        Task t7 = new Task(7, 1, "ML Grade Predictor Module", "Build predictive model for student course performance",
                TaskPriority.HIGH, 5, 40, 20, TaskStatus.IN_PROGRESS, LocalDate.now().plusDays(2), 5, "Rohan Gupta");
        t7.addRequiredSkill(new Skill(4, "Python", 4));
        t7.addRequiredSkill(new Skill(5, "ML", 4));
        t7.addPrerequisite(1);

        Task t8 = new Task(8, 1, "Python Data Pipeline", "Ingest and sanitize legacy student records",
                TaskPriority.MEDIUM, 4, 30, 10, TaskStatus.IN_PROGRESS, LocalDate.now().plusDays(4), 5, "Rohan Gupta");
        t8.addRequiredSkill(new Skill(4, "Python", 3));
        t8.addRequiredSkill(new Skill(2, "MySQL", 3));

        putToCache(t1);
        putToCache(t2);
        putToCache(t3);
        putToCache(t4);
        putToCache(t5);
        putToCache(t6);
        putToCache(t7);
        putToCache(t8);
    }

    private void putToCache(Task task) {
        taskCache.put(task.getTaskId(), task);
        if (task.getTaskId() >= nextTaskId) {
            nextTaskId = task.getTaskId() + 1;
        }
    }

    public Optional<Task> findById(int taskId) {
        return Optional.ofNullable(taskCache.get(taskId));
    }

    public List<Task> findByProject(int projectId) {
        List<Task> list = new ArrayList<>();
        for (Task t : taskCache.values()) {
            if (t.getProjectId() == projectId) {
                list.add(t);
            }
        }
        Collections.sort(list);
        return list;
    }

    public List<Task> findByAssignee(int userId) {
        List<Task> list = new ArrayList<>();
        for (Task t : taskCache.values()) {
            if (t.getAssignedUserId() != null && t.getAssignedUserId() == userId) {
                list.add(t);
            }
        }
        Collections.sort(list);
        return list;
    }

    public List<Task> findAll() {
        List<Task> list = new ArrayList<>(taskCache.values());
        Collections.sort(list);
        return list;
    }

    public synchronized Task save(Task task) {
        if (task.getTaskId() <= 0) {
            task.setTaskId(nextTaskId++);
        }

        if (dbConn.isConnected()) {
            String sql = "INSERT INTO tasks (task_id, project_id, title, description, priority, complexity, " +
                         "estimated_hours, progress, status, deadline, assigned_to_user_id) " +
                         "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) " +
                         "ON DUPLICATE KEY UPDATE title=?, description=?, priority=?, complexity=?, " +
                         "estimated_hours=?, progress=?, status=?, deadline=?, assigned_to_user_id=?";
            try (Connection conn = dbConn.getConnection();
                 PreparedStatement ps = conn.prepareStatement(sql)) {

                ps.setInt(1, task.getTaskId());
                ps.setInt(2, task.getProjectId());
                ps.setString(3, task.getTitle());
                ps.setString(4, task.getDescription());
                ps.setString(5, task.getPriority().name());
                ps.setInt(6, task.getComplexity());
                ps.setInt(7, task.getEstimatedHours());
                ps.setInt(8, task.getProgress());
                ps.setString(9, task.getStatus().name());
                ps.setDate(10, java.sql.Date.valueOf(task.getDeadline()));
                if (task.getAssignedUserId() != null) {
                    ps.setInt(11, task.getAssignedUserId());
                } else {
                    ps.setNull(11, Types.INTEGER);
                }

                // Update params
                ps.setString(12, task.getTitle());
                ps.setString(13, task.getDescription());
                ps.setString(14, task.getPriority().name());
                ps.setInt(15, task.getComplexity());
                ps.setInt(16, task.getEstimatedHours());
                ps.setInt(17, task.getProgress());
                ps.setString(18, task.getStatus().name());
                ps.setDate(19, java.sql.Date.valueOf(task.getDeadline()));
                if (task.getAssignedUserId() != null) {
                    ps.setInt(20, task.getAssignedUserId());
                } else {
                    ps.setNull(20, Types.INTEGER);
                }

                ps.executeUpdate();
            } catch (SQLException e) {
                System.err.println("Notice: Task saved to memory cache (" + e.getMessage() + ")");
            }
        }

        putToCache(task);
        return task;
    }

    public synchronized void updateProgress(int taskId, int progress, TaskStatus status) {
        Task t = taskCache.get(taskId);
        if (t != null) {
            t.updateProgress(progress, status);
            save(t);
        }
    }

    public synchronized void updateAssignment(int taskId, Integer userId, String userName) {
        Task t = taskCache.get(taskId);
        if (t != null) {
            t.setAssignedUserId(userId);
            t.setAssignedUserName(userName != null ? userName : "Unassigned");
            save(t);
        }
    }

    public synchronized void addDependency(int taskId, int dependsOnTaskId) {
        Task t = taskCache.get(taskId);
        if (t != null && taskId != dependsOnTaskId) {
            t.addPrerequisite(dependsOnTaskId);

            if (dbConn.isConnected()) {
                String sql = "INSERT IGNORE INTO task_dependencies (task_id, depends_on_task_id, dependency_type) VALUES (?, ?, 'FINISH_TO_START')";
                try (Connection conn = dbConn.getConnection();
                     PreparedStatement ps = conn.prepareStatement(sql)) {
                    ps.setInt(1, taskId);
                    ps.setInt(2, dependsOnTaskId);
                    ps.executeUpdate();
                } catch (SQLException e) {
                    System.err.println("Warning: Could not save dependency to DB: " + e.getMessage());
                }
            }
        }
    }

    public synchronized void removeDependency(int taskId, int dependsOnTaskId) {
        Task t = taskCache.get(taskId);
        if (t != null) {
            t.removePrerequisite(dependsOnTaskId);

            if (dbConn.isConnected()) {
                String sql = "DELETE FROM task_dependencies WHERE task_id = ? AND depends_on_task_id = ?";
                try (Connection conn = dbConn.getConnection();
                     PreparedStatement ps = conn.prepareStatement(sql)) {
                    ps.setInt(1, taskId);
                    ps.setInt(2, dependsOnTaskId);
                    ps.executeUpdate();
                } catch (SQLException e) {
                    System.err.println("Warning: Could not remove dependency from DB: " + e.getMessage());
                }
            }
        }
    }

    public synchronized void delete(int taskId) {
        taskCache.remove(taskId);
        // Remove from dependencies of other tasks
        for (Task t : taskCache.values()) {
            t.removePrerequisite(taskId);
        }

        if (dbConn.isConnected()) {
            String sql = "DELETE FROM tasks WHERE task_id = ?";
            try (Connection conn = dbConn.getConnection();
                 PreparedStatement ps = conn.prepareStatement(sql)) {
                ps.setInt(1, taskId);
                ps.executeUpdate();
            } catch (SQLException e) {
                throw new DatabaseOperationException("Failed to delete task: " + e.getMessage(), e);
            }
        }
    }

    public void recordAssignmentHistory(int taskId, int userId, int assignedBy, double score, String reason) {
        if (dbConn.isConnected()) {
            String sql = "INSERT INTO task_assignments (task_id, user_id, assigned_by_user_id, score, reason, is_active) " +
                         "VALUES (?, ?, ?, ?, ?, TRUE)";
            try (Connection conn = dbConn.getConnection();
                 PreparedStatement ps = conn.prepareStatement(sql)) {
                ps.setInt(1, taskId);
                ps.setInt(2, userId);
                ps.setInt(3, assignedBy);
                ps.setDouble(4, score);
                ps.setString(5, reason);
                ps.executeUpdate();
            } catch (SQLException e) {
                System.err.println("Warning: Could not record assignment history in DB: " + e.getMessage());
            }
        }
    }
}
