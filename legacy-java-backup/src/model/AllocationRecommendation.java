package model;

import java.io.Serializable;
import java.util.ArrayList;
import java.util.List;

/**
 * Model class encapsulating the decision-support outcome of the
 * Adaptive Skill-Workload Task Allocation and Reallocation Engine.
 * Demonstrates Nested Class (Unit 4) and explainable recommendation structures.
 */
public class AllocationRecommendation implements Serializable {
    private static final long serialVersionUID = 1L;

    private Task task;
    private TeamMember recommendedMember;
    private double overallScore;
    private double skillScore;
    private double workloadScore;
    private double availabilityScore;
    private double deadlineScore;
    private double handoffBonus;
    private String detailedReason;
    private final List<CandidateScore> candidateScores;

    public AllocationRecommendation() {
        this.candidateScores = new ArrayList<>();
    }

    public AllocationRecommendation(Task task, TeamMember recommendedMember, double overallScore,
                                    double skillScore, double workloadScore, double availabilityScore,
                                    double deadlineScore, double handoffBonus, String detailedReason) {
        this();
        this.task = task;
        this.recommendedMember = recommendedMember;
        this.overallScore = overallScore;
        this.skillScore = skillScore;
        this.workloadScore = workloadScore;
        this.availabilityScore = availabilityScore;
        this.deadlineScore = deadlineScore;
        this.handoffBonus = handoffBonus;
        this.detailedReason = detailedReason;
    }

    public void addCandidateScore(CandidateScore candidate) {
        if (candidate != null) {
            candidateScores.add(candidate);
        }
    }

    public List<CandidateScore> getCandidateScores() {
        return candidateScores;
    }

    public Task getTask() {
        return task;
    }

    public void setTask(Task task) {
        this.task = task;
    }

    public TeamMember getRecommendedMember() {
        return recommendedMember;
    }

    public void setRecommendedMember(TeamMember recommendedMember) {
        this.recommendedMember = recommendedMember;
    }

    public double getOverallScore() {
        return overallScore;
    }

    public void setOverallScore(double overallScore) {
        this.overallScore = overallScore;
    }

    public double getSkillScore() {
        return skillScore;
    }

    public double getWorkloadScore() {
        return workloadScore;
    }

    public double getAvailabilityScore() {
        return availabilityScore;
    }

    public double getDeadlineScore() {
        return deadlineScore;
    }

    public double getHandoffBonus() {
        return handoffBonus;
    }

    public String getDetailedReason() {
        return detailedReason;
    }

    public void setDetailedReason(String detailedReason) {
        this.detailedReason = detailedReason;
    }

    /**
     * Static Nested Class (Unit 4 requirement):
     * Represents the specific scoring breakdown for an individual candidate.
     */
    public static class CandidateScore implements Serializable, Comparable<CandidateScore> {
        private static final long serialVersionUID = 1L;

        private final TeamMember member;
        private final double overallScore;
        private final double skillMatch;
        private final double workloadScore;
        private final double availabilityScore;
        private final double deadlineFit;
        private final double handoffBonus;
        private final String summaryReason;

        public CandidateScore(TeamMember member, double overallScore, double skillMatch,
                              double workloadScore, double availabilityScore,
                              double deadlineFit, double handoffBonus, String summaryReason) {
            this.member = member;
            this.overallScore = overallScore;
            this.skillMatch = skillMatch;
            this.workloadScore = workloadScore;
            this.availabilityScore = availabilityScore;
            this.deadlineFit = deadlineFit;
            this.handoffBonus = handoffBonus;
            this.summaryReason = summaryReason;
        }

        public TeamMember getMember() {
            return member;
        }

        public double getOverallScore() {
            return overallScore;
        }

        public double getSkillMatch() {
            return skillMatch;
        }

        public double getWorkloadScore() {
            return workloadScore;
        }

        public double getAvailabilityScore() {
            return availabilityScore;
        }

        public double getDeadlineFit() {
            return deadlineFit;
        }

        public double getHandoffBonus() {
            return handoffBonus;
        }

        public String getSummaryReason() {
            return summaryReason;
        }

        @Override
        public int compareTo(CandidateScore o) {
            // Sort descending by overall score
            return Double.compare(o.overallScore, this.overallScore);
        }
    }
}
