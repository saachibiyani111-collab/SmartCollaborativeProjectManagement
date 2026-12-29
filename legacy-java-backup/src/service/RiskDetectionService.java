package service;

import model.RiskLevel;
import model.Task;
import model.TaskPriority;
import repository.TaskRepository;
import util.DateUtil;

import java.time.LocalDate;
import java.util.*;

/**
 * Service for deterministic deadline risk detection and root-cause explanation.
 * Analyzes deadline, current progress, remaining work, priority, and dependency bottlenecks.
 */
public class RiskDetectionService {
    private final TaskRepository taskRepository;

    public RiskDetectionService(TaskRepository taskRepository) {
        this.taskRepository = taskRepository;
    }

    /**
     * Data structure holding risk assessment details for a task.
     */
    public static class TaskRiskAssessment {
        private final Task task;
        private final RiskLevel riskLevel;
        private final double riskScore; // 0 to 100
        private final String explanation;

        public TaskRiskAssessment(Task task, RiskLevel riskLevel, double riskScore, String explanation) {
            this.task = task;
            this.riskLevel = riskLevel;
            this.riskScore = riskScore;
            this.explanation = explanation;
        }

        public Task getTask() {
            return task;
        }

        public RiskLevel getRiskLevel() {
            return riskLevel;
        }

        public double getRiskScore() {
            return riskScore;
        }

        public String getExplanation() {
            return explanation;
        }
    }

    public TaskRiskAssessment assessTaskRisk(Task task) {
        if (task == null) {
            return new TaskRiskAssessment(null, RiskLevel.LOW_RISK, 0.0, "Null task");
        }

        if (task.isCompleted()) {
            return new TaskRiskAssessment(task, RiskLevel.LOW_RISK, 0.0, "Task is completed.");
        }

        long daysLeft = DateUtil.daysRemaining(task.getDeadline());
        int progress = task.getProgress();
        int remainingWork = 100 - progress;
        TaskPriority priority = task.getPriority();

        double riskScore = 0.0;
        List<String> reasons = new ArrayList<>();

        // 1. Overdue Condition
        if (daysLeft < 0) {
            riskScore = 100.0;
            reasons.add(String.format("Overdue by %d day(s) with %d%% work unfinished.", Math.abs(daysLeft), remainingWork));
            return new TaskRiskAssessment(task, RiskLevel.HIGH_RISK, riskScore, String.join(" ", reasons));
        }

        // 2. Imminent Deadline vs Progress
        if (daysLeft <= 2 && progress < 50) {
            riskScore += 55.0;
            reasons.add(String.format("Critical deadline window (%d day(s) left) with only %d%% progress completed.", daysLeft, progress));
        } else if (daysLeft <= 5 && progress < 30) {
            riskScore += 35.0;
            reasons.add(String.format("Imminent deadline (%d days left) with low progress (%d%%).", daysLeft, progress));
        } else if (daysLeft <= 7 && progress < 20) {
            riskScore += 20.0;
            reasons.add(String.format("Progress lags expected velocity (%d%% completed, %d days remaining).", progress, daysLeft));
        }

        // 3. Priority Factor
        if (priority == TaskPriority.HIGH) {
            riskScore += 20.0;
            reasons.add("High priority elevates deliverable criticality.");
        } else if (priority == TaskPriority.MEDIUM) {
            riskScore += 10.0;
        }

        // 4. Prerequisite Dependency Bottleneck
        if (task.hasPrerequisites()) {
            boolean hasIncompletePrereq = false;
            for (int prereqId : task.getPrerequisiteTaskIds()) {
                Optional<Task> pOpt = taskRepository.findById(prereqId);
                if (pOpt.isPresent() && !pOpt.get().isCompleted()) {
                    hasIncompletePrereq = true;
                    reasons.add(String.format("Prerequisite task #%d ('%s') is not yet completed.", prereqId, pOpt.get().getTitle()));
                    break;
                }
            }
            if (hasIncompletePrereq) {
                riskScore += 25.0;
            }
        }

        // 5. Unassigned Task Risk
        if (!task.isAssigned()) {
            riskScore += 25.0;
            reasons.add("Task is unassigned.");
        }

        // Clamp risk score
        riskScore = Math.max(0.0, Math.min(100.0, riskScore));

        RiskLevel level;
        if (riskScore >= 60.0) {
            level = RiskLevel.HIGH_RISK;
        } else if (riskScore >= 30.0) {
            level = RiskLevel.MEDIUM_RISK;
        } else {
            level = RiskLevel.LOW_RISK;
            if (reasons.isEmpty()) {
                reasons.add(String.format("Progress (%d%%) is on track for deadline in %d day(s).", progress, daysLeft));
            }
        }

        return new TaskRiskAssessment(task, level, riskScore, String.join(" ", reasons));
    }

    public List<TaskRiskAssessment> assessProjectTasks(int projectId) {
        List<Task> tasks = taskRepository.findByProject(projectId);
        List<TaskRiskAssessment> assessments = new ArrayList<>();
        for (Task t : tasks) {
            assessments.add(assessTaskRisk(t));
        }
        // Sort descending by risk score
        assessments.sort((a, b) -> Double.compare(b.getRiskScore(), a.getRiskScore()));
        return assessments;
    }
}
