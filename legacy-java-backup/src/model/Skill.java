package model;

import java.io.Serializable;
import java.util.Objects;

/**
 * Model representing a technical or project skill with proficiency level (1 to 5)
 * and confidence rating.
 * Demonstrates Unit 1 (Constructors, Instance Initializer, Encapsulation, Serializable).
 */
public class Skill implements Serializable, Cloneable {
    private static final long serialVersionUID = 1L;

    private int skillId;
    private String name;
    private int level; // 1 to 5
    private String category;
    private double confidence; // 0.0 to 5.0, dynamically updated with experience

    // Instance initialization block (Unit 1 requirement)
    {
        this.confidence = 1.0;
        this.category = "General";
    }

    // Default constructor (Unit 1 requirement)
    public Skill() {
        this.skillId = 0;
        this.name = "Unknown";
        this.level = 1;
    }

    // Parameterized constructor (Unit 1 requirement)
    public Skill(int skillId, String name, int level) {
        this.skillId = skillId;
        this.name = name;
        setLevel(level);
    }

    public Skill(int skillId, String name, int level, String category, double confidence) {
        this(skillId, name, level); // this constructor chaining
        this.category = category;
        this.confidence = confidence;
    }

    public int getSkillId() {
        return skillId;
    }

    public void setSkillId(int skillId) {
        this.skillId = skillId;
    }

    public String getName() {
        return name;
    }

    public void setName(String name) {
        this.name = (name == null || name.trim().isEmpty()) ? "Unnamed" : name.trim();
    }

    public int getLevel() {
        return level;
    }

    public void setLevel(int level) {
        if (level < 1) this.level = 1;
        else if (level > 5) this.level = 5;
        else this.level = level;
    }

    public String getCategory() {
        return category;
    }

    public void setCategory(String category) {
        this.category = category;
    }

    public double getConfidence() {
        return confidence;
    }

    public void setConfidence(double confidence) {
        if (confidence < 0.0) this.confidence = 0.0;
        else if (confidence > 5.0) this.confidence = 5.0;
        else this.confidence = confidence;
    }

    /**
     * Increments confidence slightly based on successful task completion.
     * Deterministic experience accumulation.
     */
    public void incrementConfidence(double delta) {
        setConfidence(this.confidence + delta);
    }

    @Override
    public Skill clone() {
        try {
            return (Skill) super.clone();
        } catch (CloneNotSupportedException e) {
            return new Skill(this.skillId, this.name, this.level, this.category, this.confidence);
        }
    }

    @Override
    public boolean equals(Object o) {
        if (this == o) return true;
        if (!(o instanceof Skill)) return false;
        Skill skill = (Skill) o;
        return Objects.equals(name != null ? name.toLowerCase() : null,
                              skill.name != null ? skill.name.toLowerCase() : null);
    }

    @Override
    public int hashCode() {
        return Objects.hash(name != null ? name.toLowerCase() : "");
    }

    @Override
    public String toString() {
        return name + " (Lvl " + level + ")";
    }
}
