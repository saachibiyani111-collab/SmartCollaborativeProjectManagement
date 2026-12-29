package model;

import java.io.Serializable;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.*;

/**
 * Model class representing a collaborative project with tasks, team members, and milestones.
 * Implements Cloneable and Serializable for What-If simulations and file exports.
 */
public class Project implements Serializable, Cloneable {
    private static final long serialVersionUID = 1L;

    private int projectId;
    private String name;
    private String description;
    private LocalDate startDate;
    private LocalDate deadline;
    private String status;
    private int managerId;
    private String managerName;
    private final List<Integer> memberUserIds;
    private final List<Task> tasks;
    private LocalDateTime createdAt;

    // Instance initialization block (Unit 1)
    {
        this.status = "IN_PROGRESS";
        this.startDate = LocalDate.now();
        this.deadline = LocalDate.now().plusMonths(2);
        this.createdAt = LocalDateTime.now();
    }

    public Project() {
        this.projectId = 0;
        this.name = "New Project";
        this.description = "";
        this.memberUserIds = new ArrayList<>();
        this.tasks = new ArrayList<>();
        this.managerName = "Unassigned";
    }

    public Project(int projectId, String name, String description,
                   LocalDate startDate, LocalDate deadline, int managerId, String managerName) {
        this();
        this.projectId = projectId;
        this.name = name;
        this.description = description;
        this.startDate = startDate;
        this.deadline = deadline;
        this.managerId = managerId;
        this.managerName = managerName;
    }

    public Project(int projectId, String name, String description,
                   LocalDate startDate, LocalDate deadline, String status,
                   int managerId, String managerName) {
        this(projectId, name, description, startDate, deadline, managerId, managerName);
        this.status = status;
    }

    // Task Management
    public void addTask(Task task) {
        if (task != null && !tasks.contains(task)) {
            tasks.add(task);
            task.setProjectId(this.projectId);
        }
    }

    public void removeTask(int taskId) {
        tasks.removeIf(t -> t.getTaskId() == taskId);
    }

    public Optional<Task> findTaskById(int taskId) {
        // Java 8 Optional usage (Java 8 requirement)
        return tasks.stream().filter(t -> t.getTaskId() == taskId).findFirst();
    }

    public List<Task> getTasks() {
        return Collections.unmodifiableList(tasks);
    }

    public List<Task> getMutableTasks() {
        return tasks;
    }

    // Member Management
    public void addMember(int userId) {
        if (!memberUserIds.contains(userId)) {
            memberUserIds.add(userId);
        }
    }

    public void removeMember(int userId) {
        memberUserIds.remove(Integer.valueOf(userId));
    }

    public List<Integer> getMemberUserIds() {
        return Collections.unmodifiableList(memberUserIds);
    }

    public List<Integer> getMutableMemberUserIds() {
        return memberUserIds;
    }

    public boolean hasMember(int userId) {
        return memberUserIds.contains(userId);
    }

    // Progress metrics using Java 8 Streams
    public double calculateOverallProgress() {
        if (tasks.isEmpty()) return 0.0;
        double sum = tasks.stream().mapToInt(Task::getProgress).sum();
        return sum / tasks.size();
    }

    public long getCompletedTaskCount() {
        return tasks.stream().filter(Task::isCompleted).count();
    }

    public long getOverdueTaskCount() {
        LocalDate today = LocalDate.now();
        return tasks.stream()
                .filter(t -> !t.isCompleted() && t.getDeadline().isBefore(today))
                .count();
    }

    // Getters and Setters
    public int getProjectId() {
        return projectId;
    }

    public void setProjectId(int projectId) {
        this.projectId = projectId;
    }

    public String getName() {
        return name;
    }

    public void setName(String name) {
        this.name = name;
    }

    public String getDescription() {
        return description;
    }

    public void setDescription(String description) {
        this.description = description;
    }

    public LocalDate getStartDate() {
        return startDate;
    }

    public void setStartDate(LocalDate startDate) {
        this.startDate = startDate;
    }

    public LocalDate getDeadline() {
        return deadline;
    }

    public void setDeadline(LocalDate deadline) {
        this.deadline = deadline;
    }

    public String getStatus() {
        return status;
    }

    public void setStatus(String status) {
        this.status = status;
    }

    public int getManagerId() {
        return managerId;
    }

    public void setManagerId(int managerId) {
        this.managerId = managerId;
    }

    public String getManagerName() {
        return managerName;
    }

    public void setManagerName(String managerName) {
        this.managerName = managerName;
    }

    public LocalDateTime getCreatedAt() {
        return createdAt;
    }

    public void setCreatedAt(LocalDateTime createdAt) {
        this.createdAt = createdAt;
    }

    /**
     * Creates a deep-copy of this Project for What-If project simulations.
     * Guarantees that simulation modifications do not corrupt real data.
     */
    public Project createSimulationClone() {
        Project clone = new Project(this.projectId, this.name, this.description,
                                    this.startDate, this.deadline, this.status,
                                    this.managerId, this.managerName);
        clone.createdAt = this.createdAt;
        for (int uid : this.memberUserIds) {
            clone.addMember(uid);
        }
        for (Task t : this.tasks) {
            clone.addTask(t.clone());
        }
        return clone;
    }

    @Override
    public boolean equals(Object o) {
        if (this == o) return true;
        if (o == null || getClass() != o.getClass()) return false;
        Project project = (Project) o;
        return projectId == project.projectId;
    }

    @Override
    public int hashCode() {
        return Objects.hash(projectId);
    }

    @Override
    public String toString() {
        return name + " (" + tasks.size() + " tasks, " + memberUserIds.size() + " members)";
    }
}
