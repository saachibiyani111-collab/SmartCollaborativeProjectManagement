# Migration Map — Java desktop app → TypeScript web app

This is the inspection record and migration checklist produced in **Phase 1**, before any new code was written.
It was updated at the end of the work: the status column in section 6 reflects what was actually migrated and
tested. The status of every requested feature is in `docs/COMPLETION_REPORT.md`.

## 1. What was inspected

Every file of the uploaded `SmartCollaborativeProjectManagement.zip` (98 files) was read.

| Area | Files | Lines | Notes |
| --- | --- | --- | --- |
| `src/service` | 10 | 1,252 | Business logic. Fully migrated. |
| `src/model` | 16 | 1,948 | Entities and enums. Became TypeScript types + MySQL tables. |
| `src/repository` | 7 | 1,086 | JDBC + in-memory cache. Replaced by `mysql2` repositories. |
| `src/threads` | 3 | 201 | Background monitors. Became server jobs + Socket.IO push. |
| `src/gui` | 16 | 2,524 | Swing screens. Replaced by React pages. |
| `src/interfaces`, `src/exception`, `src/util`, `src/main`, `src/test` | 19 | 1,876 | Contracts, exceptions, helpers, launcher, 19-case test runner. |
| `database/` | 2 | — | 11-table schema + sample data. Preserved and extended by migrations. |
| `docs/`, `reports/`, scripts, `lib/` | 25 | — | Documentation, sample exports, `.bat`/`.ps1` scripts, MySQL JDBC jar. |

## 2. Backup and baseline

* The original project is stored untouched in `legacy-java-backup/` (98 files, verified byte-identical with `diff -r`;
  checksums in `legacy-java-backup/BACKUP_MANIFEST.sha256`; the uploaded zip itself is `legacy-java-backup/ORIGINAL_UPLOAD.zip`).
* Baseline before migration: the original code **compiles on JDK 21 with zero errors** and its own
  `test.TestRunner` reports **19 passed, 0 failed**.

## 3. Facts found by reading the code (not the file names)

These matter for the migration, so they are recorded exactly as found.

1. **Data lived in memory, not in MySQL.** Every repository keeps a `ConcurrentHashMap` cache seeded with demo
   data. `TaskRepository` never loads tasks from MySQL at all; writes to MySQL are best-effort. The web app
   uses MySQL as the single source of truth.
2. **`Main` re-ran `sample_data.sql` on every start**, and that script begins with `TRUNCATE` on all 11
   tables. The web app never truncates; migrations are additive.
3. **Passwords were stored and compared as plain text** (`passHash.equals(password)`). The web app stores
   bcrypt hashes; the migration hashes any legacy plain-text value it finds.
4. **Several IDs were hard-coded**: manager `user_id = 2` (allocation history, deadline alerts, new projects),
   `project_id = 1` (new tasks, risk, skill gap, what-if). The web app uses the signed-in user and the
   selected project.
5. **Candidate pool** for allocation, skill gap and what-if was "every `TEAM_MEMBER` in the system",
   and workload counted "every task assigned to the member in the system".
6. **`CollaborationService.recordCompletedHandoff()` was never called** — handoff history only came from seed data.
7. **`SmartTaskAllocator.recommendReallocation()` was only called from the what-if simulator and the test
   runner.** The "predictive reallocation triggers" described in `docs/TECHNICAL_INNOVATION.md` §5 were not
   wired to anything; the Risk Monitor button only switched tabs.
8. **`DeadlineMonitor` re-sent the same alert every 20 seconds** for every high-risk task.

## 4. Scoring engine — exact rules migrated

Source of truth: `SmartTaskAllocator.java`, `WorkloadService.java`, `CollaborationService.java`.
TypeScript port: `backend/src/domain/`. Parity is proven by `backend/tests/parity` (see §7).

| Rule | Original implementation (kept unchanged) |
| --- | --- |
| Weights | Skill 0.40, Workload 0.25, Availability 0.20, Deadline 0.15. `overall = clamp(Σ score×weight + handoffBonus, 0, 100)` |
| Skill compatibility | No required skills → 85. Missing skill → 0. Level met → `min(100, 100 + (lvl−req)×2.5 + confidence×1.5)`. Below → `(lvl/req)×70`. Mean over required skills. |
| Effective workload | Active tasks only. Volume `min(40, 10×n)`. Effort per task `priorityWeight × complexity/5 × (100−progress)/100 × 12`, `+10` if due today/overdue, `+6` if due in ≤3 days, `+3` if the task has prerequisites; effort capped at 60. Priority weights: Low 1.0, Medium 1.5, High 2.2. |
| Workload classes | ≤35 Low, ≤70 Moderate, ≤85 High, else Critical. |
| Workload suitability | `100 − workload`; if workload > 80 subtract a further 25; clamp 0–100. |
| Availability | Unavailable → 0. Active tasks 0/1/2/3/4+ → 100/90/75/50/20. |
| Deadline suitability | Due today/overdue → 30. `margin = daysLeft − ceil(hours/6)`. margin≥5 & load≤60 → 95; margin≥2 & load≤75 → 80; margin≥0 & load≤85 → 60; else 35. |
| Handoff synergy | Per prerequisite: same assignee → +8; otherwise, if the pair has history → `successRate×5` (success rate 0.85 when the pair has no recorded handoffs). Mean over evaluated prerequisites, max 10. |
| Ranking | Sort by overall score, highest first (stable). |
| Overload guard | Assignment refused when the member's workload is ≥ 90. |
| Manager approval | Nothing is assigned until a manager approves the recommendation. |
| Skill confidence | New skill: `1.0 + level×0.7`. On task completion: `+0.1` on each required skill the assignee has (max 5.0). |
| Explanations | Summary line and detailed "Reasoning Breakdown" text are reproduced character for character (Java `String.format` rounding included). |

## 5. Limitations of the original code

Rule followed: **scoring behaviour is preserved exactly; limitations are documented here instead of being silently "fixed".**

### 5.1 Preserved as-is (same behaviour in the web app)

| # | Limitation | Where |
| --- | --- | --- |
| L1 | The skill "bonus" can never change a score: once the level is met the base is already 100 and the result is capped at 100. So skill **confidence does not affect ranking**. | `calculateSkillCompatibility` |
| L2 | An **unavailable member is not excluded** — they only lose the 20 % availability component and can still rank first. The explanation then says "Unavailable". | `evaluateAllocation` |
| L3 | The "current load" shown in explanations is `100 − suitability`, so for members above 80 % load it is **overstated by 25 points**. | `evaluateAllocation` |
| L4 | The `+3` workload overhead is applied when the task **has** prerequisites (the docs say "is a prerequisite for others"). | `WorkloadService` |
| L5 | Handoff bonus uses the prerequisite's **current assignee** whether or not the prerequisite is completed. | `calculateHandoffBonus` |
| L6 | Skill gap counts **completed tasks** as demand, and a skill is "missing" when nobody has it at level ≥ 3 (the message says "no team member possesses this skill"). Skill names are compared case-sensitively when counting demand. | `SkillGapService` |
| L7 | Cascade delay shifts a dependent task **once per path** (a diamond dependency is delayed twice) and also shifts completed tasks. | `WhatIfSimulator.cascadeDelays` |
| L8 | In the "member unavailable" simulation the reallocation suggestion is computed on **live data**, so the absent member can still be the top suggestion. | `WhatIfSimulator` |
| L9 | The docs say the overload guard starts at 86 %; the code blocks at **≥ 90 %**. Code wins. | `TaskService.assignTask` |

For L2 and L8 the web UI adds a clearly labelled hint (badge "Unavailable", and "next best available member")
**without changing the recommendation itself**.

### 5.2 Intentional deviations (documented — tell me if you want any of them reverted)

| # | Original behaviour | Web app behaviour | Why |
| --- | --- | --- | --- |
| D1 | Candidates / workload scope = whole system. | Scope = the **organization**; the pool can be narrowed to the project team. | Multi-organization isolation is a hard requirement. With one organization the result is identical. |
| D2 | Completing an already-completed task again added `+0.1` confidence every time. | `+0.1` only on the transition into Completed. | Otherwise every drag on the Kanban board would inflate confidence. |
| D3 | Alerts re-sent every 20 s. | One alert per task per day, pushed live. | Notification flood. |
| D4 | What-if clone mixed 4 stale placeholder tasks into project #1. | Simulation always clones the real tasks from MySQL. | The stale copies were a side-effect of the in-memory seed. |
| D5 | Dependencies could point to any task. | Dependencies must be in the same project. | Tenant isolation. |
| D6 | Handoff history never recorded. | Recorded when a prerequisite task is completed and its successor has another assignee (`onTime` = completed on or before its deadline). | Uses the existing `recordCompletedHandoff` logic as evidently intended. |
| D7 | Reallocation triggers not wired. | Triggers from `TECHNICAL_INNOVATION.md` §5 are evaluated and shown as suggestions that still need manager approval. | Implements the documented design with the existing `recommendReallocation`. |
| D8 | Task statuses: Not Started, In Progress, Completed, Blocked. | Adds **In Review** (required Kanban column). It counts as "not completed", exactly like In Progress. | Required by the new Kanban board. |
| D9 | Ties in ranking followed Java hash-map order. | Ties follow ascending user id (identical for the original data). | Hash order is an accident, not a rule. |
| D10 | `.ser` / `.bin` Java serialization backups. | JSON project export. | Java serialization has no meaning in a browser app. |
| D11 | **Bug found during parity testing:** `Task.clone()` does a shallow `super.clone()` and then calls `clear()` on the skill list and prerequisite set that the clone still shares with the live task. So every What-If run **emptied the required skills and prerequisites of the live tasks** (until the app was restarted). Effects: the cascade in "Task delayed" never happened, and reallocation suggestions scored every candidate 85 % on skill. The original test 14 only checked a deadline, so it did not notice. | Simulations work on real deep copies; live tasks are never changed; cascades work. | Destroying data cannot be "preserved". Parity is still proven twice: against the original output (same emptied input) and against the original `WhatIfSimulator` with `Task.clone()` replaced by the deep copy from its own `catch` block. |
| D12 | Every desktop user could open every screen. | A team member sees only **their own** workload figures; the workload of colleagues, smart allocation, risk, skill gap, what-if and reports are for project managers and administrators. | Role-based access was a requirement; workload scores of colleagues are management information. |

## 6. Checklist — original file → new home

Status values: `DONE` (implemented and covered by automated tests), `PARTIAL`, `NOT DONE`.

| Original | New location | Status | Proven by |
| --- | --- | --- | --- |
| `service/SmartTaskAllocator.java` | `backend/src/domain/allocation.ts` + `services/allocation.service.ts` | DONE | parity tests; `allocation-analytics.test.ts` (API result equals the Java result) |
| `service/WorkloadService.java` | `backend/src/domain/workload.ts` | DONE | parity tests |
| `service/RiskDetectionService.java` | `backend/src/domain/risk.ts` | DONE | parity tests |
| `service/SkillGapService.java` | `backend/src/domain/skillGap.ts` | DONE | parity tests |
| `service/TaskService.java` | `backend/src/domain/dependencies.ts` + `services/task.service.ts` | DONE | parity tests; `projects-tasks.test.ts` |
| `service/WhatIfSimulator.java` | `backend/src/domain/whatIf.ts` + `services/whatIf.service.ts` | DONE | parity tests (two golden files, see D11) |
| `service/CollaborationService.java` | `backend/src/domain/collaboration.ts` | DONE | parity tests; handoffs are now recorded (D6) |
| `service/NotificationService.java` | `backend/src/services/notification.service.ts` | DONE | `notifications-monitors.test.ts` |
| `service/ProjectService.java` | `backend/src/services/project.service.ts` | DONE | `projects-tasks.test.ts` |
| `service/ReportService.java` | `backend/src/domain/reports.ts` + `services/report.service.ts` | DONE | `allocation-analytics.test.ts`; browser suite 02 |
| `threads/DeadlineMonitor.java` | `backend/src/jobs/monitors.ts` | DONE (once per day, D3) | `notifications-monitors.test.ts` |
| `threads/NotificationMonitor.java` | Socket.IO push (`backend/src/sockets`) | DONE | `chat-realtime.test.ts`; browser suites 01 and 04 |
| `threads/ProgressMonitor.java` | `backend/src/jobs/monitors.ts` | DONE | `notifications-monitors.test.ts` |
| `model/*` | `backend/src/domain/types.ts` + MySQL tables | DONE | all suites |
| `repository/*` | `backend/src/repositories/*` (mysql2, transactions) | DONE | integration tests |
| `interfaces/ScoringStrategy.java` (`clamp`) | `backend/src/domain/format.ts` | DONE | `unit/domain.test.ts` |
| `exception/*` | `backend/src/utils/errors.ts` (typed HTTP errors, same messages) | DONE | integration tests assert the original messages |
| `util/ConfigLoader.java` (weights) | `allocation_settings` table per organization, changeable by administrators only | DONE | `allocation-analytics.test.ts` |
| `util/DateUtil.java` | `backend/src/domain/dates.ts` | DONE | `unit/domain.test.ts` |
| `util/FileUtil.java`, `SerializationUtil.java` | Text report download + JSON project export (D10) | DONE | `allocation-analytics.test.ts` |
| `gui/*` (16 Swing screens) | React pages in `frontend/src` | DONE | component tests; browser suites |
| `test/TestRunner.java` (19 cases) | `backend/tests` (578 tests) | DONE | — |
| `database/schema.sql` | `database/migrations/001_legacy_baseline.sql` (same 11 tables) | DONE | `migration.test.ts` |
| `database/sample_data.sql` | `database/seed.sql` + `npm run db:seed` (no TRUNCATE) | DONE | `migration.test.ts` |
| `compile.*`, `run_app.*`, `run_tests.*`, `lib/*.jar` | Not needed any more; kept only in `legacy-java-backup/` | DONE | the application and all tests run with Node.js only |

The only Java files outside the backup are the two small sources of the parity harness in
`backend/tests/parity/java-harness`. They are needed only to regenerate the golden files, never to
run the application or its tests.

## 7. How parity with Java is proven

`backend/tests/parity/java-harness/parity/GoldenGenerator.java` runs the **original, unmodified Java services**
on 25 scenarios (the legacy seed data + 24 generated teams/projects, some with custom weights) and writes all
inputs and outputs to `backend/tests/parity/golden/legacy-golden.json`.

`backend/tests/parity/*.test.ts` replays the same inputs through the TypeScript port and requires **exactly
equal** numbers and strings: workload scores, classifications, component scores, overall scores, candidate
order, summary and detailed explanations, risk levels/scores/explanations, skill-gap matrix and messages,
dependency/cycle errors, progress rules, confidence growth, and all four what-if scenarios.

For the What-If simulator there are two golden files, because of bug D11:

* `legacy-golden.json` — the original classes exactly as shipped. Its What-If section shows 0 cascade lines in
  all 24 generated projects (the bug). The port reproduces these outputs when given the same emptied input.
* `legacy-golden-fixed-clone.json` — the same `WhatIfSimulator.java`, with only `Task.clone()` repaired
  (`java-harness/patched/model/Task.java`, 16 projects, 41 cascade lines). The port reproduces these on the real input.

The golden files are committed, so the tests run with Node only. Java is needed only to regenerate it
(`backend/tests/parity/README.md`).
