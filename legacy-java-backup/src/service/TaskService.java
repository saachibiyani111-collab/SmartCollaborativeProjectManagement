package service;

import exception.DependencyException;
import exception.InvalidTaskException;
import exception.MemberNotFoundException;
import exception.OverloadedMemberException;
import model.Skill;
import model.Task;
import model.TaskStatus;
import model.TeamMember;
import repository.TaskRepository;
import repository.TeamMemberRepository;
import repository.UserRepository;

import java.util.*;

/**
 * Service managing task lifecycle, dependency cycle validation, progress,
 * and skill confidence maturation.
 */
public class TaskService {
    private final TaskRepository taskRepository;
    private final UserRepository userRepository;
    private final TeamMemberRepository teamMemberRepository;
    private final WorkloadService workloadService;

    public TaskService(TaskRepository taskRepository, UserRepository userRepository,
                       TeamMemberRepository teamMemberRepository, WorkloadService workloadService) {
        this.taskRepository = taskRepository;
        this.userRepository = userRepository;
        this.teamMemberRepository = teamMemberRepository;
        this.workloadService = workloadService;
    }

    public Task createTask(Task task) throws InvalidTaskException {
        if (task == null) {
            throw new InvalidTaskException("Task cannot be null.");
        }
        if (task.getTitle() == null || task.getTitle().trim().isEmpty()) {
            throw new InvalidTaskException("Task title cannot be empty.");
        }
        if (task.getEstimatedHours() <= 0) {
            throw new InvalidTaskException("Estimated hours must be greater than zero.");
        }
        if (task.getDeadline() == null) {
            throw new InvalidTaskException("Task deadline must be specified.");
        }

        return taskRepository.save(task);
    }

    public void assignTask(int taskId, int userId) throws MemberNotFoundException, OverloadedMemberException {
        Task task = taskRepository.findById(taskId)
                .orElseThrow(() -> new MemberNotFoundException("Task #" + taskId + " not found."));

        TeamMember member = (TeamMember) userRepository.findById(userId)
                .filter(u -> u instanceof TeamMember)
                .orElseThrow(() -> new MemberNotFoundException(userId));

        double currentWorkload = workloadService.calculateEffectiveWorkload(member);
        if (currentWorkload >= 90.0) {
            throw new OverloadedMemberException(userId, currentWorkload);
        }

        taskRepository.updateAssignment(taskId, userId, member.getFullName());
        member.assignTask(task);
        workloadService.calculateEffectiveWorkload(member);
    }

    public void updateProgress(int taskId, int progress, TaskStatus status) throws DependencyException {
        Task task = taskRepository.findById(taskId)
                .orElseThrow(() -> new DependencyException("Task #" + taskId + " not found."));

        // Prerequisite validation
        if (progress > 0 || status == TaskStatus.IN_PROGRESS || status == TaskStatus.COMPLETED) {
            for (int prereqId : task.getPrerequisiteTaskIds()) {
                Optional<Task> pOpt = taskRepository.findById(prereqId);
                if (pOpt.isPresent() && !pOpt.get().isCompleted()) {
                    throw new DependencyException(taskId, prereqId,
                            "Cannot advance progress because prerequisite task #" + prereqId + " ('" + pOpt.get().getTitle() + "') is not completed.");
                }
            }
        }

        taskRepository.updateProgress(taskId, progress, status);

        // Dynamic Skill Profile: If task completed, slightly increment confidence of assignee on relevant skills
        if (status == TaskStatus.COMPLETED && task.getAssignedUserId() != null) {
            int assigneeId = task.getAssignedUserId();
            for (Skill reqSkill : task.getRequiredSkills()) {
                teamMemberRepository.incrementSkillConfidence(assigneeId, reqSkill.getName(), 0.1);
            }
        }
    }

    /**
     * Adds dependency with cycle detection.
     * Prevents cyclical dependencies (A -> B -> A) using Depth-First Search.
     */
    public void addDependency(int taskId, int dependsOnTaskId) throws DependencyException {
        if (taskId == dependsOnTaskId) {
            throw new DependencyException("A task cannot depend on itself.");
        }

        if (detectCycle(dependsOnTaskId, taskId)) {
            throw new DependencyException(taskId, dependsOnTaskId,
                    "Adding this dependency would introduce a cyclical dependency loop.");
        }

        taskRepository.addDependency(taskId, dependsOnTaskId);
    }

    private boolean detectCycle(int current, int target) {
        if (current == target) return true;
        Optional<Task> curOpt = taskRepository.findById(current);
        if (!curOpt.isPresent()) return false;

        for (int nextPrereq : curOpt.get().getPrerequisiteTaskIds()) {
            if (detectCycle(nextPrereq, target)) {
                return true;
            }
        }
        return false;
    }

    public void removeDependency(int taskId, int dependsOnTaskId) {
        taskRepository.removeDependency(taskId, dependsOnTaskId);
    }

    public void deleteTask(int taskId) {
        taskRepository.delete(taskId);
    }
}
