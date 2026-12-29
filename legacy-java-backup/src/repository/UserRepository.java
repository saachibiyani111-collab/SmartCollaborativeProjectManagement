package repository;

import model.*;
import exception.DatabaseOperationException;

import java.sql.*;
import java.util.*;
import java.util.concurrent.ConcurrentHashMap;

/**
 * Repository for User persistence supporting MySQL PreparedStatement execution
 * and in-memory dual cache synchronization for flawless offline operation.
 * Demonstrates Unit 6 (JDBC PreparedStatement, ResultSet) and Unit 3 (Polymorphic instantiation).
 */
public class UserRepository {
    private final DatabaseConnection dbConn;
    private final Map<Integer, User> userCache = new ConcurrentHashMap<>();
    private final Map<String, Integer> usernameIndex = new ConcurrentHashMap<>();
    private int nextId = 10;

    public UserRepository() {
        this.dbConn = DatabaseConnection.getInstance();
        seedDefaultUsers();
        syncFromDatabase();
    }

    private void seedDefaultUsers() {
        Admin admin = new Admin(1, "admin", "admin123", "System Administrator", "admin@campus.edu", true);
        ProjectManager manager = new ProjectManager(2, "manager", "manager123", "Priya Sharma", "priya.sharma@campus.edu", true);
        TeamMember aarav = new TeamMember(3, "aarav", "aarav123", "Aarav Patel", "aarav.patel@campus.edu", true);
        TeamMember meera = new TeamMember(4, "meera", "meera123", "Meera Sen", "meera.sen@campus.edu", true);
        TeamMember rohan = new TeamMember(5, "rohan", "rohan123", "Rohan Gupta", "rohan.gupta@campus.edu", true);
        TeamMember vikram = new TeamMember(6, "vikram", "vikram123", "Vikram Singh", "vikram.singh@campus.edu", true);

        // Add skills to members
        aarav.addSkill(new Skill(1, "Java", 5, "Backend", 4.8));
        aarav.addSkill(new Skill(2, "MySQL", 4, "Database", 4.5));
        aarav.addSkill(new Skill(7, "Testing", 3, "QA", 3.5));

        meera.addSkill(new Skill(3, "UI/UX", 5, "Frontend", 4.9));
        meera.addSkill(new Skill(1, "Java", 3, "Backend", 3.2));
        meera.addSkill(new Skill(8, "Documentation", 4, "Writing", 4.0));

        rohan.addSkill(new Skill(4, "Python", 5, "Backend", 4.9));
        rohan.addSkill(new Skill(5, "ML", 5, "Analytics", 4.8));
        rohan.addSkill(new Skill(2, "MySQL", 3, "Database", 3.0));

        vikram.addSkill(new Skill(6, "Cloud", 4, "Infrastructure", 4.2));
        vikram.addSkill(new Skill(1, "Java", 4, "Backend", 4.0));
        vikram.addSkill(new Skill(7, "Testing", 4, "QA", 4.1));

        putToCache(admin);
        putToCache(manager);
        putToCache(aarav);
        putToCache(meera);
        putToCache(rohan);
        putToCache(vikram);
    }

    private void putToCache(User user) {
        userCache.put(user.getUserId(), user);
        usernameIndex.put(user.getUsername().toLowerCase(), user.getUserId());
        if (user.getUserId() >= nextId) {
            nextId = user.getUserId() + 1;
        }
    }

    public synchronized void syncFromDatabase() {
        if (!dbConn.isConnected()) return;

        String query = "SELECT user_id, username, password_hash, full_name, email, role, is_available FROM users";
        try (Connection conn = dbConn.getConnection();
             PreparedStatement ps = conn.prepareStatement(query);
             ResultSet rs = ps.executeQuery()) {

            while (rs.next()) {
                int id = rs.getInt("user_id");
                String uname = rs.getString("username");
                String pass = rs.getString("password_hash");
                String name = rs.getString("full_name");
                String email = rs.getString("email");
                String roleStr = rs.getString("role");
                boolean avail = rs.getBoolean("is_available");

                User user;
                UserRole role = UserRole.valueOf(roleStr);
                switch (role) {
                    case ADMIN:
                        user = new Admin(id, uname, pass, name, email, avail);
                        break;
                    case PROJECT_MANAGER:
                        user = new ProjectManager(id, uname, pass, name, email, avail);
                        break;
                    case TEAM_MEMBER:
                    default:
                        user = new TeamMember(id, uname, pass, name, email, avail);
                        break;
                }
                putToCache(user);
            }
        } catch (SQLException e) {
            System.err.println("Notice: Using memory user repository cache. (" + e.getMessage() + ")");
        }
    }

    public Optional<User> authenticate(String username, String password) {
        if (username == null || password == null) return Optional.empty();

        if (dbConn.isConnected()) {
            String sql = "SELECT user_id, username, password_hash, full_name, email, role, is_available FROM users WHERE username = ?";
            try (Connection conn = dbConn.getConnection();
                 PreparedStatement ps = conn.prepareStatement(sql)) {
                ps.setString(1, username);
                try (ResultSet rs = ps.executeQuery()) {
                    if (rs.next()) {
                        String passHash = rs.getString("password_hash");
                        if (passHash.equals(password)) {
                            int id = rs.getInt("user_id");
                            return Optional.ofNullable(findById(id).orElse(null));
                        }
                    }
                }
            } catch (SQLException e) {
                // Fallback to cache
            }
        }

        Integer cachedId = usernameIndex.get(username.trim().toLowerCase());
        if (cachedId != null) {
            User user = userCache.get(cachedId);
            if (user != null && user.verifyPassword(password)) {
                return Optional.of(user);
            }
        }
        return Optional.empty();
    }

    public Optional<User> findById(int userId) {
        return Optional.ofNullable(userCache.get(userId));
    }

    public Optional<User> findByUsername(String username) {
        if (username == null) return Optional.empty();
        Integer id = usernameIndex.get(username.trim().toLowerCase());
        if (id != null) {
            return Optional.ofNullable(userCache.get(id));
        }
        return Optional.empty();
    }

    public List<User> findAll() {
        return new ArrayList<>(userCache.values());
    }

    public List<TeamMember> findAllTeamMembers() {
        List<TeamMember> members = new ArrayList<>();
        for (User u : userCache.values()) {
            if (u instanceof TeamMember) {
                members.add((TeamMember) u);
            }
        }
        return members;
    }

    public synchronized User save(User user) {
        if (user.getUserId() <= 0) {
            user.setUserId(nextId++);
        }

        if (dbConn.isConnected()) {
            String sql = "INSERT INTO users (user_id, username, password_hash, full_name, email, role, is_available) " +
                         "VALUES (?, ?, ?, ?, ?, ?, ?) ON DUPLICATE KEY UPDATE full_name=?, email=?, is_available=?";
            try (Connection conn = dbConn.getConnection();
                 PreparedStatement ps = conn.prepareStatement(sql)) {
                ps.setInt(1, user.getUserId());
                ps.setString(2, user.getUsername());
                ps.setString(3, user.getPasswordHash());
                ps.setString(4, user.getFullName());
                ps.setString(5, user.getEmail());
                ps.setString(6, user.getRole().name());
                ps.setBoolean(7, user.isAvailable());
                ps.setString(8, user.getFullName());
                ps.setString(9, user.getEmail());
                ps.setBoolean(10, user.isAvailable());
                ps.executeUpdate();
            } catch (SQLException e) {
                throw new DatabaseOperationException("Failed to persist user: " + e.getMessage(), e);
            }
        }

        putToCache(user);
        return user;
    }

    public synchronized void updateAvailability(int userId, boolean available) {
        User u = userCache.get(userId);
        if (u != null) {
            u.setAvailable(available);
        }

        if (dbConn.isConnected()) {
            String sql = "UPDATE users SET is_available = ? WHERE user_id = ?";
            try (Connection conn = dbConn.getConnection();
                 PreparedStatement ps = conn.prepareStatement(sql)) {
                ps.setBoolean(1, available);
                ps.setInt(2, userId);
                ps.executeUpdate();
            } catch (SQLException e) {
                System.err.println("Warning: Could not update availability in DB: " + e.getMessage());
            }
        }
    }

    public synchronized void delete(int userId) {
        User u = userCache.remove(userId);
        if (u != null) {
            usernameIndex.remove(u.getUsername().toLowerCase());
        }

        if (dbConn.isConnected()) {
            String sql = "DELETE FROM users WHERE user_id = ?";
            try (Connection conn = dbConn.getConnection();
                 PreparedStatement ps = conn.prepareStatement(sql)) {
                ps.setInt(1, userId);
                ps.executeUpdate();
            } catch (SQLException e) {
                throw new DatabaseOperationException("Failed to delete user: " + e.getMessage(), e);
            }
        }
    }
}
