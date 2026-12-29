package interfaces;

import model.Task;
import model.TeamMember;
import java.util.Map;

/**
 * Functional Interface representing an algorithmic scoring strategy for task allocation.
 * Demonstrates Unit 4 (Functional Interfaces) and Java 8 Lambda expression support.
 */
@FunctionalInterface
public interface ScoringStrategy {

    /**
     * Calculates an allocation score (0.0 to 100.0) for a candidate member on a specific task.
     * @param member the candidate team member
     * @param task the task to allocate
     * @param context additional environmental or project context parameters
     * @return score between 0.0 and 100.0
     */
    double calculateScore(TeamMember member, Task task, Map<String, Object> context);

    /**
     * Java 8 Default Method: Allows chaining or composing with another strategy with weighted blending.
     */
    default ScoringStrategy blendWith(ScoringStrategy other, double thisWeight, double otherWeight) {
        return (member, task, context) -> {
            double s1 = this.calculateScore(member, task, context);
            double s2 = other.calculateScore(member, task, context);
            return (s1 * thisWeight) + (s2 * otherWeight);
        };
    }

    /**
     * Static helper factory to clamp scores between 0.0 and 100.0.
     */
    static double clamp(double score) {
        if (score < 0.0) return 0.0;
        if (score > 100.0) return 100.0;
        return score;
    }
}
