package service;

import exception.DuplicateProjectException;
import model.Project;
import repository.ProjectRepository;

import java.util.List;
import java.util.Optional;

/**
 * Service managing project lifecycles, team member association, and milestone scheduling.
 */
public class ProjectService {
    private final ProjectRepository projectRepository;

    public ProjectService(ProjectRepository projectRepository) {
        this.projectRepository = projectRepository;
    }

    public Project createProject(Project project) throws DuplicateProjectException {
        if (project == null || project.getName() == null || project.getName().trim().isEmpty()) {
            throw new IllegalArgumentException("Project name cannot be empty.");
        }

        Optional<Project> existing = projectRepository.findByName(project.getName().trim());
        if (existing.isPresent()) {
            throw new DuplicateProjectException(project.getName().trim());
        }

        if (project.getDeadline() != null && project.getStartDate() != null &&
            project.getDeadline().isBefore(project.getStartDate())) {
            throw new IllegalArgumentException("Project deadline cannot be earlier than start date.");
        }

        return projectRepository.save(project);
    }

    public Project updateProject(Project project) {
        return projectRepository.save(project);
    }

    public void addMember(int projectId, int userId) {
        projectRepository.addMemberToProject(projectId, userId);
    }

    public void removeMember(int projectId, int userId) {
        projectRepository.removeMemberFromProject(projectId, userId);
    }

    public Optional<Project> getProject(int projectId) {
        return projectRepository.findById(projectId);
    }

    public List<Project> getAllProjects() {
        return projectRepository.findAll();
    }

    public void deleteProject(int projectId) {
        projectRepository.delete(projectId);
    }
}
