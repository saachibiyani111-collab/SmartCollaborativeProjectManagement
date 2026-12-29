package exception;

/**
 * Custom Checked Exception thrown when a requested team member cannot be found.
 */
public class MemberNotFoundException extends Exception {
    private final int userId;

    public MemberNotFoundException(int userId) {
        super("Team member with User ID " + userId + " was not found.");
        this.userId = userId;
    }

    public MemberNotFoundException(String message) {
        super(message);
        this.userId = -1;
    }

    public int getUserId() {
        return userId;
    }
}
