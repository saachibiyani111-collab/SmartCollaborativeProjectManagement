package exception;

/**
 * Custom Checked Exception thrown when a requested task cannot be found.
 * Demonstrates Java Exception Handling (Unit 5).
 */
public class TaskNotFoundException extends Exception {
    private final int taskId;

    public TaskNotFoundException(int taskId) {
        super("Task with ID " + taskId + " was not found in the project.");
        this.taskId = taskId;
    }

    public TaskNotFoundException(String message) {
        super(message);
        this.taskId = -1;
    }

    public int getTaskId() {
        return taskId;
    }
}
