package gui;

import service.SkillGapService;

import javax.swing.*;
import javax.swing.border.EmptyBorder;
import javax.swing.table.DefaultTableModel;
import java.awt.*;
import java.util.Map;

/**
 * Panel displaying project skill gap analysis, bottleneck identification,
 * and a 2D skill proficiency matrix.
 * Demonstrates Unit 2 (Multidimensional arrays) and Unit 6 (JTable, JTextArea).
 */
public class SkillGapPanel extends JPanel {
    private final SkillGapService skillGapService;

    private JTextArea txtMissingGaps;
    private JTextArea txtCapacityBottlenecks;
    private JTable tblSkillMatrix;
    private DefaultTableModel modelSkillMatrix;

    public SkillGapPanel(SkillGapService skillGapService) {
        this.skillGapService = skillGapService;
        initComponents();
        loadSkillGaps();
    }

    private void initComponents() {
        setLayout(new BorderLayout(12, 12));
        setBackground(UIStyleUtil.COLOR_BG);
        setBorder(new EmptyBorder(12, 12, 12, 12));

        // Top Header
        JPanel pnlHeader = new JPanel(new BorderLayout());
        pnlHeader.setBackground(UIStyleUtil.COLOR_BG);
        JLabel lblTitle = new JLabel("Project Skill Gap & Capacity Detection");
        lblTitle.setFont(UIStyleUtil.FONT_TITLE);
        lblTitle.setForeground(UIStyleUtil.COLOR_PRIMARY);

        JButton btnRefresh = UIStyleUtil.createSecondaryButton("Re-analyze Gaps");
        btnRefresh.addActionListener(e -> loadSkillGaps());
        pnlHeader.add(lblTitle, BorderLayout.WEST);
        pnlHeader.add(btnRefresh, BorderLayout.EAST);
        add(pnlHeader, BorderLayout.NORTH);

        // Center Split: Top = Diagnostic Summary Boxes, Bottom = 2D Skill Matrix Table
        JSplitPane splitPane = new JSplitPane(JSplitPane.VERTICAL_SPLIT);
        splitPane.setResizeWeight(0.40);
        splitPane.setContinuousLayout(true);

        // Top: Gap Diagnosis Boxes
        JPanel pnlTopCards = new JPanel(new GridLayout(1, 2, 12, 0));
        pnlTopCards.setBackground(UIStyleUtil.COLOR_BG);

        // Missing Skills Box
        JPanel pnlMissingCard = UIStyleUtil.createCardPanel("Missing Required Skills (0 Proficient Members)");
        txtMissingGaps = new JTextArea();
        txtMissingGaps.setEditable(false);
        txtMissingGaps.setFont(UIStyleUtil.FONT_BODY);
        txtMissingGaps.setForeground(new Color(183, 28, 28)); // Crimson
        txtMissingGaps.setBackground(new Color(255, 245, 245));
        pnlMissingCard.add(new JScrollPane(txtMissingGaps), BorderLayout.CENTER);

        // Insufficient Capacity Box
        JPanel pnlCapacityCard = UIStyleUtil.createCardPanel("Insufficient Capacity & Bottlenecks");
        txtCapacityBottlenecks = new JTextArea();
        txtCapacityBottlenecks.setEditable(false);
        txtCapacityBottlenecks.setFont(UIStyleUtil.FONT_BODY);
        txtCapacityBottlenecks.setForeground(new Color(230, 81, 0)); // Deep Orange
        txtCapacityBottlenecks.setBackground(new Color(255, 248, 240));
        pnlCapacityCard.add(new JScrollPane(txtCapacityBottlenecks), BorderLayout.CENTER);

        pnlTopCards.add(pnlMissingCard);
        pnlTopCards.add(pnlCapacityCard);
        splitPane.setTopComponent(pnlTopCards);

        // Bottom: 2D Skill Proficiency Matrix
        JPanel pnlMatrixCard = UIStyleUtil.createCardPanel("Team Competency Matrix (Level 1 to 5)");
        modelSkillMatrix = new DefaultTableModel() {
            @Override
            public boolean isCellEditable(int r, int c) { return false; }
        };
        tblSkillMatrix = new JTable(modelSkillMatrix);
        UIStyleUtil.styleTable(tblSkillMatrix);
        pnlMatrixCard.add(new JScrollPane(tblSkillMatrix), BorderLayout.CENTER);
        splitPane.setBottomComponent(pnlMatrixCard);

        add(splitPane, BorderLayout.CENTER);
    }

    public void loadSkillGaps() {
        SkillGapService.SkillGapReport report = skillGapService.analyzeSkillGaps(1);

        // Missing skills
        if (report.getMissingSkills().isEmpty()) {
            txtMissingGaps.setText("✓ None! All project-required skills are currently covered by at least one team member.");
        } else {
            StringBuilder sb = new StringBuilder();
            for (String gap : report.getMissingSkills()) {
                sb.append("✖ ").append(gap).append("\n\n");
            }
            txtMissingGaps.setText(sb.toString());
        }

        // Insufficient capacity
        if (report.getUnderCapacitySkills().isEmpty()) {
            txtCapacityBottlenecks.setText("✓ None! Capacity is well-distributed across all project skill areas.");
        } else {
            StringBuilder sb = new StringBuilder();
            for (String bottle : report.getUnderCapacitySkills()) {
                sb.append("⚠ ").append(bottle).append("\n\n");
            }
            txtCapacityBottlenecks.setText(sb.toString());
        }

        // Populate 2D Matrix Table
        String[] skillNames = report.getSkillNames();
        String[] memberNames = report.getMemberNames();
        double[][] matrix = report.getSkillMatrix();

        String[] colNames = new String[skillNames.length + 1];
        colNames[0] = "Team Member";
        System.arraycopy(skillNames, 0, colNames, 1, skillNames.length);

        modelSkillMatrix.setDataVector(new Object[0][0], colNames);

        for (int i = 0; i < memberNames.length; i++) {
            Object[] row = new Object[colNames.length];
            row[0] = memberNames[i];
            for (int j = 0; j < skillNames.length; j++) {
                double lvl = matrix[i][j];
                row[j + 1] = (lvl > 0) ? String.format("Lvl %.0f", lvl) : "-";
            }
            modelSkillMatrix.addRow(row);
        }
    }
}
