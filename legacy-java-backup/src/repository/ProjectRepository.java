package repository;

import model.Project;
import model.Task;
import model.TaskPriority;
import exception.DatabaseOperationException;

import java.sql.*;
import java.time.LocalDate;
import java.util.*;
import java.util.concurrent.ConcurrentHashMap;

/**
 * Repository for Project persistence and project-member associations.
 * Demonstrates Unit 6 (JDBC PreparedStatement, ResultSet) and Unit 5 (Concurrent Collections).
 */
public class ProjectRepository {
    private final DatabaseConnection dbConn;
    private final Map<Integer, Project> projectCache = new ConcurrentHashMap<>();
    private int nextProjectId = 10;

    public ProjectRepository() {
        this.dbConn = DatabaseConnection.getInstance();
        seedDefaultProject();
    }

    private void seedDefaultProject() {
        Project p1 = new Project(1, "Smart Campus Management System",
                "A collaborative campus automation portal featuring attendance, gradebook, and facility reservations.",
                LocalDate.now().minusDays(5), LocalDate.now().plusDays(40), "IN_PROGRESS",
                2, "Priya Sharma");

        p1.addMember(3); // Aarav
        p1.addMember(4); // Meera
        p1.addMember(5); // Rohan
        p1.addMember(6); // Vikram

        // Seed default task references into project model
        p1.addTask(new Task(1, 1, "Database Design", "Design normalized relational schema and create initial tables",
                TaskPriority.HIGH, 3, 20, LocalDate.now().plusDays(5)));
        p1.addTask(new Task(2, 1, "Backend Development", "Implement core service layer, DAO patterns, and business rules",
                TaskPriority.HIGH, 4, 45, LocalDate.now().plusDays(10)));
        p1.addTask(new Task(3, 1, "Frontend UI Components", "Design and implement user views, dashboards, and navigation",
                TaskPriority.MEDIUM, 3, 30, LocalDate.now().plusDays(12)));
        p1.addTask(new Task(4, 1, "API Integration and Testing", "Integrate frontend with backend APIs and run unit/integration tests",
                TaskPriority.HIGH, 4, 35, LocalDate.now().plusDays(15)));

        projectCache.put(p1.getProjectId(), p1);
    }

    public Optional<Project> findById(int projectId) {
        return Optional.ofNullable(projectCache.get(projectId));
    }

    public Optional<Project> findByName(String name) {
        if (name == null) return Optional.empty();
        return projectCache.values().stream()
                .filter(p -> p.getName().equalsIgnoreCase(name.trim()))
                .findFirst();
    }

    public List<Project> findAll() {
        return new ArrayList<>(projectCache.values());
    }

    public synchronized Project save(Project project) {
        if (project.getProjectId() <= 0) {
            project.setProjectId(nextProjectId++);
        }

        if (dbConn.isConnected()) {
            String sql = "INSERT INTO projects (project_id, name, description, start_date, deadline, status, manager_id) " +
                         "VALUES (?, ?, ?, ?, ?, ?, ?) " +
                         "ON DUPLICATE KEY UPDATE name=?, description=?, start_date=?, deadline=?, status=?, manager_id=?";
            try (Connection conn = dbConn.getConnection();
                 PreparedStatement ps = conn.prepareStatement(sql)) {

                ps.setInt(1, project.getProjectId());
                ps.setString(2, project.getName());
                ps.setString(3, project.getDescription());
                ps.setDate(4, java.sql.Date.valueOf(project.getStartDate()));
                ps.setDate(5, java.sql.Date.valueOf(project.getDeadline()));
                ps.setString(6, project.getStatus());
                ps.setInt(7, project.getManagerId());

                ps.setString(8, project.getName());
                ps.setString(9, project.getDescription());
                ps.setDate(10, java.sql.Date.valueOf(project.getStartDate()));
                ps.setDate(11, java.sql.Date.valueOf(project.getDeadline()));
                ps.setString(12, project.getStatus());
                ps.setInt(13, project.getManagerId());

                ps.executeUpdate();
            } catch (SQLException e) {
                System.err.println("Notice: Project saved to memory cache (" + e.getMessage() + ")");
            }
        }

        projectCache.put(project.getProjectId(), project);
        return project;
    }

    public synchronized void addMemberToProject(int projectId, int userId) {
        Project p = projectCache.get(projectId);
        if (p != null) {
            p.addMember(userId);

            if (dbConn.isConnected()) {
                String sql = "INSERT IGNORE INTO project_members (project_id, user_id) VALUES (?, ?)";
                try (Connection conn = dbConn.getConnection();
                     PreparedStatement ps = conn.prepareStatement(sql)) {
                    ps.setInt(1, projectId);
                    ps.setInt(2, userId);
                    ps.executeUpdate();
                } catch (SQLException e) {
                    System.err.println("Warning: Could not save project member association: " + e.getMessage());
                }
            }
        }
    }

    public synchronized void removeMemberFromProject(int projectId, int userId) {
        Project p = projectCache.get(projectId);
        if (p != null) {
            p.removeMember(userId);

            if (dbConn.isConnected()) {
                String sql = "DELETE FROM project_members WHERE project_id = ? AND user_id = ?";
                try (Connection conn = dbConn.getConnection();
                     PreparedStatement ps = conn.prepareStatement(sql)) {
                    ps.setInt(1, projectId);
                    ps.setInt(2, userId);
                    ps.executeUpdate();
                } catch (SQLException e) {
                    System.err.println("Warning: Could not remove project member: " + e.getMessage());
                }
            }
        }
    }

    public synchronized void delete(int projectId) {
        projectCache.remove(projectId);

        if (dbConn.isConnected()) {
            String sql = "DELETE FROM projects WHERE project_id = ?";
            try (Connection conn = dbConn.getConnection();
                 PreparedStatement ps = conn.prepareStatement(sql)) {
                ps.setInt(1, projectId);
                ps.executeUpdate();
            } catch (SQLException e) {
                throw new DatabaseOperationException("Failed to delete project: " + e.getMessage(), e);
            }
        }
    }
}
