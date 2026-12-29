package model;

/**
 * Concrete class representing a System Administrator.
 * Demonstrates Unit 3 (Inheritance, super keyword, method overriding)
 * and Unit 2 (Method hiding).
 */
public class Admin extends User {
    private static final long serialVersionUID = 1L;

    public Admin() {
        super();
        this.role = UserRole.ADMIN;
    }

    public Admin(int userId, String username, String passwordHash, String fullName, String email) {
        super(userId, username, passwordHash, fullName, email, UserRole.ADMIN);
    }

    public Admin(int userId, String username, String passwordHash, String fullName, String email, boolean available) {
        super(userId, username, passwordHash, fullName, email, UserRole.ADMIN, available);
    }

    // Method Hiding (Unit 2): Hides static method from User
    public static String getDefaultRoleDescription() {
        return "System Administrator with full access to user management, system logs, and engine weights.";
    }

    // Method Overriding (Unit 3 - Runtime Polymorphism)
    @Override
    public String getDashboardTitle() {
        return "System Administration Console";
    }

    @Override
    public boolean canManageProjects() {
        return true;
    }

    @Override
    public String[] getRolePermissions() {
        return new String[] {
            "USER_CREATE", "USER_EDIT", "USER_DELETE",
            "CONFIG_UPDATE", "VIEW_AUDIT_LOGS", "SYSTEM_SETTINGS"
        };
    }
}
