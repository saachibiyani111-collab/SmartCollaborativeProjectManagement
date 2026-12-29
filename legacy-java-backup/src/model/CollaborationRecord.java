package model;

import java.io.Serializable;
import java.time.LocalDate;

/**
 * Model class tracking measurable collaboration history between two team members.
 * Used for task handoff optimization without subjective personality scores.
 */
public class CollaborationRecord implements Serializable {
    private static final long serialVersionUID = 1L;

    private int recordId;
    private int user1Id;
    private int user2Id;
    private int sharedTasksCount;
    private int successfulHandoffs;
    private int delayedHandoffs;
    private LocalDate lastCollaboration;

    public CollaborationRecord() {
        this.sharedTasksCount = 0;
        this.successfulHandoffs = 0;
        this.delayedHandoffs = 0;
        this.lastCollaboration = LocalDate.now();
    }

    public CollaborationRecord(int recordId, int user1Id, int user2Id,
                               int sharedTasksCount, int successfulHandoffs,
                               int delayedHandoffs, LocalDate lastCollaboration) {
        this.recordId = recordId;
        this.user1Id = user1Id;
        this.user2Id = user2Id;
        this.sharedTasksCount = sharedTasksCount;
        this.successfulHandoffs = successfulHandoffs;
        this.delayedHandoffs = delayedHandoffs;
        this.lastCollaboration = lastCollaboration;
    }

    public double getHandoffSuccessRate() {
        int total = successfulHandoffs + delayedHandoffs;
        if (total == 0) return 0.85; // Neutral baseline when no prior handoffs exist
        return (double) successfulHandoffs / total;
    }

    public int getRecordId() {
        return recordId;
    }

    public void setRecordId(int recordId) {
        this.recordId = recordId;
    }

    public int getUser1Id() {
        return user1Id;
    }

    public void setUser1Id(int user1Id) {
        this.user1Id = user1Id;
    }

    public int getUser2Id() {
        return user2Id;
    }

    public void setUser2Id(int user2Id) {
        this.user2Id = user2Id;
    }

    public int getSharedTasksCount() {
        return sharedTasksCount;
    }

    public void setSharedTasksCount(int sharedTasksCount) {
        this.sharedTasksCount = sharedTasksCount;
    }

    public int getSuccessfulHandoffs() {
        return successfulHandoffs;
    }

    public void setSuccessfulHandoffs(int successfulHandoffs) {
        this.successfulHandoffs = successfulHandoffs;
    }

    public int getDelayedHandoffs() {
        return delayedHandoffs;
    }

    public void setDelayedHandoffs(int delayedHandoffs) {
        this.delayedHandoffs = delayedHandoffs;
    }

    public LocalDate getLastCollaboration() {
        return lastCollaboration;
    }

    public void setLastCollaboration(LocalDate lastCollaboration) {
        this.lastCollaboration = lastCollaboration;
    }

    public void recordHandoff(boolean success) {
        if (success) successfulHandoffs++;
        else delayedHandoffs++;
        this.sharedTasksCount++;
        this.lastCollaboration = LocalDate.now();
    }
}
