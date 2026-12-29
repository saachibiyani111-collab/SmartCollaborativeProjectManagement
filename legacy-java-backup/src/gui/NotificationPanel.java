package gui;

import model.Notification;
import model.User;
import service.NotificationService;

import javax.swing.*;
import javax.swing.border.EmptyBorder;
import javax.swing.table.DefaultTableCellRenderer;
import javax.swing.table.DefaultTableModel;
import java.awt.*;
import java.util.List;

/**
 * Panel displaying user notifications, alerts, and reallocation requests.
 * Demonstrates Unit 6 (JTable, TableCellRenderer, FlowLayout, BorderLayout).
 */
public class NotificationPanel extends JPanel {
    private final NotificationService notificationService;
    private User currentUser;

    private JTable tblNotifications;
    private DefaultTableModel modelNotifications;

    public NotificationPanel(NotificationService notificationService) {
        this.notificationService = notificationService;
        initComponents();
    }

    public void setUser(User user) {
        this.currentUser = user;
        loadNotifications();
    }

    private void initComponents() {
        setLayout(new BorderLayout(12, 12));
        setBackground(UIStyleUtil.COLOR_BG);
        setBorder(new EmptyBorder(12, 12, 12, 12));

        // Top Header
        JPanel pnlHeader = new JPanel(new BorderLayout());
        pnlHeader.setBackground(UIStyleUtil.COLOR_BG);

        JLabel lblTitle = new JLabel("System Alerts, Event Notifications & Audit Logs");
        lblTitle.setFont(UIStyleUtil.FONT_TITLE);
        lblTitle.setForeground(UIStyleUtil.COLOR_PRIMARY);

        JPanel pnlBtns = new JPanel(new FlowLayout(FlowLayout.RIGHT, 8, 0));
        pnlBtns.setBackground(UIStyleUtil.COLOR_BG);
        JButton btnMarkAll = UIStyleUtil.createSecondaryButton("Mark All as Read");
        JButton btnRefresh = UIStyleUtil.createSecondaryButton("Refresh");

        btnMarkAll.addActionListener(e -> markAllRead());
        btnRefresh.addActionListener(e -> loadNotifications());

        pnlBtns.add(btnMarkAll);
        pnlBtns.add(btnRefresh);

        pnlHeader.add(lblTitle, BorderLayout.WEST);
        pnlHeader.add(pnlBtns, BorderLayout.EAST);
        add(pnlHeader, BorderLayout.NORTH);

        // Center Table Card
        JPanel pnlTableCard = UIStyleUtil.createCardPanel("Inbox Notifications");
        String[] cols = { "ID", "Type", "Title", "Message", "Status", "Received At" };
        modelNotifications = new DefaultTableModel(cols, 0) {
            @Override
            public boolean isCellEditable(int r, int c) { return false; }
        };
        tblNotifications = new JTable(modelNotifications);
        UIStyleUtil.styleTable(tblNotifications);

        // Render unread rows with bold text
        tblNotifications.setDefaultRenderer(Object.class, new DefaultTableCellRenderer() {
            @Override
            public Component getTableCellRendererComponent(JTable table, Object value, boolean isSelected, boolean hasFocus, int row, int col) {
                Component c = super.getTableCellRendererComponent(table, value, isSelected, hasFocus, row, col);
                String status = (String) modelNotifications.getValueAt(row, 4);
                if ("UNREAD".equals(status)) {
                    c.setFont(UIStyleUtil.FONT_BOLD);
                    if (!isSelected) {
                        c.setBackground(new Color(255, 252, 240)); // Subtle amber highlight for unread
                    }
                } else {
                    c.setFont(UIStyleUtil.FONT_BODY);
                    if (!isSelected) {
                        c.setBackground(Color.WHITE);
                    }
                }
                return c;
            }
        });

        pnlTableCard.add(new JScrollPane(tblNotifications), BorderLayout.CENTER);

        JPanel pnlBottom = new JPanel(new FlowLayout(FlowLayout.RIGHT, 8, 8));
        pnlBottom.setBackground(Color.WHITE);
        JButton btnMarkSelected = UIStyleUtil.createPrimaryButton("Mark Selected as Read");
        btnMarkSelected.addActionListener(e -> markSelectedRead());
        pnlBottom.add(btnMarkSelected);
        pnlTableCard.add(pnlBottom, BorderLayout.SOUTH);

        add(pnlTableCard, BorderLayout.CENTER);
    }

    public void loadNotifications() {
        if (currentUser == null) return;
        modelNotifications.setRowCount(0);
        List<Notification> list = notificationService.getAllNotifications(currentUser.getUserId());
        for (Notification n : list) {
            modelNotifications.addRow(new Object[] {
                    n.getNotificationId(),
                    n.getType(),
                    n.getTitle(),
                    n.getMessage(),
                    n.isRead() ? "READ" : "UNREAD",
                    n.getFormattedTimestamp()
            });
        }
    }

    private void markSelectedRead() {
        int row = tblNotifications.getSelectedRow();
        if (row != -1) {
            int id = (int) modelNotifications.getValueAt(row, 0);
            notificationService.markAsRead(id);
            loadNotifications();
        }
    }

    private void markAllRead() {
        if (currentUser != null) {
            notificationService.markAllAsRead(currentUser.getUserId());
            loadNotifications();
        }
    }
}
