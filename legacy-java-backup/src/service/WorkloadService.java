package service;

import model.*;
import repository.TaskRepository;

import java.time.LocalDate;
import java.time.temporal.ChronoUnit;
import java.util.List;

/**
 * Service calculating the Effective Workload of team members.
 * Considers: Active task count, priority weighting, task complexity, remaining work percentage,
 * deadline urgency, and dependency pressure.
 * Explains and classifies into LOW, MODERATE, HIGH, CRITICAL.
 */
public class WorkloadService {
    private final TaskRepository taskRepository;

    public WorkloadService(TaskRepository taskRepository) {
        this.taskRepository = taskRepository;
    }

    /**
     * Calculates the deterministic effective workload score (0.0 to 100.0) for a team member.
     * Demonstrates final calculation methods (Unit 2).
     */
    public final double calculateEffectiveWorkload(TeamMember member) {
        if (member == null) return 0.0;
        List<Task> assignedTasks = taskRepository.findByAssignee(member.getUserId());

        // Filter active tasks (NOT_STARTED or IN_PROGRESS)
        List<Task> activeTasks = new java.util.ArrayList<>();
        for (Task t : assignedTasks) {
            if (!t.isCompleted()) {
                activeTasks.add(t);
            }
        }

        if (activeTasks.isEmpty()) {
            member.setCurrentWorkloadScore(0.0);
            return 0.0;
        }

        double totalWorkload = 0.0;
        LocalDate today = LocalDate.now();

        // 1. Base Task Volume Component: 10 points per active task (up to 40 max)
        double volumeScore = Math.min(40.0, activeTasks.size() * 10.0);

        // 2. Task Effort & Complexity Component
        double effortScore = 0.0;
        for (Task t : activeTasks) {
            double priorityWeight = t.getPriority().getWeightMultiplier();
            double complexityFactor = t.getComplexity() / 5.0; // 0.2 to 1.0
            double remainingFraction = (100.0 - t.getProgress()) / 100.0;

            // Complexity-effort points for this task
            double taskEffort = priorityWeight * complexityFactor * remainingFraction * 12.0;

            // 3. Deadline Urgency Factor: If due within 3 days, extra pressure
            long daysLeft = ChronoUnit.DAYS.between(today, t.getDeadline());
            if (daysLeft <= 0) {
                taskEffort += 10.0; // Overdue pressure
            } else if (daysLeft <= 3) {
                taskEffort += 6.0;  // Imminent deadline pressure
            }

            // 4. Dependency Cascade Pressure: If task is a prerequisite for other tasks
            if (t.hasPrerequisites()) {
                taskEffort += 3.0; // Prerequisite coordination overhead
            }

            effortScore += taskEffort;
        }

        // Cap effort score to 60.0
        effortScore = Math.min(60.0, effortScore);

        totalWorkload = volumeScore + effortScore;
        // Clamp to 0.0 - 100.0
        totalWorkload = Math.max(0.0, Math.min(100.0, totalWorkload));

        member.setCurrentWorkloadScore(totalWorkload);
        return totalWorkload;
    }

    /**
     * Returns human-readable explanation of why the workload was classified as such.
     */
    public String getWorkloadExplanation(TeamMember member) {
        double score = calculateEffectiveWorkload(member);
        WorkloadClassification classification = WorkloadClassification.fromScore(score);
        List<Task> activeTasks = taskRepository.findByAssignee(member.getUserId());
        long activeCount = activeTasks.stream().filter(t -> !t.isCompleted()).count();

        return String.format("%s has %d active task(s). Effective Workload is %.1f%% (%s). " +
                             "Calculated using active volume, priority multipliers, complexity ratings, and deadline pressure.",
                member.getFullName(), activeCount, score, classification.getLabel());
    }

    public WorkloadClassification getClassification(TeamMember member) {
        double score = calculateEffectiveWorkload(member);
        return WorkloadClassification.fromScore(score);
    }
}
