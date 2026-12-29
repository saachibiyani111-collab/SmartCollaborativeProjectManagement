package exception;

/**
 * Custom Unchecked (RuntimeException) thrown when an unexpected JDBC or SQL error occurs.
 * Demonstrates the distinction between Checked and Unchecked Exceptions (Unit 5).
 */
public class DatabaseOperationException extends RuntimeException {
    private final String sqlState;

    public DatabaseOperationException(String message) {
        super(message);
        this.sqlState = "UNKNOWN";
    }

    public DatabaseOperationException(String message, Throwable cause) {
        super(message, cause);
        this.sqlState = "ERROR";
    }

    public DatabaseOperationException(String message, String sqlState, Throwable cause) {
        super(message + " [SQLState: " + sqlState + "]", cause);
        this.sqlState = sqlState;
    }

    public String getSqlState() {
        return sqlState;
    }
}
