package util;

import java.io.File;
import java.io.FileInputStream;
import java.io.InputStream;
import java.util.Properties;

/**
 * Utility class for loading application properties and smart allocation weights.
 * Demonstrates static configuration loading with graceful fallbacks.
 */
public class ConfigLoader {
    private static final Properties properties = new Properties();
    private static boolean loaded = false;

    // Static initialization block (Unit 1)
    static {
        loadProperties();
    }

    public static synchronized void loadProperties() {
        if (loaded) return;
        File file = new File("resources/db.properties");
        if (file.exists()) {
            try (InputStream in = new FileInputStream(file)) {
                properties.load(in);
                loaded = true;
            } catch (Exception e) {
                System.err.println("Warning: Could not load resources/db.properties, using defaults. " + e.getMessage());
            }
        }
        setDefaultsIfMissing();
    }

    private static void setDefaultsIfMissing() {
        if (!properties.containsKey("db.url")) {
            properties.setProperty("db.url", "jdbc:mysql://localhost:3306/smart_project_management?createDatabaseIfNotExist=true&useSSL=false&allowPublicKeyRetrieval=true&serverTimezone=UTC");
        }
        if (!properties.containsKey("db.user")) {
            properties.setProperty("db.user", "root");
        }
        if (!properties.containsKey("db.password")) {
            properties.setProperty("db.password", "");
        }
        if (!properties.containsKey("db.driver")) {
            properties.setProperty("db.driver", "com.mysql.cj.jdbc.Driver");
        }
        if (!properties.containsKey("allocation.weight.skill")) {
            properties.setProperty("allocation.weight.skill", "0.40");
        }
        if (!properties.containsKey("allocation.weight.workload")) {
            properties.setProperty("allocation.weight.workload", "0.25");
        }
        if (!properties.containsKey("allocation.weight.availability")) {
            properties.setProperty("allocation.weight.availability", "0.20");
        }
        if (!properties.containsKey("allocation.weight.deadline")) {
            properties.setProperty("allocation.weight.deadline", "0.15");
        }
        if (!properties.containsKey("monitor.deadline.interval")) {
            properties.setProperty("monitor.deadline.interval", "20");
        }
        if (!properties.containsKey("monitor.notification.interval")) {
            properties.setProperty("monitor.notification.interval", "10");
        }
    }

    public static String getProperty(String key) {
        return properties.getProperty(key);
    }

    public static String getProperty(String key, String defaultValue) {
        return properties.getProperty(key, defaultValue);
    }

    public static double getDouble(String key, double defaultValue) {
        try {
            String val = properties.getProperty(key);
            return (val != null) ? Double.parseDouble(val.trim()) : defaultValue;
        } catch (NumberFormatException e) {
            return defaultValue;
        }
    }

    public static int getInt(String key, int defaultValue) {
        try {
            String val = properties.getProperty(key);
            return (val != null) ? Integer.parseInt(val.trim()) : defaultValue;
        } catch (NumberFormatException e) {
            return defaultValue;
        }
    }

    public static void setWeightProperties(double skill, double workload, double availability, double deadline) {
        properties.setProperty("allocation.weight.skill", String.valueOf(skill));
        properties.setProperty("allocation.weight.workload", String.valueOf(workload));
        properties.setProperty("allocation.weight.availability", String.valueOf(availability));
        properties.setProperty("allocation.weight.deadline", String.valueOf(deadline));
    }
}
