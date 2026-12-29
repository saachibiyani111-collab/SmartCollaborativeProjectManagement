# Smart Collaborative Project Management

A web application for planning projects and assigning tasks in a team. It started as a Java
Swing desktop program; this version runs in a browser and needs **no Java**.

- **Frontend:** React, TypeScript, Vite, Tailwind CSS
- **Backend:** Node.js, Express, TypeScript, Socket.IO
- **Database:** MySQL 8

What it does: projects and a Kanban board, smart task allocation with explained scores,
workload, deadline-risk and skill-gap analytics, what-if simulation, real-time chat (direct,
group and project), file sharing, notifications, organizations with workspaces and invitations,
and an optional GitHub integration.

The smart allocation engine is the one from the original program, ported line by line and
checked against the original Java code on 25 scenarios (see `docs/MIGRATION_MAP.md`).

---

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
docs/         migration map, feature status, testing, deployment, GitHub setup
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
sent by e-mail. Sending through a real mail server was not tested in this delivery.

### GitHub

Optional. Without credentials the GitHub pages explain what is missing. Setup takes about
five minutes: `docs/GITHUB_SETUP.md`.

## 7. Tests

```powershell
npm test            # API: unit, Java-parity and integration tests; website: component tests
npm run test:e2e    # browser tests (first: npm run build, and see docs/TESTING.md)
```

The tests never touch your data: they use their own databases, `smart_project_management_test`
and `smart_project_management_e2e`, which they create and recreate themselves (your MySQL user
needs the right to do that). What is covered, and the results of the last run, are in
`docs/TESTING.md`.

## 8. Putting it online

`docs/DEPLOYMENT.md` has the exact steps: one server that serves API and website, HTTPS,
secure cookies, Socket.IO behind a proxy, persistent uploads, migrations and logging.
This delivery was **not** deployed to a public address.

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
| Demo dates look one day off | The demo data uses the date of the MySQL server; the app uses `APP_TIMEZONE`. Around midnight they can differ by a day. This affects demo data only. |

Errors of the API appear in the window that runs it. Set `LOG_DIR` in `.env` to also write
them to a file.

## 10. Documentation

| File | Content |
|---|---|
| `docs/COMPLETION_REPORT.md` | Every requested feature with its real status |
| `docs/MIGRATION_MAP.md` | What was in the Java project, where it went, scoring rules, limitations, deviations |
| `docs/TESTING.md` | What is tested and how to run it |
| `docs/DEPLOYMENT.md` | Production setup |
| `docs/GITHUB_SETUP.md` | GitHub OAuth App setup |
| `backend/tests/parity/README.md` | How parity with the Java code is proven |
