package repository;

import model.CollaborationRecord;

import java.sql.*;
import java.time.LocalDate;
import java.util.*;
import java.util.concurrent.ConcurrentHashMap;

/**
 * Repository tracking historical peer collaboration and handoff metrics.
 */
public class CollaborationRepository {
    private final DatabaseConnection dbConn;
    private final Map<String, CollaborationRecord> collaborationCache = new ConcurrentHashMap<>();
    private int nextRecordId = 10;

    public CollaborationRepository() {
        this.dbConn = DatabaseConnection.getInstance();
        seedDefaultCollaboration();
    }

    private void seedDefaultCollaboration() {
        // Aarav (3) and Meera (4)
        save(new CollaborationRecord(1, 3, 4, 4, 4, 0, LocalDate.now().minusDays(15)));
        // Aarav (3) and Vikram (6)
        save(new CollaborationRecord(2, 3, 6, 3, 3, 0, LocalDate.now().minusDays(20)));
        // Meera (4) and Rohan (5)
        save(new CollaborationRecord(3, 4, 5, 2, 1, 1, LocalDate.now().minusDays(30)));
    }

    private String makePairKey(int u1, int u2) {
        int min = Math.min(u1, u2);
        int max = Math.max(u1, u2);
        return min + "-" + max;
    }

    public Optional<CollaborationRecord> findPair(int user1Id, int user2Id) {
        String key = makePairKey(user1Id, user2Id);
        return Optional.ofNullable(collaborationCache.get(key));
    }

    public synchronized CollaborationRecord save(CollaborationRecord record) {
        if (record.getRecordId() <= 0) {
            record.setRecordId(nextRecordId++);
        }
        String key = makePairKey(record.getUser1Id(), record.getUser2Id());
        collaborationCache.put(key, record);

        if (dbConn.isConnected()) {
            String sql = "INSERT INTO collaboration_history (record_id, user1_id, user2_id, shared_tasks_count, " +
                         "successful_handoffs, delayed_handoffs, last_collaboration) " +
                         "VALUES (?, ?, ?, ?, ?, ?, ?) " +
                         "ON DUPLICATE KEY UPDATE shared_tasks_count=?, successful_handoffs=?, delayed_handoffs=?, last_collaboration=?";
            try (Connection conn = dbConn.getConnection();
                 PreparedStatement ps = conn.prepareStatement(sql)) {
                ps.setInt(1, record.getRecordId());
                ps.setInt(2, record.getUser1Id());
                ps.setInt(3, record.getUser2Id());
                ps.setInt(4, record.getSharedTasksCount());
                ps.setInt(5, record.getSuccessfulHandoffs());
                ps.setInt(6, record.getDelayedHandoffs());
                ps.setDate(7, java.sql.Date.valueOf(record.getLastCollaboration()));

                ps.setInt(8, record.getSharedTasksCount());
                ps.setInt(9, record.getSuccessfulHandoffs());
                ps.setInt(10, record.getDelayedHandoffs());
                ps.setDate(11, java.sql.Date.valueOf(record.getLastCollaboration()));

                ps.executeUpdate();
            } catch (SQLException e) {
                System.err.println("Notice: Collaboration record in cache (" + e.getMessage() + ")");
            }
        }
        return record;
    }

    public List<CollaborationRecord> findAll() {
        return new ArrayList<>(collaborationCache.values());
    }
}
