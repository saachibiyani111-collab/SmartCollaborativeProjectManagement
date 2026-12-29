# Smart Collaborative Project Management

[![checks](https://github.com/saachibiyani111-collab/SmartCollaborativeProjectManagement/actions/workflows/ci.yml/badge.svg)](https://github.com/saachibiyani111-collab/SmartCollaborativeProjectManagement/actions/workflows/ci.yml)

A project management web application for teams, built around one question: **who is the right
person for this task, and why?** For every open task the application scores each team member on
skill, current workload, availability and deadline fit, shows the reasons in plain words, and
assigns nothing until a manager approves.

It started as an Object-Oriented Programming course project, a Java Swing desktop program.
This is the web version: React and TypeScript in the browser, Node.js, Express and Socket.IO on
the server, MySQL 8 underneath. No Java is needed to run it. The scoring engine was ported from
the Java code line by line and is checked against the output of the original program by 362
automated tests.

![Smart allocation: the recommended person for a task, the score split into its four factors, and the reasons](docs/screenshots/allocation.png)

## What it does

- **Smart task allocation.** A ranked list of candidates for a task, the score of each one split
  into its factors, and a written explanation. The manager approves the recommendation, picks
  somebody else, or rejects it; every decision is stored with the scores that applied.
- **Kanban board** with drag and drop. A move by one person appears in every other open browser
  at once, and a task that waits for an unfinished task cannot be started.
- **Workload, deadline-risk and skill-gap analytics**, each with a chart and the numbers behind
  it as a table.
- **What-if simulation.** "What happens if Rohan is on leave?" is answered on a copy of the
  project: affected tasks, new risks, suggested owners. The live data is not changed.
- **Chat** between two people, in groups and per project, with typing indicator, read receipts,
  online status, attachments and search.
- **Files** on tasks, projects and in chat. Every upload is checked by extension, declared type
  and real content, and every download goes through a permission check.
- **Organizations, workspaces and roles** (administrator, project manager, team member), with
  invitations and complete separation between organizations.
- **Notifications** in the app, deadline reminders and high-risk alerts from a background job.
- **GitHub integration** (optional): connect an account with OAuth, link a repository to a
  project, link commits and pull requests to tasks.
- Light and dark theme, and a layout that works on a phone.

## How the allocation score works

```
score = skill x 0.40 + workload suitability x 0.25 + availability x 0.20 + deadline fit x 0.15
        + handoff bonus          (limited to the range 0 to 100)
```

| Factor | What it measures |
|---|---|
| Skill (40%) | How well the person's skill levels meet the levels the task requires |
| Workload (25%) | 100 minus the person's effective workload, which is calculated from open tasks, remaining hours, deadline pressure and dependencies; above 80% load a further 25 points are removed |
| Availability (20%) | 0 when the person is unavailable; otherwise 100 down to 20, depending on the number of open tasks |
| Deadline fit (15%) | The days that are left after the estimated working days, and the person's current load |
| Handoff bonus | Up to 10 points when the person already holds the tasks this one depends on, or has a good handoff history with the people who do |

An administrator can change the four weights (they must add up to 100). Nobody at 90% workload
or more can be given another task, and the server repeats the evaluation at the moment of
approval, so the stored scores are never the ones a browser sent.

![The comparison of all candidates for one task, with the approval step](docs/screenshots/candidates.png)

## A look around

| | |
|---|---|
| ![Dashboard](docs/screenshots/dashboard.png) Dashboard of a project manager | ![Kanban board](docs/screenshots/board.png) Kanban board of a project |
| ![Workload analytics](docs/screenshots/workload.png) Effective workload of every person | ![Risk monitor](docs/screenshots/risk.png) Open tasks ranked by deadline risk |
| ![What-if simulation](docs/screenshots/what-if.png) What-if simulation: a person becomes unavailable | ![Messages](docs/screenshots/messages.png) Project chat |

![The dashboard in the dark theme, and the board and smart allocation on a phone](docs/screenshots/dark-and-phone.png)

## How it is built

```mermaid
flowchart LR
  B["Browser<br/>React, TypeScript, TanStack Query"]
  subgraph S["Node.js server"]
    direction TB
    R["REST API (Express)<br/>routes, validation, controllers"]
    W["Socket.IO<br/>live updates, chat, presence"]
    V["Services<br/>permissions, workflows, notifications"]
    D["Domain<br/>allocation, workload, risk,<br/>skill gap, what-if"]
    P["Repositories<br/>SQL through mysql2"]
    R --> V
    W --> V
    V --> D
    V --> P
  end
  M[("MySQL 8")]
  F[("Uploads folder")]
  G["GitHub API<br/>(optional)"]
  B -- "HTTPS + session cookie" --> R
  B <-- "WebSocket" --> W
  P --> M
  V --> F
  V -.-> G
```

- **Frontend:** React 19, TypeScript, Vite, Tailwind CSS, TanStack Query, dnd-kit, Recharts.
- **Backend:** Node.js, Express 5, TypeScript, Socket.IO, zod for validation.
- **Database:** MySQL 8. There is no ORM: the API uses plain SQL through `mysql2`, and the
  schema changes only through the numbered files in `database/migrations`.
- **The scoring rules are pure functions** in `backend/src/domain`. They know nothing about
  HTTP or SQL, which is what makes it possible to test them against the Java original.
- **MySQL is the source of truth; Socket.IO only delivers.** Every change is stored first and
  announced afterwards, to exactly the people who are allowed to see it.
- **Security:** an HTTP-only session cookie whose token is stored only as a hash, bcrypt for
  passwords, an origin check on every changing request, rate limits, a content security policy,
  encrypted GitHub tokens (AES-256-GCM), and a permission check in one place for every project,
  task, file and conversation.

## How it is checked

| Layer | What runs | Size |
|---|---|---|
| API | Unit tests, parity tests against the Java program, integration tests against a real MySQL database | 580 tests |
| Website | Component tests (Vitest, Testing Library) | 109 tests |
| Browser | The built application in a real browser: several people signed in at once, drag and drop, chat, uploads, a phone-sized screen | 8 suites, 100 checks |
| Accessibility | Part of the browser tests: the pages and the main dialogs pass the automated WCAG 2.1 A and AA checks of axe-core in the light theme, in the dark theme and at phone size | |
| Types and builds | `npm run typecheck`, `npm run build` | |

All of it runs on every push (`.github/workflows/ci.yml`). What the tests cover, and what they
do not prove, is written down in [`docs/TESTING.md`](docs/TESTING.md); the status of every
feature is in [`docs/FEATURE_STATUS.md`](docs/FEATURE_STATUS.md).

---

# Running it on your computer

## 1. What you need

| Software | Version | Check in PowerShell |
|---|---|---|
| Node.js (includes npm) | 20 or newer (developed on 22) | `node -v` |
| MySQL Server | 8.0 or newer, running | `mysql --version` |
| A browser | current Chrome, Edge or Firefox | |

Java or a JDK is **not** needed.

## 2. First start (Windows PowerShell)

Open PowerShell in the project folder (the folder that contains this file).

```powershell
# 1. Create your configuration file
Copy-Item .env.example .env
notepad .env          # set DB_USER and DB_PASSWORD to your MySQL login, then save

# 2. Install the packages (once)
npm install
npm run install:all

# 3. Create the database, its tables and the demo data (once)
npm run db:setup

# 4. Start the application
npm run dev
```

Then open **<http://localhost:5173>**.

- The website runs on `http://localhost:5173`, the API on `http://localhost:5000`.
- Stop everything with `Ctrl + C`.
- `npm run db:setup` creates the database named in `DB_NAME` if it does not exist yet.
  Your MySQL user needs the right to create it (the `root` user has it).

If you prefer two windows instead of `npm run dev`:

```powershell
# window 1                      # window 2
cd backend                      cd frontend
npm install                     npm install
npm run dev                     npm run dev
```

### Demo accounts

`npm run db:setup` loads a small demo organization, "Smart Campus Labs".

| Sign in with | Password | Role |
|---|---|---|
| `admin` | `admin123` | Administrator |
| `manager` | `manager123` | Project manager (Priya Sharma) |
| `kabir` | `kabir123` | Project manager of a second project |
| `aarav`, `meera`, `rohan`, `vikram`, `ishita` | name + `123`, for example `aarav123` | Team member |

To try the live features, sign in as two people in two different browsers (or one normal and
one private window).

These accounts exist for local demonstration only. Delete them or change their passwords
before real use. You can also ignore the demo data: run `npm run db:migrate` instead of
`npm run db:setup` and create your own account with **Create account** on the sign-in page.

## 3. Already have a database from the Java version?

Your data is kept. Make a backup first (`mysqldump`), then:

1. Set `DB_NAME` in `.env` to the existing database.
2. Run `npm run db:migrate` (not `db:setup`).

The migration keeps all rows of the 11 original tables, adds the new columns and tables,
replaces plain-text passwords by bcrypt hashes (the old logins keep working) and puts the
existing people and projects into one organization with one workspace. It never drops or
truncates anything, and running it again changes nothing. This is covered by
`backend/tests/integration/migration.test.ts`, which migrates the original `schema.sql` and
`sample_data.sql`.

## 4. Commands

Run these in the project folder.

| Command | What it does |
|---|---|
| `npm run dev` | Starts API and website for development (reloads on changes) |
| `npm run db:migrate` | Creates the database if needed and applies new migrations |
| `npm run db:seed` | Loads the demo data (refuses when the database already has users) |
| `npm run db:setup` | `db:migrate` followed by `db:seed` |
| `npm run build` | Production build of API (`backend/dist`) and website (`frontend/dist`) |
| `npm start` | Starts the built API (see `docs/DEPLOYMENT.md`) |
| `npm run typecheck` | TypeScript check of both parts |
| `npm test` | All automated tests of API and website (needs MySQL, uses a separate test database) |
| `npm run test:e2e` | Browser tests against the built application (see `docs/TESTING.md`) |

## 5. Folders

```
backend/      Express API, Socket.IO, business logic (src/domain), tests
frontend/     React website (src/features/<area>, components, layouts, pages)
database/     migrations/ (source of truth), seed.sql (demo data), schema.sql (reference)
e2e/          browser tests that drive the built application
uploads/      uploaded files (created at run time; back this folder up)
docs/         migration map, feature status, testing, deployment, GitHub setup, screenshots
.github/      the checks that run on every push (GitHub Actions)
legacy-java-backup/   the original Java project, untouched (not used by the application)
.env.example  every setting with an explanation
```

There is no ORM: the API uses SQL through `mysql2`, and the schema is changed only through
the numbered files in `database/migrations`.

## 6. Settings

All settings live in `.env`; `.env.example` explains each one. The most important:

| Setting | Meaning |
|---|---|
| `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, `DB_NAME` | MySQL connection |
| `PORT` | Port of the API (default 5000) |
| `APP_URL`, `API_URL` | Addresses as the browser sees them |
| `APP_TIMEZONE` | Time zone for deadlines and "overdue" (default `Asia/Kolkata`) |
| `MAX_UPLOAD_MB` | Largest upload (default 10 MB) |
| `SMTP_*` | Optional e-mail server |
| `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET`, `TOKEN_ENCRYPTION_KEY` | Optional GitHub integration |

### E-mail

Without `SMTP_HOST` the application sends no e-mail and still works:

- **Invitations:** the invitation link is shown to the person who invites, to copy and send.
- **Password reset:** in development the reset link is shown on the screen. In production
  (`NODE_ENV=production`) it is not shown; the message is only stored in the database table
  `email_outbox`. Set up SMTP before real use.

With `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD` and `SMTP_FROM` set, both are
sent by e-mail. Sending through a real mail server has not been tested.

### GitHub

Optional. Without credentials the GitHub pages explain what is missing. Setup takes about
five minutes: `docs/GITHUB_SETUP.md`.

## 7. Tests

```powershell
npm test            # API: unit, Java-parity and integration tests; website: component tests
npm run test:e2e    # browser and accessibility tests (first: npm run build, and see docs/TESTING.md)
```

The tests never touch your data: they use their own databases, `smart_project_management_test`
and `smart_project_management_e2e`, which they create and recreate themselves (your MySQL user
needs the right to do that). What is covered, and the results of the last run, are in
`docs/TESTING.md`.

## 8. Putting it online

`docs/DEPLOYMENT.md` has the exact steps: one server that serves API and website, HTTPS,
secure cookies, Socket.IO behind a proxy, persistent uploads, migrations and logging.
The application has **not** been deployed to a public address.

## 9. If something does not work

| Problem | What to do |
|---|---|
| The website shows `The API server is not running` (older copies: `Something went wrong. Please try again.`) on sign-in or **Create account** | The website runs but the API did not start. Read the `[api]` lines in the terminal where `npm run dev` runs; the three rows below cover the usual reasons. After the fix, stop with `Ctrl+C` and run `npm run dev` again. |
| `[api] ... No MySQL server answers at 127.0.0.1:3306` | MySQL is not running or not installed. Start the service: `Start-Service MySQL80` in a PowerShell opened as administrator (the name can differ; see `Get-Service *mysql*`). |
| `[api] ... MySQL refused the login of user "root"` | `DB_USER` / `DB_PASSWORD` in `.env` are not your MySQL login. The MySQL installer on Windows always sets a root password; put it after `DB_PASSWORD=`. Test it with `mysql -u root -p`. |
| `[api] ... The database "smart_project_management" is not set up yet` | Run `npm run db:setup` once. |
| `Access denied for user` | Wrong MySQL user or password in `.env`. Test them with `mysql -u root -p`. |
| You do not want to use the MySQL `root` user | Create a user and put it in `.env`: `CREATE USER 'scpm'@'localhost' IDENTIFIED BY 'a-password'; GRANT ALL ON smart_project_management.* TO 'scpm'@'localhost';` Add the same `GRANT` for `smart_project_management_test` and `smart_project_management_e2e` if you run the tests. |
| `npm run db:seed` says the database already has users | The demo data is loaded only into an empty database. Nothing is wrong; just start the app. |
| Port 5000 or 5173 is already in use | Close the other program, or change `PORT` in `.env` (the website follows it). To see what uses a port: `Get-NetTCPConnection -LocalPort 5000`. |
| The sidebar shows "Reconnecting" instead of "Live updates on" | The API is not running or was restarted. Check the window that runs `npm run dev`. |
| Signed out after every reload | Open the site as `http://localhost:5173`, not `http://127.0.0.1:5173`: for a browser these are different sites with different cookies. |
| `npm` is not recognized | Install Node.js from <https://nodejs.org> and open a new PowerShell window. |
| "running scripts is disabled on this system" when calling `npm` | Run `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned` once, or use `npm.cmd` instead of `npm`. |

Errors of the API appear in the window that runs it. Set `LOG_DIR` in `.env` to also write
them to a file.

## 10. Documentation

| File | Content |
|---|---|
| `docs/FEATURE_STATUS.md` | Every feature with its real status and the tests that prove it |
| `docs/MIGRATION_MAP.md` | What was in the Java project, where it went, scoring rules, limitations, deviations |
| `docs/TESTING.md` | What is tested and how to run it |
| `docs/DEPLOYMENT.md` | Production setup |
| `docs/GITHUB_SETUP.md` | GitHub OAuth App setup |
| `backend/tests/parity/README.md` | How parity with the Java code is proven |
