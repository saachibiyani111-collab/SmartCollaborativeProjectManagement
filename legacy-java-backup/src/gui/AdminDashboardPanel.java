package gui;

import model.Admin;
import model.ProjectManager;
import model.TeamMember;
import model.User;
import model.UserRole;
import repository.UserRepository;
import service.SmartTaskAllocator;

import javax.swing.*;
import javax.swing.border.EmptyBorder;
import javax.swing.table.DefaultTableModel;
import java.awt.*;
import java.util.List;

/**
 * Administrative panel for managing user accounts, access roles, and engine weights.
 * Demonstrates Unit 6 (JTable, JComboBox, Dialogs, Event handling, GridBagLayout, BorderLayout).
 */
public class AdminDashboardPanel extends JPanel {
    private final UserRepository userRepository;
    private final SmartTaskAllocator taskAllocator;
    private final Runnable onDataUpdated;

    private JTable tblUsers;
    private DefaultTableModel modelUsers;
    private JTextField txtWeightSkill;
    private JTextField txtWeightWorkload;
    private JTextField txtWeightAvailability;
    private JTextField txtWeightDeadline;

    public AdminDashboardPanel(UserRepository userRepository, SmartTaskAllocator taskAllocator, Runnable onDataUpdated) {
        this.userRepository = userRepository;
        this.taskAllocator = taskAllocator;
        this.onDataUpdated = onDataUpdated;
        initComponents();
        loadUserData();
    }

    private void initComponents() {
        setLayout(new BorderLayout(12, 12));
        setBackground(UIStyleUtil.COLOR_BG);
        setBorder(new EmptyBorder(12, 12, 12, 12));

        // Top Header
        JPanel pnlHeader = new JPanel(new BorderLayout());
        pnlHeader.setBackground(UIStyleUtil.COLOR_BG);
        JLabel lblTitle = new JLabel("System Administration & Configuration");
        lblTitle.setFont(UIStyleUtil.FONT_TITLE);
        lblTitle.setForeground(UIStyleUtil.COLOR_PRIMARY);
        pnlHeader.add(lblTitle, BorderLayout.WEST);
        add(pnlHeader, BorderLayout.NORTH);

        // Center Split Pane: Left = User Management, Right = Weight Config & System Stats
        JSplitPane splitPane = new JSplitPane(JSplitPane.HORIZONTAL_SPLIT);
        splitPane.setResizeWeight(0.65);
        splitPane.setContinuousLayout(true);

        // Left: User Table & Controls
        JPanel pnlUsersCard = UIStyleUtil.createCardPanel("Registered System Users");
        String[] cols = { "ID", "Username", "Full Name", "Email", "Role", "Availability" };
        modelUsers = new DefaultTableModel(cols, 0) {
            @Override
            public boolean isCellEditable(int row, int col) { return false; }
        };
        tblUsers = new JTable(modelUsers);
        UIStyleUtil.styleTable(tblUsers);

        JPanel pnlUserBtns = new JPanel(new FlowLayout(FlowLayout.LEFT, 8, 8));
        pnlUserBtns.setBackground(Color.WHITE);
        JButton btnAddUser = UIStyleUtil.createPrimaryButton("Create User");
        JButton btnToggleAvail = UIStyleUtil.createSecondaryButton("Toggle Availability");
        JButton btnRefresh = UIStyleUtil.createSecondaryButton("Refresh");

        btnAddUser.addActionListener(e -> showAddUserDialog());
        btnToggleAvail.addActionListener(e -> toggleSelectedUserAvailability());
        btnRefresh.addActionListener(e -> loadUserData());

        pnlUserBtns.add(btnAddUser);
        pnlUserBtns.add(btnToggleAvail);
        pnlUserBtns.add(btnRefresh);

        pnlUsersCard.add(new JScrollPane(tblUsers), BorderLayout.CENTER);
        pnlUsersCard.add(pnlUserBtns, BorderLayout.SOUTH);
        splitPane.setLeftComponent(pnlUsersCard);

        // Right: Engine Configuration & Weights
        JPanel pnlConfigCard = UIStyleUtil.createCardPanel("Adaptive Allocation Weights Configuration");
        pnlConfigCard.setLayout(new BorderLayout(0, 10));

        JPanel pnlWeightsForm = new JPanel(new GridLayout(5, 2, 8, 10));
        pnlWeightsForm.setBackground(Color.WHITE);

        pnlWeightsForm.add(new JLabel("Skill Compatibility Weight (%):"));
        txtWeightSkill = new JTextField(String.valueOf((int)(taskAllocator.getWeightSkill() * 100)));

        pnlWeightsForm.add(new JLabel("Effective Workload Weight (%):"));
        txtWeightWorkload = new JTextField(String.valueOf((int)(taskAllocator.getWeightWorkload() * 100)));

        pnlWeightsForm.add(new JLabel("Availability Weight (%):"));
        txtWeightAvailability = new JTextField(String.valueOf((int)(taskAllocator.getWeightAvailability() * 100)));

        pnlWeightsForm.add(new JLabel("Deadline Suitability Weight (%):"));
        txtWeightDeadline = new JTextField(String.valueOf((int)(taskAllocator.getWeightDeadline() * 100)));

        JButton btnSaveWeights = UIStyleUtil.createPrimaryButton("Save Engine Weights");
        JButton btnResetDefaults = UIStyleUtil.createSecondaryButton("Reset Defaults");

        btnSaveWeights.addActionListener(e -> saveWeights());
        btnResetDefaults.addActionListener(e -> {
            txtWeightSkill.setText("40");
            txtWeightWorkload.setText("25");
            txtWeightAvailability.setText("20");
            txtWeightDeadline.setText("15");
            saveWeights();
        });

        pnlWeightsForm.add(btnResetDefaults);
        pnlWeightsForm.add(btnSaveWeights);

        // Info box
        JTextArea txtExplanation = new JTextArea();
        txtExplanation.setEditable(false);
        txtExplanation.setLineWrap(true);
        txtExplanation.setWrapStyleWord(true);
        txtExplanation.setFont(UIStyleUtil.FONT_SMALL);
        txtExplanation.setBackground(new Color(248, 249, 250));
        txtExplanation.setText("Note: The Adaptive Allocation Engine uses these weights to dynamically score team member fit. " +
                "The 4 components must sum exactly to 100% to ensure mathematically sound normalized rankings.");

        pnlConfigCard.add(pnlWeightsForm, BorderLayout.NORTH);
        pnlConfigCard.add(txtExplanation, BorderLayout.CENTER);

        splitPane.setRightComponent(pnlConfigCard);
        add(splitPane, BorderLayout.CENTER);
    }

    public void loadUserData() {
        modelUsers.setRowCount(0);
        List<User> users = userRepository.findAll();
        for (User u : users) {
            modelUsers.addRow(new Object[] {
                    u.getUserId(),
                    u.getUsername(),
                    u.getFullName(),
                    u.getEmail(),
                    u.getRole().getDisplayName(),
                    u.isAvailable() ? "Available" : "UNAVAILABLE"
            });
        }
    }

    private void toggleSelectedUserAvailability() {
        int selectedRow = tblUsers.getSelectedRow();
        if (selectedRow == -1) {
            JOptionPane.showMessageDialog(this, "Please select a user to toggle availability.", "No Selection", JOptionPane.WARNING_MESSAGE);
            return;
        }

        int userId = (int) modelUsers.getValueAt(selectedRow, 0);
        User u = userRepository.findById(userId).orElse(null);
        if (u != null) {
            boolean newStatus = !u.isAvailable();
            userRepository.updateAvailability(userId, newStatus);
            loadUserData();
            if (onDataUpdated != null) onDataUpdated.run();
            JOptionPane.showMessageDialog(this,
                    "Updated " + u.getFullName() + " availability to: " + (newStatus ? "Available" : "Unavailable"),
                    "Availability Updated", JOptionPane.INFORMATION_MESSAGE);
        }
    }

    private void showAddUserDialog() {
        JDialog dialog = new JDialog((Frame) SwingUtilities.getWindowAncestor(this), "Create New User", true);
        dialog.setLayout(new BorderLayout(10, 10));
        dialog.setSize(380, 320);
        dialog.setLocationRelativeTo(this);

        JPanel form = new JPanel(new GridLayout(5, 2, 6, 8));
        form.setBorder(new EmptyBorder(14, 14, 14, 14));

        JTextField txtU = new JTextField();
        JPasswordField txtP = new JPasswordField();
        JTextField txtN = new JTextField();
        JTextField txtE = new JTextField();
        JComboBox<UserRole> cmbRole = new JComboBox<>(UserRole.values());

        form.add(new JLabel("Username:"));
        form.add(txtU);
        form.add(new JLabel("Password:"));
        form.add(txtP);
        form.add(new JLabel("Full Name:"));
        form.add(txtN);
        form.add(new JLabel("Email:"));
        form.add(txtE);
        form.add(new JLabel("Role:"));
        form.add(cmbRole);

        JPanel pnlBtns = new JPanel(new FlowLayout(FlowLayout.RIGHT));
        JButton btnSubmit = UIStyleUtil.createPrimaryButton("Create");
        JButton btnCancel = UIStyleUtil.createSecondaryButton("Cancel");

        btnSubmit.addActionListener(e -> {
            String u = txtU.getText().trim();
            String p = new String(txtP.getPassword()).trim();
            String n = txtN.getText().trim();
            String em = txtE.getText().trim();
            UserRole role = (UserRole) cmbRole.getSelectedItem();

            if (u.isEmpty() || p.isEmpty() || n.isEmpty()) {
                JOptionPane.showMessageDialog(dialog, "Username, password, and name are required.", "Validation", JOptionPane.WARNING_MESSAGE);
                return;
            }

            User newUser;
            switch (role) {
                case ADMIN:
                    newUser = new Admin(0, u, p, n, em, true);
                    break;
                case PROJECT_MANAGER:
                    newUser = new ProjectManager(0, u, p, n, em, true);
                    break;
                case TEAM_MEMBER:
                default:
                    newUser = new TeamMember(0, u, p, n, em, true);
                    break;
            }

            userRepository.save(newUser);
            loadUserData();
            if (onDataUpdated != null) onDataUpdated.run();
            dialog.dispose();
            JOptionPane.showMessageDialog(this, "User created successfully!", "Success", JOptionPane.INFORMATION_MESSAGE);
        });

        btnCancel.addActionListener(e -> dialog.dispose());

        pnlBtns.add(btnCancel);
        pnlBtns.add(btnSubmit);

        dialog.add(form, BorderLayout.CENTER);
        dialog.add(pnlBtns, BorderLayout.SOUTH);
        dialog.setVisible(true);
    }

    private void saveWeights() {
        try {
            double s = Double.parseDouble(txtWeightSkill.getText().trim());
            double w = Double.parseDouble(txtWeightWorkload.getText().trim());
            double a = Double.parseDouble(txtWeightAvailability.getText().trim());
            double d = Double.parseDouble(txtWeightDeadline.getText().trim());

            double total = s + w + a + d;
            if (Math.abs(total - 100.0) > 0.001) {
                JOptionPane.showMessageDialog(this,
                        "Weights must sum exactly to 100%. Current sum: " + total + "%",
                        "Weight Validation Error", JOptionPane.ERROR_MESSAGE);
                return;
            }

            taskAllocator.updateWeights(s / 100.0, w / 100.0, a / 100.0, d / 100.0);
            JOptionPane.showMessageDialog(this,
                    "Allocation engine weights updated successfully!\n" +
                    String.format("Skill: %.0f%% | Workload: %.0f%% | Availability: %.0f%% | Deadline: %.0f%%", s, w, a, d),
                    "Weights Saved", JOptionPane.INFORMATION_MESSAGE);
        } catch (NumberFormatException e) {
            JOptionPane.showMessageDialog(this, "Please enter valid numeric percentages.", "Input Error", JOptionPane.ERROR_MESSAGE);
        }
    }
}
