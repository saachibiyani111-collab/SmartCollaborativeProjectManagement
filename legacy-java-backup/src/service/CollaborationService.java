package service;

import model.CollaborationRecord;
import model.Task;
import repository.CollaborationRepository;
import repository.TaskRepository;

import java.util.Optional;

/**
 * Service managing peer collaboration metrics and handoff optimization.
 */
public class CollaborationService {
    private final CollaborationRepository collaborationRepository;
    private final TaskRepository taskRepository;

    public CollaborationService(CollaborationRepository collaborationRepository, TaskRepository taskRepository) {
        this.collaborationRepository = collaborationRepository;
        this.taskRepository = taskRepository;
    }

    /**
     * Calculates handoff synergy bonus (0.0 to 10.0 points) for a candidate member
     * based on prerequisite tasks and who completed them.
     */
    public double calculateHandoffBonus(int candidateUserId, Task task) {
        if (!task.hasPrerequisites()) {
            return 0.0;
        }

        double totalBonus = 0.0;
        int evaluatedPrereqs = 0;

        for (int prereqTaskId : task.getPrerequisiteTaskIds()) {
            Optional<Task> pOpt = taskRepository.findById(prereqTaskId);
            if (pOpt.isPresent()) {
                Task prereqTask = pOpt.get();
                Integer prereqAssignee = prereqTask.getAssignedUserId();
                if (prereqAssignee != null && prereqAssignee > 0) {
                    if (prereqAssignee == candidateUserId) {
                        // Work continuity bonus: Same person completed the prerequisite
                        totalBonus += 8.0;
                        evaluatedPrereqs++;
                    } else {
                        // Check collaboration history between candidate and prereq author
                        Optional<CollaborationRecord> collabOpt = collaborationRepository.findPair(candidateUserId, prereqAssignee);
                        if (collabOpt.isPresent()) {
                            CollaborationRecord rec = collabOpt.get();
                            double successRate = rec.getHandoffSuccessRate();
                            totalBonus += (successRate * 5.0); // Up to 5.0 bonus for proven handoff history
                            evaluatedPrereqs++;
                        }
                    }
                }
            }
        }

        if (evaluatedPrereqs == 0) return 0.0;
        return Math.min(10.0, totalBonus / evaluatedPrereqs);
    }

    public void recordCompletedHandoff(int predecessorUserId, int successorUserId, boolean onTime) {
        if (predecessorUserId <= 0 || successorUserId <= 0 || predecessorUserId == successorUserId) return;
        Optional<CollaborationRecord> opt = collaborationRepository.findPair(predecessorUserId, successorUserId);
        CollaborationRecord record;
        if (opt.isPresent()) {
            record = opt.get();
        } else {
            record = new CollaborationRecord(0, predecessorUserId, successorUserId, 0, 0, 0, java.time.LocalDate.now());
        }
        record.recordHandoff(onTime);
        collaborationRepository.save(record);
    }
}
