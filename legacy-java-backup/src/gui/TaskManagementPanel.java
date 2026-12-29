package gui;

import exception.DependencyException;
import exception.InvalidTaskException;
import model.*;
import repository.ProjectRepository;
import repository.TaskRepository;
import repository.UserRepository;
import service.TaskService;
import util.DateUtil;

import javax.swing.*;
import javax.swing.border.EmptyBorder;
import javax.swing.table.DefaultTableModel;
import java.awt.*;
import java.time.LocalDate;
import java.util.List;
import java.util.Optional;
import java.util.Set;

/**
 * Panel for managing project tasks, skill requirements, and prerequisite dependencies.
 * Demonstrates Unit 5 (DependencyException, cycle detection feedback) and Unit 6 (JTable, JDialog, JList).
 */
public class TaskManagementPanel extends JPanel {
    private final ProjectRepository projectRepository;
    private final TaskRepository taskRepository;
    private final TaskService taskService;
    private final UserRepository userRepository;
    private final Runnable onDataChanged;

    private JTable tblTasks;
    private DefaultTableModel modelTasks;
    private DefaultListModel<String> modelPrereqs;
    private JList<String> listPrereqs;
    private Task selectedTask;

    public TaskManagementPanel(ProjectRepository projectRepository, TaskRepository taskRepository,
                               TaskService taskService, UserRepository userRepository,
                               Runnable onDataChanged) {
        this.projectRepository = projectRepository;
        this.taskRepository = taskRepository;
        this.taskService = taskService;
        this.userRepository = userRepository;
        this.onDataChanged = onDataChanged;
        initComponents();
        loadTasks();
    }

    private void initComponents() {
        setLayout(new BorderLayout(12, 12));
        setBackground(UIStyleUtil.COLOR_BG);
        setBorder(new EmptyBorder(12, 12, 12, 12));

        // Top Header
        JPanel pnlHeader = new JPanel(new BorderLayout());
        pnlHeader.setBackground(UIStyleUtil.COLOR_BG);
        JLabel lblTitle = new JLabel("Task Breakdown, Skill Requirements & Dependencies");
        lblTitle.setFont(UIStyleUtil.FONT_TITLE);
        lblTitle.setForeground(UIStyleUtil.COLOR_PRIMARY);

        JPanel pnlTopBtns = new JPanel(new FlowLayout(FlowLayout.RIGHT, 8, 0));
        pnlTopBtns.setBackground(UIStyleUtil.COLOR_BG);
        JButton btnCreateTask = UIStyleUtil.createPrimaryButton("+ Create New Task");
        btnCreateTask.addActionListener(e -> showCreateTaskDialog());
        pnlTopBtns.add(btnCreateTask);

        pnlHeader.add(lblTitle, BorderLayout.WEST);
        pnlHeader.add(pnlTopBtns, BorderLayout.EAST);
        add(pnlHeader, BorderLayout.NORTH);

        // Center Split: Left = Tasks Table, Right = Dependencies & Required Skills Box
        JSplitPane splitPane = new JSplitPane(JSplitPane.HORIZONTAL_SPLIT);
        splitPane.setResizeWeight(0.65);
        splitPane.setContinuousLayout(true);

        // Left: Task Table
        JPanel pnlTableCard = UIStyleUtil.createCardPanel("Project Tasks");
        String[] cols = { "ID", "Title", "Priority", "Complexity", "Hours", "Progress", "Status", "Deadline", "Assignee" };
        modelTasks = new DefaultTableModel(cols, 0) {
            @Override
            public boolean isCellEditable(int r, int c) { return false; }
        };
        tblTasks = new JTable(modelTasks);
        UIStyleUtil.styleTable(tblTasks);

        tblTasks.getSelectionModel().addListSelectionListener(e -> {
            if (!e.getValueIsAdjusting()) {
                int row = tblTasks.getSelectedRow();
                if (row != -1) {
                    int taskId = (int) modelTasks.getValueAt(row, 0);
                    taskRepository.findById(taskId).ifPresent(this::displayTaskDetails);
                }
            }
        });

        pnlTableCard.add(new JScrollPane(tblTasks), BorderLayout.CENTER);
        splitPane.setLeftComponent(pnlTableCard);

        // Right: Prerequisite Dependencies & Skill Requirements Box
        JPanel pnlRightCard = UIStyleUtil.createCardPanel("Task Prerequisites & Dependencies");
        pnlRightCard.setLayout(new BorderLayout(0, 10));

        modelPrereqs = new DefaultListModel<>();
        listPrereqs = new JList<>(modelPrereqs);
        listPrereqs.setFont(UIStyleUtil.FONT_BODY);
        pnlRightCard.add(new JScrollPane(listPrereqs), BorderLayout.CENTER);

        JPanel pnlDepBtns = new JPanel(new GridLayout(2, 1, 0, 6));
        pnlDepBtns.setBackground(Color.WHITE);

        JButton btnAddDep = UIStyleUtil.createPrimaryButton("+ Add Prerequisite");
        JButton btnRemoveDep = UIStyleUtil.createSecondaryButton("- Remove Prerequisite");

        btnAddDep.addActionListener(e -> showAddPrerequisiteDialog());
        btnRemoveDep.addActionListener(e -> removeSelectedPrerequisite());

        pnlDepBtns.add(btnAddDep);
        pnlDepBtns.add(btnRemoveDep);
        pnlRightCard.add(pnlDepBtns, BorderLayout.SOUTH);

        splitPane.setRightComponent(pnlRightCard);
        add(splitPane, BorderLayout.CENTER);
    }

    public void loadTasks() {
        modelTasks.setRowCount(0);
        List<Task> tasks = taskRepository.findAll();
        for (Task t : tasks) {
            modelTasks.addRow(new Object[] {
                    t.getTaskId(),
                    t.getTitle(),
                    t.getPriority().getLabel(),
                    t.getComplexity() + "/5",
                    t.getEstimatedHours() + "h",
                    t.getProgress() + "%",
                    t.getStatus().getDisplay(),
                    t.getDeadline(),
                    t.getAssignedUserName()
            });
        }
        if (!tasks.isEmpty() && selectedTask == null) {
            tblTasks.setRowSelectionInterval(0, 0);
            displayTaskDetails(tasks.get(0));
        }
    }

    private void displayTaskDetails(Task task) {
        this.selectedTask = task;
        modelPrereqs.clear();

        if (task.getPrerequisiteTaskIds().isEmpty()) {
            modelPrereqs.addElement("No prerequisite dependencies.");
        } else {
            for (int prereqId : task.getPrerequisiteTaskIds()) {
                Optional<Task> pOpt = taskRepository.findById(prereqId);
                if (pOpt.isPresent()) {
                    Task p = pOpt.get();
                    modelPrereqs.addElement(String.format("#%d: %s [%s]",
                            p.getTaskId(), p.getTitle(), p.getStatus().getDisplay()));
                }
            }
        }
    }

    private void showAddPrerequisiteDialog() {
        if (selectedTask == null) {
            JOptionPane.showMessageDialog(this, "Please select a task from the table first.", "Warning", JOptionPane.WARNING_MESSAGE);
            return;
        }

        List<Task> allTasks = taskRepository.findAll();
        DefaultComboBoxModel<Task> comboModel = new DefaultComboBoxModel<>();
        for (Task t : allTasks) {
            if (t.getTaskId() != selectedTask.getTaskId() && !selectedTask.getPrerequisiteTaskIds().contains(t.getTaskId())) {
                comboModel.addElement(t);
            }
        }

        if (comboModel.getSize() == 0) {
            JOptionPane.showMessageDialog(this, "No eligible tasks available to add as a prerequisite.", "Information", JOptionPane.INFORMATION_MESSAGE);
            return;
        }

        JComboBox<Task> cmbTasks = new JComboBox<>(comboModel);
        int result = JOptionPane.showConfirmDialog(this, cmbTasks, "Select Prerequisite Task for #" + selectedTask.getTaskId(), JOptionPane.OK_CANCEL_OPTION);
        if (result == JOptionPane.OK_OPTION) {
            Task prereq = (Task) cmbTasks.getSelectedItem();
            if (prereq != null) {
                try {
                    // TaskService enforces cycle detection and throws DependencyException if cycle exists!
                    taskService.addDependency(selectedTask.getTaskId(), prereq.getTaskId());
                    displayTaskDetails(selectedTask);
                    if (onDataChanged != null) onDataChanged.run();
                    JOptionPane.showMessageDialog(this, "Prerequisite added successfully!", "Dependency Updated", JOptionPane.INFORMATION_MESSAGE);
                } catch (DependencyException ex) {
                    JOptionPane.showMessageDialog(this, ex.getMessage(), "Cyclic Dependency Detected", JOptionPane.ERROR_MESSAGE);
                }
            }
        }
    }

    private void removeSelectedPrerequisite() {
        if (selectedTask == null || listPrereqs.getSelectedIndex() == -1) {
            JOptionPane.showMessageDialog(this, "Please select a prerequisite from the list to remove.", "Warning", JOptionPane.WARNING_MESSAGE);
            return;
        }

        String selectedItem = listPrereqs.getSelectedValue();
        if (selectedItem.startsWith("#")) {
            int hashIdx = selectedItem.indexOf("#");
            int colonIdx = selectedItem.indexOf(":");
            int prereqId = Integer.parseInt(selectedItem.substring(hashIdx + 1, colonIdx).trim());
            taskService.removeDependency(selectedTask.getTaskId(), prereqId);
            displayTaskDetails(selectedTask);
            if (onDataChanged != null) onDataChanged.run();
            JOptionPane.showMessageDialog(this, "Prerequisite removed.", "Success", JOptionPane.INFORMATION_MESSAGE);
        }
    }

    private void showCreateTaskDialog() {
        JDialog dialog = new JDialog((Frame) SwingUtilities.getWindowAncestor(this), "Create New Task", true);
        dialog.setLayout(new BorderLayout(10, 10));
        dialog.setSize(480, 480);
        dialog.setLocationRelativeTo(this);

        JPanel form = new JPanel(new GridLayout(8, 2, 6, 8));
        form.setBorder(new EmptyBorder(14, 14, 14, 14));

        JTextField txtTitle = new JTextField();
        JTextArea txtDesc = new JTextArea(2, 20);
        txtDesc.setBorder(BorderFactory.createLineBorder(UIStyleUtil.COLOR_BORDER, 1));
        JComboBox<TaskPriority> cmbPriority = new JComboBox<>(TaskPriority.values());
        cmbPriority.setSelectedItem(TaskPriority.MEDIUM);

        JComboBox<Integer> cmbComplexity = new JComboBox<>(new Integer[] { 1, 2, 3, 4, 5 });
        cmbComplexity.setSelectedItem(3);

        JTextField txtHours = new JTextField("20");
        JTextField txtDeadline = new JTextField(LocalDate.now().plusDays(10).toString());

        JComboBox<String> cmbSkill = new JComboBox<>(new String[] {
                "Java", "MySQL", "UI/UX", "Python", "ML", "Cloud", "Testing", "Documentation"
        });
        JComboBox<Integer> cmbSkillLvl = new JComboBox<>(new Integer[] { 1, 2, 3, 4, 5 });
        cmbSkillLvl.setSelectedItem(3);

        form.add(new JLabel("Task Title:"));
        form.add(txtTitle);
        form.add(new JLabel("Priority:"));
        form.add(cmbPriority);
        form.add(new JLabel("Complexity (1-5):"));
        form.add(cmbComplexity);
        form.add(new JLabel("Est. Hours:"));
        form.add(txtHours);
        form.add(new JLabel("Deadline (yyyy-MM-dd):"));
        form.add(txtDeadline);
        form.add(new JLabel("Primary Skill Required:"));
        form.add(cmbSkill);
        form.add(new JLabel("Required Skill Level:"));
        form.add(cmbSkillLvl);
        form.add(new JLabel("Description:"));
        form.add(new JScrollPane(txtDesc));

        JPanel pnlBtns = new JPanel(new FlowLayout(FlowLayout.RIGHT));
        JButton btnSave = UIStyleUtil.createPrimaryButton("Create Task");
        JButton btnCancel = UIStyleUtil.createSecondaryButton("Cancel");

        btnSave.addActionListener(e -> {
            String title = txtTitle.getText().trim();
            String desc = txtDesc.getText().trim();
            TaskPriority prio = (TaskPriority) cmbPriority.getSelectedItem();
            int comp = (Integer) cmbComplexity.getSelectedItem();
            int hours;
            try {
                hours = Integer.parseInt(txtHours.getText().trim());
            } catch (NumberFormatException ex) {
                hours = 15;
            }
            LocalDate dl = DateUtil.parseDate(txtDeadline.getText().trim());

            Task t = new Task(0, 1, title, desc, prio, comp, hours, dl);

            String skillName = (String) cmbSkill.getSelectedItem();
            int reqLvl = (Integer) cmbSkillLvl.getSelectedItem();
            t.addRequiredSkill(new Skill(0, skillName, reqLvl));

            try {
                // TaskService validates inputs and throws InvalidTaskException (Unit 5)
                taskService.createTask(t);
                loadTasks();
                if (onDataChanged != null) onDataChanged.run();
                dialog.dispose();
                JOptionPane.showMessageDialog(this, "Task created successfully!", "Success", JOptionPane.INFORMATION_MESSAGE);
            } catch (InvalidTaskException ex) {
                JOptionPane.showMessageDialog(dialog, ex.getMessage(), "Task Validation Error", JOptionPane.ERROR_MESSAGE);
            }
        });

        btnCancel.addActionListener(e -> dialog.dispose());
        pnlBtns.add(btnCancel);
        pnlBtns.add(btnSave);

        dialog.add(form, BorderLayout.CENTER);
        dialog.add(pnlBtns, BorderLayout.SOUTH);
        dialog.setVisible(true);
    }
}
