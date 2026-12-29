package gui;

import exception.DuplicateProjectException;
import model.Project;
import repository.ProjectRepository;
import service.ProjectService;
import util.DateUtil;

import javax.swing.*;
import javax.swing.border.EmptyBorder;
import javax.swing.table.DefaultTableModel;
import java.awt.*;
import java.time.LocalDate;
import java.util.List;

/**
 * Panel for managing collaborative projects, milestones, and metadata.
 * Demonstrates Unit 5 (DuplicateProjectException handling) and Unit 6 (JTable, JDialog, FlowLayout).
 */
public class ProjectManagementPanel extends JPanel {
    private final ProjectRepository projectRepository;
    private final ProjectService projectService;
    private final Runnable onProjectChanged;

    private JTable tblProjects;
    private DefaultTableModel modelProjects;

    public ProjectManagementPanel(ProjectRepository projectRepository, ProjectService projectService, Runnable onProjectChanged) {
        this.projectRepository = projectRepository;
        this.projectService = projectService;
        this.onProjectChanged = onProjectChanged;
        initComponents();
        loadProjects();
    }

    private void initComponents() {
        setLayout(new BorderLayout(12, 12));
        setBackground(UIStyleUtil.COLOR_BG);
        setBorder(new EmptyBorder(12, 12, 12, 12));

        // Top Header
        JPanel pnlHeader = new JPanel(new BorderLayout());
        pnlHeader.setBackground(UIStyleUtil.COLOR_BG);
        JLabel lblTitle = new JLabel("Project Registry & Portfolio");
        lblTitle.setFont(UIStyleUtil.FONT_TITLE);
        lblTitle.setForeground(UIStyleUtil.COLOR_PRIMARY);

        JPanel pnlTopBtns = new JPanel(new FlowLayout(FlowLayout.RIGHT, 8, 0));
        pnlTopBtns.setBackground(UIStyleUtil.COLOR_BG);
        JButton btnNewProject = UIStyleUtil.createPrimaryButton("+ Create New Project");
        btnNewProject.addActionListener(e -> showCreateProjectDialog());
        pnlTopBtns.add(btnNewProject);

        pnlHeader.add(lblTitle, BorderLayout.WEST);
        pnlHeader.add(pnlTopBtns, BorderLayout.EAST);
        add(pnlHeader, BorderLayout.NORTH);

        // Center Table Card
        JPanel pnlTableCard = UIStyleUtil.createCardPanel("Active Projects");
        String[] cols = { "ID", "Project Name", "Manager", "Start Date", "Deadline", "Status", "Progress", "Total Tasks" };
        modelProjects = new DefaultTableModel(cols, 0) {
            @Override
            public boolean isCellEditable(int r, int c) { return false; }
        };
        tblProjects = new JTable(modelProjects);
        UIStyleUtil.styleTable(tblProjects);

        pnlTableCard.add(new JScrollPane(tblProjects), BorderLayout.CENTER);
        add(pnlTableCard, BorderLayout.CENTER);
    }

    public void loadProjects() {
        modelProjects.setRowCount(0);
        List<Project> list = projectRepository.findAll();
        for (Project p : list) {
            modelProjects.addRow(new Object[] {
                    p.getProjectId(),
                    p.getName(),
                    p.getManagerName(),
                    p.getStartDate(),
                    p.getDeadline(),
                    p.getStatus(),
                    String.format("%.0f%%", p.calculateOverallProgress()),
                    p.getTasks().size()
            });
        }
    }

    private void showCreateProjectDialog() {
        JDialog dialog = new JDialog((Frame) SwingUtilities.getWindowAncestor(this), "Create Project", true);
        dialog.setLayout(new BorderLayout(10, 10));
        dialog.setSize(440, 360);
        dialog.setLocationRelativeTo(this);

        JPanel form = new JPanel(new GridLayout(5, 2, 8, 10));
        form.setBorder(new EmptyBorder(14, 14, 14, 14));

        JTextField txtName = new JTextField();
        JTextArea txtDesc = new JTextArea(3, 20);
        txtDesc.setBorder(BorderFactory.createLineBorder(UIStyleUtil.COLOR_BORDER, 1));
        JTextField txtStart = new JTextField(LocalDate.now().toString());
        JTextField txtDeadline = new JTextField(LocalDate.now().plusMonths(2).toString());
        JComboBox<String> cmbStatus = new JComboBox<>(new String[] { "PLANNING", "IN_PROGRESS", "ON_HOLD", "COMPLETED" });

        form.add(new JLabel("Project Name:"));
        form.add(txtName);
        form.add(new JLabel("Start Date (yyyy-MM-dd):"));
        form.add(txtStart);
        form.add(new JLabel("Deadline (yyyy-MM-dd):"));
        form.add(txtDeadline);
        form.add(new JLabel("Status:"));
        form.add(cmbStatus);
        form.add(new JLabel("Description:"));
        form.add(new JScrollPane(txtDesc));

        JPanel pnlBtns = new JPanel(new FlowLayout(FlowLayout.RIGHT));
        JButton btnSave = UIStyleUtil.createPrimaryButton("Create");
        JButton btnCancel = UIStyleUtil.createSecondaryButton("Cancel");

        btnSave.addActionListener(e -> {
            String name = txtName.getText().trim();
            String desc = txtDesc.getText().trim();
            LocalDate start = DateUtil.parseDate(txtStart.getText().trim());
            LocalDate deadline = DateUtil.parseDate(txtDeadline.getText().trim());
            String status = (String) cmbStatus.getSelectedItem();

            Project newProj = new Project(0, name, desc, start, deadline, status, 2, "Priya Sharma");

            try {
                // Calls ProjectService which enforces validation and throws DuplicateProjectException (Unit 5)
                projectService.createProject(newProj);
                loadProjects();
                if (onProjectChanged != null) onProjectChanged.run();
                dialog.dispose();
                JOptionPane.showMessageDialog(this, "Project created successfully!", "Success", JOptionPane.INFORMATION_MESSAGE);
            } catch (DuplicateProjectException ex) {
                JOptionPane.showMessageDialog(dialog, ex.getMessage(), "Duplicate Project Error", JOptionPane.ERROR_MESSAGE);
            } catch (IllegalArgumentException ex) {
                JOptionPane.showMessageDialog(dialog, ex.getMessage(), "Validation Error", JOptionPane.WARNING_MESSAGE);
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
