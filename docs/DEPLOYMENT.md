# Putting the application online

This delivery was built and tested locally. **It was not deployed to a public address**, so no
public URL exists yet. This page gives the exact steps to do that.

What was verified locally in production mode (`NODE_ENV=production`, one server that serves
both API and website, built code): the browser suites 02 to 06, the security headers, secure
session cookies and the origin check. See `docs/TESTING.md`.

## The recommended setup: one server

```
Browser ──HTTPS──> reverse proxy (nginx, Caddy or your hosting platform)
                        │  http://127.0.0.1:5000
                        ▼
                   Node.js process  ── serves the website (frontend/dist)
                                    ── /api        REST API
                                    ── /socket.io  live updates
                        │
                        ├── MySQL 8
                        └── uploads folder on a disk that survives restarts
```

One address for everything keeps cookies, uploads and live updates simple and safe.

## What you need

- A Linux server or a hosting platform that runs Node.js 20+ and supports WebSockets
- MySQL 8 (on the server or a managed database)
- A domain name with HTTPS
- A folder that is kept across restarts and deployments, for uploaded files

## Step by step (Ubuntu server with nginx)

### 1. Database

```sql
CREATE DATABASE smart_project_management CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE USER 'scpm'@'localhost' IDENTIFIED BY 'choose-a-long-password';
GRANT ALL PRIVILEGES ON smart_project_management.* TO 'scpm'@'localhost';
```

### 2. Code and configuration

Copy the project to the server (for example `/opt/scpm`), without `node_modules` and without
your local `.env`. Create `/opt/scpm/.env`:

```ini
NODE_ENV=production
PORT=5000

# the address people open; the same for both because one server does everything
APP_URL=https://pm.example.com
API_URL=https://pm.example.com
SERVE_FRONTEND=true
TRUST_PROXY=true

DB_HOST=127.0.0.1
DB_PORT=3306
DB_USER=scpm
DB_PASSWORD=choose-a-long-password
DB_NAME=smart_project_management
# DB_SSL=true            # for a managed database that requires TLS

COOKIE_SECURE=true
COOKIE_SAMESITE=lax
TOKEN_ENCRYPTION_KEY=<64 hex characters, see below>

APP_TIMEZONE=Asia/Kolkata
UPLOAD_DIR=/var/lib/scpm/uploads
LOG_DIR=/var/log/scpm
MAX_UPLOAD_MB=10

SMTP_HOST=smtp.example.com
SMTP_PORT=587
SMTP_USER=...
SMTP_PASSWORD=...
SMTP_FROM=Project Management <no-reply@example.com>
```

Create the key once and keep it: `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`.

```bash
sudo mkdir -p /var/lib/scpm/uploads /var/log/scpm
sudo chown -R scpm:scpm /var/lib/scpm /var/log/scpm     # the user that runs the app
chmod 600 /opt/scpm/.env
```

### 3. Install, build, migrate

```bash
cd /opt/scpm
npm ci --prefix backend
npm ci --prefix frontend
npm run build                         # backend/dist and frontend/dist
npm run migrate:prod --prefix backend # creates or updates the tables; never drops data
```

Do **not** run the seed on a real installation: it creates demo accounts with known
passwords. Open the site and use **Create account**; the first person creates the organization
and becomes its administrator.

### 4. Keep it running (systemd)

`/etc/systemd/system/scpm.service`:

```ini
[Unit]
Description=Smart Collaborative Project Management
After=network.target mysql.service

[Service]
WorkingDirectory=/opt/scpm/backend
ExecStart=/usr/bin/node dist/server.js
Restart=always
User=scpm
Environment=NODE_ENV=production

[Install]
WantedBy=multi-user.target
```

```bash
sudo systemctl daemon-reload
sudo systemctl enable --now scpm
curl http://127.0.0.1:5000/api/health      # {"status":"ok","database":true,...}
```

### 5. HTTPS and WebSockets (nginx)

```nginx
server {
    listen 80;
    server_name pm.example.com;
    return 301 https://$host$request_uri;
}

server {
    listen 443 ssl;
    server_name pm.example.com;

    ssl_certificate     /etc/letsencrypt/live/pm.example.com/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/pm.example.com/privkey.pem;

    client_max_body_size 12m;            # a little more than MAX_UPLOAD_MB

    location / {
        proxy_pass http://127.0.0.1:5000;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        # needed for Socket.IO (live updates and chat)
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "upgrade";
        proxy_read_timeout 120s;
    }
}
```

Get the certificate with `sudo certbot --nginx -d pm.example.com`.

## How each requirement is met

| Requirement | Where |
|---|---|
| Frontend production build | `npm run build` → `frontend/dist`, served by the API when `SERVE_FRONTEND=true` |
| Backend production build | `npm run build` → `backend/dist`, started with `node dist/server.js` |
| Production database | `DB_*` settings; `DB_SSL=true` for managed databases |
| Environment variables | `.env` in the project folder, or real environment variables (they win over the file) |
| HTTPS | Terminated by the proxy; `TRUST_PROXY=true` lets the app see the real protocol and client address. The app sends HSTS and a content security policy. |
| Secure cookies | `COOKIE_SECURE=true`: the session cookie is `HttpOnly; Secure; SameSite=Lax` |
| CORS | Only `APP_URL` (or the list in `CORS_ORIGINS`) may call the API with cookies; other origins get 403 on every changing request and cannot open a Socket.IO connection |
| Socket.IO | Same address as the site, path `/socket.io`; the proxy must pass the `Upgrade` headers |
| Persistent files | `UPLOAD_DIR` on a disk that survives restarts; include it in backups |
| Migrations | `npm run migrate:prod --prefix backend` on every update, before the restart |
| Error logging | Errors go to standard output (journald: `journalctl -u scpm`) and to `LOG_DIR/error.log` |
| Health check | `GET /api/health` answers 200, or 503 when the database cannot be reached |

## Hosting platforms (Render, Railway, Fly.io and similar)

The same setup works on platforms that build from a repository:

| Setting | Value |
|---|---|
| Build command | `npm ci --prefix backend && npm ci --prefix frontend && npm run build` |
| Start command | `npm run migrate:prod --prefix backend && npm start` |
| Health check path | `/api/health` |
| Environment | the variables from step 2; `PORT` is usually set by the platform; `APP_URL` and `API_URL` = the public address |
| Disk | attach a persistent disk and point `UPLOAD_DIR` to it; without one, uploads are lost on every deployment |
| Database | a managed MySQL 8; set `DB_SSL=true` if required |

Run exactly **one** instance (see "Limits" below). These steps were not tried on a platform
in this delivery.

## Website and API on different addresses (optional)

If you want `app.example.com` for the website and `api.example.com` for the API:

1. Build the website with the API address: `VITE_API_URL=https://api.example.com npm run build --prefix frontend`.
2. On the API set `APP_URL=https://app.example.com`, `API_URL=https://api.example.com`, `SERVE_FRONTEND=false`.
3. Both names must belong to the **same site** (same main domain). The session cookie then
   works with `COOKIE_SAMESITE=lax`.

Two unrelated domains (for example a `vercel.app` website with an `onrender.com` API) are
**not supported**: several browsers block the session cookie in that situation.
This two-address setup was not tested in this delivery; the one-server setup was.

## Updating

```bash
cd /opt/scpm            # after copying the new version over the old one
npm ci --prefix backend && npm ci --prefix frontend
npm run build
npm run migrate:prod --prefix backend
sudo systemctl restart scpm
```

## Backups

- Database: `mysqldump --single-transaction smart_project_management > backup.sql`
- Files: the `UPLOAD_DIR` folder
- The `.env` file, in particular `TOKEN_ENCRYPTION_KEY`

## Before real use

- [ ] Do not load the demo data, or delete the demo accounts
- [ ] `NODE_ENV=production`, `COOKIE_SECURE=true`, HTTPS only
- [ ] A dedicated MySQL user with a strong password
- [ ] SMTP configured (password reset needs it in production)
- [ ] Backups of the database and the uploads folder
- [ ] `TOKEN_ENCRYPTION_KEY` stored somewhere safe

## Limits to know

- **One instance.** Who is online, typing indicators, the request limiter and the Socket.IO
  rooms live in the memory of the Node.js process. Running several instances behind a load
  balancer would need a shared Socket.IO adapter (Redis) and sticky sessions, which are not
  part of this delivery.
- **Uploads are stored on the server's disk**, not in object storage. There is no virus scan;
  the type and content of every upload are checked.
- **Background checks** (deadline risks, reminders, clean-up) run inside the same process every
  `MONITOR_INTERVAL_SECONDS`.
