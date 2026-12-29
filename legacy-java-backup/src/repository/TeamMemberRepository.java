package repository;

import model.Skill;
import model.TeamMember;

import java.sql.Connection;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.util.*;

/**
 * Repository for managing team member dynamic skill profiles and competence confidence.
 */
public class TeamMemberRepository {
    private final DatabaseConnection dbConn;
    private final UserRepository userRepository;

    public TeamMemberRepository(UserRepository userRepository) {
        this.dbConn = DatabaseConnection.getInstance();
        this.userRepository = userRepository;
    }

    public void updateSkill(int userId, Skill skill) {
        Optional<TeamMember> optMember = userRepository.findById(userId)
                .filter(u -> u instanceof TeamMember)
                .map(u -> (TeamMember) u);

        if (optMember.isPresent()) {
            TeamMember member = optMember.get();
            member.addSkill(skill);

            if (dbConn.isConnected()) {
                String sql = "INSERT INTO member_skills (user_id, skill_id, level, confidence) " +
                             "VALUES (?, ?, ?, ?) ON DUPLICATE KEY UPDATE level = ?, confidence = ?";
                try (Connection conn = dbConn.getConnection();
                     PreparedStatement ps = conn.prepareStatement(sql)) {
                    ps.setInt(1, userId);
                    ps.setInt(2, skill.getSkillId() > 0 ? skill.getSkillId() : 1);
                    ps.setInt(3, skill.getLevel());
                    ps.setDouble(4, skill.getConfidence());
                    ps.setInt(5, skill.getLevel());
                    ps.setDouble(6, skill.getConfidence());
                    ps.executeUpdate();
                } catch (SQLException e) {
                    System.err.println("Warning: Could not persist skill in DB: " + e.getMessage());
                }
            }
        }
    }

    public void incrementSkillConfidence(int userId, String skillName, double delta) {
        Optional<TeamMember> optMember = userRepository.findById(userId)
                .filter(u -> u instanceof TeamMember)
                .map(u -> (TeamMember) u);

        if (optMember.isPresent()) {
            TeamMember member = optMember.get();
            Skill skill = member.getSkill(skillName);
            if (skill != null) {
                skill.incrementConfidence(delta);
                updateSkill(userId, skill);
            }
        }
    }

    public Map<String, Skill> getMemberSkills(int userId) {
        return userRepository.findById(userId)
                .filter(u -> u instanceof TeamMember)
                .map(u -> ((TeamMember) u).getSkills())
                .orElse(Collections.emptyMap());
    }
}
