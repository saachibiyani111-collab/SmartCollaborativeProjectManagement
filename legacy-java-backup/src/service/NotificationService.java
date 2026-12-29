package service;

import interfaces.NotificationServiceInterface;
import model.Notification;
import repository.NotificationRepository;

import java.util.List;

/**
 * Service implementing system notifications and alert subscriptions.
 */
public class NotificationService implements NotificationServiceInterface {
    private final NotificationRepository notificationRepository;

    public NotificationService(NotificationRepository notificationRepository) {
        this.notificationRepository = notificationRepository;
    }

    @Override
    public void sendNotification(int userId, String title, String message, String type) {
        Notification notification = new Notification(0, userId, title, message, type);
        notificationRepository.save(notification);
    }

    @Override
    public List<Notification> getUnreadNotifications(int userId) {
        return notificationRepository.findUnreadByUser(userId);
    }

    @Override
    public List<Notification> getAllNotifications(int userId) {
        return notificationRepository.findByUser(userId);
    }

    @Override
    public void markAsRead(int notificationId) {
        notificationRepository.markAsRead(notificationId);
    }

    @Override
    public void markAllAsRead(int userId) {
        notificationRepository.markAllAsRead(userId);
    }
}
