# Technical Innovation: Adaptive Skill-Workload Task Allocation and Reallocation Engine

> **Academic & Research Notice**: This documentation explores an algorithmic decision-support mechanism developed for academic research and coursework demonstration. No claim is made that a patent is granted, guaranteed, or that novelty has been legally established.

---

## 1. Existing Problem & Context
In software engineering and project management environments (such as academic student project teams and engineering enterprises), task allocation is traditionally handled through either:
1. **Manual Ad-Hoc Assignment**: Managers manually assign tasks based on subjective impressions or casual availability.
2. **Naive Round-Robin / Queue-Based Allocation**: Work items are assigned sequentially or strictly by job title without measuring real bandwidth, domain skill depth, or historical collaboration friction.

### Limitations of Basic Task Assignment
* **Skill Mismatch**: Assigning complex backend or architectural tasks to members who lack requisite domain competence or proficiency levels.
* **Workload Blindness**: Counting only the *raw number of tasks* rather than evaluating *effective workload* (complexity, priority, remaining percentage, and imminent deadline urgency).
* **Cascading Dependency Failures**: Overlooking prerequisite chains (e.g., Task B cannot proceed until Task A completes), resulting in idle downstream assignees and blocked deliverables.
* **Opaque Allocations**: Lack of explainability leaves team members unclear why tasks were assigned or reassigned, reducing trust in project leadership.
* **Disruptive Silent Reallocation**: Automated tools that silently reassign tasks cause confusion; managers must retain explicit oversight and approval.

---

## 2. Proposed Mechanism: Adaptive Skill-Workload Allocation Engine
The **Adaptive Skill-Workload Task Allocation and Reallocation Engine** is a deterministic, explainable decision-support system. It computes a multi-factor fitness score for candidate team members across five core dimensions:

$$\text{Overall Score} = (S \times W_s) + (L \times W_l) + (A \times W_a) + (D \times W_d) + H$$

Where:
* $S$ = Skill Compatibility Score ($0 - 100$)
* $L$ = Effective Workload Suitability Score ($100 - \text{Workload}\%$)
* $A$ = Availability Score ($0 - 100$)
* $D$ = Deadline Suitability Score ($0 - 100$)
* $H$ = Task Handoff & Collaboration Synergy Bonus ($0 - 10$)
* $W_s, W_l, W_a, W_d$ = Configurable weight coefficients (Default: $0.40, 0.25, 0.20, 0.15$ respectively, summing to $1.00$).

---

## 3. Factor Formulations & Algorithmic Design

### A. Dynamic Skill Compatibility ($S$)
Each team member maintains a dynamic skill profile where each skill is rated on an integer level from $1$ to $5$ with a continuous confidence multiplier ($0.0 - 5.0$):
* For each required skill $r$ on a task:
  * If the member does not possess skill $r$: $\text{Match}_r = 0.0$
  * If member level $L_m \ge L_r$:
    $$\text{Match}_r = \min(100.0, 100.0 + (L_m - L_r) \times 2.5 + \text{Confidence} \times 1.5)$$
  * If member level $L_m < L_r$:
    $$\text{Match}_r = \left(\frac{L_m}{L_r}\right) \times 70.0$$
* The task skill score is the arithmetic mean across all required skills.
* **Deterministic Skill Maturation**: When a member completes an assigned task, their confidence rating on relevant skills increments by $+0.1$, simulating organic on-the-job experience.

### B. Effective Workload Calculation ($L$)
Unlike naive task counters, the system measures true cognitive and time pressure:
1. **Base Volume Component**: $10$ points per active deliverable (capped at $40.0$).
2. **Effort & Complexity Factor**:
   $$\text{Effort} = \sum_{t \in \text{Active}} \left( \text{PriorityWeight}(t) \times \frac{\text{Complexity}(t)}{5} \times \frac{100 - \text{Progress}(t)}{100} \times 12.0 \right)$$
3. **Deadline Urgency Pressure**:
   * If task due in $\le 0$ days (overdue): $+10.0$ points.
   * If task due in $\le 3$ days: $+6.0$ points.
4. **Coordination Overhead**: Tasks acting as prerequisites for other team members add $+3.0$ points.

#### Classification Thresholds
* **LOW** ($0\% - 35\%$): High available bandwidth.
* **MODERATE** ($36\% - 70\%$): Healthy operational capacity.
* **HIGH** ($71\% - 85\%$): Approaching congestion; cautioned against new critical tasks.
* **CRITICAL** ($86\% - 100\%$): Overloaded; protected from new assignments (`OverloadedMemberException`).

### C. Availability ($A$)
* Explicit state flag (`isAvailable`): If false (medical leave, vacation), score is strictly $0.0$.
* If available, scales based on active queue size ($100\%$ for $0$ tasks, $90\%$ for $1$, $75\%$ for $2$, $50\%$ for $3$, $20\%$ for $\ge 4$).

### D. Deadline Suitability ($D$)
Estimates the time margin between required labor hours and the task deadline:
$$\text{Margin} = \text{DaysRemaining} - \lceil\text{EstimatedHours} / 6.0\rceil$$
Higher margins combined with moderate workload yield higher suitability scores.

### E. Task Handoff & Collaboration Synergy Bonus ($H$)
When a task depends on completed prerequisite tasks, the engine inspects historical collaboration:
* **Continuity Bonus**: If the same member completed the prerequisite, $+8.0$ bonus points.
* **Peer Synergy Bonus**: If completed by a peer with a recorded history of on-time handoffs, up to $+5.0$ bonus points.

---

## 4. Explainable Decision-Support
The engine compiles a human-readable justification for every candidate:
* Summarizes exact percentages for Skill, Workload, Availability, and Deadline Fit.
* Ranks all candidate members using Java 8 `Arrays.parallelSort`.
* Delivers recommendations to the Project Manager for **explicit approval or rejection**.

---

## 5. Predictive Reallocation Mechanism
Monitored by background daemon threads (`DeadlineMonitor`):
1. **Triggers**: Member marked on leave, workload exceeding $85\%$, imminent deadline with low progress ($<50\%$ with $\le 2$ days left), or delayed prerequisites.
2. **Identification**: Flags all affected active tasks.
3. **Alternative Search**: Executes smart allocation across remaining available members.
4. **Manager Notification**: Emits a priority alert with suggested reassignment and rationales.
5. **Zero Silent Reassignment**: Reallocation is committed only upon manager approval.

---

## 6. Isolated What-If Simulation Studio
* Operates on a deep-cloned simulation model (`Project.createSimulationClone()` and `TeamMember.createSimulationClone()`).
* Evaluates 4 scenarios:
  1. Member on leave.
  2. Task delayed by $X$ days (with recursive downstream cascade delays).
  3. New high-priority task added to the schedule.
  4. Project deadline moved earlier.
* Outputs projected affected tasks, workload shifts, new deadline risks, and recommended reallocations.
* Live database state remains unmodified unless manager clicks **"Apply Changes to Live Project"**.

---

## 7. Skill Gap & Capacity Detection
* Evaluates project task demands against team skill profiles using a 2D matrix (`double[][] skillMatrix`).
* Detects **Missing Skills** (zero team members possess the skill).
* Detects **Capacity Bottlenecks** (only 1 member possesses the skill, but 3+ tasks require it).

---

## 8. System Architecture
```
+-------------------------------------------------------------+
|                       Swing GUI Layer                       |
|   (MainFrame, CardLayout, JTable, Sliders, Dialogs)         |
+-------------------------------------------------------------+
                              |
+-------------------------------------------------------------+
|                        Service Layer                        |
|  SmartTaskAllocator | WorkloadService | RiskDetectionService|
|  WhatIfSimulator    | SkillGapService | ReportService       |
+-------------------------------------------------------------+
         |                                          |
+----------------------+                  +-------------------+
|  Repository / JDBC   |                  | Background Threads|
| (PreparedStatement)  |                  | (DeadlineMonitor) |
+----------------------+                  +-------------------+
         |
+----------------------+
|     MySQL Server     |
+----------------------+
```

---

## 9. Possible Future Research Directions
* Integration with enterprise calendar APIs (Google Calendar / Outlook) for automated availability sync.
* Dynamic estimation of task duration based on historical completion velocity.
* Multi-objective Pareto optimization for simultaneous multi-task batch allocation.
