package gui;

import model.TeamMember;
import model.WorkloadClassification;
import repository.TaskRepository;
import repository.UserRepository;
import service.WorkloadService;

import javax.swing.*;
import javax.swing.border.EmptyBorder;
import javax.swing.table.DefaultTableCellRenderer;
import javax.swing.table.DefaultTableModel;
import java.awt.*;
import java.util.List;

/**
 * Panel visualizing team member workload metrics and factor breakdowns.
 * Demonstrates Unit 6 (Custom TableCellRenderers, JTable, JTextArea).
 */
public class WorkloadPanel extends JPanel {
    private final UserRepository userRepository;
    private final TaskRepository taskRepository;
    private final WorkloadService workloadService;

    private JTable tblWorkload;
    private DefaultTableModel modelWorkload;
    private JTextArea txtExplanation;

    public WorkloadPanel(UserRepository userRepository, TaskRepository taskRepository, WorkloadService workloadService) {
        this.userRepository = userRepository;
        this.taskRepository = taskRepository;
        this.workloadService = workloadService;
        initComponents();
        loadWorkloadData();
    }

    private void initComponents() {
        setLayout(new BorderLayout(12, 12));
        setBackground(UIStyleUtil.COLOR_BG);
        setBorder(new EmptyBorder(12, 12, 12, 12));

        // Top Header
        JPanel pnlHeader = new JPanel(new BorderLayout());
        pnlHeader.setBackground(UIStyleUtil.COLOR_BG);
        JLabel lblTitle = new JLabel("Team Workload Analytics & Capacity Monitoring");
        lblTitle.setFont(UIStyleUtil.FONT_TITLE);
        lblTitle.setForeground(UIStyleUtil.COLOR_PRIMARY);

        JButton btnRefresh = UIStyleUtil.createSecondaryButton("Recalculate Workloads");
        btnRefresh.addActionListener(e -> loadWorkloadData());
        pnlHeader.add(lblTitle, BorderLayout.WEST);
        pnlHeader.add(btnRefresh, BorderLayout.EAST);
        add(pnlHeader, BorderLayout.NORTH);

        // Center Split: Left = Table, Right = Selected Member Explanation Card
        JSplitPane splitPane = new JSplitPane(JSplitPane.HORIZONTAL_SPLIT);
        splitPane.setResizeWeight(0.60);
        splitPane.setContinuousLayout(true);

        // Workload Table
        JPanel pnlTableCard = UIStyleUtil.createCardPanel("Member Capacity & Workload Index");
        String[] cols = { "Member", "Availability", "Active Tasks", "Effective Workload", "Classification" };
        modelWorkload = new DefaultTableModel(cols, 0) {
            @Override
            public boolean isCellEditable(int r, int c) { return false; }
        };
        tblWorkload = new JTable(modelWorkload);
        UIStyleUtil.styleTable(tblWorkload);

        // Custom renderer for classification column to color-code LOW, MODERATE, HIGH, CRITICAL
        tblWorkload.getColumnModel().getColumn(4).setCellRenderer(new DefaultTableCellRenderer() {
            @Override
            public Component getTableCellRendererComponent(JTable table, Object value, boolean isSelected, boolean hasFocus, int row, int col) {
                JLabel l = (JLabel) super.getTableCellRendererComponent(table, value, isSelected, hasFocus, row, col);
                l.setHorizontalAlignment(SwingConstants.CENTER);
                l.setFont(UIStyleUtil.FONT_BOLD);
                String val = (value != null) ? value.toString() : "";
                if (val.equalsIgnoreCase("LOW")) {
                    l.setForeground(WorkloadClassification.LOW.getDisplayColor());
                } else if (val.equalsIgnoreCase("MODERATE")) {
                    l.setForeground(WorkloadClassification.MODERATE.getDisplayColor());
                } else if (val.equalsIgnoreCase("HIGH")) {
                    l.setForeground(WorkloadClassification.HIGH.getDisplayColor());
                } else if (val.equalsIgnoreCase("CRITICAL")) {
                    l.setForeground(WorkloadClassification.CRITICAL.getDisplayColor());
                }
                return l;
            }
        });

        tblWorkload.getSelectionModel().addListSelectionListener(e -> {
            if (!e.getValueIsAdjusting()) {
                int row = tblWorkload.getSelectedRow();
                if (row != -1) {
                    String name = (String) modelWorkload.getValueAt(row, 0);
                    userRepository.findAllTeamMembers().stream()
                            .filter(m -> m.getFullName().equals(name))
                            .findFirst()
                            .ifPresent(m -> txtExplanation.setText(workloadService.getWorkloadExplanation(m)));
                }
            }
        });

        pnlTableCard.add(new JScrollPane(tblWorkload), BorderLayout.CENTER);
        splitPane.setLeftComponent(pnlTableCard);

        // Right Explanation Card
        JPanel pnlRightCard = UIStyleUtil.createCardPanel("Calculation Methodology & Breakdown");
        pnlRightCard.setLayout(new BorderLayout(0, 8));

        txtExplanation = new JTextArea();
        txtExplanation.setEditable(false);
        txtExplanation.setLineWrap(true);
        txtExplanation.setWrapStyleWord(true);
        txtExplanation.setFont(UIStyleUtil.FONT_BODY);
        txtExplanation.setBackground(new Color(248, 249, 250));
        txtExplanation.setMargin(new Insets(10, 10, 10, 10));
        txtExplanation.setText("Select a team member to view detailed workload factors.");

        JTextArea txtFormula = new JTextArea();
        txtFormula.setEditable(false);
        txtFormula.setFont(UIStyleUtil.FONT_SMALL);
        txtFormula.setBackground(Color.WHITE);
        txtFormula.setText("Calculation Principles:\n" +
                "• Base Task Volume (10 pts per active task, max 40)\n" +
                "• Effort Factor = Priority Weight × (Complexity/5) × RemainingFraction × 12\n" +
                "• Imminent Deadline Pressure (+6 to +10 pts for tasks due in ≤3 days)\n" +
                "• Prerequisite Coordination Overhead (+3 pts for dependent tasks)\n\n" +
                "Classification Thresholds:\n" +
                "  0 - 35%: LOW | 36 - 70%: MODERATE | 71 - 85%: HIGH | > 85%: CRITICAL");

        pnlRightCard.add(new JScrollPane(txtExplanation), BorderLayout.CENTER);
        pnlRightCard.add(txtFormula, BorderLayout.SOUTH);
        splitPane.setRightComponent(pnlRightCard);

        add(splitPane, BorderLayout.CENTER);
    }

    public void loadWorkloadData() {
        modelWorkload.setRowCount(0);
        List<TeamMember> members = userRepository.findAllTeamMembers();
        for (TeamMember m : members) {
            double load = workloadService.calculateEffectiveWorkload(m);
            WorkloadClassification cls = m.getWorkloadClassification();
            long activeCount = taskRepository.findByAssignee(m.getUserId()).stream()
                    .filter(t -> !t.isCompleted()).count();

            modelWorkload.addRow(new Object[] {
                    m.getFullName(),
                    m.isAvailable() ? "Available" : "ON LEAVE",
                    activeCount,
                    String.format("%.1f%%", load),
                    cls.getLabel()
            });
        }
        if (!members.isEmpty()) {
            tblWorkload.setRowSelectionInterval(0, 0);
            txtExplanation.setText(workloadService.getWorkloadExplanation(members.get(0)));
        }
    }
}
