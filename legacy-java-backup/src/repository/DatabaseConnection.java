package repository;

import exception.DatabaseOperationException;
import util.ConfigLoader;

import java.io.BufferedReader;
import java.io.File;
import java.io.FileReader;
import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.SQLException;
import java.sql.Statement;

/**
 * Singleton database connection manager with transaction management and schema bootstrap.
 * Demonstrates Unit 6 (JDBC, Connection, PreparedStatement, ResultSet, Transactions, Resource Closing).
 */
public class DatabaseConnection {
    private static DatabaseConnection instance;
    private Connection connection;
    private static boolean driverLoaded = false;
    private static boolean offlineFallback = false;

    // Static initialization block (Unit 1 & Unit 6)
    static {
        try {
            String driver = ConfigLoader.getProperty("db.driver", "com.mysql.cj.jdbc.Driver");
            Class.forName(driver);
            driverLoaded = true;
        } catch (ClassNotFoundException e) {
            System.err.println("JDBC Driver not found: " + e.getMessage() + ". Offline memory storage active.");
            driverLoaded = false;
            offlineFallback = true;
        }
    }

    private DatabaseConnection() {
        initConnection();
    }

    public static synchronized DatabaseConnection getInstance() {
        if (instance == null) {
            instance = new DatabaseConnection();
        }
        return instance;
    }

    private void initConnection() {
        if (!driverLoaded) {
            offlineFallback = true;
            return;
        }

        String url = ConfigLoader.getProperty("db.url");
        String user = ConfigLoader.getProperty("db.user", "root");
        String pass = ConfigLoader.getProperty("db.password", "");

        try {
            DriverManager.setLoginTimeout(3); // 3 second timeout to prevent hanging if MySQL offline
            connection = DriverManager.getConnection(url, user, pass);
            offlineFallback = false;
            System.out.println("JDBC Connection established successfully with MySQL.");
        } catch (SQLException e) {
            System.err.println("Notice: Could not connect to MySQL (" + e.getMessage() + ").");
            System.err.println("Operating in-memory repository cache mode for seamless demonstration.");
            offlineFallback = true;
            connection = null;
        }
    }

    public synchronized Connection getConnection() {
        try {
            if (connection == null || connection.isClosed()) {
                if (!offlineFallback) {
                    initConnection();
                }
            }
        } catch (SQLException e) {
            offlineFallback = true;
            connection = null;
        }
        return connection;
    }

    public boolean isConnected() {
        try {
            return connection != null && !connection.isClosed();
        } catch (SQLException e) {
            return false;
        }
    }

    public boolean isOfflineFallback() {
        return offlineFallback;
    }

    public void setOfflineFallback(boolean fallback) {
        offlineFallback = fallback;
    }

    /**
     * Executes SQL script files (schema.sql / sample_data.sql) against MySQL.
     * Demonstrates batch script execution and Statement handling.
     */
    public boolean executeScriptFile(String filePath) {
        if (!isConnected()) return false;
        File file = new File(filePath);
        if (!file.exists()) return false;

        try (BufferedReader reader = new BufferedReader(new FileReader(file));
             Statement stmt = connection.createStatement()) {

            StringBuilder sb = new StringBuilder();
            String line;
            while ((line = reader.readLine()) != null) {
                line = line.trim();
                if (line.isEmpty() || line.startsWith("--") || line.startsWith("#")) {
                    continue;
                }
                sb.append(line).append(" ");
                if (line.endsWith(";")) {
                    String sql = sb.toString().replace(";", "").trim();
                    if (!sql.isEmpty()) {
                        try {
                            stmt.execute(sql);
                        } catch (SQLException ex) {
                            // Continue on minor statements like DROP or CREATE IF EXISTS
                        }
                    }
                    sb.setLength(0);
                }
            }
            return true;
        } catch (Exception e) {
            System.err.println("Error executing script " + filePath + ": " + e.getMessage());
            return false;
        }
    }

    /**
     * Demonstrates Transaction Management (Unit 6):
     * Disables auto-commit to begin transactional block.
     */
    public void beginTransaction() {
        Connection conn = getConnection();
        if (conn != null) {
            try {
                conn.setAutoCommit(false);
            } catch (SQLException e) {
                throw new DatabaseOperationException("Failed to begin transaction", e);
            }
        }
    }

    /**
     * Commits the active transaction and restores auto-commit mode.
     */
    public void commitTransaction() {
        Connection conn = getConnection();
        if (conn != null) {
            try {
                conn.commit();
                conn.setAutoCommit(true);
            } catch (SQLException e) {
                throw new DatabaseOperationException("Failed to commit transaction", e);
            }
        }
    }

    /**
     * Rolls back uncommitted changes on transaction failure.
     */
    public void rollbackTransaction() {
        Connection conn = getConnection();
        if (conn != null) {
            try {
                conn.rollback();
                conn.setAutoCommit(true);
            } catch (SQLException e) {
                System.err.println("Warning: Rollback failed: " + e.getMessage());
            }
        }
    }

    public synchronized void closeConnection() {
        if (connection != null) {
            try {
                if (!connection.isClosed()) {
                    connection.close();
                }
            } catch (SQLException e) {
                // Silent close
            } finally {
                connection = null;
            }
        }
    }
}
