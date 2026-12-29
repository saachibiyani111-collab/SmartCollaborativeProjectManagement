package model;

import java.awt.Color;

/**
 * Enumeration representing deterministic deadline risk classifications.
 */
public enum RiskLevel {
    LOW_RISK("Low Risk", new Color(46, 125, 50)),
    MEDIUM_RISK("Medium Risk", new Color(245, 124, 0)),
    HIGH_RISK("High Risk", new Color(211, 47, 47));

    private final String description;
    private final Color color;

    RiskLevel(String description, Color color) {
        this.description = description;
        this.color = color;
    }

    public String getDescription() {
        return description;
    }

    public Color getColor() {
        return color;
    }

    @Override
    public String toString() {
        return description;
    }
}
