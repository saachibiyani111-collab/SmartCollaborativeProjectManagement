package threads;

import model.Project;
import repository.ProjectRepository;

import java.util.List;

/**
 * Background thread periodically aggregating overall project completion and velocity.
 * Demonstrates Unit 5 (Thread synchronization, thread naming, daemon threads).
 */
public class ProgressMonitor extends Thread {
    private final ProjectRepository projectRepository;
    private volatile boolean running = true;
    private final int intervalSeconds;

    public ProgressMonitor(ProjectRepository projectRepository) {
        super("Thread-ProgressMonitor");
        this.projectRepository = projectRepository;
        this.intervalSeconds = 30;
        this.setDaemon(true);
        this.setPriority(Thread.NORM_PRIORITY - 1);
    }

    @Override
    public void run() {
        System.out.println("[ProgressMonitor] Started: " + getName());
        while (running && !Thread.currentThread().isInterrupted()) {
            try {
                calculateMetrics();
                Thread.sleep(intervalSeconds * 1000L);
            } catch (InterruptedException e) {
                break;
            } catch (Exception e) {
                System.err.println("[ProgressMonitor] Exception: " + e.getMessage());
            }
        }
        System.out.println("[ProgressMonitor] Terminated.");
    }

    private void calculateMetrics() {
        List<Project> projects = projectRepository.findAll();
        for (Project p : projects) {
            double avgProgress = p.calculateOverallProgress();
            // Maintain progress health in logs
            if (avgProgress >= 100.0 && !"COMPLETED".equals(p.getStatus())) {
                p.setStatus("COMPLETED");
                projectRepository.save(p);
            }
        }
    }

    public void stopMonitoring() {
        this.running = false;
        this.interrupt();
    }
}
