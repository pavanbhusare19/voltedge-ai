# VoltEdge AI — Authentication, RBAC, USD Currency & Android Build Guide

## 1. Authentication & User Lifecycle

VoltEdge AI implements real server-side authentication backed by SQLite (`/server/auth.ts` in Node.js and `/backend/auth_service.py` in Python Flask):

- **Registration (`POST /api/auth/register`)**:
  - Collects **Full Name**, **Email Address**, **Mobile Number**, **Password**, **Confirm Password**, and **Terms & Conditions** consent.
  - Enforces password complexity (`8+` characters with uppercase, lowercase, and numeric digit), duplicate-email rejection (`HTTP 409`), and **bcrypt (cost 12)** hashing (or Argon2/bcrypt in Flask).
  - Public self-registration strictly assigns the `Customer` role; higher roles cannot be self-assigned via registration payloads.
- **Email & Password Login (`POST /api/auth/login`)**:
  - Supports **Show/Hide Password**, **Remember Me** (`30`-day `HttpOnly`, `SameSite` session cookie), **Forgot Password**, and automatic role-appropriate routing.
- **Google Identity Services (`POST /api/auth/google`)**:
  - Uses real Google ID token verification on the backend (`https://oauth2.googleapis.com/tokeninfo` in Express and `google.oauth2.id_token.verify_oauth2_token` in Flask), matching the token's `aud` claim against `GOOGLE_CLIENT_ID`.
  - Links existing accounts by email or provisions a new `Customer` account with `auth_provider = 'google'`.
  - Never fakes login if Google OAuth is unconfigured (`HTTP 503` with clear setup instructions).
- **Forgot & Reset Password**:
  - `POST /api/auth/forgot-password` generates a cryptographically random token (`crypto.randomBytes(32)`), stores only its **SHA-256 hash** and 30-minute expiration in `password_reset_tokens`, and dispatches the reset URL (`?reset_token=...`) via Nodemailer SMTP. Returns a generic non-enumerating `200` message regardless of whether the email exists.
  - `GET /api/auth/reset-password/validate` validates active tokens and `POST /api/auth/reset-password` atomically updates the bcrypt password hash and marks the token consumed.
- **Logout (`POST /api/auth/logout`)**:
  - Revokes the active Bearer token server-side and clears the `voltedge_session` `HttpOnly` cookie.

---

## 2. Google Cloud OAuth 2.0 Setup

1. Open [Google Cloud Console](https://console.cloud.google.com/) -> **APIs & Services -> Credentials**.
2. Create an **OAuth 2.0 Client ID** with Application type **Web application**.
3. Under **Authorized JavaScript origins**, add:
   - `http://localhost:3000` (local dev)
   - Your production web URL (`APP_URL` / Vercel URL)
4. Copy the Client ID into both environment variables:
   - `GOOGLE_CLIENT_ID="<your-client-id>.apps.googleusercontent.com"` (backend token audience verification)
   - `VITE_GOOGLE_CLIENT_ID="<your-client-id>.apps.googleusercontent.com"` (frontend GIS button initialization)

---

## 3. SMTP Email Setup (Forgot & Reset Password)

Configure standard SMTP credentials on the backend for Nodemailer (`/server/email.ts`):

- `SMTP_HOST` (e.g., `smtp.gmail.com`, `smtp.sendgrid.net`, or `smtp.mailgun.org`)
- `SMTP_PORT` (`587` for STARTTLS or `465` for SMTPS)
- `SMTP_SECURE` (`true` for port `465`, `false` for `587`)
- `SMTP_USER` / `SMTP_PASS` (use an App Password or transactional SMTP key)
- `SMTP_FROM` (e.g., `"VoltEdge AI <no-reply@voltedge.ai>"`)

---

## 4. Role-Based Access Control (RBAC) Matrix

| Module / Capability | Super Admin | Station Admin | Operator | Customer |
| --- | --- | --- | --- | --- |
| Dashboard Overview | Full Network | Full Network | Full Network | Scoped Driver View |
| Stations & Chargers | Create / Edit / Delete | Create / Edit | View + Relay Control | View Only |
| Live Charging Sessions | All Sessions | All Sessions | Start / Stop All | Own Self-Service Only |
| AI Load Optimizer | View + Apply Cap | View + Apply Cap | Recompute / View | Restricted (`403`) |
| Energy Analytics & IoT & Reports | Full Access | Full Access | Full + Simulate | Restricted (`403`) |
| Customers | Full CRUD | Create / Edit | View Only | Restricted (`403`) |
| Tariffs & Pricing | Full Edit & Create | Full Edit & Create | View Only | View Only |
| Transactions & Invoices | Full Ledger + Create | Full Ledger + Create | Full Ledger View | Own Invoices Only |
| Settings | Edit Platform & IoT | Edit Platform & IoT | Read-Only View | Restricted (`403`) |
| User & Role Management / Backups | Full Access | Restricted (`403`) | Restricted (`403`) | Restricted (`403`) |

---

## 5. US Dollar (USD / `$`) Currency Standard

All monetary metrics, $/kWh tariffs, prepaid customer wallets, invoices, Chart.js axis labels/tooltips, and CSV exports read from the centralized currency modules:

- Frontend: `/src/config/currency.ts` (`CURRENCY_CONFIG`, `formatCurrency`, `formatRatePerKwh`, `formatSignedCurrency`, `formatDailySavings`)
- Backend: `/server/currency.ts` (`SERVER_CURRENCY_CONFIG`, `formatUsdServer`)

All seeded SQLite financial columns operate natively in USD (`storageBaseline: 'NATIVE_USD'`), requiring zero silent exchange-rate scaling.

---

## 6. Android App (Capacitor 7) Build Instructions

The Android project is pre-generated and synced in `/android/` (`com.voltedge.ai`, VoltEdge AI adaptive vector icon, Dark Navy `#0A1325` splash screen & status bar, and hardware Back button navigation via `@capacitor/app`, `@capacitor/status-bar`, and `@capacitor/splash-screen`).

**Prerequisites on your build machine**:
- **JDK 17 or JDK 21**
- **Android Studio / Android SDK** (API 34/35 build-tools)

**Build Commands**:
```bash
# 1. Set your hosted API URL if building an APK that connects to a remote Render backend:
export VITE_API_BASE_URL="https://your-voltedge-api.onrender.com"

# 2. Build the production React bundle and sync into Android assets:
npm run build
npx cap sync android

# 3. Build the Debug APK via Gradle (or open /android in Android Studio):
cd android
./gradlew assembleDebug
```

The generated APK will be output at:
`android/app/build/outputs/apk/debug/app-debug.apk`
