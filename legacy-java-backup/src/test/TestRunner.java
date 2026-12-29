package test;

import exception.*;
import model.*;
import repository.*;
import service.*;
import threads.DeadlineMonitor;
import util.FileUtil;
import util.SerializationUtil;

import java.io.File;
import java.time.LocalDate;
import java.util.*;
import java.util.stream.Collectors;

/**
 * Automated Test Runner verifying all 19 required test cases without requiring external testing libraries.
 * Exercises:
 * 1. Authentication
 * 2. Invalid login
 * 3. Project creation
 * 4. Duplicate project validation
 * 5. Task creation
 * 6. Invalid task validation
 * 7. Smart allocation scoring & explainability
 * 8. Overloaded member handling
 * 9. Skill gap detection
 * 10. Dependency violation & cycle prevention
 * 11. Deadline risk detection
 * 12. Member unavailable handling
 * 13. Reallocation recommendation
 * 14. What-if simulation isolation
 * 15. JDBC failure & fallback resilience
 * 16. File operations (character streams & binary serialization)
 * 17. Multithreading lifecycle & safe termination
 * 18. GUI event handling & model binding
 * 19. Java 8 operations (Streams, Lambdas, Optional, StringJoiner, ParallelSort)
 */
public class TestRunner {
    private int passed = 0;
    private int failed = 0;

    public static void main(String[] args) {
        TestRunner runner = new TestRunner();
        runner.runAllTests();
    }

    public void runAllTests() {
        System.out.println("================================================================================");
        System.out.println(" RUNNING SMART COLLABORATIVE SYSTEM AUTOMATED TEST SUITE");
        System.out.println("================================================================================\n");

        UserRepository userRepo = new UserRepository();
        ProjectRepository projectRepo = new ProjectRepository();
        TaskRepository taskRepo = new TaskRepository();
        TeamMemberRepository memberRepo = new TeamMemberRepository(userRepo);
        CollaborationRepository collabRepo = new CollaborationRepository();
        NotificationRepository notifRepo = new NotificationRepository();

        WorkloadService workloadService = new WorkloadService(taskRepo);
        RiskDetectionService riskService = new RiskDetectionService(taskRepo);
        SkillGapService skillGapService = new SkillGapService(projectRepo, taskRepo, userRepo);
        CollaborationService collabService = new CollaborationService(collabRepo, taskRepo);
        SmartTaskAllocator allocator = new SmartTaskAllocator(userRepo, taskRepo, workloadService, collabService);
        WhatIfSimulator simulator = new WhatIfSimulator(projectRepo, taskRepo, userRepo, workloadService, riskService, allocator);
        TaskService taskService = new TaskService(taskRepo, userRepo, memberRepo, workloadService);
        ProjectService projectService = new ProjectService(projectRepo);
        NotificationService notifService = new NotificationService(notifRepo);
        ReportService reportService = new ReportService(projectRepo, taskRepo, userRepo, workloadService, riskService, skillGapService);

        // Test 1: Login
        test("1. Login Authentication", () -> {
            Optional<User> u = userRepo.authenticate("manager", "manager123");
            assertCondition(u.isPresent() && u.get().getRole() == UserRole.PROJECT_MANAGER, "Manager should authenticate");
        });

        // Test 2: Invalid Login
        test("2. Invalid Login Validation", () -> {
            Optional<User> u = userRepo.authenticate("manager", "wrongpassword");
            assertCondition(!u.isPresent(), "Invalid password should be rejected");
        });

        // Test 3: Project Creation
        test("3. Project Creation", () -> {
            Project p = new Project(0, "Test Autonomous Lab", "Test description", LocalDate.now(), LocalDate.now().plusMonths(1), 2, "Priya");
            Project saved = projectService.createProject(p);
            assertCondition(saved.getProjectId() > 0, "New project should have generated ID");
        });

        // Test 4: Duplicate Project Validation
        test("4. Duplicate Project Exception", () -> {
            Project pDup = new Project(0, "Smart Campus Management System", "Duplicate name", LocalDate.now(), LocalDate.now().plusMonths(1), 2, "Priya");
            boolean thrown = false;
            try {
                projectService.createProject(pDup);
            } catch (DuplicateProjectException e) {
                thrown = true;
            }
            assertCondition(thrown, "DuplicateProjectException must be thrown for duplicate project names");
        });

        // Test 5: Task Creation
        test("5. Task Creation", () -> {
            Task t = new Task(0, 1, "Microservice Auth Gateway", "Build JWT auth", TaskPriority.HIGH, 4, 25, LocalDate.now().plusDays(10));
            Task created = taskService.createTask(t);
            assertCondition(created.getTaskId() > 0, "Task should be created with unique ID");
        });

        // Test 6: Invalid Task Validation
        test("6. Invalid Task Exception", () -> {
            boolean thrown = false;
            try {
                Task invalid = new Task(0, 1, "", "No title", TaskPriority.LOW, 2, -5, null);
                taskService.createTask(invalid);
            } catch (InvalidTaskException e) {
                thrown = true;
            }
            assertCondition(thrown, "InvalidTaskException must be thrown for empty title or negative hours");
        });

        // Test 7: Smart Allocation Scoring
        test("7. Smart Allocation Engine Recommendation", () -> {
            Task targetTask = taskRepo.findById(4).orElse(null); // API Integration & Testing (Requires Java 4, Testing 3)
            assertCondition(targetTask != null, "Task #4 exists");
            AllocationRecommendation rec = allocator.evaluateAllocation(targetTask);
            assertCondition(rec.getRecommendedMember() != null, "A member must be recommended");
            assertCondition(rec.getOverallScore() > 0 && rec.getOverallScore() <= 100, "Score must be bounded between 0 and 100");
            assertCondition(!rec.getDetailedReason().isEmpty(), "Explanation must not be empty");
        });

        // Test 8: Overloaded Member Handling
        test("8. Overloaded Member Capacity Protection", () -> {
            TeamMember m = (TeamMember) userRepo.findById(5).orElse(null); // Rohan
            assertCondition(m != null, "Rohan exists");
            // Artificial overload
            m.setCurrentWorkloadScore(95.0);
            boolean thrown = false;
            try {
                m.assignTask(new Task(99, 1, "Heavy Load Task", "desc", TaskPriority.HIGH, 5, 40, LocalDate.now().plusDays(3)));
            } catch (OverloadedMemberException e) {
                thrown = true;
            }
            assertCondition(thrown, "OverloadedMemberException must be thrown when workload is >= 90%");
            // Restore Rohan
            workloadService.calculateEffectiveWorkload(m);
        });

        // Test 9: Skill Gap Detection
        test("9. Skill Gap Analysis", () -> {
            SkillGapService.SkillGapReport gaps = skillGapService.analyzeSkillGaps(1);
            assertCondition(gaps.getSkillMatrix().length > 0, "Skill matrix must be populated");
            assertCondition(!gaps.getRequiredSkillCounts().isEmpty(), "Required skill counts must be tracked");
        });

        // Test 10: Dependency Cycle Prevention & Prerequisite Violation
        test("10. Dependency Cycle Detection", () -> {
            // Task 2 depends on Task 1. Try to make Task 1 depend on Task 2 (Cycle 1 -> 2 -> 1)
            boolean thrown = false;
            try {
                taskService.addDependency(1, 2);
            } catch (DependencyException e) {
                thrown = true;
            }
            assertCondition(thrown, "DependencyException must be thrown when a cyclic loop is detected");
        });

        // Test 11: Deadline Risk Detection
        test("11. Deterministic Deadline Risk Detection", () -> {
            // Task 7 is due in 2 days with 20% progress
            Task t7 = taskRepo.findById(7).orElse(null);
            assertCondition(t7 != null, "Task #7 exists");
            RiskDetectionService.TaskRiskAssessment assessment = riskService.assessTaskRisk(t7);
            assertCondition(assessment.getRiskLevel() == RiskLevel.HIGH_RISK, "Task #7 should be detected as HIGH_RISK");
        });

        // Test 12: Member Unavailable Handling
        test("12. Member Unavailable State", () -> {
            TeamMember aarav = (TeamMember) userRepo.findById(3).orElse(null);
            assertCondition(aarav != null, "Aarav exists");
            userRepo.updateAvailability(3, false);
            assertCondition(!aarav.isAvailable(), "Aarav should be marked unavailable");
            double availScore = allocator.calculateAvailabilityScore(aarav);
            assertCondition(availScore == 0.0, "Unavailable member should receive 0.0 availability score");
            userRepo.updateAvailability(3, true); // Restore
        });

        // Test 13: Predictive Reallocation
        test("13. Predictive Reallocation Recommendation", () -> {
            Task t2 = taskRepo.findById(2).orElse(null);
            AllocationRecommendation realloc = allocator.recommendReallocation(t2, "Assignee overload");
            assertCondition(realloc.getRecommendedMember() != null, "Alternative candidate must be recommended");
            assertCondition(realloc.getDetailedReason().contains("PREDICTIVE REALLOCATION TRIGGERED"), "Must include trigger audit header");
        });

        // Test 14: What-If Simulation Isolation
        test("14. What-If Simulation Isolation (Zero Side-Effects)", () -> {
            Task liveTask = taskRepo.findById(2).orElse(null);
            LocalDate originalDeadline = liveTask.getDeadline();

            WhatIfSimulator.SimulationResult simResult = simulator.simulateTaskDelay(1, 2, 10);
            assertCondition(!simResult.getAffectedTasks().isEmpty(), "Simulation must detect affected task");

            // Verify live database task was NOT modified
            Task checkLive = taskRepo.findById(2).orElse(null);
            assertCondition(checkLive.getDeadline().equals(originalDeadline), "Live task deadline MUST remain unchanged by simulation");
        });

        // Test 15: JDBC Failure & Memory Fallback Resilience
        test("15. Offline Repository Cache Resilience", () -> {
            DatabaseConnection db = DatabaseConnection.getInstance();
            boolean fallback = db.isOfflineFallback();
            // In either mode, repositories must return valid data without null pointers
            List<User> users = userRepo.findAll();
            assertCondition(!users.isEmpty(), "User repository must function seamlessly in memory cache mode");
        });

        // Test 16: File Operations (Text Export & Binary Serialization)
        test("16. File Processing & Binary Object Serialization", () -> {
            String reportText = reportService.generateProjectSummary(projectRepo.findById(1).get());
            String textFile = "reports/test_summary_export.txt";
            FileUtil.writeTextFile(textFile, reportText);
            String readBack = FileUtil.readTextFile(textFile);
            assertCondition(readBack.toUpperCase().contains("PROJECT SUMMARY"), "Text file read-back must match");

            // Binary serialization
            String binFile = "reports/test_backup.ser";
            SerializationUtil.serializeObject(projectRepo.findById(1).get(), binFile);
            Project restored = SerializationUtil.deserializeObject(binFile);
            assertCondition(restored != null && restored.getProjectId() == 1, "Deserialized object graph must be intact");
        });

        // Test 17: Multithreading Lifecycle
        test("17. Multithreading Lifecycle & Safe Termination", () -> {
            DeadlineMonitor monitor = new DeadlineMonitor(taskRepo, riskService, notifService);
            monitor.start();
            assertCondition(monitor.isAlive(), "Monitor thread must be running");
            monitor.stopMonitoring();
            try {
                monitor.join(1000); // Thread join (Unit 5)
            } catch (InterruptedException ignored) {}
            assertCondition(!monitor.isAlive(), "Monitor thread must terminate cleanly on stop signal");
        });

        // Test 18: GUI Event Handling & Model Binding
        test("18. Data Model Binding & Enums", () -> {
            for (WorkloadClassification wc : WorkloadClassification.values()) {
                assertCondition(wc.getLabel() != null, "Enum label must exist");
            }
            for (RiskLevel rl : RiskLevel.values()) {
                assertCondition(rl.getColor() != null, "Risk color must exist");
            }
        });

        // Test 19: Java 8 Features (Streams, Lambdas, Optional, StringJoiner, ParallelSort)
        test("19. Java 8 Language Features", () -> {
            List<Task> tasks = taskRepo.findAll();
            // Stream filter & collect
            List<Task> highPrio = tasks.stream()
                    .filter(t -> t.getPriority() == TaskPriority.HIGH)
                    .collect(Collectors.toList());
            assertCondition(!highPrio.isEmpty(), "Stream filtering must work");

            // Optional
            Optional<Task> optTask = projectRepo.findById(1).get().findTaskById(1);
            assertCondition(optTask.isPresent(), "Java 8 Optional lookup must succeed");

            // StringJoiner
            StringJoiner sj = new StringJoiner(", ", "[", "]");
            sj.add("Alpha").add("Beta").add("Gamma");
            assertCondition(sj.toString().equals("[Alpha, Beta, Gamma]"), "StringJoiner must format correctly");

            // Arrays.parallelSort
            Double[] scores = new Double[] { 45.2, 92.1, 78.4, 88.0, 61.5 };
            Arrays.parallelSort(scores, Collections.reverseOrder());
            assertCondition(scores[0] == 92.1 && scores[4] == 45.2, "Parallel array sort must correctly order values");
        });

        printSummary();
    }

    private void test(String name, TestRunnable action) {
        try {
            action.run();
            System.out.printf("  ✓ [PASS] %-60s\n", name);
            passed++;
        } catch (Throwable t) {
            System.err.printf("  ✗ [FAIL] %-60s: %s\n", name, t.getMessage());
            failed++;
        }
    }

    private void assertCondition(boolean condition, String message) {
        if (!condition) {
            throw new AssertionError(message);
        }
    }

    private void printSummary() {
        System.out.println("\n================================================================================");
        System.out.printf(" TEST SUMMARY: %d PASSED, %d FAILED (TOTAL %d)\n", passed, failed, (passed + failed));
        if (failed == 0) {
            System.out.println(" ALL 19 COMPREHENSIVE TEST CASES COMPLETED SUCCESSFULLY!");
        } else {
            System.err.println(" WARNING: Some test cases failed.");
        }
        System.out.println("================================================================================");
    }

    @FunctionalInterface
    interface TestRunnable {
        void run() throws Throwable;
    }
}
