# Testing

Three layers of automated tests. All numbers below are from the last complete run, made on a
clean copy of the project that was installed with the commands from the README
(Node.js 22, MySQL 8.0, Chrome, Linux). The same commands run on GitHub on every push to
`main` and on every pull request: `.github/workflows/ci.yml`.

| Layer | Command | Result of the last run |
|---|---|---|
| API: unit, Java parity, integration | `npm test --prefix backend` | 11 files, **580 passed**, 0 failed |
| Website: components | `npm test --prefix frontend` | 14 files, **109 passed**, 0 failed |
| Browser: the built application | `npm run test:e2e` | 8 suites, **101 checks passed**, 0 failed |
| TypeScript | `npm run typecheck` | no errors |
| Production builds | `npm run build` | API and website build without errors |

`npm test` in the project folder runs the first two.

## What the tests do not prove

- **GitHub** is tested against a local stand-in that follows GitHub's documented rules, not
  against the real github.com (that needs an OAuth App; see `docs/GITHUB_SETUP.md`).
- **E-mail delivery** through a real SMTP server was not tested. Without SMTP the application
  records messages instead of sending them, and that path is tested.
- **Windows** was not available for the test run. The npm scripts contain nothing specific to
  one operating system, but the PowerShell commands in the README were not executed.
- **Firefox and Safari** were not used; the browser suites ran in Chrome.
- **Accessibility** is checked with axe-core, which finds contrast, naming and structure
  problems automatically. No test with a screen reader was made.
- **Deployment** to a public server was not done. Production mode was tested locally.
- There is no load or performance test.

## 1. API tests (`backend/tests`)

They run against the real Express application and a real MySQL database named
`smart_project_management_test`, which they create and recreate themselves. The reset code
refuses any database whose name does not end in `_test` or `_e2e`. Set `TEST_DB_NAME` to
use another name. Your MySQL user needs the right to create and drop that database.

| File | Tests | What it covers |
|---|---|---|
| `unit/domain.test.ts` | 31 | Scoring rules, workload thresholds, risk, dependencies, dates, formatting |
| `parity/legacyParity.test.ts` | 362 | The TypeScript engine against output of the **original Java code**: 25 scenarios, exactly equal numbers and texts for allocation, workload, risk, skill gap, dependencies, progress rules, confidence growth and what-if |
| `integration/migration.test.ts` | 8 | Migrating the original 11-table database: every row kept, plain-text passwords hashed, old logins work, running twice changes nothing; the demo data counts its dates from the application's today |
| `integration/auth.test.ts` | 21 | Registration, sign-in, sign-out, sessions, password reset, profile, rate limits, origin check |
| `integration/organizations.test.ts` | 17 | Organizations, workspaces, invitations (expiry, acceptance), roles, isolation between organizations |
| `integration/projects-tasks.test.ts` | 27 | Projects and tasks, members, board moves, dependencies and cycles, subtasks, comments, labels, permissions |
| `integration/allocation-analytics.test.ts` | 22 | Allocation through the API equals the Java result for the original data; approve, reject, override, weights (administrator only), workload, risk, skill gap, what-if, reports |
| `integration/chat-realtime.test.ts` | 22 | Chat over REST and Socket.IO: delivery, presence with several tabs and with a tab that closes while it connects, typing, read receipts, task broadcasts and notifications reach only the entitled people, refused connections |
| `integration/files.test.ts` | 25 | Upload validation (extension, declared type, real content, size), generated names, permission-checked downloads, path tricks, deletion, clean-up |
| `integration/notifications-monitors.test.ts` | 18 | Notification centre, preferences, privacy; deadline-risk alerts, reminders, automatic project completion |
| `integration/github.test.ts` | 27 | OAuth with state and PKCE, encrypted token, repositories, commits, pull requests, branches, links to tasks, permissions, revoked token, rate limit, unreachable GitHub |

Useful variants: `npm run test:unit --prefix backend` (no database needed for
`unit` and `parity`) and `npm run test:integration --prefix backend`.

### Parity with the Java code

`backend/tests/parity/golden/*.json` contains inputs and outputs produced by the original,
unmodified Java services. The tests replay the inputs through the TypeScript code and require
identical results, so Java is **not** needed to run them. `backend/tests/parity/README.md`
explains how the files were produced and how to regenerate them (only that needs a JDK).

## 2. Website tests (`frontend/src/**/*.test.tsx`)

Component tests with Vitest and Testing Library; the API is replaced by test doubles.

| File | Tests | What it covers |
|---|---|---|
| `App.test.tsx` | 6 | Routing, guards for guests and members, navigation by role |
| `features/auth/LoginPage.test.tsx` | 4 | Form validation, error messages |
| `features/dashboard/DashboardPage.test.tsx` | 3 | Dashboards by role, loading and error states |
| `features/kanban/KanbanBoard.test.tsx` | 7 | Columns, filters, saving a move with its position, the server's reason when a move is refused, permissions |
| `features/tasks/TaskFormModal.test.tsx` | 4 | Task form validation |
| `features/projects/ProjectFormModal.test.tsx` | 5 | Project form while its lists are still loading: typed text is kept, the default workspace and the manager of the project are shown, nothing can be sent too early |
| `features/allocation/AllocationPage.test.tsx` | 5 | Recommendation and ranked candidates with factor scores, choosing another candidate, rejecting, candidate pool |
| `components/ScoreBar.test.tsx` | 4 | Score breakdown |
| `utils/format.test.ts` | 6 | Dates, sizes, labels |
| `features/chat/Thread.test.tsx` | 19 | Conversation list and thread, live events, typing, read receipts, edit, delete |
| `features/files/FilesPage.test.tsx` | 12 | File manager, upload dialog, client-side checks, permissions, paging |
| `features/notifications/NotificationsPage.test.tsx` | 9 | Notification centre, filters, mark read, delete |
| `features/github/Github.test.tsx` | 22 | GitHub pages in every state (not set up, not connected, connected, errors) |

## 3. Browser tests (`e2e/`)

These drive the **built** application in a real browser, with the API serving the website on
one address exactly as in the recommended deployment (including the security headers).
Several people are signed in at the same time to check live updates.

```powershell
npm run build                 # in the project folder
cd e2e
npm install
npm run browser               # downloads a browser once
npm test                      # all suites;  "npm test -- 03 04" runs only some
```

To use an installed Chrome or Edge instead of the download, set its path first:
`$env:CHROME_PATH = "C:\Program Files\Google\Chrome\Application\chrome.exe"`.

For every suite the runner recreates the database `smart_project_management_e2e`
(set `E2E_DB_NAME` for another name ending in `_e2e`), starts the API on port 5055
(`E2E_PORT`) and stops it afterwards. Your own database and uploads are not touched.

| Suite | Checks | What it covers |
|---|---|---|
| `01-accounts-and-navigation` | 16 | Register, organization, sign-in and sign-out, password reset, invitation, global search, live notification bell, workspace switcher, dark theme |
| `02-projects-board-allocation` | 23 | Board with real drag and drop, live move in another browser, blocked tasks, smart allocation with approval and history, weights, what-if, reports, team, permissions; text typed in the instant a dialog opens is kept |
| `03-chat` | 14 | Two people chatting: delivery, unread, typing, presence, read receipt, edit, delete, attachments, groups, project chat, search |
| `04-files-notifications` | 14 | Upload, PDF and text preview, download, refused files, live file list, permissions, notification centre and preferences |
| `05-github-not-configured` | 3 | GitHub pages on a server without GitHub credentials |
| `06-github-stand-in` | 11 | Connect, repositories, link to project, commits, pull requests, branches, link to task, disconnect (against the local stand-in) |
| `07-mobile-layout` | 8 | Phone-sized screen (390 px): navigation drawer, search, every main page fits without sideways scrolling, board scrolls in its own area, chat on one pane |
| `08-accessibility` | 12 | axe-core, WCAG 2.1 A and AA rules: 4 public and 29 application pages in the light theme, the same pages in the dark theme and at phone size, pages of an administrator and of a team member; the open task dialog, menus, notifications, account and search; Escape returns the focus to the button of a menu; a wide table scrolls with the keyboard |

Suites 02 to 06 were also run with `E2E_NODE_ENV=production` and passed (before suite 07 existed). Suite 01 needs
development mode, because it follows the password reset link that is shown on screen only then.

Set `E2E_SCREENSHOTS=1` to save screenshots to `e2e/screenshots`. Logs of the API during a
run are in `e2e/logs`.

## Checked by hand

- Screens were looked at in light and dark theme at 1440 px and 390 px width while they were
  built (dashboards, board, task, allocation, analytics, messages, files, notifications, GitHub).
- Response headers in production mode: `HttpOnly; Secure; SameSite=Lax` session cookie,
  content security policy, HSTS, 403 for requests from another origin.
