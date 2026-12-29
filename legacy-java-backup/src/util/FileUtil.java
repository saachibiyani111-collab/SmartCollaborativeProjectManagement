package util;

import java.io.*;
import java.nio.charset.StandardCharsets;

/**
 * File utility class providing character stream processing for report exports.
 * Demonstrates Unit 6 (File Processing, BufferedReader, BufferedWriter, FileWriter).
 */
public class FileUtil {

    /**
     * Writes textual content to a file using buffered character streams.
     * @param filePath destination path
     * @param content text content to write
     * @throws IOException on I/O error
     */
    public static void writeTextFile(String filePath, String content) throws IOException {
        File file = new File(filePath);
        File parent = file.getParentFile();
        if (parent != null && !parent.exists()) {
            parent.mkdirs();
        }

        try (BufferedWriter writer = new BufferedWriter(new OutputStreamWriter(
                new FileOutputStream(file), StandardCharsets.UTF_8))) {
            writer.write(content);
            writer.flush();
        }
    }

    /**
     * Reads the entire contents of a text file using BufferedReader.
     * @param filePath path to read
     * @return contents as String
     * @throws IOException on I/O error
     */
    public static String readTextFile(String filePath) throws IOException {
        File file = new File(filePath);
        if (!file.exists()) {
            throw new FileNotFoundException("File not found: " + filePath);
        }

        StringBuilder sb = new StringBuilder();
        try (BufferedReader reader = new BufferedReader(new InputStreamReader(
                new FileInputStream(file), StandardCharsets.UTF_8))) {
            String line;
            while ((line = reader.readLine()) != null) {
                sb.append(line).append(System.lineSeparator());
            }
        }
        return sb.toString();
    }

    /**
     * Ensures target directory exists.
     */
    public static void ensureDirectory(String dirPath) {
        File dir = new File(dirPath);
        if (!dir.exists()) {
            dir.mkdirs();
        }
    }
}
