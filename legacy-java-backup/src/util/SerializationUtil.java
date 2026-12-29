package util;

import java.io.*;

/**
 * Utility class providing binary object serialization and primitive data stream operations.
 * Demonstrates Unit 6 (Primitive data processing with DataStreams, Object Serialization with ObjectStreams).
 */
public class SerializationUtil {

    /**
     * Serializes any Serializable object graph to a binary file.
     * @param object the object to persist
     * @param filePath destination file path
     * @throws IOException on serialization error
     */
    public static void serializeObject(Object object, String filePath) throws IOException {
        File file = new File(filePath);
        File parent = file.getParentFile();
        if (parent != null && !parent.exists()) {
            parent.mkdirs();
        }

        try (ObjectOutputStream oos = new ObjectOutputStream(
                new BufferedOutputStream(new FileOutputStream(file)))) {
            oos.writeObject(object);
            oos.flush();
        }
    }

    /**
     * Deserializes an object graph from a binary file.
     * @param filePath the file path to read
     * @param <T> the expected object type
     * @return the deserialized object
     * @throws IOException on I/O error
     * @throws ClassNotFoundException if the class cannot be found
     */
    @SuppressWarnings("unchecked")
    public static <T> T deserializeObject(String filePath) throws IOException, ClassNotFoundException {
        File file = new File(filePath);
        if (!file.exists()) {
            throw new FileNotFoundException("Serialized file not found: " + filePath);
        }

        try (ObjectInputStream ois = new ObjectInputStream(
                new BufferedInputStream(new FileInputStream(file)))) {
            return (T) ois.readObject();
        }
    }

    /**
     * Demonstrates Primitive Data Processing (Unit 6) using DataOutputStream.
     * Writes metadata header consisting of magic number, version, and record count.
     */
    public static void writePrimitiveMetadata(String filePath, int magic, double version, int recordCount) throws IOException {
        try (DataOutputStream dos = new DataOutputStream(
                new BufferedOutputStream(new FileOutputStream(filePath)))) {
            dos.writeInt(magic);
            dos.writeDouble(version);
            dos.writeInt(recordCount);
            dos.writeUTF("SCPM_METADATA_HEADER");
            dos.flush();
        }
    }

    /**
     * Demonstrates Primitive Data Processing (Unit 6) using DataInputStream.
     * Reads metadata header written by writePrimitiveMetadata.
     */
    public static Object[] readPrimitiveMetadata(String filePath) throws IOException {
        try (DataInputStream dis = new DataInputStream(
                new BufferedInputStream(new FileInputStream(filePath)))) {
            int magic = dis.readInt();
            double version = dis.readDouble();
            int recordCount = dis.readInt();
            String label = dis.readUTF();
            return new Object[] { magic, version, recordCount, label };
        }
    }
}
