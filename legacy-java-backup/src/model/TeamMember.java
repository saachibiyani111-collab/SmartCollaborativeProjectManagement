package model;

import interfaces.TaskAssignable;
import exception.OverloadedMemberException;
import java.util.*;

/**
 * Concrete class representing a Team Member eligible for smart task allocation.
 * Demonstrates:
 * - Unit 3: Inheritance (extends User), super constructor calls, method overriding.
 * - Unit 4: Interface implementation (implements TaskAssignable).
 * - Unit 5: Collections (Map, List, Collections utility), custom exception throwing.
 * - Unit 2: Method overloading (assignTask variants).
 */
public class TeamMember extends User implements TaskAssignable {
    private static final long serialVersionUID = 1L;

    private final Map<String, Skill> skills; // Skill name lower-cased -> Skill object
    private final List<Task> assignedTasks;
    private double weeklyCapacityHours;
    private double currentWorkloadScore; // Cached effective workload 0.0 - 100.0

    public TeamMember() {
        super();
        this.role = UserRole.TEAM_MEMBER;
        this.skills = new HashMap<>();
        this.assignedTasks = new ArrayList<>();
        this.weeklyCapacityHours = 40.0;
        this.currentWorkloadScore = 0.0;
    }

    public TeamMember(int userId, String username, String passwordHash, String fullName, String email) {
        super(userId, username, passwordHash, fullName, email, UserRole.TEAM_MEMBER);
        this.skills = new HashMap<>();
        this.assignedTasks = new ArrayList<>();
        this.weeklyCapacityHours = 40.0;
        this.currentWorkloadScore = 0.0;
    }

    public TeamMember(int userId, String username, String passwordHash, String fullName, String email, boolean available) {
        super(userId, username, passwordHash, fullName, email, UserRole.TEAM_MEMBER, available);
        this.skills = new HashMap<>();
        this.assignedTasks = new ArrayList<>();
        this.weeklyCapacityHours = 40.0;
        this.currentWorkloadScore = 0.0;
    }

    // Method Hiding (Unit 2)
    public static String getDefaultRoleDescription() {
        return "Team Member executing project tasks, updating progress, and collaborating on deliverables.";
    }

    @Override
    public String getDashboardTitle() {
        return "Team Member Workspace - " + fullName;
    }

    @Override
    public boolean canManageProjects() {
        return false;
    }

    @Override
    public String[] getRolePermissions() {
        return new String[] {
            "VIEW_ASSIGNED_TASKS", "UPDATE_TASK_PROGRESS", "UPDATE_TASK_STATUS", "VIEW_NOTIFICATIONS"
        };
    }

    // TaskAssignable Implementation (Unit 4)
    @Override
    public void assignTask(Task task) throws OverloadedMemberException {
        assignTask(task, "Standard allocation");
    }

    // Method Overloading (Unit 2)
    public void assignTask(Task task, String allocationReason) throws OverloadedMemberException {
        if (task == null) return;
        // If workload is already at critical ceiling (> 90%), throw checked custom exception
        if (this.currentWorkloadScore >= 90.0) {
            throw new OverloadedMemberException(this.userId, this.currentWorkloadScore);
        }
        if (!assignedTasks.contains(task)) {
            assignedTasks.add(task);
            task.setAssignedUserId(this.userId);
            task.setAssignedUserName(this.fullName);
        }
    }

    @Override
    public void unassignTask(Task task) {
        if (task != null && assignedTasks.remove(task)) {
            if (task.getAssignedUserId() != null && task.getAssignedUserId() == this.userId) {
                task.setAssignedUserId(null);
                task.setAssignedUserName("Unassigned");
            }
        }
    }

    @Override
    public List<Task> getAssignedTasks() {
        // Return unmodifiable view to preserve encapsulation (Unit 1 & Unit 5)
        return Collections.unmodifiableList(assignedTasks);
    }

    public List<Task> getMutableAssignedTasks() {
        return assignedTasks;
    }

    @Override
    public boolean isAvailableForTask(Task task) {
        return this.available && this.currentWorkloadScore < 85.0;
    }

    // Skill Management
    public void addSkill(Skill skill) {
        if (skill != null) {
            skills.put(skill.getName().toLowerCase(), skill);
        }
    }

    public void removeSkill(String skillName) {
        if (skillName != null) {
            skills.remove(skillName.toLowerCase());
        }
    }

    public Skill getSkill(String skillName) {
        if (skillName == null) return null;
        return skills.get(skillName.toLowerCase());
    }

    public boolean hasSkill(String skillName, int minimumLevel) {
        Skill s = getSkill(skillName);
        return s != null && s.getLevel() >= minimumLevel;
    }

    public Map<String, Skill> getSkills() {
        return Collections.unmodifiableMap(skills);
    }

    public void setSkillsMap(Map<String, Skill> newSkills) {
        this.skills.clear();
        if (newSkills != null) {
            for (Map.Entry<String, Skill> entry : newSkills.entrySet()) {
                this.skills.put(entry.getKey().toLowerCase(), entry.getValue());
            }
        }
    }

    public double getWeeklyCapacityHours() {
        return weeklyCapacityHours;
    }

    public void setWeeklyCapacityHours(double weeklyCapacityHours) {
        this.weeklyCapacityHours = Math.max(10.0, weeklyCapacityHours);
    }

    public double getCurrentWorkloadScore() {
        return currentWorkloadScore;
    }

    public void setCurrentWorkloadScore(double currentWorkloadScore) {
        this.currentWorkloadScore = Math.max(0.0, Math.min(100.0, currentWorkloadScore));
    }

    public WorkloadClassification getWorkloadClassification() {
        return WorkloadClassification.fromScore(this.currentWorkloadScore);
    }

    /**
     * Creates a deep-copy of this TeamMember for What-If project simulations.
     */
    public TeamMember createSimulationClone() {
        TeamMember clone = new TeamMember(this.userId, this.username, this.passwordHash,
                                          this.fullName, this.email, this.available);
        clone.weeklyCapacityHours = this.weeklyCapacityHours;
        clone.currentWorkloadScore = this.currentWorkloadScore;
        for (Skill s : this.skills.values()) {
            clone.addSkill(s.clone());
        }
        return clone;
    }
}
