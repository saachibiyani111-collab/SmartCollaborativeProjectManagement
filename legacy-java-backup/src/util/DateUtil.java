package util;

import java.time.LocalDate;
import java.time.format.DateTimeFormatter;
import java.time.format.DateTimeParseException;
import java.time.temporal.ChronoUnit;

/**
 * Utility helper for Java 8 LocalDate manipulation and formatting.
 */
public class DateUtil {
    public static final DateTimeFormatter DEFAULT_DATE_FORMAT = DateTimeFormatter.ofPattern("yyyy-MM-dd");

    public static String formatDate(LocalDate date) {
        if (date == null) return "N/A";
        return date.format(DEFAULT_DATE_FORMAT);
    }

    public static LocalDate parseDate(String dateStr) {
        if (dateStr == null || dateStr.trim().isEmpty()) {
            return LocalDate.now().plusDays(7);
        }
        try {
            return LocalDate.parse(dateStr.trim(), DEFAULT_DATE_FORMAT);
        } catch (DateTimeParseException e) {
            return LocalDate.now().plusDays(7);
        }
    }

    public static long daysBetween(LocalDate start, LocalDate end) {
        if (start == null || end == null) return 0;
        return ChronoUnit.DAYS.between(start, end);
    }

    public static long daysRemaining(LocalDate deadline) {
        if (deadline == null) return 0;
        return ChronoUnit.DAYS.between(LocalDate.now(), deadline);
    }
}
