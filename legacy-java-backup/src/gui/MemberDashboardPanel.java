package gui;

import exception.DependencyException;
import model.*;
import repository.TaskRepository;
import service.TaskService;
import service.WorkloadService;

import javax.swing.*;
import javax.swing.border.EmptyBorder;
import javax.swing.table.DefaultTableModel;
import java.awt.*;
import java.util.List;
import java.util.Optional;

/**
 * Workspace panel for logged-in Team Members.
 * Allows viewing assigned tasks, updating progress, modifying status,
 * and checking prerequisite constraints.
 * Demonstrates Unit 5 (Custom exception handling, DependencyException) and Unit 6 (JSlider, JTable, JComboBox).
 */
public class MemberDashboardPanel extends JPanel {
    private final TaskRepository taskRepository;
    private final TaskService taskService;
    private final WorkloadService workloadService;
    private TeamMember currentMember;

    private JTable tblMyTasks;
    private DefaultTableModel modelMyTasks;
    private JLabel lblWorkloadStatus;
    private JSlider sliderProgress;
    private JLabel lblSliderValue;
    private JComboBox<TaskStatus> cmbStatus;
    private JTextArea txtPrerequisites;
    private JButton btnUpdateProgress;
    private Task selectedTask;

    public MemberDashboardPanel(TaskRepository taskRepository, TaskService taskService,
                                WorkloadService workloadService) {
        this.taskRepository = taskRepository;
        this.taskService = taskService;
        this.workloadService = workloadService;
        initComponents();
    }

    public void setMember(TeamMember member) {
        this.currentMember = member;
        refreshTaskList();
    }

    private void initComponents() {
        setLayout(new BorderLayout(12, 12));
        setBackground(UIStyleUtil.COLOR_BG);
        setBorder(new EmptyBorder(12, 12, 12, 12));

        // Top Header
        JPanel pnlHeader = new JPanel(new BorderLayout());
        pnlHeader.setBackground(UIStyleUtil.COLOR_BG);

        JLabel lblTitle = new JLabel("My Assigned Deliverables & Progress Tracker");
        lblTitle.setFont(UIStyleUtil.FONT_TITLE);
        lblTitle.setForeground(UIStyleUtil.COLOR_PRIMARY);

        lblWorkloadStatus = new JLabel("Current Workload: Calculating...");
        lblWorkloadStatus.setFont(UIStyleUtil.FONT_BOLD);

        pnlHeader.add(lblTitle, BorderLayout.WEST);
        pnlHeader.add(lblWorkloadStatus, BorderLayout.EAST);
        add(pnlHeader, BorderLayout.NORTH);

        // Center Split: Left = Task Table, Right = Task Progress Updater
        JSplitPane splitPane = new JSplitPane(JSplitPane.HORIZONTAL_SPLIT);
        splitPane.setResizeWeight(0.60);
        splitPane.setContinuousLayout(true);

        // Left: Task Table
        JPanel pnlTableCard = UIStyleUtil.createCardPanel("Tasks Assigned to Me");
        String[] cols = { "ID", "Title", "Priority", "Complexity", "Progress", "Status", "Deadline" };
        modelMyTasks = new DefaultTableModel(cols, 0) {
            @Override
            public boolean isCellEditable(int r, int c) { return false; }
        };
        tblMyTasks = new JTable(modelMyTasks);
        UIStyleUtil.styleTable(tblMyTasks);

        // Selection Listener
        tblMyTasks.getSelectionModel().addListSelectionListener(e -> {
            if (!e.getValueIsAdjusting()) {
                int row = tblMyTasks.getSelectedRow();
                if (row != -1) {
                    int taskId = (int) modelMyTasks.getValueAt(row, 0);
                    taskRepository.findById(taskId).ifPresent(this::populateTaskEditor);
                }
            }
        });

        pnlTableCard.add(new JScrollPane(tblMyTasks), BorderLayout.CENTER);
        splitPane.setLeftComponent(pnlTableCard);

        // Right: Progress & Status Editor
        JPanel pnlEditorCard = UIStyleUtil.createCardPanel("Update Selected Task Progress");
        pnlEditorCard.setLayout(new BorderLayout(0, 10));

        JPanel pnlForm = new JPanel(new GridLayout(6, 1, 0, 6));
        pnlForm.setBackground(Color.WHITE);

        pnlForm.add(new JLabel("Task Status:"));
        cmbStatus = new JComboBox<>(TaskStatus.values());
        pnlForm.add(cmbStatus);

        JPanel pnlSliderLabel = new JPanel(new BorderLayout());
        pnlSliderLabel.setBackground(Color.WHITE);
        pnlSliderLabel.add(new JLabel("Completion Progress:"), BorderLayout.WEST);
        lblSliderValue = new JLabel("0%", SwingConstants.RIGHT);
        lblSliderValue.setFont(UIStyleUtil.FONT_BOLD);
        pnlSliderLabel.add(lblSliderValue, BorderLayout.EAST);
        pnlForm.add(pnlSliderLabel);

        sliderProgress = new JSlider(0, 100, 0);
        sliderProgress.setMajorTickSpacing(25);
        sliderProgress.setMinorTickSpacing(5);
        sliderProgress.setPaintTicks(true);
        sliderProgress.setPaintLabels(true);
        sliderProgress.setBackground(Color.WHITE);
        sliderProgress.addChangeListener(e -> lblSliderValue.setText(sliderProgress.getValue() + "%"));
        pnlForm.add(sliderProgress);

        pnlForm.add(new JLabel("Prerequisite Task Dependencies:"));
        txtPrerequisites = new JTextArea(4, 20);
        txtPrerequisites.setEditable(false);
        txtPrerequisites.setFont(UIStyleUtil.FONT_SMALL);
        txtPrerequisites.setBackground(new Color(248, 249, 250));
        txtPrerequisites.setBorder(BorderFactory.createLineBorder(UIStyleUtil.COLOR_BORDER, 1));
        pnlForm.add(new JScrollPane(txtPrerequisites));

        pnlEditorCard.add(pnlForm, BorderLayout.CENTER);

        btnUpdateProgress = UIStyleUtil.createPrimaryButton("Save Progress & Status");
        btnUpdateProgress.addActionListener(e -> saveProgressChanges());
        pnlEditorCard.add(btnUpdateProgress, BorderLayout.SOUTH);

        splitPane.setRightComponent(pnlEditorCard);
        add(splitPane, BorderLayout.CENTER);
    }

    private void populateTaskEditor(Task t) {
        this.selectedTask = t;
        sliderProgress.setValue(t.getProgress());
        lblSliderValue.setText(t.getProgress() + "%");
        cmbStatus.setSelectedItem(t.getStatus());

        StringBuilder sb = new StringBuilder();
        if (!t.hasPrerequisites()) {
            sb.append("No prerequisite dependencies. Ready to work.");
        } else {
            for (int prereqId : t.getPrerequisiteTaskIds()) {
                Optional<Task> pOpt = taskRepository.findById(prereqId);
                if (pOpt.isPresent()) {
                    Task p = pOpt.get();
                    sb.append(String.format("• [#%d] %s (%s, %d%%)\n",
                            p.getTaskId(), p.getTitle(), p.getStatus().getDisplay(), p.getProgress()));
                }
            }
        }
        txtPrerequisites.setText(sb.toString());
    }

    private void saveProgressChanges() {
        if (selectedTask == null) {
            JOptionPane.showMessageDialog(this, "Please select a task from the list.", "No Task Selected", JOptionPane.WARNING_MESSAGE);
            return;
        }

        int newProgress = sliderProgress.getValue();
        TaskStatus newStatus = (TaskStatus) cmbStatus.getSelectedItem();

        try {
            // TaskService validates prerequisites and throws DependencyException if incomplete!
            taskService.updateProgress(selectedTask.getTaskId(), newProgress, newStatus);
            refreshTaskList();
            JOptionPane.showMessageDialog(this,
                    "Task progress updated successfully!\nStatus: " + newStatus + " | Progress: " + newProgress + "%",
                    "Update Confirmed", JOptionPane.INFORMATION_MESSAGE);
        } catch (DependencyException ex) {
            // Unit 5: Catching user-defined custom exception
            JOptionPane.showMessageDialog(this,
                    ex.getMessage(),
                    "Prerequisite Dependency Warning", JOptionPane.ERROR_MESSAGE);
        }
    }

    public void refreshTaskList() {
        if (currentMember == null) return;

        double load = workloadService.calculateEffectiveWorkload(currentMember);
        WorkloadClassification cls = currentMember.getWorkloadClassification();
        lblWorkloadStatus.setText(String.format("My Effective Workload: %.1f%% [%s]", load, cls.getLabel()));
        lblWorkloadStatus.setForeground(cls.getDisplayColor());

        modelMyTasks.setRowCount(0);
        List<Task> tasks = taskRepository.findByAssignee(currentMember.getUserId());
        for (Task t : tasks) {
            modelMyTasks.addRow(new Object[] {
                    t.getTaskId(),
                    t.getTitle(),
                    t.getPriority().getLabel(),
                    t.getComplexity() + "/5",
                    t.getProgress() + "%",
                    t.getStatus().getDisplay(),
                    t.getDeadline()
            });
        }
    }
}
