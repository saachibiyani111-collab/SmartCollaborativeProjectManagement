package model;

import java.io.Serializable;
import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.util.HashMap;
import java.util.Map;

/**
 * Model class representing a generated project status or analytics report.
 */
public class ProjectReport implements Serializable {
    private static final long serialVersionUID = 1L;

    private int projectId;
    private String reportType;
    private LocalDateTime generatedAt;
    private String content;
    private final Map<String, Object> metrics;

    public ProjectReport() {
        this.generatedAt = LocalDateTime.now();
        this.metrics = new HashMap<>();
    }

    public ProjectReport(int projectId, String reportType, String content) {
        this();
        this.projectId = projectId;
        this.reportType = reportType;
        this.content = content;
    }

    public int getProjectId() {
        return projectId;
    }

    public void setProjectId(int projectId) {
        this.projectId = projectId;
    }

    public String getReportType() {
        return reportType;
    }

    public void setReportType(String reportType) {
        this.reportType = reportType;
    }

    public LocalDateTime getGeneratedAt() {
        return generatedAt;
    }

    public void setGeneratedAt(LocalDateTime generatedAt) {
        this.generatedAt = generatedAt;
    }

    public String getContent() {
        return content;
    }

    public void setContent(String content) {
        this.content = content;
    }

    public Map<String, Object> getMetrics() {
        return metrics;
    }

    public void addMetric(String key, Object value) {
        metrics.put(key, value);
    }

    public String getFormattedDate() {
        return generatedAt.format(DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm:ss"));
    }

    @Override
    public String toString() {
        return reportType + " Report (" + getFormattedDate() + ")";
    }
}
