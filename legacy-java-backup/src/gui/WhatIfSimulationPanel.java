package gui;

import model.Task;
import model.TaskPriority;
import model.TeamMember;
import repository.ProjectRepository;
import repository.TaskRepository;
import repository.UserRepository;
import service.WhatIfSimulator;

import javax.swing.*;
import javax.swing.border.EmptyBorder;
import java.awt.*;
import java.time.LocalDate;
import java.util.List;

/**
 * Interactive What-If Project Simulation Studio.
 * Executes scenario stress-testing on deep-cloned simulation states without side-effects.
 * Demonstrates Unit 1 (Object cloning), Unit 2 (Control structures), and Unit 6 (Swing layouts, dialogs).
 */
public class WhatIfSimulationPanel extends JPanel {
    private final WhatIfSimulator simulator;
    private final ProjectRepository projectRepository;
    private final TaskRepository taskRepository;
    private final UserRepository userRepository;
    private final Runnable onDataChanged;

    private JComboBox<String> cmbScenario;
    private JPanel pnlScenarioParams;
    private CardLayout cardLayoutParams;

    // Param components
    private JComboBox<TeamMember> cmbMembers;
    private JComboBox<Task> cmbTasks;
    private JSpinner spinDelayDays;
    private JSpinner spinMoveDays;
    private JTextField txtNewTaskTitle;
    private JComboBox<TaskPriority> cmbNewTaskPrio;

    // Results components
    private JTextArea txtAffectedTasks;
    private JTextArea txtWorkloadImpacts;
    private JTextArea txtNewRisks;
    private JTextArea txtCascadeDependencies;
    private JTextArea txtSuggestedReallocations;

    private JButton btnApplyToLive;
    private WhatIfSimulator.SimulationResult currentSimulationResult;

    public WhatIfSimulationPanel(WhatIfSimulator simulator, ProjectRepository projectRepository,
                                TaskRepository taskRepository, UserRepository userRepository,
                                Runnable onDataChanged) {
        this.simulator = simulator;
        this.projectRepository = projectRepository;
        this.taskRepository = taskRepository;
        this.userRepository = userRepository;
        this.onDataChanged = onDataChanged;
        initComponents();
        loadScenarioInputs();
    }

    private void initComponents() {
        setLayout(new BorderLayout(12, 12));
        setBackground(UIStyleUtil.COLOR_BG);
        setBorder(new EmptyBorder(12, 12, 12, 12));

        // Top Header
        JPanel pnlHeader = new JPanel(new BorderLayout());
        pnlHeader.setBackground(UIStyleUtil.COLOR_BG);
        JLabel lblTitle = new JLabel("What-If Project Scenario Simulation Studio");
        lblTitle.setFont(UIStyleUtil.FONT_TITLE);
        lblTitle.setForeground(UIStyleUtil.COLOR_PRIMARY);

        JLabel lblNotice = new JLabel("Isolated Sandbox: Real project data remains untouched unless explicitly applied.");
        lblNotice.setFont(UIStyleUtil.FONT_SMALL);
        lblNotice.setForeground(UIStyleUtil.COLOR_TEXT_MUTED);

        pnlHeader.add(lblTitle, BorderLayout.NORTH);
        pnlHeader.add(lblNotice, BorderLayout.SOUTH);
        add(pnlHeader, BorderLayout.NORTH);

        // Scenario Configuration Toolbar
        JPanel pnlConfigCard = UIStyleUtil.createCardPanel("Select & Configure Simulation Scenario");
        pnlConfigCard.setLayout(new BorderLayout(10, 8));

        JPanel pnlScenarioSelect = new JPanel(new FlowLayout(FlowLayout.LEFT, 10, 4));
        pnlScenarioSelect.setBackground(Color.WHITE);
        pnlScenarioSelect.add(new JLabel("Simulation Scenario:"));

        cmbScenario = new JComboBox<>(new String[] {
                "Member Becomes Unavailable",
                "Task Delayed by X Days (Cascade Effect)",
                "Add New High-Priority Task",
                "Project Deadline Moved Earlier"
        });
        cmbScenario.addActionListener(e -> switchScenarioCard());
        pnlScenarioSelect.add(cmbScenario);

        // Dynamic Parameter Cards
        cardLayoutParams = new CardLayout();
        pnlScenarioParams = new JPanel(cardLayoutParams);
        pnlScenarioParams.setBackground(Color.WHITE);

        // 1. Member Unavailable card
        JPanel pnlParamMember = new JPanel(new FlowLayout(FlowLayout.LEFT, 10, 0));
        pnlParamMember.setBackground(Color.WHITE);
        pnlParamMember.add(new JLabel("Select Member on Leave:"));
        cmbMembers = new JComboBox<>();
        pnlParamMember.add(cmbMembers);
        pnlScenarioParams.add(pnlParamMember, "Member Becomes Unavailable");

        // 2. Task Delay card
        JPanel pnlParamDelay = new JPanel(new FlowLayout(FlowLayout.LEFT, 10, 0));
        pnlParamDelay.setBackground(Color.WHITE);
        pnlParamDelay.add(new JLabel("Select Delayed Task:"));
        cmbTasks = new JComboBox<>();
        pnlParamDelay.add(cmbTasks);
        pnlParamDelay.add(new JLabel("Delay Days:"));
        spinDelayDays = new JSpinner(new SpinnerNumberModel(5, 1, 30, 1));
        pnlParamDelay.add(spinDelayDays);
        pnlScenarioParams.add(pnlParamDelay, "Task Delayed by X Days (Cascade Effect)");

        // 3. New Task card
        JPanel pnlParamNewTask = new JPanel(new FlowLayout(FlowLayout.LEFT, 10, 0));
        pnlParamNewTask.setBackground(Color.WHITE);
        pnlParamNewTask.add(new JLabel("New Task Title:"));
        txtNewTaskTitle = new JTextField("Emergency Security Audit", 16);
        pnlParamNewTask.add(txtNewTaskTitle);
        pnlParamNewTask.add(new JLabel("Priority:"));
        cmbNewTaskPrio = new JComboBox<>(TaskPriority.values());
        cmbNewTaskPrio.setSelectedItem(TaskPriority.HIGH);
        pnlParamNewTask.add(cmbNewTaskPrio);
        pnlScenarioParams.add(pnlParamNewTask, "Add New High-Priority Task");

        // 4. Move Project Deadline Earlier card
        JPanel pnlParamDeadline = new JPanel(new FlowLayout(FlowLayout.LEFT, 10, 0));
        pnlParamDeadline.setBackground(Color.WHITE);
        pnlParamDeadline.add(new JLabel("Days Earlier:"));
        spinMoveDays = new JSpinner(new SpinnerNumberModel(7, 1, 45, 1));
        pnlParamDeadline.add(spinMoveDays);
        pnlScenarioParams.add(pnlParamDeadline, "Project Deadline Moved Earlier");

        JPanel pnlRun = new JPanel(new FlowLayout(FlowLayout.RIGHT, 10, 4));
        pnlRun.setBackground(Color.WHITE);
        JButton btnRunSim = UIStyleUtil.createPrimaryButton("Run Simulation");
        btnRunSim.addActionListener(e -> runCurrentSimulation());
        pnlRun.add(btnRunSim);

        pnlConfigCard.add(pnlScenarioSelect, BorderLayout.WEST);
        pnlConfigCard.add(pnlScenarioParams, BorderLayout.CENTER);
        pnlConfigCard.add(pnlRun, BorderLayout.EAST);

        // Center: Simulation Impact Results (4 Grids)
        JPanel pnlResultsGrid = new JPanel(new GridLayout(2, 2, 10, 10));
        pnlResultsGrid.setBackground(UIStyleUtil.COLOR_BG);

        // 1. Affected Tasks
        JPanel pnlAffCard = UIStyleUtil.createCardPanel("Directly Affected Tasks");
        txtAffectedTasks = createResultArea();
        pnlAffCard.add(new JScrollPane(txtAffectedTasks), BorderLayout.CENTER);

        // 2. Workload Changes
        JPanel pnlWorkCard = UIStyleUtil.createCardPanel("Team Workload Shifts");
        txtWorkloadImpacts = createResultArea();
        pnlWorkCard.add(new JScrollPane(txtWorkloadImpacts), BorderLayout.CENTER);

        // 3. New Risks & Dependency Impacts
        JPanel pnlRiskCard = UIStyleUtil.createCardPanel("New Risks & Cascade Delays");
        txtNewRisks = createResultArea();
        pnlRiskCard.add(new JScrollPane(txtNewRisks), BorderLayout.CENTER);

        // 4. Suggested Reallocations
        JPanel pnlReallocCard = UIStyleUtil.createCardPanel("Adaptive Reallocation Recommendations");
        txtSuggestedReallocations = createResultArea();
        pnlReallocCard.add(new JScrollPane(txtSuggestedReallocations), BorderLayout.CENTER);

        pnlResultsGrid.add(pnlAffCard);
        pnlResultsGrid.add(pnlWorkCard);
        pnlResultsGrid.add(pnlRiskCard);
        pnlResultsGrid.add(pnlReallocCard);

        // Bottom Actions Bar
        JPanel pnlBottomBar = new JPanel(new FlowLayout(FlowLayout.RIGHT, 12, 8));
        pnlBottomBar.setBackground(Color.WHITE);
        pnlBottomBar.setBorder(BorderFactory.createLineBorder(UIStyleUtil.COLOR_BORDER, 1));

        btnApplyToLive = UIStyleUtil.createPrimaryButton("Apply Changes to Live Project");
        btnApplyToLive.setEnabled(false);
        btnApplyToLive.addActionListener(e -> applySimulationToLiveProject());

        JButton btnResetSim = UIStyleUtil.createSecondaryButton("Discard Simulation");
        btnResetSim.addActionListener(e -> resetSimulationViews());

        pnlBottomBar.add(new JLabel("Commit Decision:"));
        pnlBottomBar.add(btnResetSim);
        pnlBottomBar.add(btnApplyToLive);

        JPanel pnlCenterWrap = new JPanel(new BorderLayout(0, 10));
        pnlCenterWrap.setBackground(UIStyleUtil.COLOR_BG);
        pnlCenterWrap.add(pnlConfigCard, BorderLayout.NORTH);
        pnlCenterWrap.add(pnlResultsGrid, BorderLayout.CENTER);
        pnlCenterWrap.add(pnlBottomBar, BorderLayout.SOUTH);

        add(pnlCenterWrap, BorderLayout.CENTER);
    }

    private JTextArea createResultArea() {
        JTextArea area = new JTextArea();
        area.setEditable(false);
        area.setFont(UIStyleUtil.FONT_BODY);
        area.setBackground(new Color(248, 249, 250));
        area.setMargin(new Insets(8, 8, 8, 8));
        area.setText("Awaiting simulation run...");
        return area;
    }

    private void switchScenarioCard() {
        String selected = (String) cmbScenario.getSelectedItem();
        cardLayoutParams.show(pnlScenarioParams, selected);
    }

    public void loadScenarioInputs() {
        cmbMembers.removeAllItems();
        for (TeamMember m : userRepository.findAllTeamMembers()) {
            cmbMembers.addItem(m);
        }

        cmbTasks.removeAllItems();
        for (Task t : taskRepository.findAll()) {
            if (!t.isCompleted()) {
                cmbTasks.addItem(t);
            }
        }
    }

    private void runCurrentSimulation() {
        String scenario = (String) cmbScenario.getSelectedItem();
        if (scenario == null) return;

        if (scenario.equals("Member Becomes Unavailable")) {
            TeamMember m = (TeamMember) cmbMembers.getSelectedItem();
            if (m == null) return;
            currentSimulationResult = simulator.simulateMemberUnavailable(1, m.getUserId());
        } else if (scenario.equals("Task Delayed by X Days (Cascade Effect)")) {
            Task t = (Task) cmbTasks.getSelectedItem();
            if (t == null) return;
            int days = (Integer) spinDelayDays.getValue();
            currentSimulationResult = simulator.simulateTaskDelay(1, t.getTaskId(), days);
        } else if (scenario.equals("Add New High-Priority Task")) {
            String title = txtNewTaskTitle.getText().trim();
            TaskPriority p = (TaskPriority) cmbNewTaskPrio.getSelectedItem();
            Task newTask = new Task(99, 1, title, "Simulated injected deliverable", p, 4, 30, LocalDate.now().plusDays(10));
            currentSimulationResult = simulator.simulateNewTask(1, newTask);
        } else if (scenario.equals("Project Deadline Moved Earlier")) {
            int earlierDays = (Integer) spinMoveDays.getValue();
            currentSimulationResult = simulator.simulateProjectDeadlineMoved(1, earlierDays);
        }

        displaySimulationResult(currentSimulationResult);
        btnApplyToLive.setEnabled(true);
    }

    private void displaySimulationResult(WhatIfSimulator.SimulationResult res) {
        if (res == null) return;

        // 1. Affected Tasks
        if (res.getAffectedTasks().isEmpty()) {
            txtAffectedTasks.setText("No tasks directly impacted by this simulation.");
        } else {
            txtAffectedTasks.setText(String.join("\n\n", res.getAffectedTasks()));
        }

        // 2. Workload Changes
        if (res.getWorkloadChanges().isEmpty()) {
            txtWorkloadImpacts.setText("No significant workload deviations detected.");
        } else {
            StringBuilder sb = new StringBuilder();
            res.getWorkloadChanges().forEach((name, detail) -> sb.append(name).append(":\n  ").append(detail).append("\n\n"));
            txtWorkloadImpacts.setText(sb.toString());
        }

        // 3. New Risks & Cascades
        StringBuilder sbRisk = new StringBuilder();
        if (!res.getNewRisks().isEmpty()) {
            sbRisk.append("NEW RISKS:\n");
            res.getNewRisks().forEach(r -> sbRisk.append("⚠ ").append(r).append("\n"));
        }
        if (!res.getDependencyImpacts().isEmpty()) {
            sbRisk.append("\nCASCADE DEPENDENCY DELAYS:\n");
            res.getDependencyImpacts().forEach(d -> sbRisk.append("➔ ").append(d).append("\n"));
        }
        if (sbRisk.length() == 0) {
            sbRisk.append("Zero new critical deadline risks or downstream delays identified.");
        }
        txtNewRisks.setText(sbRisk.toString());

        // 4. Suggested Reallocations
        if (res.getSuggestedReallocations().isEmpty()) {
            txtSuggestedReallocations.setText("No reallocations recommended for this scenario.");
        } else {
            StringBuilder sbRealloc = new StringBuilder();
            for (var rec : res.getSuggestedReallocations()) {
                sbRealloc.append("Task #").append(rec.getTask().getTaskId()).append(" ('")
                         .append(rec.getTask().getTitle()).append("'):\n")
                         .append("  ➜ Recommended Assignee: ").append(rec.getRecommendedMember().getFullName())
                         .append(" (Fit Score: ").append(String.format("%.1f", rec.getOverallScore())).append(")\n\n");
            }
            txtSuggestedReallocations.setText(sbRealloc.toString());
        }
    }

    private void applySimulationToLiveProject() {
        if (currentSimulationResult == null) return;

        int confirm = JOptionPane.showConfirmDialog(this,
                "Are you sure you want to permanently commit these simulation changes to the live project?\n" +
                "This will update task deadlines, team availability, or assignments in the system database.",
                "Confirm Live Application", JOptionPane.YES_NO_OPTION, JOptionPane.WARNING_MESSAGE);

        if (confirm == JOptionPane.YES_OPTION) {
            simulator.applySimulationToLive(currentSimulationResult);
            if (onDataChanged != null) onDataChanged.run();
            JOptionPane.showMessageDialog(this, "Simulation changes successfully applied to live project!", "Live State Updated", JOptionPane.INFORMATION_MESSAGE);
            btnApplyToLive.setEnabled(false);
        }
    }

    private void resetSimulationViews() {
        txtAffectedTasks.setText("Simulation discarded.");
        txtWorkloadImpacts.setText("Simulation discarded.");
        txtNewRisks.setText("Simulation discarded.");
        txtSuggestedReallocations.setText("Simulation discarded.");
        currentSimulationResult = null;
        btnApplyToLive.setEnabled(false);
    }
}
