package model;

import java.awt.Color;

/**
 * Enumeration representing human-understandable workload classification categories.
 * Factors: Active task count, priority, complexity, remaining work, deadline pressure.
 */
public enum WorkloadClassification {
    LOW("Low", 0.0, 35.0, new Color(46, 125, 50)),         // Dark Green
    MODERATE("Moderate", 35.1, 70.0, new Color(245, 124, 0)),// Amber/Orange
    HIGH("High", 70.1, 85.0, new Color(211, 47, 47)),       // Red
    CRITICAL("Critical", 85.1, 100.0, new Color(183, 28, 28)); // Dark Crimson

    private final String label;
    private final double minPercentage;
    private final double maxPercentage;
    private final Color displayColor;

    WorkloadClassification(String label, double minPercentage, double maxPercentage, Color displayColor) {
        this.label = label;
        this.minPercentage = minPercentage;
        this.maxPercentage = maxPercentage;
        this.displayColor = displayColor;
    }

    public String getLabel() {
        return label;
    }

    public double getMinPercentage() {
        return minPercentage;
    }

    public double getMaxPercentage() {
        return maxPercentage;
    }

    public Color getDisplayColor() {
        return displayColor;
    }

    public static WorkloadClassification fromScore(double score) {
        if (score <= 35.0) return LOW;
        if (score <= 70.0) return MODERATE;
        if (score <= 85.0) return HIGH;
        return CRITICAL;
    }

    @Override
    public String toString() {
        return label;
    }
}
