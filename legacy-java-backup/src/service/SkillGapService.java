package service;

import model.Project;
import model.Skill;
import model.Task;
import model.TeamMember;
import repository.ProjectRepository;
import repository.TaskRepository;
import repository.UserRepository;

import java.util.*;

/**
 * Service analyzing skill availability vs project skill demands.
 * Demonstrates Unit 2 (Multidimensional Arrays: double[][] skillMatrix)
 * and comprehensive gap & capacity detection.
 */
public class SkillGapService {
    private final ProjectRepository projectRepository;
    private final TaskRepository taskRepository;
    private final UserRepository userRepository;

    public SkillGapService(ProjectRepository projectRepository, TaskRepository taskRepository, UserRepository userRepository) {
        this.projectRepository = projectRepository;
        this.taskRepository = taskRepository;
        this.userRepository = userRepository;
    }

    public static class SkillGapReport {
        private final List<String> missingSkills = new ArrayList<>();
        private final List<String> underCapacitySkills = new ArrayList<>();
        private final Map<String, Integer> requiredSkillCounts = new LinkedHashMap<>();
        private final Map<String, Integer> availableSkillProficientCounts = new LinkedHashMap<>();
        private final String[] skillNames;
        private final String[] memberNames;
        private final double[][] skillMatrix; // Multidimensional array (Unit 2)

        public SkillGapReport(String[] skillNames, String[] memberNames, double[][] skillMatrix) {
            this.skillNames = skillNames;
            this.memberNames = memberNames;
            this.skillMatrix = skillMatrix;
        }

        public List<String> getMissingSkills() {
            return missingSkills;
        }

        public List<String> getUnderCapacitySkills() {
            return underCapacitySkills;
        }

        public Map<String, Integer> getRequiredSkillCounts() {
            return requiredSkillCounts;
        }

        public Map<String, Integer> getAvailableSkillProficientCounts() {
            return availableSkillProficientCounts;
        }

        public String[] getSkillNames() {
            return skillNames;
        }

        public String[] getMemberNames() {
            return memberNames;
        }

        public double[][] getSkillMatrix() {
            return skillMatrix;
        }

        public boolean hasGaps() {
            return !missingSkills.isEmpty() || !underCapacitySkills.isEmpty();
        }
    }

    /**
     * Evaluates skill gaps and insufficient capacity for the given project.
     * Builds and uses a multidimensional array (double[][]) to evaluate team member skill levels.
     */
    public SkillGapReport analyzeSkillGaps(int projectId) {
        List<Task> tasks = taskRepository.findByProject(projectId);
        List<TeamMember> allMembers = userRepository.findAllTeamMembers();

        // 1. Gather all unique required skills across tasks
        Map<String, Integer> taskSkillDemands = new LinkedHashMap<>();
        for (Task t : tasks) {
            for (Skill s : t.getRequiredSkills()) {
                String sName = s.getName().trim();
                taskSkillDemands.put(sName, taskSkillDemands.getOrDefault(sName, 0) + 1);
            }
        }

        String[] skillNames = taskSkillDemands.keySet().toArray(new String[0]);
        String[] memberNames = allMembers.stream().map(TeamMember::getFullName).toArray(String[]::new);

        // Multidimensional array (Unit 2): rows = members, cols = skills
        double[][] skillMatrix = new double[allMembers.size()][skillNames.length];

        for (int i = 0; i < allMembers.size(); i++) {
            TeamMember m = allMembers.get(i);
            for (int j = 0; j < skillNames.length; j++) {
                Skill s = m.getSkill(skillNames[j]);
                skillMatrix[i][j] = (s != null) ? s.getLevel() : 0.0;
            }
        }

        SkillGapReport report = new SkillGapReport(skillNames, memberNames, skillMatrix);

        // 2. Identify missing skills and insufficient capacity
        for (int j = 0; j < skillNames.length; j++) {
            String skill = skillNames[j];
            int requiredTaskCount = taskSkillDemands.get(skill);
            report.requiredSkillCounts.put(skill, requiredTaskCount);

            int proficientMembersCount = 0;
            for (int i = 0; i < allMembers.size(); i++) {
                if (skillMatrix[i][j] >= 3.0) { // Level 3 or higher considered proficient
                    proficientMembersCount++;
                }
            }
            report.availableSkillProficientCounts.put(skill, proficientMembersCount);

            if (proficientMembersCount == 0) {
                report.missingSkills.add(skill + " (Required by " + requiredTaskCount + " task(s), but no team member possesses this skill)");
            } else if (proficientMembersCount == 1 && requiredTaskCount >= 3) {
                report.underCapacitySkills.add(skill + " (High bottleneck risk: only 1 member possesses this skill, but " + requiredTaskCount + " tasks demand it)");
            }
        }

        return report;
    }
}
