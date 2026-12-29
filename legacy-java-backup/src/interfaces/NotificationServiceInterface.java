package interfaces;

import model.Notification;
import java.util.List;

/**
 * Interface contract for system alert and notification processing.
 */
public interface NotificationServiceInterface {
    void sendNotification(int userId, String title, String message, String type);
    List<Notification> getUnreadNotifications(int userId);
    List<Notification> getAllNotifications(int userId);
    void markAsRead(int notificationId);
    void markAllAsRead(int userId);
}
