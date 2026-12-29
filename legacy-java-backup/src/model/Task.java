package model;

import java.io.Serializable;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.*;

/**
 * Model class representing a project task with dependencies, required skills, and tracking metrics.
 * Demonstrates:
 * - Unit 1: Constructors, instance initializer, encapsulation.
 * - Unit 2: Method overloading, Comparable implementation.
 * - Unit 5: Collections (List, Set, ArrayList, HashSet), deep cloning.
 */
public class Task implements Serializable, Comparable<Task>, Cloneable {
    private static final long serialVersionUID = 1L;

    private int taskId;
    private int projectId;
    private String title;
    private String description;
    private TaskPriority priority;
    private int complexity; // 1 to 5 scale
    private int estimatedHours;
    private int progress; // 0 to 100 percentage
    private TaskStatus status;
    private LocalDate deadline;
    private Integer assignedUserId;
    private String assignedUserName;
    private final List<Skill> requiredSkills;
    private final Set<Integer> prerequisiteTaskIds;
    private LocalDateTime createdAt;

    // Instance initialization block (Unit 1)
    {
        this.priority = TaskPriority.MEDIUM;
        this.complexity = 3;
        this.estimatedHours = 10;
        this.progress = 0;
        this.status = TaskStatus.NOT_STARTED;
        this.deadline = LocalDate.now().plusDays(7);
        this.assignedUserName = "Unassigned";
        this.createdAt = LocalDateTime.now();
    }

    // Default constructor (Unit 1)
    public Task() {
        this.taskId = 0;
        this.projectId = 0;
        this.title = "Untitled Task";
        this.description = "";
        this.requiredSkills = new ArrayList<>();
        this.prerequisiteTaskIds = new HashSet<>();
    }

    // Parameterized constructor (Unit 1)
    public Task(int taskId, int projectId, String title, String description,
                TaskPriority priority, int complexity, int estimatedHours,
                LocalDate deadline) {
        this();
        this.taskId = taskId;
        this.projectId = projectId;
        this.title = title;
        this.description = description;
        this.priority = priority;
        this.complexity = Math.max(1, Math.min(5, complexity));
        this.estimatedHours = Math.max(1, estimatedHours);
        this.deadline = deadline;
    }

    public Task(int taskId, int projectId, String title, String description,
                TaskPriority priority, int complexity, int estimatedHours,
                int progress, TaskStatus status, LocalDate deadline,
                Integer assignedUserId, String assignedUserName) {
        this(taskId, projectId, title, description, priority, complexity, estimatedHours, deadline);
        this.progress = Math.max(0, Math.min(100, progress));
        this.status = status;
        this.assignedUserId = assignedUserId;
        this.assignedUserName = (assignedUserName != null) ? assignedUserName : "Unassigned";
    }

    // Method Overloading 1 (Unit 2)
    public void updateProgress(int newProgress) {
        this.progress = Math.max(0, Math.min(100, newProgress));
        if (this.progress == 100) {
            this.status = TaskStatus.COMPLETED;
        } else if (this.progress > 0 && this.status == TaskStatus.NOT_STARTED) {
            this.status = TaskStatus.IN_PROGRESS;
        }
    }

    // Method Overloading 2 (Unit 2)
    public void updateProgress(int newProgress, TaskStatus newStatus) {
        this.progress = Math.max(0, Math.min(100, newProgress));
        this.status = newStatus;
        if (this.status == TaskStatus.COMPLETED) {
            this.progress = 100;
        }
    }

    // Required Skills management
    public void addRequiredSkill(Skill skill) {
        if (skill != null && !requiredSkills.contains(skill)) {
            requiredSkills.add(skill);
        }
    }

    public void removeRequiredSkill(String skillName) {
        if (skillName != null) {
            requiredSkills.removeIf(s -> s.getName().equalsIgnoreCase(skillName));
        }
    }

    public List<Skill> getRequiredSkills() {
        return Collections.unmodifiableList(requiredSkills);
    }

    public List<Skill> getMutableRequiredSkills() {
        return requiredSkills;
    }

    // Prerequisites management
    public void addPrerequisite(int prerequisiteTaskId) {
        if (prerequisiteTaskId != this.taskId) {
            prerequisiteTaskIds.add(prerequisiteTaskId);
        }
    }

    public void removePrerequisite(int prerequisiteTaskId) {
        prerequisiteTaskIds.remove(prerequisiteTaskId);
    }

    public Set<Integer> getPrerequisiteTaskIds() {
        return Collections.unmodifiableSet(prerequisiteTaskIds);
    }

    public Set<Integer> getMutablePrerequisiteTaskIds() {
        return prerequisiteTaskIds;
    }

    public boolean hasPrerequisites() {
        return !prerequisiteTaskIds.isEmpty();
    }

    // Getters and Setters
    public int getTaskId() {
        return taskId;
    }

    public void setTaskId(int taskId) {
        this.taskId = taskId;
    }

    public int getProjectId() {
        return projectId;
    }

    public void setProjectId(int projectId) {
        this.projectId = projectId;
    }

    public String getTitle() {
        return title;
    }

    public void setTitle(String title) {
        this.title = title;
    }

    public String getDescription() {
        return description;
    }

    public void setDescription(String description) {
        this.description = description;
    }

    public TaskPriority getPriority() {
        return priority;
    }

    public void setPriority(TaskPriority priority) {
        this.priority = priority;
    }

    public int getComplexity() {
        return complexity;
    }

    public void setComplexity(int complexity) {
        this.complexity = Math.max(1, Math.min(5, complexity));
    }

    public int getEstimatedHours() {
        return estimatedHours;
    }

    public void setEstimatedHours(int estimatedHours) {
        this.estimatedHours = Math.max(1, estimatedHours);
    }

    public int getProgress() {
        return progress;
    }

    public void setProgress(int progress) {
        updateProgress(progress);
    }

    public TaskStatus getStatus() {
        return status;
    }

    public void setStatus(TaskStatus status) {
        this.status = status;
    }

    public LocalDate getDeadline() {
        return deadline;
    }

    public void setDeadline(LocalDate deadline) {
        this.deadline = deadline;
    }

    public Integer getAssignedUserId() {
        return assignedUserId;
    }

    public void setAssignedUserId(Integer assignedUserId) {
        this.assignedUserId = assignedUserId;
    }

    public String getAssignedUserName() {
        return assignedUserName;
    }

    public void setAssignedUserName(String assignedUserName) {
        this.assignedUserName = assignedUserName;
    }

    public LocalDateTime getCreatedAt() {
        return createdAt;
    }

    public void setCreatedAt(LocalDateTime createdAt) {
        this.createdAt = createdAt;
    }

    public boolean isCompleted() {
        return status == TaskStatus.COMPLETED || progress == 100;
    }

    public boolean isAssigned() {
        return assignedUserId != null && assignedUserId > 0;
    }

    @Override
    public int compareTo(Task other) {
        if (other == null) return 1;
        // Primary sort: Deadline ascending
        int dateCompare = this.deadline.compareTo(other.deadline);
        if (dateCompare != 0) return dateCompare;
        // Secondary sort: Priority descending (HIGH > MEDIUM > LOW)
        return Integer.compare(other.priority.getLevel(), this.priority.getLevel());
    }

    @Override
    public Task clone() {
        try {
            Task cloned = (Task) super.clone();
            cloned.requiredSkills.clear();
            for (Skill s : this.requiredSkills) {
                cloned.requiredSkills.add(s.clone());
            }
            cloned.prerequisiteTaskIds.clear();
            cloned.prerequisiteTaskIds.addAll(this.prerequisiteTaskIds);
            return cloned;
        } catch (CloneNotSupportedException e) {
            Task cloned = new Task(this.taskId, this.projectId, this.title, this.description,
                                   this.priority, this.complexity, this.estimatedHours,
                                   this.progress, this.status, this.deadline,
                                   this.assignedUserId, this.assignedUserName);
            for (Skill s : this.requiredSkills) {
                cloned.addRequiredSkill(s.clone());
            }
            for (int prereq : this.prerequisiteTaskIds) {
                cloned.addPrerequisite(prereq);
            }
            return cloned;
        }
    }

    @Override
    public boolean equals(Object o) {
        if (this == o) return true;
        if (o == null || getClass() != o.getClass()) return false;
        Task task = (Task) o;
        return taskId == task.taskId;
    }

    @Override
    public int hashCode() {
        return Objects.hash(taskId);
    }

    @Override
    public String toString() {
        return String.format("#%d: %s [%s | %d%% | %s]", taskId, title, priority, progress, status);
    }
}
