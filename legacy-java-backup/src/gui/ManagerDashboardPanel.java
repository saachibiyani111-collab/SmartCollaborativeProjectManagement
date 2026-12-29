package gui;

import model.Project;
import model.RiskLevel;
import model.Task;
import repository.ProjectRepository;
import repository.TaskRepository;
import service.RiskDetectionService;
import service.SkillGapService;

import javax.swing.*;
import javax.swing.border.EmptyBorder;
import javax.swing.table.DefaultTableModel;
import java.awt.*;
import java.util.List;
import java.util.function.Consumer;

/**
 * Main dashboard for Project Managers displaying high-level metrics,
 * quick action buttons, and active risk alerts.
 */
public class ManagerDashboardPanel extends JPanel {
    private final ProjectRepository projectRepository;
    private final TaskRepository taskRepository;
    private final RiskDetectionService riskService;
    private final SkillGapService skillGapService;
    private final Consumer<String> onNavigateTab;

    private JLabel lblTotalTasks;
    private JLabel lblAvgProgress;
    private JLabel lblHighRisks;
    private JLabel lblSkillGaps;
    private JTable tblUrgentTasks;
    private DefaultTableModel modelUrgentTasks;

    public ManagerDashboardPanel(ProjectRepository projectRepository, TaskRepository taskRepository,
                                 RiskDetectionService riskService, SkillGapService skillGapService,
                                 Consumer<String> onNavigateTab) {
        this.projectRepository = projectRepository;
        this.taskRepository = taskRepository;
        this.riskService = riskService;
        this.skillGapService = skillGapService;
        this.onNavigateTab = onNavigateTab;
        initComponents();
        refreshMetrics();
    }

    private void initComponents() {
        setLayout(new BorderLayout(12, 12));
        setBackground(UIStyleUtil.COLOR_BG);
        setBorder(new EmptyBorder(12, 12, 12, 12));

        // Top Header
        JPanel pnlHeader = new JPanel(new BorderLayout());
        pnlHeader.setBackground(UIStyleUtil.COLOR_BG);
        JLabel lblTitle = new JLabel("Project Manager Command Center");
        lblTitle.setFont(UIStyleUtil.FONT_TITLE);
        lblTitle.setForeground(UIStyleUtil.COLOR_PRIMARY);

        JButton btnRefresh = UIStyleUtil.createSecondaryButton("Refresh Dashboard");
        btnRefresh.addActionListener(e -> refreshMetrics());
        pnlHeader.add(lblTitle, BorderLayout.WEST);
        pnlHeader.add(btnRefresh, BorderLayout.EAST);
        add(pnlHeader, BorderLayout.NORTH);

        // Center Content
        JPanel pnlCenter = new JPanel(new BorderLayout(0, 14));
        pnlCenter.setBackground(UIStyleUtil.COLOR_BG);

        // 1. KPI Metric Tiles
        JPanel pnlMetrics = new JPanel(new GridLayout(1, 4, 12, 0));
        pnlMetrics.setBackground(UIStyleUtil.COLOR_BG);

        lblTotalTasks = new JLabel("0", SwingConstants.CENTER);
        lblAvgProgress = new JLabel("0%", SwingConstants.CENTER);
        lblHighRisks = new JLabel("0", SwingConstants.CENTER);
        lblSkillGaps = new JLabel("0", SwingConstants.CENTER);

        pnlMetrics.add(createMetricCard("TOTAL TASKS", lblTotalTasks, new Color(33, 63, 114)));
        pnlMetrics.add(createMetricCard("AVG PROGRESS", lblAvgProgress, new Color(46, 125, 50)));
        pnlMetrics.add(createMetricCard("HIGH RISKS", lblHighRisks, new Color(211, 47, 47)));
        pnlMetrics.add(createMetricCard("SKILL GAPS", lblSkillGaps, new Color(245, 124, 0)));
        pnlCenter.add(pnlMetrics, BorderLayout.NORTH);

        // 2. Urgent Tasks Table & Quick Action Launchers
        JPanel pnlMainSplit = new JPanel(new BorderLayout(12, 0));
        pnlMainSplit.setBackground(UIStyleUtil.COLOR_BG);

        // Table
        JPanel pnlTableCard = UIStyleUtil.createCardPanel("High Priority & Approaching Deadlines");
        String[] cols = { "ID", "Task Title", "Priority", "Progress", "Deadline", "Assignee" };
        modelUrgentTasks = new DefaultTableModel(cols, 0) {
            @Override
            public boolean isCellEditable(int r, int c) { return false; }
        };
        tblUrgentTasks = new JTable(modelUrgentTasks);
        UIStyleUtil.styleTable(tblUrgentTasks);
        pnlTableCard.add(new JScrollPane(tblUrgentTasks), BorderLayout.CENTER);
        pnlMainSplit.add(pnlTableCard, BorderLayout.CENTER);

        // Quick Actions Column
        JPanel pnlActionsCard = UIStyleUtil.createCardPanel("Manager Action Shortcuts");
        pnlActionsCard.setPreferredSize(new Dimension(240, 0));
        JPanel pnlBtnList = new JPanel(new GridLayout(6, 1, 0, 8));
        pnlBtnList.setBackground(Color.WHITE);

        JButton btnSmartAlloc = UIStyleUtil.createPrimaryButton("Smart Allocation");
        JButton btnWorkload = UIStyleUtil.createSecondaryButton("Team Workload");
        JButton btnRisk = UIStyleUtil.createSecondaryButton("Risk Monitor");
        JButton btnSkillGap = UIStyleUtil.createSecondaryButton("Skill Gap Analysis");
        JButton btnWhatIf = UIStyleUtil.createSecondaryButton("What-If Simulation");
        JButton btnReports = UIStyleUtil.createSecondaryButton("Generate Reports");

        btnSmartAlloc.addActionListener(e -> onNavigateTab.accept("Smart Allocation"));
        btnWorkload.addActionListener(e -> onNavigateTab.accept("Workload"));
        btnRisk.addActionListener(e -> onNavigateTab.accept("Risk Monitor"));
        btnSkillGap.addActionListener(e -> onNavigateTab.accept("Skill Gap"));
        btnWhatIf.addActionListener(e -> onNavigateTab.accept("What-If Simulation"));
        btnReports.addActionListener(e -> onNavigateTab.accept("Reports"));

        pnlBtnList.add(btnSmartAlloc);
        pnlBtnList.add(btnWorkload);
        pnlBtnList.add(btnRisk);
        pnlBtnList.add(btnSkillGap);
        pnlBtnList.add(btnWhatIf);
        pnlBtnList.add(btnReports);

        pnlActionsCard.add(pnlBtnList, BorderLayout.CENTER);
        pnlMainSplit.add(pnlActionsCard, BorderLayout.EAST);

        pnlCenter.add(pnlMainSplit, BorderLayout.CENTER);
        add(pnlCenter, BorderLayout.CENTER);
    }

    private JPanel createMetricCard(String title, JLabel valueLabel, Color accentColor) {
        JPanel card = new JPanel(new BorderLayout(0, 4));
        card.setBackground(Color.WHITE);
        card.setBorder(BorderFactory.createCompoundBorder(
                BorderFactory.createMatteBorder(0, 4, 0, 0, accentColor),
                BorderFactory.createCompoundBorder(
                        BorderFactory.createLineBorder(UIStyleUtil.COLOR_BORDER, 1),
                        new EmptyBorder(12, 14, 12, 14)
                )
        ));

        JLabel lblT = new JLabel(title);
        lblT.setFont(UIStyleUtil.FONT_SMALL);
        lblT.setForeground(UIStyleUtil.COLOR_TEXT_MUTED);

        valueLabel.setFont(new Font("Segoe UI", Font.BOLD, 24));
        valueLabel.setForeground(accentColor);

        card.add(lblT, BorderLayout.NORTH);
        card.add(valueLabel, BorderLayout.CENTER);
        return card;
    }

    public void refreshMetrics() {
        List<Project> projects = projectRepository.findAll();
        if (projects.isEmpty()) return;

        Project p = projects.get(0);
        List<Task> tasks = taskRepository.findByProject(p.getProjectId());

        lblTotalTasks.setText(String.valueOf(tasks.size()));
        lblAvgProgress.setText(String.format("%.0f%%", p.calculateOverallProgress()));

        List<RiskDetectionService.TaskRiskAssessment> risks = riskService.assessProjectTasks(p.getProjectId());
        long highRiskCount = risks.stream().filter(r -> r.getRiskLevel() == RiskLevel.HIGH_RISK).count();
        lblHighRisks.setText(String.valueOf(highRiskCount));

        SkillGapService.SkillGapReport gaps = skillGapService.analyzeSkillGaps(p.getProjectId());
        int totalGaps = gaps.getMissingSkills().size() + gaps.getUnderCapacitySkills().size();
        lblSkillGaps.setText(String.valueOf(totalGaps));

        // Populate table with active tasks
        modelUrgentTasks.setRowCount(0);
        for (Task t : tasks) {
            if (!t.isCompleted()) {
                modelUrgentTasks.addRow(new Object[] {
                        t.getTaskId(),
                        t.getTitle(),
                        t.getPriority().getLabel(),
                        t.getProgress() + "%",
                        t.getDeadline(),
                        t.getAssignedUserName()
                });
            }
        }
    }
}
