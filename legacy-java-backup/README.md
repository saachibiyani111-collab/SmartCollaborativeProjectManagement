# SMART COLLABORATIVE PROJECT MANAGEMENT AND TASK ALLOCATION SYSTEM

A complete, robust Java desktop application implementing an **Adaptive Skill-Workload Task Allocation and Reallocation Engine** designed for collaborative student and project teams.

---

## Technology Stack
* **Language**: Java (Standard Edition 8+, verified on Java 26)
* **GUI Toolkit**: Java Swing (Native look & feel, CardLayout, JTable, JSlider, JDialog, JTabbedPane)
* **Database & Persistence**: MySQL 8.0+ via JDBC (`PreparedStatement`, Transactions); built-in dual-mode memory cache fallback for zero-dependency offline vivas
* **Multithreading**: Safe background daemon threads (`DeadlineMonitor`, `NotificationMonitor`, `ProgressMonitor`)
* **File Handling**: Character streams (`BufferedReader`/`BufferedWriter`), binary object serialization (`ObjectOutputStream`/`ObjectInputStream`), and primitive data stream encoding (`DataOutputStream`/`DataInputStream`)
* **Java 8 Features**: Stream API, Lambda expressions, `@FunctionalInterface`, `Optional`, `StringJoiner`, `Arrays.parallelSort`, default and static interface methods

---

## Project Structure
```
SmartCollaborativeProjectManagement/
├── bin/                          # Compiled Java bytecode (.class files)
├── database/                     # SQL database setup scripts
│   ├── schema.sql                # Complete relational schema (11 tables)
│   └── sample_data.sql           # Realistic sample project data
├── docs/                         # Comprehensive project documentation
│   ├── PROJECT_OVERVIEW.md       # High-level architecture and features
│   ├── OOP_CONCEPT_MAPPING.md    # Mapping of Units 1-6 OOP syllabus
│   ├── TECHNICAL_INNOVATION.md   # Algorithmic engine specifications
│   ├── DATABASE_SETUP.md         # MySQL instructions and config guide
│   ├── USER_GUIDE.md             # Screen-by-screen walkthrough
│   ├── TEST_CASES.md             # Automated test suite documentation
│   └── DEMO_FLOW.md              # 20-step demonstration walkthrough
├── lib/                          # External libraries
│   └── mysql-connector-j-9.7.0.jar # MySQL official JDBC driver
├── reports/                      # Exported text reports and binary backups
│   ├── project_report.txt        # Sample project summary report
│   ├── workload_report.txt       # Sample workload report
│   ├── risk_report.txt           # Sample deadline risk report
│   ├── skill_gap_report.txt      # Sample skill gap report
│   ├── project_backup.ser        # Serialized project object graph
│   └── project_metadata.bin      # Primitive data stream header
├── resources/                    # Runtime configuration
│   └── db.properties             # DB credentials and allocation weights
├── src/                          # Java Source Code
│   ├── exception/                # Custom checked and unchecked exceptions
│   ├── gui/                      # Swing desktop interface panels
│   ├── interfaces/               # Functional & domain interfaces
│   ├── main/                     # Application entry point (Main.java)
│   ├── model/                    # Domain models, entities, and enums
│   ├── repository/               # JDBC repositories and dual-mode caches
│   ├── service/                  # Business logic and adaptive scoring engine
│   ├── test/                     # Automated test runner (19 test cases)
│   ├── threads/                  # Background monitoring threads
│   └── util/                     # File I/O, serialization, and date helpers
└── README.md                     # Main documentation file
```

---

## Quick Start: How to Compile and Run

### Prerequisites
* Java Development Kit (JDK 8 or higher; JDK 17, 21, 26 fully supported).
* MySQL Server (Optional: if MySQL is offline or not configured, the system automatically runs in zero-setup offline memory mode).

### 1. Compile the Project
From the project root folder in PowerShell or Command Prompt:
```powershell
New-Item -ItemType Directory -Path "bin" -Force
$files = Get-ChildItem -Path "src" -Recurse -Filter "*.java" | Select-Object -ExpandProperty FullName
javac -cp "lib/mysql-connector-j-9.7.0.jar;src" -d bin $files
```

### 2. Run the Desktop Application
```powershell
java -cp "bin;lib/mysql-connector-j-9.7.0.jar;resources" main.Main
```

### 3. Run the Automated Test Suite (19 Test Cases)
```powershell
java -cp "bin;lib/mysql-connector-j-9.7.0.jar;resources" test.TestRunner
```

---

## Default User Accounts & Login Credentials

| Role | Username | Password | Full Name | Primary Responsibilities |
| :--- | :--- | :--- | :--- | :--- |
| **Admin** | `admin` | `admin123` | System Administrator | User management, global engine weight configuration |
| **Manager** | `manager` | `manager123` | Priya Sharma | Project planning, smart allocation, what-if simulations, reports |
| **Member** | `aarav` | `aarav123` | Aarav Patel | Backend specialist (Java 5, MySQL 4, Testing 3) |
| **Member** | `meera` | `meera123` | Meera Sen | Frontend & UI/UX specialist (UI/UX 5, Java 3, Doc 4) |
| **Member** | `rohan` | `rohan123` | Rohan Gupta | Data & ML engineer (Python 5, ML 5, MySQL 3) |
| **Member** | `vikram` | `vikram123` | Vikram Singh | Cloud & Infrastructure specialist (Cloud 4, Java 4, Testing 4) |

> **Tip**: The login screen features **Quick Demo Buttons** that auto-fill credentials for fast evaluation!

---

## Core Features Implemented

1. **Adaptive Skill-Workload Task Allocation Engine**:
   * Evaluates Skill Compatibility ($40\%$), Effective Workload ($25\%$), Availability ($20\%$), and Deadline Suitability ($15\%$).
   * Features task handoff synergy bonuses from prerequisite collaboration history.
   * Generates transparent, human-readable scoring justifications with parallel array sorting.
   * Requires explicit Project Manager approval before committing any assignment.
2. **Effective Workload Calculation**:
   * Measures active volume, priority multipliers, task complexity, remaining work percentage, imminent deadline pressure ($\le 3$ days), and coordination overhead.
   * Classifies workload into `LOW`, `MODERATE`, `HIGH`, or `CRITICAL`.
3. **Dynamic Skill Profiles**:
   * Team members maintain skill levels ($1$ to $5$) and experience confidence ratings.
   * Automatically increments skill confidence upon successful task completion.
4. **Cycle-Safe Task Dependencies**:
   * Enforces Directed Acyclic Graph (DAG) dependencies using Depth-First Search cycle detection.
   * Prevents premature task progress if prerequisite deliverables are incomplete (`DependencyException`).
5. **Deterministic Deadline Risk Detection**:
   * Diagnoses task deadline margins, velocity lags, unassigned deliverables, and prerequisite delays.
   * Categorizes risks into `LOW_RISK`, `MEDIUM_RISK`, or `HIGH_RISK` with explicit root-cause explanations.
6. **Predictive Reallocation**:
   * Proactively triggers when an assignee becomes unavailable, overloaded, or delayed, recommending alternatives for manager approval.
7. **What-If Project Simulation Studio**:
   * Simulates member absence, task delays, injected deliverables, or deadline compression on deep-cloned sandbox states without modifying real project data.
8. **Skill Gap & Bottleneck Analysis**:
   * Evaluates project skill demands against team competencies using a 2D matrix (`double[][]`).
   * Flags missing skills and single-point-of-failure capacity bottlenecks.
9. **Reporting & File Handling**:
   * Plain-text report exports for Project Summary, Team Workload, Task Status, Deadline Risk, and Skill Gap.
   * Java Binary Object Serialization (`.ser`) and Primitive Stream Encoding (`.bin`).
10. **Safe Daemon Multithreading**:
    * `DeadlineMonitor` and `NotificationMonitor` run as background daemon threads with safe interruption handling.

---

## Verification & Test Results
* **Automated Test Cases**: 19/19 Passed (100% success rate).
* **Zero Compilation Errors**: Strict adherence to Java 8+ standards.
* **Zero Placeholders**: 100% complete implementation with zero TODOs or dummy methods.
