# Java OOP Syllabus Mapping & Viva Guide

This document maps all core Object-Oriented Programming (OOP) syllabus concepts (Units 1 through 6 and Java 8 features) directly to the concrete classes, methods, and architectural components implemented in the **Smart Collaborative Project Management and Task Allocation System**.

---

## Comprehensive Concept Mapping Table

| Unit | OOP Concept | Class / Interface | Feature / Code Artifact | Academic Purpose & Justification |
| :--- | :--- | :--- | :--- | :--- |
| **Unit 1** | Encapsulation | `Task`, `Skill`, `User` | Private fields with public getters/setters | Protects entity internal state from unauthorized external mutation. |
| **Unit 1** | `this` Reference | `User.java`, `Task.java` | `this.userId = userId;` constructor chaining `this(...)` | Resolves variable shadowing and reuses constructor initialization logic. |
| **Unit 1** | Static Variables | `User.java` | `private static int userCounter;` | Maintains class-level state across all user instances. |
| **Unit 1** | Static Methods | `User.java`, `DateUtil.java` | `User.getUserCounter()`, `DateUtil.formatDate()` | Utility operations that operate at class level without requiring object instance. |
| **Unit 1** | Static Initialization Block | `DatabaseConnection`, `User` | `static { SYSTEM_PREFIX = "SCPM-USR-"; }` | Runs once when the class is loaded to initialize static resources and load drivers. |
| **Unit 1** | Instance Initialization Block | `User.java`, `Skill.java`, `Task.java` | `{ this.createdAt = LocalDateTime.now(); }` | Common code executed before any constructor runs for consistent timestamping. |
| **Unit 1** | Default vs Parameterized Constructor | `Skill.java`, `Task.java`, `Project.java` | `public Skill()` vs `public Skill(int, String, int)` | Supports both uninitialized bean instantiation and complete attribute seeding. |
| **Unit 2** | Method Overloading | `User.java`, `Task.java` | `verifyPassword(String)` vs `verifyPassword(char[])`; `updateProgress(int)` vs `updateProgress(int, TaskStatus)` | Provides multiple ergonomic method signatures for the same logical operation (Compile-time / Static Polymorphism). |
| **Unit 2** | Static Binding | `User.java` | Private & static method calls resolved at compile-time | Demonstrates early binding based on reference type. |
| **Unit 2** | Method Hiding | `Admin.java`, `ProjectManager.java` | `public static String getDefaultRoleDescription()` | Declaring the same static method in subclasses hides parent class static implementation. |
| **Unit 2** | `final` Methods | `WorkloadService.java`, `User.java` | `final double calculateEffectiveWorkload()`, `final String getIdentityInfo()` | Prevents critical workload calculation algorithms and identity generation from being overridden. |
| **Unit 2** | Passing & Returning Objects | `TaskService.java`, `SmartTaskAllocator.java` | `evaluateAllocation(Task task)` returns `AllocationRecommendation` | Object composition and modular information transfer between layers. |
| **Unit 2** | Arrays | `User.java` | `String[] getRolePermissions()` | Returns fixed collections of authorization permission tokens. |
| **Unit 2** | Multidimensional Arrays | `SkillGapService.java` | `double[][] skillMatrix` | Models a 2D matrix of team members (rows) vs technical skills (columns). |
| **Unit 2** | `java.util.Arrays` | `SmartTaskAllocator.java` | `Arrays.parallelSort(scoresArray)` | High-performance sorting of candidate scoring structures. |
| **Unit 2** | String vs StringBuilder | `ReportService.java`, `User.java` | `StringBuilder sb = new StringBuilder();` | Efficient heap-friendly text buffer manipulation for extensive report generation. |
| **Unit 3** | Inheritance Hierarchy | `User` $\rightarrow$ `Admin`, `ProjectManager`, `TeamMember` | `public class Admin extends User` | Code reuse and logical modeling of system user roles. |
| **Unit 3** | `super` Keyword | `Admin.java`, `TeamMember.java` | `super(userId, username, passwordHash, ...)` | Invokes parent class constructors and parent methods within derived classes. |
| **Unit 3** | Method Overriding & Dynamic Binding | `User` subclasses | `@Override public String getDashboardTitle()` | Runtime polymorphism where the JVM dynamically dispatches to the derived implementation. |
| **Unit 3** | Base / Derived References | `MainFrame.java`, `UserRepository.java` | `User u = new TeamMember(...);` | Polymorphic collection handling and role-agnostic user storage. |
| **Unit 4** | Abstract Class | `User.java` | `public abstract class User` | Defines a common template with abstract methods (`getDashboardTitle()`) that subclasses must fulfill. |
| **Unit 4** | Interfaces | `TaskAssignable`, `ReportGenerator`, `ScoringStrategy` | `public interface TaskAssignable` | Contract-based programming specifying required operations without prescribing implementation. |
| **Unit 4** | Difference: Interface vs Abstract Class | `User` vs `TaskAssignable` | `User` holds state and constructor; `TaskAssignable` defines assignability capability | Illustrated in system design: entities can extend only one abstract class but implement multiple interfaces. |
| **Unit 4** | Nested Interface | `TaskAssignable.java` | `public interface AvailabilityValidator` | Groups domain-specific validation contracts directly inside the enclosing interface. |
| **Unit 4** | Static Nested Class | `AllocationRecommendation.java` | `public static class CandidateScore` | Co-locates helper data structure without holding an implicit reference to outer instance. |
| **Unit 4** | Inner Class | `WorkloadPanel.java`, `MainFrame.java` | Anonymous inner classes for `TableCellRenderer` and `WindowAdapter` | Event handlers and custom renderers tightly coupled to enclosing UI panels. |
| **Unit 5** | Checked Exceptions | `exception.TaskNotFoundException`, `exception.DependencyException` | `extends Exception` | Enforces explicit compile-time handling for recoverable domain business rule violations. |
| **Unit 5** | Unchecked Exceptions | `exception.DatabaseOperationException` | `extends RuntimeException` | Captures fatal or unexpected database connection failures without polluting business signatures. |
| **Unit 5** | `try`, `catch`, `finally`, `throw`, `throws` | `TaskService.java`, `ReportsPanel.java` | Try-with-resources blocks and explicit `throw new DependencyException(...)` | Safe exception propagation, resource cleanup, and domain validation. |
| **Unit 5** | Collections Framework | Model and Repository layers | `ArrayList`, `HashMap`, `HashSet`, `ConcurrentHashMap`, `Collections.sort()` | Rich data structures for tasks, skill lookups, prerequisite sets, and thread-safe caches. |
| **Unit 5** | Multithreading (Lifecycle, Priority) | `DeadlineMonitor.java` | `extends Thread`, `setPriority(Thread.NORM_PRIORITY)` | Safe background daemon thread scanning approaching deadlines without blocking the GUI. |
| **Unit 5** | Multithreading (`Runnable` Interface) | `NotificationMonitor.java` | `implements Runnable`, `Thread workerThread` | Contrasts `extends Thread` vs `implements Runnable` for periodic unread alert polling. |
| **Unit 6** | Character Streams (File Processing) | `FileUtil.java`, `ReportService.java` | `BufferedReader`, `BufferedWriter`, `FileWriter` | Formatted plain-text export and reading of project analytics reports. |
| **Unit 6** | Primitive Data Streams | `SerializationUtil.java` | `DataOutputStream`, `DataInputStream` | Binary serialization of primitive metadata headers (`magic`, `version`, `recordCount`). |
| **Unit 6** | Object Serialization | `SerializationUtil.java`, `Project.java` | `ObjectOutputStream`, `ObjectInputStream`, `Serializable` | Complete object graph persistence and backup restoration. |
| **Unit 6** | JDBC & PreparedStatement | `UserRepository.java`, `TaskRepository.java` | `conn.prepareStatement(...)`, `ps.setString(1, ...)` | Secure SQL execution preventing SQL injection attacks. |
| **Unit 6** | JDBC Transactions | `DatabaseConnection.java` | `conn.setAutoCommit(false); conn.commit(); conn.rollback();` | Ensures ACID compliance across multi-table batch operations. |
| **Unit 6** | Swing GUI Components & Layouts | `MainFrame.java`, GUI panels | `JFrame`, `JPanel`, `CardLayout`, `JTable`, `JSlider`, `BorderLayout`, `GridLayout` | Robust college-desktop user interface with clean card-switching and event handling. |
| **Java 8** | Lambda Expressions | `MainFrame.java`, `TestRunner.java` | `btn.addActionListener(e -> ...);` | Clean functional callbacks without verbose boilerplate code. |
| **Java 8** | Functional Interfaces | `ScoringStrategy.java` | `@FunctionalInterface public interface ScoringStrategy` | Functional contract enabling runtime custom strategy injection via Lambdas. |
| **Java 8** | Stream API | `Project.java`, `ReportService.java` | `tasks.stream().filter(Task::isCompleted).count()` | Declarative functional filtering, mapping, and metric aggregations. |
| **Java 8** | `Optional<T>` | `UserRepository.java`, `Project.java` | `Optional<User> authenticate(...)`, `Optional<Task> findTaskById(...)` | Expressive null-safe lookups preventing `NullPointerException`. |
| **Java 8** | `StringJoiner` | `ReportService.java` | `StringJoiner sj = new StringJoiner(", ");` | Formats comma-separated member rosters and structured metadata headers. |
| **Java 8** | `Arrays.parallelSort` | `SmartTaskAllocator.java` | `Arrays.parallelSort(scoresArray);` | Multi-core parallel array sorting of candidate fitness records. |
| **Java 8** | Default & Static Interface Methods | `ReportGenerator.java`, `ScoringStrategy.java` | `static String formatReportHeader(...)`, `default String getReportFooter(...)` | Interface evolution with shared default formatting and static utility helpers. |

---

## Key Viva Questions and Answers

### Q1: Why did you model `User` as an abstract class instead of an interface?
**A:** `User` has common state attributes (`userId`, `username`, `passwordHash`, `email`, `available`, `createdAt`) and shared implementation logic (`verifyPassword`, constructor initialization). In Java, interfaces cannot maintain non-static instance state or provide constructors. `User` acts as the base abstract class, while capability contracts like `TaskAssignable` and `ReportGenerator` are modeled as interfaces.

### Q2: How does the Smart Task Allocation Engine demonstrate Runtime Polymorphism?
**A:** When `SmartTaskAllocator` evaluates candidates, it handles candidates through the `User` or `TeamMember` reference. Depending on the concrete subclass instance, methods like `getRole()`, `getDashboardTitle()`, and `canManageProjects()` execute dynamically bound implementations specific to `Admin`, `ProjectManager`, or `TeamMember`.

### Q3: What is the difference between Checked and Unchecked Exceptions in your system?
**A:**
* **Checked Exceptions** (`TaskNotFoundException`, `DependencyException`, `OverloadedMemberException`) inherit from `java.lang.Exception`. They represent anticipated domain conditions that callers are required to handle (e.g., displaying a warning modal when a prerequisite is incomplete).
* **Unchecked Exceptions** (`DatabaseOperationException`) inherit from `RuntimeException`. They represent systemic failures (e.g., unexpected SQL syntax errors) that callers cannot meaningfully recover from without aborting the transaction.

### Q4: How is Multithreading safely managed?
**A:** Background monitors (`DeadlineMonitor`, `NotificationMonitor`, `ProgressMonitor`) are marked as daemon threads (`setDaemon(true)`) and employ `volatile boolean running` flags. When the main window closes, `windowClosing` signals all threads and calls `interrupt()`, ensuring no orphaned zombie threads remain active.
