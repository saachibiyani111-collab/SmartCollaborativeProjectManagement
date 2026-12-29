package model;

import java.io.Serializable;
import java.time.LocalDateTime;
import java.util.Arrays;
import java.util.Objects;

/**
 * Abstract Base Class representing a system user.
 * Demonstrates:
 * - Unit 1: Abstract class, access modifiers (private, protected, public), this reference,
 *           static variables, instance variables, static methods, instance methods,
 *           static blocks, instance blocks, default & parameterized constructors.
 * - Unit 2: Method overloading, static vs dynamic binding, method hiding, private methods,
 *           final methods, passing and returning objects.
 * - Unit 3: Base class for inheritance hierarchy, runtime polymorphism.
 */
public abstract class User implements Serializable, Cloneable {
    private static final long serialVersionUID = 1L;

    // Static variable (Unit 1)
    private static int userCounter = 0;
    private static final String SYSTEM_PREFIX;

    // Static initialization block (Unit 1)
    static {
        SYSTEM_PREFIX = "SCPM-USR-";
    }

    // Instance variables (Unit 1)
    protected int userId;
    protected String username;
    protected String passwordHash;
    protected String fullName;
    protected String email;
    protected UserRole role;
    protected boolean available;
    protected LocalDateTime createdAt;

    // Instance initialization block (Unit 1)
    {
        this.createdAt = LocalDateTime.now();
        this.available = true;
        synchronized (User.class) {
            userCounter++;
        }
    }

    // Default constructor (Unit 1)
    public User() {
        this.userId = 0;
        this.username = "guest";
        this.passwordHash = "";
        this.fullName = "Guest User";
        this.email = "guest@campus.edu";
        this.role = UserRole.TEAM_MEMBER;
    }

    // Parameterized constructor (Unit 1)
    public User(int userId, String username, String passwordHash, String fullName, String email, UserRole role) {
        this.userId = userId;
        this.username = username;
        this.passwordHash = passwordHash;
        this.fullName = fullName;
        this.email = email;
        this.role = role;
    }

    public User(int userId, String username, String passwordHash, String fullName, String email, UserRole role, boolean available) {
        this(userId, username, passwordHash, fullName, email, role); // Constructor chaining using this()
        this.available = available;
    }

    // Static method (Unit 1)
    public static int getUserCounter() {
        return userCounter;
    }

    // Static method demonstrating method hiding in subclasses (Unit 2)
    public static String getDefaultRoleDescription() {
        return "Generic collaborative user with basic workspace access.";
    }

    // Abstract methods to be overridden by subclasses (Runtime Polymorphism - Unit 3)
    public abstract String getDashboardTitle();
    public abstract boolean canManageProjects();
    public abstract String[] getRolePermissions();

    // Final method that cannot be overridden by subclasses (Unit 2 & 3)
    public final String getIdentityInfo() {
        return String.format("%s%04d: %s (%s)", SYSTEM_PREFIX, userId, fullName, role.getDisplayName());
    }

    // Method Overloading 1: String argument (Unit 2)
    public boolean verifyPassword(String inputPassword) {
        if (inputPassword == null) return false;
        return Objects.equals(this.passwordHash, inputPassword);
    }

    // Method Overloading 2: char array argument (Unit 2)
    public boolean verifyPassword(char[] inputPassword) {
        if (inputPassword == null) return false;
        String converted = new String(inputPassword);
        boolean result = verifyPassword(converted);
        Arrays.fill(inputPassword, '0'); // Safe memory wipe
        return result;
    }

    // Private helper method (Unit 2)
    private String sanitizeEmail(String rawEmail) {
        return (rawEmail == null) ? "" : rawEmail.trim().toLowerCase();
    }

    // Getters and Setters (Encapsulation - Unit 1)
    public int getUserId() {
        return userId;
    }

    public void setUserId(int userId) {
        this.userId = userId;
    }

    public String getUsername() {
        return username;
    }

    public void setUsername(String username) {
        this.username = username;
    }

    public String getPasswordHash() {
        return passwordHash;
    }

    public void setPasswordHash(String passwordHash) {
        this.passwordHash = passwordHash;
    }

    public String getFullName() {
        return fullName;
    }

    public void setFullName(String fullName) {
        this.fullName = fullName;
    }

    public String getEmail() {
        return email;
    }

    public void setEmail(String email) {
        this.email = sanitizeEmail(email);
    }

    public UserRole getRole() {
        return role;
    }

    public void setRole(UserRole role) {
        this.role = role;
    }

    public boolean isAvailable() {
        return available;
    }

    public void setAvailable(boolean available) {
        this.available = available;
    }

    public LocalDateTime getCreatedAt() {
        return createdAt;
    }

    public void setCreatedAt(LocalDateTime createdAt) {
        this.createdAt = createdAt;
    }

    @Override
    public boolean equals(Object o) {
        if (this == o) return true;
        if (o == null || getClass() != o.getClass()) return false;
        User user = (User) o;
        return userId == user.userId;
    }

    @Override
    public int hashCode() {
        return Objects.hash(userId);
    }

    @Override
    public String toString() {
        return fullName + " [" + role.getDisplayName() + "]";
    }
}
