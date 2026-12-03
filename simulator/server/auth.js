// auth.js: sign-in with admin-issued usernames and access codes. No email, no Google, no OTP.
//
// Admins hold a password. Trainees hold an access code an admin issued. Removing a trainee's
// access deletes their sessions, so it takes effect on their next request.

import { randomBytes, randomInt, scrypt as scryptCb, timingSafeEqual, createHash } from 'node:crypto';
import { promisify } from 'node:util';
import { existsSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { db, nowIso, audit, DATA_DIR, isHosted } from './db.js';
import { normRegion } from '../content/regions.js';

const scrypt = promisify(scryptCb);
const SESSION_HOURS = 12;
const MAX_FAILS = 5;
const LOCK_MINUTES = 15;
const FAIL_WINDOW_MS = 60 * 60000;
// A training room can share one public IP, so this limit is generous.
const MAX_IP_ATTEMPTS = 120;
const IP_WINDOW_MS = 5 * 60000;
const MAX_CONCURRENT_HASHES = 4;
const MAX_HASH_QUEUE = 50;
const MIN_PASSWORD = 10;
const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // no 0, O, 1, I, L
const BOOTSTRAP_FILE = () => path.join(DATA_DIR, 'first-admin-password.txt');
export const COOKIE = 'tby_sid';

// scrypt is deliberately slow, so bound how many run at once in this process.
let activeHashes = 0;
const hashQueue = [];
async function withHashSlot(fn) {
  if (activeHashes >= MAX_CONCURRENT_HASHES) {
    if (hashQueue.length >= MAX_HASH_QUEUE) throw new Error('busy');
    await new Promise((resolve) => hashQueue.push(resolve));
  }
  activeHashes++;
  try {
    return await fn();
  } finally {
    activeHashes--;
    hashQueue.shift()?.();
  }
}

export async function hashSecret(secret) {
  const salt = randomBytes(16);
  const key = await withHashSlot(() => scrypt(secret, salt, 32));
  return `${salt.toString('hex')}:${key.toString('hex')}`;
}

async function verifySecret(secret, stored) {
  const [saltHex, keyHex] = stored.split(':');
  const key = await withHashSlot(() => scrypt(secret, Buffer.from(saltHex, 'hex'), 32));
  return timingSafeEqual(key, Buffer.from(keyHex, 'hex'));
}

export function generateAccessCode() {
  let s = '';
  for (let i = 0; i < 12; i++) s += CODE_ALPHABET[randomInt(CODE_ALPHABET.length)];
  return `${s.slice(0, 4)}-${s.slice(4, 8)}-${s.slice(8)}`;
}

// Comparison ignores case and dashes, so typing or pasting a code is forgiving.
const normalizeCode = (code) => code.toUpperCase().replace(/[^A-Z0-9]/g, '');

export async function usernameFor(displayName) {
  const ascii = displayName.normalize('NFKD').toLowerCase().replace(/[^a-z0-9 ]/g, '').trim().split(/\s+/).filter(Boolean);
  const base = ascii.length ? ascii.slice(0, 2).join('.') : 'trainee';
  let candidate = base;
  for (let n = 2; await db.get('SELECT 1 AS x FROM users WHERE username=?', candidate); n++) candidate = `${base}${n}`;
  return candidate;
}

let adminChecked = false;

export async function ensureFirstAdmin() {
  if (adminChecked) return;
  if (await db.get("SELECT 1 AS x FROM users WHERE role='admin' LIMIT 1")) {
    adminChecked = true;
    return;
  }
  const username = (process.env.ADMIN_USERNAME || 'admin').trim().toLowerCase();
  let password = process.env.ADMIN_PASSWORD || '';
  if (password && password.length < MIN_PASSWORD) {
    console.warn(`[auth] ADMIN_PASSWORD is shorter than ${MIN_PASSWORD} characters, so it was not used.`);
    password = '';
  }
  // A hosted server has no disk to leave a generated password on.
  if (!password && isHosted()) {
    console.error(`[auth] No admin exists yet. Set ADMIN_PASSWORD to at least ${MIN_PASSWORD} characters and redeploy.`);
    return;
  }
  const generated = !password;
  if (generated) password = randomBytes(12).toString('base64url');
  const hash = await hashSecret(password);
  // Two cold starts can race here. The unique username keeps it to one admin.
  const added = await db.run(
    'INSERT INTO users (username, display_name, role, secret_hash, created_at) VALUES (?,?,?,?,?) ON CONFLICT(username) DO NOTHING',
    username,
    'Administrator',
    'admin',
    hash,
    nowIso(),
  );
  adminChecked = true;
  if (generated && added.changes) {
    writeFileSync(BOOTSTRAP_FILE(), `username: ${username}\npassword: ${password}\n`, { mode: 0o600 });
    console.log(`[auth] First admin created. Credentials are in ${BOOTSTRAP_FILE()}. The file is deleted when the password is changed.`);
  }
}

export const hasGeneratedAdminPassword = () => !isHosted() && existsSync(BOOTSTRAP_FILE());

// ── Throttling ────────────────────────────────────────────────────────────────
// One atomic statement that counts the attempt before any slow work, so parallel requests,
// even on different server instances, cannot slip past the limit or clear an active lock.
async function countAttempt(key, windowMs) {
  const now = new Date().toISOString();
  const windowStart = new Date(Date.now() - windowMs).toISOString();
  return db.get(
    `INSERT INTO login_attempts (key, count, locked_until, updated_at) VALUES (?, 1, NULL, ?)
     ON CONFLICT(key) DO UPDATE SET
       count = CASE WHEN login_attempts.updated_at < ? OR (login_attempts.locked_until IS NOT NULL AND login_attempts.locked_until <= ?) THEN 1 ELSE login_attempts.count + 1 END,
       locked_until = CASE WHEN login_attempts.locked_until > ? THEN login_attempts.locked_until ELSE NULL END,
       updated_at = excluded.updated_at
     RETURNING count, locked_until`,
    key,
    now,
    windowStart,
    now,
    now,
  );
}

async function reserveAttempt(key, uname) {
  const row = await countAttempt(key, FAIL_WINDOW_MS);
  if (row.locked_until && row.locked_until > nowIso()) return false;
  if (row.count > MAX_FAILS) return false;
  if (row.count === MAX_FAILS) {
    await db.run('UPDATE login_attempts SET locked_until=? WHERE key=?', new Date(Date.now() + LOCK_MINUTES * 60000).toISOString(), key);
    await audit('system', 'sign_in_locked', uname);
  }
  return true;
}

export async function purgeStale() {
  await db.run('DELETE FROM sessions WHERE expires_at<?', nowIso());
  await db.run('DELETE FROM login_attempts WHERE updated_at<?', new Date(Date.now() - 24 * 3600000).toISOString());
}

const sha = (t) => createHash('sha256').update(t).digest('hex');

export async function login(username, secret, ip) {
  const tooMany = { error: 'Too many attempts. Try again in 15 minutes.', status: 429 };
  if ((await countAttempt(`ip|${ip}`, IP_WINDOW_MS)).count > MAX_IP_ATTEMPTS) return tooMany;
  const uname = String(username || '').trim().toLowerCase().slice(0, 80);
  const raw = String(secret || '').slice(0, 200);
  const key = `${uname}|${ip}`;
  if (!(await reserveAttempt(key, uname))) return tooMany;

  const user = await db.get('SELECT * FROM users WHERE username=?', uname);
  // Hash even for unknown users, so response time does not reveal which usernames exist.
  const stored = user?.secret_hash ?? `${'00'.repeat(16)}:${'00'.repeat(32)}`;
  const candidate = user?.role === 'trainee' ? normalizeCode(raw) : raw;
  let ok = false;
  try {
    ok = await verifySecret(candidate, stored);
  } catch {
    return { error: 'The server is busy. Please try again in a moment.', status: 503 };
  }
  // Read again after the slow step: a code reset or access removal may have happened meanwhile.
  const current = user ? await db.get('SELECT * FROM users WHERE id=?', user.id) : null;
  if (!ok || !current || current.secret_hash !== stored) {
    return { error: 'Username or access code is not correct.', status: 401 };
  }
  if (current.status !== 'active') {
    return { error: 'Your access has been removed. Please contact your trainer.', status: 403 };
  }
  await db.run('DELETE FROM login_attempts WHERE key=?', key);

  const token = randomBytes(32).toString('base64url');
  const expires = new Date(Date.now() + SESSION_HOURS * 3600000).toISOString();
  await db.run('INSERT INTO sessions (token_hash, user_id, created_at, expires_at) VALUES (?,?,?,?)', sha(token), current.id, nowIso(), expires);
  await db.run('UPDATE users SET last_active_at=? WHERE id=?', nowIso(), current.id);
  await audit(current.username, 'sign_in');
  // Old rows are few, so a sign-in now and then is enough to tidy them. No timers on serverless.
  if (Math.random() < 0.1) await purgeStale();
  return { token, user: publicUser(current), maxAgeMs: SESSION_HOURS * 3600000 };
}

// region: the market the person is trained for, SA or GENERAL. Admins are SA unless set otherwise.
export function publicUser(u) {
  return { id: u.id, username: u.username, displayName: u.display_name, role: u.role, region: normRegion(u.region) };
}

export async function logout(token) {
  if (token) await db.run('DELETE FROM sessions WHERE token_hash=?', sha(token));
}

export function readCookie(req, name) {
  const header = req.headers.cookie || '';
  for (const part of header.split(';')) {
    const [k, ...v] = part.trim().split('=');
    if (k === name) return decodeURIComponent(v.join('='));
  }
  return null;
}

export async function sessionUser(req) {
  const token = readCookie(req, COOKIE);
  if (!token) return null;
  const row = await db.get(
    `SELECT u.*, s.expires_at, s.token_hash, s.active_ticket_id FROM sessions s
     JOIN users u ON u.id = s.user_id WHERE s.token_hash=?`,
    sha(token),
  );
  if (!row) return null;
  if (row.expires_at < nowIso() || row.status !== 'active') {
    await db.run('DELETE FROM sessions WHERE token_hash=?', row.token_hash);
    return null;
  }
  return row;
}

export function requireAuth(role) {
  return async (req, res, next) => {
    const user = await sessionUser(req);
    if (!user) return res.status(401).json({ error: 'Please sign in.' });
    if (role && user.role !== role) return res.status(403).json({ error: 'Not allowed.' });
    req.user = user;
    // Once a minute is enough, and it saves a database write on every poll.
    if (!user.last_active_at || Date.parse(user.last_active_at) < Date.now() - 60000) {
      await db.run('UPDATE users SET last_active_at=? WHERE id=?', nowIso(), user.id);
    }
    next();
  };
}

// ── Admin operations ──────────────────────────────────────────────────────────
// quota: how many tickets the trainee receives in total, or null for no limit besides the daily one.
// region: the market the trainee is trained for, SA or GENERAL (content/regions.js).
export async function createTrainee(displayName, cohort, actor, quota = null, region = 'SA') {
  const name = String(displayName).trim().slice(0, 80);
  const code = generateAccessCode();
  const hash = await hashSecret(normalizeCode(code));
  const username = await usernameFor(name);
  const reg = normRegion(region);
  const row = await db.get(
    'INSERT INTO users (username, display_name, role, secret_hash, cohort, ticket_quota, region, created_at) VALUES (?,?,?,?,?,?,?,?) RETURNING id',
    username,
    name,
    'trainee',
    hash,
    String(cohort || '').trim().slice(0, 60),
    quota,
    reg,
    nowIso(),
  );
  await audit(actor, 'grant_access', username);
  return { id: Number(row.id), displayName: name, username, accessCode: code, region: reg };
}

export async function setTraineeAccess(id, active, actor) {
  const u = await db.get("SELECT * FROM users WHERE id=? AND role='trainee'", id);
  if (!u) return null;
  await db.run('UPDATE users SET status=? WHERE id=?', active ? 'active' : 'revoked', id);
  if (!active) await db.run('DELETE FROM sessions WHERE user_id=?', id);
  await audit(actor, active ? 'restore_access' : 'remove_access', u.username);
  return u;
}

export async function resetAccessCode(id, actor) {
  const u = await db.get("SELECT * FROM users WHERE id=? AND role='trainee'", id);
  if (!u) return null;
  const code = generateAccessCode();
  const hash = await hashSecret(normalizeCode(code));
  await db.run('UPDATE users SET secret_hash=? WHERE id=?', hash, id);
  await db.run('DELETE FROM sessions WHERE user_id=?', id);
  await audit(actor, 'reset_access_code', u.username);
  return { username: u.username, displayName: u.display_name, accessCode: code };
}

export async function createAdmin(username, displayName, password, actor) {
  const uname = String(username ?? '').trim().toLowerCase().replace(/[^a-z0-9._-]/g, '').slice(0, 40);
  if (!uname) return { error: 'Enter a username.' };
  if (String(password ?? '').length < MIN_PASSWORD) return { error: `Use at least ${MIN_PASSWORD} characters for the password.` };
  const hash = await hashSecret(String(password));
  const added = await db.run(
    'INSERT INTO users (username, display_name, role, secret_hash, created_at) VALUES (?,?,?,?,?) ON CONFLICT(username) DO NOTHING',
    uname,
    String(displayName || uname).trim().slice(0, 80),
    'admin',
    hash,
    nowIso(),
  );
  if (!added.changes) return { error: 'That username is already taken.' };
  await audit(actor, 'create_admin', uname);
  return { username: uname };
}

export async function setAdminAccess(id, active, actor) {
  const target = await db.get("SELECT * FROM users WHERE id=? AND role='admin'", id);
  if (!target) return { error: 'Admin not found.', status: 404 };
  if (!active) {
    if (Number(target.id) === Number(actor.id)) return { error: 'You cannot remove your own access.', status: 409 };
    const others = await db.get("SELECT COUNT(*) AS n FROM users WHERE role='admin' AND status='active' AND id<>?", id);
    if (others.n === 0) return { error: 'At least one admin must keep access.', status: 409 };
  }
  await db.run('UPDATE users SET status=? WHERE id=?', active ? 'active' : 'revoked', id);
  if (!active) await db.run('DELETE FROM sessions WHERE user_id=?', id);
  await audit(actor.username, active ? 'restore_admin' : 'remove_admin', target.username);
  return { ok: true };
}

export async function resetAdminPassword(id, actor) {
  const target = await db.get("SELECT * FROM users WHERE id=? AND role='admin'", id);
  if (!target) return { error: 'Admin not found.', status: 404 };
  if (Number(target.id) === Number(actor.id)) return { error: 'Use Change your password for your own account.', status: 409 };
  const password = randomBytes(12).toString('base64url');
  const hash = await hashSecret(password);
  await db.run('UPDATE users SET secret_hash=? WHERE id=?', hash, id);
  await db.run('DELETE FROM sessions WHERE user_id=?', id);
  await audit(actor.username, 'reset_admin_password', target.username);
  return { username: target.username, displayName: target.display_name, accessCode: password };
}

export async function changeOwnPassword(user, current, next) {
  if (String(next || '').length < MIN_PASSWORD) return { error: `Use at least ${MIN_PASSWORD} characters for the new password.` };
  if (!(await verifySecret(String(current || ''), user.secret_hash))) return { error: 'Current password is not correct.' };
  const hash = await hashSecret(String(next));
  await db.run('UPDATE users SET secret_hash=? WHERE id=?', hash, user.id);
  await db.run('DELETE FROM sessions WHERE user_id=? AND token_hash<>?', user.id, user.token_hash);
  await audit(user.username, 'change_password');
  // The generated first password is no longer valid, so remove it from disk.
  if (!isHosted()) rmSync(BOOTSTRAP_FILE(), { force: true });
  return { ok: true };
}
