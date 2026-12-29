package gui;

import exception.MemberNotFoundException;
import exception.OverloadedMemberException;
import model.AllocationRecommendation;
import model.Task;
import model.TeamMember;
import repository.TaskRepository;
import repository.UserRepository;
import service.SmartTaskAllocator;
import service.TaskService;

import javax.swing.*;
import javax.swing.border.EmptyBorder;
import javax.swing.table.DefaultTableModel;
import java.awt.*;
import java.util.List;

/**
 * Visual control center for the Adaptive Skill-Workload Task Allocation Engine.
 * Provides transparent, explainable recommendations with candidate rankings
 * and explicit manager approval workflow.
 * Demonstrates Unit 5 (Custom exception handling) and Unit 6 (JTable, JComboBox, CardLayout/BorderLayout).
 */
public class SmartAllocationPanel extends JPanel {
    private final TaskRepository taskRepository;
    private final UserRepository userRepository;
    private final SmartTaskAllocator taskAllocator;
    private final TaskService taskService;
    private final Runnable onDataChanged;

    private JComboBox<Task> cmbTasks;
    private JTable tblCandidateScores;
    private DefaultTableModel modelCandidateScores;
    private JTextArea txtExplanation;
    private JButton btnApprove;
    private JButton btnReject;
    private AllocationRecommendation currentRecommendation;

    public SmartAllocationPanel(TaskRepository taskRepository, UserRepository userRepository,
                                SmartTaskAllocator taskAllocator, TaskService taskService,
                                Runnable onDataChanged) {
        this.taskRepository = taskRepository;
        this.userRepository = userRepository;
        this.taskAllocator = taskAllocator;
        this.taskService = taskService;
        this.onDataChanged = onDataChanged;
        initComponents();
        loadTasks();
    }

    private void initComponents() {
        setLayout(new BorderLayout(12, 12));
        setBackground(UIStyleUtil.COLOR_BG);
        setBorder(new EmptyBorder(12, 12, 12, 12));

        // Top Control Bar
        JPanel pnlTop = new JPanel(new BorderLayout(10, 0));
        pnlTop.setBackground(Color.WHITE);
        pnlTop.setBorder(BorderFactory.createCompoundBorder(
                BorderFactory.createLineBorder(UIStyleUtil.COLOR_BORDER, 1),
                new EmptyBorder(10, 14, 10, 14)
        ));

        JPanel pnlSelect = new JPanel(new FlowLayout(FlowLayout.LEFT, 10, 0));
        pnlSelect.setBackground(Color.WHITE);
        pnlSelect.add(new JLabel("Select Target Task:"));
        cmbTasks = new JComboBox<>();
        cmbTasks.setPreferredSize(new Dimension(380, 28));
        pnlSelect.add(cmbTasks);

        JButton btnRunAllocation = UIStyleUtil.createPrimaryButton("Run Smart Allocation");
        btnRunAllocation.addActionListener(e -> runSmartAllocation());

        pnlTop.add(pnlSelect, BorderLayout.WEST);
        pnlTop.add(btnRunAllocation, BorderLayout.EAST);
        add(pnlTop, BorderLayout.NORTH);

        // Center Split: Top = Candidates Table, Bottom = Explainable Recommendation & Approval Box
        JSplitPane splitPane = new JSplitPane(JSplitPane.VERTICAL_SPLIT);
        splitPane.setResizeWeight(0.55);
        splitPane.setContinuousLayout(true);

        // Candidate Ranking Table
        JPanel pnlTableCard = UIStyleUtil.createCardPanel("Eligible Member Candidate Rankings (Parallel Array Sorted)");
        String[] cols = { "Member", "Overall Score", "Skill Match", "Effective Workload", "Availability", "Deadline Fit", "Handoff Bonus", "Summary" };
        modelCandidateScores = new DefaultTableModel(cols, 0) {
            @Override
            public boolean isCellEditable(int r, int c) { return false; }
        };
        tblCandidateScores = new JTable(modelCandidateScores);
        UIStyleUtil.styleTable(tblCandidateScores);
        pnlTableCard.add(new JScrollPane(tblCandidateScores), BorderLayout.CENTER);
        splitPane.setTopComponent(pnlTableCard);

        // Bottom: Decision-Support Explanation Card
        JPanel pnlBottomCard = UIStyleUtil.createCardPanel("Decision-Support Recommendation & Manager Approval");
        pnlBottomCard.setLayout(new BorderLayout(0, 8));

        txtExplanation = new JTextArea();
        txtExplanation.setEditable(false);
        txtExplanation.setFont(UIStyleUtil.FONT_MONO);
        txtExplanation.setBackground(new Color(248, 249, 250));
        txtExplanation.setMargin(new Insets(10, 10, 10, 10));
        txtExplanation.setText("Select a task above and click 'Run Smart Allocation' to evaluate team members against skill compatibility, effective workload, availability, and deadline fit.");

        JPanel pnlApproval = new JPanel(new FlowLayout(FlowLayout.RIGHT, 10, 4));
        pnlApproval.setBackground(Color.WHITE);

        btnReject = UIStyleUtil.createSecondaryButton("Reject Recommendation");
        btnApprove = UIStyleUtil.createPrimaryButton("Approve Assignment");
        btnApprove.setEnabled(false);
        btnReject.setEnabled(false);

        btnApprove.addActionListener(e -> approveAssignment());
        btnReject.addActionListener(e -> rejectAssignment());

        pnlApproval.add(new JLabel("Manager Confirmation:"));
        pnlApproval.add(btnReject);
        pnlApproval.add(btnApprove);

        pnlBottomCard.add(new JScrollPane(txtExplanation), BorderLayout.CENTER);
        pnlBottomCard.add(pnlApproval, BorderLayout.SOUTH);
        splitPane.setBottomComponent(pnlBottomCard);

        add(splitPane, BorderLayout.CENTER);
    }

    public void loadTasks() {
        cmbTasks.removeAllItems();
        List<Task> tasks = taskRepository.findAll();
        for (Task t : tasks) {
            if (!t.isCompleted()) {
                cmbTasks.addItem(t);
            }
        }
    }

    private void runSmartAllocation() {
        Task selectedTask = (Task) cmbTasks.getSelectedItem();
        if (selectedTask == null) {
            JOptionPane.showMessageDialog(this, "Please select a task to evaluate.", "Warning", JOptionPane.WARNING_MESSAGE);
            return;
        }

        // Run Adaptive Scoring Engine
        currentRecommendation = taskAllocator.evaluateAllocation(selectedTask);

        // Populate Table with Sorted Candidate Scores
        modelCandidateScores.setRowCount(0);
        for (AllocationRecommendation.CandidateScore cs : currentRecommendation.getCandidateScores()) {
            TeamMember m = cs.getMember();
            modelCandidateScores.addRow(new Object[] {
                    m.getFullName(),
                    String.format("%.1f", cs.getOverallScore()),
                    String.format("%.0f%%", cs.getSkillMatch()),
                    String.format("%.0f%% (%s)", (100.0 - cs.getWorkloadScore()), m.getWorkloadClassification().getLabel()),
                    String.format("%.0f%%", cs.getAvailabilityScore()),
                    String.format("%.0f%%", cs.getDeadlineFit()),
                    cs.getHandoffBonus() > 0 ? String.format("+%.1f", cs.getHandoffBonus()) : "-",
                    cs.getSummaryReason()
            });
        }

        // Highlight recommended row
        if (modelCandidateScores.getRowCount() > 0) {
            tblCandidateScores.setRowSelectionInterval(0, 0);
        }

        // Display Explanation
        txtExplanation.setText(currentRecommendation.getDetailedReason());
        btnApprove.setEnabled(true);
        btnReject.setEnabled(true);
    }

    private void approveAssignment() {
        if (currentRecommendation == null || currentRecommendation.getRecommendedMember() == null) {
            return;
        }

        Task task = currentRecommendation.getTask();
        TeamMember winner = currentRecommendation.getRecommendedMember();

        try {
            taskService.assignTask(task.getTaskId(), winner.getUserId());
            taskRepository.recordAssignmentHistory(
                    task.getTaskId(), winner.getUserId(), 2,
                    currentRecommendation.getOverallScore(), currentRecommendation.getDetailedReason()
            );

            loadTasks();
            if (onDataChanged != null) onDataChanged.run();

            JOptionPane.showMessageDialog(this,
                    String.format("Assignment Approved!\nTask #%d ('%s') has been successfully assigned to %s.\nOverall Score: %.1f",
                            task.getTaskId(), task.getTitle(), winner.getFullName(), currentRecommendation.getOverallScore()),
                    "Assignment Confirmed", JOptionPane.INFORMATION_MESSAGE);

            btnApprove.setEnabled(false);
            btnReject.setEnabled(false);
        } catch (MemberNotFoundException | OverloadedMemberException ex) {
            JOptionPane.showMessageDialog(this, ex.getMessage(), "Assignment Error", JOptionPane.ERROR_MESSAGE);
        }
    }

    private void rejectAssignment() {
        JOptionPane.showMessageDialog(this,
                "Recommendation rejected. The task assignment remains unchanged. You may manually assign or adjust weights.",
                "Recommendation Rejected", JOptionPane.INFORMATION_MESSAGE);
        btnApprove.setEnabled(false);
        btnReject.setEnabled(false);
    }
}
