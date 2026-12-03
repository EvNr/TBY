// db.js: storage. Postgres when DATABASE_URL or POSTGRES_URL is set (Vercel), otherwise a local
// SQLite file through Node's built-in driver. All SQL here and in the other server files is written
// to run on both, and placeholders are always "?". Vercel functions share no memory or disk, so any
// state that must survive between requests lives in this database.

import { mkdirSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { attachDatabasePool } from '@vercel/functions';

const here = path.dirname(fileURLToPath(import.meta.url));
export const DATA_DIR = process.env.TBY_DATA_DIR || path.join(here, '..', 'data');
export const isHosted = () => Boolean(process.env.DATABASE_URL || process.env.POSTGRES_URL);
// Bump when the schema changes, so a hosted database re-runs the statements on its next cold start.
// They are all IF NOT EXISTS, so a new column on an existing table also needs an
// ALTER TABLE ... ADD COLUMN IF NOT EXISTS added to the list for Postgres.
const SCHEMA_VERSION = 7;

const toDollar = (sql) => {
  let n = 0;
  return sql.replace(/\?/g, () => `$${++n}`);
};

async function openSqlite() {
  // Vercel has no lasting disk and its app folder is read-only, so SQLite cannot work there.
  // vercel dev also sets VERCEL, but runs on a normal disk.
  if (process.env.VERCEL && process.env.VERCEL_ENV !== 'development') throw new Error('No database. Add Postgres under Storage in Vercel so DATABASE_URL is set, then redeploy.');
  const { DatabaseSync } = await import('node:sqlite');
  mkdirSync(DATA_DIR, { recursive: true });
  const conn = new DatabaseSync(path.join(DATA_DIR, 'simulator.db'));
  conn.exec('PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000;');
  return {
    kind: 'sqlite',
    all: async (sql, params) => conn.prepare(sql).all(...params),
    get: async (sql, params) => conn.prepare(sql).get(...params),
    run: async (sql, params) => ({ changes: Number(conn.prepare(sql).run(...params).changes) }),
    migrate: async (statements) => {
      for (const sql of statements) conn.exec(sql);
    },
    close: async () => conn.close(),
  };
}

async function openPostgres() {
  const { default: pg } = await import('pg');
  // COUNT and numeric results arrive as strings by default.
  pg.types.setTypeParser(20, Number);
  pg.types.setTypeParser(1700, Number);
  const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL || process.env.POSTGRES_URL, max: 3, idleTimeoutMillis: 10000, connectionTimeoutMillis: 5000, allowExitOnIdle: true });
  // Without a listener, a dropped idle connection would crash the whole instance.
  pool.on('error', (err) => console.error('[db] idle connection error:', err.message));
  // On Vercel, closes idle connections before the instance is suspended. Does nothing elsewhere.
  attachDatabasePool(pool);
  // 0 also when the app tables were dropped by hand, so they get recreated. Uses pg_tables, because
  // to_regclass remembers a missing table per connection and would miss one made while waiting for the lock.
  const schemaVersion = async (q) => {
    const { n } = (await q.query("SELECT count(*)::int AS n FROM pg_tables WHERE schemaname = current_schema() AND tablename IN ('schema_version', 'audit_log')")).rows[0];
    if (n < 2) return 0;
    return (await q.query('SELECT MAX(v) AS v FROM schema_version')).rows[0].v ?? 0;
  };
  return {
    kind: 'postgres',
    all: async (sql, params) => (await pool.query(toDollar(sql), params)).rows,
    get: async (sql, params) => (await pool.query(toDollar(sql), params)).rows[0],
    run: async (sql, params) => ({ changes: (await pool.query(toDollar(sql), params)).rowCount ?? 0 }),
    // Skip all this when the schema is current, because it takes locks on every cold start. The advisory
    // lock stops two instances creating the tables at once, which Postgres can reject.
    migrate: async (statements) => {
      if ((await schemaVersion(pool)) >= SCHEMA_VERSION) return;
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        await client.query('SELECT pg_advisory_xact_lock(727401)');
        // Another instance may have finished while this one waited for the lock.
        if ((await schemaVersion(client)) >= SCHEMA_VERSION) {
          await client.query('COMMIT');
          return;
        }
        for (const sql of statements) await client.query(sql);
        await client.query('CREATE TABLE IF NOT EXISTS schema_version (v INTEGER NOT NULL)');
        await client.query('INSERT INTO schema_version (v) VALUES ($1)', [SCHEMA_VERSION]);
        await client.query('COMMIT');
      } catch (err) {
        await client.query('ROLLBACK').catch(() => {});
        throw err;
      } finally {
        client.release();
      }
    },
    close: () => pool.end(),
  };
}

// In-memory Postgres, so the tests can prove the SQL works there without a server.
async function openPglite() {
  const { PGlite, types } = await import('@electric-sql/pglite');
  const conn = new PGlite({ parsers: { [types.INT8]: Number, [types.NUMERIC]: Number } });
  return {
    kind: 'postgres',
    all: async (sql, params) => (await conn.query(toDollar(sql), params)).rows,
    get: async (sql, params) => (await conn.query(toDollar(sql), params)).rows[0],
    run: async (sql, params) => ({ changes: (await conn.query(toDollar(sql), params)).affectedRows ?? 0 }),
    migrate: async (statements) => {
      for (const sql of statements) await conn.query(sql);
    },
    close: () => conn.close(),
  };
}

const TABLES = (idColumn, realType) => [
  `CREATE TABLE IF NOT EXISTS users (
    id ${idColumn},
    username TEXT NOT NULL UNIQUE,
    display_name TEXT NOT NULL,
    role TEXT NOT NULL CHECK (role IN ('admin','trainee')),
    secret_hash TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','revoked')),
    cohort TEXT NOT NULL DEFAULT '',
    ticket_quota INTEGER,
    arrival_claim TEXT,
    assessment_id BIGINT,
    assessment_started_at TEXT,
    assessment_ends_at TEXT,
    kb_asks INTEGER NOT NULL DEFAULT 0,
    ticket_lang TEXT NOT NULL DEFAULT 'mixed',
    region TEXT NOT NULL DEFAULT 'SA',
    created_at TEXT NOT NULL,
    last_active_at TEXT
  )`,
  `CREATE TABLE IF NOT EXISTS sessions (
    token_hash TEXT PRIMARY KEY,
    user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at TEXT NOT NULL,
    expires_at TEXT NOT NULL,
    active_ticket_id BIGINT
  )`,
  `CREATE TABLE IF NOT EXISTS login_attempts (
    key TEXT PRIMARY KEY,
    count INTEGER NOT NULL,
    locked_until TEXT,
    updated_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS tickets (
    id ${idColumn},
    ref TEXT,
    user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    scenario_id TEXT NOT NULL,
    lang TEXT NOT NULL,
    mood TEXT NOT NULL,
    customer_name TEXT NOT NULL,
    stage TEXT NOT NULL DEFAULT 'OP',
    status TEXT NOT NULL DEFAULT 'open',
    ctx_json TEXT NOT NULL,
    account_json TEXT NOT NULL,
    conversation_json TEXT NOT NULL,
    activity_json TEXT NOT NULL DEFAULT '[]',
    evaluation_json TEXT,
    score INTEGER,
    customer_typing INTEGER NOT NULL DEFAULT 0,
    nudges INTEGER NOT NULL DEFAULT 0,
    version INTEGER NOT NULL DEFAULT 0,
    practice INTEGER NOT NULL DEFAULT 0,
    opened_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    finished_at TEXT
  )`,
  'CREATE INDEX IF NOT EXISTS idx_tickets_user ON tickets(user_id, status)',
  `CREATE TABLE IF NOT EXISTS ai_usage (
    day TEXT NOT NULL,
    model TEXT NOT NULL,
    purpose TEXT NOT NULL,
    calls INTEGER NOT NULL DEFAULT 0,
    input_tokens BIGINT NOT NULL DEFAULT 0,
    output_tokens BIGINT NOT NULL DEFAULT 0,
    cost_usd ${realType} NOT NULL DEFAULT 0,
    PRIMARY KEY (day, model, purpose)
  )`,
  // Comments an admin pins to a ticket while reviewing it. message_id is empty for a general comment.
  // Admins only. shared is unused, kept so existing databases need no change.
  `CREATE TABLE IF NOT EXISTS review_comments (
    id ${idColumn},
    ticket_id BIGINT NOT NULL REFERENCES tickets(id) ON DELETE CASCADE,
    message_id TEXT NOT NULL DEFAULT '',
    author TEXT NOT NULL,
    text TEXT NOT NULL,
    shared INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL
  )`,
  'CREATE INDEX IF NOT EXISTS idx_review_comments_ticket ON review_comments(ticket_id)',
  // An admin's own assessment of a graded ticket, on the same quality form, to compare with the AI grade.
  `CREATE TABLE IF NOT EXISTS manual_assessments (
    ticket_id BIGINT PRIMARY KEY REFERENCES tickets(id) ON DELETE CASCADE,
    score INTEGER NOT NULL,
    verdicts_json TEXT NOT NULL,
    note TEXT NOT NULL DEFAULT '',
    author TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`,
  // How often each trainee has been shown the guided tour of a page, and in which session last.
  `CREATE TABLE IF NOT EXISTS tours (
    user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    page TEXT NOT NULL,
    views INTEGER NOT NULL DEFAULT 0,
    last_session TEXT NOT NULL DEFAULT '',
    updated_at TEXT NOT NULL,
    PRIMARY KEY (user_id, page)
  )`,
  // A fixed set of tickets candidates are measured on. settings_json holds the tickets, time limit and tools.
  `CREATE TABLE IF NOT EXISTS assessments (
    id ${idColumn},
    name TEXT NOT NULL,
    settings_json TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS audit_log (
    id ${idColumn},
    ts TEXT NOT NULL,
    actor TEXT NOT NULL,
    action TEXT NOT NULL,
    target TEXT NOT NULL DEFAULT ''
  )`,
];

// Trainees who already had tickets before assessments existed count as started, so their work goes on.
const LEGACY_STARTED = `UPDATE users SET assessment_started_at=created_at WHERE role='trainee' AND assessment_started_at IS NULL
  AND EXISTS (SELECT 1 FROM tickets t WHERE t.user_id=users.id AND t.practice=0)`;

// A local database made by an earlier version of the app lacks these columns.
async function upgradeOldSqlite(d) {
  const columns = (await d.all('PRAGMA table_info(tickets)', [])).map((c) => c.name);
  if (!columns.includes('version')) await d.run('ALTER TABLE tickets ADD COLUMN version INTEGER NOT NULL DEFAULT 0', []);
  if (!columns.includes('score')) {
    await d.run('ALTER TABLE tickets ADD COLUMN score INTEGER', []);
    await d.run("UPDATE tickets SET score=json_extract(evaluation_json,'$.score') WHERE evaluation_json IS NOT NULL", []);
  }
  if (!columns.includes('ref')) await d.run('ALTER TABLE tickets ADD COLUMN ref TEXT', []);
  const userColumns = (await d.all('PRAGMA table_info(users)', [])).map((c) => c.name);
  if (!userColumns.includes('ticket_quota')) await d.run('ALTER TABLE users ADD COLUMN ticket_quota INTEGER', []);
  if (!userColumns.includes('arrival_claim')) await d.run('ALTER TABLE users ADD COLUMN arrival_claim TEXT', []);
  if (!userColumns.includes('assessment_id')) await d.run('ALTER TABLE users ADD COLUMN assessment_id BIGINT', []);
  const addStarted = !userColumns.includes('assessment_started_at');
  if (addStarted) await d.run('ALTER TABLE users ADD COLUMN assessment_started_at TEXT', []);
  if (!userColumns.includes('assessment_ends_at')) await d.run('ALTER TABLE users ADD COLUMN assessment_ends_at TEXT', []);
  if (!userColumns.includes('kb_asks')) await d.run('ALTER TABLE users ADD COLUMN kb_asks INTEGER NOT NULL DEFAULT 0', []);
  if (!userColumns.includes('ticket_lang')) await d.run("ALTER TABLE users ADD COLUMN ticket_lang TEXT NOT NULL DEFAULT 'mixed'", []);
  if (!userColumns.includes('region')) await d.run("ALTER TABLE users ADD COLUMN region TEXT NOT NULL DEFAULT 'SA'", []);
  if (!columns.includes('practice')) await d.run('ALTER TABLE tickets ADD COLUMN practice INTEGER NOT NULL DEFAULT 0', []);
  if (addStarted) await d.run(LEGACY_STARTED, []);
  await d.run('CREATE UNIQUE INDEX IF NOT EXISTS idx_tickets_ref ON tickets(ref)', []);
}

// Every ticket has a unique id for links, like the real CRM. Tickets made before this get one now.
export async function backfillTicketRefs(d) {
  const missing = await d.all('SELECT id FROM tickets WHERE ref IS NULL', []);
  for (const r of missing) await d.run('UPDATE tickets SET ref=? WHERE id=? AND ref IS NULL', [randomUUID(), r.id]);
}

// Postgres only: SQLite cannot add a column with IF NOT EXISTS, so upgradeOldSqlite does it there.
const POSTGRES_UPGRADES = [
  'ALTER TABLE tickets ADD COLUMN IF NOT EXISTS ref TEXT',
  'CREATE UNIQUE INDEX IF NOT EXISTS idx_tickets_ref ON tickets(ref)',
  // How many tickets a trainee receives in total. Empty means no limit besides the daily one.
  'ALTER TABLE users ADD COLUMN IF NOT EXISTS ticket_quota INTEGER',
  // Until when the next ticket arrival is claimed, so two polls never both deliver one.
  'ALTER TABLE users ADD COLUMN IF NOT EXISTS arrival_claim TEXT',
  // The assessment a candidate takes, and when they started it and when its time runs out.
  'ALTER TABLE users ADD COLUMN IF NOT EXISTS assessment_id BIGINT',
  'ALTER TABLE users ADD COLUMN IF NOT EXISTS assessment_started_at TEXT',
  'ALTER TABLE users ADD COLUMN IF NOT EXISTS assessment_ends_at TEXT',
  // Questions a candidate asked the Knowledge Hub assistant during their assessment.
  'ALTER TABLE users ADD COLUMN IF NOT EXISTS kb_asks INTEGER NOT NULL DEFAULT 0',
  // Which language a candidate's tickets are in: en, ar, or mixed.
  "ALTER TABLE users ADD COLUMN IF NOT EXISTS ticket_lang TEXT NOT NULL DEFAULT 'mixed'",
  // The market a candidate is trained for: SA or GENERAL (see content/regions.js). Existing candidates are Saudi.
  "ALTER TABLE users ADD COLUMN IF NOT EXISTS region TEXT NOT NULL DEFAULT 'SA'",
  // A practice ticket: untimed and never graded, for exploring the CRM before the assessment.
  'ALTER TABLE tickets ADD COLUMN IF NOT EXISTS practice INTEGER NOT NULL DEFAULT 0',
  LEGACY_STARTED,
];

// Every statement a Postgres database runs, in order. Exported for the migration test.
export const postgresStatements = () => [...TABLES('BIGSERIAL PRIMARY KEY', 'DOUBLE PRECISION'), ...POSTGRES_UPGRADES];

let driverPromise = null;
function driver() {
  if (!driverPromise) {
    driverPromise = (async () => {
      const d = process.env.TBY_TEST_DB === 'pglite' ? await openPglite() : isHosted() ? await openPostgres() : await openSqlite();
      const tables = d.kind === 'sqlite' ? TABLES('INTEGER PRIMARY KEY AUTOINCREMENT', 'REAL') : postgresStatements();
      try {
        await d.migrate(tables);
        if (d.kind === 'sqlite') await upgradeOldSqlite(d);
        await backfillTicketRefs(d);
      } catch (err) {
        // The next request opens a fresh connection, so do not leave this one behind.
        await d.close().catch(() => {});
        throw err;
      }
      return d;
    })();
    // Let the next request retry if the database was briefly unreachable.
    driverPromise.catch(() => {
      driverPromise = null;
    });
  }
  return driverPromise;
}

export const db = {
  all: async (sql, ...params) => (await driver()).all(sql, params),
  get: async (sql, ...params) => (await driver()).get(sql, params),
  run: async (sql, ...params) => (await driver()).run(sql, params),
};

export async function closeDb() {
  if (driverPromise) await (await driverPromise).close();
  driverPromise = null;
}

export const nowIso = () => new Date().toISOString();

export async function audit(actor, action, target = '') {
  await db.run('INSERT INTO audit_log (ts, actor, action, target) VALUES (?,?,?,?)', nowIso(), actor, action, target);
}
