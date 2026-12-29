package exception;

/**
 * Custom Checked Exception thrown when attempting to create a project with a duplicate name.
 */
public class DuplicateProjectException extends Exception {
    private final String projectName;

    public DuplicateProjectException(String projectName) {
        super("A project with the name '" + projectName + "' already exists.");
        this.projectName = projectName;
    }

    public String getProjectName() {
        return projectName;
    }
}
