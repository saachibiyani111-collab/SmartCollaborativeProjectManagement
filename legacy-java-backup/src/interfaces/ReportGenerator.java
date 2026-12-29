package interfaces;

import model.Project;
import java.io.IOException;
import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;

/**
 * Interface for generating and exporting system reports.
 * Demonstrates Java 8 interface enhancements: static methods and default methods (Unit 4 & Java 8).
 */
public interface ReportGenerator {

    /**
     * Generates a plain-text report for the specified project.
     * @param project the project to analyze
     * @return formatted report text
     */
    String generateTextReport(Project project);

    /**
     * Exports the given report content to the designated file path.
     * @param reportContent text content of the report
     * @param filePath destination file path
     * @throws IOException if a file I/O error occurs
     */
    void exportToFile(String reportContent, String filePath) throws IOException;

    /**
     * Java 8 Static Method in Interface:
     * Standardized formatting for report headers across all report generators.
     */
    static String formatReportHeader(String title) {
        StringBuilder sb = new StringBuilder();
        sb.append("================================================================================\n");
        sb.append(String.format(" %-76s \n", title.toUpperCase()));
        sb.append(" Generated: ")
          .append(LocalDateTime.now().format(DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm:ss")))
          .append("\n");
        sb.append("================================================================================\n\n");
        return sb.toString();
    }

    /**
     * Java 8 Default Method in Interface:
     * Provides a default standardized footer for generated reports.
     */
    default String getReportFooter() {
        return "\n================================================================================\n"
             + " End of Report - Smart Collaborative Project Management System (Java OOP)\n"
             + "================================================================================\n";
    }
}
