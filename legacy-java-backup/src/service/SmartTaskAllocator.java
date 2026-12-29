package service;

import interfaces.ScoringStrategy;
import model.*;
import repository.TaskRepository;
import repository.UserRepository;
import util.ConfigLoader;
import util.DateUtil;

import java.util.*;

/**
 * Adaptive Skill-Workload Task Allocation and Reallocation Engine.
 * Implements transparent, explainable decision-support for project managers.
 * Demonstrates:
 * - Functional Interface / Lambda usage (ScoringStrategy).
 * - Java 8 Arrays.parallelSort for ranking candidate score structures.
 * - Dynamic configurable weights (Skill 40%, Workload 25%, Availability 20%, Deadline 15%).
 * - Prerequisite handoff synergy bonus.
 */
public class SmartTaskAllocator {
    private final UserRepository userRepository;
    private final TaskRepository taskRepository;
    private final WorkloadService workloadService;
    private final CollaborationService collaborationService;

    // Configurable weights (must sum to 1.0)
    private double weightSkill;
    private double weightWorkload;
    private double weightAvailability;
    private double weightDeadline;

    public SmartTaskAllocator(UserRepository userRepository, TaskRepository taskRepository,
                              WorkloadService workloadService, CollaborationService collaborationService) {
        this.userRepository = userRepository;
        this.taskRepository = taskRepository;
        this.workloadService = workloadService;
        this.collaborationService = collaborationService;
        loadWeightsFromConfig();
    }

    public void loadWeightsFromConfig() {
        this.weightSkill = ConfigLoader.getDouble("allocation.weight.skill", 0.40);
        this.weightWorkload = ConfigLoader.getDouble("allocation.weight.workload", 0.25);
        this.weightAvailability = ConfigLoader.getDouble("allocation.weight.availability", 0.20);
        this.weightDeadline = ConfigLoader.getDouble("allocation.weight.deadline", 0.15);
    }

    public void updateWeights(double skill, double workload, double availability, double deadline) {
        this.weightSkill = skill;
        this.weightWorkload = workload;
        this.weightAvailability = availability;
        this.weightDeadline = deadline;
        ConfigLoader.setWeightProperties(skill, workload, availability, deadline);
    }

    /**
     * Skill Compatibility Calculation (0.0 to 100.0)
     */
    public double calculateSkillCompatibility(TeamMember member, Task task) {
        List<Skill> required = task.getRequiredSkills();
        if (required.isEmpty()) {
            return 85.0; // General task without specific skill constraints
        }

        double totalScore = 0.0;
        for (Skill req : required) {
            Skill memberSkill = member.getSkill(req.getName());
            if (memberSkill == null) {
                // Member completely lacks this required skill
                totalScore += 0.0;
            } else {
                int reqLvl = req.getLevel();
                int memLvl = memberSkill.getLevel();
                if (memLvl >= reqLvl) {
                    // Meets or exceeds required level
                    double base = 100.0;
                    // Add slight bonus for high level and confidence
                    double bonus = (memLvl - reqLvl) * 2.5 + (memberSkill.getConfidence() * 1.5);
                    totalScore += Math.min(100.0, base + bonus);
                } else {
                    // Below required level: proportionate penalty
                    double ratio = (double) memLvl / reqLvl;
                    totalScore += (ratio * 70.0);
                }
            }
        }
        return Math.max(0.0, Math.min(100.0, totalScore / required.size()));
    }

    /**
     * Effective Workload Suitability Score (0.0 to 100.0)
     * Inverted: Lower workload results in higher suitability.
     */
    public double calculateWorkloadSuitability(TeamMember member) {
        double workload = workloadService.calculateEffectiveWorkload(member);
        // Inverted score
        double suitability = 100.0 - workload;
        // Heavy penalty if workload is already at critical ceiling
        if (workload > 80.0) {
            suitability = Math.max(0.0, suitability - 25.0);
        }
        return Math.max(0.0, Math.min(100.0, suitability));
    }

    /**
     * Availability Suitability Score (0.0 to 100.0)
     */
    public double calculateAvailabilityScore(TeamMember member) {
        if (!member.isAvailable()) {
            return 0.0; // Member is explicitly unavailable/on leave
        }
        long activeTaskCount = taskRepository.findByAssignee(member.getUserId()).stream()
                .filter(t -> !t.isCompleted()).count();
        if (activeTaskCount == 0) return 100.0;
        if (activeTaskCount == 1) return 90.0;
        if (activeTaskCount == 2) return 75.0;
        if (activeTaskCount == 3) return 50.0;
        return 20.0;
    }

    /**
     * Deadline Suitability Score (0.0 to 100.0)
     */
    public double calculateDeadlineSuitability(TeamMember member, Task task) {
        long daysLeft = DateUtil.daysRemaining(task.getDeadline());
        if (daysLeft <= 0) return 30.0; // Overdue task needs rapid triage

        double currentLoad = workloadService.calculateEffectiveWorkload(member);
        // Estimate if member has bandwidth to complete task before deadline
        double estimatedDaysNeeded = Math.ceil(task.getEstimatedHours() / 6.0); // 6 working hrs/day
        double safetyMargin = daysLeft - estimatedDaysNeeded;

        if (safetyMargin >= 5 && currentLoad <= 60.0) return 95.0;
        if (safetyMargin >= 2 && currentLoad <= 75.0) return 80.0;
        if (safetyMargin >= 0 && currentLoad <= 85.0) return 60.0;
        return 35.0;
    }

    /**
     * Executes the Adaptive Smart Allocation recommendation for a task.
     * Evaluates all team members, calculates transparent component scores,
     * applies parallel array sorting, and compiles an explainable report.
     */
    public AllocationRecommendation evaluateAllocation(Task task) {
        List<TeamMember> members = userRepository.findAllTeamMembers();
        if (members.isEmpty()) {
            return new AllocationRecommendation(task, null, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0,
                    "No team members registered in the system.");
        }

        AllocationRecommendation.CandidateScore[] scoresArray =
                new AllocationRecommendation.CandidateScore[members.size()];

        for (int i = 0; i < members.size(); i++) {
            TeamMember m = members.get(i);
            double skillScore = calculateSkillCompatibility(m, task);
            double workloadScore = calculateWorkloadSuitability(m);
            double availScore = calculateAvailabilityScore(m);
            double deadlineScore = calculateDeadlineSuitability(m, task);
            double handoffBonus = collaborationService.calculateHandoffBonus(m.getUserId(), task);

            // Scoring formula
            double weightedBase = (skillScore * weightSkill)
                                + (workloadScore * weightWorkload)
                                + (availScore * weightAvailability)
                                + (deadlineScore * weightDeadline);

            // Add handoff synergy bonus (up to 10 points)
            double finalScore = ScoringStrategy.clamp(weightedBase + handoffBonus);

            // Generate concise reason
            String summaryReason = String.format("Skill: %.0f%%, Workload: %.0f%% (%s), Avail: %.0f%%, Fit: %.0f%%",
                    skillScore, (100.0 - workloadScore), m.getWorkloadClassification().getLabel(), availScore, deadlineScore);
            if (handoffBonus > 0) {
                summaryReason += String.format(" [+%.1f Handoff Bonus]", handoffBonus);
            }

            scoresArray[i] = new AllocationRecommendation.CandidateScore(
                    m, finalScore, skillScore, workloadScore, availScore, deadlineScore, handoffBonus, summaryReason
            );
        }

        // Parallel Array Sorting (Java 8 requirement)
        Arrays.parallelSort(scoresArray);

        AllocationRecommendation.CandidateScore bestCandidate = scoresArray[0];
        TeamMember winner = bestCandidate.getMember();

        // Construct explainable recommendation
        StringBuilder explanation = new StringBuilder();
        explanation.append(String.format("Recommended Member: %s\n", winner.getFullName()));
        explanation.append(String.format("Overall Adaptive Score: %.1f / 100\n", bestCandidate.getOverallScore()));
        explanation.append(String.format("Reasoning Breakdown:\n"));
        explanation.append(String.format(" - Skill Compatibility (%.0f%% weight): %.1f%% match for required skills.\n",
                weightSkill * 100, bestCandidate.getSkillMatch()));
        explanation.append(String.format(" - Effective Workload (%.0f%% weight): Current load is %.1f%% (%s).\n",
                weightWorkload * 100, (100.0 - bestCandidate.getWorkloadScore()), winner.getWorkloadClassification().getLabel()));
        explanation.append(String.format(" - Availability (%.0f%% weight): %s\n",
                weightAvailability * 100, winner.isAvailable() ? "Active and available" : "Unavailable"));
        explanation.append(String.format(" - Deadline Suitability (%.0f%% weight): Score %.1f%% based on velocity and due date.\n",
                weightDeadline * 100, bestCandidate.getDeadlineFit()));
        if (bestCandidate.getHandoffBonus() > 0) {
            explanation.append(String.format(" - Handoff Optimization: +%.1f bonus from successful historical collaboration.\n",
                    bestCandidate.getHandoffBonus()));
        }

        AllocationRecommendation recommendation = new AllocationRecommendation(
                task, winner, bestCandidate.getOverallScore(),
                bestCandidate.getSkillMatch(), bestCandidate.getWorkloadScore(),
                bestCandidate.getAvailabilityScore(), bestCandidate.getDeadlineFit(),
                bestCandidate.getHandoffBonus(), explanation.toString()
        );

        for (AllocationRecommendation.CandidateScore cs : scoresArray) {
            recommendation.addCandidateScore(cs);
        }

        return recommendation;
    }

    /**
     * Generates a predictive reallocation recommendation when an issue is detected
     * (e.g. member unavailable, overloaded, task delayed).
     * Never silently changes the actual assignment.
     */
    public AllocationRecommendation recommendReallocation(Task task, String triggerReason) {
        AllocationRecommendation rec = evaluateAllocation(task);
        String header = "[PREDICTIVE REALLOCATION TRIGGERED: " + triggerReason + "]\n";
        rec.setDetailedReason(header + rec.getDetailedReason() +
                "\nAction Required: Project Manager approval required to confirm reallocation.");
        return rec;
    }

    // Getters for current weights
    public double getWeightSkill() { return weightSkill; }
    public double getWeightWorkload() { return weightWorkload; }
    public double getWeightAvailability() { return weightAvailability; }
    public double getWeightDeadline() { return weightDeadline; }
}
