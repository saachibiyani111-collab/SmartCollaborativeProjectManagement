package gui;

import model.Skill;
import model.TeamMember;
import repository.TeamMemberRepository;
import repository.UserRepository;
import service.WorkloadService;

import javax.swing.*;
import javax.swing.border.EmptyBorder;
import javax.swing.table.DefaultTableModel;
import java.awt.*;
import java.util.List;
import java.util.Map;

/**
 * Panel for managing team member skill profiles, proficiency levels (1-5), and availability.
 * Demonstrates Unit 1 (Encapsulation), Unit 2 (Arrays, Collections), and Unit 6 (JTable, JDialog).
 */
public class TeamManagementPanel extends JPanel {
    private final UserRepository userRepository;
    private final TeamMemberRepository memberRepository;
    private final WorkloadService workloadService;
    private final Runnable onDataChanged;

    private JTable tblMembers;
    private DefaultTableModel modelMembers;
    private JTable tblSkills;
    private DefaultTableModel modelSkills;
    private TeamMember selectedMember;

    public TeamManagementPanel(UserRepository userRepository, TeamMemberRepository memberRepository,
                               WorkloadService workloadService, Runnable onDataChanged) {
        this.userRepository = userRepository;
        this.memberRepository = memberRepository;
        this.workloadService = workloadService;
        this.onDataChanged = onDataChanged;
        initComponents();
        loadMembers();
    }

    private void initComponents() {
        setLayout(new BorderLayout(12, 12));
        setBackground(UIStyleUtil.COLOR_BG);
        setBorder(new EmptyBorder(12, 12, 12, 12));

        // Top Header
        JPanel pnlHeader = new JPanel(new BorderLayout());
        pnlHeader.setBackground(UIStyleUtil.COLOR_BG);
        JLabel lblTitle = new JLabel("Team Member Roster & Dynamic Skill Profiles");
        lblTitle.setFont(UIStyleUtil.FONT_TITLE);
        lblTitle.setForeground(UIStyleUtil.COLOR_PRIMARY);
        pnlHeader.add(lblTitle, BorderLayout.WEST);
        add(pnlHeader, BorderLayout.NORTH);

        // Center Split: Left = Members Table, Right = Skill Editor for Selected Member
        JSplitPane splitPane = new JSplitPane(JSplitPane.HORIZONTAL_SPLIT);
        splitPane.setResizeWeight(0.55);
        splitPane.setContinuousLayout(true);

        // Left: Members Table
        JPanel pnlLeftCard = UIStyleUtil.createCardPanel("Team Members");
        String[] colsMembers = { "ID", "Name", "Email", "Availability", "Effective Load" };
        modelMembers = new DefaultTableModel(colsMembers, 0) {
            @Override
            public boolean isCellEditable(int r, int c) { return false; }
        };
        tblMembers = new JTable(modelMembers);
        UIStyleUtil.styleTable(tblMembers);

        tblMembers.getSelectionModel().addListSelectionListener(e -> {
            if (!e.getValueIsAdjusting()) {
                int row = tblMembers.getSelectedRow();
                if (row != -1) {
                    int uid = (int) modelMembers.getValueAt(row, 0);
                    userRepository.findById(uid)
                            .filter(u -> u instanceof TeamMember)
                            .ifPresent(u -> displayMemberSkills((TeamMember) u));
                }
            }
        });

        JPanel pnlMemberActions = new JPanel(new FlowLayout(FlowLayout.LEFT, 8, 8));
        pnlMemberActions.setBackground(Color.WHITE);
        JButton btnToggleAvail = UIStyleUtil.createSecondaryButton("Toggle Availability");
        btnToggleAvail.addActionListener(e -> toggleAvailability());
        pnlMemberActions.add(btnToggleAvail);

        pnlLeftCard.add(new JScrollPane(tblMembers), BorderLayout.CENTER);
        pnlLeftCard.add(pnlMemberActions, BorderLayout.SOUTH);
        splitPane.setLeftComponent(pnlLeftCard);

        // Right: Skills Table & Actions
        JPanel pnlRightCard = UIStyleUtil.createCardPanel("Dynamic Skill Profile (Levels 1 to 5)");
        String[] colsSkills = { "Skill Name", "Category", "Level (1-5)", "Confidence Rating" };
        modelSkills = new DefaultTableModel(colsSkills, 0) {
            @Override
            public boolean isCellEditable(int r, int c) { return false; }
        };
        tblSkills = new JTable(modelSkills);
        UIStyleUtil.styleTable(tblSkills);

        JPanel pnlSkillActions = new JPanel(new FlowLayout(FlowLayout.RIGHT, 8, 8));
        pnlSkillActions.setBackground(Color.WHITE);
        JButton btnAddSkill = UIStyleUtil.createPrimaryButton("+ Add/Update Skill");
        btnAddSkill.addActionListener(e -> showAddSkillDialog());
        pnlSkillActions.add(btnAddSkill);

        pnlRightCard.add(new JScrollPane(tblSkills), BorderLayout.CENTER);
        pnlRightCard.add(pnlSkillActions, BorderLayout.SOUTH);
        splitPane.setRightComponent(pnlRightCard);

        add(splitPane, BorderLayout.CENTER);
    }

    public void loadMembers() {
        modelMembers.setRowCount(0);
        List<TeamMember> members = userRepository.findAllTeamMembers();
        for (TeamMember m : members) {
            double load = workloadService.calculateEffectiveWorkload(m);
            modelMembers.addRow(new Object[] {
                    m.getUserId(),
                    m.getFullName(),
                    m.getEmail(),
                    m.isAvailable() ? "Available" : "UNAVAILABLE",
                    String.format("%.1f%% (%s)", load, m.getWorkloadClassification().getLabel())
            });
        }
        if (!members.isEmpty() && selectedMember == null) {
            tblMembers.setRowSelectionInterval(0, 0);
            displayMemberSkills(members.get(0));
        }
    }

    private void displayMemberSkills(TeamMember member) {
        this.selectedMember = member;
        modelSkills.setRowCount(0);
        Map<String, Skill> skills = member.getSkills();
        for (Skill s : skills.values()) {
            modelSkills.addRow(new Object[] {
                    s.getName(),
                    s.getCategory(),
                    s.getLevel() + " / 5",
                    String.format("%.2f", s.getConfidence())
            });
        }
    }

    private void toggleAvailability() {
        if (selectedMember == null) {
            JOptionPane.showMessageDialog(this, "Please select a member first.", "Warning", JOptionPane.WARNING_MESSAGE);
            return;
        }

        boolean newAvail = !selectedMember.isAvailable();
        userRepository.updateAvailability(selectedMember.getUserId(), newAvail);
        loadMembers();
        if (onDataChanged != null) onDataChanged.run();
        JOptionPane.showMessageDialog(this,
                selectedMember.getFullName() + " availability changed to: " + (newAvail ? "Available" : "Unavailable"),
                "Availability Changed", JOptionPane.INFORMATION_MESSAGE);
    }

    private void showAddSkillDialog() {
        if (selectedMember == null) {
            JOptionPane.showMessageDialog(this, "Please select a team member first.", "Warning", JOptionPane.WARNING_MESSAGE);
            return;
        }

        JDialog dialog = new JDialog((Frame) SwingUtilities.getWindowAncestor(this), "Add / Update Skill: " + selectedMember.getFullName(), true);
        dialog.setLayout(new BorderLayout(10, 10));
        dialog.setSize(360, 260);
        dialog.setLocationRelativeTo(this);

        JPanel form = new JPanel(new GridLayout(4, 2, 6, 8));
        form.setBorder(new EmptyBorder(14, 14, 14, 14));

        JComboBox<String> cmbSkill = new JComboBox<>(new String[] {
                "Java", "MySQL", "UI/UX", "Python", "ML", "Cloud", "Testing", "Documentation"
        });
        cmbSkill.setEditable(true);

        JComboBox<Integer> cmbLevel = new JComboBox<>(new Integer[] { 1, 2, 3, 4, 5 });
        cmbLevel.setSelectedItem(3);

        JTextField txtCategory = new JTextField("General");

        form.add(new JLabel("Skill Name:"));
        form.add(cmbSkill);
        form.add(new JLabel("Proficiency Level (1-5):"));
        form.add(cmbLevel);
        form.add(new JLabel("Domain Category:"));
        form.add(txtCategory);

        JPanel pnlBtns = new JPanel(new FlowLayout(FlowLayout.RIGHT));
        JButton btnSave = UIStyleUtil.createPrimaryButton("Save Skill");
        JButton btnCancel = UIStyleUtil.createSecondaryButton("Cancel");

        btnSave.addActionListener(e -> {
            String sName = cmbSkill.getSelectedItem().toString().trim();
            int level = (Integer) cmbLevel.getSelectedItem();
            String cat = txtCategory.getText().trim();

            if (sName.isEmpty()) return;

            Skill skill = new Skill(0, sName, level, cat, 1.0 + (level * 0.7));
            memberRepository.updateSkill(selectedMember.getUserId(), skill);
            displayMemberSkills(selectedMember);
            if (onDataChanged != null) onDataChanged.run();
            dialog.dispose();
        });

        btnCancel.addActionListener(e -> dialog.dispose());
        pnlBtns.add(btnCancel);
        pnlBtns.add(btnSave);

        dialog.add(form, BorderLayout.CENTER);
        dialog.add(pnlBtns, BorderLayout.SOUTH);
        dialog.setVisible(true);
    }
}
