import fs from 'fs';
import path from 'path';
import { DB_PATH, db } from './db.ts';

export interface BackupMetadata {
  filename: string;
  sizeBytes: number;
  createdAt: string;
}

const BACKUP_FILENAME_RE = /^voltedge-backup-[A-Za-z0-9_-]+\.db$/;

export const BACKUP_DIR = process.env.BACKUP_DIR?.trim()
  ? path.resolve(process.env.BACKUP_DIR.trim())
  : path.join(path.dirname(DB_PATH), 'backups');

const RETENTION_COUNT = Math.max(3, Math.min(50, Number(process.env.BACKUP_RETENTION_COUNT) || 10));

function ensureBackupDir(): void {
  if (!fs.existsSync(BACKUP_DIR)) {
    fs.mkdirSync(BACKUP_DIR, { recursive: true });
  }
}

export function resolveSafeBackupPath(filename: string): string | null {
  if (typeof filename !== 'string' || !BACKUP_FILENAME_RE.test(filename)) {
    return null;
  }
  const resolved = path.resolve(BACKUP_DIR, filename);
  const baseWithSep = BACKUP_DIR.endsWith(path.sep) ? BACKUP_DIR : BACKUP_DIR + path.sep;
  if (!resolved.startsWith(baseWithSep)) {
    return null;
  }
  return resolved;
}

export function listBackups(): BackupMetadata[] {
  ensureBackupDir();
  const entries = fs.readdirSync(BACKUP_DIR, { withFileTypes: true });
  const results: BackupMetadata[] = [];

  for (const entry of entries) {
    if (!entry.isFile() || !BACKUP_FILENAME_RE.test(entry.name)) continue;
    const safePath = resolveSafeBackupPath(entry.name);
    if (!safePath) continue;
    const stats = fs.statSync(safePath);
    results.push({
      filename: entry.name,
      sizeBytes: stats.size,
      createdAt: stats.mtime.toISOString(),
    });
  }

  return results.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export function createDatabaseBackup(): BackupMetadata {
  ensureBackupDir();
  const now = new Date();
  const stamp = now
    .toISOString()
    .replace(/[-:]/g, '')
    .replace('T', '-')
    .replace(/\..+$/, '');
  const ms = String(now.getMilliseconds()).padStart(3, '0');
  const filename = `voltedge-backup-${stamp}-${ms}.db`;
  const targetPath = resolveSafeBackupPath(filename);

  if (!targetPath) {
    throw new Error('Invalid backup destination path.');
  }
  if (fs.existsSync(targetPath)) {
    fs.unlinkSync(targetPath);
  }

  db.prepare('VACUUM INTO ?').run(targetPath);
  const stats = fs.statSync(targetPath);

  pruneOldBackups();

  return {
    filename,
    sizeBytes: stats.size,
    createdAt: stats.mtime.toISOString(),
  };
}

function pruneOldBackups(): void {
  const existing = listBackups();
  if (existing.length <= RETENTION_COUNT) return;
  for (const old of existing.slice(RETENTION_COUNT)) {
    const safePath = resolveSafeBackupPath(old.filename);
    if (safePath && fs.existsSync(safePath)) {
      fs.unlinkSync(safePath);
    }
  }
}

export function startScheduledBackups(): ReturnType<typeof setInterval> | null {
  if (process.env.NODE_ENV !== 'production') {
    return null;
  }
  const intervalHours = Math.max(1, Math.min(24, Number(process.env.BACKUP_INTERVAL_HOURS) || 6));
  const timer = setInterval(() => {
    try {
      createDatabaseBackup();
    } catch (err) {
      console.error('Scheduled SQLite backup failed:', err);
    }
  }, intervalHours * 60 * 60 * 1000);
  timer.unref();
  return timer;
}
