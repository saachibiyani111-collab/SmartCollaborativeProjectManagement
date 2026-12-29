package exception;

/**
 * Custom Checked Exception thrown when task dependency rules are violated
 * (e.g., cyclical dependencies or prerequisites incomplete).
 */
public class DependencyException extends Exception {
    private final int taskId;
    private final int prerequisiteTaskId;

    public DependencyException(String message) {
        super(message);
        this.taskId = -1;
        this.prerequisiteTaskId = -1;
    }

    public DependencyException(int taskId, int prerequisiteTaskId, String reason) {
        super(String.format("Dependency violation between Task #%d and Prerequisite Task #%d: %s", taskId, prerequisiteTaskId, reason));
        this.taskId = taskId;
        this.prerequisiteTaskId = prerequisiteTaskId;
    }

    public int getTaskId() {
        return taskId;
    }

    public int getPrerequisiteTaskId() {
        return prerequisiteTaskId;
    }
}
