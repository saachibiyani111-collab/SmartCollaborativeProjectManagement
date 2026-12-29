package model;

/**
 * Enumeration representing the lifecycle state of a task.
 */
public enum TaskStatus {
    NOT_STARTED("Not Started"),
    IN_PROGRESS("In Progress"),
    COMPLETED("Completed"),
    BLOCKED("Blocked");

    private final String display;

    TaskStatus(String display) {
        this.display = display;
    }

    public String getDisplay() {
        return display;
    }

    public boolean isTerminal() {
        return this == COMPLETED;
    }

    @Override
    public String toString() {
        return display;
    }
}
