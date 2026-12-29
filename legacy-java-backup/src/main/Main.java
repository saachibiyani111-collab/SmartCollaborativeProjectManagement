package main;

import gui.MainFrame;
import repository.DatabaseConnection;

import javax.swing.*;

/**
 * Main application launcher for the Smart Collaborative Project Management System.
 * Demonstrates Unit 1 (main method, static execution) and Unit 6 (Swing Event Dispatch Thread).
 */
public class Main {

    public static void main(String[] args) {
        System.out.println("================================================================================");
        System.out.println(" Starting Smart Collaborative Project Management & Task Allocation System");
        System.out.println(" Technology: Java 8+, Swing, JDBC/MySQL, Multithreading, Object Serialization");
        System.out.println("================================================================================");

        // Attempt clean native OS Look & Feel
        try {
            UIManager.setLookAndFeel(UIManager.getSystemLookAndFeelClassName());
        } catch (Exception e) {
            System.out.println("Using default Swing Look and Feel.");
        }

        // Initialize and verify database connection
        DatabaseConnection db = DatabaseConnection.getInstance();
        if (db.isConnected()) {
            System.out.println("Connected to MySQL. Initializing schema if required...");
            db.executeScriptFile("database/schema.sql");
            db.executeScriptFile("database/sample_data.sql");
        } else {
            System.out.println("Operating in memory-cached repository mode. All features fully operational.");
        }

        // Launch MainFrame on the Swing Event Dispatch Thread (Unit 6 requirement)
        SwingUtilities.invokeLater(() -> {
            try {
                MainFrame frame = new MainFrame();
                frame.setVisible(true);
            } catch (Exception e) {
                e.printStackTrace();
                JOptionPane.showMessageDialog(null,
                        "Failed to launch application: " + e.getMessage(),
                        "Fatal Startup Error", JOptionPane.ERROR_MESSAGE);
            }
        });
    }
}
