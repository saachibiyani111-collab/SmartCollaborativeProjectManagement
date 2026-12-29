package gui;

import model.Project;
import repository.ProjectRepository;
import service.ReportService;
import util.FileUtil;
import util.SerializationUtil;

import javax.swing.*;
import javax.swing.border.EmptyBorder;
import java.awt.*;
import java.io.File;
import java.io.IOException;

/**
 * Panel for previewing, exporting plain text reports, and performing binary object serialization.
 * Demonstrates Unit 6 (File I/O, Character Streams, Object Serialization, Primitive Data Streams).
 */
public class ReportsPanel extends JPanel {
    private final ReportService reportService;
    private final ProjectRepository projectRepository;

    private JComboBox<String> cmbReportType;
    private JTextArea txtReportPreview;
    private Project currentProject;

    public ReportsPanel(ReportService reportService, ProjectRepository projectRepository) {
        this.reportService = reportService;
        this.projectRepository = projectRepository;
        initComponents();
        loadReport();
    }

    private void initComponents() {
        setLayout(new BorderLayout(12, 12));
        setBackground(UIStyleUtil.COLOR_BG);
        setBorder(new EmptyBorder(12, 12, 12, 12));

        // Top Header
        JPanel pnlHeader = new JPanel(new BorderLayout());
        pnlHeader.setBackground(UIStyleUtil.COLOR_BG);
        JLabel lblTitle = new JLabel("System Reporting, Analytics & Object Serialization");
        lblTitle.setFont(UIStyleUtil.FONT_TITLE);
        lblTitle.setForeground(UIStyleUtil.COLOR_PRIMARY);

        JPanel pnlControls = new JPanel(new FlowLayout(FlowLayout.RIGHT, 8, 0));
        pnlControls.setBackground(UIStyleUtil.COLOR_BG);

        pnlControls.add(new JLabel("Select Report:"));
        cmbReportType = new JComboBox<>(new String[] {
                "Project Summary",
                "Team Workload",
                "Task Status & Progress",
                "Deadline Risk & Critical Path",
                "Skill Gap & Capacity"
        });
        cmbReportType.addActionListener(e -> loadReport());
        pnlControls.add(cmbReportType);

        JButton btnRefresh = UIStyleUtil.createSecondaryButton("Refresh");
        btnRefresh.addActionListener(e -> loadReport());
        pnlControls.add(btnRefresh);

        pnlHeader.add(lblTitle, BorderLayout.WEST);
        pnlHeader.add(pnlControls, BorderLayout.EAST);
        add(pnlHeader, BorderLayout.NORTH);

        // Center: Report Preview Card
        JPanel pnlCenterCard = UIStyleUtil.createCardPanel("Formatted Report Preview");
        txtReportPreview = new JTextArea();
        txtReportPreview.setEditable(false);
        txtReportPreview.setFont(UIStyleUtil.FONT_MONO);
        txtReportPreview.setBackground(Color.WHITE);
        txtReportPreview.setMargin(new Insets(12, 12, 12, 12));
        pnlCenterCard.add(new JScrollPane(txtReportPreview), BorderLayout.CENTER);
        add(pnlCenterCard, BorderLayout.CENTER);

        // Bottom Actions: File Export & Binary Serialization
        JPanel pnlBottom = new JPanel(new FlowLayout(FlowLayout.RIGHT, 10, 8));
        pnlBottom.setBackground(Color.WHITE);
        pnlBottom.setBorder(BorderFactory.createLineBorder(UIStyleUtil.COLOR_BORDER, 1));

        JButton btnExportTxt = UIStyleUtil.createPrimaryButton("Export to Text File (.txt)");
        JButton btnSerialize = UIStyleUtil.createSecondaryButton("Backup Project Binary (.ser)");
        JButton btnDeserialize = UIStyleUtil.createSecondaryButton("Restore from Backup");

        btnExportTxt.addActionListener(e -> exportTextReport());
        btnSerialize.addActionListener(e -> backupProjectBinary());
        btnDeserialize.addActionListener(e -> restoreProjectBinary());

        pnlBottom.add(new JLabel("File Handling Operations (Unit 6):"));
        pnlBottom.add(btnSerialize);
        pnlBottom.add(btnDeserialize);
        pnlBottom.add(btnExportTxt);
        add(pnlBottom, BorderLayout.SOUTH);
    }

    public void loadReport() {
        currentProject = projectRepository.findById(1).orElse(null);
        if (currentProject == null) {
            txtReportPreview.setText("No active project found.");
            return;
        }

        String type = (String) cmbReportType.getSelectedItem();
        String reportText;

        if ("Project Summary".equals(type)) {
            reportText = reportService.generateProjectSummary(currentProject);
        } else if ("Team Workload".equals(type)) {
            reportText = reportService.generateWorkloadReport(currentProject);
        } else if ("Task Status & Progress".equals(type)) {
            reportText = reportService.generateTaskStatusReport(currentProject);
        } else if ("Deadline Risk & Critical Path".equals(type)) {
            reportText = reportService.generateDeadlineRiskReport(currentProject);
        } else {
            reportText = reportService.generateSkillGapReport(currentProject);
        }

        txtReportPreview.setText(reportText);
        txtReportPreview.setCaretPosition(0);
    }

    private void exportTextReport() {
        String content = txtReportPreview.getText();
        if (content.isEmpty()) return;

        String defaultFileName = "reports/project_report_" + System.currentTimeMillis() + ".txt";
        JFileChooser chooser = new JFileChooser(new File("reports"));
        chooser.setSelectedFile(new File(defaultFileName));

        int result = chooser.showSaveDialog(this);
        if (result == JFileChooser.APPROVE_OPTION) {
            File dest = chooser.getSelectedFile();
            try {
                // Character Stream Processing (Unit 6)
                reportService.exportToFile(content, dest.getAbsolutePath());
                JOptionPane.showMessageDialog(this,
                        "Report successfully saved to:\n" + dest.getAbsolutePath(),
                        "Export Successful", JOptionPane.INFORMATION_MESSAGE);
            } catch (IOException e) {
                JOptionPane.showMessageDialog(this, "Failed to save file: " + e.getMessage(), "I/O Error", JOptionPane.ERROR_MESSAGE);
            }
        }
    }

    private void backupProjectBinary() {
        if (currentProject == null) return;
        String backupPath = "reports/project_backup.ser";
        String metaPath = "reports/project_metadata.bin";

        try {
            // Unit 6: Object Serialization
            SerializationUtil.serializeObject(currentProject, backupPath);

            // Unit 6: Primitive Data Stream Processing
            SerializationUtil.writePrimitiveMetadata(metaPath, 0xCAFEBABE, 1.0, currentProject.getTasks().size());

            JOptionPane.showMessageDialog(this,
                    "Project binary backup serialized successfully!\nFiles written:\n- " + backupPath + "\n- " + metaPath,
                    "Binary Serialization Confirmed", JOptionPane.INFORMATION_MESSAGE);
        } catch (IOException e) {
            JOptionPane.showMessageDialog(this, "Serialization failed: " + e.getMessage(), "Error", JOptionPane.ERROR_MESSAGE);
        }
    }

    private void restoreProjectBinary() {
        String backupPath = "reports/project_backup.ser";
        File file = new File(backupPath);
        if (!file.exists()) {
            JOptionPane.showMessageDialog(this, "No binary backup found at: " + backupPath, "File Not Found", JOptionPane.WARNING_MESSAGE);
            return;
        }

        try {
            // Unit 6: Object Deserialization
            Project restored = SerializationUtil.deserializeObject(backupPath);
            projectRepository.save(restored);
            loadReport();
            JOptionPane.showMessageDialog(this,
                    "Project restored from binary backup:\n" + restored.getName() + " (" + restored.getTasks().size() + " tasks)",
                    "Restore Successful", JOptionPane.INFORMATION_MESSAGE);
        } catch (Exception e) {
            JOptionPane.showMessageDialog(this, "Deserialization failed: " + e.getMessage(), "Error", JOptionPane.ERROR_MESSAGE);
        }
    }
}
