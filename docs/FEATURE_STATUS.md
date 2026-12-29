# Feature status

What the application does, area by area, with the real status of every feature and the tests that prove it.

- **COMPLETED**: implemented, connected to the database, and covered by automated tests that were run.
- **PARTIALLY COMPLETED**: works, but something named in the reason is missing or could not be verified.
- **NOT COMPLETED**: not done.

Test names refer to `docs/TESTING.md`. Last full run: API 580 passed, website 109 passed,
browser 101 checks passed, 0 failed.

## Summary

No planned feature is missing. Four things are marked PARTIALLY COMPLETED, each because of
something outside the code that has not been verified: a live check against GitHub,
e-mail delivery, a run on Windows, and a public deployment. Everything else is COMPLETED.

### What is not fully done, and why

| Item | Status | Reason | What is needed |
|---|---|---|---|
| GitHub integration | PARTIALLY COMPLETED | Fully implemented and tested against a local stand-in for GitHub. **Not run against the real github.com**, because that needs an OAuth App with its own client ID and secret. No webhooks: commits and pull requests are read when a page is opened or refreshed. | Set `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET`, `TOKEN_ENCRYPTION_KEY`; register the callback URL; do the five-step check in `docs/GITHUB_SETUP.md`. |
| E-mail for invitations and password reset | PARTIALLY COMPLETED | Both workflows are complete and tested. Sending needs an SMTP server; **delivery through a real mail server was not tested**. Without SMTP the invitation link is shown to copy, and the reset link is shown on screen in development only. | Set `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_FROM`. |
| Running on Windows | PARTIALLY COMPLETED | Built and tested on Linux. The npm commands are the same on every system, but the PowerShell commands in the README **were not executed on Windows**. | Follow README section 2; section 9 lists the usual problems. |
| Public deployment | PARTIALLY COMPLETED | Preparation is complete: production builds, one-server mode, security headers and secure cookies were tested locally; exact instructions are in `docs/DEPLOYMENT.md`. **Nothing was deployed; there is no public URL.** | A server or hosting account, a domain and a MySQL database. |

Smaller things to know: notifications are shown in the application only (no e-mail
notifications); uploads are checked by type and content but not scanned for viruses; the
application is meant to run as one server process; there is no linter configuration (TypeScript
strict mode is the static check).

---

## From the Java program to TypeScript

| Feature | Status | Evidence |
|---|---|---|
| Inspection of all 98 original files, migration checklist | COMPLETED | `docs/MIGRATION_MAP.md` |
| Backup of the original project before any change | COMPLETED | `legacy-java-backup/` with checksums; original compiled and its 19 tests passed before migration |
| Smart task allocation (weights 40 / 25 / 20 / 15, explanations) | COMPLETED | parity tests: exactly equal to the Java output on 25 scenarios |
| Effective workload, classes and thresholds | COMPLETED | parity tests |
| Deadline risk detection | COMPLETED | parity tests |
| Skill gap analysis | COMPLETED | parity tests |
| Dependency validation and cycle detection | COMPLETED | parity tests; `projects-tasks.test.ts` |
| Predictive reallocation recommendations and triggers | COMPLETED | parity tests; the triggers described in the original documentation were not wired in the Java code and are now (deviation D7) |
| What-if simulation | COMPLETED | parity tests; a bug of the original that emptied live task data was not reproduced (D11) |
| Collaboration handoff history | COMPLETED | parity tests; handoffs are now actually recorded (D6) |
| Skill confidence, availability, deadline suitability, handoff synergy | COMPLETED | parity tests |
| Manager approval before an allocation is saved | COMPLETED | `allocation-analytics.test.ts`; browser suite 02 |
| Tests comparing Java and TypeScript on the same inputs | COMPLETED | 362 parity tests against output of the unmodified Java services |
| Limitations documented instead of silently changed | COMPLETED | `docs/MIGRATION_MAP.md` section 5: 9 limitations kept as they were, 12 deliberate deviations with reasons |

The scoring formula was **not** changed. The 12 deliberate deviations from the Java program,
each with its reason, are listed in `docs/MIGRATION_MAP.md` section 5.

## Backend and authentication

| Feature | Status | Evidence |
|---|---|---|
| Registration, sign-in, sign-out | COMPLETED | `auth.test.ts`; browser suite 01 |
| Password hashing (bcrypt), no plain-text passwords | COMPLETED | `auth.test.ts`, `migration.test.ts` (legacy passwords are hashed) |
| Password reset workflow | PARTIALLY COMPLETED | workflow tested (single-use token, expiry, sessions revoked); e-mail delivery needs SMTP, see above |
| User profile | COMPLETED | `auth.test.ts` |
| Roles: administrator, project manager, team member | COMPLETED | `organizations.test.ts`, `projects-tasks.test.ts` |
| Organization creation, workspace management | COMPLETED | `organizations.test.ts` |
| Workspace invitations | PARTIALLY COMPLETED | create, accept, expire, revoke tested; sending by e-mail needs SMTP |
| Project membership and project permissions | COMPLETED | `projects-tasks.test.ts` |
| Protected APIs, all authorization on the server | COMPLETED | every integration file has refusal cases |
| No access to another organization by changing a URL or id | COMPLETED | `organizations.test.ts`, `files.test.ts`, `chat-realtime.test.ts`, `github.test.ts` |
| Reusable middleware (session, role, organization, project) | COMPLETED | `backend/src/middleware`, `services/access.service.ts` |
| HTTP-only cookie session, rate limiting, input validation, CORS, environment variables | COMPLETED | `auth.test.ts`; production headers checked by hand |

## Frontend

| Feature | Status | Evidence |
|---|---|---|
| Design system, light theme by default, optional dark theme | COMPLETED | browser suite 01 (theme is applied and remembered) |
| Responsive layout with mobile navigation | COMPLETED | browser suite 07 at 390 px |
| Sidebar with all 14 entries, hidden by permission | COMPLETED | `App.test.tsx`; browser suites |
| Top bar: global search, notification centre, profile menu, workspace switcher, breadcrumbs | COMPLETED | browser suite 01 |
| All 24 required pages | COMPLETED | listed below |
| Empty states, error messages, loading indicators, confirmations, success messages, search, filters, pagination, hints | COMPLETED | component tests; browser suites |
| Accessible labels, contrast and keyboard use | COMPLETED | tests select every control by role and label; browser suite 08 runs the WCAG 2.1 A and AA rules of axe-core on every page in both themes and at phone size; no audit with a screen reader was made |
| Every visible action works | COMPLETED | no placeholder buttons; browser suites exercise the actions |

Pages: landing, registration, sign-in, forgot and reset password, dashboard, projects, project
(overview, board, tasks, team, files, activity, GitHub), Kanban board, task, team and member
profile, smart allocation, workload, risk monitor, skill gap, what-if simulation, messages
(direct, group, project), notifications, files, GitHub, settings (profile, notifications,
organization, members and invitations, workspaces, platform), reports.

## Dashboards

| Feature | Status | Evidence |
|---|---|---|
| Administrator: users, organizations, projects, activity, user management | COMPLETED | `allocation-analytics.test.ts` (dashboards); settings pages |
| Project manager: projects, tasks, completed, pending, overdue, high risk, team workload, recommendations, activity | COMPLETED | same; `DashboardPage.test.tsx` |
| Team member: own tasks, deadlines, progress, workload, notifications, conversations, project activity | COMPLETED | same |
| Real database data only | COMPLETED | the dashboards show only what the API returns from MySQL (the public landing page contains one labelled example calculation) |

## Projects, tasks and the Kanban board

| Feature | Status | Evidence |
|---|---|---|
| Projects: create, edit, delete with confirmation, dates, status, manager, members, progress, activity, permissions, search, filters | COMPLETED | `projects-tasks.test.ts`; browser suite 02 |
| Board with To do, In progress, In review, Done | COMPLETED | browser suite 02 (real drag and drop) |
| A move is saved and appears for other people without reloading | COMPLETED | browser suite 02; `chat-realtime.test.ts` |
| A task that waits for another cannot be moved forward, also not through the API | COMPLETED | browser suite 02; `projects-tasks.test.ts` |
| Priority, deadline, description, assignee, required skills, complexity, hours, progress | COMPLETED | `projects-tasks.test.ts` |
| Subtasks, comments, dependencies, attachments, labels, activity history, search and filters | COMPLETED | `projects-tasks.test.ts`, `files.test.ts`; browser suite 02 |

## Smart allocation page

| Feature | Status | Evidence |
|---|---|---|
| Unassigned tasks, candidates, ranking, all five scores, explanation | COMPLETED | `AllocationPage.test.tsx`; browser suite 02 |
| Run, compare, view details, approve, reject, review earlier decisions | COMPLETED | `allocation-analytics.test.ts`; browser suite 02 |
| Weights changeable by an administrator only; must add up to 100 | COMPLETED | `allocation-analytics.test.ts` |
| Assignment saved in MySQL | COMPLETED | same |

## Analytics

| Feature | Status | Evidence |
|---|---|---|
| Workload: per member, open tasks, remaining effort, class, capacity, overloaded members, charts | COMPLETED | `allocation-analytics.test.ts`; team members see only their own figures (D12) |
| Risk: high, medium, low, overdue, deadline pressure, dependency risks, explanations, suggested action | COMPLETED | same |
| Skill gap: required and available skills, missing and under-capacity skills, matrix, charts | COMPLETED | same |
| Calculated on the server | COMPLETED | the website only displays API results |

## Chat and live updates

| Feature | Status | Evidence |
|---|---|---|
| Direct chat: find a person, start, instant delivery, stored in MySQL, history, timestamps | COMPLETED | `chat-realtime.test.ts`; browser suite 03 |
| Unread counts, read receipts, typing, online and last seen | COMPLETED | same |
| Edit and delete own messages, message search, attachments | COMPLETED | same; `files.test.ts` |
| Groups: create, rename, description, add and remove members with permission checks | COMPLETED | same |
| Project chat (members are the project members) | COMPLETED | same |
| Socket.IO for chat, typing, presence, receipts, notifications, task creation and updates, assignment, activity, board | COMPLETED | `chat-realtime.test.ts` |
| Authenticated sockets, rooms per organization, project and conversation, several tabs | COMPLETED | same (refused connections, presence with two tabs, access removed while connected) |
| Private events never reach other people | COMPLETED | same |

## Files

| Feature | Status | Evidence |
|---|---|---|
| Upload, download, project files, task and chat attachments | COMPLETED | `files.test.ts`; browser suites 03 and 04 |
| Preview (images, PDF, text), metadata, owner, time, delete | COMPLETED | same |
| Checks: extension, declared type, real content, size, generated file name | COMPLETED | `files.test.ts` |
| No path traversal, no download without permission, no public upload folder | COMPLETED | `files.test.ts` |

## Notifications

| Feature | Status | Evidence |
|---|---|---|
| Assignment, deadline, risk, project, chat, invitation and allocation notifications | COMPLETED | `notifications-monitors.test.ts` and the feature tests |
| Read and unread, mark all as read, preferences | COMPLETED | same; browser suite 04 |
| Delivered live and stored in MySQL | COMPLETED | `chat-realtime.test.ts`; browser suites 01 and 04 |

## Organizations and workspaces

| Feature | Status | Evidence |
|---|---|---|
| Create organization, profile, workspaces, switching | COMPLETED | `organizations.test.ts`; browser suite 01 |
| Invite by e-mail address, accept, expiry | PARTIALLY COMPLETED | complete and tested; the e-mail itself needs SMTP |
| Members, roles, data separated per organization | COMPLETED | `organizations.test.ts` |

## GitHub

| Feature | Status | Evidence |
|---|---|---|
| OAuth connection (state, PKCE, encrypted token), no GitHub password | PARTIALLY COMPLETED | `github.test.ts`, browser suite 06, against the stand-in only |
| Repository selection and details, commits, pull requests, branches | PARTIALLY COMPLETED | same |
| Link commits and pull requests to tasks, shown in project activity | PARTIALLY COMPLETED | same |
| No hosting of repositories | COMPLETED | data is read from GitHub on request and not stored, except the links to tasks |
| OAuth App setup documented | COMPLETED | `docs/GITHUB_SETUP.md`; the GitHub page names the missing settings |

## Database

| Feature | Status | Evidence |
|---|---|---|
| The 11 original tables kept | COMPLETED | `migration.test.ts` |
| Migrations instead of a new schema; nothing dropped | COMPLETED | `database/migrations`; the migration runs twice without changes |
| All listed new entities (27 tables), keys, indexes, constraints, transactions | COMPLETED | `database/schema.sql` (reference) |
| Demo data without real credentials | COMPLETED | `database/seed.sql` (bcrypt hashes of demo passwords) |

## Structure, tests, running and deployment

| Feature | Status | Evidence |
|---|---|---|
| Folder structure | COMPLETED | SQL migrations and `mysql2` instead of an ORM; `backend/src/domain` for the scoring engine; `e2e/` for browser tests |
| Backend, frontend and real-time tests as listed | COMPLETED | `docs/TESTING.md` |
| Type checking and both production builds | COMPLETED | no errors |
| Clean-up: no Swing code, jars or build scripts in the active project | COMPLETED | Java exists only in `legacy-java-backup/` and in the two-file parity harness |
| Runs without Java or a JDK | COMPLETED | the application and all tests run with Node.js only |
| Development scripts, `.env.example`, migration and seed commands, troubleshooting | PARTIALLY COMPLETED | present and tested on Linux; not executed on Windows |
| Deployment preparation and instructions | PARTIALLY COMPLETED | tested locally in production mode; not deployed |
| Documentation | COMPLETED | `README.md` and `docs/` |

## Problems found by the tests and fixed

A selection, because these would have affected real use:

- Downloads failed when the upload folder was below a folder whose name starts with a dot.
- Deleting a task left its files on the disk although the dialog said they would be deleted.
- A file attached in chat but never sent stayed in storage for ever.
- Pages were wider than a phone screen on the board, workload and reports pages.
- The closed mobile navigation could still be reached with the keyboard.
- GitHub: a repository name such as `../..` was passed on to the GitHub API; a refusal by GitHub was reported as a rate limit.
- The text of sent e-mails, with one-time links, was kept in the database.
- A person stayed shown as online when a browser tab closed while it was still connecting.
- Demo deadlines were one day off when the demo data was loaded while the MySQL server and the application were on different calendar days.
- Grey, green and amber text in the light theme was below the contrast of 4.5:1 that WCAG 2.1 AA asks for; some popovers and lists had roles that a screen reader cannot work with; a label that was not chosen in the task form was shown half-transparent.
- On laptop screens around 1366 px wide the names in the candidate comparison were cut off.
- The project and task dialogs lost what was typed in the first instant after they opened (the form was reset right after opening, and the form library ignores input until the next render), and the project dialog was emptied again when the list of workspaces arrived late. For an administrator who edited a project, the manager field did not show the manager of the project when the list of people arrived late. Found by the first runs of the browser tests on GitHub, whose machines are fast enough to type in that instant.
