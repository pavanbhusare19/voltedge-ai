# VoltEdge AI — Production Deployment Guide (Render + Vercel)

This guide covers deploying **VoltEdge AI** with:
- **Backend & SQLite Persistence on Render** (`voltedge-api` + optional `voltedge-ai-python`)
- **Frontend SPA on Vercel** (React + Vite + Tailwind CSS + Chart.js)

---

## 1. Architecture Overview

| Component | Host | Entrypoint / Build | Notes |
| --- | --- | --- | --- |
| React + Vite Frontend | **Vercel** | `npm run build` -> `dist/` | Rewrites `/api/*` via `vercel.json` or calls `VITE_API_BASE_URL` directly |
| Express + SQLite API + Edge AI | **Render (Node Web Service)** | `npm ci && npm run build` / `npm start` | Mounts Persistent Disk at `/var/data` (`WAL` mode + hot backups) |
| Python Flask + Scikit-learn AI *(Optional)* | **Render (Python Web Service)** | `pip install -r requirements.txt` / `gunicorn app:app` | Linked via `AI_SERVICE_URL` on `voltedge-api` |

---

## 2. Deploy Backend to Render

### Option A — Blueprint (`render.yaml`)
1. Push your repository to GitHub/GitLab.
2. In Render Dashboard, click **New + -> Blueprint** and select your repository.
3. Render automatically reads `/render.yaml` and creates:
   - `voltedge-api` (Node.js + Persistent Disk mounted at `/var/data`)
   - `voltedge-ai-python` (Python Flask + Scikit-learn microservice)
4. Supply the prompted secrets for `voltedge-api`:
   - `ADMIN_PASSCODE`: Strong operator passcode (min. 8+ chars) for signing in to the Operator Console. *(If left empty, the first operator to open the Console claims and stores a salted scrypt hash in SQLite.)*
   - `CORS_ALLOWED_ORIGINS`: Your Vercel production URL, e.g. `https://voltedge-ai.vercel.app`
   - `AI_SERVICE_URL` *(optional)*: Internal/public URL of `voltedge-ai-python` (e.g. `https://voltedge-ai-python.onrender.com`)

### Option B — Manual Render Web Service
- **Runtime**: Node (`>= 22.x`)
- **Build Command**: `npm ci && npm run build`
- **Start Command**: `npm start`
- **Health Check Path**: `/api/health`
- **Persistent Disk**: Mount Path `/var/data` (`5 GB`)
- **Environment Variables**:
  - `NODE_ENV=production`
  - `DATABASE_PATH=/var/data/voltedge.db`
  - `BACKUP_DIR=/var/data/backups`
  - `BACKUP_RETENTION_COUNT=14`
  - `BACKUP_INTERVAL_HOURS=6`
  - `ADMIN_PASSCODE=<strong-passcode>`
  - `CORS_ALLOWED_ORIGINS=https://your-frontend.vercel.app`

---

## 3. Deploy Frontend to Vercel

1. Import the repository into **Vercel** (`Framework Preset: Vite`, Build `npm run build`, Output `dist`).
2. Update `/vercel.json` rewrite destination if your Render service URL differs from `https://voltedge-api.onrender.com`:
   ```json
   {
     "source": "/api/(.*)",
     "destination": "https://YOUR-RENDER-SERVICE.onrender.com/api/$1"
   }
   ```
   *Alternatively*, set `VITE_API_BASE_URL=https://YOUR-RENDER-SERVICE.onrender.com` in **Vercel -> Settings -> Environment Variables** and keep `CORS_ALLOWED_ORIGINS` updated on Render.
3. Deploy and visit your Vercel URL:
   - The public Landing Page loads immediately.
   - Clicking **Admin Console** prompts for your Operator Passcode (or first-run passcode setup if `ADMIN_PASSCODE` was omitted).

---

## 4. SQLite Persistence, Hot Backups & Restore

- **Persistent Storage**: SQLite runs in `WAL` mode (`PRAGMA journal_mode = WAL; synchronous = NORMAL;`) at `DATABASE_PATH` (`/var/data/voltedge.db` on Render Disk).
- **Automated Hot Backups**: In `NODE_ENV=production`, `server/backup.ts` executes atomic `VACUUM INTO` snapshots every `BACKUP_INTERVAL_HOURS` (default `6` hours) into `BACKUP_DIR`, retaining the newest `BACKUP_RETENTION_COUNT` snapshots (default `10`, `14` in `render.yaml`).
- **On-Demand UI & CLI Backups**:
  - **UI**: Console -> **Settings** -> **Database Persistence & Backups** -> **Create Backup Snapshot** / **Download**.
  - **CLI (Render Shell)**: `npm run db:backup`
- **Restore from Snapshot (Render Shell)**:
  ```bash
  cp /var/data/backups/voltedge-backup-YYYYMMDD-HHMMSS-NNN.db /var/data/voltedge.db
  rm -f /var/data/voltedge.db-wal /var/data/voltedge.db-shm
  ```
  Then restart the Render service.

---

## 5. Security Checklist

- **Authenticated APIs**: All operational, settings, AI, IoT, and backup endpoints require a signed Bearer token issued by `/api/auth/login` or `/api/auth/claim`.
- **In-Memory Tokens**: Operator session tokens are kept strictly in browser memory (never `localStorage` or `sessionStorage`) and signed with HMAC-SHA256 (`24h` TTL).
- **Zero Credential Leakage**: `GET /api/settings` filters keys via an explicit allowlist so password hashes are never returned.
- **CORS Allowlist**: Cross-origin API access is restricted to origins listed in `CORS_ALLOWED_ORIGINS` and `APP_URL`.
- **Rate Limiting**: Authentication endpoints (`/api/auth/login`, `/api/auth/claim`) enforce IP-based throttling (`15` attempts / `15` minutes -> HTTP `429`).
- **Backups Path Confinement**: Backup downloads validate strict `voltedge-backup-*.db` filenames and confine paths inside `BACKUP_DIR`.

---

## 6. Authentication, Google OAuth, SMTP & Android APK Builds

For full configuration details on User Registration, Google Identity Services (`GOOGLE_CLIENT_ID` / `VITE_GOOGLE_CLIENT_ID`), SMTP Password Reset emails, RBAC role permissions, US Dollar (`USD`) currency standardization, and building the Capacitor Android `.apk` (`android/`), see [`/docs/AUTH_AND_SETUP.md`](./docs/AUTH_AND_SETUP.md).

