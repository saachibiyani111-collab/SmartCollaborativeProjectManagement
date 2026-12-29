package threads;

import model.Notification;
import service.NotificationService;
import util.ConfigLoader;

import java.util.List;
import java.util.function.Consumer;

/**
 * Background notification polling worker implementing Runnable.
 * Demonstrates Unit 5 (implements Runnable vs extends Thread, lifecycle management).
 */
public class NotificationMonitor implements Runnable {
    private final NotificationService notificationService;
    private final int userId;
    private final Consumer<List<Notification>> onNewNotifications;
    private volatile boolean active = true;
    private final int intervalSeconds;
    private Thread workerThread;

    public NotificationMonitor(NotificationService notificationService, int userId,
                               Consumer<List<Notification>> onNewNotifications) {
        this.notificationService = notificationService;
        this.userId = userId;
        this.onNewNotifications = onNewNotifications;
        this.intervalSeconds = ConfigLoader.getInt("monitor.notification.interval", 10);
    }

    public synchronized void start() {
        if (workerThread == null || !workerThread.isAlive()) {
            active = true;
            workerThread = new Thread(this, "Thread-NotificationMonitor-User" + userId);
            workerThread.setDaemon(true);
            workerThread.setPriority(Thread.MIN_PRIORITY);
            workerThread.start();
        }
    }

    public synchronized void stop() {
        active = false;
        if (workerThread != null) {
            workerThread.interrupt();
        }
    }

    @Override
    public void run() {
        System.out.println("[NotificationMonitor] Running for User #" + userId);
        while (active && !Thread.currentThread().isInterrupted()) {
            try {
                List<Notification> unread = notificationService.getUnreadNotifications(userId);
                if (!unread.isEmpty() && onNewNotifications != null) {
                    onNewNotifications.accept(unread);
                }
                Thread.sleep(intervalSeconds * 1000L);
            } catch (InterruptedException e) {
                break;
            } catch (Exception e) {
                System.err.println("[NotificationMonitor] Poll error: " + e.getMessage());
            }
        }
        System.out.println("[NotificationMonitor] Stopped for User #" + userId);
    }
}
