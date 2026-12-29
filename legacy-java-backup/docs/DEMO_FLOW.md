# Complete 20-Step Project Demonstration Flow (Viva Presentation Guide)

Follow this structured 20-step walkthrough during viva, lab demonstrations, or peer review. It exercises every feature, screen, algorithm, and OOP concept in a logical progression.

---

### Step 1: Launch Application & Login as Project Manager
* Launch application: `java -cp "bin;lib/mysql-connector-j-9.7.0.jar;resources" main.Main`
* On the login screen, click the quick demo button **Manager** (fills `manager` / `manager123`).
* Click **Sign In** (or press `[ENTER]`).
* *Observer sees*: Manager Command Center opens, displaying high-level KPI cards and urgent tasks.

### Step 2: Create a Project
* Click the **Projects** tab.
* Click **+ Create New Project**.
* Enter:
  * Name: `Autonomous Drone Navigation Platform`
  * Start Date: Today's date
  * Deadline: 60 days from today
  * Status: `PLANNING`
  * Description: `Edge computing drone navigation using computer vision and sensor fusion.`
* Click **Create**.
* *Observer sees*: Project is validated and added to the project registry.

### Step 3: Add Team Members to Project
* Click the **Team & Skills** tab.
* In the team member roster, observe registered members: *Aarav Patel*, *Meera Sen*, *Rohan Gupta*, *Vikram Singh*.

### Step 4: Add and Configure Skill Levels (Dynamic Skill Profile)
* In the **Team & Skills** tab, select **Aarav Patel**.
* Observe his skills: *Java (Level 5)*, *MySQL (Level 4)*, *Testing (Level 3)*.
* Click **+ Add/Update Skill**.
* Select skill `Cloud`, set level to `3`, category to `Infrastructure`.
* Click **Save Skill**.
* *Observer sees*: Aarav's dynamic skill profile immediately updates with the new capability.

### Step 5: Create Deliverable Tasks
* Click the **Tasks** tab.
* Click **+ Create New Task**.
* Enter:
  * Title: `Computer Vision Pipeline`
  * Priority: `HIGH`
  * Complexity: `4 / 5`
  * Estimated Hours: `35`
  * Deadline: 14 days from today
  * Primary Skill Required: `Python` (Level 4)
* Click **Create Task**.
* *Observer sees*: New task is queued and appears in the task breakdown table.

### Step 6: Add Prerequisite Dependencies (Cycle-Safe)
* Select Task #4 (*API Integration and Testing*).
* In the right panel, observe existing prerequisites: depends on Task #2 (*Backend Development*) and Task #3 (*Frontend UI Components*).
* Click **+ Add Prerequisite** and select another task.
* *Demonstration Tip*: Try creating a cyclic loop (e.g., attempt to make Task #1 depend on Task #2). Observe that the system detects the cycle via Depth-First Search and throws a `DependencyException` alert modal!

### Step 7: Open Smart Task Allocation
* Click the **Smart Allocation** tab.
* In the *Select Target Task* dropdown, choose an unassigned task: Task #4 (*API Integration and Testing*).

### Step 8: Calculate Member Scores
* Click **Run Smart Allocation**.
* *Observer sees*: The engine computes multi-factor fitness scores across all team members in real time.

### Step 9: Display Recommendation & Explainable Reason
* Review the **Candidate Rankings Table**:
  * Members are ranked using Java 8 `Arrays.parallelSort`.
  * Columns display exact metrics: Overall Score, Skill Match %, Effective Workload %, Availability %, Deadline Fit %, and Handoff Bonus.
* Read the **Decision-Support Explanation Box**:
  * Shows exact mathematical weights applied (Skill 40%, Workload 25%, Availability 20%, Deadline 15%).
  * Transparently details why the winning member was selected over peers.

### Step 10: Approve Task Assignment
* Click **Approve Assignment**.
* *Observer sees*: Confirmation popup appears. Task #4 is assigned to the recommended candidate, and an assignment history record is logged.

### Step 11: Switch to Team Member & Update Progress
* Click **File $\rightarrow$ Logout**.
* Click quick demo button **Aarav (Member)** and click **Sign In**.
* Under **My Assigned Deliverables**:
  * Select Task #2 (*Backend Development*).
  * Move the **Completion Progress** slider from `35%` to `75%`.
  * Set status to `IN_PROGRESS`.
  * Click **Save Progress & Status**.
* *Observer sees*: Progress is saved, and Aarav's personal workload updates immediately.

### Step 12: View Workload Analytics
* Click the **Team Workload** tab.
* Observe the team capacity table:
  * Aarav: Low workload
  * Meera: Low workload
  * Rohan: Moderate / High workload (color-coded badge)
* Select a member to view the exact calculation factors (volume, priority weight, complexity, deadline pressure).

### Step 13: View Deadline Risk Detection
* Log back in as `manager`.
* Click the **Risk Monitor** tab.
* Observe tasks evaluated by `RiskDetectionService`:
  * Task #7 (*ML Grade Predictor Module*) is flagged as <span style="color:#d32f2f; font-weight:bold;">HIGH RISK</span> (due in 2 days with low progress).
  * Root cause diagnosis explains the exact risk contributors.

### Step 14: Make a Member Unavailable (Simulate Leave)
* Click the **Team & Skills** tab.
* Select **Aarav Patel**.
* Click **Toggle Availability**.
* *Observer sees*: Aarav's availability status changes to `UNAVAILABLE (ON LEAVE)`.

### Step 15: Run Predictive Reallocation
* Click the **Smart Allocation** tab.
* Select Task #2 (which was assigned to Aarav).
* Click **Run Smart Allocation**.
* *Observer sees*: Aarav receives $0.0\%$ availability score because he is on leave. An alternative member (e.g., Vikram Singh) is recommended with a complete explainable reassignment breakdown.
* Click **Approve Assignment** to safely reassign the task.

### Step 16: Run What-If Simulation Studio
* Click the **What-If Simulation** tab.
* Select scenario: `Task Delayed by X Days (Cascade Effect)`.
* Select delayed task: Task #2 (*Backend Development*), set delay to `7 days`.
* Click **Run Simulation**.
* *Observer sees*:
  * **Affected Tasks**: Task #2 postponed.
  * **Cascade Delays**: Downstream dependent tasks (Task #4 and #5) are automatically pushed back.
  * **New Risks**: Alerts if the delay breaches the overall project deadline.
  * **Suggested Reallocations**: Recommends reallocation if delay can be mitigated.
* Emphasize: *The live database remains untouched until the manager clicks "Apply Changes to Live Project".*

### Step 17: View Skill Gap & Capacity Detection
* Click the **Skill Gap** tab.
* Review:
  * **Missing Skills Box**: Highlights any project skills not covered by the team.
  * **Capacity Bottlenecks Box**: Highlights critical single-point-of-failure skills.
  * **2D Competency Matrix**: Multidimensional array ($double[][]$) displaying member rows vs skill columns.

### Step 18: Generate Comprehensive Reports
* Click the **Reports** tab.
* Select **Project Summary**, **Team Workload**, and **Deadline Risk**.
* Observe the formatted plain-text reports generated using Java 8 `StringJoiner` and Streams.

### Step 19: Export Reports & Object Serialization
* Click **Export to Text File (.txt)** $\rightarrow$ Save report to disk via `JFileChooser`.
* Click **Backup Project Binary (.ser)**:
  * Demonstrates Unit 6 Java Object Serialization (`ObjectOutputStream`) and Primitive Stream Encoding (`DataOutputStream`).
* Click **Restore from Backup**:
  * Deserializes and restores the project graph back into the system.

### Step 20: Demonstrate Java OOP Syllabus Coverage (Viva Questions)
* Click **Help $\rightarrow$ Java OOP Syllabus Coverage** in the menu bar.
* Present the comprehensive syllabus mapping:
  * Unit 1: Encapsulation, static/instance blocks, constructors, this reference.
  * Unit 2: Method overloading, method hiding, 2D arrays, final methods, parallel array sorting.
  * Unit 3: Inheritance hierarchy (`User` $\rightarrow$ `Admin`, `ProjectManager`, `TeamMember`), super keyword, runtime polymorphism.
  * Unit 4: Interfaces (`TaskAssignable`, `ReportGenerator`, `ScoringStrategy`), nested interfaces, nested classes.
  * Unit 5: Custom checked/unchecked exceptions, Collections framework, safe daemon multithreading (`DeadlineMonitor`).
  * Unit 6: File processing, JDBC with `PreparedStatement` and transactions, Swing desktop GUI.
  * Java 8: Streams, Lambdas, Functional Interfaces, Optional, StringJoiner.
