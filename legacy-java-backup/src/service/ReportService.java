package service;

import interfaces.ReportGenerator;
import model.*;
import repository.ProjectRepository;
import repository.TaskRepository;
import repository.UserRepository;
import util.FileUtil;

import java.io.IOException;
import java.util.*;
import java.util.stream.Collectors;

/**
 * Service generating comprehensive project reports and file exports.
 * Demonstrates:
 * - Unit 4: Interface implementation (implements ReportGenerator).
 * - Java 8: StringJoiner, Stream API, Lambdas.
 * - Unit 6: File processing and text export.
 */
public class ReportService implements ReportGenerator {
    private final ProjectRepository projectRepository;
    private final TaskRepository taskRepository;
    private final UserRepository userRepository;
    private final WorkloadService workloadService;
    private final RiskDetectionService riskService;
    private final SkillGapService skillGapService;

    public ReportService(ProjectRepository projectRepository, TaskRepository taskRepository,
                         UserRepository userRepository, WorkloadService workloadService,
                         RiskDetectionService riskService, SkillGapService skillGapService) {
        this.projectRepository = projectRepository;
        this.taskRepository = taskRepository;
        this.userRepository = userRepository;
        this.workloadService = workloadService;
        this.riskService = riskService;
        this.skillGapService = skillGapService;
    }

    @Override
    public String generateTextReport(Project project) {
        return generateProjectSummary(project);
    }

    @Override
    public void exportToFile(String reportContent, String filePath) throws IOException {
        FileUtil.writeTextFile(filePath, reportContent);
    }

    /**
     * 1. Project Summary Report
     * Demonstrates Java 8 StringJoiner and Streams.
     */
    public String generateProjectSummary(Project project) {
        if (project == null) return "No project selected.";
        List<Task> tasks = taskRepository.findByProject(project.getProjectId());
        List<TeamMember> members = userRepository.findAllTeamMembers();

        StringBuilder sb = new StringBuilder();
        sb.append(ReportGenerator.formatReportHeader("Project Summary: " + project.getName()));

        StringJoiner metaJoiner = new StringJoiner("\n");
        metaJoiner.add("Project ID:       #" + project.getProjectId());
        metaJoiner.add("Manager:          " + project.getManagerName());
        metaJoiner.add("Timeline:         " + project.getStartDate() + " to " + project.getDeadline());
        metaJoiner.add("Status:           " + project.getStatus());
        metaJoiner.add("Overall Progress: " + String.format("%.1f%%", project.calculateOverallProgress()));
        metaJoiner.add("Total Tasks:      " + tasks.size());
        metaJoiner.add("Completed Tasks:  " + project.getCompletedTaskCount());
        metaJoiner.add("Overdue Tasks:    " + project.getOverdueTaskCount());
        sb.append(metaJoiner.toString()).append("\n\n");

        sb.append("--- PROJECT DESCRIPTION ---\n");
        sb.append(project.getDescription()).append("\n\n");

        sb.append("--- TEAM MEMBERS ---\n");
        StringJoiner memberJoiner = new StringJoiner(", ");
        members.stream()
                .filter(m -> project.hasMember(m.getUserId()))
                .map(TeamMember::getFullName)
                .forEach(memberJoiner::add);
        sb.append(memberJoiner.toString()).append("\n\n");

        sb.append("--- TASK BREAKDOWN ---\n");
        sb.append(String.format("%-6s | %-30s | %-10s | %-12s | %-10s | %-18s\n",
                "ID", "Title", "Priority", "Status", "Progress", "Assignee"));
        sb.append("----------------------------------------------------------------------------------------------------\n");

        for (Task t : tasks) {
            sb.append(String.format("%-6d | %-30s | %-10s | %-12s | %-9d%% | %-18s\n",
                    t.getTaskId(),
                    t.getTitle().length() > 30 ? t.getTitle().substring(0, 27) + "..." : t.getTitle(),
                    t.getPriority().getLabel(),
                    t.getStatus().getDisplay(),
                    t.getProgress(),
                    t.getAssignedUserName()));
        }

        sb.append(getReportFooter());
        return sb.toString();
    }

    /**
     * 2. Team Workload Report
     */
    public String generateWorkloadReport(Project project) {
        StringBuilder sb = new StringBuilder();
        sb.append(ReportGenerator.formatReportHeader("Team Workload Analytics"));

        List<TeamMember> members = userRepository.findAllTeamMembers();
        sb.append(String.format("%-20s | %-12s | %-15s | %-12s | %-15s\n",
                "Member Name", "Availability", "Active Tasks", "Workload %", "Classification"));
        sb.append("-----------------------------------------------------------------------------------------\n");

        for (TeamMember m : members) {
            double load = workloadService.calculateEffectiveWorkload(m);
            WorkloadClassification cls = m.getWorkloadClassification();
            long activeCount = taskRepository.findByAssignee(m.getUserId()).stream()
                    .filter(t -> !t.isCompleted()).count();

            sb.append(String.format("%-20s | %-12s | %-15d | %-11.1f%% | %-15s\n",
                    m.getFullName(),
                    m.isAvailable() ? "Available" : "ON LEAVE",
                    activeCount,
                    load,
                    cls.getLabel()));
        }

        sb.append("\nWorkload Factors Considered: Task Volume, Priority Multiplier, Complexity, Remaining Hours, Deadline Urgency.\n");
        sb.append(getReportFooter());
        return sb.toString();
    }

    /**
     * 3. Task Status & Progress Report
     */
    public String generateTaskStatusReport(Project project) {
        StringBuilder sb = new StringBuilder();
        sb.append(ReportGenerator.formatReportHeader("Task Lifecycle & Progress Status"));

        List<Task> tasks = taskRepository.findByProject(project.getProjectId());

        // Grouping using Java 8 Streams
        Map<TaskStatus, List<Task>> grouped = tasks.stream()
                .collect(Collectors.groupingBy(Task::getStatus));

        for (TaskStatus status : TaskStatus.values()) {
            List<Task> list = grouped.getOrDefault(status, Collections.emptyList());
            sb.append("STATUS: ").append(status.getDisplay().toUpperCase())
              .append(" (").append(list.size()).append(" tasks)\n");
            for (Task t : list) {
                sb.append(String.format("  • [#%d] %s - Progress: %d%%, Due: %s, Owner: %s\n",
                        t.getTaskId(), t.getTitle(), t.getProgress(), t.getDeadline(), t.getAssignedUserName()));
            }
            sb.append("\n");
        }

        sb.append(getReportFooter());
        return sb.toString();
    }

    /**
     * 4. Deadline Risk Report
     */
    public String generateDeadlineRiskReport(Project project) {
        StringBuilder sb = new StringBuilder();
        sb.append(ReportGenerator.formatReportHeader("Deadline Risk & Critical Path Analysis"));

        List<RiskDetectionService.TaskRiskAssessment> risks = riskService.assessProjectTasks(project.getProjectId());

        long highCount = risks.stream().filter(r -> r.getRiskLevel() == RiskLevel.HIGH_RISK).count();
        long medCount = risks.stream().filter(r -> r.getRiskLevel() == RiskLevel.MEDIUM_RISK).count();
        long lowCount = risks.stream().filter(r -> r.getRiskLevel() == RiskLevel.LOW_RISK).count();

        sb.append(String.format("Risk Overview: High Risk: %d | Medium Risk: %d | Low Risk: %d\n\n",
                highCount, medCount, lowCount));

        for (RiskDetectionService.TaskRiskAssessment a : risks) {
            Task t = a.getTask();
            sb.append(String.format("[%-11s | Score: %5.1f] Task #%d: %s\n",
                    a.getRiskLevel().getDescription(), a.getRiskScore(), t.getTaskId(), t.getTitle()));
            sb.append(String.format("   Assignee: %s | Deadline: %s | Progress: %d%%\n",
                    t.getAssignedUserName(), t.getDeadline(), t.getProgress()));
            sb.append(String.format("   Diagnosis: %s\n\n", a.getExplanation()));
        }

        sb.append(getReportFooter());
        return sb.toString();
    }

    /**
     * 5. Skill Gap Report
     */
    public String generateSkillGapReport(Project project) {
        StringBuilder sb = new StringBuilder();
        sb.append(ReportGenerator.formatReportHeader("Project Skill Gap & Capacity Assessment"));

        SkillGapService.SkillGapReport gapReport = skillGapService.analyzeSkillGaps(project.getProjectId());

        sb.append("--- MISSING REQUIRED SKILLS ---\n");
        if (gapReport.getMissingSkills().isEmpty()) {
            sb.append(" None. All project-required skills have at least one qualified team member.\n\n");
        } else {
            for (String gap : gapReport.getMissingSkills()) {
                sb.append(" ✖ ").append(gap).append("\n");
            }
            sb.append("\n");
        }

        sb.append("--- INSUFFICIENT CAPACITY / BOTTLENECK SKILLS ---\n");
        if (gapReport.getUnderCapacitySkills().isEmpty()) {
            sb.append(" None. Team capacity is balanced across required domains.\n\n");
        } else {
            for (String bottle : gapReport.getUnderCapacitySkills()) {
                sb.append(" ⚠ ").append(bottle).append("\n");
            }
            sb.append("\n");
        }

        sb.append("--- SKILL DEMAND VS PROFICIENT MEMBERS ---\n");
        sb.append(String.format("%-20s | %-15s | %-25s\n", "Skill", "Demanding Tasks", "Proficient Members (Lvl 3+)"));
        sb.append("--------------------------------------------------------------------\n");
        for (Map.Entry<String, Integer> entry : gapReport.getRequiredSkillCounts().entrySet()) {
            String skill = entry.getKey();
            int demand = entry.getValue();
            int supply = gapReport.getAvailableSkillProficientCounts().getOrDefault(skill, 0);
            sb.append(String.format("%-20s | %-15d | %-25d\n", skill, demand, supply));
        }

        sb.append(getReportFooter());
        return sb.toString();
    }
}
