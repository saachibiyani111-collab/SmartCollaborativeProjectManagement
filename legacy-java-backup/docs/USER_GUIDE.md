# System User Guide & Walkthrough

This guide details how to navigate and operate each screen within the **Smart Collaborative Project Management and Task Allocation System**.

---

## 1. Authentication Screen (`LoginPanel`)
* **Username & Password**: Enter credentials and click **Sign In** (or press the `[ENTER]` key).
* **Quick Demo Buttons**: Click any of the pre-set buttons for rapid evaluation:
  * **Admin** $\rightarrow$ User: `admin` / Password: `admin123`
  * **Manager** $\rightarrow$ User: `manager` / Password: `manager123`
  * **Aarav (Member)** $\rightarrow$ User: `aarav` / Password: `aarav123`
  * **Meera (Member)** $\rightarrow$ User: `meera` / Password: `meera123`

---

## 2. Administrator Console (`AdminDashboardPanel`)
* **User Registry**: View all registered administrators, managers, and team members in a table.
* **Create User**: Click **Create User** to open a modal dialog, specify username, password, email, and assign role (`ADMIN`, `PROJECT_MANAGER`, or `TEAM_MEMBER`).
* **Toggle Availability**: Select any user and click **Toggle Availability** to switch their status between *Available* and *Unavailable (On Leave)*.
* **Allocation Engine Weights Tuning**:
  * Adjust the 4 core allocation weight percentages:
    * *Skill Compatibility Weight (%)* (Default: 40)
    * *Effective Workload Weight (%)* (Default: 25)
    * *Availability Weight (%)* (Default: 20)
    * *Deadline Suitability Weight (%)* (Default: 15)
  * Click **Save Engine Weights**. The system validates that inputs sum exactly to 100%.

---

## 3. Manager Command Center (`ManagerDashboardPanel`)
* **KPI Metrics**: Instant glance at *Total Tasks*, *Average Progress %*, *High Risks Count*, and *Skill Gaps Count*.
* **Urgent Tasks Table**: Snapshot of active high-priority deliverables and due dates.
* **Shortcut Buttons**: Jump directly to Smart Allocation, Workload, Risk Monitor, Skill Gap, Simulation, or Reports.

---

## 4. Project Portfolio (`ProjectManagementPanel`)
* View all active projects with timelines and manager metadata.
* Click **+ Create New Project** to define a project name, description, start date, and target deadline.
* Enforces validation: Duplicate project names throw `DuplicateProjectException`.

---

## 5. Team & Dynamic Skill Profiles (`TeamManagementPanel`)
* **Member Roster**: View all team members and their live calculated effective workload.
* **Dynamic Skill Profile (1 to 5)**: Click on any member to view their technical skills, proficiency levels, and experience confidence ratings.
* **Add/Update Skill**: Click **+ Add/Update Skill** to assign a new skill level (1 to 5) and domain category.

---

## 6. Task Management & Prerequisites (`TaskManagementPanel`)
* **Task Table**: View deliverable priorities, complexity scores, estimated hours, and assignees.
* **Create Task**: Specify title, priority (`LOW`, `MEDIUM`, `HIGH`), complexity (1-5), estimated hours, deadline, and primary skill required.
* **Prerequisite Dependencies**:
  * Select a task in the table.
  * Click **+ Add Prerequisite** to select an upstream dependency.
  * **Cycle Detection**: The system validates against circular dependencies (e.g., $A \rightarrow B \rightarrow A$) and alerts the user if a cycle is detected.
  * Click **- Remove Prerequisite** to detach a dependency.

---

## 7. Smart Task Allocation (`SmartAllocationPanel`)
1. Select an unassigned task (e.g., Task #4: *API Integration and Testing*).
2. Click **Run Smart Allocation**.
3. **Candidate Rankings Table**: The engine displays all eligible team members sorted in parallel by overall fitness score, showing the exact percentage breakdown for Skill Match, Workload %, Availability, Deadline Fit, and Handoff Synergy Bonus.
4. **Decision-Support Recommendation**: A detailed explanation is generated explaining why the top candidate is recommended.
5. **Manager Decision**:
   * Click **Approve Assignment** to confirm the allocation in the system.
   * Click **Reject Recommendation** to discard without changing the task.

---

## 8. Effective Workload Analytics (`WorkloadPanel`)
* Color-coded classification badges:
  * <span style="color:#2e7d32; font-weight:bold;">LOW</span> ($0\% - 35\%$)
  * <span style="color:#f57c00; font-weight:bold;">MODERATE</span> ($36\% - 70\%$)
  * <span style="color:#d32f2f; font-weight:bold;">HIGH</span> ($71\% - 85\%$)
  * <span style="color:#b71c1c; font-weight:bold;">CRITICAL</span> ($>85\%$)
* Select any member to view their specific workload calculation breakdown.

---

## 9. Risk Monitor & Diagnostics (`RiskMonitorPanel`)
* Real-time list of all tasks evaluated by `RiskDetectionService`.
* Displays deterministic risk levels (`LOW_RISK`, `MEDIUM_RISK`, `HIGH_RISK`) and specific diagnostic root causes (imminent deadline, low velocity, unfinished prerequisites).
* Filter dropdown to inspect only High or Medium risk deliverables.
* Click **Run Predictive Reallocation on Selected Task** to initiate proactive triage.

---

## 10. Skill Gap & Capacity Detection (`SkillGapPanel`)
* **Missing Skills Box**: Highlights required project skills that zero team members possess.
* **Capacity Bottlenecks Box**: Highlights critical skills possessed by only 1 person despite multiple tasks demanding that skill.
* **2D Competency Matrix**: Displays rows of team members and columns of required skills with proficiency levels.

---

## 11. What-If Simulation Studio (`WhatIfSimulationPanel`)
1. Choose a scenario:
   * *Member Becomes Unavailable* (Simulate a team member taking medical leave).
   * *Task Delayed by X Days* (Simulate a delivery delay and view cascade effects).
   * *Add New High-Priority Task* (Inject a new deliverable into the schedule).
   * *Project Deadline Moved Earlier* (Simulate deadline compression).
2. Click **Run Simulation**.
3. The system generates isolated impact results across 4 panels:
   * *Directly Affected Tasks*
   * *Team Workload Shifts*
   * *New Risks & Cascade Delays*
   * *Adaptive Reallocation Recommendations*
4. Click **Apply Changes to Live Project** only if you wish to commit the simulation changes to the real database.

---

## 12. Reports & Object Serialization (`ReportsPanel`)
* Select a report type (*Project Summary*, *Team Workload*, *Task Status*, *Deadline Risk*, *Skill Gap*).
* Click **Export to Text File (.txt)** to save character stream reports.
* Click **Backup Project Binary (.ser)** to perform Java Object Serialization and Primitive Stream Encoding.
* Click **Restore from Backup** to reload serialized project state.

---

## 13. Team Member Deliverables (`MemberDashboardPanel`)
* Log in as a Team Member (`aarav`, `meera`, `rohan`).
* View assigned deliverables and current personal workload health badge.
* Adjust task completion percentage using the interactive progress slider ($0\% - 100\%$).
* Update task status (`NOT_STARTED`, `IN_PROGRESS`, `COMPLETED`, `BLOCKED`).
* Click **Save Progress & Status**. If prerequisite tasks are incomplete, the system throws a `DependencyException` and displays an informative alert preventing premature progression.
