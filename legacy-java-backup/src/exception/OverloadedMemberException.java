package exception;

/**
 * Custom Checked Exception thrown when assigning a task to a team member whose workload
 * has reached CRITICAL capacity or threshold limits.
 */
public class OverloadedMemberException extends Exception {
    private final int memberId;
    private final double currentWorkload;

    public OverloadedMemberException(int memberId, double currentWorkload) {
        super(String.format("Member ID %d is overloaded with workload of %.1f%% (exceeds safety threshold).", memberId, currentWorkload));
        this.memberId = memberId;
        this.currentWorkload = currentWorkload;
    }

    public OverloadedMemberException(String message) {
        super(message);
        this.memberId = -1;
        this.currentWorkload = 100.0;
    }

    public int getMemberId() {
        return memberId;
    }

    public double getCurrentWorkload() {
        return currentWorkload;
    }
}
