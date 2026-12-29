package interfaces;

import model.Task;
import exception.OverloadedMemberException;
import java.util.List;

/**
 * Interface representing entities capable of being assigned tasks.
 * Demonstrates Unit 4 (Interfaces and Nested Interface).
 */
public interface TaskAssignable {

    /**
     * Assigns a task to this entity.
     * @param task the task to assign
     * @throws OverloadedMemberException if the assignment exceeds safe capacity
     */
    void assignTask(Task task) throws OverloadedMemberException;

    /**
     * Removes assignment of a task.
     * @param task the task to unassign
     */
    void unassignTask(Task task);

    /**
     * Retrieves the unmodifiable list of tasks currently assigned to this entity.
     * @return list of assigned tasks
     */
    List<Task> getAssignedTasks();

    /**
     * Checks if this entity is eligible and available to take on the given task.
     * @param task the task to evaluate
     * @return true if available, false otherwise
     */
    boolean isAvailableForTask(Task task);

    /**
     * Nested Interface: Demonstrates nested interface design (Unit 4).
     * Defines a contract for custom validation policies before assignment.
     */
    @FunctionalInterface
    interface AvailabilityValidator {
        boolean validate(TaskAssignable assignable, Task task);
    }
}
