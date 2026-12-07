import bcrypt from 'bcryptjs';
import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { db } from './db.ts';

export const USER_ROLES = ['Super Admin', 'Station Admin', 'Operator', 'Customer'] as const;
export type UserRole = (typeof USER_ROLES)[number];

export type AuthMode = 'env' | 'claimed' | 'unclaimed';

export interface UserRecord {
  id: string;
  name: string;
  email: string;
  mobile_number: string;
  password_hash: string | null;
  google_sub: string | null;
  auth_provider: string;
  avatar_url: string | null;
  email_verified: number;
  role: UserRole;
  station_scope: string;
  last_login_at: string | null;
  created_at: string;
}

export interface AuthTokenPayload {
  sub: string;
  email: string;
  name: string;
  role: UserRole;
  iat: number;
  exp: number;
  jti: string;
}

export interface AuthenticatedRequest extends Request {
  authUser?: AuthTokenPayload;
}

const SESSION_SIGNING_KEY =
  process.env.SESSION_SECRET?.trim() || crypto.randomBytes(32).toString('hex');
const STANDARD_TTL_SECONDS = 24 * 60 * 60;
const REMEMBER_ME_TTL_SECONDS = 30 * 24 * 60 * 60;
const RESET_TOKEN_TTL_MINUTES = 15;
const BCRYPT_COST = 12;
const REVOKED_TOKEN_IDS = new Set<string>();

export const REMEMBER_COOKIE_NAME = 'voltedge_session';

interface RateLimitEntry {
  count: number;
  resetAt: number;
}
const AUTH_ATTEMPTS = new Map<string, RateLimitEntry>();
const AUTH_WINDOW_MS = 15 * 60 * 1000;
const AUTH_MAX_ATTEMPTS = 15;

export function normalizeEmail(raw: string): string {
  return String(raw || '').trim().toLowerCase();
}

export function isValidEmail(raw: string): boolean {
  const email = normalizeEmail(raw);
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email) && email.length <= 254;
}

export function isValidMobile(raw: string): boolean {
  const cleaned = String(raw || '').trim();
  return /^\+?[0-9\s\-().]{7,20}$/.test(cleaned);
}

export function validatePasswordStrength(password: string): { valid: boolean; error?: string } {
  if (typeof password !== 'string' || password.length < 8) {
    return { valid: false, error: 'Password must be at least 8 characters long.' };
  }
  if (password.length > 128) {
    return { valid: false, error: 'Password must not exceed 128 characters.' };
  }
  if (!/[A-Z]/.test(password) || !/[a-z]/.test(password) || !/[0-9]/.test(password)) {
    return {
      valid: false,
      error: 'Password must include uppercase, lowercase, and numeric characters.',
    };
  }
  return { valid: true };
}

export function hashPassword(password: string): string {
  return bcrypt.hashSync(password, BCRYPT_COST);
}

function verifyLegacyScryptHash(passcode: string, stored: string): boolean {
  const parts = stored.split(':');
  if (parts.length !== 2) return false;
  const [salt, hexHash] = parts;
  if (!salt || !hexHash) return false;
  const expectedBuf = Buffer.from(hexHash, 'hex');
  const actualBuf = crypto.scryptSync(passcode, salt, 64);
  if (expectedBuf.length !== actualBuf.length) return false;
  return crypto.timingSafeEqual(expectedBuf, actualBuf);
}

export function verifyPassword(password: string, storedHash: string): boolean {
  if (!storedHash) return false;
  if (storedHash.startsWith('$2a$') || storedHash.startsWith('$2b$') || storedHash.startsWith('$2y$')) {
    return bcrypt.compareSync(password, storedHash);
  }
  return verifyLegacyScryptHash(password, storedHash);
}

function verifyEnvPasscode(passcode: string, envPasscode: string): boolean {
  const expectedDigest = crypto.createHash('sha256').update(envPasscode).digest();
  const actualDigest = crypto.createHash('sha256').update(passcode).digest();
  return crypto.timingSafeEqual(expectedDigest, actualDigest);
}

function getStoredLegacyAdminHash(): string | null {
  const row = db
    .prepare("SELECT value FROM app_settings WHERE key = 'admin_passcode_hash'")
    .get() as { value: string } | undefined;
  return row?.value?.trim() ? row.value.trim() : null;
}

export function findUserByEmail(email: string): UserRecord | null {
  const normalized = normalizeEmail(email);
  if (!normalized) return null;
  const row = db
    .prepare('SELECT * FROM users WHERE LOWER(email) = ?')
    .get(normalized) as UserRecord | undefined;
  return row ?? null;
}

export function findUserById(id: string): UserRecord | null {
  const row = db.prepare('SELECT * FROM users WHERE id = ?').get(id) as UserRecord | undefined;
  return row ?? null;
}

function getPrimarySuperAdmin(): UserRecord | null {
  const row = db
    .prepare("SELECT * FROM users WHERE role = 'Super Admin' ORDER BY created_at ASC LIMIT 1")
    .get() as UserRecord | undefined;
  return row ?? null;
}

export function getAuthMode(): AuthMode {
  if (process.env.ADMIN_PASSCODE && process.env.ADMIN_PASSCODE.trim().length > 0) {
    return 'env';
  }
  const hasSuperAdminPassword = db
    .prepare("SELECT id FROM users WHERE role = 'Super Admin' AND password_hash IS NOT NULL LIMIT 1")
    .get();
  if (hasSuperAdminPassword || getStoredLegacyAdminHash()) {
    return 'claimed';
  }
  return 'unclaimed';
}

export function verifyOperatorPasscode(passcode: string): boolean {
  const mode = getAuthMode();
  if (mode === 'env') {
    return verifyEnvPasscode(passcode, process.env.ADMIN_PASSCODE!.trim());
  }
  const legacyHash = getStoredLegacyAdminHash();
  if (legacyHash && verifyPassword(passcode, legacyHash)) {
    return true;
  }
  const superAdmin = getPrimarySuperAdmin();
  if (superAdmin?.password_hash) {
    return verifyPassword(passcode, superAdmin.password_hash);
  }
  return false;
}

export function claimInitialSuperAdmin(params: {
  name?: string;
  email?: string;
  password: string;
}): UserRecord | null {
  if (getAuthMode() !== 'unclaimed') {
    return null;
  }

  const hashed = hashPassword(params.password);
  const existingSuper = getPrimarySuperAdmin();
  const nowIso = new Date().toISOString();

  if (existingSuper) {
    const cleanName = params.name?.trim() || existingSuper.name;
    const cleanEmail = params.email && isValidEmail(params.email)
      ? normalizeEmail(params.email)
      : existingSuper.email;

    db.prepare(
      `UPDATE users SET name = ?, email = ?, password_hash = ?, email_verified = 1, last_login_at = ?
       WHERE id = ?`
    ).run(cleanName, cleanEmail, hashed, nowIso, existingSuper.id);

    db.prepare(
      "INSERT OR IGNORE INTO app_settings (key, value) VALUES ('admin_passcode_hash', ?)"
    ).run(hashed);

    return findUserById(existingSuper.id);
  }

  const newId = `USR-${Date.now().toString().slice(-6)}`;
  const cleanEmail = params.email && isValidEmail(params.email)
    ? normalizeEmail(params.email)
    : 'admin@voltedge.ai';
  const cleanName = params.name?.trim() || 'Elena Vance';

  db.prepare(
    `INSERT INTO users (id, name, email, mobile_number, password_hash, auth_provider, email_verified, role, station_scope, last_login_at, created_at)
     VALUES (?, ?, ?, '', ?, 'local', 1, 'Super Admin', 'All Regions', ?, ?)`
  ).run(newId, cleanName, cleanEmail, hashed, nowIso, nowIso);

  db.prepare(
    "INSERT OR IGNORE INTO app_settings (key, value) VALUES ('admin_passcode_hash', ?)"
  ).run(hashed);

  return findUserById(newId);
}

export function registerCustomerAccount(input: {
  name: string;
  email: string;
  mobileNumber: string;
  password: string;
}): UserRecord {
  const email = normalizeEmail(input.email);
  const name = input.name.trim();
  const mobile = input.mobileNumber.trim();
  const id = `USR-${Date.now().toString().slice(-6)}${Math.floor(10 + Math.random() * 90)}`;
  const passwordHash = hashPassword(input.password);
  const nowIso = new Date().toISOString();

  // Security rule: public registration ALWAYS assigns least-privileged 'Customer' role
  db.prepare(
    `INSERT INTO users (
      id, name, email, mobile_number, password_hash, auth_provider,
      email_verified, role, station_scope, last_login_at, created_at
    ) VALUES (?, ?, ?, ?, ?, 'local', 0, 'Customer', 'Self-Service', ?, ?)`
  ).run(id, name, email, mobile, passwordHash, nowIso, nowIso);

  ensureCustomerProfile(name, email, mobile);
  return findUserById(id)!;
}

export function ensureCustomerProfile(name: string, email: string, phone: string): void {
  const existing = db
    .prepare('SELECT id FROM customers WHERE LOWER(email) = ?')
    .get(normalizeEmail(email));
  if (!existing) {
    const cusId = `CUS-${Date.now().toString().slice(-5)}${Math.floor(10 + Math.random() * 90)}`;
    db.prepare(
      `INSERT INTO customers (id, name, email, phone, account_type, vehicle, wallet_balance, total_kwh, status)
       VALUES (?, ?, ?, ?, 'Individual', 'Unassigned EV', 0.0, 0.0, 'Active')`
    ).run(cusId, name.trim(), normalizeEmail(email), phone.trim() || 'Not provided');
  }
}

export function authenticateUserCredentials(
  emailOrPasscode: { email?: string; password: string }
): UserRecord | null {
  const { email, password } = emailOrPasscode;
  const envPass = process.env.ADMIN_PASSCODE?.trim();

  if (email) {
    const user = findUserByEmail(email);
    if (!user) return null;

    if (envPass && user.role === 'Super Admin' && verifyEnvPasscode(password, envPass)) {
      db.prepare('UPDATE users SET last_login_at = ? WHERE id = ?').run(new Date().toISOString(), user.id);
      return findUserById(user.id);
    }

    if (user.password_hash && verifyPassword(password, user.password_hash)) {
      db.prepare('UPDATE users SET last_login_at = ? WHERE id = ?').run(new Date().toISOString(), user.id);
      return findUserById(user.id);
    }

    // Legacy fallback if admin passcode was claimed into app_settings before multi-user schema
    if (user.role === 'Super Admin') {
      const legacy = getStoredLegacyAdminHash();
      if (legacy && verifyPassword(password, legacy)) {
        db.prepare('UPDATE users SET password_hash = ?, last_login_at = ? WHERE id = ?').run(
          hashPassword(password),
          new Date().toISOString(),
          user.id
        );
        return findUserById(user.id);
      }
    }
    return null;
  }

  // Passcode-only operator sign-in compatibility
  if (verifyOperatorPasscode(password)) {
    const superAdmin = getPrimarySuperAdmin();
    if (superAdmin) {
      db.prepare('UPDATE users SET last_login_at = ? WHERE id = ?').run(new Date().toISOString(), superAdmin.id);
      return findUserById(superAdmin.id);
    }
  }
  return null;
}

export function getGoogleClientId(): string {
  return (
    process.env.GOOGLE_CLIENT_ID?.trim() ||
    process.env.VITE_GOOGLE_CLIENT_ID?.trim() ||
    ''
  );
}

export async function verifyGoogleIdToken(credential: string): Promise<{
  sub: string;
  email: string;
  name: string;
  picture: string | null;
}> {
  const clientId = getGoogleClientId();
  if (!clientId) {
    throw new Error(
      'Google OAuth is not configured on the server. Configure GOOGLE_CLIENT_ID in environment secrets.'
    );
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 5000);
  try {
    const res = await fetch(
      `https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(credential)}`,
      { signal: controller.signal }
    );
    if (!res.ok) {
      throw new Error('Google ID token verification failed.');
    }
    const payload = (await res.json()) as Record<string, unknown>;
    const aud = String(payload.aud || '');
    const iss = String(payload.iss || '');
    const exp = Number(payload.exp || 0);
    const emailVerified = payload.email_verified === true || payload.email_verified === 'true';
    const email = normalizeEmail(String(payload.email || ''));
    const sub = String(payload.sub || '');

    if (aud !== clientId) {
      throw new Error('Google token audience mismatch.');
    }
    if (iss !== 'accounts.google.com' && iss !== 'https://accounts.google.com') {
      throw new Error('Invalid Google token issuer.');
    }
    if (!emailVerified || !email || !sub) {
      throw new Error('Google account email is not verified.');
    }
    if (!Number.isFinite(exp) || exp <= Math.floor(Date.now() / 1000)) {
      throw new Error('Google ID token has expired.');
    }

    return {
      sub,
      email,
      name: String(payload.name || email.split('@')[0]),
      picture: typeof payload.picture === 'string' ? payload.picture : null,
    };
  } finally {
    clearTimeout(timeout);
  }
}

export function upsertGoogleUser(profile: {
  sub: string;
  email: string;
  name: string;
  picture: string | null;
}): UserRecord {
  const nowIso = new Date().toISOString();
  const existing = db
    .prepare('SELECT * FROM users WHERE google_sub = ? OR LOWER(email) = ? LIMIT 1')
    .get(profile.sub, normalizeEmail(profile.email)) as UserRecord | undefined;

  if (existing) {
    const nextProvider = existing.password_hash ? 'local+google' : 'google';
    db.prepare(
      `UPDATE users SET google_sub = ?, auth_provider = ?, avatar_url = ?, email_verified = 1, last_login_at = ?
       WHERE id = ?`
    ).run(profile.sub, nextProvider, profile.picture, nowIso, existing.id);
    return findUserById(existing.id)!;
  }

  const id = `USR-${Date.now().toString().slice(-6)}${Math.floor(10 + Math.random() * 90)}`;
  const email = normalizeEmail(profile.email);
  // New self-enrolled Google users receive least-privileged 'Customer' role
  db.prepare(
    `INSERT INTO users (
      id, name, email, mobile_number, password_hash, google_sub, auth_provider,
      avatar_url, email_verified, role, station_scope, last_login_at, created_at
    ) VALUES (?, ?, ?, '', NULL, ?, 'google', ?, 1, 'Customer', 'Self-Service', ?, ?)`
  ).run(id, profile.name, email, profile.sub, profile.picture, nowIso, nowIso);

  ensureCustomerProfile(profile.name, email, '');
  return findUserById(id)!;
}

export function createPasswordResetToken(email: string): {
  user: UserRecord;
  rawToken: string;
  expiresMinutes: number;
} | null {
  const user = findUserByEmail(email);
  if (!user) return null;

  const rawToken = crypto.randomBytes(32).toString('hex');
  const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');
  const now = Date.now();
  const nowIso = new Date(now).toISOString();
  const expiresAt = new Date(now + RESET_TOKEN_TTL_MINUTES * 60 * 1000).toISOString();
  const tokenId = `RST-${now.toString().slice(-6)}${Math.floor(10 + Math.random() * 90)}`;

  db.prepare('UPDATE password_reset_tokens SET used_at = ? WHERE user_id = ? AND used_at IS NULL').run(
    nowIso,
    user.id
  );
  db.prepare(
    `INSERT INTO password_reset_tokens (id, user_id, token_hash, expires_at, used_at, created_at)
     VALUES (?, ?, ?, ?, NULL, ?)`
  ).run(tokenId, user.id, tokenHash, expiresAt, nowIso);

  return { user, rawToken, expiresMinutes: RESET_TOKEN_TTL_MINUTES };
}

export function validateResetToken(rawToken: string): {
  valid: boolean;
  userId?: string;
  email?: string;
  tokenId?: string;
} {
  if (typeof rawToken !== 'string' || !/^[a-f0-9]{32,128}$/i.test(rawToken.trim())) {
    return { valid: false };
  }
  const tokenHash = crypto.createHash('sha256').update(rawToken.trim()).digest('hex');
  const row = db
    .prepare(
      `SELECT t.id, t.user_id, t.expires_at, t.used_at, u.email
       FROM password_reset_tokens t
       JOIN users u ON u.id = t.user_id
       WHERE t.token_hash = ?`
    )
    .get(tokenHash) as
    | { id: string; user_id: string; expires_at: string; used_at: string | null; email: string }
    | undefined;

  if (!row || row.used_at !== null) {
    return { valid: false };
  }
  if (Date.parse(row.expires_at) <= Date.now()) {
    return { valid: false };
  }

  return { valid: true, userId: row.user_id, email: row.email, tokenId: row.id };
}

export function consumePasswordResetToken(rawToken: string, newPassword: string): boolean {
  const check = validateResetToken(rawToken);
  if (!check.valid || !check.userId || !check.tokenId) {
    return false;
  }

  const newHash = hashPassword(newPassword);
  const nowIso = new Date().toISOString();

  db.exec('BEGIN');
  try {
    const updateToken = db
      .prepare('UPDATE password_reset_tokens SET used_at = ? WHERE id = ? AND used_at IS NULL')
      .run(nowIso, check.tokenId);
    if (updateToken.changes === 0) {
      db.exec('ROLLBACK');
      return false;
    }

    db.prepare(
      `UPDATE users SET password_hash = ?, auth_provider = CASE WHEN google_sub IS NOT NULL THEN 'local+google' ELSE 'local' END
       WHERE id = ?`
    ).run(newHash, check.userId);

    db.prepare('UPDATE password_reset_tokens SET used_at = ? WHERE user_id = ? AND used_at IS NULL').run(
      nowIso,
      check.userId
    );
    db.exec('COMMIT');
    return true;
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

function base64UrlEncode(input: string | Buffer): string {
  return Buffer.from(input).toString('base64url');
}

function base64UrlDecode(input: string): string {
  return Buffer.from(input, 'base64url').toString('utf8');
}

export function issueUserToken(
  user: Pick<UserRecord, 'id' | 'email' | 'name' | 'role'>,
  rememberMe = false
): { token: string; expiresAt: string; ttlSeconds: number } {
  const nowSec = Math.floor(Date.now() / 1000);
  const ttlSeconds = rememberMe ? REMEMBER_ME_TTL_SECONDS : STANDARD_TTL_SECONDS;
  const payload: AuthTokenPayload = {
    sub: user.id,
    email: user.email,
    name: user.name,
    role: user.role,
    iat: nowSec,
    exp: nowSec + ttlSeconds,
    jti: crypto.randomBytes(12).toString('hex'),
  };
  const encodedPayload = base64UrlEncode(JSON.stringify(payload));
  const signature = crypto
    .createHmac('sha256', SESSION_SIGNING_KEY)
    .update(encodedPayload)
    .digest('base64url');
  return {
    token: `${encodedPayload}.${signature}`,
    expiresAt: new Date(payload.exp * 1000).toISOString(),
    ttlSeconds,
  };
}

export function verifyOperatorToken(token: string): AuthTokenPayload | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encodedPayload, signature] = parts;
  if (!encodedPayload || !signature) return null;

  const expectedSig = crypto
    .createHmac('sha256', SESSION_SIGNING_KEY)
    .update(encodedPayload)
    .digest();
  const actualSig = Buffer.from(signature, 'base64url');
  if (expectedSig.length !== actualSig.length) return null;
  if (!crypto.timingSafeEqual(expectedSig, actualSig)) return null;

  try {
    const parsed = JSON.parse(base64UrlDecode(encodedPayload)) as AuthTokenPayload;
    const nowSec = Math.floor(Date.now() / 1000);
    if (!parsed.exp || parsed.exp < nowSec) return null;
    if (REVOKED_TOKEN_IDS.has(parsed.jti)) return null;
    if (!USER_ROLES.includes(parsed.role)) return null;

    // Sync latest role from SQLite and reject tokens whose user record was deleted
    const liveUser = findUserById(parsed.sub);
    if (!liveUser) {
      return null;
    }
    return {
      ...parsed,
      email: liveUser.email,
      name: liveUser.name,
      role: USER_ROLES.includes(liveUser.role) ? liveUser.role : 'Customer',
    };
  } catch {
    return null;
  }
}

export function revokeToken(token: string): void {
  const payload = verifyOperatorToken(token);
  if (payload?.jti) {
    REVOKED_TOKEN_IDS.add(payload.jti);
  }
}

export function extractBearerToken(req: Request): string | null {
  const authHeader = req.headers.authorization;
  if (!authHeader || typeof authHeader !== 'string') return null;
  const match = /^Bearer\s+(.+)$/i.exec(authHeader.trim());
  return match ? match[1].trim() : null;
}

export function extractRememberCookieToken(req: Request): string | null {
  const rawCookie = req.headers.cookie;
  if (!rawCookie) return null;
  for (const part of rawCookie.split(';')) {
    const eqIdx = part.indexOf('=');
    if (eqIdx === -1) continue;
    const key = part.slice(0, eqIdx).trim();
    const val = part.slice(eqIdx + 1).trim();
    if (key === REMEMBER_COOKIE_NAME && val) {
      try {
        return decodeURIComponent(val);
      } catch {
        return val;
      }
    }
  }
  return null;
}

export function sanitizePublicUser(user: UserRecord) {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    mobileNumber: user.mobile_number,
    role: user.role,
    stationScope: user.station_scope,
    authProvider: user.auth_provider,
    avatarUrl: user.avatar_url,
    emailVerified: Boolean(user.email_verified),
    lastLoginAt: user.last_login_at,
    createdAt: user.created_at,
  };
}

export function checkAuthRateLimit(ip: string): { allowed: boolean; retryAfterSec?: number } {
  const now = Date.now();
  const entry = AUTH_ATTEMPTS.get(ip);
  if (!entry || entry.resetAt <= now) {
    AUTH_ATTEMPTS.set(ip, { count: 1, resetAt: now + AUTH_WINDOW_MS });
    return { allowed: true };
  }
  if (entry.count >= AUTH_MAX_ATTEMPTS) {
    return { allowed: false, retryAfterSec: Math.ceil((entry.resetAt - now) / 1000) };
  }
  entry.count += 1;
  return { allowed: true };
}

export function clearAuthRateLimit(ip: string): void {
  AUTH_ATTEMPTS.delete(ip);
}

export function requireOperatorAuth(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): void {
  const token = extractBearerToken(req);
  if (!token) {
    res.status(401).json({ error: 'Authentication required. Please sign in to continue.' });
    return;
  }
  const payload = verifyOperatorToken(token);
  if (!payload) {
    res.status(401).json({ error: 'Invalid or expired session. Please sign in again.' });
    return;
  }
  req.authUser = payload;
  next();
}

export function requireRoles(...allowedRoles: UserRole[]) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction): void => {
    const role = req.authUser?.role;
    if (!role || !allowedRoles.includes(role)) {
      res.status(403).json({
        error: `Access restricted: requires ${allowedRoles.join(' or ')} role.`,
      });
      return;
    }
    next();
  };
}
