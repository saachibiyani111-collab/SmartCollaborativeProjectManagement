package model;

/**
 * Concrete class representing a Project Manager.
 * Demonstrates Unit 3 (Inheritance, method overriding, polymorphism).
 */
public class ProjectManager extends User {
    private static final long serialVersionUID = 1L;

    private int managedProjectsCount;

    public ProjectManager() {
        super();
        this.role = UserRole.PROJECT_MANAGER;
        this.managedProjectsCount = 0;
    }

    public ProjectManager(int userId, String username, String passwordHash, String fullName, String email) {
        super(userId, username, passwordHash, fullName, email, UserRole.PROJECT_MANAGER);
        this.managedProjectsCount = 0;
    }

    public ProjectManager(int userId, String username, String passwordHash, String fullName, String email, boolean available) {
        super(userId, username, passwordHash, fullName, email, UserRole.PROJECT_MANAGER, available);
        this.managedProjectsCount = 0;
    }

    public int getManagedProjectsCount() {
        return managedProjectsCount;
    }

    public void setManagedProjectsCount(int managedProjectsCount) {
        this.managedProjectsCount = managedProjectsCount;
    }

    // Method Hiding (Unit 2)
    public static String getDefaultRoleDescription() {
        return "Project Manager responsible for planning, smart task allocation, risk tracking, and simulations.";
    }

    @Override
    public String getDashboardTitle() {
        return "Project Management Dashboard - " + fullName;
    }

    @Override
    public boolean canManageProjects() {
        return true;
    }

    @Override
    public String[] getRolePermissions() {
        return new String[] {
            "PROJECT_CREATE", "PROJECT_EDIT", "TASK_CREATE", "TASK_EDIT",
            "SMART_ALLOCATE", "APPROVE_REALLOCATION", "RUN_WHAT_IF", "EXPORT_REPORT"
        };
    }
}
