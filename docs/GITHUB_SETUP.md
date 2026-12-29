# GitHub integration: setup

The application can show the commits, pull requests and branches of a GitHub repository next to
a project, and link single commits and pull requests to tasks.

It talks to GitHub through GitHub's official OAuth web flow and REST API. It does **not** host
repositories, it never asks for a GitHub password, and it only reads: it never pushes, merges or
changes anything in a repository.

Until the three settings below are present, the GitHub pages explain what is missing and
everything else in the application works as usual.

## 1. Create an OAuth App on GitHub

1. On GitHub open **Settings → Developer settings → OAuth Apps → New OAuth App**
   (for an organization: **Organization settings → Developer settings → OAuth Apps**).
2. Fill in the form:

   | Field | Local development | Hosted installation |
   |---|---|---|
   | Application name | anything, for example `SmartCollab (local)` | anything |
   | Homepage URL | `http://localhost:5173` | the address people open, for example `https://pm.example.com` |
   | Authorization callback URL | `http://localhost:5000/api/github/oauth/callback` | `<API_URL>/api/github/oauth/callback` |

   The exact callback URL for your installation is shown on the **GitHub** page of the
   application when you are signed in as an administrator. It is always
   `API_URL` + `/api/github/oauth/callback`.
3. Register the app, then press **Generate a new client secret**. Copy the client ID and the
   secret; GitHub shows the secret only once.

## 2. Add the settings to `.env`

In the `.env` file in the project folder (copy `.env.example` if you have none yet):

```ini
GITHUB_CLIENT_ID=<client ID of the OAuth App>
GITHUB_CLIENT_SECRET=<client secret of the OAuth App>
TOKEN_ENCRYPTION_KEY=<64 hexadecimal characters>
```

`TOKEN_ENCRYPTION_KEY` encrypts the GitHub tokens in the database. Create one in PowerShell:

```powershell
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

Keep this key. If it is lost or changed, the stored GitHub tokens can no longer be read and
everybody has to connect GitHub again (nothing else is affected).

`API_URL` and `APP_URL` must be the addresses that a browser really uses, because GitHub sends
the browser back to `API_URL` and the application then returns to `APP_URL`.

Restart the API server after changing `.env`.

## 3. Connect and link

1. Sign in and open **GitHub** in the sidebar. Press **Connect GitHub**, approve on GitHub and
   you are sent back to the application.
2. Open a project, tab **GitHub**, choose a repository and press **Link repository**
   (project managers and administrators only).
3. Open a task of that project. In the **GitHub** panel, link a commit by its SHA or a pull
   request by its number.

## What is requested from GitHub

| Setting | Default | Meaning |
|---|---|---|
| `GITHUB_OAUTH_SCOPE` | `read:user repo` | What GitHub asks the person to allow. |

- `read:user` reads the account name and avatar.
- `repo` is needed to read **private** repositories. GitHub's OAuth Apps have no read-only
  permission for private repositories, so GitHub describes this permission as full access.
  This application only sends read requests.
- To work with public repositories only, set `GITHUB_OAUTH_SCOPE=read:user`. Private
  repositories then cannot be listed or linked.

For GitHub Enterprise Server set `GITHUB_WEB_URL=https://HOSTNAME` and
`GITHUB_API_URL=https://HOSTNAME/api/v3`.

## How the connection is protected

- The sign-in uses a random `state` value and PKCE (S256). Both are kept in an encrypted,
  HTTP-only cookie that is valid for ten minutes and for one attempt.
- The access token is stored encrypted (AES-256-GCM) and is never sent to a browser.
- **Disconnect** revokes the token at GitHub and deletes it here.
- A connection belongs to one person. Other people cannot use it to list repositories.

## Who can see a linked repository

Linking a repository is a decision of the project manager: **every member of the project then
sees its recent commits, pull requests and branches inside the application**, also members who
cannot open the repository on GitHub. Members who have connected their own GitHub account read
through their own connection; the others read through the connection of the person who linked
the repository. If that person disconnects, the others are asked to connect their own account.

People outside the project, and other organizations, cannot see anything of it.

## What was tested, and what was not

The integration is covered by automated tests against a local stand-in for GitHub
(`backend/tests/mocks/github-mock.ts`) that follows GitHub's documented rules: the complete
sign-in with `state` and PKCE, token storage, repositories, commits, pull requests, branches,
links to tasks, permissions, revoked tokens, rate limits and an unreachable GitHub.

**It was not run against the real github.com**, because that needs an OAuth App with its own
client ID and secret. After step 1 to 3 above, please check once with your own account:

1. **Connect GitHub** returns to the application and shows your GitHub user name.
2. Your repositories are listed.
3. A linked repository shows commits, pull requests and branches.
4. A commit SHA and a pull request number can be linked to a task.
5. **Disconnect** removes the application from
   <https://github.com/settings/applications> (tab *Authorized OAuth Apps*).

## If something does not work

| What you see | Likely reason |
|---|---|
| GitHub shows an error about the `redirect_uri` instead of the approval page | The callback URL in the OAuth App is not exactly `API_URL` + `/api/github/oauth/callback`. |
| "The GitHub sign-in session expired" after approving | The browser did not send the cookie back. Open the application with the same host name as in `APP_URL` and `API_URL` (`localhost` and `127.0.0.1` are different hosts for a browser), and finish the sign-in within ten minutes. |
| "GitHub rejected the sign-in" | Wrong client secret, or the approval link was used twice. |
| "GitHub refused access" | The organization that owns the repository restricts OAuth Apps or uses single sign-on. An owner has to approve the app in the organization's settings on GitHub. |
| "GitHub is limiting requests right now" | The hourly limit of the GitHub API was reached. Wait and press "Read again from GitHub". |
| "Your GitHub connection has expired or was revoked" | The app was removed on GitHub, or the token was revoked. Press **Connect GitHub** again. |
