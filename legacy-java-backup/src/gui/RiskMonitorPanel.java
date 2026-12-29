package gui;

import model.RiskLevel;
import model.Task;
import repository.ProjectRepository;
import service.RiskDetectionService;

import javax.swing.*;
import javax.swing.border.EmptyBorder;
import javax.swing.table.DefaultTableCellRenderer;
import javax.swing.table.DefaultTableModel;
import java.awt.*;
import java.util.List;
import java.util.function.Consumer;

/**
 * Real-time deadline risk monitor panel tracking critical tasks and bottleneck risks.
 * Demonstrates Unit 6 (JTable, JComboBox filters, custom cell renderers).
 */
public class RiskMonitorPanel extends JPanel {
    private final ProjectRepository projectRepository;
    private final RiskDetectionService riskService;
    private final Consumer<String> onNavigateTab;

    private JTable tblRisks;
    private DefaultTableModel modelRisks;
    private JComboBox<String> cmbFilter;
    private List<RiskDetectionService.TaskRiskAssessment> currentAssessments;

    public RiskMonitorPanel(ProjectRepository projectRepository, RiskDetectionService riskService,
                            Consumer<String> onNavigateTab) {
        this.projectRepository = projectRepository;
        this.riskService = riskService;
        this.onNavigateTab = onNavigateTab;
        initComponents();
        loadRiskData();
    }

    private void initComponents() {
        setLayout(new BorderLayout(12, 12));
        setBackground(UIStyleUtil.COLOR_BG);
        setBorder(new EmptyBorder(12, 12, 12, 12));

        // Top Header
        JPanel pnlHeader = new JPanel(new BorderLayout());
        pnlHeader.setBackground(UIStyleUtil.COLOR_BG);

        JLabel lblTitle = new JLabel("Deterministic Deadline Risk Detection & Root Causes");
        lblTitle.setFont(UIStyleUtil.FONT_TITLE);
        lblTitle.setForeground(UIStyleUtil.COLOR_PRIMARY);

        JPanel pnlControls = new JPanel(new FlowLayout(FlowLayout.RIGHT, 10, 0));
        pnlControls.setBackground(UIStyleUtil.COLOR_BG);

        pnlControls.add(new JLabel("Filter Risk Level:"));
        cmbFilter = new JComboBox<>(new String[] { "ALL", "HIGH_RISK", "MEDIUM_RISK", "LOW_RISK" });
        cmbFilter.addActionListener(e -> applyFilter());
        pnlControls.add(cmbFilter);

        JButton btnRefresh = UIStyleUtil.createSecondaryButton("Scan Risks");
        btnRefresh.addActionListener(e -> loadRiskData());
        pnlControls.add(btnRefresh);

        pnlHeader.add(lblTitle, BorderLayout.WEST);
        pnlHeader.add(pnlControls, BorderLayout.EAST);
        add(pnlHeader, BorderLayout.NORTH);

        // Center Table Card
        JPanel pnlTableCard = UIStyleUtil.createCardPanel("Task Risk Diagnostics");
        String[] cols = { "ID", "Task Title", "Priority", "Progress", "Deadline", "Assignee", "Risk Level", "Risk Score", "Root Cause & Diagnosis" };
        modelRisks = new DefaultTableModel(cols, 0) {
            @Override
            public boolean isCellEditable(int r, int c) { return false; }
        };
        tblRisks = new JTable(modelRisks);
        UIStyleUtil.styleTable(tblRisks);

        // Custom renderer for Risk Level column
        tblRisks.getColumnModel().getColumn(6).setCellRenderer(new DefaultTableCellRenderer() {
            @Override
            public Component getTableCellRendererComponent(JTable table, Object value, boolean isSelected, boolean hasFocus, int row, int col) {
                JLabel l = (JLabel) super.getTableCellRendererComponent(table, value, isSelected, hasFocus, row, col);
                l.setHorizontalAlignment(SwingConstants.CENTER);
                l.setFont(UIStyleUtil.FONT_BOLD);
                String val = (value != null) ? value.toString() : "";
                if (val.contains("High")) {
                    l.setForeground(RiskLevel.HIGH_RISK.getColor());
                } else if (val.contains("Medium")) {
                    l.setForeground(RiskLevel.MEDIUM_RISK.getColor());
                } else {
                    l.setForeground(RiskLevel.LOW_RISK.getColor());
                }
                return l;
            }
        });

        pnlTableCard.add(new JScrollPane(tblRisks), BorderLayout.CENTER);

        // Bottom Actions
        JPanel pnlBottom = new JPanel(new FlowLayout(FlowLayout.RIGHT, 10, 8));
        pnlBottom.setBackground(Color.WHITE);
        JButton btnReallocate = UIStyleUtil.createPrimaryButton("Run Predictive Reallocation on Selected Task");
        btnReallocate.addActionListener(e -> {
            int row = tblRisks.getSelectedRow();
            if (row != -1) {
                onNavigateTab.accept("Smart Allocation");
            } else {
                JOptionPane.showMessageDialog(this, "Please select a task from the table.", "Select Task", JOptionPane.WARNING_MESSAGE);
            }
        });
        pnlBottom.add(btnReallocate);
        pnlTableCard.add(pnlBottom, BorderLayout.SOUTH);

        add(pnlTableCard, BorderLayout.CENTER);
    }

    public void loadRiskData() {
        currentAssessments = riskService.assessProjectTasks(1);
        applyFilter();
    }

    private void applyFilter() {
        if (currentAssessments == null) return;
        modelRisks.setRowCount(0);

        String selectedFilter = (String) cmbFilter.getSelectedItem();
        for (RiskDetectionService.TaskRiskAssessment a : currentAssessments) {
            Task t = a.getTask();
            boolean match = "ALL".equals(selectedFilter) || a.getRiskLevel().name().equals(selectedFilter);
            if (match) {
                modelRisks.addRow(new Object[] {
                        t.getTaskId(),
                        t.getTitle(),
                        t.getPriority().getLabel(),
                        t.getProgress() + "%",
                        t.getDeadline(),
                        t.getAssignedUserName(),
                        a.getRiskLevel().getDescription(),
                        String.format("%.1f", a.getRiskScore()),
                        a.getExplanation()
                });
            }
        }
    }
}
