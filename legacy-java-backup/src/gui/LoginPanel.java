package gui;

import model.User;
import repository.UserRepository;

import javax.swing.*;
import javax.swing.border.EmptyBorder;
import java.awt.*;
import java.awt.event.KeyAdapter;
import java.awt.event.KeyEvent;
import java.util.Optional;
import java.util.function.Consumer;

/**
 * Clean login screen with input validation, key events, and quick-fill demo buttons.
 * Demonstrates Unit 6 (Swing: JTextField, JPasswordField, Key events, FlowLayout, BorderLayout).
 */
public class LoginPanel extends JPanel {
    private final UserRepository userRepository;
    private final Consumer<User> onLoginSuccess;

    private JTextField txtUsername;
    private JPasswordField txtPassword;
    private JButton btnLogin;

    public LoginPanel(UserRepository userRepository, Consumer<User> onLoginSuccess) {
        this.userRepository = userRepository;
        this.onLoginSuccess = onLoginSuccess;
        initComponents();
    }

    private void initComponents() {
        setLayout(new GridBagLayout());
        setBackground(UIStyleUtil.COLOR_BG);

        JPanel card = new JPanel(new BorderLayout(0, 16));
        card.setBackground(Color.WHITE);
        card.setBorder(BorderFactory.createCompoundBorder(
                BorderFactory.createLineBorder(UIStyleUtil.COLOR_BORDER, 1),
                new EmptyBorder(30, 40, 30, 40)
        ));
        card.setPreferredSize(new Dimension(460, 440));

        // Header
        JPanel pnlHeader = new JPanel(new GridLayout(2, 1, 0, 4));
        pnlHeader.setBackground(Color.WHITE);
        JLabel lblTitle = new JLabel("Smart Project Management", SwingConstants.CENTER);
        lblTitle.setFont(UIStyleUtil.FONT_TITLE);
        lblTitle.setForeground(UIStyleUtil.COLOR_PRIMARY);

        JLabel lblSubtitle = new JLabel("Collaborative Task Allocation System", SwingConstants.CENTER);
        lblSubtitle.setFont(UIStyleUtil.FONT_SMALL);
        lblSubtitle.setForeground(UIStyleUtil.COLOR_TEXT_MUTED);

        pnlHeader.add(lblTitle);
        pnlHeader.add(lblSubtitle);
        card.add(pnlHeader, BorderLayout.NORTH);

        // Form Fields
        JPanel pnlForm = new JPanel(new GridLayout(4, 1, 0, 6));
        pnlForm.setBackground(Color.WHITE);

        JLabel lblUser = new JLabel("Username:");
        lblUser.setFont(UIStyleUtil.FONT_BOLD);
        txtUsername = new JTextField("manager");
        txtUsername.setFont(UIStyleUtil.FONT_BODY);

        JLabel lblPass = new JLabel("Password:");
        lblPass.setFont(UIStyleUtil.FONT_BOLD);
        txtPassword = new JPasswordField("manager123");
        txtPassword.setFont(UIStyleUtil.FONT_BODY);

        // Key Listener (Unit 6 Key Events): Pressing ENTER submits form
        KeyAdapter enterSubmitListener = new KeyAdapter() {
            @Override
            public void keyPressed(KeyEvent e) {
                if (e.getKeyCode() == KeyEvent.VK_ENTER) {
                    performLogin();
                }
            }
        };
        txtUsername.addKeyListener(enterSubmitListener);
        txtPassword.addKeyListener(enterSubmitListener);

        pnlForm.add(lblUser);
        pnlForm.add(txtUsername);
        pnlForm.add(lblPass);
        pnlForm.add(txtPassword);
        card.add(pnlForm, BorderLayout.CENTER);

        // Bottom Actions & Demo Quick Buttons
        JPanel pnlBottom = new JPanel(new BorderLayout(0, 10));
        pnlBottom.setBackground(Color.WHITE);

        btnLogin = UIStyleUtil.createPrimaryButton("Sign In");
        btnLogin.setPreferredSize(new Dimension(0, 36));
        btnLogin.addActionListener(e -> performLogin());

        // Demo Quick Fill Box for Evaluation
        JPanel pnlQuick = new JPanel(new FlowLayout(FlowLayout.CENTER, 6, 2));
        pnlQuick.setBackground(Color.WHITE);
        pnlQuick.setBorder(BorderFactory.createTitledBorder("Quick Demo Login"));

        JButton btnQuickAdmin = new JButton("Admin");
        btnQuickAdmin.setFont(UIStyleUtil.FONT_SMALL);
        btnQuickAdmin.addActionListener(e -> {
            txtUsername.setText("admin");
            txtPassword.setText("admin123");
        });

        JButton btnQuickManager = new JButton("Manager");
        btnQuickManager.setFont(UIStyleUtil.FONT_SMALL);
        btnQuickManager.addActionListener(e -> {
            txtUsername.setText("manager");
            txtPassword.setText("manager123");
        });

        JButton btnQuickAarav = new JButton("Aarav (Member)");
        btnQuickAarav.setFont(UIStyleUtil.FONT_SMALL);
        btnQuickAarav.addActionListener(e -> {
            txtUsername.setText("aarav");
            txtPassword.setText("aarav123");
        });

        JButton btnQuickMeera = new JButton("Meera (Member)");
        btnQuickMeera.setFont(UIStyleUtil.FONT_SMALL);
        btnQuickMeera.addActionListener(e -> {
            txtUsername.setText("meera");
            txtPassword.setText("meera123");
        });

        pnlQuick.add(btnQuickAdmin);
        pnlQuick.add(btnQuickManager);
        pnlQuick.add(btnQuickAarav);
        pnlQuick.add(btnQuickMeera);

        pnlBottom.add(btnLogin, BorderLayout.NORTH);
        pnlBottom.add(pnlQuick, BorderLayout.SOUTH);
        card.add(pnlBottom, BorderLayout.SOUTH);

        add(card);
    }

    private void performLogin() {
        String username = txtUsername.getText().trim();
        char[] passwordChars = txtPassword.getPassword();
        String password = new String(passwordChars);

        if (username.isEmpty() || password.isEmpty()) {
            JOptionPane.showMessageDialog(this,
                    "Please enter both username and password.",
                    "Input Required", JOptionPane.WARNING_MESSAGE);
            return;
        }

        Optional<User> authenticatedUser = userRepository.authenticate(username, password);
        if (authenticatedUser.isPresent()) {
            onLoginSuccess.accept(authenticatedUser.get());
        } else {
            JOptionPane.showMessageDialog(this,
                    "Invalid username or password. Please try again.",
                    "Authentication Failed", JOptionPane.ERROR_MESSAGE);
            txtPassword.setText("");
            txtPassword.requestFocus();
        }
    }
}
