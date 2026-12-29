package threads;

import model.RiskLevel;
import model.Task;
import repository.TaskRepository;
import service.NotificationService;
import service.RiskDetectionService;
import util.ConfigLoader;

import java.util.List;

/**
 * Safe background thread monitoring task deadlines and emitting proactive alerts.
 * Demonstrates Unit 5 (Multithreading: extends Thread, thread lifecycle, priorities, safe termination).
 */
public class DeadlineMonitor extends Thread {
    private final TaskRepository taskRepository;
    private final RiskDetectionService riskService;
    private final NotificationService notificationService;
    private volatile boolean running = true;
    private final int intervalSeconds;

    public DeadlineMonitor(TaskRepository taskRepository, RiskDetectionService riskService,
                           NotificationService notificationService) {
        super("Thread-DeadlineMonitor");
        this.taskRepository = taskRepository;
        this.riskService = riskService;
        this.notificationService = notificationService;
        this.intervalSeconds = ConfigLoader.getInt("monitor.deadline.interval", 20);

        // Set thread priority (Unit 5 requirement)
        this.setPriority(Thread.NORM_PRIORITY);
        this.setDaemon(true); // Allows clean JVM shutdown
    }

    @Override
    public void run() {
        System.out.println("[DeadlineMonitor] Thread started: " + getName() + " (Priority: " + getPriority() + ")");
        while (running && !Thread.currentThread().isInterrupted()) {
            try {
                scanDeadlines();
                Thread.sleep(intervalSeconds * 1000L); // Thread sleep (Unit 5)
            } catch (InterruptedException e) {
                System.out.println("[DeadlineMonitor] Interrupted, terminating gracefully.");
                break;
            } catch (Exception e) {
                System.err.println("[DeadlineMonitor] Error in scan cycle: " + e.getMessage());
            }
        }
        System.out.println("[DeadlineMonitor] Thread terminated.");
    }

    private void scanDeadlines() {
        List<Task> tasks = taskRepository.findAll();
        for (Task t : tasks) {
            if (!t.isCompleted()) {
                RiskDetectionService.TaskRiskAssessment assessment = riskService.assessTaskRisk(t);
                if (assessment.getRiskLevel() == RiskLevel.HIGH_RISK) {
                    // Send alert to manager (user_id = 2) and assigned member if any
                    String alertMsg = String.format("High Risk Alert: Task #%d '%s' deadline is critical! Reason: %s",
                            t.getTaskId(), t.getTitle(), assessment.getExplanation());

                    notificationService.sendNotification(2, "Critical Deadline Risk", alertMsg, "ALERT");
                    if (t.getAssignedUserId() != null) {
                        notificationService.sendNotification(t.getAssignedUserId(), "Critical Deadline Risk", alertMsg, "ALERT");
                    }
                }
            }
        }
    }

    /**
     * Gracefully stops the background monitor thread.
     */
    public void stopMonitoring() {
        this.running = false;
        this.interrupt();
    }
}
