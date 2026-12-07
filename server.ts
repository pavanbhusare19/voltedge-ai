import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { checkpointDatabase, db, initDatabase } from './server/db.ts';
import { runEdgeAiOptimization, type AiForecastResult } from './server/aiEngine.ts';
import {
  authenticateUserCredentials,
  checkAuthRateLimit,
  claimInitialSuperAdmin,
  clearAuthRateLimit,
  consumePasswordResetToken,
  createPasswordResetToken,
  extractBearerToken,
  extractRememberCookieToken,
  findUserByEmail,
  findUserById,
  getAuthMode,
  getGoogleClientId,
  hashPassword,
  isValidEmail,
  isValidMobile,
  issueUserToken,
  normalizeEmail,
  REMEMBER_COOKIE_NAME,
  registerCustomerAccount,
  requireOperatorAuth,
  requireRoles,
  revokeToken,
  sanitizePublicUser,
  upsertGoogleUser,
  USER_ROLES,
  validatePasswordStrength,
  validateResetToken,
  verifyGoogleIdToken,
  verifyOperatorToken,
  type AuthenticatedRequest,
  type UserRecord,
  type UserRole,
} from './server/auth.ts';
import { formatUsdServer, SERVER_CURRENCY_CONFIG } from './server/currency.ts';
import { isEmailServiceConfigured, sendPasswordResetEmail } from './server/email.ts';
import {
  createDatabaseBackup,
  listBackups,
  resolveSafeBackupPath,
  startScheduledBackups,
} from './server/backup.ts';

initDatabase();

const app = express();
app.set('trust proxy', 1);
app.use(express.json({ limit: '1mb' }));

const PORT = Number(process.env.PORT) || 3000;

function parseAllowedOrigins(): Set<string> {
  const origins = new Set<string>([
    'https://localhost',
    'http://localhost',
    'capacitor://localhost',
  ]);
  const rawList = [process.env.CORS_ALLOWED_ORIGINS || '', process.env.APP_URL || ''].join(',');
  for (const item of rawList.split(',')) {
    const trimmed = item.trim().replace(/\/+$/, '');
    if (!trimmed) continue;
    try {
      const parsed = new URL(trimmed);
      if (
        parsed.protocol === 'http:' ||
        parsed.protocol === 'https:' ||
        parsed.protocol === 'capacitor:'
      ) {
        origins.add(parsed.origin);
      }
    } catch {
      // Ignore malformed origin entry
    }
  }
  return origins;
}

const ALLOWED_ORIGINS = parseAllowedOrigins();

function formatCookieAttributes(req: express.Request, maxAgeSec: number): string {
  const protoHeader = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim();
  const isHttps = req.secure || protoHeader === 'https';
  const attrs = [
    `Path=/`,
    `Max-Age=${maxAgeSec}`,
    'HttpOnly',
    isHttps ? 'Secure' : '',
    isHttps ? 'SameSite=None' : 'SameSite=Lax',
    isHttps ? 'Partitioned' : '',
  ].filter(Boolean);
  return attrs.join('; ');
}

function setRememberSessionCookie(
  req: express.Request,
  res: express.Response,
  token: string,
  ttlSeconds: number
): void {
  res.setHeader(
    'Set-Cookie',
    `${REMEMBER_COOKIE_NAME}=${encodeURIComponent(token)}; ${formatCookieAttributes(req, ttlSeconds)}`
  );
}

function clearRememberSessionCookie(req: express.Request, res: express.Response): void {
  res.setHeader(
    'Set-Cookie',
    `${REMEMBER_COOKIE_NAME}=; ${formatCookieAttributes(req, 0)}`
  );
}

// Security headers & strict origin-verified CORS (never wildcard '*' on authenticated APIs)
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  const forwardedProto = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim();
  if (req.secure || forwardedProto === 'https') {
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  }

  const origin = req.headers.origin;
  if (origin && req.path.startsWith('/api')) {
    const hostHeader = String(req.headers['x-forwarded-host'] || req.headers.host || '').split(',')[0].trim();
    const protoHeader = String(req.headers['x-forwarded-proto'] || req.protocol || 'http').split(',')[0].trim();
    const sameOrigin = hostHeader ? `${protoHeader}://${hostHeader}` : '';
    const isLocalDevOrigin =
      process.env.NODE_ENV !== 'production' &&
      /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(origin);

    if (ALLOWED_ORIGINS.has(origin) || origin === sameOrigin || isLocalDevOrigin) {
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Access-Control-Allow-Credentials', 'true');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
      if (req.method === 'OPTIONS') {
        res.status(204).end();
        return;
      }
    } else if (req.method === 'OPTIONS') {
      res.status(403).json({ error: 'Cross-origin request blocked by CORS policy.' });
      return;
    }
  }
  next();
});

function getSetting(key: string, fallback: string): string {
  const row = db.prepare('SELECT value FROM app_settings WHERE key = ?').get(key) as
    | { value: string }
    | undefined;
  return row ? row.value : fallback;
}

function setSetting(key: string, value: string): void {
  db.prepare(
    'INSERT INTO app_settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value'
  ).run(key, value);
}

function makeUniqueId(prefix: string): string {
  const rand = Math.floor(10 + Math.random() * 90);
  return `${prefix}-${Date.now().toString().slice(-5)}${rand}`;
}

async function computeForecastWithOptionalPythonService(
  energyRows: Array<{
    slot_label: string;
    actual_kwh: number;
    predicted_kwh: number;
    optimized_kwh: number;
    data_source: string;
  }>,
  chargers: Array<{
    id: string;
    location: string;
    status: string;
    current_kw: number;
    max_kw: number;
  }>,
  capKw: number,
  aiApplied: boolean
): Promise<AiForecastResult> {
  const rawServiceUrl = process.env.AI_SERVICE_URL?.trim();
  if (rawServiceUrl) {
    try {
      const parsedUrl = new URL('/api/energy', rawServiceUrl);
      if (parsedUrl.protocol === 'http:' || parsedUrl.protocol === 'https:') {
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 2500);
        try {
          const upstream = await fetch(parsedUrl.toString(), {
            headers: process.env.ADMIN_PASSCODE?.trim()
              ? { 'X-Internal-Secret': process.env.ADMIN_PASSCODE.trim() }
              : undefined,
            signal: controller.signal,
          });
          if (upstream.ok) {
            const payload = (await upstream.json()) as { forecast?: AiForecastResult };
            if (payload.forecast && Array.isArray(payload.forecast.series)) {
              return payload.forecast;
            }
          }
        } finally {
          clearTimeout(timeout);
        }
      }
    } catch {
      // Fallback transparently to local edge AI optimizer when Python microservice is unavailable
    }
  }
  return runEdgeAiOptimization(energyRows, chargers, capKw, aiApplied);
}

// Public Health check (for Render / load balancer probes)
app.get('/api/health', (_req, res) => {
  res.json({
    status: 'ok',
    engine: 'express+sqlite',
    telemetryMode: getSetting('telemetry_mode', 'Simulated Hardware Mode'),
  });
});

// Authentication & Session endpoints
app.get('/api/auth/status', (req, res) => {
  const mode = getAuthMode();
  const bearerToken = extractBearerToken(req);
  const cookieToken = !bearerToken ? extractRememberCookieToken(req) : null;
  const activeToken = bearerToken || cookieToken;
  const verified = activeToken ? verifyOperatorToken(activeToken) : null;
  const googleClientId = getGoogleClientId();

  let restoredToken: string | undefined;
  let publicUser: ReturnType<typeof sanitizePublicUser> | null = null;
  if (verified) {
    const dbUser = findUserById(verified.sub);
    if (dbUser) {
      publicUser = sanitizePublicUser(dbUser);
    }
    if (!bearerToken && cookieToken) {
      restoredToken = issueUserToken(
        { id: verified.sub, email: verified.email, name: verified.name, role: verified.role },
        true
      ).token;
    }
  }

  res.json({
    configured: mode !== 'unclaimed',
    mode,
    authenticated: Boolean(verified),
    token: restoredToken,
    googleClientId,
    googleConfigured: Boolean(googleClientId),
    emailConfigured: isEmailServiceConfigured(),
    currency: SERVER_CURRENCY_CONFIG,
    operator: verified
      ? {
          id: verified.sub,
          name: publicUser?.name || verified.name,
          email: publicUser?.email || verified.email,
          role: publicUser?.role || verified.role,
          avatarUrl: publicUser?.avatarUrl || null,
        }
      : null,
  });
});

app.post('/api/auth/register', (req, res) => {
  const clientIp = req.ip || 'unknown';
  const rate = checkAuthRateLimit(clientIp);
  if (!rate.allowed) {
    if (rate.retryAfterSec) res.setHeader('Retry-After', String(rate.retryAfterSec));
    return res.status(429).json({ error: 'Too many registration attempts. Please try again later.' });
  }

  const { name, email, mobileNumber, password, confirmPassword, termsAccepted } = req.body ?? {};
  if (typeof name !== 'string' || name.trim().length < 2) {
    return res.status(400).json({ error: 'Full name must be at least 2 characters.' });
  }
  if (typeof email !== 'string' || !isValidEmail(email)) {
    return res.status(400).json({ error: 'Please enter a valid email address.' });
  }
  if (typeof mobileNumber !== 'string' || !isValidMobile(mobileNumber)) {
    return res.status(400).json({ error: 'Please enter a valid mobile number.' });
  }
  if (termsAccepted !== true) {
    return res.status(400).json({ error: 'You must accept the Terms and Conditions to continue.' });
  }
  if (typeof password !== 'string' || password !== confirmPassword) {
    return res.status(400).json({ error: 'Password and Confirm Password do not match.' });
  }
  const strength = validatePasswordStrength(password);
  if (!strength.valid) {
    return res.status(400).json({ error: strength.error });
  }

  if (findUserByEmail(email)) {
    return res.status(409).json({ error: 'An account with this email address already exists.' });
  }

  const createdUser = registerCustomerAccount({ name, email, mobileNumber, password });
  clearAuthRateLimit(clientIp);
  const { token, expiresAt } = issueUserToken(createdUser, false);
  return res.status(201).json({
    token,
    expiresAt,
    user: sanitizePublicUser(createdUser),
    operator: {
      id: createdUser.id,
      name: createdUser.name,
      email: createdUser.email,
      role: createdUser.role,
      avatarUrl: createdUser.avatar_url,
    },
  });
});

app.post('/api/auth/login', (req, res) => {
  const clientIp = req.ip || 'unknown';
  const rate = checkAuthRateLimit(clientIp);
  if (!rate.allowed) {
    if (rate.retryAfterSec) res.setHeader('Retry-After', String(rate.retryAfterSec));
    return res.status(429).json({ error: 'Too many authentication attempts. Please try again later.' });
  }

  const { email, password, passcode, rememberMe } = req.body ?? {};
  const secretInput = typeof password === 'string' && password ? password : typeof passcode === 'string' ? passcode : '';

  if (email !== undefined && (typeof email !== 'string' || !isValidEmail(email))) {
    return res.status(400).json({ error: 'Please enter a valid email address.' });
  }
  if (!secretInput) {
    return res.status(400).json({ error: 'Password is required.' });
  }

  if (!email && getAuthMode() === 'unclaimed') {
    return res.status(409).json({ error: 'Super Admin password has not been initialized yet.' });
  }

  const authenticated = authenticateUserCredentials({
    email: typeof email === 'string' ? email : undefined,
    password: secretInput,
  });

  if (!authenticated) {
    return res.status(401).json({ error: 'Invalid email address or password.' });
  }

  clearAuthRateLimit(clientIp);
  const remember = Boolean(rememberMe);
  const { token, expiresAt, ttlSeconds } = issueUserToken(authenticated, remember);

  if (remember) {
    setRememberSessionCookie(req, res, token, ttlSeconds);
  } else {
    clearRememberSessionCookie(req, res);
  }

  return res.json({
    token,
    expiresAt,
    user: sanitizePublicUser(authenticated),
    operator: {
      id: authenticated.id,
      name: authenticated.name,
      email: authenticated.email,
      role: authenticated.role,
      avatarUrl: authenticated.avatar_url,
    },
  });
});

app.post('/api/auth/google', async (req, res) => {
  const clientIp = req.ip || 'unknown';
  const rate = checkAuthRateLimit(clientIp);
  if (!rate.allowed) {
    if (rate.retryAfterSec) res.setHeader('Retry-After', String(rate.retryAfterSec));
    return res.status(429).json({ error: 'Too many Google sign-in attempts. Please try again later.' });
  }

  const { credential, rememberMe } = req.body ?? {};
  if (typeof credential !== 'string' || !credential.trim()) {
    return res.status(400).json({ error: 'Missing Google ID token credential.' });
  }

  if (!getGoogleClientId()) {
    return res.status(503).json({
      error: 'Google Sign-In is not configured on the server. Set GOOGLE_CLIENT_ID to enable OAuth verification.',
    });
  }

  try {
    const profile = await verifyGoogleIdToken(credential.trim());
    const user = upsertGoogleUser(profile);
    clearAuthRateLimit(clientIp);
    const remember = Boolean(rememberMe);
    const { token, expiresAt, ttlSeconds } = issueUserToken(user, remember);
    if (remember) {
      setRememberSessionCookie(req, res, token, ttlSeconds);
    }
    return res.json({
      token,
      expiresAt,
      user: sanitizePublicUser(user),
      operator: {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
        avatarUrl: user.avatar_url,
      },
    });
  } catch (err) {
    return res.status(401).json({
      error: err instanceof Error ? err.message : 'Google authentication failed.',
    });
  }
});

app.post('/api/auth/claim', (req, res) => {
  const clientIp = req.ip || 'unknown';
  const rate = checkAuthRateLimit(clientIp);
  if (!rate.allowed) {
    if (rate.retryAfterSec) res.setHeader('Retry-After', String(rate.retryAfterSec));
    return res.status(429).json({ error: 'Too many setup attempts. Please try again later.' });
  }

  if (getAuthMode() !== 'unclaimed') {
    return res.status(403).json({ error: 'Super Admin access is already configured.' });
  }

  const { name, email, password, passcode } = req.body ?? {};
  const chosenSecret =
    typeof password === 'string' && password.trim()
      ? password.trim()
      : typeof passcode === 'string'
        ? passcode.trim()
        : '';

  if (chosenSecret.length < 8) {
    return res.status(400).json({ error: 'Choose an operator password of at least 8 characters.' });
  }
  if (email !== undefined && String(email).trim() && !isValidEmail(String(email))) {
    return res.status(400).json({ error: 'Please enter a valid admin email address.' });
  }

  const claimedUser = claimInitialSuperAdmin({
    name: typeof name === 'string' ? name : undefined,
    email: typeof email === 'string' ? email : undefined,
    password: chosenSecret,
  });
  if (!claimedUser) {
    return res.status(403).json({ error: 'Super Admin access is already configured.' });
  }

  clearAuthRateLimit(clientIp);
  const { token, expiresAt } = issueUserToken(claimedUser, false);
  return res.status(201).json({
    token,
    expiresAt,
    user: sanitizePublicUser(claimedUser),
    operator: {
      id: claimedUser.id,
      name: claimedUser.name,
      email: claimedUser.email,
      role: claimedUser.role,
      avatarUrl: claimedUser.avatar_url,
    },
  });
});

app.post('/api/auth/forgot-password', async (req, res) => {
  const clientIp = req.ip || 'unknown';
  const rate = checkAuthRateLimit(clientIp);
  if (!rate.allowed) {
    if (rate.retryAfterSec) res.setHeader('Retry-After', String(rate.retryAfterSec));
    return res.status(429).json({ error: 'Too many password reset requests. Please try again later.' });
  }

  const { email } = req.body ?? {};
  if (typeof email !== 'string' || !isValidEmail(email)) {
    return res.status(400).json({ error: 'Please enter a valid email address.' });
  }

  const created = createPasswordResetToken(email);
  const emailConfigured = isEmailServiceConfigured();

  if (created) {
    const publicBase =
      process.env.APP_URL?.trim() ||
      (req.headers.origin && ALLOWED_ORIGINS.has(req.headers.origin) ? req.headers.origin : '') ||
      `http://${req.headers.host || `localhost:${PORT}`}`;
    const cleanBase = publicBase.replace(/\/+$/, '');
    const resetLink = `${cleanBase}/?reset_token=${created.rawToken}`;

    if (emailConfigured) {
      try {
        await sendPasswordResetEmail({
          toEmail: created.user.email,
          toName: created.user.name,
          resetLink,
          expiresMinutes: created.expiresMinutes,
        });
      } catch (err) {
        console.error('Failed to dispatch SMTP reset email:', err instanceof Error ? err.message : err);
      }
    } else if (process.env.NODE_ENV !== 'production') {
      console.info(
        `[VoltEdge Dev Reset] Email service unconfigured. Reset token generated for ${created.user.email} (expires in ${created.expiresMinutes}m): ${resetLink}`
      );
    }
  }

  // Never disclose whether the requested email address exists
  return res.json({
    requested: true,
    emailConfigured,
    message:
      'If an account matches that email address, password reset instructions have been sent.',
  });
});

app.get('/api/auth/reset-password/validate', (req, res) => {
  const token = String(req.query.token || '');
  const check = validateResetToken(token);
  return res.json({ valid: check.valid });
});

app.post('/api/auth/reset-password', (req, res) => {
  const clientIp = req.ip || 'unknown';
  const rate = checkAuthRateLimit(clientIp);
  if (!rate.allowed) {
    if (rate.retryAfterSec) res.setHeader('Retry-After', String(rate.retryAfterSec));
    return res.status(429).json({ error: 'Too many password reset attempts. Please try again later.' });
  }

  const { token, password, confirmPassword } = req.body ?? {};
  if (typeof token !== 'string' || !token.trim()) {
    return res.status(400).json({ error: 'Password reset token is required.' });
  }
  if (typeof password !== 'string' || password !== confirmPassword) {
    return res.status(400).json({ error: 'New password and confirmation do not match.' });
  }
  const strength = validatePasswordStrength(password);
  if (!strength.valid) {
    return res.status(400).json({ error: strength.error });
  }

  const ok = consumePasswordResetToken(token, password);
  if (!ok) {
    return res.status(400).json({ error: 'This password reset link is invalid or has expired.' });
  }

  clearAuthRateLimit(clientIp);
  return res.json({
    reset: true,
    message: 'Password updated securely. You can now sign in with your new password.',
  });
});

app.post('/api/auth/logout', (req, res) => {
  const bearer = extractBearerToken(req);
  const cookieToken = extractRememberCookieToken(req);
  if (bearer) revokeToken(bearer);
  if (cookieToken) revokeToken(cookieToken);
  clearRememberSessionCookie(req, res);
  return res.json({ signedOut: true });
});

// Enforce Authentication on all operational, user, settings, AI, IoT, and backup API routes
app.use('/api', requireOperatorAuth);

// User & Role Management (Super Admin only)
app.get('/api/users', requireRoles('Super Admin'), (_req, res) => {
  const rows = db.prepare('SELECT * FROM users ORDER BY created_at ASC').all() as unknown as UserRecord[];
  res.json(rows.map(sanitizePublicUser));
});

app.post('/api/users', requireRoles('Super Admin'), (req, res) => {
  const { name, email, mobileNumber, role, stationScope, password } = req.body ?? {};
  if (typeof name !== 'string' || name.trim().length < 2) {
    return res.status(400).json({ error: 'Full name is required.' });
  }
  if (typeof email !== 'string' || !isValidEmail(email)) {
    return res.status(400).json({ error: 'Valid email address is required.' });
  }
  if (!USER_ROLES.includes(role)) {
    return res.status(400).json({ error: 'Invalid role selected.' });
  }
  if (typeof password !== 'string') {
    return res.status(400).json({ error: 'Initial password is required.' });
  }
  const strength = validatePasswordStrength(password);
  if (!strength.valid) {
    return res.status(400).json({ error: strength.error });
  }
  if (findUserByEmail(email)) {
    return res.status(409).json({ error: 'A user with this email address already exists.' });
  }

  const id = makeUniqueId('USR');
  const nowIso = new Date().toISOString();
  const cleanEmail = normalizeEmail(email);
  const cleanPhone = typeof mobileNumber === 'string' && isValidMobile(mobileNumber) ? mobileNumber.trim() : '';
  const cleanScope =
    typeof stationScope === 'string' && stationScope.trim()
      ? stationScope.trim()
      : role === 'Super Admin'
        ? 'All Regions'
        : role === 'Customer'
          ? 'Self-Service'
          : 'Downtown Hub';

  db.prepare(
    `INSERT INTO users (id, name, email, mobile_number, password_hash, auth_provider, email_verified, role, station_scope, created_at)
     VALUES (?, ?, ?, ?, ?, 'local', 1, ?, ?, ?)`
  ).run(id, name.trim(), cleanEmail, cleanPhone, hashPassword(password), role, cleanScope, nowIso);

  const created = findUserById(id)!;
  return res.status(201).json(sanitizePublicUser(created));
});

app.put('/api/users/:id/role', requireRoles('Super Admin'), (req: AuthenticatedRequest, res) => {
  const target = findUserById(req.params.id);
  if (!target) {
    return res.status(404).json({ error: 'User account not found.' });
  }
  const { role, stationScope } = req.body ?? {};
  if (!USER_ROLES.includes(role)) {
    return res.status(400).json({ error: 'Invalid role specified.' });
  }

  if (target.role === 'Super Admin' && role !== 'Super Admin') {
    const superAdmins = db
      .prepare("SELECT COUNT(*) AS count FROM users WHERE role = 'Super Admin'")
      .get() as { count: number };
    if (superAdmins.count <= 1) {
      return res.status(400).json({ error: 'At least one Super Admin account must remain active.' });
    }
  }

  const nextScope =
    typeof stationScope === 'string' && stationScope.trim()
      ? stationScope.trim()
      : target.station_scope;
  db.prepare('UPDATE users SET role = ?, station_scope = ? WHERE id = ?').run(
    role as UserRole,
    nextScope,
    target.id
  );
  return res.json(sanitizePublicUser(findUserById(target.id)!));
});

// Dashboard aggregate endpoint (scoped by role)
app.get('/api/dashboard', (req: AuthenticatedRequest, res) => {
  const role = req.authUser?.role ?? 'Customer';
  const stations = db.prepare('SELECT * FROM charging_stations').all();
  const chargers = db.prepare('SELECT * FROM chargers ORDER BY id ASC').all() as Array<{
    id: string;
    station_id: string;
    location: string;
    connector: string;
    protocol: string;
    firmware: string;
    heartbeat: string;
    status: string;
    current_kw: number;
    max_kw: number;
    session_info: string;
    voltage: string;
    current_amp: string;
    temp: string;
    tariff: string;
    source_mode: string;
  }>;

  const isCustomer = role === 'Customer';
  const transactions = isCustomer
    ? db
        .prepare(
          `SELECT t.* FROM transactions t
           LEFT JOIN customers c ON c.id = t.customer_id
           WHERE LOWER(c.email) = LOWER(?) OR LOWER(t.customer_name) = LOWER(?)
           ORDER BY t.rowid DESC LIMIT 10`
        )
        .all(req.authUser?.email || '', req.authUser?.name || '')
    : db.prepare('SELECT * FROM transactions ORDER BY rowid DESC LIMIT 10').all();

  const energyRows = db.prepare('SELECT * FROM energy_records ORDER BY id ASC').all() as Array<{
    slot_label: string;
    actual_kwh: number;
    predicted_kwh: number;
    optimized_kwh: number;
    data_source: string;
  }>;
  const recommendations = isCustomer
    ? []
    : db.prepare('SELECT * FROM ai_recommendations ORDER BY id ASC').all();

  const aiScheduleApplied = getSetting('ai_schedule_applied', 'false') === 'true';
  const capKw = Number(getSetting('site_transformer_cap_kw', '400')) || 400;
  const forecast = isCustomer
    ? null
    : runEdgeAiOptimization(energyRows, chargers, capKw, aiScheduleApplied);

  res.json({
    stationsCount: Math.max(24, stations.length),
    chargers,
    transactions,
    recommendations,
    aiScheduleApplied,
    forecast,
    revenueChart: {
      labels: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'],
      dcFast: [4640, 4910, 5190, 5620, 6140, 5510, 5088],
      acFleet: [2200, 2300, 2400, 2500, 2800, 2600, 2400],
    },
    mqttLatencyMs: Number(getSetting('mqtt_latency_ms', '42')) || 42,
  });
});

// Stations CRUD
app.get('/api/stations', (_req, res) => {
  const rows = db.prepare('SELECT * FROM charging_stations ORDER BY id ASC').all();
  res.json(rows);
});

app.post('/api/stations', requireRoles('Super Admin', 'Station Admin'), (req, res) => {
  const { id, name, region, address, grid_capacity_kw, status } = req.body ?? {};
  if (typeof name !== 'string' || !name.trim() || typeof region !== 'string' || !region.trim()) {
    return res.status(400).json({ error: 'Station name and region are required.' });
  }
  const stationId =
    typeof id === 'string' && id.trim()
      ? id.trim()
      : `STN-${String(Date.now()).slice(-4)}`;
  const cap = Math.max(50, Math.min(2000, Number(grid_capacity_kw) || 250));
  const cleanStatus = ['Operational', 'Attention', 'Maintenance'].includes(status)
    ? status
    : 'Operational';
  const cleanAddress = typeof address === 'string' && address.trim() ? address.trim() : `${region.trim()} District`;
  const createdAt = new Date().toISOString().slice(0, 10);

  db.prepare(
    'INSERT INTO charging_stations (id, name, region, address, grid_capacity_kw, status, latitude, longitude, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
  ).run(stationId, name.trim(), region.trim(), cleanAddress, cap, cleanStatus, 37.77, -122.41, createdAt);

  const created = db.prepare('SELECT * FROM charging_stations WHERE id = ?').get(stationId);
  return res.status(201).json(created);
});

app.put('/api/stations/:id', requireRoles('Super Admin', 'Station Admin'), (req, res) => {
  const { id } = req.params;
  const existing = db.prepare('SELECT * FROM charging_stations WHERE id = ?').get(id);
  if (!existing) return res.status(404).json({ error: 'Station not found.' });

  const { name, region, address, grid_capacity_kw, status } = req.body ?? {};
  if (typeof name !== 'string' || !name.trim()) {
    return res.status(400).json({ error: 'Station name is required.' });
  }
  const cap = Math.max(50, Math.min(2000, Number(grid_capacity_kw) || 250));
  db.prepare(
    'UPDATE charging_stations SET name = ?, region = ?, address = ?, grid_capacity_kw = ?, status = ? WHERE id = ?'
  ).run(
    name.trim(),
    String(region || 'Metro Central').trim(),
    String(address || '').trim(),
    cap,
    String(status || 'Operational').trim(),
    id
  );
  const updated = db.prepare('SELECT * FROM charging_stations WHERE id = ?').get(id);
  return res.json(updated);
});

app.delete('/api/stations/:id', requireRoles('Super Admin'), (req, res) => {
  const result = db.prepare('DELETE FROM charging_stations WHERE id = ?').run(req.params.id);
  if (result.changes === 0) return res.status(404).json({ error: 'Station not found.' });
  return res.json({ deleted: req.params.id });
});

// Chargers CRUD + Relay toggle + History
app.get('/api/chargers', (_req, res) => {
  const chargers = db.prepare('SELECT * FROM chargers ORDER BY rowid DESC').all() as Array<
    Record<string, unknown>
  >;
  const historyRows = db
    .prepare('SELECT * FROM charger_history ORDER BY rowid DESC')
    .all() as Array<{
    id: string;
    charger_id: string;
    title: string;
    detail: string;
    timestamp: string;
  }>;

  const historyByCharger = new Map<string, typeof historyRows>();
  for (const h of historyRows) {
    const arr = historyByCharger.get(h.charger_id) ?? [];
    arr.push(h);
    historyByCharger.set(h.charger_id, arr);
  }

  const enriched = chargers.map((c) => ({
    id: c.id,
    stationId: c.station_id,
    location: c.location,
    connector: c.connector,
    protocol: c.protocol,
    firmware: c.firmware,
    heartbeat: c.heartbeat,
    status: c.status,
    currentKw: c.current_kw,
    maxKw: c.max_kw,
    sessionInfo: c.session_info,
    voltage: c.voltage,
    current: c.current_amp,
    temp: c.temp,
    tariff: c.tariff,
    sourceMode: c.source_mode,
    history: historyByCharger.get(String(c.id)) ?? [],
  }));

  res.json(enriched);
});

app.post('/api/chargers', requireRoles('Super Admin', 'Station Admin'), (req, res) => {
  const { id, stationId, location, maxKw, protocol, status } = req.body ?? {};
  if (typeof id !== 'string' || !id.trim() || typeof location !== 'string' || !location.trim()) {
    return res.status(400).json({ error: 'Charger ID and location are required.' });
  }
  const cleanId = id.trim();
  const exists = db.prepare('SELECT id FROM chargers WHERE id = ?').get(cleanId);
  if (exists) {
    return res.status(409).json({ error: `Charger ${cleanId} already exists.` });
  }
  const powerMax = Math.max(7, Math.min(350, Number(maxKw) || 150));
  const cleanProto = ['OCPP 2.0.1', 'ESP32-MQTT', 'OCPP 1.6J'].includes(protocol)
    ? protocol
    : 'OCPP 2.0.1';
  const cleanStatus = ['Available', 'Charging', 'Offline'].includes(status) ? status : 'Available';
  const currentKw = cleanStatus === 'Charging' ? Math.round(powerMax * 0.75 * 10) / 10 : 0.0;
  const connector = powerMax >= 50 ? 'CCS2 DC Fast' : 'Type 2 AC';
  const firmware = cleanProto === 'ESP32-MQTT' ? 'v1.9.3-esp' : 'v2.4.1';
  const heartbeat = cleanStatus === 'Offline' ? 'Offline' : 'Just now';
  const sessionInfo =
    cleanStatus === 'Charging'
      ? 'Simulated • 0.0 kWh'
      : cleanStatus === 'Available'
        ? 'Idle • Ready'
        : 'No link';
  const voltage = cleanStatus === 'Offline' ? '0.0 V' : powerMax >= 50 ? '400.0 V' : '240.0 V';
  const currentAmp = cleanStatus === 'Charging' ? '180.0 A' : '0.0 A';
  const temp = cleanStatus === 'Charging' ? '34.0 °C' : '24.0 °C';
  const tariff = powerMax >= 50 ? '$0.38 / kWh' : '$0.24 / kWh';

  db.prepare(
    `INSERT INTO chargers (
      id, station_id, location, connector, protocol, firmware, heartbeat, status,
      current_kw, max_kw, session_info, voltage, current_amp, temp, tariff, source_mode
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    cleanId,
    String(stationId || 'STN-01'),
    location.trim(),
    connector,
    cleanProto,
    firmware,
    heartbeat,
    cleanStatus,
    currentKw,
    powerMax,
    sessionInfo,
    voltage,
    currentAmp,
    temp,
    tariff,
    'Simulated'
  );

  db.prepare(
    'INSERT INTO charger_history (id, charger_id, title, detail, timestamp) VALUES (?, ?, ?, ?, ?)'
  ).run(
    makeUniqueId('evt'),
    cleanId,
    `Provisioned ${cleanId} (${cleanProto})`,
    `Configured at ${location.trim()} • Max ${powerMax} kW`,
    'Just now'
  );

  const iotTopic =
    cleanProto === 'ESP32-MQTT'
      ? `voltedge/esp32/${cleanId}/telemetry`
      : `ocpp/${cleanId}/MeterValues`;
  db.prepare(
    `INSERT INTO iot_devices (
      id, charger_id, device_type, protocol, broker_topic, thingsboard_token,
      rssi_dbm, latency_ms, firmware, telemetry_mode, last_payload, last_seen
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    makeUniqueId('IOT'),
    cleanId,
    cleanProto === 'ESP32-MQTT' ? 'ESP32-S3 Relay Node' : 'OCPP Edge Gateway',
    cleanProto,
    iotTopic,
    `tb_sim_${cleanId.toLowerCase().replace(/[^a-z0-9]/g, '_')}`,
    cleanStatus === 'Offline' ? -89 : -52,
    cleanStatus === 'Offline' ? 0 : 40,
    firmware,
    'Simulated',
    JSON.stringify({ power_kw: currentKw, voltage, status: cleanStatus, mode: 'Simulated' }),
    heartbeat
  );

  return res.status(201).json({ id: cleanId });
});

app.put('/api/chargers/:id', requireRoles('Super Admin', 'Station Admin'), (req, res) => {
  const targetId = req.params.id;
  const existing = db.prepare('SELECT * FROM chargers WHERE id = ?').get(targetId);
  if (!existing) return res.status(404).json({ error: 'Charger not found.' });

  const { location, maxKw, protocol, status } = req.body ?? {};
  if (typeof location !== 'string' || !location.trim()) {
    return res.status(400).json({ error: 'Charger location is required.' });
  }
  const powerMax = Math.max(7, Math.min(350, Number(maxKw) || 150));
  const cleanProto = ['OCPP 2.0.1', 'ESP32-MQTT', 'OCPP 1.6J'].includes(protocol)
    ? protocol
    : 'OCPP 2.0.1';
  const cleanStatus = ['Available', 'Charging', 'Offline'].includes(status) ? status : 'Available';
  const currentKw = cleanStatus === 'Charging' ? Math.round(powerMax * 0.75 * 10) / 10 : 0.0;
  const connector = powerMax >= 50 ? 'CCS2 DC Fast' : 'Type 2 AC';
  const firmware = cleanProto === 'ESP32-MQTT' ? 'v1.9.3-esp' : 'v2.4.1';
  const heartbeat = cleanStatus === 'Offline' ? 'Offline' : 'Just now';
  const voltage = cleanStatus === 'Offline' ? '0.0 V' : powerMax >= 50 ? '400.0 V' : '240.0 V';
  const currentAmp = cleanStatus === 'Charging' ? '180.0 A' : '0.0 A';
  const sessionInfo =
    cleanStatus === 'Charging'
      ? 'Simulated • 0.0 kWh'
      : cleanStatus === 'Available'
        ? 'Idle • Ready'
        : 'No link';

  db.prepare(
    `UPDATE chargers SET location = ?, connector = ?, protocol = ?, firmware = ?, heartbeat = ?, status = ?,
     current_kw = ?, max_kw = ?, session_info = ?, voltage = ?, current_amp = ? WHERE id = ?`
  ).run(
    location.trim(),
    connector,
    cleanProto,
    firmware,
    heartbeat,
    cleanStatus,
    currentKw,
    powerMax,
    sessionInfo,
    voltage,
    currentAmp,
    targetId
  );

  return res.json({ updated: targetId });
});

app.post('/api/chargers/:id/toggle', requireRoles('Super Admin', 'Station Admin', 'Operator'), (req, res) => {
  const targetId = req.params.id;
  const c = db.prepare('SELECT * FROM chargers WHERE id = ?').get(targetId) as
    | {
        id: string;
        status: string;
        max_kw: number;
        protocol: string;
        location: string;
      }
    | undefined;
  if (!c) return res.status(404).json({ error: 'Charger not found.' });
  if (c.status === 'Offline') {
    return res.status(400).json({ error: 'Cannot toggle relay on an offline charger.' });
  }

  const nowLabel = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  if (c.status === 'Charging') {
    db.prepare(
      `UPDATE chargers SET status = 'Available', current_kw = 0.0, session_info = 'Idle • Ready',
       current_amp = '0.0 A', heartbeat = 'Just now' WHERE id = ?`
    ).run(targetId);

    db.prepare(
      'INSERT INTO charger_history (id, charger_id, title, detail, timestamp) VALUES (?, ?, ?, ?, ?)'
    ).run(
      `evt-${Date.now()}`,
      targetId,
      'Remote Stop Command Executed',
      `Contactor opened safely via ${c.protocol} relay control`,
      `Today ${nowLabel}`
    );
  } else {
    const activeKw = Math.round(c.max_kw * 0.78 * 10) / 10;
    db.prepare(
      `UPDATE chargers SET status = 'Charging', current_kw = ?, session_info = 'Simulated • 0.4 kWh',
       current_amp = '182.0 A', heartbeat = 'Just now' WHERE id = ?`
    ).run(activeKw, targetId);

    db.prepare(
      'INSERT INTO charger_history (id, charger_id, title, detail, timestamp) VALUES (?, ?, ?, ?, ?)'
    ).run(
      `evt-${Date.now()}`,
      targetId,
      `Remote Start Command Executed • ${activeKw.toFixed(1)} kW`,
      `Simulated charging session initiated over ${c.protocol}`,
      `Today ${nowLabel}`
    );
  }

  return res.json({ toggled: targetId });
});

app.delete('/api/chargers/:id', requireRoles('Super Admin'), (req, res) => {
  const result = db.prepare('DELETE FROM chargers WHERE id = ?').run(req.params.id);
  if (result.changes === 0) return res.status(404).json({ error: 'Charger not found.' });
  db.prepare('DELETE FROM charger_history WHERE charger_id = ?').run(req.params.id);
  db.prepare('DELETE FROM iot_devices WHERE charger_id = ?').run(req.params.id);
  return res.json({ deleted: req.params.id });
});

// Live Charging Sessions
app.get('/api/sessions', (req: AuthenticatedRequest, res) => {
  if (req.authUser?.role === 'Customer') {
    const rows = db
      .prepare(
        `SELECT cs.* FROM charging_sessions cs
         LEFT JOIN customers c ON c.id = cs.customer_id
         WHERE LOWER(c.email) = LOWER(?) OR LOWER(cs.customer_name) = LOWER(?)
         ORDER BY cs.rowid DESC`
      )
      .all(req.authUser.email, req.authUser.name);
    return res.json(rows);
  }
  const rows = db.prepare('SELECT * FROM charging_sessions ORDER BY rowid DESC').all();
  return res.json(rows);
});

app.post('/api/sessions', (req: AuthenticatedRequest, res) => {
  const { chargerId, customerId } = req.body ?? {};
  const charger = db.prepare('SELECT * FROM chargers WHERE id = ?').get(String(chargerId || '')) as
    | { id: string; location: string; max_kw: number; status: string; tariff: string }
    | undefined;

  let customer: { id: string; name: string } | undefined;
  if (req.authUser?.role === 'Customer') {
    customer = db
      .prepare('SELECT id, name FROM customers WHERE LOWER(email) = LOWER(?) LIMIT 1')
      .get(req.authUser.email) as { id: string; name: string } | undefined;
    if (!customer) {
      const cusId = makeUniqueId('CUS');
      db.prepare(
        `INSERT INTO customers (id, name, email, phone, account_type, vehicle, wallet_balance, total_kwh, status)
         VALUES (?, ?, ?, '', 'Individual', 'EV Sedan', 0.0, 0.0, 'Active')`
      ).run(cusId, req.authUser.name, req.authUser.email);
      customer = { id: cusId, name: req.authUser.name };
    }
  } else {
    customer = db.prepare('SELECT id, name FROM customers WHERE id = ?').get(String(customerId || '')) as
      | { id: string; name: string }
      | undefined;
  }

  if (!charger || !customer) {
    return res.status(400).json({ error: 'Valid charger and customer are required.' });
  }
  if (charger.status !== 'Available') {
    return res.status(400).json({ error: `Charger ${charger.id} is currently ${charger.status}.` });
  }

  const sessionId = makeUniqueId('SES');
  const nowLabel = `Today ${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`;
  const peakKw = Math.round(charger.max_kw * 0.8 * 10) / 10;
  const rate = parseFloat(charger.tariff.replace(/[^0-9.]/g, '')) || 0.38;
  const stationName = charger.location.split('•')[0].trim();

  db.prepare(
    `INSERT INTO charging_sessions (
      id, charger_id, station_name, customer_id, customer_name, started_at, ended_at,
      duration_min, kwh_delivered, peak_kw, rate_per_kwh, total_cost, status, telemetry_source
    ) VALUES (?, ?, ?, ?, ?, ?, NULL, 1, 0.8, ?, ?, ?, 'Active', 'Simulated')`
  ).run(sessionId, charger.id, stationName, customer.id, customer.name, nowLabel, peakKw, rate, Number((0.8 * rate).toFixed(2)));

  db.prepare(
    `UPDATE chargers SET status = 'Charging', current_kw = ?, session_info = ?, current_amp = '195.0 A', heartbeat = 'Just now' WHERE id = ?`
  ).run(peakKw, `${customer.name.split(' ')[0]} • 0.8 kWh`, charger.id);

  return res.status(201).json({ id: sessionId });
});

app.post('/api/sessions/:id/stop', (req: AuthenticatedRequest, res) => {
  const session = db
    .prepare('SELECT * FROM charging_sessions WHERE id = ?')
    .get(req.params.id) as
    | {
        id: string;
        charger_id: string;
        customer_id: string;
        customer_name: string;
        kwh_delivered: number;
        rate_per_kwh: number;
        total_cost: number;
        status: string;
      }
    | undefined;

  if (!session) return res.status(404).json({ error: 'Session not found.' });
  if (req.authUser?.role === 'Customer') {
    const owner = db
      .prepare('SELECT email FROM customers WHERE id = ?')
      .get(session.customer_id) as { email: string } | undefined;
    const matchesEmail = owner && owner.email.toLowerCase() === req.authUser.email.toLowerCase();
    const matchesName = session.customer_name.toLowerCase() === req.authUser.name.toLowerCase();
    if (!matchesEmail && !matchesName) {
      return res.status(403).json({ error: 'You can only stop your own charging sessions.' });
    }
  }
  if (session.status !== 'Active') {
    return res.status(400).json({ error: 'Session is already completed.' });
  }

  const nowLabel = `Today ${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`;
  const finalKwh = Number((session.kwh_delivered + 12.4).toFixed(1));
  const finalCost = Number((finalKwh * session.rate_per_kwh).toFixed(2));

  db.prepare(
    `UPDATE charging_sessions SET status = 'Completed', ended_at = ?, kwh_delivered = ?, total_cost = ? WHERE id = ?`
  ).run(nowLabel, finalKwh, finalCost, session.id);

  db.prepare(
    `UPDATE chargers SET status = 'Available', current_kw = 0.0, session_info = 'Idle • Ready', current_amp = '0.0 A' WHERE id = ?`
  ).run(session.charger_id);

  db.prepare('UPDATE customers SET total_kwh = ROUND(total_kwh + ?, 1) WHERE id = ?').run(
    finalKwh,
    session.customer_id
  );

  const invoiceId = makeUniqueId('INV');
  db.prepare(
    `INSERT INTO transactions (id, session_id, customer_id, customer_name, charger_id, kwh, rate, amount, payment_method, status, timestamp)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'Wallet Auto-Pay', 'Settled', ?)`
  ).run(
    invoiceId,
    session.id,
    session.customer_id,
    session.customer_name,
    session.charger_id,
    finalKwh,
    session.rate_per_kwh,
    finalCost,
    nowLabel
  );

  db.prepare(
    'INSERT INTO charger_history (id, charger_id, title, detail, timestamp) VALUES (?, ?, ?, ?, ?)'
  ).run(
    makeUniqueId('evt'),
    session.charger_id,
    `Session #${session.id} Completed • ${finalKwh.toFixed(1)} kWh (${formatUsdServer(finalCost)})`,
    `Driver: ${session.customer_name} • Invoice ${invoiceId}`,
    nowLabel
  );

  return res.json({ stopped: session.id, invoiceId });
});

// Customers CRUD
app.get('/api/customers', requireRoles('Super Admin', 'Station Admin', 'Operator'), (_req, res) => {
  const rows = db.prepare('SELECT * FROM customers ORDER BY rowid DESC').all();
  res.json(rows);
});

app.post('/api/customers', requireRoles('Super Admin', 'Station Admin'), (req, res) => {
  const { name, email, phone, account_type, vehicle, wallet_balance } = req.body ?? {};
  if (typeof name !== 'string' || !name.trim() || typeof email !== 'string' || !email.trim()) {
    return res.status(400).json({ error: 'Name and email are required.' });
  }
  const id = makeUniqueId('CUS');
  db.prepare(
    'INSERT INTO customers (id, name, email, phone, account_type, vehicle, wallet_balance, total_kwh, status) VALUES (?, ?, ?, ?, ?, ?, ?, 0.0, ?)'
  ).run(
    id,
    name.trim(),
    email.trim(),
    String(phone || '+1 (415) 555-0100').trim(),
    account_type === 'Fleet Corporate' ? 'Fleet Corporate' : 'Individual',
    String(vehicle || 'EV Sedan').trim(),
    Math.max(0, Number(wallet_balance) || 100),
    'Active'
  );
  return res.status(201).json({ id });
});

app.put('/api/customers/:id', requireRoles('Super Admin', 'Station Admin'), (req, res) => {
  const existing = db.prepare('SELECT * FROM customers WHERE id = ?').get(req.params.id);
  if (!existing) return res.status(404).json({ error: 'Customer not found.' });
  const { name, email, phone, account_type, vehicle, wallet_balance } = req.body ?? {};
  if (typeof name !== 'string' || !name.trim() || typeof email !== 'string' || !email.trim()) {
    return res.status(400).json({ error: 'Name and email are required.' });
  }
  db.prepare(
    'UPDATE customers SET name = ?, email = ?, phone = ?, account_type = ?, vehicle = ?, wallet_balance = ? WHERE id = ?'
  ).run(
    name.trim(),
    email.trim(),
    String(phone || '').trim(),
    account_type === 'Fleet Corporate' ? 'Fleet Corporate' : 'Individual',
    String(vehicle || '').trim(),
    Math.max(0, Number(wallet_balance) || 0),
    req.params.id
  );
  return res.json({ updated: req.params.id });
});

app.delete('/api/customers/:id', requireRoles('Super Admin'), (req, res) => {
  const result = db.prepare('DELETE FROM customers WHERE id = ?').run(req.params.id);
  if (result.changes === 0) return res.status(404).json({ error: 'Customer not found.' });
  return res.json({ deleted: req.params.id });
});

// Transactions
app.get('/api/transactions', (req: AuthenticatedRequest, res) => {
  if (req.authUser?.role === 'Customer') {
    const rows = db
      .prepare(
        `SELECT t.* FROM transactions t
         LEFT JOIN customers c ON c.id = t.customer_id
         WHERE LOWER(c.email) = LOWER(?) OR LOWER(t.customer_name) = LOWER(?)
         ORDER BY t.rowid DESC`
      )
      .all(req.authUser.email, req.authUser.name);
    return res.json(rows);
  }
  const rows = db.prepare('SELECT * FROM transactions ORDER BY rowid DESC').all();
  return res.json(rows);
});

app.post('/api/transactions', requireRoles('Super Admin', 'Station Admin'), (req, res) => {
  const { customer_name, charger_id, kwh, rate, payment_method } = req.body ?? {};
  if (typeof customer_name !== 'string' || !customer_name.trim()) {
    return res.status(400).json({ error: 'Customer name is required.' });
  }
  const energy = Math.max(1, Number(kwh) || 25);
  const price = Math.max(0.05, Number(rate) || 0.38);
  const amount = Number((energy * price).toFixed(2));
  const id = makeUniqueId('INV');
  const nowLabel = `Today ${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`;
  db.prepare(
    `INSERT INTO transactions (id, session_id, customer_id, customer_name, charger_id, kwh, rate, amount, payment_method, status, timestamp)
     VALUES (?, NULL, 'CUS-101', ?, ?, ?, ?, ?, ?, 'Settled', ?)`
  ).run(
    id,
    customer_name.trim(),
    String(charger_id || 'VE-DC-001'),
    energy,
    price,
    amount,
    String(payment_method || 'Card •••• 4242'),
    nowLabel
  );
  return res.status(201).json({ id });
});

// Tariffs
app.get('/api/tariffs', (_req, res) => {
  const rows = db.prepare('SELECT * FROM tariffs ORDER BY rowid ASC').all() as Array<{
    id: string;
    name: string;
    time_window: string;
    rate_per_kwh: number;
    charger_type: string;
    active: number;
  }>;
  res.json(
    rows.map((r) => ({
      id: r.id,
      name: r.name,
      window: r.time_window,
      ratePerKwh: r.rate_per_kwh,
      chargerType: r.charger_type,
      active: Boolean(r.active),
    }))
  );
});

app.put('/api/tariffs/:id', requireRoles('Super Admin', 'Station Admin'), (req, res) => {
  const existing = db.prepare('SELECT * FROM tariffs WHERE id = ?').get(req.params.id);
  if (!existing) return res.status(404).json({ error: 'Tariff not found.' });
  const { ratePerKwh, active } = req.body ?? {};
  if (ratePerKwh !== undefined) {
    if (typeof ratePerKwh !== 'number' || !Number.isFinite(ratePerKwh) || ratePerKwh < 0.05 || ratePerKwh > 5) {
      return res.status(400).json({ error: 'Rate per kWh must be between $0.05 and $5.00.' });
    }
    db.prepare('UPDATE tariffs SET rate_per_kwh = ? WHERE id = ?').run(
      Number(ratePerKwh.toFixed(2)),
      req.params.id
    );
  }
  if (typeof active === 'boolean') {
    db.prepare('UPDATE tariffs SET active = ? WHERE id = ?').run(active ? 1 : 0, req.params.id);
  }
  return res.json({ updated: req.params.id });
});

app.post('/api/tariffs', requireRoles('Super Admin', 'Station Admin'), (req, res) => {
  const { name, window: timeWindow, ratePerKwh, chargerType } = req.body ?? {};
  if (typeof name !== 'string' || !name.trim()) {
    return res.status(400).json({ error: 'Tariff name is required.' });
  }
  const id = makeUniqueId('TRF');
  db.prepare(
    'INSERT INTO tariffs (id, name, time_window, rate_per_kwh, charger_type, active) VALUES (?, ?, ?, ?, ?, 1)'
  ).run(
    id,
    name.trim(),
    String(timeWindow || '00:00 – 24:00').trim(),
    Math.max(0.05, Math.min(5, Number(ratePerKwh) || 0.35)),
    String(chargerType || 'CCS2 DC Fast').trim()
  );
  return res.status(201).json({ id });
});

// Energy Analytics & AI Optimization
app.get('/api/energy', requireRoles('Super Admin', 'Station Admin', 'Operator'), async (_req, res) => {
  const energyRows = db.prepare('SELECT * FROM energy_records ORDER BY id ASC').all() as Array<{
    slot_label: string;
    actual_kwh: number;
    predicted_kwh: number;
    optimized_kwh: number;
    grid_price_usd: number;
    data_source: string;
  }>;
  const chargers = db.prepare('SELECT * FROM chargers').all() as Array<{
    id: string;
    location: string;
    status: string;
    current_kw: number;
    max_kw: number;
  }>;
  const aiApplied = getSetting('ai_schedule_applied', 'false') === 'true';
  const capKw = Number(getSetting('site_transformer_cap_kw', '400')) || 400;
  const forecast = await computeForecastWithOptionalPythonService(
    energyRows,
    chargers,
    capKw,
    aiApplied
  );

  res.json({
    records: energyRows,
    forecast,
  });
});

app.get('/api/ai/recommendations', requireRoles('Super Admin', 'Station Admin', 'Operator'), (_req, res) => {
  const rows = db.prepare('SELECT * FROM ai_recommendations ORDER BY id ASC').all();
  res.json(rows);
});

app.post('/api/ai/apply', requireRoles('Super Admin', 'Station Admin'), (req, res) => {
  const { capKw, recommendationId } = req.body ?? {};
  const targetCap = Math.max(200, Math.min(600, Number(capKw) || 400));
  setSetting('site_transformer_cap_kw', String(targetCap));
  setSetting('ai_schedule_applied', 'true');

  if (typeof recommendationId === 'string' && recommendationId) {
    db.prepare("UPDATE ai_recommendations SET status = 'Applied' WHERE id = ?").run(
      recommendationId
    );
  } else {
    db.prepare("UPDATE ai_recommendations SET status = 'Applied' WHERE id = 'REC-01'").run();
  }

  // Apply 80 kW peak shaving cap on active high-power chargers
  const activeHigh = db
    .prepare("SELECT id, current_kw FROM chargers WHERE status = 'Charging' AND current_kw > 80")
    .all() as Array<{ id: string; current_kw: number }>;

  for (const ch of activeHigh) {
    db.prepare('UPDATE chargers SET current_kw = 80.0 WHERE id = ?').run(ch.id);
    db.prepare(
      'INSERT INTO charger_history (id, charger_id, title, detail, timestamp) VALUES (?, ?, ?, ?, ?)'
    ).run(
      makeUniqueId('evt-ai'),
      ch.id,
      `AI Load Cap Applied • ${ch.current_kw.toFixed(1)} kW → 80.0 kW`,
      'Peak tariff schedule (17:00–20:00) active',
      'Just now'
    );
  }

  return res.json({ applied: true, capKw: targetCap });
});

app.post('/api/ai/recompute', requireRoles('Super Admin', 'Station Admin', 'Operator'), async (req, res) => {
  const { transformerCapKw } = req.body ?? {};
  if (typeof transformerCapKw === 'number' && !Number.isNaN(transformerCapKw)) {
    setSetting(
      'site_transformer_cap_kw',
      String(Math.max(200, Math.min(600, transformerCapKw)))
    );
  }
  const energyRows = db.prepare('SELECT * FROM energy_records ORDER BY id ASC').all() as Array<{
    slot_label: string;
    actual_kwh: number;
    predicted_kwh: number;
    optimized_kwh: number;
    data_source: string;
  }>;
  const chargers = db.prepare('SELECT * FROM chargers').all() as Array<{
    id: string;
    location: string;
    status: string;
    current_kw: number;
    max_kw: number;
  }>;
  const aiApplied = getSetting('ai_schedule_applied', 'false') === 'true';
  const capKw = Number(getSetting('site_transformer_cap_kw', '400')) || 400;
  res.json(await computeForecastWithOptionalPythonService(energyRows, chargers, capKw, aiApplied));
});

// IoT Devices & Simulator
app.get('/api/iot/devices', requireRoles('Super Admin', 'Station Admin', 'Operator'), (_req, res) => {
  const rows = db.prepare('SELECT * FROM iot_devices ORDER BY rowid DESC').all();
  res.json(rows);
});

app.post('/api/iot/simulate', requireRoles('Super Admin', 'Station Admin', 'Operator'), (_req, res) => {
  const active = db
    .prepare("SELECT * FROM chargers WHERE status != 'Offline' ORDER BY RANDOM() LIMIT 1")
    .get() as
    | { id: string; protocol: string; firmware: string; current_kw: number; voltage: string; status: string }
    | undefined;

  if (!active) return res.status(400).json({ error: 'No online chargers available to ping.' });

  const latency = 32 + Math.floor(Math.random() * 18);
  setSetting('mqtt_latency_ms', String(latency));
  const nowTime = new Date().toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
  const payload = JSON.stringify({
    power_kw: active.current_kw,
    voltage: active.voltage,
    status: active.status,
    mode: 'Simulated',
  });
  const topic =
    active.protocol === 'ESP32-MQTT'
      ? `voltedge/esp32/${active.id}/telemetry`
      : `ocpp/${active.id}/MeterValues`;

  const updateRes = db
    .prepare(
      `UPDATE iot_devices SET latency_ms = ?, last_payload = ?, last_seen = ? WHERE charger_id = ?`
    )
    .run(latency, payload, nowTime, active.id);

  if (updateRes.changes === 0) {
    db.prepare(
      `INSERT INTO iot_devices (
        id, charger_id, device_type, protocol, broker_topic, thingsboard_token,
        rssi_dbm, latency_ms, firmware, telemetry_mode, last_payload, last_seen
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      makeUniqueId('IOT'),
      active.id,
      active.protocol === 'ESP32-MQTT' ? 'ESP32-S3 Relay Node' : 'OCPP Edge Gateway',
      active.protocol,
      topic,
      `tb_sim_${active.id.toLowerCase().replace(/[^a-z0-9]/g, '_')}`,
      -51,
      latency,
      active.firmware,
      'Simulated',
      payload,
      nowTime
    );
  }

  return res.json({
    chargerId: active.id,
    protocol: active.protocol,
    topic,
    payload,
    latencyMs: latency,
    timestamp: nowTime,
  });
});

// Reports & Analytics
app.get('/api/reports/summary', requireRoles('Super Admin', 'Station Admin', 'Operator'), (_req, res) => {
  const stations = db.prepare('SELECT * FROM charging_stations').all();
  const chargers = db.prepare('SELECT * FROM chargers').all();
  const sessions = db.prepare('SELECT * FROM charging_sessions').all();
  const transactions = db.prepare('SELECT * FROM transactions').all() as Array<{
    amount: number;
    kwh: number;
  }>;
  const totalRevenue = transactions.reduce((s, t) => s + Number(t.amount), 0);
  const totalKwh = transactions.reduce((s, t) => s + Number(t.kwh), 0);

  res.json({
    totalStations: Math.max(24, stations.length),
    totalChargers: 142 + chargers.length,
    totalSessionsRecorded: sessions.length,
    settledRevenueUsd: Number((54298.2 + totalRevenue).toFixed(2)),
    totalEnergyKwh: Number((142890 + totalKwh).toFixed(1)),
    peakDemandSavingsPct: 28,
    uptimePct: 99.4,
    transactions,
  });
});

// Settings (never expose internal credential hashes)
const PUBLIC_SETTING_KEYS = [
  'mqtt_broker_url',
  'thingsboard_host',
  'telemetry_mode',
  'site_transformer_cap_kw',
  'peak_window',
  'ai_auto_balance',
  'operator_org',
  'ai_schedule_applied',
  'mqtt_latency_ms',
  'currency_code',
  'currency_symbol',
  'currency_baseline',
];

app.get('/api/settings', (_req, res) => {
  const rows = db.prepare('SELECT key, value FROM app_settings').all() as Array<{
    key: string;
    value: string;
  }>;
  const result: Record<string, string> = {};
  const allow = new Set(PUBLIC_SETTING_KEYS);
  for (const r of rows) {
    if (allow.has(r.key)) {
      result[r.key] = r.value;
    }
  }
  res.json(result);
});

app.put('/api/settings', requireRoles('Super Admin', 'Station Admin'), (req, res) => {
  const allowedKeys = [
    'mqtt_broker_url',
    'thingsboard_host',
    'telemetry_mode',
    'site_transformer_cap_kw',
    'peak_window',
    'ai_auto_balance',
    'operator_org',
  ];
  const body = req.body ?? {};
  if (body.site_transformer_cap_kw !== undefined) {
    const parsedCap = Number(body.site_transformer_cap_kw);
    if (!Number.isFinite(parsedCap) || parsedCap < 200 || parsedCap > 600) {
      return res.status(400).json({ error: 'Site transformer cap must be between 200 and 600 kW.' });
    }
    body.site_transformer_cap_kw = String(Math.round(parsedCap));
  }
  for (const requiredText of ['operator_org', 'mqtt_broker_url', 'thingsboard_host']) {
    if (body[requiredText] !== undefined && !String(body[requiredText]).trim()) {
      return res.status(400).json({ error: `${requiredText.replace(/_/g, ' ')} cannot be empty.` });
    }
  }
  for (const k of allowedKeys) {
    if (body[k] !== undefined) {
      setSetting(k, String(body[k]).trim());
    }
  }
  res.json({ saved: true });
});

// SQLite Persistence & Hot Backup Endpoints
app.get('/api/backups', requireRoles('Super Admin'), (_req, res) => {
  res.json({
    engine: 'SQLite WAL',
    backups: listBackups(),
  });
});

app.post('/api/backups', requireRoles('Super Admin'), (_req, res) => {
  const created = createDatabaseBackup();
  res.status(201).json(created);
});

app.get('/api/backups/:filename', requireRoles('Super Admin'), (req, res) => {
  const safePath = resolveSafeBackupPath(req.params.filename);
  if (!safePath || !fs.existsSync(safePath)) {
    return res.status(404).json({ error: 'Backup snapshot not found.' });
  }
  return res.download(safePath, req.params.filename);
});

// Explicit JSON 404 for unknown /api/* routes (never fall through to SPA index.html)
app.use('/api', (_req, res) => {
  res.status(404).json({ error: 'API endpoint not found.' });
});

// Clean JSON error handler for malformed payloads or database errors on /api/*
app.use('/api', (err: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  if (err instanceof SyntaxError) {
    return res.status(400).json({ error: 'Malformed JSON request body.' });
  }
  const message = err instanceof Error ? err.message : 'Internal server error.';
  return res.status(500).json({ error: message });
});

async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    if (fs.existsSync(distPath)) {
      app.use(express.static(distPath, { maxAge: '1d' }));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distPath, 'index.html'));
      });
    }
  }

  startScheduledBackups();

  const server = app.listen(PORT, '0.0.0.0', () => {
    console.log(`VoltEdge AI server running on http://0.0.0.0:${PORT}`);
  });

  const shutdown = () => {
    checkpointDatabase();
    server.close(() => {
      process.exit(0);
    });
  };
  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
}

startServer();
