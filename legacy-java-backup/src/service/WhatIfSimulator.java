package service;

import model.*;
import repository.ProjectRepository;
import repository.TaskRepository;
import repository.UserRepository;
import util.DateUtil;

import java.time.LocalDate;
import java.util.*;

/**
 * Service providing isolated What-If scenario simulations on project state.
 * Guarantees zero side-effects on live database until manager explicitly applies changes.
 */
public class WhatIfSimulator {
    private final ProjectRepository projectRepository;
    private final TaskRepository taskRepository;
    private final UserRepository userRepository;
    private final WorkloadService workloadService;
    private final RiskDetectionService riskService;
    private final SmartTaskAllocator taskAllocator;

    public WhatIfSimulator(ProjectRepository projectRepository, TaskRepository taskRepository,
                           UserRepository userRepository, WorkloadService workloadService,
                           RiskDetectionService riskService, SmartTaskAllocator taskAllocator) {
        this.projectRepository = projectRepository;
        this.taskRepository = taskRepository;
        this.userRepository = userRepository;
        this.workloadService = workloadService;
        this.riskService = riskService;
        this.taskAllocator = taskAllocator;
    }

    /**
     * Encapsulates the results of a simulation run.
     */
    public static class SimulationResult {
        private final String scenarioDescription;
        private final Project simulatedProject;
        private final Map<Integer, TeamMember> simulatedMembers;
        private final List<String> affectedTasks = new ArrayList<>();
        private final Map<String, String> workloadChanges = new LinkedHashMap<>();
        private final List<String> newRisks = new ArrayList<>();
        private final List<String> dependencyImpacts = new ArrayList<>();
        private final List<AllocationRecommendation> suggestedReallocations = new ArrayList<>();

        public SimulationResult(String scenarioDescription, Project simulatedProject, Map<Integer, TeamMember> simulatedMembers) {
            this.scenarioDescription = scenarioDescription;
            this.simulatedProject = simulatedProject;
            this.simulatedMembers = simulatedMembers;
        }

        public String getScenarioDescription() { return scenarioDescription; }
        public Project getSimulatedProject() { return simulatedProject; }
        public Map<Integer, TeamMember> getSimulatedMembers() { return simulatedMembers; }
        public List<String> getAffectedTasks() { return affectedTasks; }
        public Map<String, String> getWorkloadChanges() { return workloadChanges; }
        public List<String> getNewRisks() { return newRisks; }
        public List<String> getDependencyImpacts() { return dependencyImpacts; }
        public List<AllocationRecommendation> getSuggestedReallocations() { return suggestedReallocations; }
    }

    /**
     * Creates an isolated simulation clone of the project, tasks, and members.
     */
    private Project cloneProjectState(int projectId, Map<Integer, TeamMember> simMembersOut) {
        Project origProject = projectRepository.findById(projectId).orElse(null);
        if (origProject == null) return null;

        Project simProject = origProject.createSimulationClone();
        List<TeamMember> realMembers = userRepository.findAllTeamMembers();
        for (TeamMember m : realMembers) {
            simMembersOut.put(m.getUserId(), m.createSimulationClone());
        }

        List<Task> realTasks = taskRepository.findByProject(projectId);
        for (Task t : realTasks) {
            simProject.addTask(t.clone());
        }

        return simProject;
    }

    /**
     * Scenario 1: Team Member Becomes Unavailable
     */
    public SimulationResult simulateMemberUnavailable(int projectId, int unavailableUserId) {
        Map<Integer, TeamMember> simMembers = new HashMap<>();
        Project simProject = cloneProjectState(projectId, simMembers);
        TeamMember unavailable = simMembers.get(unavailableUserId);
        String name = (unavailable != null) ? unavailable.getFullName() : "Member #" + unavailableUserId;

        SimulationResult result = new SimulationResult("Member Becomes Unavailable: " + name, simProject, simMembers);

        if (unavailable != null) {
            unavailable.setAvailable(false);
            result.getWorkloadChanges().put(name, "Status changed to UNAVAILABLE (All assigned active tasks require reallocation)");
        }

        for (Task t : simProject.getTasks()) {
            if (!t.isCompleted() && t.getAssignedUserId() != null && t.getAssignedUserId() == unavailableUserId) {
                result.getAffectedTasks().add(String.format("Task #%d ('%s') orphaned by %s's absence.", t.getTaskId(), t.getTitle(), name));
                result.getNewRisks().add(String.format("High Risk: Task #%d deadline %s now has no active owner.", t.getTaskId(), t.getDeadline()));

                // Run smart allocation recommendation on clone
                AllocationRecommendation rec = taskAllocator.recommendReallocation(t, name + " unavailable");
                result.getSuggestedReallocations().add(rec);
            }
        }

        return result;
    }

    /**
     * Scenario 2: Task Delayed by X Days
     */
    public SimulationResult simulateTaskDelay(int projectId, int taskId, int delayDays) {
        Map<Integer, TeamMember> simMembers = new HashMap<>();
        Project simProject = cloneProjectState(projectId, simMembers);
        Task targetTask = simProject.findTaskById(taskId).orElse(null);

        String title = (targetTask != null) ? targetTask.getTitle() : "Task #" + taskId;
        SimulationResult result = new SimulationResult("Task Delayed by " + delayDays + " day(s): " + title, simProject, simMembers);

        if (targetTask != null) {
            LocalDate oldDeadline = targetTask.getDeadline();
            targetTask.setDeadline(oldDeadline.plusDays(delayDays));
            result.getAffectedTasks().add(String.format("Task #%d ('%s') deadline postponed from %s to %s.",
                    targetTask.getTaskId(), targetTask.getTitle(), oldDeadline, targetTask.getDeadline()));

            // Cascade delay to dependent tasks
            cascadeDelays(simProject, targetTask.getTaskId(), delayDays, result);
        }

        return result;
    }

    private void cascadeDelays(Project simProject, int delayedTaskId, int delayDays, SimulationResult result) {
        for (Task child : simProject.getTasks()) {
            if (child.getPrerequisiteTaskIds().contains(delayedTaskId)) {
                LocalDate oldChildDate = child.getDeadline();
                child.setDeadline(oldChildDate.plusDays(delayDays));
                result.getDependencyImpacts().add(String.format("Cascade delay: Dependent Task #%d ('%s') postponed by %d day(s) to %s.",
                        child.getTaskId(), child.getTitle(), delayDays, child.getDeadline()));

                // Check if project deadline is breached
                if (child.getDeadline().isAfter(simProject.getDeadline())) {
                    result.getNewRisks().add(String.format("Critical Milestone Breach: Task #%d deadline (%s) exceeds Project Deadline (%s)!",
                            child.getTaskId(), child.getDeadline(), simProject.getDeadline()));
                }

                cascadeDelays(simProject, child.getTaskId(), delayDays, result);
            }
        }
    }

    /**
     * Scenario 3: New High-Priority Task Injected
     */
    public SimulationResult simulateNewTask(int projectId, Task newTask) {
        Map<Integer, TeamMember> simMembers = new HashMap<>();
        Project simProject = cloneProjectState(projectId, simMembers);

        SimulationResult result = new SimulationResult("New Task Injection: " + newTask.getTitle() + " (" + newTask.getPriority() + ")",
                simProject, simMembers);

        simProject.addTask(newTask);
        result.getAffectedTasks().add("New task #" + newTask.getTaskId() + " added to project queue.");

        // Smart allocation recommendation
        AllocationRecommendation rec = taskAllocator.evaluateAllocation(newTask);
        result.getSuggestedReallocations().add(rec);

        if (rec.getRecommendedMember() != null) {
            result.getWorkloadChanges().put(rec.getRecommendedMember().getFullName(),
                    "Projected load increase if assigned to this member.");
        }

        return result;
    }

    /**
     * Scenario 4: Project Deadline Moved Earlier
     */
    public SimulationResult simulateProjectDeadlineMoved(int projectId, int daysEarlier) {
        Map<Integer, TeamMember> simMembers = new HashMap<>();
        Project simProject = cloneProjectState(projectId, simMembers);

        LocalDate newDeadline = simProject.getDeadline().minusDays(daysEarlier);
        simProject.setDeadline(newDeadline);

        SimulationResult result = new SimulationResult("Project Deadline Moved Earlier by " + daysEarlier + " day(s) to " + newDeadline,
                simProject, simMembers);

        for (Task t : simProject.getTasks()) {
            if (!t.isCompleted() && t.getDeadline().isAfter(newDeadline)) {
                result.getAffectedTasks().add(String.format("Task #%d ('%s') deadline (%s) now falls after project deadline (%s).",
                        t.getTaskId(), t.getTitle(), t.getDeadline(), newDeadline));
                result.getNewRisks().add(String.format("High Risk: Task #%d must be compressed or reallocated to finish by %s.",
                        t.getTaskId(), newDeadline));
            }
        }

        return result;
    }

    /**
     * Applies simulation changes to live database ONLY when manager approves explicitly.
     */
    public void applySimulationToLive(SimulationResult result) {
        if (result == null || result.getSimulatedProject() == null) return;

        Project sim = result.getSimulatedProject();
        projectRepository.save(sim);

        for (Task t : sim.getTasks()) {
            taskRepository.save(t);
        }

        for (TeamMember m : result.getSimulatedMembers().values()) {
            userRepository.updateAvailability(m.getUserId(), m.isAvailable());
        }
    }
}
