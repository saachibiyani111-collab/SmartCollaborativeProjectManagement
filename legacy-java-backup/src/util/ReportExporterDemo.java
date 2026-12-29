package util;

import model.Project;
import repository.*;
import service.*;

/**
 * Utility helper to generate sample reports into the reports/ folder.
 */
public class ReportExporterDemo {
    public static void main(String[] args) throws Exception {
        ProjectRepository pr = new ProjectRepository();
        TaskRepository tr = new TaskRepository();
        UserRepository ur = new UserRepository();
        WorkloadService ws = new WorkloadService(tr);
        RiskDetectionService rs = new RiskDetectionService(tr);
        SkillGapService sgs = new SkillGapService(pr, tr, ur);
        ReportService reps = new ReportService(pr, tr, ur, ws, rs, sgs);

        Project p = pr.findById(1).orElse(null);
        if (p != null) {
            FileUtil.writeTextFile("reports/project_report.txt", reps.generateProjectSummary(p));
            FileUtil.writeTextFile("reports/workload_report.txt", reps.generateWorkloadReport(p));
            FileUtil.writeTextFile("reports/risk_report.txt", reps.generateDeadlineRiskReport(p));
            FileUtil.writeTextFile("reports/skill_gap_report.txt", reps.generateSkillGapReport(p));
            FileUtil.writeTextFile("reports/task_status_report.txt", reps.generateTaskStatusReport(p));
            SerializationUtil.serializeObject(p, "reports/project_backup.ser");
            SerializationUtil.writePrimitiveMetadata("reports/project_metadata.bin", 0xCAFEBABE, 1.0, p.getTasks().size());
            System.out.println("Sample reports successfully exported to reports/ directory.");
        }
    }
}
