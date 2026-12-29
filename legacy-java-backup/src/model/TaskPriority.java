package model;

/**
 * Enumeration representing task priority and its weighting multiplier for workload calculations.
 */
public enum TaskPriority {
    LOW(1, 1.0, "Low"),
    MEDIUM(2, 1.5, "Medium"),
    HIGH(3, 2.2, "High");

    private final int level;
    private final double weightMultiplier;
    private final String label;

    TaskPriority(int level, double weightMultiplier, String label) {
        this.level = level;
        this.weightMultiplier = weightMultiplier;
        this.label = label;
    }

    public int getLevel() {
        return level;
    }

    public double getWeightMultiplier() {
        return weightMultiplier;
    }

    public String getLabel() {
        return label;
    }

    @Override
    public String toString() {
        return label;
    }
}
