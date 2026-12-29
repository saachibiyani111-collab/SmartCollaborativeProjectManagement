package gui;

import model.*;
import repository.*;
import service.*;
import threads.*;

import javax.swing.*;
import javax.swing.border.EmptyBorder;
import java.awt.*;
import java.awt.event.WindowAdapter;
import java.awt.event.WindowEvent;

/**
 * Main application window coordinating navigation, role-based screen rendering,
 * and background monitor thread lifecycles.
 * Demonstrates Unit 3 (Polymorphism across User roles), Unit 5 (Multithreading coordination),
 * and Unit 6 (JFrame, CardLayout, JTabbedPane, JMenuBar, Status Bar).
 */
public class MainFrame extends JFrame {
    // Repositories
    private final DatabaseConnection dbConn;
    private final UserRepository userRepository;
    private final TeamMemberRepository memberRepository;
    private final TaskRepository taskRepository;
    private final ProjectRepository projectRepository;
    private final CollaborationRepository collaborationRepository;
    private final NotificationRepository notificationRepository;

    // Services
    private final WorkloadService workloadService;
    private final RiskDetectionService riskService;
    private final SkillGapService skillGapService;
    private final CollaborationService collaborationService;
    private final SmartTaskAllocator taskAllocator;
    private final WhatIfSimulator simulator;
    private final TaskService taskService;
    private final ProjectService projectService;
    private final NotificationService notificationService;
    private final ReportService reportService;

    // Background Threads
    private DeadlineMonitor deadlineMonitor;
    private threads.ProgressMonitor progressMonitor;
    private NotificationMonitor notificationMonitor;

    // UI Structure
    private final CardLayout cardLayoutMain = new CardLayout();
    private final JPanel pnlMainRoot = new JPanel(cardLayoutMain);
    private LoginPanel loginPanel;
    private JPanel pnlAppContainer;
    private JTabbedPane tabbedPane;
    private JLabel lblStatusUser;
    private JLabel lblStatusProject;
    private JLabel lblStatusDb;
    private JLabel lblStatusThreads;

    // Panels
    private AdminDashboardPanel adminPanel;
    private ManagerDashboardPanel managerDashPanel;
    private MemberDashboardPanel memberDashPanel;
    private ProjectManagementPanel projectPanel;
    private TeamManagementPanel teamPanel;
    private TaskManagementPanel taskPanel;
    private SmartAllocationPanel allocationPanel;
    private WorkloadPanel workloadPanel;
    private RiskMonitorPanel riskPanel;
    private SkillGapPanel skillGapPanel;
    private WhatIfSimulationPanel whatIfPanel;
    private ReportsPanel reportsPanel;
    private NotificationPanel notificationPanel;

    private User currentUser;

    public MainFrame() {
        super("Smart Collaborative Project Management and Task Allocation System");

        // 1. Initialize Persistence Layer
        this.dbConn = DatabaseConnection.getInstance();
        this.userRepository = new UserRepository();
        this.memberRepository = new TeamMemberRepository(userRepository);
        this.taskRepository = new TaskRepository();
        this.projectRepository = new ProjectRepository();
        this.collaborationRepository = new CollaborationRepository();
        this.notificationRepository = new NotificationRepository();

        // 2. Initialize Service Layer
        this.workloadService = new WorkloadService(taskRepository);
        this.riskService = new RiskDetectionService(taskRepository);
        this.skillGapService = new SkillGapService(projectRepository, taskRepository, userRepository);
        this.collaborationService = new CollaborationService(collaborationRepository, taskRepository);
        this.taskAllocator = new SmartTaskAllocator(userRepository, taskRepository, workloadService, collaborationService);
        this.simulator = new WhatIfSimulator(projectRepository, taskRepository, userRepository, workloadService, riskService, taskAllocator);
        this.taskService = new TaskService(taskRepository, userRepository, memberRepository, workloadService);
        this.projectService = new ProjectService(projectRepository);
        this.notificationService = new NotificationService(notificationRepository);
        this.reportService = new ReportService(projectRepository, taskRepository, userRepository, workloadService, riskService, skillGapService);

        // 3. Initialize GUI Components
        initComponents();
        setupMenuBar();

        // 4. Start Safe Background Threads (Unit 5)
        startBackgroundMonitors();

        // Window closing listener for graceful thread shutdown
        setDefaultCloseOperation(JFrame.EXIT_ON_CLOSE);
        addWindowListener(new WindowAdapter() {
            @Override
            public void windowClosing(WindowEvent e) {
                stopBackgroundMonitors();
                dbConn.closeConnection();
            }
        });

        setSize(1200, 800);
        setMinimumSize(new Dimension(1000, 680));
        setLocationRelativeTo(null);
    }

    private void initComponents() {
        setLayout(new BorderLayout());

        loginPanel = new LoginPanel(userRepository, this::onLoginSuccess);
        pnlMainRoot.add(loginPanel, "LOGIN");

        pnlAppContainer = new JPanel(new BorderLayout());
        pnlMainRoot.add(pnlAppContainer, "APP");

        add(pnlMainRoot, BorderLayout.CENTER);

        // Status Bar at the Bottom
        JPanel statusBar = new JPanel(new GridLayout(1, 4, 10, 0));
        statusBar.setBackground(new Color(235, 240, 245));
        statusBar.setBorder(BorderFactory.createCompoundBorder(
                BorderFactory.createMatteBorder(1, 0, 0, 0, UIStyleUtil.COLOR_BORDER),
                new EmptyBorder(4, 12, 4, 12)
        ));

        lblStatusUser = new JLabel("User: Not Signed In");
        lblStatusProject = new JLabel("Project: Smart Campus Management");
        lblStatusDb = new JLabel("DB: " + (dbConn.isConnected() ? "MySQL Connected" : "Memory Storage (Offline)"));
        lblStatusThreads = new JLabel("Monitors: Active");

        lblStatusUser.setFont(UIStyleUtil.FONT_SMALL);
        lblStatusProject.setFont(UIStyleUtil.FONT_SMALL);
        lblStatusDb.setFont(UIStyleUtil.FONT_SMALL);
        lblStatusThreads.setFont(UIStyleUtil.FONT_SMALL);

        statusBar.add(lblStatusUser);
        statusBar.add(lblStatusProject);
        statusBar.add(lblStatusDb);
        statusBar.add(lblStatusThreads);

        add(statusBar, BorderLayout.SOUTH);
        cardLayoutMain.show(pnlMainRoot, "LOGIN");
    }

    private void setupMenuBar() {
        JMenuBar menuBar = new JMenuBar();

        JMenu menuFile = new JMenu("File");
        JMenuItem miLogout = new JMenuItem("Logout");
        JMenuItem miExit = new JMenuItem("Exit");
        miLogout.addActionListener(e -> logout());
        miExit.addActionListener(e -> {
            stopBackgroundMonitors();
            dbConn.closeConnection();
            System.exit(0);
        });
        menuFile.add(miLogout);
        menuFile.addSeparator();
        menuFile.add(miExit);

        JMenu menuHelp = new JMenu("Help");
        JMenuItem miOOP = new JMenuItem("Java OOP Syllabus Coverage");
        JMenuItem miInnovation = new JMenuItem("Technical Innovation Details");

        miOOP.addActionListener(e -> showOOPDialog());
        miInnovation.addActionListener(e -> showInnovationDialog());

        menuHelp.add(miOOP);
        menuHelp.add(miInnovation);

        menuBar.add(menuFile);
        menuBar.add(menuHelp);
        setJMenuBar(menuBar);
    }

    private void onLoginSuccess(User user) {
        this.currentUser = user;
        lblStatusUser.setText("User: " + user.getFullName() + " (" + user.getRole().getDisplayName() + ")");
        buildAppViewForRole(user);
        cardLayoutMain.show(pnlMainRoot, "APP");

        // Start user notification monitor
        if (notificationMonitor != null) {
            notificationMonitor.stop();
        }
        notificationMonitor = new NotificationMonitor(notificationService, user.getUserId(), list -> {
            // Background thread update hook
        });
        notificationMonitor.start();
    }

    private void buildAppViewForRole(User user) {
        pnlAppContainer.removeAll();

        // Top Navigation Banner
        JPanel pnlTop = new JPanel(new BorderLayout());
        pnlTop.setBackground(UIStyleUtil.COLOR_PRIMARY);
        pnlTop.setBorder(new EmptyBorder(10, 16, 10, 16));

        JLabel lblTitle = new JLabel("Smart Collaborative Project Management System");
        lblTitle.setFont(UIStyleUtil.FONT_TITLE);
        lblTitle.setForeground(Color.WHITE);

        JPanel pnlUserRight = new JPanel(new FlowLayout(FlowLayout.RIGHT, 10, 0));
        pnlUserRight.setBackground(UIStyleUtil.COLOR_PRIMARY);

        JLabel lblName = new JLabel(user.getIdentityInfo());
        lblName.setFont(UIStyleUtil.FONT_BOLD);
        lblName.setForeground(Color.WHITE);

        JButton btnLogout = new JButton("Logout");
        btnLogout.setFont(UIStyleUtil.FONT_SMALL);
        btnLogout.setBackground(UIStyleUtil.COLOR_PRIMARY_DARK);
        btnLogout.setForeground(Color.WHITE);
        btnLogout.setFocusPainted(false);
        btnLogout.addActionListener(e -> logout());

        pnlUserRight.add(lblName);
        pnlUserRight.add(btnLogout);

        pnlTop.add(lblTitle, BorderLayout.WEST);
        pnlTop.add(pnlUserRight, BorderLayout.EAST);
        pnlAppContainer.add(pnlTop, BorderLayout.NORTH);

        // Build Role-Specific Tabs (Runtime Polymorphism - Unit 3)
        tabbedPane = new JTabbedPane();
        tabbedPane.setFont(UIStyleUtil.FONT_BOLD);

        Runnable refreshAll = this::refreshAllTabs;

        adminPanel = new AdminDashboardPanel(userRepository, taskAllocator, refreshAll);
        managerDashPanel = new ManagerDashboardPanel(projectRepository, taskRepository, riskService, skillGapService, this::navigateToTab);
        memberDashPanel = new MemberDashboardPanel(taskRepository, taskService, workloadService);
        projectPanel = new ProjectManagementPanel(projectRepository, projectService, refreshAll);
        teamPanel = new TeamManagementPanel(userRepository, memberRepository, workloadService, refreshAll);
        taskPanel = new TaskManagementPanel(projectRepository, taskRepository, taskService, userRepository, refreshAll);
        allocationPanel = new SmartAllocationPanel(taskRepository, userRepository, taskAllocator, taskService, refreshAll);
        workloadPanel = new WorkloadPanel(userRepository, taskRepository, workloadService);
        riskPanel = new RiskMonitorPanel(projectRepository, riskService, this::navigateToTab);
        skillGapPanel = new SkillGapPanel(skillGapService);
        whatIfPanel = new WhatIfSimulationPanel(simulator, projectRepository, taskRepository, userRepository, refreshAll);
        reportsPanel = new ReportsPanel(reportService, projectRepository);
        notificationPanel = new NotificationPanel(notificationService);

        notificationPanel.setUser(user);

        if (user.getRole() == UserRole.ADMIN) {
            tabbedPane.addTab("Admin Dashboard", adminPanel);
            tabbedPane.addTab("Projects", projectPanel);
            tabbedPane.addTab("Team & Skills", teamPanel);
            tabbedPane.addTab("Reports", reportsPanel);
            tabbedPane.addTab("Notifications", notificationPanel);
        } else if (user.getRole() == UserRole.PROJECT_MANAGER) {
            tabbedPane.addTab("Overview", managerDashPanel);
            tabbedPane.addTab("Projects", projectPanel);
            tabbedPane.addTab("Team & Skills", teamPanel);
            tabbedPane.addTab("Tasks", taskPanel);
            tabbedPane.addTab("Smart Allocation", allocationPanel);
            tabbedPane.addTab("Workload", workloadPanel);
            tabbedPane.addTab("Risk Monitor", riskPanel);
            tabbedPane.addTab("Skill Gap", skillGapPanel);
            tabbedPane.addTab("What-If Simulation", whatIfPanel);
            tabbedPane.addTab("Reports", reportsPanel);
            tabbedPane.addTab("Notifications", notificationPanel);
        } else {
            // Team Member
            if (user instanceof TeamMember) {
                memberDashPanel.setMember((TeamMember) user);
            }
            tabbedPane.addTab("My Deliverables", memberDashPanel);
            tabbedPane.addTab("Team Workload", workloadPanel);
            tabbedPane.addTab("Notifications", notificationPanel);
        }

        pnlAppContainer.add(tabbedPane, BorderLayout.CENTER);
        pnlAppContainer.revalidate();
        pnlAppContainer.repaint();
    }

    public void navigateToTab(String tabName) {
        if (tabbedPane == null) return;
        for (int i = 0; i < tabbedPane.getTabCount(); i++) {
            if (tabbedPane.getTitleAt(i).equalsIgnoreCase(tabName)) {
                tabbedPane.setSelectedIndex(i);
                break;
            }
        }
    }

    private void refreshAllTabs() {
        if (managerDashPanel != null) managerDashPanel.refreshMetrics();
        if (taskPanel != null) taskPanel.loadTasks();
        if (teamPanel != null) teamPanel.loadMembers();
        if (allocationPanel != null) allocationPanel.loadTasks();
        if (workloadPanel != null) workloadPanel.loadWorkloadData();
        if (riskPanel != null) riskPanel.loadRiskData();
        if (skillGapPanel != null) skillGapPanel.loadSkillGaps();
        if (reportsPanel != null) reportsPanel.loadReport();
        if (memberDashPanel != null) memberDashPanel.refreshTaskList();
        if (whatIfPanel != null) whatIfPanel.loadScenarioInputs();
    }

    private void logout() {
        if (notificationMonitor != null) {
            notificationMonitor.stop();
        }
        this.currentUser = null;
        lblStatusUser.setText("User: Not Signed In");
        cardLayoutMain.show(pnlMainRoot, "LOGIN");
    }

    private void startBackgroundMonitors() {
        deadlineMonitor = new DeadlineMonitor(taskRepository, riskService, notificationService);
        deadlineMonitor.start();

        progressMonitor = new threads.ProgressMonitor(projectRepository);
        progressMonitor.start();
    }

    private void stopBackgroundMonitors() {
        if (deadlineMonitor != null) deadlineMonitor.stopMonitoring();
        if (progressMonitor != null) progressMonitor.stopMonitoring();
        if (notificationMonitor != null) notificationMonitor.stop();
    }

    private void showOOPDialog() {
        String info = "JAVA OOP SYLLABUS MAPPING (UNITS 1 - 6)\n\n" +
                "UNIT 1: Classes, Access Modifiers, this, Static/Instance vars, Static/Instance blocks, Constructors.\n" +
                "UNIT 2: Method Overloading, Static/Dynamic Binding, Final methods, Passing/Returning Objects, Arrays, 2D Arrays, String/StringBuilder.\n" +
                "UNIT 3: Inheritance Hierarchy (User -> Admin, Manager, TeamMember), super keyword, Polymorphism.\n" +
                "UNIT 4: Interfaces (TaskAssignable, ReportGenerator, ScoringStrategy), Nested interfaces, Nested classes.\n" +
                "UNIT 5: Custom Exceptions (TaskNotFoundException, DependencyException, etc.), Collections (List, Set, Map, Vector), Multithreading (DeadlineMonitor, NotificationMonitor).\n" +
                "UNIT 6: File Handling (Character streams, Binary Object Serialization), JDBC (PreparedStatement, Transactions), Swing GUI (CardLayout, JTable, JSlider).\n" +
                "JAVA 8: Lambda expressions, Functional Interfaces, Streams, Optional, StringJoiner, Parallel array sorting.";

        JTextArea ta = new JTextArea(info, 18, 55);
        ta.setEditable(false);
        ta.setFont(UIStyleUtil.FONT_BODY);
        JOptionPane.showMessageDialog(this, new JScrollPane(ta), "OOP Syllabus Mapping", JOptionPane.INFORMATION_MESSAGE);
    }

    private void showInnovationDialog() {
        String info = "ADAPTIVE SKILL-WORKLOAD TASK ALLOCATION ENGINE\n\n" +
                "Core Mechanism:\n" +
                "1. Skill Compatibility (40%): Evaluates required vs available skill proficiencies (1-5).\n" +
                "2. Effective Workload (25%): Computes multi-factor load (volume + priority + complexity + urgency).\n" +
                "3. Availability (20%): Evaluates member on-leave status and concurrent active queue.\n" +
                "4. Deadline Fit (15%): Estimates completion margin before task due date.\n" +
                "5. Task Handoff Synergy: Evaluates historical prerequisite collaboration.\n\n" +
                "Features:\n" +
                "• Transparent explainable decision-support for Managers.\n" +
                "• Predictive reallocation recommendations requiring explicit approval.\n" +
                "• Isolated What-If scenario simulations with zero live-state pollution.";

        JTextArea ta = new JTextArea(info, 16, 50);
        ta.setEditable(false);
        ta.setFont(UIStyleUtil.FONT_BODY);
        JOptionPane.showMessageDialog(this, new JScrollPane(ta), "Technical Innovation", JOptionPane.INFORMATION_MESSAGE);
    }
}
