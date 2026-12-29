package model;

import java.io.Serializable;
import java.util.Objects;

/**
 * Model representing a directed dependency between two tasks.
 * (e.g., Task B cannot start until Task A finishes).
 */
public class TaskDependency implements Serializable {
    private static final long serialVersionUID = 1L;

    private int taskId;
    private int dependsOnTaskId;
    private String dependencyType; // e.g. FINISH_TO_START

    public TaskDependency() {
        this.dependencyType = "FINISH_TO_START";
    }

    public TaskDependency(int taskId, int dependsOnTaskId) {
        this.taskId = taskId;
        this.dependsOnTaskId = dependsOnTaskId;
        this.dependencyType = "FINISH_TO_START";
    }

    public TaskDependency(int taskId, int dependsOnTaskId, String dependencyType) {
        this.taskId = taskId;
        this.dependsOnTaskId = dependsOnTaskId;
        this.dependencyType = dependencyType;
    }

    public int getTaskId() {
        return taskId;
    }

    public void setTaskId(int taskId) {
        this.taskId = taskId;
    }

    public int getDependsOnTaskId() {
        return dependsOnTaskId;
    }

    public void setDependsOnTaskId(int dependsOnTaskId) {
        this.dependsOnTaskId = dependsOnTaskId;
    }

    public String getDependencyType() {
        return dependencyType;
    }

    public void setDependencyType(String dependencyType) {
        this.dependencyType = dependencyType;
    }

    @Override
    public boolean equals(Object o) {
        if (this == o) return true;
        if (!(o instanceof TaskDependency)) return false;
        TaskDependency that = (TaskDependency) o;
        return taskId == that.taskId && dependsOnTaskId == that.dependsOnTaskId;
    }

    @Override
    public int hashCode() {
        return Objects.hash(taskId, dependsOnTaskId);
    }

    @Override
    public String toString() {
        return "Task #" + taskId + " depends on #" + dependsOnTaskId + " (" + dependencyType + ")";
    }
}
