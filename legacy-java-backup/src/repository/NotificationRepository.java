package repository;

import model.Notification;

import java.sql.*;
import java.time.LocalDateTime;
import java.util.*;
import java.util.concurrent.ConcurrentHashMap;
import java.util.stream.Collectors;

/**
 * Repository for persistent notification delivery and status tracking.
 */
public class NotificationRepository {
    private final DatabaseConnection dbConn;
    private final Map<Integer, Notification> notificationCache = new ConcurrentHashMap<>();
    private int nextNotificationId = 10;

    public NotificationRepository() {
        this.dbConn = DatabaseConnection.getInstance();
        seedDefaultNotifications();
    }

    private void seedDefaultNotifications() {
        save(new Notification(1, 2, "Project Initialized",
                "Project 'Smart Campus Management System' has been successfully created.", "SYSTEM", true, LocalDateTime.now().minusDays(3)));
        save(new Notification(2, 3, "Task Assigned",
                "You have been assigned to 'Backend Development'.", "ASSIGNMENT", false, LocalDateTime.now().minusDays(2)));
        save(new Notification(3, 4, "Task Assigned",
                "You have been assigned to 'Frontend UI Components'.", "ASSIGNMENT", false, LocalDateTime.now().minusDays(2)));
        save(new Notification(4, 5, "Workload Warning",
                "Your workload has reached HIGH level (2 active complex tasks).", "WARNING", false, LocalDateTime.now().minusHours(5)));
    }

    public synchronized Notification save(Notification notification) {
        if (notification.getNotificationId() <= 0) {
            notification.setNotificationId(nextNotificationId++);
        }
        notificationCache.put(notification.getNotificationId(), notification);

        if (dbConn.isConnected()) {
            String sql = "INSERT INTO notifications (notification_id, user_id, title, message, type, is_read, created_at) " +
                         "VALUES (?, ?, ?, ?, ?, ?, ?) " +
                         "ON DUPLICATE KEY UPDATE is_read=?";
            try (Connection conn = dbConn.getConnection();
                 PreparedStatement ps = conn.prepareStatement(sql)) {
                ps.setInt(1, notification.getNotificationId());
                ps.setInt(2, notification.getUserId());
                ps.setString(3, notification.getTitle());
                ps.setString(4, notification.getMessage());
                ps.setString(5, notification.getType());
                ps.setBoolean(6, notification.isRead());
                ps.setTimestamp(7, Timestamp.valueOf(notification.getCreatedAt()));
                ps.setBoolean(8, notification.isRead());
                ps.executeUpdate();
            } catch (SQLException e) {
                System.err.println("Notice: Notification in cache (" + e.getMessage() + ")");
            }
        }
        return notification;
    }

    public List<Notification> findByUser(int userId) {
        return notificationCache.values().stream()
                .filter(n -> n.getUserId() == userId)
                .sorted((a, b) -> b.getCreatedAt().compareTo(a.getCreatedAt()))
                .collect(Collectors.toList());
    }

    public List<Notification> findUnreadByUser(int userId) {
        return notificationCache.values().stream()
                .filter(n -> n.getUserId() == userId && !n.isRead())
                .sorted((a, b) -> b.getCreatedAt().compareTo(a.getCreatedAt()))
                .collect(Collectors.toList());
    }

    public synchronized void markAsRead(int notificationId) {
        Notification n = notificationCache.get(notificationId);
        if (n != null) {
            n.setRead(true);
            save(n);
        }
    }

    public synchronized void markAllAsRead(int userId) {
        for (Notification n : notificationCache.values()) {
            if (n.getUserId() == userId && !n.isRead()) {
                n.setRead(true);
                save(n);
            }
        }
    }
}
