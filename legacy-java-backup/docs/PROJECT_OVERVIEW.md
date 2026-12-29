# Project Overview: Smart Collaborative Project Management and Task Allocation System

## Executive Summary
The **Smart Collaborative Project Management and Task Allocation System** is a full-featured Java desktop application developed to facilitate project planning, task allocation, workload balancing, and risk mitigation for engineering and student teams.

Unlike conventional CRUD project management tools, this system is anchored around the **Adaptive Skill-Workload Task Allocation and Reallocation Engine**—a transparent decision-support system that dynamically scores team member fitness based on skills, effective workloads, availability, deadline margins, and prerequisite collaboration history.

---

## Technical Specifications
* **Platform**: Java Desktop Application (Standard SE 8+)
* **GUI Toolkit**: Java Swing (CardLayout, JTable, JSlider, JDialog, JTabbedPane)
* **Storage**: MySQL via JDBC with prepared statements and transactions; dual in-memory repository cache fallback for offline zero-setup demonstration
* **Multithreading**: Safe background daemon threads for deadline scanning, notification monitoring, and metric updates
* **File Handling**: Character stream reporting (`.txt`), binary object serialization (`.ser`), and primitive data stream encoding (`.bin`)
* **Architecture**: Layered Model-View-Controller / Service-Repository pattern

---

## User Roles & Capabilities

### 1. System Administrator (`ADMIN`)
* User lifecycle management (Create, Edit, Delete, Toggle Availability).
* Global Engine Configuration: Live tuning of the 4 allocation weights (Skill, Workload, Availability, Deadline) ensuring normalized 100% total.
* Audit and user roster oversight.

### 2. Project Manager (`PROJECT_MANAGER`)
* Project planning, milestone scheduling, and description authoring.
* Team member recruitment and dynamic skill level assignment (1 to 5).
* Task breakdown with complexity ratings, estimated hours, and prerequisite dependencies.
* **Smart Task Allocation**: Execution of the adaptive scoring engine with explainable candidate scorecards and approval/rejection decision-support.
* **Predictive Reallocation**: Proactive identification of bottlenecks with manager-guided reassignment.
* **Workload Monitoring**: Effective workload analytics classifying team capacity into `LOW`, `MODERATE`, `HIGH`, or `CRITICAL`.
* **Risk Detection**: Deterministic detection of overdue deliverables, imminent deadlines, and blocked prerequisites.
* **Skill Gap Analysis**: Identification of missing skills and single-point-of-failure capacity bottlenecks.
* **What-If Simulation Studio**: Scenario stress-testing on isolated sandbox states without modifying live data.
* **Reporting & Export**: Generating text reports and serializing binary project backups.

### 3. Team Member (`TEAM_MEMBER`)
* View personal assigned deliverables and deadlines.
* Interactive progress updater with completion slider (0% to 100%).
* Lifecycle status management (`NOT_STARTED`, `IN_PROGRESS`, `COMPLETED`, `BLOCKED`).
* Prerequisite constraint checks preventing premature task progression.
* Personal workload health indicator and system notifications.

---

## Sample Project Scenario: Smart Campus Management System
The application is pre-seeded with realistic project records:
* **Project**: *Smart Campus Management System* (Managed by Priya Sharma)
* **Team Members**:
  * **Aarav Patel**: Java 5, MySQL 4, Testing 3 (Moderate workload)
  * **Meera Sen**: UI/UX 5, Java 3, Documentation 4 (Low workload)
  * **Rohan Gupta**: Python 5, ML 5, MySQL 3 (High workload)
  * **Vikram Singh**: Cloud 4, Java 4, Testing 4 (Available)
* **Deliverables**:
  1. *Database Design* (Completed, Assigned to Aarav)
  2. *Backend Development* (In Progress 35%, Depends on #1, Assigned to Aarav)
  3. *Frontend UI Components* (In Progress 50%, Depends on #1, Assigned to Meera)
  4. *API Integration & Testing* (Not Started, Depends on #2 & #3, Unassigned $\rightarrow$ Prime candidate for Smart Allocation)
  5. *System Documentation* (Not Started, Depends on #4, Unassigned)
  6. *Cloud Deployment Architecture* (Not Started, Requires Cloud 4, Unassigned)
  7. *ML Grade Predictor Module* (In Progress, Assigned to Rohan)
  8. *Python Data Pipeline* (In Progress, Assigned to Rohan)
