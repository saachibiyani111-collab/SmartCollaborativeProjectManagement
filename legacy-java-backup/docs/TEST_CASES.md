# Comprehensive Automated Test Cases & Verification Report

The system includes a dedicated automated test suite (`test.TestRunner`) that programmatically validates all 19 required functional, algorithmic, and architectural requirements without third-party test dependencies.

---

## Test Execution Command
From the project root directory:
```bash
java -cp "bin;lib/mysql-connector-j-9.7.0.jar;resources" test.TestRunner
```

---

## Test Case Specifications & Results Summary

| # | Test Case Identifier | Objective & Verification Criteria | Input Data | Expected Behavior | Actual Status |
| :-: | :--- | :--- | :--- | :--- | :-: |
| **1** | `testLoginAuthentication` | Authenticates valid credentials and verifies role permissions. | `user: manager`, `pass: manager123` | Returns `Optional<User>` instance with `PROJECT_MANAGER` role. | **PASS** |
| **2** | `testInvalidLoginValidation` | Rejects incorrect password for registered user. | `user: manager`, `pass: wrong` | Returns `Optional.empty()` without throwing unhandled exceptions. | **PASS** |
| **3** | `testProjectCreation` | Persists a new project with start and target dates. | `name: "Test Autonomous Lab"` | Creates project with generated positive integer ID. | **PASS** |
| **4** | `testDuplicateProjectException` | Prevents duplicate project name collisions. | `name: "Smart Campus Management System"` | Throws checked `DuplicateProjectException`. | **PASS** |
| **5** | `testTaskCreation` | Verifies task creation with complexity and priority. | `title: "Microservice Auth Gateway"` | Successfully generates unique task ID and links to project. | **PASS** |
| **6** | `testInvalidTaskException` | Validates input bounds for task creation. | `title: ""`, `hours: -5` | Throws checked `InvalidTaskException`. | **PASS** |
| **7** | `testSmartAllocationRecommendation` | Evaluates adaptive multi-factor candidate scoring. | Task #4 (*API Integration & Testing*) | Returns ranked candidates, winner identified, score bounded in $[0, 100]$, detailed explanation generated. | **PASS** |
| **8** | `testOverloadedMemberProtection` | Protects overloaded members from new tasks. | Rohan with simulated workload $\ge 90\%$ | Assigning task throws checked `OverloadedMemberException`. | **PASS** |
| **9** | `testSkillGapAnalysis` | Evaluates skill demands vs member competency matrix. | Project #1 | Populates 2D `skillMatrix` and tracks required vs proficient member counts. | **PASS** |
| **10** | `testDependencyCycleDetection` | Enforces acyclic graph invariants on task dependencies. | Add dependency $1 \rightarrow 2$ when $2 \rightarrow 1$ exists | Throws checked `DependencyException` preventing circular deadlock. | **PASS** |
| **11** | `testDeterministicDeadlineRisk` | Detects high risk for tasks with imminent deadlines. | Task #7 (2 days left, 20% progress) | Assesses task risk level as `HIGH_RISK` with explanation. | **PASS** |
| **12** | `testMemberUnavailableHandling` | Evaluates availability toggle and scoring impact. | Aarav set `isAvailable = false` | Availability suitability score evaluates strictly to $0.0$. | **PASS** |
| **13** | `testPredictiveReallocation` | Generates proactive reallocation recommendation. | Task #2 flagged for assignee overload | Returns alternative candidate with `[PREDICTIVE REALLOCATION TRIGGERED]` audit header. | **PASS** |
| **14** | `testWhatIfSimulationIsolation` | Verifies simulation sandbox changes do not mutate live data. | Simulate 10-day delay on Task #2 | Simulation result records cascade delay; live database task deadline remains unchanged. | **PASS** |
| **15** | `testOfflineRepositoryResilience` | Ensures uninterrupted operation when MySQL is offline. | Simulated database failure | System uses in-memory repository cache seamlessly without null pointer crashes. | **PASS** |
| **16** | `testFileAndBinarySerialization` | Validates character stream exports and object graphs. | Project #1 summary export | Exported `.txt` matches; serialized `.ser` object deserializes cleanly with all tasks intact. | **PASS** |
| **17** | `testMultithreadingLifecycle` | Tests thread startup, priority setting, and termination. | `DeadlineMonitor` instance | `isAlive()` returns true; `stopMonitoring()` gracefully interrupts and joins within 1 second. | **PASS** |
| **18** | `testDataModelEnums` | Validates enum label mappings and color constants. | `WorkloadClassification`, `RiskLevel` | All display labels and color objects are non-null. | **PASS** |
| **19** | `testJava8LanguageFeatures` | Tests Streams, Lambdas, Optional, StringJoiner, ParallelSort. | Stream filter, `Arrays.parallelSort` | Stream filtering, parallel array sorting, and `StringJoiner` execute cleanly. | **PASS** |

---

## Summary Result
* **Total Tests Executed**: 19
* **Passed**: 19
* **Failed**: 0
* **Success Rate**: 100.0%
