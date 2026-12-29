package model;

/**
 * Enumeration representing user authorization roles in the collaborative system.
 */
public enum UserRole {
    ADMIN("Administrator"),
    PROJECT_MANAGER("Project Manager"),
    TEAM_MEMBER("Team Member");

    private final String displayName;

    UserRole(String displayName) {
        this.displayName = displayName;
    }

    public String getDisplayName() {
        return displayName;
    }

    @Override
    public String toString() {
        return displayName;
    }
}
