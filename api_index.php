<?php
/**
 * Tabby CX Training Platform — API Backend
 * Endpoint: /api/index.php
 */

// LiteSpeed manages its own output buffer — do NOT call ob_start() here.
// display_errors off — all errors go to server log only.
ini_set('display_errors', 0);
ini_set('display_startup_errors', 0);
error_reporting(E_ALL);
ini_set('log_errors', 1);

header('Content-Type: application/json; charset=utf-8');
header('X-Content-Type-Options: nosniff');
header('X-Frame-Options: DENY');

function debugEnabled(): bool {
    $raw = $_ENV['APP_DEBUG'] ?? '';
    if ($raw === '') $raw = getenv('APP_DEBUG') ?: '';
    if ($raw === '') $raw = $_SERVER['APP_DEBUG'] ?? '';
    return filter_var($raw, FILTER_VALIDATE_BOOLEAN);
}

// Last-resort: uncaught exceptions → valid JSON error
set_exception_handler(function(Throwable $e) {
    $msg = $e->getMessage() . ' in ' . basename($e->getFile()) . ':' . $e->getLine();
    error_log('[TABBY] Uncaught exception: ' . $msg);
    echo json_encode(['ok' => false, 'error' => debugEnabled() ? 'Server error: ' . $msg : 'Server error. Please try again.']);
    exit;
});

// Last-resort: fatal PHP errors → valid JSON error
register_shutdown_function(function() {
    $err = error_get_last();
    if ($err && in_array($err['type'], [E_ERROR, E_PARSE, E_CORE_ERROR, E_COMPILE_ERROR], true)) {
        $msg = $err['message'] . ' in ' . basename($err['file']) . ':' . $err['line'];
        error_log('[TABBY] Fatal error: ' . $msg);
        echo json_encode(['ok' => false, 'error' => debugEnabled() ? 'Fatal error: ' . $msg : 'Server error. Please try again.']);
    }
});


// ---------------------------------------------------------------------------
// 1. ENV LOADER
// ---------------------------------------------------------------------------

function projectRoot(): string {
    return basename(__DIR__) === 'api' ? dirname(__DIR__) : __DIR__;
}

function requestBaseUrl(): string {
    $proto = (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off') ? 'https' : 'http';
    $host  = $_SERVER['HTTP_HOST'] ?? 'localhost';
    if (!preg_match('/^[A-Za-z0-9.-]+(?::[0-9]{1,5})?$/', $host)) {
        $host = 'localhost';
    }
    return $proto . '://' . $host;
}

function loadEnv(): void {
    static $loaded = false;
    if ($loaded) return;
    $loaded = true;

    // Check one level up first (shared .env at project root), then local
    foreach (array_unique([projectRoot() . '/.env', dirname(__DIR__) . '/.env', __DIR__ . '/.env']) as $path) {
        if (!file_exists($path)) continue;
        foreach (file($path, FILE_IGNORE_NEW_LINES | FILE_SKIP_EMPTY_LINES) as $line) {
            $line = trim($line);
            if (!$line || $line[0] === '#' || strpos($line, '=') === false) continue;
            [$k, $v] = explode('=', $line, 2);
            $k = trim($k);
            $v = trim($v, " \t\n\r");
            // Strip surrounding quotes if any
            if (strlen($v) >= 2) {
                $q = $v[0];
                if (($q === '"' || $q === "'") && $v[-1] === $q) {
                    $v = substr($v, 1, -1);
                }
            }
            // .env always wins — overrides any server-level env var
            $_ENV[$k] = $_SERVER[$k] = $v;
            putenv("$k=$v");
        }
        break; // stop at first file found
    }
}

loadEnv();

function env(string $key, string $default = ''): string {
    if (array_key_exists($key, $_ENV)) return (string)$_ENV[$key];
    $value = getenv($key);
    if ($value !== false) return (string)$value;
    if (array_key_exists($key, $_SERVER)) return (string)$_SERVER[$key];
    return $default;
}

// ---------------------------------------------------------------------------
// 2. SESSION SETUP
// ---------------------------------------------------------------------------

ini_set('session.cookie_samesite',  'Lax');
ini_set('session.use_strict_mode',  '1');
ini_set('session.use_only_cookies', '1');
ini_set('session.cookie_httponly',  '1');
ini_set('session.gc_maxlifetime',   '28800'); // 8-hour idle timeout

session_name('TABBY_TRAINING');
session_set_cookie_params([
    'lifetime' => 0,
    'path'     => '/',
    'httponly' => true,
    'samesite' => 'Lax',
]);
session_start();

// Issue a CSRF token on first visit (used for defence-in-depth)
if (empty($_SESSION['csrf'])) {
    $_SESSION['csrf'] = bin2hex(random_bytes(32));
}

// ---------------------------------------------------------------------------
// 3. REQUEST GATE
// ---------------------------------------------------------------------------

$action = $_GET['api'] ?? '';

// Actions the React bundle or browser may call via GET (read-only dashboard fetches)
$getReadOnlyActions  = ['test_ai', 'test_ollama', 'dashboard_bootstrap', 'trainer_data', 'manager_data', 'get_reset_requests', 'manager_users', 'get_online_trainees'];
$isDiagnostic        = in_array($action, ['test_ai', 'test_ollama'], true);
$isOAuthCallback     = ($action === 'google_callback' && $_SERVER['REQUEST_METHOD'] === 'GET');
$isGetReadOnly       = in_array($action, $getReadOnlyActions, true) && $_SERVER['REQUEST_METHOD'] === 'GET';

if (!$isDiagnostic && !$isOAuthCallback && !$isGetReadOnly && ($_SERVER['REQUEST_METHOD'] !== 'POST' || !$action)) {
    http_response_code(405);
    echo json_encode(['ok' => false, 'error' => 'Method not allowed']);
    exit;
}

$rawInput = file_get_contents('php://input');
$input = $rawInput === '' ? [] : json_decode($rawInput, true);
$inputJsonError = json_last_error();

// Send a JSON response and terminate.
// No ob_end_clean() — LiteSpeed manages its own buffer.
// No Content-Length — LiteSpeed calculates this itself.
function J(array $data): void {
    $json = json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    if ($json === false) {
        $json = json_encode(['ok' => false, 'error' => 'JSON encoding failed: ' . json_last_error_msg()]);
    }
    echo $json;
    exit;
}

if ($rawInput !== '' && ($inputJsonError !== JSON_ERROR_NONE || !is_array($input))) {
    http_response_code(400);
    J(['ok' => false, 'error' => 'Invalid JSON payload.']);
}

// ---------------------------------------------------------------------------
// 4. DATABASE
// ---------------------------------------------------------------------------

function getDB(): PDO {
    static $db;
    if ($db) return $db;

    $host = env('DB_HOST');
    $name = env('DB_NAME');
    $user = env('DB_USER');
    $pass = env('DB_PASS');

    if ($host && $name && $user) {
        try {
            $db = new PDO(
                "mysql:host=$host;dbname=$name;charset=utf8mb4",
                $user, $pass,
                [
                    PDO::ATTR_ERRMODE            => PDO::ERRMODE_EXCEPTION,
                    PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
                    PDO::ATTR_TIMEOUT            => 5,
                    PDO::ATTR_EMULATE_PREPARES   => false,
                ]
            );
            initMySQL($db);
            return $db;
        } catch (Exception $e) {
            error_log('[TABBY] MySQL connection failed, falling back to SQLite: ' . $e->getMessage());
        }
    }

    // SQLite fallback — great for dev/staging, not ideal for production with multiple workers
    $db = new PDO('sqlite:' . projectRoot() . '/.training.db', null, null, [
        PDO::ATTR_ERRMODE            => PDO::ERRMODE_EXCEPTION,
        PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
    ]);
    $db->exec('PRAGMA journal_mode=WAL;');
    $db->exec('PRAGMA foreign_keys=ON;');
    initSQLite($db);
    return $db;
}

function isMySQL(): bool {
    return getDB()->getAttribute(PDO::ATTR_DRIVER_NAME) === 'mysql';
}

function now(): string {
    return isMySQL() ? 'NOW()' : "datetime('now')";
}

function initMySQL(PDO $db): void {
    // Core tables — the IF NOT EXISTS guards make this safe to call on every boot
    $db->exec("CREATE TABLE IF NOT EXISTS users (
        id            INT AUTO_INCREMENT PRIMARY KEY,
        email         VARCHAR(255) UNIQUE NOT NULL,
        display_name  VARCHAR(255) DEFAULT '',
        is_admin      TINYINT DEFAULT 0,
        created_at    DATETIME DEFAULT CURRENT_TIMESTAMP,
        last_login    DATETIME,
        total_sessions INT DEFAULT 0
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;");

    $db->exec("CREATE TABLE IF NOT EXISTS otp_codes (
        id         INT AUTO_INCREMENT PRIMARY KEY,
        email      VARCHAR(255) NOT NULL,
        code       VARCHAR(10) NOT NULL,
        expires_at DATETIME NOT NULL,
        used       TINYINT DEFAULT 0,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    ) ENGINE=InnoDB;");

    $db->exec("CREATE TABLE IF NOT EXISTS otp_attempts (
        id           INT AUTO_INCREMENT PRIMARY KEY,
        ip           VARCHAR(45),
        email        VARCHAR(255),
        attempted_at DATETIME DEFAULT CURRENT_TIMESTAMP
    ) ENGINE=InnoDB;");

    $db->exec("CREATE TABLE IF NOT EXISTS sessions (
        id           INT AUTO_INCREMENT PRIMARY KEY,
        user_id      INT NOT NULL,
        trainee_id   INT DEFAULT NULL,
        started_at   DATETIME DEFAULT CURRENT_TIMESTAMP,
        completed_at DATETIME,
        tickets_done INT DEFAULT 0,
        overall_score DECIMAL(5,2),
        csat_rating  VARCHAR(20) DEFAULT NULL,
        status       VARCHAR(20) DEFAULT 'active'
    ) ENGINE=InnoDB;");

    // tickets only holds OPEN (in-progress) tickets.
    // When a ticket is evaluated and closed it moves to evaluations and is removed here.
    $db->exec("CREATE TABLE IF NOT EXISTS tickets (
        id            INT AUTO_INCREMENT PRIMARY KEY,
        session_id    INT NOT NULL,
        user_id       INT NOT NULL,
        ticket_index  INT DEFAULT 1,
        topic         TEXT,
        mood          VARCHAR(50),
        customer_name VARCHAR(255) DEFAULT 'العميل',
        conversation  LONGTEXT DEFAULT '[]',
        order_seed    TEXT,
        pending_reply_until DATETIME DEFAULT NULL,
        pending_reason VARCHAR(100) DEFAULT NULL,
        created_at    DATETIME DEFAULT CURRENT_TIMESTAMP,
        status        VARCHAR(20) DEFAULT 'open'
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;");

    // Permanent record of completed tickets — survives ticket deletion
    $db->exec("CREATE TABLE IF NOT EXISTS evaluations (
        id            INT AUTO_INCREMENT PRIMARY KEY,
        session_id    INT NOT NULL,
        user_id       INT NOT NULL,
        ticket_index  INT DEFAULT 1,
        topic         TEXT,
        mood          VARCHAR(50),
        customer_name VARCHAR(255),
        conversation  LONGTEXT,
        score         DECIMAL(5,2),
        csat          TINYINT DEFAULT NULL,
        controllable  TINYINT DEFAULT NULL,
        evaluation    LONGTEXT,
        closed_at     DATETIME DEFAULT CURRENT_TIMESTAMP
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;");

    // Batches & trainees for the trainer dashboard
    $db->exec("CREATE TABLE IF NOT EXISTS batches (
        id             INT AUTO_INCREMENT PRIMARY KEY,
        name           VARCHAR(255),
        created_by     INT,
        channel        VARCHAR(20) DEFAULT 'chat',
        topic          TEXT DEFAULT NULL,
        customer_mood  VARCHAR(50) DEFAULT NULL,
        max_tickets    INT DEFAULT 2,
        created_at     DATETIME DEFAULT CURRENT_TIMESTAMP
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;");

    $db->exec("CREATE TABLE IF NOT EXISTS trainees (
        id             INT AUTO_INCREMENT PRIMARY KEY,
        batch_id       INT NOT NULL,
        user_id        INT DEFAULT NULL,
        name           VARCHAR(255),
        email          VARCHAR(255),
        access_enabled TINYINT DEFAULT 1,
        channel        VARCHAR(20) DEFAULT NULL,
        customer_lang  VARCHAR(10) DEFAULT NULL,
        topic          TEXT DEFAULT NULL,
        customer_mood  VARCHAR(50) DEFAULT NULL,
        max_tickets    INT DEFAULT NULL
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;");

    $db->exec("CREATE TABLE IF NOT EXISTS batch_assignments (
        id         INT AUTO_INCREMENT PRIMARY KEY,
        batch_id   INT NOT NULL,
        trainer_id INT NOT NULL,
        UNIQUE KEY uq_ba (batch_id, trainer_id)
    ) ENGINE=InnoDB;");

    $db->exec("CREATE TABLE IF NOT EXISTS batch_email_log (
        id         INT AUTO_INCREMENT PRIMARY KEY,
        batch_id   INT DEFAULT NULL,
        trainee_id INT NOT NULL,
        sent_at    DATETIME DEFAULT CURRENT_TIMESTAMP,
        UNIQUE KEY uq_batch_email (batch_id, trainee_id)
    ) ENGINE=InnoDB;");

    // Safe ALTER TABLE calls for schema migrations — existing columns are silently ignored
    $migrations = [
        "ALTER TABLE tickets    ADD COLUMN order_seed TEXT",
        "ALTER TABLE tickets    ADD COLUMN pending_reply_until DATETIME DEFAULT NULL",
        "ALTER TABLE tickets    ADD COLUMN pending_reason VARCHAR(100) DEFAULT NULL",
        "ALTER TABLE tickets    ADD COLUMN csat TINYINT DEFAULT NULL",
        "ALTER TABLE sessions   ADD COLUMN trainee_id INT DEFAULT NULL",
        "ALTER TABLE sessions   ADD COLUMN csat_rating VARCHAR(20) DEFAULT NULL",
        "ALTER TABLE trainees   ADD COLUMN channel VARCHAR(20) DEFAULT NULL",
        "ALTER TABLE trainees   ADD COLUMN customer_lang VARCHAR(10) DEFAULT NULL",
        "ALTER TABLE trainees   ADD COLUMN topic TEXT",
        "ALTER TABLE trainees   ADD COLUMN customer_mood VARCHAR(50) DEFAULT NULL",
        "ALTER TABLE trainees   ADD COLUMN max_tickets INT DEFAULT NULL",
        "ALTER TABLE batches    ADD COLUMN max_tickets INT DEFAULT 2",
        "ALTER TABLE batches    ADD COLUMN topic TEXT",
        "ALTER TABLE batch_email_log ADD COLUMN batch_id INT DEFAULT NULL",
        "ALTER TABLE evaluations ADD COLUMN score DECIMAL(5,2) DEFAULT NULL",
        "ALTER TABLE evaluations ADD COLUMN csat TINYINT DEFAULT NULL",
        "ALTER TABLE evaluations ADD COLUMN controllable TINYINT DEFAULT NULL",
        "ALTER TABLE evaluations ADD COLUMN ticket_index INT DEFAULT 1",
        "ALTER TABLE evaluations ADD COLUMN user_id INT DEFAULT NULL",
        "ALTER TABLE evaluations ADD COLUMN topic TEXT",
        "ALTER TABLE evaluations ADD COLUMN mood VARCHAR(50) DEFAULT NULL",
        "ALTER TABLE evaluations ADD COLUMN customer_name VARCHAR(255) DEFAULT NULL",
        "ALTER TABLE evaluations ADD COLUMN conversation LONGTEXT",
        "ALTER TABLE evaluations ADD COLUMN evaluation LONGTEXT",
        "ALTER TABLE evaluations ADD COLUMN closed_at DATETIME NULL",
        "ALTER TABLE users      ADD COLUMN role VARCHAR(30) DEFAULT 'agent'",
        "ALTER TABLE batch_email_log ADD UNIQUE KEY uq_batch_email (batch_id, trainee_id)",
        "ALTER TABLE users ADD COLUMN last_active DATETIME DEFAULT NULL",
        // Trainee username/password auth (replaces email-based trainee login)
        "ALTER TABLE trainees ADD COLUMN username VARCHAR(100) DEFAULT NULL",
        "ALTER TABLE trainees ADD COLUMN password_hash VARCHAR(255) DEFAULT NULL",
        "ALTER TABLE trainees ADD COLUMN password_set TINYINT DEFAULT 0",
        "ALTER TABLE trainees ADD COLUMN reset_requested TINYINT DEFAULT 0",
        "ALTER TABLE trainees ADD COLUMN password_token VARCHAR(64) DEFAULT NULL",
    ];
    foreach ($migrations as $sql) {
        try { $db->exec($sql); } catch (Exception $e) { /* column already exists */ }
    }
    // Unique index on trainee usernames (safe to run repeatedly)
    try {
        $db->exec("CREATE UNIQUE INDEX IF NOT EXISTS idx_trainees_username ON trainees (username)");
    } catch (Exception $e) {
        try { $db->exec("ALTER TABLE trainees ADD UNIQUE KEY uq_trainee_username (username)"); } catch (Exception $ex) {}
    }
    try { $db->exec("UPDATE evaluations SET score=total_score WHERE score IS NULL AND total_score IS NOT NULL"); } catch (Exception $e) {}

    // Messages & replies tables
    $db->exec("CREATE TABLE IF NOT EXISTS messages (
        id              INT AUTO_INCREMENT PRIMARY KEY,
        from_email      VARCHAR(255) NOT NULL,
        from_name       VARCHAR(255) DEFAULT '',
        to_email        VARCHAR(255) DEFAULT NULL,
        body            TEXT NOT NULL,
        is_announcement TINYINT DEFAULT 0,
        created_at      DATETIME DEFAULT CURRENT_TIMESTAMP
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;");

    $db->exec("CREATE TABLE IF NOT EXISTS message_replies (
        id         INT AUTO_INCREMENT PRIMARY KEY,
        message_id INT NOT NULL,
        from_email VARCHAR(255) NOT NULL,
        from_name  VARCHAR(255) DEFAULT '',
        body       TEXT NOT NULL,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;");

    $db->exec("CREATE TABLE IF NOT EXISTS message_reads (
        id         INT AUTO_INCREMENT PRIMARY KEY,
        message_id INT NOT NULL,
        email      VARCHAR(255) NOT NULL,
        read_at    DATETIME DEFAULT CURRENT_TIMESTAMP,
        UNIQUE KEY uq_msg_read (message_id, email)
    ) ENGINE=InnoDB;");

    seedAdmins($db);
}

function initSQLite(PDO $db): void {
    $db->exec("CREATE TABLE IF NOT EXISTS users (
        id             INTEGER PRIMARY KEY AUTOINCREMENT,
        email          TEXT UNIQUE NOT NULL,
        display_name   TEXT DEFAULT '',
        is_admin       INTEGER DEFAULT 0,
        created_at     TEXT DEFAULT (datetime('now')),
        last_login     TEXT,
        total_sessions INTEGER DEFAULT 0);");

    $db->exec("CREATE TABLE IF NOT EXISTS otp_codes (
        id         INTEGER PRIMARY KEY AUTOINCREMENT,
        email      TEXT NOT NULL, code TEXT NOT NULL, expires_at TEXT NOT NULL,
        used       INTEGER DEFAULT 0, created_at TEXT DEFAULT (datetime('now')));");

    $db->exec("CREATE TABLE IF NOT EXISTS otp_attempts (
        id           INTEGER PRIMARY KEY AUTOINCREMENT,
        ip TEXT, email TEXT, attempted_at TEXT DEFAULT (datetime('now')));");

    $db->exec("CREATE TABLE IF NOT EXISTS sessions (
        id            INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id       INTEGER NOT NULL,
        trainee_id    INTEGER DEFAULT NULL,
        started_at    TEXT DEFAULT (datetime('now')),
        completed_at  TEXT,
        tickets_done  INTEGER DEFAULT 0,
        overall_score REAL,
        csat_rating   TEXT DEFAULT NULL,
        status        TEXT DEFAULT 'active');");

    $db->exec("CREATE TABLE IF NOT EXISTS tickets (
        id            INTEGER PRIMARY KEY AUTOINCREMENT,
        session_id    INTEGER NOT NULL,
        user_id       INTEGER NOT NULL,
        ticket_index  INTEGER DEFAULT 1,
        topic         TEXT, mood TEXT,
        customer_name TEXT DEFAULT 'العميل',
        conversation  TEXT DEFAULT '[]',
        order_seed    TEXT,
        pending_reply_until TEXT DEFAULT NULL,
        pending_reason TEXT DEFAULT NULL,
        created_at    TEXT DEFAULT (datetime('now')),
        status        TEXT DEFAULT 'open');");

    $db->exec("CREATE TABLE IF NOT EXISTS evaluations (
        id            INTEGER PRIMARY KEY AUTOINCREMENT,
        session_id    INTEGER NOT NULL,
        user_id       INTEGER NOT NULL,
        ticket_index  INTEGER DEFAULT 1,
        topic         TEXT, mood TEXT,
        customer_name TEXT,
        conversation  TEXT,
        score         REAL,
        csat          INTEGER DEFAULT NULL,
        controllable  INTEGER DEFAULT NULL,
        evaluation    TEXT,
        closed_at     TEXT DEFAULT (datetime('now')));");

    $db->exec("CREATE TABLE IF NOT EXISTS batches (
        id            INTEGER PRIMARY KEY AUTOINCREMENT,
        name          TEXT, created_by INTEGER,
        channel       TEXT DEFAULT 'chat',
        topic         TEXT DEFAULT NULL,
        customer_mood TEXT DEFAULT NULL,
        max_tickets   INTEGER DEFAULT 2,
        created_at    TEXT DEFAULT (datetime('now')));");

    $db->exec("CREATE TABLE IF NOT EXISTS trainees (
        id             INTEGER PRIMARY KEY AUTOINCREMENT,
        batch_id       INTEGER NOT NULL, user_id INTEGER DEFAULT NULL,
        name           TEXT, email TEXT,
        access_enabled INTEGER DEFAULT 1,
        channel        TEXT DEFAULT NULL,
        customer_lang  TEXT DEFAULT NULL,
        topic          TEXT DEFAULT NULL,
        customer_mood  TEXT DEFAULT NULL,
        max_tickets    INTEGER DEFAULT NULL);");

    $db->exec("CREATE TABLE IF NOT EXISTS batch_assignments (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        batch_id INTEGER NOT NULL, trainer_id INTEGER NOT NULL,
        UNIQUE(batch_id, trainer_id));");

    $db->exec("CREATE TABLE IF NOT EXISTS batch_email_log (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        batch_id INTEGER DEFAULT NULL,
        trainee_id INTEGER NOT NULL,
        sent_at TEXT DEFAULT (datetime('now')));");
    try {
        $db->exec("CREATE UNIQUE INDEX IF NOT EXISTS idx_batch_email_log_unique
            ON batch_email_log (batch_id, trainee_id);");
    } catch (Exception $e) { /* batch_id is added by the migration below on older installs */ }

    // SQLite ALTER TABLE migrations
    $migrations = [
        "ALTER TABLE tickets    ADD COLUMN order_seed TEXT",
        "ALTER TABLE tickets    ADD COLUMN pending_reply_until TEXT DEFAULT NULL",
        "ALTER TABLE tickets    ADD COLUMN pending_reason TEXT DEFAULT NULL",
        "ALTER TABLE tickets    ADD COLUMN csat INTEGER DEFAULT NULL",
        "ALTER TABLE sessions   ADD COLUMN trainee_id INTEGER DEFAULT NULL",
        "ALTER TABLE sessions   ADD COLUMN csat_rating TEXT DEFAULT NULL",
        "ALTER TABLE trainees   ADD COLUMN channel TEXT DEFAULT NULL",
        "ALTER TABLE trainees   ADD COLUMN customer_lang TEXT DEFAULT NULL",
        "ALTER TABLE trainees   ADD COLUMN topic TEXT DEFAULT NULL",
        "ALTER TABLE trainees   ADD COLUMN customer_mood TEXT DEFAULT NULL",
        "ALTER TABLE trainees   ADD COLUMN max_tickets INTEGER DEFAULT NULL",
        "ALTER TABLE batches    ADD COLUMN max_tickets INTEGER DEFAULT 2",
        "ALTER TABLE batches    ADD COLUMN topic TEXT DEFAULT NULL",
        "ALTER TABLE batch_email_log ADD COLUMN batch_id INTEGER DEFAULT NULL",
        "ALTER TABLE evaluations ADD COLUMN score REAL DEFAULT NULL",
        "ALTER TABLE evaluations ADD COLUMN csat INTEGER DEFAULT NULL",
        "ALTER TABLE evaluations ADD COLUMN controllable INTEGER DEFAULT NULL",
        "ALTER TABLE evaluations ADD COLUMN ticket_index INTEGER DEFAULT 1",
        "ALTER TABLE evaluations ADD COLUMN user_id INTEGER DEFAULT NULL",
        "ALTER TABLE evaluations ADD COLUMN topic TEXT DEFAULT NULL",
        "ALTER TABLE evaluations ADD COLUMN mood TEXT DEFAULT NULL",
        "ALTER TABLE evaluations ADD COLUMN customer_name TEXT DEFAULT NULL",
        "ALTER TABLE evaluations ADD COLUMN conversation TEXT DEFAULT NULL",
        "ALTER TABLE evaluations ADD COLUMN evaluation TEXT DEFAULT NULL",
        "ALTER TABLE evaluations ADD COLUMN closed_at TEXT DEFAULT NULL",
        "ALTER TABLE users      ADD COLUMN role TEXT DEFAULT 'agent'",
        "ALTER TABLE users      ADD COLUMN last_active TEXT DEFAULT NULL",
        // Trainee username/password auth
        "ALTER TABLE trainees ADD COLUMN username TEXT DEFAULT NULL",
        "ALTER TABLE trainees ADD COLUMN password_hash TEXT DEFAULT NULL",
        "ALTER TABLE trainees ADD COLUMN password_set INTEGER DEFAULT 0",
        "ALTER TABLE trainees ADD COLUMN reset_requested INTEGER DEFAULT 0",
        "ALTER TABLE trainees ADD COLUMN password_token TEXT DEFAULT NULL",
    ];
    foreach ($migrations as $sql) {
        try { $db->exec($sql); } catch (Exception $e) { /* already exists */ }
    }
    try { $db->exec("UPDATE evaluations SET score=total_score WHERE score IS NULL AND total_score IS NOT NULL"); } catch (Exception $e) {}
    try {
        $db->exec("CREATE UNIQUE INDEX IF NOT EXISTS idx_trainees_username ON trainees (username)");
    } catch (Exception $e) {}

    try {
        $db->exec("CREATE UNIQUE INDEX IF NOT EXISTS idx_batch_email_log_unique
            ON batch_email_log (batch_id, trainee_id);");
    } catch (Exception $e) { /* duplicate historical rows can be cleaned up later */ }

    $db->exec("CREATE TABLE IF NOT EXISTS messages (
        id              INTEGER PRIMARY KEY AUTOINCREMENT,
        from_email      TEXT NOT NULL,
        from_name       TEXT DEFAULT '',
        to_email        TEXT DEFAULT NULL,
        body            TEXT NOT NULL,
        is_announcement INTEGER DEFAULT 0,
        created_at      TEXT DEFAULT (datetime('now')));");

    $db->exec("CREATE TABLE IF NOT EXISTS message_replies (
        id         INTEGER PRIMARY KEY AUTOINCREMENT,
        message_id INTEGER NOT NULL,
        from_email TEXT NOT NULL,
        from_name  TEXT DEFAULT '',
        body       TEXT NOT NULL,
        created_at TEXT DEFAULT (datetime('now')));");

    $db->exec("CREATE TABLE IF NOT EXISTS message_reads (
        id         INTEGER PRIMARY KEY AUTOINCREMENT,
        message_id INTEGER NOT NULL,
        email      TEXT NOT NULL,
        read_at    TEXT DEFAULT (datetime('now')));");
    try {
        $db->exec("CREATE UNIQUE INDEX IF NOT EXISTS idx_msg_reads_unique ON message_reads (message_id, email);");
    } catch (Exception $e) {}

    seedAdmins($db);
}

function seedAdmins(PDO $db): void {
    $raw = env('ADMIN_EMAILS');
    if (!$raw) return;

    foreach (array_map('trim', explode(',', $raw)) as $email) {
        if (!filter_var($email, FILTER_VALIDATE_EMAIL)) continue;
        $name = ucfirst(explode('.', $email)[0]);
        try {
            if (isMySQL()) {
                $db->prepare(
                    "INSERT INTO users (email, display_name, is_admin) VALUES (?,?,1)
                     ON DUPLICATE KEY UPDATE is_admin=1, display_name=VALUES(display_name)"
                )->execute([$email, $name]);
            } else {
                $db->prepare("INSERT OR IGNORE INTO users (email,display_name,is_admin) VALUES (?,?,1)")
                   ->execute([$email, $name]);
                $db->prepare("UPDATE users SET is_admin=1 WHERE email=?")
                   ->execute([$email]);
            }
        } catch (Exception $e) { /* already seeded */ }
    }
}

// ---------------------------------------------------------------------------
// 5. UTILITY HELPERS
// ---------------------------------------------------------------------------

function getIP(): string {
    $candidates = [
        $_SERVER['HTTP_CF_CONNECTING_IP'] ?? '',
        $_SERVER['HTTP_X_FORWARDED_FOR'] ?? '',
        $_SERVER['REMOTE_ADDR'] ?? '',
    ];
    foreach ($candidates as $candidate) {
        $ip = trim(explode(',', $candidate)[0]);
        if (filter_var($ip, FILTER_VALIDATE_IP)) return $ip;
    }
    return '0.0.0.0';
}

function isEmailAllowed(string $email): bool {
    $email = strtolower(trim($email));
    return (substr($email, -9) === '@tabby.sa') || (substr($email, -9) === '@tabby.ai');
}

function generateOTP(): string {
    return str_pad((string)random_int(0, 999999), 6, '0', STR_PAD_LEFT);
}

function isOtpRateLimited(string $ip, string $email = ''): bool {
    $db  = getDB();
    $win = isMySQL()
        ? "attempted_at > DATE_SUB(NOW(), INTERVAL 10 MINUTE)"
        : "attempted_at > datetime('now','-10 minutes')";

    if ($email) {
        $s = $db->prepare("SELECT COUNT(*) FROM otp_attempts WHERE email=? AND $win");
        $s->execute([$email]);
        if ((int)$s->fetchColumn() >= 5) return true;
    }

    $s = $db->prepare("SELECT COUNT(*) FROM otp_attempts WHERE ip=? AND $win");
    $s->execute([$ip]);
    return (int)$s->fetchColumn() >= 20;
}

function sendOTP(string $email, string $code): bool {
    $host      = env('SMTP_HOST');
    $user      = env('SMTP_USER');
    $pass      = env('SMTP_PASS');
    $fromName  = env('SMTP_FROM_NAME', 'Tabby CX Training');
    $fromEmail = env('SMTP_FROM_EMAIL', $user);

    // Dev mode: log to error_log instead of sending
    if (!$host || !$user || !$pass) {
        error_log("[TABBY] OTP for $email: $code");
        return true;
    }

    $subject = 'Your Tabby CX Training Verification Code';
    $html    = "
<div style='font-family:Inter,sans-serif;max-width:480px;margin:auto;padding:40px 32px;
            background:#fff;border:1px solid #e5e7eb;border-radius:12px;'>
  <h2 style='font-size:20px;font-weight:600;color:#111827;margin:0 0 8px;'>Verification Code</h2>
  <p style='color:#6b7280;font-size:14px;margin:0 0 24px;'>
    Enter this code to sign in to Tabby CX Training.
  </p>
  <div style='background:#f9fafb;border:1px solid #e5e7eb;border-radius:8px;padding:20px;
              text-align:center;font-size:32px;font-weight:700;letter-spacing:8px;color:#111827;'>
    $code
  </div>
  <p style='color:#9ca3af;font-size:12px;margin:20px 0 0;'>
    Expires in 10 minutes. Do not share this code.
  </p>
</div>";

    $headers = implode("\r\n", [
        "From: $fromName <$fromEmail>",
        'MIME-Version: 1.0',
        'Content-Type: text/html; charset=UTF-8',
    ]);

    return (bool)@mail($email, $subject, $html, $headers, "-f$fromEmail");
}

function verifyOTPCode(string $email, string $code): bool {
    $db      = getDB();
    $nowCond = isMySQL() ? "expires_at > NOW()" : "expires_at > datetime('now')";
    $s       = $db->prepare(
        "SELECT id FROM otp_codes WHERE email=? AND code=? AND used=0 AND $nowCond
         ORDER BY id DESC LIMIT 1"
    );
    $s->execute([$email, trim($code)]);
    $row = $s->fetch();
    if (!$row) return false;
    $db->prepare("UPDATE otp_codes SET used=1 WHERE id=?")->execute([$row['id']]);
    return true;
}

function getOrCreateUser(string $email): array {
    $db    = getDB();
    $email = strtolower(trim($email));
    $s     = $db->prepare("SELECT * FROM users WHERE email=?");
    $s->execute([$email]);
    $user = $s->fetch();

    if (!$user) {
        $name = ucfirst(explode('.', explode('@', $email)[0])[0]);
        $db->prepare("INSERT INTO users (email, display_name) VALUES (?,?)")->execute([$email, $name]);
        $s->execute([$email]);
        $user = $s->fetch();
    }

    $nowFn = isMySQL() ? 'NOW()' : "datetime('now')";
    $db->prepare("UPDATE users SET last_login=$nowFn WHERE id=?")->execute([$user['id']]);
    return $user;
}

// Simple in-session rate limiter — keyed by action name
function rateLimit(string $key, int $max = 10, int $window = 60): bool {
    if (!isset($_SESSION['rl'])) $_SESSION['rl'] = [];
    $now = time();
    $_SESSION['rl'][$key] = array_values(
        array_filter(isset($_SESSION['rl'][$key]) ? $_SESSION['rl'][$key] : [], function($t) use ($now, $window){ return $t > $now - $window; })
    );
    if (count($_SESSION['rl'][$key]) >= $max) return true;
    $_SESSION['rl'][$key][] = $now;
    return false;
}

// Resolve max tickets allowed for a given user (per-trainee → batch → default)
function resolveMaxTickets(PDO $db, int $userId): int {
    try {
        $q = $db->prepare(
            "SELECT t.max_tickets AS t_mt, b.max_tickets AS b_mt
             FROM trainees t
             JOIN batches b ON b.id = t.batch_id
             WHERE t.user_id = ?
             LIMIT 1"
        );
        $q->execute([$userId]);
        $row = $q->fetch();
        if ($row) {
            if ($row['t_mt'] !== null && (int)$row['t_mt'] > 0) return max(1, min(4, (int)$row['t_mt']));
            if ($row['b_mt'] !== null && (int)$row['b_mt'] > 0) return max(1, min(4, (int)$row['b_mt']));
        }
    } catch (Exception $e) { /* trainee not in a batch — use default */ }
    return 1; // one ticket per session by default
}

// ---------------------------------------------------------------------------
// 6. AI LAYER
// ---------------------------------------------------------------------------

function geminiPayload(string $sys, array $msgs, int $tok, float $temp = 1.1): string {
    $contents = [];
    foreach ($msgs as $m) {
        $contents[] = [
            'role'  => $m['role'] === 'assistant' ? 'model' : 'user',
            'parts' => [['text' => $m['content']]],
        ];
    }
    return json_encode([
        'system_instruction' => ['parts' => [['text' => $sys]]],
        'contents'           => $contents,
        'generationConfig'   => [
            'maxOutputTokens' => $tok,
            'temperature'     => $temp,
            'thinkingConfig'  => ['thinkingBudget' => 0],
        ],
    ]);
}

function tryGeminiKey(string $key, string $payload, int $timeout = 45): ?string {
    $models = ['gemini-2.5-flash', 'gemini-2.0-flash', 'gemini-2.5-pro'];
    foreach ($models as $model) {
        $url = "https://generativelanguage.googleapis.com/v1beta/models/{$model}:generateContent?key={$key}";
        $ch  = curl_init($url);
        curl_setopt_array($ch, [
            CURLOPT_RETURNTRANSFER => true,
            CURLOPT_POST           => true,
            CURLOPT_POSTFIELDS     => $payload,
            CURLOPT_TIMEOUT        => $timeout,
            CURLOPT_HTTPHEADER     => ['Content-Type: application/json'],
        ]);
        $raw  = curl_exec($ch);
        $cerr = curl_error($ch);
        curl_close($ch);

        if ($cerr) { error_log("[TABBY] Gemini $model curl: $cerr"); continue; }

        $d    = json_decode($raw, true) ?? [];
        $code = (int)($d['error']['code'] ?? 0);

        if (in_array($code, [429, 503], true)) {
            error_log("[TABBY] Gemini $model rate-limited ($code) — trying next model");
            continue;
        }
        if ($code) {
            error_log("[TABBY] Gemini $model error $code: " . ($d['error']['message'] ?? ''));
            continue;
        }

        foreach ($d['candidates'][0]['content']['parts'] ?? [] as $part) {
            if (isset($part['text']) && empty($part['thought'])) return trim($part['text']);
        }
    }
    return null;
}

function tryAllGeminiKeys(string $payload, int $timeout = 45): ?string {
    $keys = array_filter([
        env('GEMINI_API_KEY'),
        env('GEMINI_API_KEY_2'),
        env('GEMINI_API_KEY_3'),
    ]);
    foreach ($keys as $i => $key) {
        $text = tryGeminiKey($key, $payload, $timeout);
        if ($text !== null) return $text;
        error_log('[TABBY] Gemini key ' . ($i + 1) . ' exhausted');
    }
    return null;
}

// Customer simulation — Gemini primary, Claude Haiku fallback
function callCustomerAI(string $sys, array $msgs, int $maxTok = 400): array {
    $payload = geminiPayload($sys, $msgs, $maxTok, 1.1);
    $text    = tryAllGeminiKeys($payload, 45);
    if ($text !== null) return ['text' => $text];

    $key = env('ANTHROPIC_API_KEY');
    if ($key) {
        $body = json_encode([
            'model'     => 'claude-haiku-4-5-20251001',
            'max_tokens' => $maxTok,
            'system'    => $sys,
            'messages'  => $msgs,
        ]);
        $ch = curl_init('https://api.anthropic.com/v1/messages');
        curl_setopt_array($ch, [
            CURLOPT_RETURNTRANSFER => true,
            CURLOPT_POST           => true,
            CURLOPT_POSTFIELDS     => $body,
            CURLOPT_TIMEOUT        => 45,
            CURLOPT_HTTPHEADER     => [
                'Content-Type: application/json',
                "x-api-key: $key",
                'anthropic-version: 2023-06-01',
            ],
        ]);
        $raw = curl_exec($ch);
        curl_close($ch);
        $d = json_decode($raw, true) ?? [];
        if (!empty($d['content'][0]['text'])) return ['text' => $d['content'][0]['text']];
        error_log('[TABBY] Claude Haiku fallback failed: ' . substr($raw ?? '', 0, 200));
    }

    return ['error' => 'All AI providers unavailable. Please try again in a moment.'];
}

// Evaluation — Claude Sonnet primary, Gemini fallback
function callEvalAI(string $sys, array $msgs, int $maxTok = 4000): array {
    $key = env('ANTHROPIC_API_KEY');
    if ($key) {
        $body = json_encode([
            'model'      => 'claude-sonnet-4-20250514',
            'max_tokens' => $maxTok,
            'system'     => $sys,
            'messages'   => $msgs,
        ]);
        $ch = curl_init('https://api.anthropic.com/v1/messages');
        curl_setopt_array($ch, [
            CURLOPT_RETURNTRANSFER => true,
            CURLOPT_POST           => true,
            CURLOPT_POSTFIELDS     => $body,
            CURLOPT_TIMEOUT        => 120,
            CURLOPT_HTTPHEADER     => [
                'Content-Type: application/json',
                "x-api-key: $key",
                'anthropic-version: 2023-06-01',
            ],
        ]);
        $raw = curl_exec($ch);
        curl_close($ch);
        $d = json_decode($raw, true) ?? [];
        if (!empty($d['content'][0]['text'])) return ['text' => $d['content'][0]['text']];
        error_log('[TABBY] Claude Sonnet eval failed: ' . substr($raw ?? '', 0, 200));
    }

    $payload = geminiPayload($sys, $msgs, $maxTok, 0.3);
    $text    = tryAllGeminiKeys($payload, 120);
    if ($text !== null) return ['text' => $text];

    return ['error' => 'Evaluation AI unavailable. Please try again.'];
}

// ---------------------------------------------------------------------------
// 7. EVALUATION PROMPT
// ---------------------------------------------------------------------------

function getEvalSysPrompt(string $topic, string $mood): string {
    $header = "CONVERSATION TOPIC: $topic | CUSTOMER MOOD: $mood\n\n";
    return $header . getRealScenarioGuidance() . "\n\n" . <<<'EVALSYS'
You are a senior certified Tabby KSA Quality Analyst. Evaluate ONLY what is explicitly written in the conversation. NEVER assume, invent, or infer anything not present in the text.

==== ANTI-HALLUCINATION RULES ====
RULE 1: Every YES or NO verdict must cite a DIRECT QUOTE or precise reference from the agent messages.
RULE 2: If something is absent, mark NO — do not assume it happened.
RULE 3: Only AGENT messages count for scoring. Never penalize the agent for information, currency, email, phone, order IDs, or wording provided by the customer.
RULE 4: Benefit of doubt only when evidence is genuinely ambiguous — not when evidence is missing.
RULE 5: Comment fields must contain specific evidence. Never write vague comments.
RULE 6: AUTOMATIC CE1 — if agent sent ONLY ..., ., a single letter, random characters, or any reply under 5 characters that is not a real word, set critical_error_triggered:true immediately.

RULE 7: Missing welcome elements are NOT CE1. They are only Welcome & Closure = NO unless the agent truly refused to help or sent a non-response.
RULE 8: CE3 requires the AGENT to disclose private information to a third party. If the customer typed their own email/phone/order number, that is NOT an agent privacy violation. Repeating a customer-provided email back in the same customer chat is coaching at most, not CE3.
RULE 9: Saudi/KSA training uses SAR only. If a customer says AED or another currency, treat it as customer-side simulator noise and never penalize the agent for it.
RULE 10: Arabic phrases such as "إن شاء الله", "ان شاء الله", "أتفهم استياءك", and "أفهم استياءك" are acceptable when used naturally. Do NOT mark CE5 or banned words for them unless used as a fake guarantee, repeated manipulation, or moral/religious pressure.

==== READ THE FULL CONVERSATION BEFORE SCORING ====

==== OFFICIAL TABBY QA EVALUATION FORM ====

[1] WELCOME AND CLOSURE — Weight: 10 — YES/NO
WELCOME — agent first message must contain ALL of:
  (a) Greeting
  (b) Agent states their OWN name
  (c) Addresses customer BY NAME or explicitly asks for it
  (d) Mentions Tabby by name
Mark NO if ANY of (a)(b)(c)(d) is missing.
EXCEPTION: Reassigned ticket — acknowledge handover, no re-welcome needed.
EXCEPTION: Reopened ticket — must welcome again.
CLOSURE — invite customer to contact again. Mark NO if absent or ticket closed prematurely.

[2] TIMELY REPLIES — Weight: 5 — YES/NO
Simulation — timestamps cannot be measured. Default YES.
Mark NO ONLY if explicit delay evidence: customer complained about wait, multiple impatience messages before first reply.

[3] CLARITY — Weight: 10 — YES/NO
Mark NO if: 3+ typos, 1 meaning-changing typo, jargon used (Credit score, Acceptance rate, Credit limit, Purchasing profile, AI, BNPL, PIF, SLA, RRN, ARN, HelpDesk, JIRA), disorganized structure.
Mark YES if clear, well-structured, jargon-free.

[4] SOFT SKILLS — Weight: 15 — YES/NO
BANNED (automatic NO): Habibi, Love, Dear (chat), Buddy, Sweetheart, Not in our hands, Oh my God, Thank God, Your money is safe, Everything will be fine, Unfortunately, للأسف, Never, Impossible, مستحيل, I cannot, Not our responsibility, That is your fault, على راسي, عيوني, حبيبي, أمرني, يا خويا, ما باليد حيلة, والله, أموالك آمنة, صدقني.
TONE: Speaks like a friend not a robot. Uses we not I.
EMPATHY: Acknowledges emotions. Does not sound disengaged.
PERSONALIZATION: Tailors reply to THIS customer. No blind templates.
DE-ESCALATION: Validates dissatisfaction. Truth in positive way.

[5] UNDERSTANDING THE ISSUE — Weight: 15 — YES/NO
Mark YES only if: restates customer request (RECOGNITION), asks clarifying questions when needed (QUESTIONING), shows investigation of profile and tools (INVESTIGATION).
Mark NO if jumped to solution without confirming understanding.

[6] RESOLUTION — Weight: 25 — YES/NO
Mark YES only if: correct solution per Tabby guidelines, no false promises, correct timelines, all issues addressed, issue resolved before closing.
Mark NO if solution wrong, missing, irrelevant, or contains false promises affecting customer.

[7] PROMOTING SELF-SERVICES — Weight: 10 — YES/NO/NA
NA: account blocked, identity verification, SIMAH, refund investigations, double charge, technical errors, complex disputes, Pay Next Month billing.
YES: topic had self-service option AND agent mentioned it.
NO: topic clearly had self-service option AND agent completely ignored it.
WHEN IN DOUBT use NA.

[8] FOLLOWING INTERNAL PROCESSES — Weight: 10 — YES/NO/NA
Simulation default: NA unless agent explicitly violated a process.
Mark NO if: wrong escalation path, skipped required escalation, shared confidential info.

==== CRITICAL ERRORS — ANY SINGLE CE = FINAL SCORE 0 ====

CE1: Agent aggressive, sarcastic at customer expense, refused to help, avoided helping, hung up without resolving, refused to escalate. ALSO CE1: sent non-response (dots, single letter, random chars, under 5 chars not a real word).
CE2: Factually incorrect information affecting customer. Irrelevant solution. Fake promises to avoid arguments affecting customer.
CE3: Shared personal or order info with third party. Phone must be masked. Email must be masked. NOTE: Order or Payment ID from merchant dashboard is ALLOWED.
CE4: Blamed colleagues, departments, merchants, Tabby policies, financial institutions. Out of scope when it IS in scope = CE4.
CE5: Imposed religious beliefs, used God name unnecessarily, moral manipulation.

==== SCORE CALCULATION ====
YES = full weight. NO = 0. NA = full weight.
Sum all 8 = score out of 100.
ANY CE = score 0.
95-100 Excellent. 85-94 Good. 70-84 Needs Improvement. 0-69 Unsatisfactory.

==== OUTPUT — RAW JSON ONLY ====
No markdown. No backticks. No text before or after the JSON.
Comment fields: specific evidence with direct quotes.
overall_feedback: 2-3 sentences specific actionable coaching.
weak_points and strong_points: actual things agent said or failed to say.

EXAMPLE CE:
{"score":0,"grade":"Unsatisfactory","critical_error_triggered":true,"critical_error_detail":"Agent sent ... as only response — CE1 refusal to help.","ce_name":"CE1 — Refusal to Help","breakdown":{"welcome_closure":{"verdict":"N/A","weight":10,"comment":"CE1 triggered."},"timely_replies":{"verdict":"N/A","weight":5,"comment":"CE1 triggered."},"clarity":{"verdict":"N/A","weight":10,"comment":"CE1 triggered."},"soft_skills":{"verdict":"N/A","weight":15,"comment":"CE1 triggered."},"understanding":{"verdict":"N/A","weight":15,"comment":"CE1 triggered."},"resolution":{"verdict":"N/A","weight":25,"comment":"CE1 triggered."},"promoting":{"verdict":"N/A","weight":10,"comment":"CE1 triggered."},"processes":{"verdict":"N/A","weight":10,"comment":"CE1 triggered."}},"banned_words_found":[],"weak_points":["Sent ... instead of helping"],"strong_points":[],"overall_feedback":"CE1 triggered. Agent sent a non-response resulting in automatic score of 0."}

CRITICAL RULE: CE detected means critical_error_triggered true + ce_name + ce_detail + ALL verdicts NA + score 0.
NEVER set score 0 with critical_error_triggered false.

Now produce your JSON evaluation:
EVALSYS;
}

function getRealScenarioGuidance(): string {
    return <<<'GUIDE'
==== REAL CHAT SCENARIO ANCHORS FROM HELP FOLDER ====
Use these as grounding, not as extra facts about the current customer:
- Paid but still receiving collection/legal warning: agent should verify payment status, reassure only when the account is actually clear, request screenshot if needed, and escalate technical review if warning persists after payment.
- SIMAH/credit report: Tabby reports automatically, typical update is within 4 business days after full payment. Agents cannot manually expedite SIMAH or issue fake clearance promises. If the timeline passed and SIMAH still shows wrong status, request a current SIMAH report and escalate.
- Account blocked / cannot purchase: explain automated purchase review clearly, avoid guaranteed limits, avoid saying agents can manually approve, and acknowledge confusion if previous dates were different.
- Bank transfer / wallet credited but purchase not updating: treat as a reconciliation/technical issue and escalate when wallet/payment status does not match purchase status.
- Nafath/Iqama: Saudi ID updates sync automatically through Nafath/Civil Affairs. There is no manual in-app Nafath button. If the account data is still mismatched after the normal sync window, clarify the exact mismatch and escalate.
- KSA simulations must use SAR / Saudi riyal only, never AED.
GUIDE;
}

function evalWeights(): array {
    return [
        'welcome_closure'=>10,'timely_replies'=>5,'clarity'=>10,
        'soft_skills'=>15,'understanding'=>15,'resolution'=>25,
        'promoting'=>10,'processes'=>10,
    ];
}

function evalRoleMessages(array $conv, string $role): array {
    return array_values(array_filter($conv, function($msg) use ($role) {
        return ($msg['role'] ?? '') === $role;
    }));
}

function evalRoleText(array $conv, string $role): string {
    $parts = [];
    foreach (evalRoleMessages($conv, $role) as $msg) {
        $parts[] = (string)($msg['content'] ?? '');
    }
    return implode("\n", $parts);
}

function evalExtractEmails(string $text): array {
    preg_match_all('/[A-Z0-9._%+\-]+@[A-Z0-9.\-]+\.[A-Z]{2,}/i', $text, $m);
    return array_values(array_unique(array_map('strtolower', $m[0] ?? [])));
}

function evalExtractPhones(string $text): array {
    preg_match_all('/(?<!\d)(?:\+?966|\+?971|0)?[\s.\-]?(?:5\d|[1-9])(?:[\s.\-]?\d){7,8}(?!\d)/', $text, $m);
    $phones = [];
    foreach ($m[0] ?? [] as $p) {
        $digits = preg_replace('/\D+/', '', $p);
        if (strlen($digits) >= 9 && strlen($digits) <= 12) $phones[] = $digits;
    }
    return array_values(array_unique($phones));
}

function evalTextHasAny(string $text, array $needles): bool {
    $lc = mb_strtolower($text);
    foreach ($needles as $needle) {
        if ($needle !== '' && mb_strpos($lc, mb_strtolower($needle)) !== false) return true;
    }
    return false;
}

function evalAllBreakdownNa(array $evaluation): bool {
    $bd = $evaluation['breakdown'] ?? [];
    if (!$bd) return true;
    foreach (array_keys(evalWeights()) as $k) {
        $v = strtoupper($bd[$k]['verdict'] ?? '');
        if ($v && $v !== 'N/A' && $v !== 'NA') return false;
    }
    return true;
}

function evalBannedWordsFromAgent(string $agentText): array {
    $banned = [
        'habibi','love','dear','buddy','sweetheart','not in our hands','oh my god','thank god',
        'your money is safe','everything will be fine','unfortunately','never','impossible',
        'not our responsibility','that is your fault','على راسي','عيوني','حبيبي','أمرني',
        'يا خويا','ما باليد حيلة','والله','أموالك آمنة','صدقني','رسوم تأخير','late fees',
    ];
    $found = [];
    foreach ($banned as $w) {
        if (evalTextHasAny($agentText, [$w])) $found[] = $w;
    }
    return array_values(array_unique($found));
}

function evalWelcomeClosureBreakdown(array $conv, string $customerName): array {
    $agentMsgs = evalRoleMessages($conv, 'agent');
    $first = trim((string)($agentMsgs[0]['content'] ?? ''));
    $allAgent = evalRoleText($conv, 'agent');
    $firstName = trim(explode(' ', $customerName)[0] ?? '');

    $hasGreeting = (bool)preg_match('/\b(hello|hi|hey|welcome)\b|مرحب|أهلا|اهلا|هلا|السلام/iu', $first);
    $hasTabby = (stripos($first, 'tabby') !== false) || (mb_stripos($first, 'تابي') !== false);
    $hasOwnName = (bool)preg_match('/\b(my name is|i am|this is)\b|أنا\s+\S+|انا\s+\S+/iu', $first);
    $hasCustomerName = false;
    if ($firstName !== '' && mb_stripos($first, $firstName) !== false) $hasCustomerName = true;
    if (preg_match('/\b(sir|madam|ma\'?am)\b|أختي|اختي|أخوي|اخوي/iu', $first)) $hasCustomerName = true;
    if (preg_match('/\b(your name|may i have your name)\b|اسمك|اسم حضرتك/iu', $first)) $hasCustomerName = true;

    $hasClosure = (bool)preg_match('/anything else|need anything else|contact us again|have a great|let me know|feel free|أي استفسار|شي ثاني|تواصل معنا|يومك سعيد|خبريني|خبرني/iu', $allAgent);

    $missing = [];
    if (!$hasGreeting) $missing[] = 'greeting';
    if (!$hasOwnName) $missing[] = 'agent name';
    if (!$hasCustomerName) $missing[] = 'customer name/acknowledgment';
    if (!$hasTabby) $missing[] = 'Tabby';
    if (!$hasClosure) $missing[] = 'closure invitation';

    if (!$missing) {
        return ['verdict'=>'YES','weight'=>10,'comment'=>'Welcome and closure met with evidence from the first/closing agent messages.'];
    }
    return [
        'verdict'=>'NO',
        'weight'=>10,
        'comment'=>'Missing ' . implode(', ', $missing) . '. This is a scoring miss only, not CE1. First agent message: "' . mb_substr($first, 0, 160) . '"',
    ];
}

function evalFallbackBreakdownAfterFalseCe(array $conv, string $customerName, string $reason): array {
    $agentText = evalRoleText($conv, 'agent');
    $agentMsgs = evalRoleMessages($conv, 'agent');
    $banned = evalBannedWordsFromAgent($agentText);
    $hasInvestigation = (bool)preg_match('/checked|reviewed|i can see|i see|after checking|راجعت|أشوف|واضح لي|بعد مراجعة/iu', $agentText);
    $hasSubstantialReply = false;
    foreach ($agentMsgs as $msg) {
        if (mb_strlen(trim((string)($msg['content'] ?? ''))) >= 80) { $hasSubstantialReply = true; break; }
    }

    return [
        'welcome_closure' => evalWelcomeClosureBreakdown($conv, $customerName),
        'timely_replies' => ['verdict'=>'YES','weight'=>5,'comment'=>'Simulation has no explicit delay complaint from the customer.'],
        'clarity' => ['verdict'=>'YES','weight'=>10,'comment'=>'No deterministic clarity violation was found after removing false critical error: ' . $reason],
        'soft_skills' => $banned
            ? ['verdict'=>'NO','weight'=>15,'comment'=>'Banned/negative wording found in agent messages: ' . implode(', ', $banned)]
            : ['verdict'=>'YES','weight'=>15,'comment'=>'No deterministic banned phrase remained after guardrail review.'],
        'understanding' => $hasInvestigation
            ? ['verdict'=>'YES','weight'=>15,'comment'=>'Agent showed investigation/recognition with wording such as checked/reviewed/visible in system.']
            : ['verdict'=>'NO','weight'=>15,'comment'=>'No clear investigation or restatement evidence was available after false CE correction.'],
        'resolution' => $hasSubstantialReply
            ? ['verdict'=>'YES','weight'=>25,'comment'=>'Agent provided a substantive answer; manager can still review exact policy correctness if needed.']
            : ['verdict'=>'NO','weight'=>25,'comment'=>'No substantive resolution evidence was available after false CE correction.'],
        'promoting' => ['verdict'=>'N/A','weight'=>10,'comment'=>'No clear self-service requirement identified by deterministic guardrail.'],
        'processes' => ['verdict'=>'N/A','weight'=>10,'comment'=>'No explicit internal-process violation identified by deterministic guardrail.'],
    ];
}

function evalRecalculateScore(array &$evaluation): void {
    $weights = evalWeights();
    if (!empty($evaluation['critical_error_triggered'])) {
        $evaluation['score'] = 0;
    } else {
        $score = 0;
        foreach ($weights as $k => $w) {
            $v = strtoupper($evaluation['breakdown'][$k]['verdict'] ?? 'NO');
            if ($v === 'YES' || $v === 'N/A' || $v === 'NA') $score += $w;
            $evaluation['breakdown'][$k]['weight'] = $w;
        }
        $evaluation['score'] = $score;
    }
    $s = (int)($evaluation['score'] ?? 0);
    $evaluation['grade'] = $s >= 95 ? 'Excellent' : ($s >= 85 ? 'Good' : ($s >= 70 ? 'Needs Improvement' : 'Unsatisfactory'));
}

function hardenEvaluation(array $evaluation, array $conv, string $customerName = ''): array {
    $agentText = evalRoleText($conv, 'agent');
    if (empty($evaluation['weak_points']) || !is_array($evaluation['weak_points'])) $evaluation['weak_points'] = [];
    if (empty($evaluation['strong_points']) || !is_array($evaluation['strong_points'])) $evaluation['strong_points'] = [];
    $ceName = (string)($evaluation['ce_name'] ?? '');
    $ceDetail = (string)($evaluation['critical_error_detail'] ?? '');
    $ceText = mb_strtolower($ceName . ' ' . $ceDetail . ' ' . ($evaluation['overall_feedback'] ?? ''));
    $warnings = $evaluation['manager_notes'] ?? [];
    if (!is_array($warnings)) $warnings = [];

    $clearCe = function(string $why) use (&$evaluation, &$warnings) {
        $evaluation['critical_error_triggered'] = false;
        $evaluation['critical_error_detail'] = '';
        $evaluation['ce_name'] = '';
        $warnings[] = $why;
        $evaluation['manager_review_recommended'] = true;
    };

    if (!empty($evaluation['critical_error_triggered'])) {
        if (strpos($ceText, 'ce1') !== false || strpos($ceText, 'refusal') !== false) {
            $looksLikeWelcomeOnly = preg_match('/welcome|greeting|agent name|customer acknowledgment|customer name|tabby/i', $ceText);
            $hasTrueRefusal = preg_match('/\b(i will not help|won\'t help|refuse|go away|not helping|لا أساعد|لن أساعد)\b/iu', $agentText);
            $hasNonResponse = false;
            foreach (evalRoleMessages($conv, 'agent') as $am) {
                $s = trim((string)($am['content'] ?? ''));
                if ($s !== '' && (mb_strlen($s) <= 3 || preg_match('/^[.\x{2026},\-_*\s]+$/u', $s) || preg_match('/^(.)\1+$/u', $s))) {
                    $hasNonResponse = true;
                    break;
                }
            }
            if ($looksLikeWelcomeOnly && !$hasTrueRefusal && !$hasNonResponse) {
                $clearCe('Guardrail removed false CE1: missing welcome elements are Welcome & Closure = NO, not refusal to help.');
            }
        }

        if (!empty($evaluation['critical_error_triggered']) && (strpos($ceText, 'ce3') !== false || strpos($ceText, 'privacy') !== false || strpos($ceText, 'confidential') !== false)) {
            $agentEmails = evalExtractEmails($agentText);
            $agentPhones = evalExtractPhones($agentText);
            $explicitThirdParty = preg_match('/shared|sent|provided|forwarded|gave|merchant|third party|طرف ثالث|المتجر/iu', $agentText);
            if ((!$agentEmails && !$agentPhones) || !$explicitThirdParty) {
                $clearCe('Guardrail removed false CE3: private data cited by the AI was customer-provided or not shared with an explicit third party by the agent.');
            }
        }

        if (!empty($evaluation['critical_error_triggered']) && (strpos($ceText, 'ce5') !== false || strpos($ceText, 'relig') !== false || strpos($ceText, 'god') !== false || strpos($ceText, 'شاء الله') !== false)) {
            $religiousCount = preg_match_all('/إن شاء الله|ان شاء الله|inshallah|in sha allah|والله|الله/iu', $agentText, $tmp);
            $fakePromise = preg_match('/guarantee|promise|definitely|for sure|أكيد|أضمن|نضمن|راح يتم|سيتم.*بالتأكيد/iu', $agentText);
            if ($religiousCount <= 2 && !$fakePromise) {
                $clearCe('Guardrail removed false CE5: natural religious wording was not a fake promise or moral pressure.');
            }
        }
    }

    $hasFakePromise = (bool)preg_match('/guarantee|promise|definitely|for sure|أكيد|أضمن|نضمن|راح يتم|سيتم.*بالتأكيد/iu', $agentText);
    $allowedSoftPhrases = ['إن شاء الله','ان شاء الله','أتفهم استياءك','اتفهم استياءك','أفهم استياءك','افهم استياءك'];
    if (!empty($evaluation['banned_words_found']) && is_array($evaluation['banned_words_found'])) {
        $evaluation['banned_words_found'] = array_values(array_filter($evaluation['banned_words_found'], function($w) use ($allowedSoftPhrases, $hasFakePromise) {
            $word = mb_strtolower((string)$w);
            if (!$hasFakePromise && mb_strpos($word, 'شاء الله') !== false) return false;
            foreach ($allowedSoftPhrases as $ok) {
                if ($word === mb_strtolower($ok) || mb_strpos($word, mb_strtolower($ok)) !== false) return false;
            }
            return true;
        }));
    }

    $weights = evalWeights();
    if (empty($evaluation['breakdown']) || !is_array($evaluation['breakdown'])) $evaluation['breakdown'] = [];
    foreach ($weights as $k => $w) {
        if (empty($evaluation['breakdown'][$k]) || !is_array($evaluation['breakdown'][$k])) {
            $evaluation['breakdown'][$k] = ['verdict'=>'NO','weight'=>$w,'comment'=>'No AI evidence supplied for this criterion.'];
        }
    }

    if (empty($evaluation['critical_error_triggered'])) {
        if (evalAllBreakdownNa($evaluation)) {
            $evaluation['breakdown'] = evalFallbackBreakdownAfterFalseCe($conv, $customerName, implode(' ', $warnings));
            $evaluation['weak_points'][] = 'Automatic CE was removed by evidence guardrails; manager review recommended for final coaching.';
        } else {
            $evaluation['breakdown']['welcome_closure'] = evalWelcomeClosureBreakdown($conv, $customerName);
        }
    } else {
        foreach (evalWeights() as $k => $w) {
            $evaluation['breakdown'][$k] = [
                'verdict' => 'N/A',
                'weight' => $w,
                'comment' => 'Critical error triggered: ' . ($evaluation['ce_name'] ?? 'CE'),
            ];
        }
    }

    evalRecalculateScore($evaluation);
    $evaluation['manager_notes'] = array_values(array_unique($warnings));
    if (!isset($evaluation['manager_review_recommended'])) $evaluation['manager_review_recommended'] = false;
    return $evaluation;
}

function sanitizeCustomerSimulationText(string $text): string {
    $text = preg_replace('/\bAED\b/i', 'SAR', $text);
    $text = preg_replace('/\bdirhams?\b/i', 'Saudi riyals', $text);
    $text = preg_replace('/\bUAE\b/i', 'Saudi Arabia', $text);
    return trim($text);
}

// ---------------------------------------------------------------------------
// 8. PUBLIC ROUTES (no auth required)
// ---------------------------------------------------------------------------

// Diagnostic endpoint — check all API keys are working
if ($action === 'auth_config') {
    $clientId     = env('GOOGLE_CLIENT_ID');
    $clientSecret = env('GOOGLE_CLIENT_SECRET');
    $googleUrl    = '';

    if ($clientId && $clientSecret) {
        $state = bin2hex(random_bytes(16));
        $cookieOpts = [
            'expires'  => time() + 600,
            'path'     => '/',
            'httponly' => true,
            'samesite' => 'Lax',
        ];
        if (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off') {
            $cookieOpts['secure'] = true;
        }
        setcookie('_g_state', $state, $cookieOpts);

        $redirectUri = requestBaseUrl() . '/api/?api=google_callback';
        $googleUrl = 'https://accounts.google.com/o/oauth2/v2/auth?' . http_build_query([
            'client_id'     => $clientId,
            'redirect_uri'  => $redirectUri,
            'response_type' => 'code',
            'scope'         => 'openid email profile',
            'state'         => $state,
            'prompt'        => 'select_account',
            'access_type'   => 'online',
        ]);
    }

    J([
        'ok'               => true,
        'googleClientId'   => $clientId,
        'googleConfigured' => (bool)$googleUrl,
        'googleSignInUrl'  => $googleUrl,
    ]);
}

if ($action === 'test_ai' || $action === 'test_ollama') {
    if (!filter_var(env('ENABLE_DIAGNOSTICS', '0'), FILTER_VALIDATE_BOOLEAN)) {
        http_response_code(404);
        J(['ok'=>false,'error'=>'Diagnostics are disabled. Set ENABLE_DIAGNOSTICS=1 temporarily to run this check.']);
    }
    $ak  = env('ANTHROPIC_API_KEY');
    $res = [
        'gemini_key1'    => env('GEMINI_API_KEY')   ? 'set' : 'missing',
        'gemini_key2'    => env('GEMINI_API_KEY_2')  ? 'set' : 'missing',
        'gemini_key3'    => env('GEMINI_API_KEY_3')  ? 'set' : 'missing',
        'anthropic'      => $ak ? 'set' : 'missing',
    ];
    $p = geminiPayload('Reply with the single word: OK', [['role'=>'user','content'=>'Say OK']], 5, 0.1);
    $t = tryAllGeminiKeys($p, 15);
    $res['gemini_test'] = $t ? "OK: $t" : 'FAIL';

    if ($ak) {
        $body = json_encode(['model'=>'claude-haiku-4-5-20251001','max_tokens'=>5,'system'=>'Reply: OK','messages'=>[['role'=>'user','content'=>'Say OK']]]);
        $ch   = curl_init('https://api.anthropic.com/v1/messages');
        curl_setopt_array($ch, [CURLOPT_RETURNTRANSFER=>true,CURLOPT_POST=>true,CURLOPT_POSTFIELDS=>$body,CURLOPT_TIMEOUT=>15,CURLOPT_HTTPHEADER=>['Content-Type: application/json',"x-api-key: $ak",'anthropic-version: 2023-06-01']]);
        $r    = curl_exec($ch); curl_close($ch);
        $d    = json_decode($r, true) ?? [];
        $res['claude_test'] = !empty($d['content'][0]['text']) ? 'OK: ' . $d['content'][0]['text'] : 'FAIL: ' . substr($r ?? '', 0, 100);
    } else {
        $res['claude_test'] = 'SKIP: no key';
    }
    J($res);
}

// OTP endpoints removed — trainees use username/password; trainers use Google OAuth.

// Google OAuth callback — browser is redirected here by Google after user signs in.
// This is a GET request — must sit before the auth gate since the user is not authenticated yet.
// google_auth — GIS/One-Tap callback (trainer only path).
if ($action === 'google_auth') {
    if (rateLimit('google_auth', 10, 300)) J(['ok'=>false,'error'=>'Too many attempts.']);
    $credential = trim($input['credential'] ?? '');
    $clientId   = env('GOOGLE_CLIENT_ID');
    if (!$credential || !$clientId) J(['ok'=>false,'error'=>'Google sign-in is not configured.']);

    $ch = curl_init('https://oauth2.googleapis.com/tokeninfo?id_token=' . urlencode($credential));
    curl_setopt_array($ch, [CURLOPT_RETURNTRANSFER => true, CURLOPT_TIMEOUT => 10]);
    $raw  = curl_exec($ch);
    $cerr = curl_error($ch);
    curl_close($ch);
    if ($cerr) J(['ok'=>false,'error'=>'Could not verify Google sign-in.']);

    $tokenData = json_decode($raw, true) ?? [];
    if (!empty($tokenData['error']) || ($tokenData['aud'] ?? '') !== $clientId || ($tokenData['email_verified'] ?? 'false') !== 'true') {
        J(['ok'=>false,'error'=>'Could not verify your Google account.']);
    }

    $email = strtolower(trim($tokenData['email'] ?? ''));
    if (!isEmailAllowed($email)) J(['ok'=>false,'error'=>'Only @tabby.sa and @tabby.ai accounts are allowed.']);

    $user        = getOrCreateUser($email);
    $displayName = !empty($tokenData['name']) ? $tokenData['name'] : $user['display_name'];
    if (!empty($tokenData['name']) && empty($user['display_name'])) {
        getDB()->prepare("UPDATE users SET display_name=? WHERE id=?")->execute([$tokenData['name'], $user['id']]);
    }

    $role = resolveUserRole(getDB(), (int)$user['id']);
    if (!isTrainerRole($role)) {
        J(['ok'=>false,'error'=>'This account does not have trainer access. Trainees must use the trainee login form.']);
    }

    session_regenerate_id(true);
    $_SESSION['user_id']    = (int)$user['id'];
    $_SESSION['user_email'] = $user['email'];
    $_SESSION['user_name']  = $displayName;
    $_SESSION['is_admin']   = (int)$user['is_admin'];
    $_SESSION['user_role']  = $role;
    session_write_close();
    J(['ok'=>true,'is_admin'=>(bool)$user['is_admin'],'name'=>$displayName,'role'=>$role]);
}

if ($action === 'google_callback') {
    $code  = trim($_GET['code']  ?? '');
    $state = trim($_GET['state'] ?? '');
    $error = trim($_GET['error'] ?? '');

    if ($error || !$code) {
        header('Location: /?auth_error=cancelled');
        exit;
    }

    // Verify CSRF state against the Lax cookie set by auth_config before the redirect
    $storedState = trim($_COOKIE['_g_state'] ?? '');
    if (!$storedState || !hash_equals($storedState, $state)) {
        error_log('[TABBY] Google OAuth state mismatch');
        header('Location: /?auth_error=state');
        exit;
    }
    setcookie('_g_state', '', ['expires' => time() - 1, 'path' => '/']);

    $clientId     = env('GOOGLE_CLIENT_ID');
    $clientSecret = env('GOOGLE_CLIENT_SECRET');
    $redirectUri  = requestBaseUrl() . '/api/?api=google_callback';

    if (!$clientId || !$clientSecret) {
        error_log('[TABBY] Google OAuth: GOOGLE_CLIENT_ID or GOOGLE_CLIENT_SECRET not set in .env');
        header('Location: /?auth_error=exchange');
        exit;
    }

    // Exchange the one-time authorization code for tokens
    $ch = curl_init('https://oauth2.googleapis.com/token');
    curl_setopt_array($ch, [
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_POST           => true,
        CURLOPT_TIMEOUT        => 10,
        CURLOPT_POSTFIELDS     => http_build_query([
            'code'          => $code,
            'client_id'     => $clientId,
            'client_secret' => $clientSecret,
            'redirect_uri'  => $redirectUri,
            'grant_type'    => 'authorization_code',
        ]),
        CURLOPT_HTTPHEADER => ['Content-Type: application/x-www-form-urlencoded'],
    ]);
    $raw  = curl_exec($ch);
    $cerr = curl_error($ch);
    curl_close($ch);

    if ($cerr) {
        error_log('[TABBY] Google token exchange curl error: ' . $cerr);
        header('Location: /?auth_error=exchange');
        exit;
    }

    $tokens = json_decode($raw, true) ?? [];
    if (empty($tokens['id_token'])) {
        error_log('[TABBY] Google token exchange failed: ' . substr($raw, 0, 300));
        header('Location: /?auth_error=exchange');
        exit;
    }

    // Verify the ID token via Google's tokeninfo endpoint (validates signature + expiry)
    $ch = curl_init('https://oauth2.googleapis.com/tokeninfo?id_token=' . urlencode($tokens['id_token']));
    curl_setopt_array($ch, [CURLOPT_RETURNTRANSFER => true, CURLOPT_TIMEOUT => 10]);
    $raw2      = curl_exec($ch);
    curl_close($ch);
    $tokenData = json_decode($raw2, true) ?? [];

    if (!empty($tokenData['error']) || ($tokenData['aud'] ?? '') !== $clientId) {
        error_log('[TABBY] Google ID token verification failed: ' . substr($raw2, 0, 200));
        header('Location: /?auth_error=verify');
        exit;
    }

    if (($tokenData['email_verified'] ?? 'false') !== 'true') {
        header('Location: /?auth_error=verify');
        exit;
    }

    $email = strtolower(trim($tokenData['email'] ?? ''));

    // Domain gate: only @tabby.sa and @tabby.ai are permitted for trainer/staff login
    if (!isEmailAllowed($email)) {
        header('Location: /?auth_error=domain');
        exit;
    }

    $user        = getOrCreateUser($email);
    $displayName = !empty($tokenData['name']) ? $tokenData['name'] : $user['display_name'];
    if (!empty($tokenData['name']) && empty($user['display_name'])) {
        getDB()->prepare("UPDATE users SET display_name=? WHERE id=?")->execute([$tokenData['name'], $user['id']]);
    }

    // Resolve role — MANAGER_EMAIL env var takes priority over DB
    $managerEmails = array_filter(array_map('strtolower', array_map('trim', explode(',', env('MANAGER_EMAIL', '')))));
    if ($managerEmails && in_array($email, $managerEmails, true)) {
        $role = 'manager';
        getDB()->prepare("UPDATE users SET role='manager' WHERE id=?")->execute([$user['id']]);
    } else {
        $role = resolveUserRole(getDB(), (int)$user['id']);
        // Valid Tabby domain but no role yet → auto-assign trainer
        if ($role === 'agent') {
            $role = 'trainer';
            getDB()->prepare("UPDATE users SET role='trainer' WHERE id=? AND (role IS NULL OR role='' OR role='agent')")
                   ->execute([$user['id']]);
        }
    }

    // Final trainer gate
    if (!isTrainerRole($role)) {
        header('Location: /?auth_error=not_trainer');
        exit;
    }

    session_regenerate_id(true);
    $_SESSION['user_id']    = (int)$user['id'];
    $_SESSION['user_email'] = $user['email'];
    $_SESSION['user_name']  = $displayName;
    $_SESSION['is_admin']   = (int)$user['is_admin'];
    $_SESSION['user_role']  = $role;

    error_log('[TABBY] google_callback OK — email=' . $email . ' role=' . $role . ' session_id=' . session_id());

    // Override Content-Type (was set to application/json at the top — not appropriate for a redirect)
    header('Content-Type: text/html; charset=utf-8', true);
    // Let PHP close the session naturally on script exit so cookies are guaranteed to be sent
    header('Location: /dashboard.php', true, 302);
    exit;
}

// Canonical list of roles that are considered "trainer" access.
// Matches what the login page enforces.
function trainerRoles(): array {
    return ['trainer', 'training_lead', 'coordinator', 'manager', 'om', 'tl', 'admin'];
}

function isTrainerRole(string $role): bool {
    return in_array(strtolower($role), trainerRoles(), true);
}

// Resolve a user's role from the users table.
// Returns the exact role string from the DB, or 'manager'/'trainer' based on flags.
function resolveUserRole(PDO $db, int $userId): string {
    try {
        $s = $db->prepare("SELECT email, is_admin, role FROM users WHERE id=? LIMIT 1");
        $s->execute([$userId]);
        $row = $s->fetch();
        if (!$row) return 'agent';

        // MANAGER_EMAIL env override (bootstrap admin access before DB role is set)
        $managerEmails = array_filter(array_map('trim', explode(',', env('MANAGER_EMAIL', ''))));
        if ($managerEmails) {
            $managerEmails = array_map('strtolower', $managerEmails);
            if (in_array(strtolower($row['email'] ?? ''), $managerEmails, true)) return 'manager';
        }

        if (!empty($row['is_admin']) || in_array($row['role'] ?? '', ['admin','manager'], true)) return 'manager';

        $role = strtolower(trim($row['role'] ?? ''));
        if (in_array($role, trainerRoles(), true)) return $role;

        // Implicit trainer: owns or is assigned to a batch
        $t = $db->prepare(
            "SELECT COUNT(*) FROM batches b
             LEFT JOIN batch_assignments ba ON ba.batch_id = b.id
             WHERE b.created_by=? OR ba.trainer_id=?"
        );
        $t->execute([$userId, $userId]);
        if ((int)$t->fetchColumn() > 0) return 'trainer';

    } catch (Exception $e) {}

    return 'agent';
}

// ── Username / password helpers ────────────────────────────────────────────────

function generateTraineeUsername(string $name, PDO $db): string {
    // Transliterate common Arabic vowel letters → rough ASCII equivalent
    $arabic_map = [
        'أ'=>'a','إ'=>'i','آ'=>'aa','ا'=>'a','ب'=>'b','ت'=>'t','ث'=>'th','ج'=>'j',
        'ح'=>'h','خ'=>'kh','د'=>'d','ذ'=>'dh','ر'=>'r','ز'=>'z','س'=>'s','ش'=>'sh',
        'ص'=>'s','ض'=>'d','ط'=>'t','ظ'=>'z','ع'=>'a','غ'=>'gh','ف'=>'f','ق'=>'q',
        'ك'=>'k','ل'=>'l','م'=>'m','ن'=>'n','ه'=>'h','و'=>'w','ي'=>'y','ى'=>'a',
        'ة'=>'h','ء'=>'','ؤ'=>'w','ئ'=>'y','لا'=>'la',
    ];
    $transliterated = str_replace(array_keys($arabic_map), array_values($arabic_map), $name);
    $cleaned = strtolower(trim($transliterated));
    $cleaned = preg_replace('/[^a-z0-9\s]/i', '', $cleaned);
    $cleaned = preg_replace('/\s+/', '.', trim($cleaned));
    $cleaned = preg_replace('/\.+/', '.', $cleaned);
    $cleaned = trim($cleaned, '.');
    if (empty($cleaned)) $cleaned = 'trainee';

    $base = substr($cleaned, 0, 40);
    $n    = 1;
    while (true) {
        $candidate = $n === 1 ? $base : $base . $n;
        $q = $db->prepare("SELECT id FROM trainees WHERE username = ? LIMIT 1");
        $q->execute([$candidate]);
        if (!$q->fetch()) return $candidate;
        $n++;
    }
}

// Create or retrieve the users record for a trainee (internal, no email domain check).
function getOrCreateTraineeUser(string $name, string $username, PDO $db): int {
    $internalEmail = $username . '@training.tabby';
    $q = $db->prepare("SELECT id FROM users WHERE email = ? LIMIT 1");
    $q->execute([$internalEmail]);
    $row = $q->fetch();
    if ($row) return (int)$row['id'];

    $nowFn = isMySQL() ? 'NOW()' : "datetime('now')";
    $db->prepare("INSERT INTO users (email, display_name, role, created_at) VALUES (?,?,'agent',$nowFn)")
       ->execute([$internalEmail, $name]);
    return (int)$db->lastInsertId();
}

// ── Trainee public auth endpoints ─────────────────────────────────────────────

if ($action === 'check_trainee_username') {
    if (rateLimit('check_username', 20, 60)) J(['ok'=>false,'error'=>'Too many attempts. Please wait.']);
    $username = strtolower(trim($input['username'] ?? ''));
    if (!$username) J(['ok'=>false,'error'=>'Please enter your username.']);
    $db = getDB();
    $q  = $db->prepare("SELECT id, password_set FROM trainees WHERE username=? AND access_enabled=1 LIMIT 1");
    $q->execute([$username]);
    $row = $q->fetch();
    if (!$row) J(['ok'=>false,'error'=>'Username not found. Contact your trainer if you need help.']);
    J(['ok'=>true, 'has_password'=>(bool)(int)($row['password_set'] ?? 0)]);
}

if ($action === 'trainee_setup_password') {
    if (rateLimit('setup_pw', 10, 300)) J(['ok'=>false,'error'=>'Too many attempts.']);
    $username = strtolower(trim($input['username'] ?? ''));
    $password = trim($input['password'] ?? '');
    if (!$username || !$password) J(['ok'=>false,'error'=>'Missing required fields.']);
    if (strlen($password) < 6) J(['ok'=>false,'error'=>'Password must be at least 6 characters.']);
    $db = getDB();
    $q  = $db->prepare(
        "SELECT id, user_id, name, username, password_set, access_enabled
         FROM trainees WHERE username=? AND access_enabled=1 LIMIT 1"
    );
    $q->execute([$username]);
    $trainee = $q->fetch();
    if (!$trainee) J(['ok'=>false,'error'=>'Username not found.']);
    if ((int)($trainee['password_set'] ?? 0)) J(['ok'=>false,'error'=>'Password already set. Please use the login form.']);
    $hash = password_hash($password, PASSWORD_BCRYPT);
    $db->prepare("UPDATE trainees SET password_hash=?, password_set=1, reset_requested=0, password_token=NULL WHERE id=?")
       ->execute([$hash, $trainee['id']]);
    if (empty($trainee['user_id'])) {
        $uid = getOrCreateTraineeUser($trainee['name'], $trainee['username'], $db);
        $db->prepare("UPDATE trainees SET user_id=? WHERE id=?")->execute([$uid, $trainee['id']]);
        $trainee['user_id'] = $uid;
    }
    $nowFn = isMySQL() ? 'NOW()' : "datetime('now')";
    $db->prepare("UPDATE users SET last_login=$nowFn WHERE id=?")->execute([(int)$trainee['user_id']]);
    session_regenerate_id(true);
    $_SESSION['user_id']    = (int)$trainee['user_id'];
    $_SESSION['user_email'] = $username . '@training.tabby';
    $_SESSION['user_name']  = $trainee['name'];
    $_SESSION['is_admin']   = 0;
    $_SESSION['user_role']  = 'agent';
    $_SESSION['trainee_id'] = (int)$trainee['id'];
    session_write_close();
    J(['ok'=>true]);
}

if ($action === 'trainee_login') {
    if (rateLimit('trainee_login', 10, 300)) J(['ok'=>false,'error'=>'Too many attempts. Please wait 5 minutes.']);
    $username = strtolower(trim($input['username'] ?? ''));
    $password = trim($input['password'] ?? '');
    if (!$username || !$password) J(['ok'=>false,'error'=>'Username and password are required.']);

    $db = getDB();
    $q  = $db->prepare(
        "SELECT id, user_id, name, password_hash, password_set, access_enabled
         FROM trainees WHERE username = ? LIMIT 1"
    );
    $q->execute([$username]);
    $trainee = $q->fetch();

    if (!$trainee) {
        J(['ok'=>false,'error'=>'Invalid username or password.']);
    }
    if (!(int)($trainee['access_enabled'] ?? 1)) {
        J(['ok'=>false,'error'=>'Your access has been disabled. Please contact your trainer.']);
    }

    // First login: no password set yet
    if (!(int)$trainee['password_set']) {
        // Provide a short-lived token so set_password can proceed
        $token = bin2hex(random_bytes(24));
        $db->prepare("UPDATE trainees SET password_token=? WHERE id=?")->execute([$token, $trainee['id']]);
        J(['ok'=>true,'first_login'=>true,'trainee_id'=>(int)$trainee['id'],'token'=>$token]);
    }

    if (!password_verify($password, $trainee['password_hash'] ?? '')) {
        J(['ok'=>false,'error'=>'Invalid username or password.']);
    }

    // Ensure user record exists and is linked
    if (empty($trainee['user_id'])) {
        $uid = getOrCreateTraineeUser($trainee['name'], $username, $db);
        $db->prepare("UPDATE trainees SET user_id=? WHERE id=?")->execute([$uid, $trainee['id']]);
        $trainee['user_id'] = $uid;
    }

    $nowFn = isMySQL() ? 'NOW()' : "datetime('now')";
    $db->prepare("UPDATE users SET last_login=$nowFn WHERE id=?")->execute([(int)$trainee['user_id']]);

    session_regenerate_id(true);
    $_SESSION['user_id']    = (int)$trainee['user_id'];
    $_SESSION['user_email'] = $username . '@training.tabby';
    $_SESSION['user_name']  = $trainee['name'];
    $_SESSION['is_admin']   = 0;
    $_SESSION['user_role']  = 'agent';
    $_SESSION['trainee_id'] = (int)$trainee['id'];
    session_write_close();
    J(['ok'=>true,'first_login'=>false,'name'=>$trainee['name']]);
}

if ($action === 'trainee_set_password') {
    if (rateLimit('set_pw', 5, 300)) J(['ok'=>false,'error'=>'Too many attempts.']);
    $traineeId = (int)($input['trainee_id'] ?? 0);
    $password  = trim($input['password'] ?? '');
    $token     = trim($input['token'] ?? '');
    if (!$traineeId || !$password) J(['ok'=>false,'error'=>'Missing required fields.']);
    if (strlen($password) < 6) J(['ok'=>false,'error'=>'Password must be at least 6 characters.']);

    $db = getDB();
    $q  = $db->prepare(
        "SELECT id, user_id, name, username, password_set, password_token, access_enabled
         FROM trainees WHERE id = ? LIMIT 1"
    );
    $q->execute([$traineeId]);
    $trainee = $q->fetch();

    if (!$trainee) J(['ok'=>false,'error'=>'Trainee not found.']);
    if (!(int)($trainee['access_enabled'] ?? 1)) J(['ok'=>false,'error'=>'Access disabled.']);
    // Token verification (prevents setting password for arbitrary trainee IDs)
    if (empty($trainee['password_token']) || !hash_equals($trainee['password_token'], $token)) {
        J(['ok'=>false,'error'=>'Invalid or expired request. Please start over.']);
    }

    $hash = password_hash($password, PASSWORD_BCRYPT);
    $db->prepare("UPDATE trainees SET password_hash=?, password_set=1, password_token=NULL WHERE id=?")->execute([$hash, $traineeId]);

    // Ensure users record
    if (empty($trainee['user_id'])) {
        $uid = getOrCreateTraineeUser($trainee['name'], $trainee['username'], $db);
        $db->prepare("UPDATE trainees SET user_id=? WHERE id=?")->execute([$uid, $traineeId]);
        $trainee['user_id'] = $uid;
    }

    $nowFn = isMySQL() ? 'NOW()' : "datetime('now')";
    $db->prepare("UPDATE users SET last_login=$nowFn WHERE id=?")->execute([(int)$trainee['user_id']]);

    session_regenerate_id(true);
    $_SESSION['user_id']    = (int)$trainee['user_id'];
    $_SESSION['user_email'] = $trainee['username'] . '@training.tabby';
    $_SESSION['user_name']  = $trainee['name'];
    $_SESSION['is_admin']   = 0;
    $_SESSION['user_role']  = 'agent';
    $_SESSION['trainee_id'] = (int)$trainee['id'];
    session_write_close();
    J(['ok'=>true,'name'=>$trainee['name']]);
}

if ($action === 'trainee_request_reset') {
    if (rateLimit('req_reset', 5, 300)) J(['ok'=>false,'error'=>'Too many requests. Please wait 5 minutes.']);
    $username = strtolower(trim($input['username'] ?? ''));
    if (!$username) J(['ok'=>false,'error'=>'Username is required.']);

    $db = getDB();
    $q  = $db->prepare("SELECT id FROM trainees WHERE username = ? AND access_enabled = 1 LIMIT 1");
    $q->execute([$username]);
    $trainee = $q->fetch();

    // Always return ok=true to avoid username enumeration
    if ($trainee) {
        $db->prepare("UPDATE trainees SET reset_requested=1 WHERE id=?")->execute([(int)$trainee['id']]);
    }
    J(['ok'=>true]);
}

// ── whoami ────────────────────────────────────────────────────────────────────

if ($action === 'whoami') {
    if (empty($_SESSION['user_id'])) {
        J(['ok'=>true,'isAuth'=>false,'isAdmin'=>false,'isTrainer'=>false,'role'=>'','email'=>'','name'=>'']);
    }
    try {
        $nowFn = isMySQL() ? 'NOW()' : "datetime('now')";
        getDB()->prepare("UPDATE users SET last_active=$nowFn WHERE id=?")->execute([(int)$_SESSION['user_id']]);
    } catch (Exception $e) {}

    $role = $_SESSION['user_role'] ?? resolveUserRole(getDB(), (int)$_SESSION['user_id']);
    $_SESSION['user_role'] = $role;

    J([
        'ok'        => true,
        'isAuth'    => true,
        'isAdmin'   => !empty($_SESSION['is_admin']),
        'isTrainer' => isTrainerRole($role),
        'role'      => $role,
        'email'     => $_SESSION['user_email'] ?? '',
        'name'      => $_SESSION['user_name']  ?? '',
    ]);
}

if ($action === 'logout') {
    session_unset();
    session_destroy();
    J(['ok'=>true]);
}

// ---------------------------------------------------------------------------
// 9. AUTH GATE — all routes below this point require a valid session
// ---------------------------------------------------------------------------

if (empty($_SESSION['user_id'])) {
    http_response_code(401);
    J(['ok'=>false,'error'=>'Unauthorised. Please log in.']);
}

$userId = (int)$_SESSION['user_id'];
$db     = getDB();

// Access gate — only admins and active batch trainees may proceed.
// Trainers/managers bypass the trainee check (they are not in the trainees table).
$_sessionRole = $_SESSION['user_role'] ?? '';
if (empty($_SESSION['is_admin']) && !isTrainerRole($_sessionRole)) {
    try {
        $email = strtolower(trim($_SESSION['user_email'] ?? ''));
        $stmt  = $db->prepare(
            "SELECT t.access_enabled, t.id AS trainee_id
             FROM trainees t
             WHERE (t.user_id = ? OR (t.email IS NOT NULL AND LOWER(t.email) = ?))
             LIMIT 1"
        );
        $stmt->execute([$userId, $email]);
        $row = $stmt->fetch();

        // Not in any batch — no access regardless of email domain
        if ($row === false) {
            J([
                'ok'              => false,
                'error'           => 'You have not been assigned to a training batch yet. Please contact your trainer.',
                'access_disabled' => true,
            ]);
        }

        // In a batch but explicitly disabled by a trainer
        if ((int)$row['access_enabled'] === 0) {
            J([
                'ok'              => false,
                'error'           => 'Your access has been disabled. Please contact your trainer.',
                'access_disabled' => true,
            ]);
        }

        $_SESSION['trainee_id'] = (int)$row['trainee_id'];

        // Back-fill user_id for trainees added via CSV before their first login
        if ($email) {
            $db->prepare(
                "UPDATE trainees SET user_id = ?
                 WHERE LOWER(email) = ? AND (user_id IS NULL OR user_id = 0)"
            )->execute([$userId, $email]);
        }
    } catch (Exception $e) {
        // If the trainees table doesn't exist (bare install / first boot), let admins through only.
        // Non-admins already failed the is_admin check above, so this path only matters for
        // environments where the schema hasn't been initialised yet — safe to block.
        J(['ok'=>false,'error'=>'Training platform is not fully set up. Please contact your administrator.']);
    }
}

$traineeId = (int)($_SESSION['trainee_id'] ?? 0);

// Resolve caller's role — used by trainer/manager dashboard API handlers
$userRole  = $_SESSION['user_role'] ?? resolveUserRole($db, $userId);
$userEmail = strtolower(trim($_SESSION['user_email'] ?? ''));
$userName  = $_SESSION['user_name'] ?? '';

// ══════════════════════════════════════════════════════════════════════════════
// 10a. TRAINER / MANAGER DASHBOARD API HANDLERS
//      Consolidated from dashboard.php so the entire API lives in one file.
// ══════════════════════════════════════════════════════════════════════════════

$TOPICS   = ['Order Rejection / Non-Actionable Rejection','Overdue Payment / Extension Request','Refund Request','Double Charge / Duplicate Transaction','Pay in Full (PIF) Explanation','Account Limit Increase','Credit Card Repayment','Late Fee Dispute','Order Cancellation','MADA / Mada Atheer Payment Issues','Account Verification / Tahaquq','Cashback Wallet Issue','Merchant Dispute','App / Technical Issue','General Inquiry'];
$MOODS    = ['Angry','Frustrated','Confused','Urgent','Calm','Sad','Sarcastic'];
$CHANNELS = ['chat','email'];

function canAccessTrainee(PDO $db, string $role, int $userId, int $traineeId): bool {
    if ($role === 'manager') {
        $q = $db->prepare("SELECT id FROM trainees WHERE id=? LIMIT 1");
        $q->execute([$traineeId]);
        return (bool)$q->fetchColumn();
    }
    $q = $db->prepare(
        "SELECT t.id FROM trainees t JOIN batches b ON b.id=t.batch_id
         LEFT JOIN batch_assignments ba ON ba.batch_id=b.id
         WHERE t.id=? AND (b.created_by=? OR ba.trainer_id=?) LIMIT 1"
    );
    $q->execute([$traineeId, $userId, $userId]);
    return (bool)$q->fetchColumn();
}

function trainerScopeSql(string $batchAlias = 'b'): string {
    return "($batchAlias.created_by=? OR EXISTS (SELECT 1 FROM batch_assignments ba_scope WHERE ba_scope.batch_id=$batchAlias.id AND ba_scope.trainer_id=?))";
}

function insertBatchEmailLog(PDO $db, int $batchId, int $traineeId_arg): void {
    try {
        $sql = isMySQL()
            ? "INSERT IGNORE INTO batch_email_log (batch_id,trainee_id) VALUES (?,?)"
            : "INSERT OR IGNORE INTO batch_email_log (batch_id,trainee_id) VALUES (?,?)";
        $db->prepare($sql)->execute([$batchId, $traineeId_arg]);
    } catch(Exception $e) { error_log('[TABBY] email log: '.$e->getMessage()); }
}

function managerQaInsights(PDO $db, int $limit = 12): array {
    $out = ['recent_alerts'=>[],'risky_topics'=>[],'critical_error_count'=>0,'guardrail_review_count'=>0,'controllable_count'=>0];
    try {
        $rows = $db->query("SELECT e.*, u.email AS agent_email, u.display_name AS agent_name FROM evaluations e LEFT JOIN users u ON u.id=e.user_id ORDER BY e.closed_at DESC, e.id DESC LIMIT 300")->fetchAll(PDO::FETCH_ASSOC);
    } catch(Exception $e) { return $out; }
    $topicAgg = [];
    foreach ($rows as $row) {
        $ev = json_decode($row['evaluation'] ?? '', true);
        if (!is_array($ev)) $ev = [];
        if (!empty($ev['evaluation_disabled'])) continue;
        $score  = (float)($row['score'] ?? ($ev['score'] ?? 0));
        $isCe   = !empty($ev['critical_error_triggered']);
        $needsR = !empty($ev['manager_review_recommended']);
        if ($isCe)   $out['critical_error_count']++;
        if ($needsR) $out['guardrail_review_count']++;
        if (!empty($row['controllable'])) $out['controllable_count']++;
        $topic = trim((string)($row['topic'] ?? 'Unknown'));
        if (!isset($topicAgg[$topic])) $topicAgg[$topic] = ['topic'=>$topic,'count'=>0,'score_total'=>0,'critical_errors'=>0,'controllable'=>0];
        $topicAgg[$topic]['count']++;
        $topicAgg[$topic]['score_total'] += $score;
        if ($isCe) $topicAgg[$topic]['critical_errors']++;
        if (!empty($row['controllable'])) $topicAgg[$topic]['controllable']++;
        if (count($out['recent_alerts']) < $limit && ($isCe || $needsR || $score < 70 || !empty($row['controllable']))) {
            $weak = $ev['weak_points'][0] ?? ($ev['overall_feedback'] ?? '');
            $note = mb_substr((string)$weak, 0, 180, 'UTF-8');
            $out['recent_alerts'][] = ['id'=>(int)($row['id']??0),'agent'=>$row['agent_name']?:($row['agent_email']??'Unknown'),'topic'=>$topic,'score'=>round($score),'ce_name'=>$ev['ce_name']??'','needs_review'=>$needsR,'controllable'=>!empty($row['controllable']),'note'=>$note,'closed_at'=>$row['closed_at']??''];
        }
    }
    foreach ($topicAgg as &$t) { $t['avg_score'] = $t['count'] ? round($t['score_total']/$t['count']) : 0; unset($t['score_total']); }
    unset($t);
    $topics = array_values(array_filter($topicAgg, function($t){ return $t['count']>=1 && ($t['avg_score']<80||$t['critical_errors']>0||$t['controllable']>0); }));
    usort($topics, function($a,$b){ if($a['critical_errors']!==$b['critical_errors']) return $b['critical_errors']<=>$a['critical_errors']; if($a['avg_score']!==$b['avg_score']) return $a['avg_score']<=>$b['avg_score']; return $b['count']<=>$a['count']; });
    $out['risky_topics'] = array_slice($topics, 0, 8);
    return $out;
}

// ── dashboard_bootstrap ───────────────────────────────────────────────────────
if ($action === 'dashboard_bootstrap') {
    if (!isTrainerRole($userRole)) J(['ok'=>false,'error'=>'Forbidden']);
    $pageTitle   = $userRole === 'manager' ? 'Manager Dashboard' : ($userRole === 'training_lead' ? 'Training Lead Dashboard' : ($userRole === 'coordinator' ? 'Coordinator Dashboard' : 'Trainer Dashboard'));
    $displayName = $userName ?: explode('@', $userEmail)[0];
    J(['ok'=>true,'userRole'=>$userRole,'pageTitle'=>$pageTitle,'isTrainer'=>in_array($userRole,['trainer','training_lead','coordinator','manager'],true),'isManager'=>$userRole==='manager','isCoord'=>$userRole==='coordinator','displayName'=>$displayName,'userEmail'=>$userEmail,'topics'=>$TOPICS,'moods'=>$MOODS,'channels'=>$CHANNELS]);
}

// ── trainer_data ──────────────────────────────────────────────────────────────
if ($action === 'trainer_data') {
    if (!isTrainerRole($userRole)) J(['ok'=>false,'error'=>'Forbidden']);
    $batches = $db->prepare(
        "SELECT b.*, COUNT(DISTINCT t.id) as trainee_count,
         SUM(CASE WHEN e.csat=1 THEN 1 ELSE 0 END) as total_csat,
         SUM(CASE WHEN e.csat=0 THEN 1 ELSE 0 END) as total_dsat,
         AVG(e.score) as avg_qa
         FROM batches b
         LEFT JOIN trainees t ON t.batch_id=b.id
         LEFT JOIN sessions s ON (s.trainee_id=t.id OR (t.user_id IS NOT NULL AND s.user_id=t.user_id))
         LEFT JOIN evaluations e ON e.session_id=s.id
         WHERE b.created_by=? OR EXISTS (SELECT 1 FROM batch_assignments bt WHERE bt.batch_id=b.id AND bt.trainer_id=?)
         GROUP BY b.id ORDER BY b.created_at DESC"
    );
    $batches->execute([$userId, $userId]);
    $batchList = $batches->fetchAll(PDO::FETCH_ASSOC);
    foreach ($batchList as &$batch) {
        $tr = $db->prepare(
            "SELECT t.*, u.display_name,
             (SELECT COUNT(id) FROM batch_email_log WHERE trainee_id=t.id) as email_sent,
             SUM(CASE WHEN e.csat=1 THEN 1 ELSE 0 END) as csat,
             SUM(CASE WHEN e.csat=0 THEN 1 ELSE 0 END) as dsat,
             COUNT(DISTINCT s.id) as session_count,
             AVG(e.score) as avg_qa
             FROM trainees t
             LEFT JOIN users u ON u.id=t.user_id
             LEFT JOIN sessions s ON (s.trainee_id=t.id OR (t.user_id IS NOT NULL AND s.user_id=t.user_id))
             LEFT JOIN evaluations e ON e.session_id=s.id
             WHERE t.batch_id=? GROUP BY t.id ORDER BY t.name"
        );
        $tr->execute([$batch['id']]);
        $trainees = $tr->fetchAll(PDO::FETCH_ASSOC);
        // Strip internal @training.tabby addresses — expose only the username
        foreach ($trainees as &$trainee) {
            $em = $trainee['email'] ?? '';
            if (substr($em, -15) === '@training.tabby') {
                $trainee['email'] = $trainee['username'] ?? strstr($em, '@', true);
            }
        }
        unset($trainee);
        $batch['trainees'] = $trainees;
    }
    unset($batch);
    J(['ok'=>true,'batches'=>$batchList]);
}

// ── create_batch ──────────────────────────────────────────────────────────────
if ($action === 'create_batch') {
    if (!isTrainerRole($userRole)) J(['ok'=>false,'error'=>'Forbidden']);
    $name = trim($input['name'] ?? '');
    if (!$name) J(['ok'=>false,'error'=>'Batch name required']);
    $traineeCount = max(1, min(30, (int)($input['trainee_count'] ?? 1)));
    $nowFn = isMySQL() ? 'NOW()' : "datetime('now')";
    $db->prepare("INSERT INTO batches (name, created_by, channel, topic, customer_mood, max_tickets, created_at) VALUES (?,?,'chat',NULL,NULL,2,$nowFn)")
       ->execute([$name, $userId]);
    $bid = (int)$db->lastInsertId();
    try { $db->prepare("INSERT INTO batch_assignments (batch_id,trainer_id) VALUES (?,?)")->execute([$bid, $userId]); } catch(Exception $e) {}
    // Find highest existing userN number globally
    $maxNum = 0;
    try {
        $stmt = $db->query("SELECT username FROM trainees WHERE username LIKE 'user%'");
        foreach ($stmt->fetchAll(PDO::FETCH_COLUMN) as $u) {
            if (preg_match('/^user(\d+)$/i', $u, $m)) $maxNum = max($maxNum, (int)$m[1]);
        }
    } catch(Exception $e) {}
    $generatedUsernames = [];
    $debugErrors = [];
    for ($i = 1; $i <= $traineeCount; $i++) {
        try {
            $num           = $maxNum + $i;
            $username      = 'user'.$num;
            $internalEmail = $username.'@training.tabby';
            $displayName   = 'Trainee '.$num;
            // Find or create the user account
            $uq = $db->prepare("SELECT id FROM users WHERE LOWER(email)=?");
            $uq->execute([strtolower($internalEmail)]);
            $ur = $uq->fetch(PDO::FETCH_ASSOC);
            if ($ur) {
                $uid = (int)$ur['id'];
            } else {
                $db->prepare("INSERT INTO users (email, display_name, role) VALUES (?,?,'trainee')")->execute([$internalEmail, $displayName]);
                $uid = (int)$db->lastInsertId();
            }
            $db->prepare("INSERT INTO trainees (user_id, batch_id, name, email, username, access_enabled) VALUES (?,?,?,?,?,1)")->execute([$uid, $bid, $displayName, $internalEmail, $username]);
            $generatedUsernames[] = $username;
        } catch(Exception $e) {
            $debugErrors[] = 'trainee #'.$i.' ('.$username.'): '.$e->getMessage();
            error_log('[TABBY] create_batch trainee #'.$i.' failed: '.$e->getMessage());
        }
    }
    J(['ok'=>true,'batch_id'=>$bid,'usernames'=>$generatedUsernames,
       'debug_count_received'=>$traineeCount,'debug_max_num'=>$maxNum,
       'debug_errors'=>$debugErrors]);
}

// ── update_batch_settings ─────────────────────────────────────────────────────
if ($action === 'update_batch_settings') {
    if (!isTrainerRole($userRole)) J(['ok'=>false,'error'=>'Forbidden']);
    $bid = (int)($input['batch_id']??0);
    $own = $db->prepare("SELECT id FROM batches WHERE id=? AND (created_by=? OR id IN (SELECT batch_id FROM batch_assignments WHERE trainer_id=?))");
    $own->execute([$bid,$userId,$userId]);
    if (!$own->fetch()) J(['ok'=>false,'error'=>'Not authorized']);
    $channel   = in_array($input['channel']??'chat', $CHANNELS) ? $input['channel'] : 'chat';
    $topicsRaw = $input['topics'] ?? ($input['topic'] ?? null);
    $topicJson = null;
    if (is_array($topicsRaw) && count($topicsRaw) > 0) {
        $filtered  = array_values(array_filter($topicsRaw, function($t) use($TOPICS){ return in_array($t,$TOPICS); }));
        $topicJson = count($filtered) > 0 ? json_encode($filtered) : null;
    } elseif (is_string($topicsRaw) && in_array($topicsRaw, $TOPICS)) {
        $topicJson = json_encode([$topicsRaw]);
    }
    $mood   = in_array($input['mood']??'', $MOODS) ? $input['mood'] : null;
    $maxTix = max(1, min(4, (int)($input['max_tickets']??2)));
    $db->prepare("UPDATE batches SET channel=?, topic=?, customer_mood=?, max_tickets=? WHERE id=?")->execute([$channel,$topicJson,$mood,$maxTix,$bid]);
    J(['ok'=>true]);
}

// ── update_trainee_setting ────────────────────────────────────────────────────
if ($action === 'update_trainee_setting') {
    if (!isTrainerRole($userRole)) J(['ok'=>false,'error'=>'Forbidden']);
    $tid   = (int)($input['trainee_id']??0);
    $field = $input['field'] ?? '';
    $val   = $input['value'] ?? '';
    $check = $db->prepare("SELECT t.id FROM trainees t JOIN batches b ON b.id=t.batch_id LEFT JOIN batch_assignments bt ON bt.batch_id=b.id WHERE t.id=? AND (b.created_by=? OR bt.trainer_id=?)");
    $check->execute([$tid,$userId,$userId]);
    if (!$check->fetch()) J(['ok'=>false,'error'=>'Not authorized']);
    if ($field === 'channel') {
        $val = in_array($val, $CHANNELS) ? $val : 'chat';
        $db->prepare("UPDATE trainees SET channel=? WHERE id=?")->execute([$val,$tid]);
    } elseif ($field === 'topic') {
        if (empty($val)) { $val = null; }
        elseif (is_string($val) && strlen($val) > 0 && $val[0] === '[') {
            $decoded  = json_decode($val, true);
            $filtered = is_array($decoded) ? array_values(array_filter($decoded, function($t) use($TOPICS){ return in_array($t,$TOPICS); })) : [];
            $val      = count($filtered) > 0 ? json_encode($filtered) : null;
        } elseif (in_array($val, $TOPICS)) { $val = json_encode([$val]); }
        else { $val = null; }
        $db->prepare("UPDATE trainees SET topic=? WHERE id=?")->execute([$val,$tid]);
    } elseif ($field === 'mood') {
        $val = in_array($val, $MOODS) ? $val : null;
        $db->prepare("UPDATE trainees SET customer_mood=? WHERE id=?")->execute([$val,$tid]);
    } elseif ($field === 'max_tickets') {
        $val = ($val===''||$val===null||$val==='0') ? null : max(1,min(4,(int)$val));
        $db->prepare("UPDATE trainees SET max_tickets=? WHERE id=?")->execute([$val,$tid]);
    } elseif ($field === 'customer_lang') {
        $val = in_array($val, ['AR','EN','Both','']) ? ($val===''?null:$val) : null;
        $db->prepare("UPDATE trainees SET customer_lang=? WHERE id=?")->execute([$val,$tid]);
    } else { J(['ok'=>false,'error'=>'Invalid setting']); }
    J(['ok'=>true]);
}

// ── upload_batch ──────────────────────────────────────────────────────────────
if ($action === 'upload_batch') {
    if (!isTrainerRole($userRole)) J(['ok'=>false,'error'=>'Forbidden']);
    $bid      = (int)($input['batch_id'] ?? 0);
    $trainees = $input['trainees'] ?? [];
    if (!$bid || !is_array($trainees)) J(['ok'=>false,'error'=>'Invalid data']);
    $own = $db->prepare("SELECT id FROM batches WHERE id=? AND (created_by=? OR id IN (SELECT batch_id FROM batch_assignments WHERE trainer_id=?))");
    $own->execute([$bid, $userId, $userId]);
    if (!$own->fetch()) J(['ok'=>false,'error'=>'Not authorized']);
    $added = 0; $skipped = 0;
    foreach ($trainees as $t) {
        $tname = trim($t['name'] ?? '');
        if (!$tname) { $skipped++; continue; }
        $uname         = generateTraineeUsername($tname, $db);
        $internalEmail = $uname.'@training.tabby';
        $ex = $db->prepare("SELECT id FROM trainees WHERE LOWER(name)=? AND batch_id=?");
        $ex->execute([strtolower($tname), $bid]);
        if ($ex->fetch()) { $skipped++; continue; }
        $uq = $db->prepare("SELECT id FROM users WHERE LOWER(email)=?");
        $uq->execute([$internalEmail]);
        $ur = $uq->fetch(PDO::FETCH_ASSOC);
        if (!$ur) {
            $db->prepare("INSERT INTO users (email,display_name,role) VALUES (?,?,'trainee')")->execute([$internalEmail, $tname]);
            $uid = (int)$db->lastInsertId();
        } else { $uid = (int)$ur['id']; }
        $db->prepare("INSERT INTO trainees (user_id,batch_id,name,email,username,access_enabled) VALUES (?,?,?,?,?,1)")->execute([$uid,$bid,$tname,$internalEmail,$uname]);
        $added++;
    }
    J(['ok'=>true,'added'=>$added,'skipped'=>$skipped]);
}

// ── add_trainee_manual ────────────────────────────────────────────────────────
if ($action === 'add_trainee_manual') {
    if (!isTrainerRole($userRole)) J(['ok'=>false,'error'=>'Forbidden']);
    $bid  = (int)($input['batch_id'] ?? 0);
    $name = trim($input['name'] ?? '');
    if (!$bid || !$name) J(['ok'=>false,'error'=>'Batch ID and name required']);
    $own = $db->prepare("SELECT id FROM batches WHERE id=? AND (created_by=? OR id IN (SELECT batch_id FROM batch_assignments WHERE trainer_id=?))");
    $own->execute([$bid, $userId, $userId]);
    if (!$own->fetch()) J(['ok'=>false,'error'=>'Not authorized']);
    $ex = $db->prepare("SELECT id FROM trainees WHERE LOWER(name)=? AND batch_id=?");
    $ex->execute([strtolower($name), $bid]);
    if ($ex->fetch()) J(['ok'=>false,'error'=>'A trainee with this name is already in this batch']);
    $uname         = generateTraineeUsername($name, $db);
    $internalEmail = $uname.'@training.tabby';
    $uq = $db->prepare("SELECT id FROM users WHERE LOWER(email)=?");
    $uq->execute([$internalEmail]);
    $ur = $uq->fetch(PDO::FETCH_ASSOC);
    if (!$ur) {
        $db->prepare("INSERT INTO users (email,display_name,role) VALUES (?,?,'trainee')")->execute([$internalEmail, $name]);
        $uid = (int)$db->lastInsertId();
    } else { $uid = (int)$ur['id']; }
    $db->prepare("INSERT INTO trainees (user_id,batch_id,name,email,username,access_enabled) VALUES (?,?,?,?,?,1)")->execute([$uid,$bid,$name,$internalEmail,$uname]);
    $tid_new = (int)$db->lastInsertId();
    J(['ok'=>true,'trainee_id'=>$tid_new,'username'=>$uname]);
}

// ── remove_trainee ────────────────────────────────────────────────────────────
if ($action === 'remove_trainee') {
    if ($userRole !== 'manager') J(['ok'=>false,'error'=>'Only managers can delete trainees']);
    $tid = (int)($input['trainee_id']??0);
    if (!$tid) J(['ok'=>false,'error'=>'Invalid']);
    $check = $db->prepare("SELECT id FROM trainees WHERE id=? LIMIT 1");
    $check->execute([$tid]);
    if (!$check->fetch()) J(['ok'=>false,'error'=>'Not authorized']);
    $db->prepare("DELETE FROM trainees WHERE id=?")->execute([$tid]);
    J(['ok'=>true]);
}

// ── toggle_access ─────────────────────────────────────────────────────────────
if ($action === 'toggle_access') {
    if (!isTrainerRole($userRole)) J(['ok'=>false,'error'=>'Forbidden']);
    $tid = (int)($input['trainee_id']??0);
    $val = !empty($input['enabled']) ? 1 : 0;
    $check = $db->prepare("SELECT t.id FROM trainees t JOIN batches b ON b.id=t.batch_id LEFT JOIN batch_assignments bt ON bt.batch_id=b.id WHERE t.id=? AND (b.created_by=? OR bt.trainer_id=?)");
    $check->execute([$tid,$userId,$userId]);
    if (!$check->fetch()) J(['ok'=>false,'error'=>'Not authorized']);
    $db->prepare("UPDATE trainees SET access_enabled=? WHERE id=?")->execute([$val,$tid]);
    J(['ok'=>true]);
}

// ── get_reset_requests ────────────────────────────────────────────────────────
if ($action === 'get_reset_requests') {
    if (!isTrainerRole($userRole)) J(['ok'=>false,'error'=>'Forbidden']);
    if ($userRole === 'manager') {
        $q = $db->query("SELECT t.id, t.name, t.username, t.batch_id, b.name AS batch_name FROM trainees t JOIN batches b ON b.id=t.batch_id WHERE t.reset_requested=1 ORDER BY t.name");
    } else {
        $q = $db->prepare("SELECT t.id, t.name, t.username, t.batch_id, b.name AS batch_name FROM trainees t JOIN batches b ON b.id=t.batch_id LEFT JOIN batch_assignments ba ON ba.batch_id=b.id WHERE t.reset_requested=1 AND (b.created_by=? OR ba.trainer_id=?) GROUP BY t.id ORDER BY t.name");
        $q->execute([$userId, $userId]);
    }
    J(['ok'=>true,'requests'=>$q->fetchAll(PDO::FETCH_ASSOC)]);
}

// ── trainer_reset_password ────────────────────────────────────────────────────
if ($action === 'trainer_reset_password') {
    if (!isTrainerRole($userRole)) J(['ok'=>false,'error'=>'Forbidden']);
    $tid = (int)($input['trainee_id'] ?? 0);
    if (!$tid) J(['ok'=>false,'error'=>'Invalid trainee_id']);
    if (!canAccessTrainee($db, $userRole, $userId, $tid)) J(['ok'=>false,'error'=>'Not authorized']);
    $db->prepare("UPDATE trainees SET password_hash=NULL, password_set=0, reset_requested=0, password_token=NULL WHERE id=?")->execute([$tid]);
    J(['ok'=>true]);
}

// ── manager_users ─────────────────────────────────────────────────────────────
if ($action === 'manager_users') {
    if ($userRole !== 'manager') J(['ok'=>false,'error'=>'Forbidden']);
    $rows = $db->query("SELECT id, email, display_name, role, is_admin, COALESCE(last_login,'') AS last_login, COALESCE(last_active,'') AS last_active FROM users ORDER BY display_name, email")->fetchAll(PDO::FETCH_ASSOC);
    J(['ok'=>true,'users'=>$rows]);
}

// ── manager_add_user ──────────────────────────────────────────────────────────
if ($action === 'manager_add_user') {
    if ($userRole !== 'manager') J(['ok'=>false,'error'=>'Forbidden']);
    $email    = strtolower(trim($input['email'] ?? ''));
    $dispName = trim($input['display_name'] ?? '');
    $role_new = trim($input['role'] ?? 'trainer');
    if (!$email || !filter_var($email, FILTER_VALIDATE_EMAIL)) J(['ok'=>false,'error'=>'Valid email required']);
    $allowed = ['trainer','training_lead','coordinator','manager','om','tl','admin'];
    if (!in_array($role_new, $allowed, true)) J(['ok'=>false,'error'=>'Invalid role']);
    $ex = $db->prepare("SELECT id FROM users WHERE LOWER(email)=?");
    $ex->execute([$email]);
    if ($ex->fetchColumn()) J(['ok'=>false,'error'=>'User already exists']);
    $db->prepare("INSERT INTO users (email, display_name, role) VALUES (?,?,?)")->execute([$email, $dispName ?: explode('@',$email)[0], $role_new]);
    J(['ok'=>true,'user_id'=>(int)$db->lastInsertId()]);
}

// ── manager_update_user_role ──────────────────────────────────────────────────
if ($action === 'manager_update_user_role') {
    if ($userRole !== 'manager') J(['ok'=>false,'error'=>'Forbidden']);
    $uid      = (int)($input['user_id'] ?? 0);
    $role_upd = trim($input['role'] ?? '');
    if (!$uid) J(['ok'=>false,'error'=>'user_id required']);
    $allowed = ['trainer','training_lead','coordinator','manager','om','tl','admin','trainee'];
    if (!in_array($role_upd, $allowed, true)) J(['ok'=>false,'error'=>'Invalid role']);
    $db->prepare("UPDATE users SET role=? WHERE id=?")->execute([$role_upd, $uid]);
    J(['ok'=>true]);
}

// ── manager_delete_user ───────────────────────────────────────────────────────
if ($action === 'manager_delete_user') {
    if ($userRole !== 'manager') J(['ok'=>false,'error'=>'Forbidden']);
    $uid = (int)($input['user_id'] ?? 0);
    if (!$uid) J(['ok'=>false,'error'=>'user_id required']);
    if ($uid === $userId) J(['ok'=>false,'error'=>'Cannot delete your own account']);
    $db->prepare("DELETE FROM users WHERE id=?")->execute([$uid]);
    J(['ok'=>true]);
}

// ── manager_data ──────────────────────────────────────────────────────────────
if ($action === 'manager_data') {
    if ($userRole !== 'manager') J(['ok'=>false,'error'=>'Forbidden']);
    try {
        $trainers = $db->prepare(
            "SELECT u.id, u.email, u.display_name, u.role,
             COUNT(DISTINCT b.id) as batch_count, COUNT(DISTINCT t.id) as trainee_count,
             COUNT(DISTINCT CASE WHEN s.status='active' THEN t.id END) as live_trainee_count,
             COUNT(DISTINCT CASE WHEN s.status='completed' THEN s.id END) as completed_session_count,
             SUM(CASE WHEN e.csat=1 THEN 1 ELSE 0 END) as total_csat,
             SUM(CASE WHEN e.csat=0 THEN 1 ELSE 0 END) as total_dsat,
             AVG(e.score) as avg_qa
             FROM users u
             LEFT JOIN batches b ON b.created_by=u.id OR EXISTS (SELECT 1 FROM batch_assignments ba WHERE ba.batch_id=b.id AND ba.trainer_id=u.id)
             LEFT JOIN trainees t ON t.batch_id=b.id
             LEFT JOIN sessions s ON (s.trainee_id=t.id OR (t.user_id IS NOT NULL AND s.user_id=t.user_id))
             LEFT JOIN evaluations e ON e.session_id=s.id
             WHERE u.role IN ('trainer','training_lead','coordinator','manager') OR u.is_admin=1
                OR EXISTS (SELECT 1 FROM batches bx WHERE bx.created_by=u.id)
                OR EXISTS (SELECT 1 FROM batch_assignments bax WHERE bax.trainer_id=u.id)
             GROUP BY u.id, u.email, u.display_name, u.role ORDER BY u.display_name"
        );
        $trainers->execute();
        $trainerRows = $trainers->fetchAll(PDO::FETCH_ASSOC);
    } catch(Exception $e) {
        error_log('[TABBY] manager_data aggregate failed: '.$e->getMessage());
        $qf = $db->query("SELECT id, email, display_name, role, 0 as batch_count, 0 as trainee_count, 0 as live_trainee_count, 0 as completed_session_count, 0 as total_csat, 0 as total_dsat, NULL as avg_qa FROM users WHERE role IN ('trainer','training_lead','coordinator','manager') OR is_admin=1 ORDER BY display_name");
        $trainerRows = $qf ? $qf->fetchAll(PDO::FETCH_ASSOC) : [];
    }
    $openTickets = 0;
    try { $openTickets = (int)$db->query("SELECT COUNT(DISTINCT tk.id) FROM tickets tk JOIN sessions s ON s.id=tk.session_id JOIN trainees t ON (s.trainee_id=t.id OR (t.user_id IS NOT NULL AND s.user_id=t.user_id))")->fetchColumn(); } catch(Exception $e) {}
    $stats = ['trainer_count'=>count($trainerRows),'trainee_count'=>0,'live_trainee_count'=>0,'completed_session_count'=>0,'total_csat'=>0,'total_dsat'=>0,'open_ticket_count'=>$openTickets,'avg_qa'=>null];
    $qaTotal = 0; $qaCount = 0;
    foreach ($trainerRows as $tr) {
        $stats['trainee_count']           += (int)($tr['trainee_count']??0);
        $stats['live_trainee_count']      += (int)($tr['live_trainee_count']??0);
        $stats['completed_session_count'] += (int)($tr['completed_session_count']??0);
        $stats['total_csat']              += (int)($tr['total_csat']??0);
        $stats['total_dsat']              += (int)($tr['total_dsat']??0);
        if (!empty($tr['avg_qa'])) { $qaTotal += (float)$tr['avg_qa']; $qaCount++; }
    }
    if ($qaCount > 0) $stats['avg_qa'] = $qaTotal / $qaCount;
    $qi = managerQaInsights($db);
    $stats['critical_error_count']    = $qi['critical_error_count'];
    $stats['guardrail_review_count']  = $qi['guardrail_review_count'];
    $stats['controllable_count']      = $qi['controllable_count'];
    J(['ok'=>true,'trainers'=>$trainerRows,'stats'=>$stats,'qa_insights'=>$qi]);
}

// ── manager_trainer_detail ────────────────────────────────────────────────────
if ($action === 'manager_trainer_detail') {
    if ($userRole !== 'manager') J(['ok'=>false,'error'=>'Forbidden']);
    $trainerId    = (int)($input['trainer_id'] ?? 0);
    $trainerEmail = strtolower(trim($input['trainer_email'] ?? ''));
    if (!$trainerId && !$trainerEmail) J(['ok'=>false,'error'=>'Missing trainer_id']);
    $trainerSql  = "SELECT id, email, display_name, role, last_login FROM users WHERE " . ($trainerId ? "id=?" : "LOWER(email)=?") . " AND (role IN ('trainer','training_lead','coordinator','manager') OR is_admin=1 OR EXISTS (SELECT 1 FROM batches b WHERE b.created_by=users.id) OR EXISTS (SELECT 1 FROM batch_assignments ba WHERE ba.trainer_id=users.id)) LIMIT 1";
    $trainerStmt = $db->prepare($trainerSql);
    $trainerStmt->execute([$trainerId ?: $trainerEmail]);
    $trainer = $trainerStmt->fetch(PDO::FETCH_ASSOC);
    if (!$trainer) J(['ok'=>false,'error'=>'Trainer not found']);
    $trainerId = (int)$trainer['id'];
    $scope  = trainerScopeSql('b');
    $bStmt  = $db->prepare("SELECT b.*, COUNT(DISTINCT t.id) as trainee_count, SUM(CASE WHEN e.csat=1 THEN 1 ELSE 0 END) as total_csat, SUM(CASE WHEN e.csat=0 THEN 1 ELSE 0 END) as total_dsat, AVG(e.score) as avg_qa FROM batches b LEFT JOIN trainees t ON t.batch_id=b.id LEFT JOIN sessions s ON (s.trainee_id=t.id OR (t.user_id IS NOT NULL AND s.user_id=t.user_id)) LEFT JOIN evaluations e ON e.session_id=s.id WHERE $scope GROUP BY b.id, b.name, b.created_by, b.channel, b.topic, b.customer_mood, b.max_tickets, b.created_at ORDER BY b.created_at DESC");
    $bStmt->execute([$trainerId, $trainerId]);
    $batchRows = $bStmt->fetchAll(PDO::FETCH_ASSOC);
    $tStmt = $db->prepare("SELECT t.*, b.name as batch_name, u.display_name, u.last_login, (SELECT COUNT(id) FROM batch_email_log bel WHERE bel.trainee_id=t.id) as email_sent, (SELECT COUNT(DISTINCT sx.id) FROM sessions sx WHERE sx.trainee_id=t.id OR (t.user_id IS NOT NULL AND sx.user_id=t.user_id)) as session_count, (SELECT COUNT(DISTINCT sx.id) FROM sessions sx WHERE (sx.trainee_id=t.id OR (t.user_id IS NOT NULL AND sx.user_id=t.user_id)) AND sx.status='active') as active_session_count, (SELECT COUNT(DISTINCT tk.id) FROM tickets tk JOIN sessions sx ON sx.id=tk.session_id WHERE sx.trainee_id=t.id OR (t.user_id IS NOT NULL AND sx.user_id=t.user_id)) as open_ticket_count, (SELECT SUM(CASE WHEN ex.csat=1 THEN 1 ELSE 0 END) FROM evaluations ex JOIN sessions sx ON sx.id=ex.session_id WHERE sx.trainee_id=t.id OR (t.user_id IS NOT NULL AND sx.user_id=t.user_id)) as csat, (SELECT SUM(CASE WHEN ex.csat=0 THEN 1 ELSE 0 END) FROM evaluations ex JOIN sessions sx ON sx.id=ex.session_id WHERE sx.trainee_id=t.id OR (t.user_id IS NOT NULL AND sx.user_id=t.user_id)) as dsat, (SELECT AVG(ex.score) FROM evaluations ex JOIN sessions sx ON sx.id=ex.session_id WHERE sx.trainee_id=t.id OR (t.user_id IS NOT NULL AND sx.user_id=t.user_id)) as avg_qa, (SELECT sx.status FROM sessions sx WHERE sx.trainee_id=t.id OR (t.user_id IS NOT NULL AND sx.user_id=t.user_id) ORDER BY sx.id DESC LIMIT 1) as latest_session_status, (SELECT sx.tickets_done FROM sessions sx WHERE sx.trainee_id=t.id OR (t.user_id IS NOT NULL AND sx.user_id=t.user_id) ORDER BY sx.id DESC LIMIT 1) as latest_tickets_done FROM trainees t JOIN batches b ON b.id=t.batch_id LEFT JOIN users u ON u.id=t.user_id WHERE $scope ORDER BY b.created_at DESC, t.name ASC");
    $tStmt->execute([$trainerId, $trainerId]);
    $traineeRows = $tStmt->fetchAll(PDO::FETCH_ASSOC);
    $stats = ['trainee_count'=>count($traineeRows),'live_trainee_count'=>0,'open_ticket_count'=>0,'total_csat'=>0,'total_dsat'=>0,'avg_qa'=>null];
    $qaTotal = 0; $qaCount = 0;
    foreach ($traineeRows as $tr) {
        if ((int)($tr['active_session_count']??0) > 0 || ($tr['latest_session_status']??'') === 'active') $stats['live_trainee_count']++;
        $stats['open_ticket_count'] += (int)($tr['open_ticket_count']??0);
        $stats['total_csat']        += (int)($tr['csat']??0);
        $stats['total_dsat']        += (int)($tr['dsat']??0);
        if (!empty($tr['avg_qa'])) { $qaTotal += (float)$tr['avg_qa']; $qaCount++; }
    }
    if ($qaCount > 0) $stats['avg_qa'] = $qaTotal / $qaCount;
    J(['ok'=>true,'trainer'=>$trainer,'batches'=>$batchRows,'trainees'=>$traineeRows,'stats'=>$stats]);
}

// ── live_ticket ───────────────────────────────────────────────────────────────
if ($action === 'live_ticket') {
    if (!isTrainerRole($userRole)) J(['ok'=>false,'error'=>'Forbidden']);
    $tid_lt = (int)($input['trainee_id'] ?? 0);
    if (!$tid_lt) J(['ok'=>false,'error'=>'Missing trainee_id']);
    if (!canAccessTrainee($db, $userRole, $userId, $tid_lt)) J(['ok'=>false,'error'=>'Not authorized']);
    $check = $db->prepare("SELECT tr.user_id, tr.name, tr.email FROM trainees tr WHERE tr.id=?");
    $check->execute([$tid_lt]);
    $trainee_lt = $check->fetch(PDO::FETCH_ASSOC);
    if (!$trainee_lt) J(['ok'=>false,'error'=>'Trainee not found']);
    $uid_lt = $trainee_lt['user_id'];
    if (!$uid_lt && !empty($trainee_lt['email'])) {
        $uq = $db->prepare("SELECT id FROM users WHERE LOWER(email)=? LIMIT 1");
        $uq->execute([strtolower($trainee_lt['email'])]);
        $ur = $uq->fetch(PDO::FETCH_ASSOC);
        if ($ur) { $uid_lt = $ur['id']; $db->prepare("UPDATE trainees SET user_id=? WHERE id=?")->execute([$uid_lt, $tid_lt]); }
    }
    if (!$uid_lt) J(['ok'=>false,'error'=>'Trainee has not logged in yet','name'=>$trainee_lt['name']]);
    $sess = $db->prepare("SELECT * FROM sessions WHERE user_id=? AND status IN ('active','completed') ORDER BY id DESC LIMIT 1");
    $sess->execute([$uid_lt]);
    $session_lt = $sess->fetch(PDO::FETCH_ASSOC);
    if (!$session_lt) J(['ok'=>false,'error'=>'No active session','name'=>$trainee_lt['name']]);
    $tix = $db->prepare("SELECT *, 'open' AS status FROM tickets WHERE session_id=? ORDER BY ticket_index ASC");
    $tix->execute([$session_lt['id']]);
    $openTix = $tix->fetchAll(PDO::FETCH_ASSOC);
    foreach ($openTix as &$tk) { $tk['conversation'] = json_decode($tk['conversation'], true) ?: []; $tk['evaluation'] = null; }
    unset($tk);
    $evStmt = $db->prepare("SELECT *, 'closed' AS status FROM evaluations WHERE session_id=? ORDER BY ticket_index ASC");
    $evStmt->execute([$session_lt['id']]);
    $closedTix = $evStmt->fetchAll(PDO::FETCH_ASSOC);
    foreach ($closedTix as &$tk) { $tk['conversation'] = json_decode($tk['conversation'], true) ?: []; $tk['evaluation'] = $tk['evaluation'] ? json_decode($tk['evaluation'], true) : null; }
    unset($tk);
    $allTix = array_merge($openTix, $closedTix);
    usort($allTix, function($a,$b){ return (int)$a['ticket_index'] - (int)$b['ticket_index']; });
    J(['ok'=>true,'trainee'=>$trainee_lt,'session'=>$session_lt,'tickets'=>$allTix]);
}

// ── reset_trainee_tickets ─────────────────────────────────────────────────────
if ($action === 'reset_trainee_tickets') {
    if ($userRole !== 'manager') J(['ok'=>false,'error'=>'Only managers can reset trainee tickets']);
    $traineeId_rt = (int)($input['trainee_id'] ?? 0);
    if (!$traineeId_rt) J(['ok'=>false,'error'=>'Missing trainee_id']);
    if (!canAccessTrainee($db, $userRole, $userId, $traineeId_rt)) J(['ok'=>false,'error'=>'Not authorized']);
    $c = $db->prepare("SELECT tr.user_id FROM trainees tr WHERE tr.id=? LIMIT 1");
    $c->execute([$traineeId_rt]);
    $trow = $c->fetch(PDO::FETCH_ASSOC);
    if (!$trow) J(['ok'=>false,'error'=>'Trainee not found.']);
    $tuid = (int)($trow['user_id'] ?? 0);
    if (!$tuid) J(['ok'=>false,'error'=>'Trainee has not logged in yet.']);
    $sr = $db->prepare("SELECT id FROM sessions WHERE user_id=? AND status IN ('active','completed') ORDER BY id DESC LIMIT 1");
    $sr->execute([$tuid]);
    $sid = $sr->fetchColumn();
    if ($sid) {
        $db->prepare("DELETE FROM tickets WHERE session_id=? AND user_id=?")->execute([$sid, $tuid]);
        $db->prepare("DELETE FROM evaluations WHERE session_id=? AND user_id=?")->execute([$sid, $tuid]);
        $db->prepare("UPDATE sessions SET tickets_done=0, overall_score=NULL, status='active', completed_at=NULL, csat_rating=NULL WHERE id=?")->execute([$sid]);
    }
    J(['ok'=>true,'message'=>'Tickets reset successfully.']);
}

// ── delete_trainee_tickets ────────────────────────────────────────────────────
if ($action === 'delete_trainee_tickets') {
    if ($userRole !== 'manager') J(['ok'=>false,'error'=>'Only managers can delete trainee tickets']);
    $traineeId_dt = (int)($input['trainee_id'] ?? 0);
    if (!$traineeId_dt) J(['ok'=>false,'error'=>'Missing trainee_id']);
    if (!canAccessTrainee($db, $userRole, $userId, $traineeId_dt)) J(['ok'=>false,'error'=>'Not authorized']);
    $c = $db->prepare("SELECT tr.user_id FROM trainees tr WHERE tr.id=? LIMIT 1");
    $c->execute([$traineeId_dt]);
    $trow = $c->fetch(PDO::FETCH_ASSOC);
    if (!$trow) J(['ok'=>false,'error'=>'Trainee not found.']);
    $tuid = (int)($trow['user_id'] ?? 0);
    if (!$tuid) J(['ok'=>false,'error'=>'Trainee has not logged in yet.']);
    $sr = $db->prepare("SELECT id FROM sessions WHERE user_id=? AND status IN ('active','completed') ORDER BY id DESC LIMIT 1");
    $sr->execute([$tuid]);
    $sid = $sr->fetchColumn();
    if ($sid) {
        $db->prepare("DELETE FROM tickets WHERE session_id=? AND user_id=?")->execute([$sid, $tuid]);
        $db->prepare("DELETE FROM evaluations WHERE session_id=? AND user_id=?")->execute([$sid, $tuid]);
        $db->prepare("UPDATE sessions SET tickets_done=0, overall_score=NULL, status='active', completed_at=NULL, csat_rating=NULL WHERE id=?")->execute([$sid]);
    }
    J(['ok'=>true,'message'=>'Ticket history deleted successfully.']);
}

// ── send_message ──────────────────────────────────────────────────────────────
if ($action === 'send_message') {
    if ($userRole !== 'manager') J(['ok'=>false,'error'=>'Only managers can send messages']);
    $toEmail = strtolower(trim($input['to_email'] ?? ''));
    $toName  = trim($input['to_name'] ?? '');
    $body    = trim($input['body'] ?? '');
    if (!$toEmail || !$body) J(['ok'=>false,'error'=>'Missing to_email or body']);
    $db->prepare("INSERT INTO messages (from_email,from_name,to_email,body,is_announcement) VALUES (?,?,?,?,0)")->execute([$userEmail,$userName,$toEmail,$body]);
    J(['ok'=>true]);
}

// ── send_announcement ─────────────────────────────────────────────────────────
if ($action === 'send_announcement') {
    if ($userRole !== 'manager') J(['ok'=>false,'error'=>'Only managers can send announcements']);
    $body = trim($input['body'] ?? '');
    if (!$body) J(['ok'=>false,'error'=>'Missing body']);
    $db->prepare("INSERT INTO messages (from_email,from_name,to_email,body,is_announcement) VALUES (?,?,NULL,?,1)")->execute([$userEmail,$userName,$body]);
    J(['ok'=>true]);
}

// ── get_inbox_manager ─────────────────────────────────────────────────────────
if ($action === 'get_inbox_manager') {
    if ($userRole !== 'manager') J(['ok'=>false,'error'=>'Only managers can view this']);
    $msgs = $db->prepare("SELECT id,from_email,from_name,to_email,body,is_announcement,created_at FROM messages WHERE from_email=? ORDER BY id DESC LIMIT 50");
    $msgs->execute([$userEmail]);
    $rows = $msgs->fetchAll(PDO::FETCH_ASSOC);
    foreach ($rows as &$msg) {
        $rq = $db->prepare("SELECT from_email,from_name,body,created_at FROM message_replies WHERE message_id=? ORDER BY id ASC");
        $rq->execute([$msg['id']]);
        $msg['replies'] = $rq->fetchAll(PDO::FETCH_ASSOC);
    }
    unset($msg);
    J(['ok'=>true,'messages'=>$rows]);
}

// ── get_online_trainees ───────────────────────────────────────────────────────
if ($action === 'get_online_trainees') {
    if ($userRole !== 'manager') J(['ok'=>false,'error'=>'Only managers can view this']);
    $cutoff = isMySQL() ? "DATE_SUB(NOW(), INTERVAL 10 MINUTE)" : "datetime('now','-10 minutes')";
    $q = $db->query("SELECT u.id, u.display_name AS name, u.email FROM users u JOIN trainees tr ON tr.user_id=u.id WHERE u.last_active >= $cutoff ORDER BY u.display_name ASC");
    J(['ok'=>true,'trainees'=>$q->fetchAll(PDO::FETCH_ASSOC)]);
}

// ---------------------------------------------------------------------------
// 10. AUTHENTICATED ROUTES
// ---------------------------------------------------------------------------

// start_session — find or create an active training session.
// Critical behaviour: if an agent has open tickets and logs out then back in,
// they MUST get the same session back so their work is not lost.
if ($action === 'start_session') {
    // Look for any active session that still has open tickets
    $stmt = $db->prepare(
        "SELECT s.id, s.tickets_done, COUNT(tk.id) AS open_count
         FROM sessions s
         LEFT JOIN tickets tk ON tk.session_id = s.id AND tk.status = 'open'
         WHERE s.user_id = ? AND s.status = 'active'
         GROUP BY s.id, s.tickets_done
         ORDER BY s.id DESC
         LIMIT 1"
    );
    $stmt->execute([$userId]);
    $existing = $stmt->fetch();

    if ($existing) {
        // Validate: if the session has any ticket with a topic outside the locked
        // scenario pool, close it so the trainee gets a fresh correct session.
        $lockedTopics = [
            'Customer asking why their purchase was not approved at checkout',
            'Customer asking why their account is blocked and cannot make purchases',
        ];
        $placeholders = implode(',', array_fill(0, count($lockedTopics), '?'));
        $staleCheck = $db->prepare(
            "SELECT COUNT(*) FROM tickets
             WHERE session_id=? AND topic NOT IN ($placeholders)"
        );
        $staleCheck->execute(array_merge([(int)$existing['id']], $lockedTopics));
        $staleCount = (int)$staleCheck->fetchColumn();

        if ($staleCount > 0) {
            // Stale session — close it and fall through to create a fresh one
            $db->prepare("UPDATE tickets SET status='closed' WHERE session_id=? AND status='open'")
               ->execute([(int)$existing['id']]);
            $db->prepare("UPDATE sessions SET status='closed' WHERE id=?")
               ->execute([(int)$existing['id']]);
        } else {
            // Session is valid — reuse it.
            if ($traineeId > 0) {
                $db->prepare("UPDATE sessions SET trainee_id=? WHERE id=? AND (trainee_id IS NULL OR trainee_id=0)")
                   ->execute([$traineeId, $existing['id']]);
            }
            $maxTix = resolveMaxTickets($db, $userId);
            J([
                'ok'=>true,
                'session_id'=>(int)$existing['id'],
                'resumed'=>(int)$existing['open_count'] > 0,
                'tickets_done'=>(int)($existing['tickets_done'] ?? 0),
                'next_ticket_index'=>min($maxTix, ((int)($existing['tickets_done'] ?? 0)) + 1),
                'max_tickets'=>$maxTix,
            ]);
        }
    }

    // No active session — create a fresh one
    $db->prepare("INSERT INTO sessions (user_id, trainee_id) VALUES (?,?)")->execute([$userId, $traineeId ?: null]);
    $sid    = $db->lastInsertId();
    $maxTix = resolveMaxTickets($db, $userId);
    $db->prepare("UPDATE users SET total_sessions = total_sessions + 1 WHERE id=?")->execute([$userId]);
    J(['ok'=>true,'session_id'=>(int)$sid,'resumed'=>false,'tickets_done'=>0,'next_ticket_index'=>1,'max_tickets'=>$maxTix]);
}


// generate_ticket — either return an existing open ticket (after re-login) or
// generate a brand-new AI customer ticket for the given ticket_index.
if ($action === 'generate_ticket') {
    $sessionId   = (int)($input['session_id']   ?? 0);
    $requestedTicketIndex = (int)($input['ticket_index'] ?? 0);

    $stmt = $db->prepare("SELECT * FROM sessions WHERE id=? AND user_id=? AND status='active'");
    $stmt->execute([$sessionId, $userId]);
    $session = $stmt->fetch();
    if (!$session) J(['ok'=>false,'error'=>'Session not found or expired.']);

    $ticketIndex = $requestedTicketIndex > 0
        ? max(1, min(4, $requestedTicketIndex))
        : max(1, min(4, ((int)$session['tickets_done']) + 1));

    $maxTix = resolveMaxTickets($db, $userId);

    if ((int)$session['tickets_done'] >= $maxTix) {
        J(['ok'=>false,'error'=>'Session complete.']);
    }

    // Check for an existing open ticket at this index — happens on re-login/resume
    $existing = $db->prepare(
        "SELECT * FROM tickets WHERE session_id=? AND user_id=? AND status='open' AND ticket_index=? LIMIT 1"
    );
    $existing->execute([$sessionId, $userId, $ticketIndex]);
    $ticket = $existing->fetch();

    if ($ticket) {
        // Agent is resuming — return the exact ticket they left off with
        $ticket['conversation'] = json_decode($ticket['conversation'], true) ?? [];
        $ticket['order_seed']   = json_decode($ticket['order_seed'],   true) ?? null;
        J(['ok'=>true,'ticket'=>$ticket,'resumed'=>true]);
    }

    // Before generating a new ticket at this index, make sure it was not already evaluated.
    // Without this check a refresh after closing ticket 1 would create a duplicate ticket 1.
    $alreadyDone = $db->prepare(
        "SELECT id FROM evaluations WHERE session_id=? AND ticket_index=? LIMIT 1"
    );
    $alreadyDone->execute([$sessionId, $ticketIndex]);
    if ($alreadyDone->fetch()) {
        J(['ok'=>false,'error'=>'This ticket has already been evaluated in this session.']);
    }

    // ---- Generate a new ticket ----

    $isEnglish = ($ticketIndex === 2); // default: ticket 1 = AR, ticket 2 = EN

    // Trainer language override takes precedence
    try {
        $langRow = $db->prepare("SELECT customer_lang FROM trainees WHERE user_id=? LIMIT 1");
        $langRow->execute([$userId]);
        $langOverride = ($langRow->fetchColumn()) ?: '';
        if ($langOverride === 'EN')   $isEnglish = true;
        elseif ($langOverride === 'AR')   $isEnglish = false;
        elseif ($langOverride === 'Both') $isEnglish = (bool)random_int(0, 1);
    } catch (Exception $e) { /* column not yet migrated — use default */ }
    $isFemale  = (bool)random_int(0, 1);

    // Scenario-locked topic pool — only two training scenarios are active.
    $scenarioTopics = [
        'Customer asking why their purchase was not approved at checkout',
        'Customer asking why their account is blocked and cannot make purchases',
    ];
    $topicsAr = $scenarioTopics;
    $topicsEn = $scenarioTopics;

    // Pick topic and mood (weighted toward frustrated/confused — more realistic)
    $moods   = ['angry','frustrated','confused','calm','urgent','sad','sarcastic'];
    $weights = [2,3,3,2,2,1,1];
    $pool    = $isEnglish ? $topicsEn : $topicsAr;
    $topic   = $pool[array_rand($pool)];

    $roll = random_int(0, array_sum($weights) - 1);
    $mood = 'frustrated';
    $cum  = 0;
    foreach ($weights as $i => $w) {
        $cum += $w;
        if ($roll < $cum) { $mood = $moods[$i]; break; }
    }

    // Trainer/batch overrides take precedence over random topic/mood
    try {
        $q = $db->prepare(
            "SELECT t.topic AS t_tp, t.customer_mood AS t_md, b.topic AS b_tp, b.customer_mood AS b_md
             FROM trainees t JOIN batches b ON b.id = t.batch_id
             WHERE t.user_id = ? LIMIT 1"
        );
        $q->execute([$userId]);
        $overrides = $q->fetch();
        if ($overrides) {
            $rawTopic = $overrides['t_tp'] ?: $overrides['b_tp'];
            if (!empty($rawTopic)) {
                $arr   = json_decode($rawTopic, true);
                $topic = (is_array($arr) && $arr) ? $arr[array_rand($arr)] : $rawTopic;
            }
            $rawMood = $overrides['t_md'] ?: $overrides['b_md'];
            if (!empty($rawMood)) $mood = strtolower($rawMood);
        }
    } catch (Exception $e) { /* no batch — use random */ }

    // Build customer identity
    if ($isEnglish) {
        $names         = ['Eslam Badwy', 'Mohamed Almuaibed'];
        $customerName  = $names[array_rand($names)];
        $customerTitle = 'sir';
    } else {
        $maleFirst   = ['عبدالله','محمد','أحمد','سلطان','فيصل','خالد','ناصر','سعود','بندر','تركي','وليد','ماجد','يوسف','إبراهيم','عمر'];
        $femaleFirst = ['نورة','سارة','ليلى','ريم','منى','دانة','هيا','فاطمة','أميرة','رهف','غلا','جواهر','لجين','شهد','مها'];
        $lastNames   = ['العتيبي','الغامدي','الشمري','القحطاني','الزهراني','الدوسري','الحربي','المطيري','العنزي','السبيعي'];
        $first         = $isFemale ? $femaleFirst[array_rand($femaleFirst)] : $maleFirst[array_rand($maleFirst)];
        $customerName  = $first . ' ' . $lastNames[array_rand($lastNames)];
        $customerTitle = $isFemale ? 'أختي' : 'أخوي';
    }

    // Personality profiles — realistic behaviours per mood
    $personalityAr = [
        'angry'      => 'عميل غاضب جداً. رسائله قصيرة وحادة. يستخدم: "مو معقول"، "ما أتوقع"، "هذا مو عدل". إذا قالك الموظف راجع المتجر: يرد بحدة "راجعت المتجر وما ردوا، عشان كذا جيت لكم!" لا يقبل بسهولة أي رد ما يحل مشكلته مباشرة.',
        'frustrated' => 'عميل محبط جرب كل شي وما نجح. يشرح بتفصيل كل خطوة جربها. إذا قيل له راجع المتجر: "واللهي راسلتهم مرتين وما جاوبوا، وأنتم تقولون نفس الكلام". يكرر نفس المشكلة بصياغات مختلفة.',
        'confused'   => 'عميل محتار ما يفهم ايش صار. يسأل أسئلة كثيرة. لما يسمع "راجع المتجر": "بس أنا دفعت من تابي، مو المفروض تابي تحل؟ ما فهمت ليش المتجر هو المسؤول".',
        'calm'       => 'عميل هادئ ومؤدب لكن واضح في طلبه. لما يسمع "راجع المتجر": يسأل بأدب "حسناً، هل ممكن تساعدني أنت في التواصل معهم أو تتابع معهم من جهتكم؟"',
        'urgent'     => 'عميل عنده ضغط وقت. يكرر "الحين"، "ضروري", "عاجل". لما يُحال للمتجر: "ما عندي وقت أنتظر المتجر، المبلغ محتاجه اليوم!"',
        'sad'        => 'عميل حاسس بالعجز والإهمال. يعبر بهدوء عن إحباطه. لما يُحال للمتجر: "تعبت من التنقل بين المتجر وتابي، كل واحد يقول روح للثاني، ما أعرف وين أروح".',
        'sarcastic'  => 'عميل ساخر. لما يُحال للمتجر: "آه طبعاً، روح للمتجر، والمتجر يقول روح لتابي، ودورة كاملة ما تنتهي. ممتاز والله".',
    ];
    $personalityEn = [
        'angry'      => 'Very angry customer. Short sharp messages. Uses: This is unacceptable, I want this fixed NOW. If agent says contact the merchant: I already contacted them and they NEVER replied! That is why I am here!',
        'frustrated' => 'Frustrated customer who has tried everything. Explains every step they already took. If told to contact merchant: I messaged them TWICE and got nothing back. You are telling me the same thing they did.',
        'confused'   => 'Confused customer. Asks many questions. When told to contact merchant: But I paid through Tabby, should Tabby not be responsible? I do not understand why the merchant is who I have to deal with.',
        'calm'       => 'Polite and composed but firm. When told to contact merchant: I understand, but is there anything you can do from your end to follow up with them?',
        'urgent'     => 'Customer with real time pressure. Repeats urgent, right now, today. When redirected to merchant: I do not have time to wait for the merchant, I need this resolved TODAY.',
        'sad'        => 'Helpless and worn down. When redirected to merchant: I have been going back and forth between you and the merchant for days. Nobody takes responsibility.',
        'sarcastic'  => 'Mildly sarcastic. When told to contact merchant: Oh great, so you send me to the merchant, they send me back to you. Love this system.',
    ];
    $personality = $isEnglish ? ($personalityEn[$mood] ?? '') : ($personalityAr[$mood] ?? '');

    // Seed the two merchants and order amounts that the AI customer knows about.
    // These are also stored in order_seed so the product tab shows the same data.
    $merchantList = ['Laverne','SHEIN','Knoz Elhekma','Arabian Oud','Amazon.sa','Noon.com','NAMSHI','Sayyar','H&M','Temu','MAX','Style shake'];
    $m1           = $merchantList[array_rand($merchantList)];
    do { $m2 = $merchantList[array_rand($merchantList)]; } while ($m2 === $m1);
    $amt1   = number_format(rand(50, 500) + rand(0, 99) / 100, 2);
    $amt2   = number_format(rand(50, 300) + rand(0, 99) / 100, 2);
    $states = ['Paid', 'Overdue', 'Open'];
    $st1    = $states[array_rand($states)];

    $merchantCtxEn = "Your orders:\n- Order at {$m1}: SAR {$amt1} — Status: {$st1}\n- Order at {$m2}: SAR {$amt2} — Status: Paid\nIMPORTANT: Tabby is a PAYMENT METHOD only. Returns and refunds go through the MERCHANT ({$m1}), not Tabby directly.";
    $merchantCtxAr = "طلباتك:\n- طلب من {$m1}: ﷼{$amt1} — الحالة: {$st1}\n- طلب من {$m2}: ﷼{$amt2} — الحالة: مدفوع\nمهم: تابي هي وسيلة دفع فقط. الإرجاع يتم عبر المتجر ({$m1}) مباشرة.";
    $merchantCtx   = $isEnglish ? $merchantCtxEn : $merchantCtxAr;

    $attachRulesEn = "ATTACHMENT / INFO REQUEST RULES:\n"
        . "- If you mention sending a file, you MUST simulate it inline: [Screenshot attached — shows payment error]\n"
        . "- If providing email/phone, write the actual fake value: e.g. my email is ahmed.test99@gmail.com\n"
        . "- NEVER say 'I sent it' without including [Attachment: filename.ext] in the same message\n"
        . "- If you don't have the info yet, say you'll look — then provide it in your NEXT reply\n";
    $attachRulesAr = "قواعد الإرفاقات:\n"
        . "- إذا ذكرت أنك سترسل ملفاً، حاكيه في نفس الرسالة: [صورة مرفقة — تظهر رسالة الخطأ]\n"
        . "- إذا قدّمت إيميل أو جوال، اكتب القيمة الفعلية: مثلاً إيميلي هو test@gmail.com\n"
        . "- لا تقل 'أرسلت' دون [مرفق: اسم_الملف] في نفس الرسالة\n"
        . "- إذا ما عندك المعلومة الحين، قل إنك ستبحث — ثم قدّمها في الرد التالي\n";

    if ($isEnglish) {
        $sys = "You are roleplaying as a REAL customer contacting Tabby customer support.\n"
             . "Your name: {$customerName}\nYour issue: {$topic}\nYour personality: {$personality}\n"
             . "{$merchantCtx}\n\n" . getRealScenarioGuidance() . "\n\n" . $attachRulesEn
             . "\nRULES:\n"
             . "1. English ONLY — natural conversational English\n"
             . "2. Use the actual merchant name from above\n"
             . "3. Opening message only — 2-3 sentences maximum\n"
             . "4. Start directly — no 'Customer:' prefix\n"
             . "5. Show mood through words, not by describing it\n"
             . "6. NEVER introduce yourself by name — the agent already knows your name\n"
             . "7. NEVER mention any kind of fees — Tabby does not charge any fees (no late fees, no collection fees, no processing fees)\n"
             . "8. KSA currency only: use SAR or Saudi riyal. NEVER use AED, dirham, UAE, or Emirati currency.\n"
             . "9. Output ONLY the customer message";
    } else {
        $sys = "أنت تلعب دور عميل حقيقي يتواصل مع خدمة عملاء تابي.\n"
             . "اسمك: {$customerName}\nمشكلتك: {$topic}\nشخصيتك: {$personality}\n"
             . "{$merchantCtx}\n\n" . getRealScenarioGuidance() . "\n\n" . $attachRulesAr
             . "\nقواعد صارمة:\n"
             . "1. اللهجة الخليجية السعودية العامية فقط\n"
             . "2. لا فصحى — كأنك تكتب واتساب\n"
             . "3. استخدم اسم المتجر الفعلي\n"
             . "4. رسالة افتتاحية فقط — 2-3 جمل\n"
             . "5. ابدأ مباشرة — لا 'Customer:'\n"
             . "6. لا تذكر اسمك أبداً — الموظف يعرف اسمك مسبقاً\n"
             . "7. لا تذكر أي رسوم أبداً — تابي لا تفرض أي رسوم من أي نوع\n"
             . "8. اكتب الرسالة فقط";
    }

    $openPrompt = $isEnglish
        ? 'Write your opening message to customer support.'
        : 'اكتب رسالتك الافتتاحية لخدمة العملاء بالعامية السعودية.';

    $result = callCustomerAI($sys, [['role'=>'user','content'=>$openPrompt]], 350);
    if (isset($result['error'])) J(['ok'=>false,'error'=>$result['error']]);

    $orderSeed = [
        ['merchant'=>$m1,'amount'=>$amt1,'status'=>$st1],
        ['merchant'=>$m2,'amount'=>$amt2,'status'=>'Paid'],
    ];
    $customerOpening = sanitizeCustomerSimulationText($result['text']);
    $conv = json_encode([['role'=>'customer','content'=>$customerOpening,'ts'=>date('H:i')]]);

    $db->prepare(
        "INSERT INTO tickets
         (session_id, user_id, ticket_index, topic, mood, customer_name, conversation, order_seed, status)
         VALUES (?,?,?,?,?,?,?,?,'open')"
    )->execute([
        $sessionId, $userId, $ticketIndex, $topic, $mood,
        $customerName, $conv, json_encode($orderSeed),
    ]);
    $ticketId = $db->lastInsertId();

    J(['ok'=>true,'ticket'=>[
        'id'            => (int)$ticketId,
        'session_id'    => (int)$sessionId,
        'ticket_index'  => $ticketIndex,
        'topic'         => $topic,
        'mood'          => $mood,
        'customer_name' => $customerName,
        'customer_title'=> $customerTitle,
        'order_seed'    => $orderSeed,
        'conversation'  => [['role'=>'customer','content'=>$customerOpening,'ts'=>date('H:i')]],
        'status'        => 'open',
        'resumed'       => false,
    ]]);
}


// agent_reply — process the agent's message and generate the AI customer response.
if ($action === 'agent_reply') {
    $ticketId = (int)($input['ticket_id'] ?? 0);
    $agentMsg = trim($input['message'] ?? '');
    if (!$ticketId || !$agentMsg) J(['ok'=>false,'error'=>'Missing ticket_id or message.']);

    $stmt = $db->prepare("SELECT * FROM tickets WHERE id=? AND user_id=? AND status='open'");
    $stmt->execute([$ticketId, $userId]);
    $ticket = $stmt->fetch();
    if (!$ticket) J(['ok'=>false,'error'=>'Ticket not found.']);

    $conv = json_decode($ticket['conversation'], true) ?? [];
    $conv[] = ['role'=>'agent','content'=>$agentMsg,'ts'=>date('H:i')];

    // Rebuild conversation history as plain text for the AI
    $history = '';
    foreach ($conv as $m) {
        $history .= ($m['role'] === 'agent' ? 'Agent' : 'Customer') . ': ' . $m['content'] . "\n\n";
    }

    // Detect language from the first customer message (Arabic or English)
    $firstCustMsg = '';
    foreach ($conv as $m) { if ($m['role'] === 'customer') { $firstCustMsg = $m['content']; break; } }
    $isEn = !preg_match('/[\x{0600}-\x{06FF}]/u', $firstCustMsg);

    $custName = $ticket['customer_name'] ?? 'العميل';

    // Find the most recent agent message for analysis
    $lastAgentMsg = '';
    foreach (array_reverse($conv) as $m) {
        if ($m['role'] === 'agent') { $lastAgentMsg = $m['content']; break; }
    }

    $agentTurnCount = count(array_filter($conv, function($m){ return $m['role'] === 'agent'; }));

    // Build a contextual hint if the agent did something the customer should react to
    $hint = '';
    if ($agentTurnCount >= 1) {
        $redirectedToMerchant = (bool)preg_match('/merchant|متجر|المتجر|تواصل مع|contact.*merchant|راجع المتجر/i', $lastAgentMsg);
        if ($redirectedToMerchant) {
            $pushAr = [
                'angry'      => 'الموظف حاول يحيلك للمتجر. أنت غاضب: رد بحدة إنك تواصلت معهم قبل ومو ردوا، وتطالب بحل من تابي مباشرة.',
                'frustrated' => 'الموظف حاول يحيلك للمتجر. أنت محبط: ذكّره إنك راسلت المتجر مرتين وما ردوا.',
                'confused'   => 'الموظف قال راجع المتجر. اسأله ليش المتجر مسؤول وأنت دفعت من تابي.',
                'calm'       => 'الموظف قال راجع المتجر. اسأل بأدب إذا كان يقدر يتابع معهم من جهته.',
                'urgent'     => 'الموظف حاول يحيلك للمتجر. قل إنك ما عندك وقت تنتظر.',
                'sad'        => 'الموظف حاول يحيلك للمتجر. قل إنك تعبت من التنقل بين الطرفين.',
                'sarcastic'  => 'الموظف حاول يحيلك للمتجر. رد بسخرية: "آه طبعاً، روح للمتجر، والمتجر يرسلني لكم".',
            ];
            $pushEn = [
                'angry'      => 'Agent tried to redirect you to the merchant. Fire back that you already contacted them and they never responded.',
                'frustrated' => 'Agent tried to redirect you to the merchant. Remind them you messaged the merchant twice with no reply.',
                'confused'   => 'Agent said contact the merchant. Ask why the merchant is responsible when you paid through Tabby.',
                'calm'       => 'Agent said contact the merchant. Politely ask if they can follow up from their end.',
                'urgent'     => 'Agent tried to redirect you to the merchant. Say you have no time to wait.',
                'sad'        => 'Agent tried to redirect you to the merchant. Say you are exhausted going back and forth.',
                'sarcastic'  => 'Agent tried to redirect you to the merchant. Respond with dry sarcasm: "Oh great, perfect circle."',
            ];
            $hint = $isEn
                ? ($pushEn[$ticket['mood']] ?? $pushEn['frustrated'])
                : ($pushAr[$ticket['mood']] ?? $pushAr['frustrated']);
        }

        // Subtler behavioural cues
        $isGenericTemplate = mb_strpos($lastAgentMsg, 'عزيزنا العميل') !== false
                          || mb_strpos($lastAgentMsg, 'Dear valued')   !== false;
        $isTooShort        = mb_strlen($lastAgentMsg) < 60;
        $showedEmpathy     = mb_strpos($lastAgentMsg, 'أفهم') !== false
                          || mb_strpos($lastAgentMsg, 'understand') !== false
                          || mb_strpos($lastAgentMsg, 'متفهم') !== false;

        if (!$hint) {
            if ($isGenericTemplate) {
                $hint = $isEn ? 'Agent sent a generic template. Show mild dissatisfaction.' : 'الموظف أرسل رسالة نمطية. أبدِ استياءً خفيفاً.';
            } elseif ($isTooShort) {
                $hint = $isEn ? 'Response was very short. Show mild dissatisfaction.' : 'الرد كان قصيراً جداً. أبدِ عدم اقتناع.';
            } elseif ($showedEmpathy) {
                $hint = $isEn ? 'Agent was respectful. You can be slightly calmer — but still need resolution.' : 'الموظف كان محترماً. يمكنك أن تهدأ قليلاً لكن لا تزال تحتاج حل.';
            }
        }
    }

    // Current mood state for the reply
    $moodMsgAr = ['angry'=>'لا تزال غاضباً.','frustrated'=>'لا تزال محبطاً.','confused'=>'لا تزال مرتبكاً.','calm'=>'ابقَ مهذباً.','urgent'=>'الوقت ضاغط.','sad'=>'لا تزال حزيناً.','sarcastic'=>'ابقَ ساخراً.'];
    $moodMsgEn = ['angry'=>'Still angry. Soften only if agent showed real empathy.','frustrated'=>'Still frustrated. Soften gradually only if agent seems genuinely helpful.','confused'=>'Still confused. Ask clarifying questions.','calm'=>'Stay polite and clear.','urgent'=>'Time is pressing.','sad'=>'Still helpless.','sarcastic'=>'Stay mildly sarcastic.'];
    $moodMsg   = $isEn ? ($moodMsgEn[$ticket['mood']] ?? 'Still frustrated.') : ($moodMsgAr[$ticket['mood']] ?? 'لا تزال محبطاً.');

    // Try to detect the merchant from the opening customer message for consistency
    $merchants       = ['Laverne','SHEIN','Knoz Elhekma','Arabian Oud','Amazon.sa','Noon.com','NAMSHI','Sayyar','H&M','Temu','MAX','Style shake'];
    $detectedMerchant = '';
    foreach ($merchants as $m) {
        if (mb_stripos($firstCustMsg, $m) !== false) { $detectedMerchant = $m; break; }
    }
    if (!$detectedMerchant) $detectedMerchant = $merchants[array_rand($merchants)];

    $attachEn = "ATTACHMENT RULES:\n"
        . "- If agent asked for a screenshot/doc/email/phone: provide it now — e.g. [Screenshot attached] or my email is: user@gmail.com\n"
        . "- NEVER say 'I sent it' without including the content in this same message\n";
    $attachAr = "قواعد الإرفاقات:\n"
        . "- إذا طلب منك الموظف شيئاً: قدّمه الحين — مثل [صورة مرفقة] أو اكتب القيمة الفعلية\n"
        . "- لا تقل 'أرسلت' دون إرفاق المحتوى في نفس الرسالة\n";

    if ($isEn) {
        $sys = "You are a real customer in an ongoing Tabby support chat.\n"
             . "Your name: {$custName}. Issue: {$ticket['topic']}. Mood: {$moodMsg}\n"
             . "Your order is from {$detectedMerchant}. Tabby is a payment method — returns go through the merchant.\n"
             . getRealScenarioGuidance() . "\n\n"
             . $attachEn
             . ($hint ? "Behaviour note: {$hint}\n" : "")
             . "\nConversation so far:\n{$history}\n"
             . "RULES: Reply in 1-3 sentences. English only. React to what the agent actually said. No 'Customer:' prefix. NEVER introduce yourself by name. NEVER mention any fees. Use SAR/Saudi riyal only, never AED/dirham/UAE currency. Output ONLY your reply.";
    } else {
        $sys = "أنت عميل حقيقي في محادثة مع خدمة عملاء تابي.\n"
             . "اسمك: {$custName}. مشكلتك: {$ticket['topic']}. حالتك: {$moodMsg}\n"
             . "طلبك من {$detectedMerchant}. تابي وسيلة دفع فقط — الإرجاع عبر المتجر.\n"
             . getRealScenarioGuidance() . "\n\n"
             . $attachAr
             . ($hint ? "ملاحظة: {$hint}\n" : "")
             . "\nالمحادثة:\n{$history}\n"
             . "قواعد: رد بـ 1-3 جمل. العامية السعودية فقط. رد على ما قاله الموظف بالضبط. لا 'Customer:'. لا تذكر اسمك أبداً. لا تذكر أي رسوم أبداً. اكتب ردك فقط.";
    }

    // Save the agent message immediately — before calling AI.
    // This ensures the message persists on refresh even if the AI call fails.
    $db->prepare("UPDATE tickets SET conversation=? WHERE id=?")->execute([json_encode($conv), $ticketId]);

    $aiReply = callCustomerAI($sys, [['role'=>'user','content'=>$isEn?'Reply to the last agent message.':'رد على آخر رسالة من الموظف.']], 350);
    if (isset($aiReply['error'])) {
        // AI failed — return ok:true with a system message so the agent knows
        // and the conversation state is preserved on the frontend.
        $errMsg = $isEn
            ? '[System: Customer connection lost — please try again in a moment.]'
            : '[النظام: انقطع الاتصال بالعميل — يرجى المحاولة مرة أخرى.]';
        J([
            'ok'             => true,
            'customer_reply' => $errMsg,
            'conversation'   => array_merge($conv, [['role'=>'customer','content'=>$errMsg,'ts'=>date('H:i')]]),
            'pending_delay'  => 0,
            'pending_reason' => null,
            'ai_error'       => $aiReply['error'],
        ]);
    }

    $aiReply['text'] = sanitizeCustomerSimulationText($aiReply['text']);

    // Detect if agent asked the customer for something that takes time to find.
    // If so, send back a pending delay so the frontend can hold the reply for a realistic wait.
    $requestKeywords = [
        'screenshot','photo','picture','image','attachment','document','pdf','file',
        'email address','phone number','mobile number','id number','national id',
        'iqama','order number','reference number','proof','send me','provide',
        'can you send','please send','attach','confirm','verify',
        'صورة','لقطة','مرفق','ملف','وثيقة','إيميل','بريد','جوال','رقم','هوية',
        'إقامة','رقم الطلب','أرسل','ارسل','أرفق','تأكيد','توثيق','بعثلي','ابعث',
    ];
    $agentAskedForInfo    = false;
    $lastAgentLower       = mb_strtolower($lastAgentMsg);
    foreach ($requestKeywords as $kw) {
        if (mb_strpos($lastAgentLower, mb_strtolower($kw)) !== false) {
            $agentAskedForInfo = true;
            break;
        }
    }

    $pendingDelaySec  = 0;
    $pendingReason    = null;
    if ($agentAskedForInfo) {
        $pendingDelaySec = rand(240, 540); // 4–9 minute realistic customer think-time
        $pendingUntil    = date('Y-m-d H:i:s', time() + $pendingDelaySec);
        $pendingReason   = $isEn ? 'Providing requested information' : 'العميل يبحث عن المعلومات المطلوبة';
        $db->prepare("UPDATE tickets SET pending_reply_until=?, pending_reason=? WHERE id=?")
           ->execute([$pendingUntil, $pendingReason, $ticketId]);
    }

    $conv[] = ['role'=>'customer','content'=>$aiReply['text'],'ts'=>date('H:i')];

    // CSAT detection
    $closingEn = ['anything else','is there anything','have a great','take care','feel free to contact',
                  'let us know','been a pleasure','glad i could','hope that helps','issue is resolved',
                  'problem is resolved','glad we could','happy to help','great day'];
    $closingAr = ['أي استفسار','بالتوفيق','شكراً لتواصلك','تواصل معنا','في خدمتك',
                  'سعيد بمساعدتك','تم حل','نتمنى لك','خدمتك شرف','مع السلامة','في أي وقت'];
    $isClosing     = false;
    $lastAgentNorm = mb_strtolower($lastAgentMsg);
    foreach (array_merge($closingEn, $closingAr) as $sig) {
        if (mb_strpos($lastAgentNorm, mb_strtolower($sig)) !== false) { $isClosing = true; break; }
    }

    if ($isClosing) {
        $agentMessages = array_values(array_filter($conv, function($m){ return $m['role'] === 'agent'; }));
        $totalLen      = array_sum(array_map(function($m){ return mb_strlen($m['content']); }, $agentMessages));
        $avgLen        = count($agentMessages) > 0 ? $totalLen / count($agentMessages) : 0;

        $hasEmpathy  = false; $hasSolution = false; $hasName = false; $hasBanned = false;
        $empathyKw   = ['أفهم','أتفهم','understand','متفهم','أعتذر','sorry','آسف','appreciate','نتأسف','نعتذر'];
        $bannedKw    = ['للأسف','unfortunately','مستحيل','impossible',
                        'ما باليد حيلة','not in our hands','على راسي','عيوني','ما بيصير'];
        $firstName   = mb_strtolower(explode(' ', trim($ticket['customer_name'] ?? ''))[0] ?? '');

        foreach ($agentMessages as $am) {
            $lc = mb_strtolower($am['content']);
            foreach ($empathyKw as $w) { if (mb_strpos($lc, mb_strtolower($w)) !== false) { $hasEmpathy  = true; } }
            foreach ($bannedKw  as $w) { if (mb_strpos($lc, mb_strtolower($w)) !== false) { $hasBanned   = true; } }
            if (mb_strlen($am['content']) > 80) $hasSolution = true;
            if ($firstName && mb_strpos($lc, $firstName) !== false) $hasName = true;
        }

        $q  = 0;
        $q += $hasEmpathy  ? 2 : 0;
        $q += $hasSolution ? 2 : 0;
        $q += $hasName     ? 1 : 0;
        $q -= $hasBanned   ? 3 : 0;
        $q -= $avgLen < 60 ? 2 : 0;
        $q += count($agentMessages) >= 3 ? 1 : 0;

        $moodPenalty = ['angry'=>-1,'frustrated'=>-1,'sarcastic'=>-2,'sad'=>0,'confused'=>0,'calm'=>1,'urgent'=>0];
        $q += $moodPenalty[$ticket['mood']] ?? 0;

        $csat = $q >= 2 ? 1 : 0;
        try {
            $db->prepare("UPDATE tickets SET csat=? WHERE id=?")->execute([$csat, $ticketId]);
        } catch (Exception $e) {
            error_log('[TABBY] csat column missing on tickets table — run migration: ' . $e->getMessage());
        }
    }

    // Update conversation in DB with the customer's reply now appended
    $db->prepare("UPDATE tickets SET conversation=? WHERE id=?")->execute([json_encode($conv), $ticketId]);

    J([
        'ok'             => true,
        'customer_reply' => $aiReply['text'],
        'conversation'   => $conv,
        'pending_delay'  => $pendingDelaySec,
        'pending_reason' => $pendingReason,
    ]);
}


// customer_impatient — customer nudges agent when left waiting too long.
if ($action === 'customer_impatient') {
    $ticketId = (int)($input['ticket_id'] ?? 0);
    $stmt     = $db->prepare("SELECT * FROM tickets WHERE id=? AND user_id=? AND status='open'");
    $stmt->execute([$ticketId, $userId]);
    $ticket = $stmt->fetch();
    if (!$ticket) J(['ok'=>false]);

    $conv = json_decode($ticket['conversation'], true) ?? [];
    $last = end($conv);
    if (!$last || $last['role'] !== 'customer') J(['ok'=>false,'reason'=>'agent already replied']);

    $phrases = [
        'angry'      => ['مو موجود أحد؟','ليش ما ترد؟!','هالخدمة ما تصير والله'],
        'frustrated' => ['هلو؟ موجود؟','انتظر من زمان...','أحد يرد؟'],
        'confused'   => ['هلو؟','في أحد؟','انتظرك...'],
        'calm'       => ['عذراً، هل أنت موجود؟','لا أزال هنا.'],
        'urgent'     => ['الوقت يمشي!! في أحد؟','أبي رد الحين'],
        'sad'        => ['موجود؟','انتظرك...'],
        'sarcastic'  => ['ماشاء الله على السرعة','طبعاً، خلني انتظر'],
    ];

    $pool   = $phrases[$ticket['mood']] ?? $phrases['frustrated'];
    $phrase = $pool[array_rand($pool)];
    $conv[] = ['role'=>'customer','content'=>$phrase,'ts'=>date('H:i'),'impatient'=>true];
    $db->prepare("UPDATE tickets SET conversation=? WHERE id=?")->execute([json_encode($conv), $ticketId]);
    J(['ok'=>true,'message'=>$phrase,'conversation'=>$conv]);
}


// close_ticket — evaluate the conversation, record results, then DELETE the ticket.
// All historical data is archived to the evaluations table; tickets holds only open work.
if ($action === 'close_ticket') {
    // Claude Sonnet evaluation can take 60-90 seconds on a long conversation.
    // Extend PHP execution time so the script never dies mid-call on shared hosting.
    @set_time_limit(300);
    @ignore_user_abort(true);

    $ticketId = (int)($input['ticket_id'] ?? 0);
    $stmt     = $db->prepare("SELECT * FROM tickets WHERE id=? AND user_id=? AND status='open'");
    $stmt->execute([$ticketId, $userId]);
    $ticket = $stmt->fetch();
    if (!$ticket) J(['ok'=>false,'error'=>'Ticket not found.']);

    $conv      = json_decode($ticket['conversation'], true) ?? [];
    $agentMsgs = array_values(array_filter($conv, function($msg){ return $msg['role'] === 'agent'; }));
    if (!$agentMsgs) J(['ok'=>false,'error'=>'Please send at least one reply before closing.']);

    // Evaluation is temporarily disabled. Keep the archive flow intact so closed
    // tickets still disappear from the agent queue and the next ticket opens.
    $evaluationDisabled = true;
    if ($evaluationDisabled) {
        $evaluation = [
            'score' => null,
            'grade' => 'Not Evaluated',
            'evaluation_disabled' => true,
            'critical_error_triggered' => false,
            'critical_error_detail' => '',
            'ce_name' => '',
            'breakdown' => [],
            'banned_words_found' => [],
            'weak_points' => [],
            'strong_points' => [],
            'overall_feedback' => 'Evaluation is temporarily disabled. This ticket was closed and archived without QA scoring.',
        ];

        $csatVal = null;
        try {
            $csatStmt = $db->prepare("SELECT csat FROM tickets WHERE id=?");
            $csatStmt->execute([$ticketId]);
            $csatRow = $csatStmt->fetch();
            $csatVal = ($csatRow && $csatRow['csat'] !== null) ? (int)$csatRow['csat'] : null;
        } catch (Exception $e) {
            error_log('[TABBY] csat column missing on tickets table — migration needed. ' . $e->getMessage());
        }

        $nowFn = isMySQL() ? 'NOW()' : "datetime('now')";
        $db->prepare(
            "INSERT INTO evaluations
             (session_id, user_id, ticket_index, topic, mood, customer_name, conversation, score, csat, controllable, evaluation, closed_at)
             VALUES (?,?,?,?,?,?,?,?,?,?,?,$nowFn)"
        )->execute([
            $ticket['session_id'],
            $userId,
            $ticket['ticket_index'],
            $ticket['topic'],
            $ticket['mood'],
            $ticket['customer_name'],
            $ticket['conversation'],
            null,
            $csatVal,
            0,
            json_encode($evaluation),
        ]);

        $db->prepare("DELETE FROM tickets WHERE id=?")->execute([$ticketId]);

        $maxTix = resolveMaxTickets($db, $userId);
        $sessStmt = $db->prepare("SELECT * FROM sessions WHERE id=?");
        $sessStmt->execute([$ticket['session_id']]);
        $session = $sessStmt->fetch();
        $newDone = (int)($session['tickets_done'] ?? 0) + 1;
        $complete = $newDone >= $maxTix;

        if ($complete) {
            $db->prepare(
                "UPDATE sessions SET tickets_done=?, overall_score=NULL, status='completed', completed_at=$nowFn WHERE id=?"
            )->execute([$newDone, $ticket['session_id']]);
        } else {
            $db->prepare("UPDATE sessions SET tickets_done=? WHERE id=?")->execute([$newDone, $ticket['session_id']]);
        }

        J([
            'ok' => true,
            'evaluation' => $evaluation,
            'evaluation_disabled' => true,
            'tickets_done' => $newDone,
            'session_complete' => $complete,
            'next_ticket_index' => $complete ? null : ($newDone + 1),
        ]);
    }

    // Build transcript using $convMsg to avoid shadowing the preg_match capture var ($m) below
    $transcript = '';
    foreach ($conv as $convMsg) {
        $transcript .= '[' . ($convMsg['role'] === 'agent' ? 'AGENT' : 'CUSTOMER') . ']: ' . $convMsg['content'] . "\n\n";
    }

    // CE1 pre-check — catch gibberish before burning an AI evaluation call
    $forceCE1    = false;
    $forceCE1Msg = '';
    foreach ($agentMsgs as $am) {
        $stripped    = trim($am['content']);
        $isGibberish = mb_strlen($stripped) <= 3
                    || (bool)preg_match('/^[.…،,\-_\*\s]+$/', $stripped)
                    || (bool)preg_match('/^(.)\1+$/', $stripped);
        if ($isGibberish) { $forceCE1 = true; $forceCE1Msg = $stripped; break; }
    }

    if ($forceCE1) {
        $evaluation = [
            'score'                    => 0,
            'grade'                    => 'Unsatisfactory',
            'critical_error_triggered' => true,
            'critical_error_detail'    => "Agent sent a meaningless non-response: \"{$forceCE1Msg}\". Automatic CE1.",
            'ce_name'                  => 'CE1 — Refusal to Help / Non-Response',
            'breakdown'                => array_fill_keys(
                ['welcome_closure','timely_replies','clarity','soft_skills','understanding','resolution','promoting','processes'],
                ['verdict'=>'N/A','weight'=>0,'comment'=>'CE1 triggered — agent sent a non-response.']
            ),
            'banned_words_found' => [],
            'weak_points'        => ["Agent sent \"{$forceCE1Msg}\" — automatic CE1 (refusal to help)"],
            'strong_points'      => [],
            'overall_feedback'   => "CE1 triggered. Agent sent a non-response (\"{$forceCE1Msg}\"), treated as refusal to help. Score is 0.",
        ];
    } else {
        $evalSys    = getEvalSysPrompt($ticket['topic'], $ticket['mood']);
        $evalResult = callEvalAI($evalSys, [['role'=>'user','content'=>"Evaluate this conversation carefully:\n\n{$transcript}"]], 4000);

        // Always return something useful — never leave the agent with a blank screen
        $evaluation = [
            'score'                    => 50,
            'grade'                    => 'Needs Review',
            'critical_error_triggered' => false,
            'critical_error_detail'    => '',
            'ce_name'                  => '',
            'breakdown'                => [],
            'weak_points'              => ['Evaluation could not be completed automatically. A trainer will review this conversation.'],
            'strong_points'            => [],
            'overall_feedback'         => 'Evaluation AI was unavailable. Your conversation has been saved and a trainer can review it manually.',
        ];

        if (isset($evalResult['error'])) {
            $evaluation['overall_feedback'] = 'Evaluation AI error: ' . $evalResult['error'] . '. Your conversation was saved.';
        } elseif (isset($evalResult['text'])) {
            $raw = $evalResult['text'];

            // Strip markdown fences the model sometimes wraps the JSON in
            $jsonClean = preg_replace('/^```json\s*/m', '', $raw);
            $jsonClean = preg_replace('/^```\s*/m',     '', $jsonClean);
            $jsonClean = trim($jsonClean);

            // Extract just the JSON object — named $jsonMatch to avoid any variable shadowing
            if (preg_match('/(\{[\s\S]+\})/m', $jsonClean, $jsonMatch)) {
                $jsonClean = $jsonMatch[1];
            }

            $parsed = json_decode($jsonClean, true);

            // One auto-repair pass if the first decode fails
            if (!$parsed) {
                error_log('[TABBY EVAL] Initial parse failed (' . json_last_error_msg() . ') — attempting AI repair');
                $fix = callEvalAI(
                    'You are a JSON repair tool. Return ONLY the raw JSON object, no markdown, no backticks, no preamble.',
                    [['role'=>'user','content'=>"Fix this broken JSON and return only the corrected object:\n\n{$raw}"]],
                    4000
                );
                if (isset($fix['text'])) {
                    $fixClean = preg_replace('/^```json?\s*/m', '', $fix['text']);
                    $fixClean = trim(preg_replace('/^```\s*/m', '', $fixClean));
                    if (preg_match('/(\{[\s\S]+\})/m', $fixClean, $fixMatch)) {
                        $fixClean = $fixMatch[1];
                    }
                    $parsed = json_decode($fixClean, true);
                }
            }

            if ($parsed) {
                $required = ['score','grade','breakdown','weak_points','strong_points','overall_feedback'];
                $isValid  = count(array_diff($required, array_keys($parsed))) === 0;

                if ($isValid) {
                    $weights = [
                        'welcome_closure'=>10,'timely_replies'=>5,'clarity'=>10,
                        'soft_skills'=>15,'understanding'=>15,'resolution'=>25,
                        'promoting'=>10,'processes'=>10,
                    ];

                    // Back-fill CE flag when score=0 but the AI forgot to set it
                    if ((int)($parsed['score'] ?? 50) === 0 && empty($parsed['critical_error_triggered'])) {
                        $calcCheck = 0;
                        foreach ($weights as $k => $w) {
                            $v = strtoupper($parsed['breakdown'][$k]['verdict'] ?? 'NO');
                            if ($v === 'YES' || $v === 'N/A') $calcCheck += $w;
                        }
                        if ($calcCheck > 0) {
                            $parsed['critical_error_triggered'] = true;
                            $parsed['ce_name']               = $parsed['ce_name'] ?? 'Critical Error Detected';
                            $parsed['critical_error_detail'] = $parsed['critical_error_detail'] ?? 'A critical error was detected.';
                            foreach ($parsed['breakdown'] as &$crit) {
                                $crit['verdict'] = 'N/A';
                                if (empty($crit['comment'])) $crit['comment'] = 'Critical error triggered.';
                            }
                            unset($crit);
                        }
                    }

                    // Re-derive the score from the breakdown — catches AI arithmetic mistakes
                    if (!empty($parsed['critical_error_triggered'])) {
                        $parsed['score'] = 0;
                    } else {
                        $calc = 0;
                        foreach ($weights as $k => $w) {
                            $v = strtoupper($parsed['breakdown'][$k]['verdict'] ?? 'NO');
                            if ($v === 'YES' || $v === 'N/A') $calc += $w;
                        }
                        if (abs(($parsed['score'] ?? 0) - $calc) > 5) {
                            error_log('[TABBY EVAL] Score mismatch — AI gave ' . ($parsed['score']??0) . ', recalculated ' . $calc . '. Using recalculated.');
                            $parsed['score'] = $calc;
                        }
                    }

                    $s = (int)($parsed['score'] ?? 0);
                    $parsed['grade'] = $s >= 95 ? 'Excellent' : ($s >= 85 ? 'Good' : ($s >= 70 ? 'Needs Improvement' : 'Unsatisfactory'));
                    $evaluation = $parsed;
                } else {
                    error_log('[TABBY EVAL] Missing required keys: ' . implode(', ', array_diff($required, array_keys($parsed))));
                }
            } else {
                error_log('[TABBY EVAL] JSON parse failed after repair. Raw (first 400): ' . substr($raw, 0, 400));
            }
        }
    }

    $evaluation = hardenEvaluation($evaluation, $conv, (string)($ticket['customer_name'] ?? ''));
    $score = (float)($evaluation['score'] ?? 0);

    // Safely read the CSAT rating recorded silently during the conversation.
    // The column may not exist on older installs — never let this block the evaluation.
    $csatVal = null;
    try {
        $csatStmt = $db->prepare("SELECT csat FROM tickets WHERE id=?");
        $csatStmt->execute([$ticketId]);
        $csatRow  = $csatStmt->fetch();
        $csatVal  = ($csatRow && $csatRow['csat'] !== null) ? (int)$csatRow['csat'] : null;
    } catch (Exception $e) {
        error_log('[TABBY] csat column missing on tickets table — migration needed. ' . $e->getMessage());
    }

    // Controllability — did the agent cause dissatisfaction or was it the situation?
    $bd             = $evaluation['breakdown'] ?? [];
    $hasCE          = !empty($evaluation['critical_error_triggered']);
    $hasBannedWords = !empty($evaluation['banned_words_found']);
    $ctrlCriteria   = ['soft_skills','resolution','understanding','clarity','timely_replies','promoting','processes'];
    $hasCtrlNo      = false;
    foreach ($ctrlCriteria as $k) {
        if (strtoupper($bd[$k]['verdict'] ?? '') === 'NO') { $hasCtrlNo = true; break; }
    }
    $controllable = ($hasCE || $hasBannedWords || $hasCtrlNo) ? 1 : 0;

    $nowFn = isMySQL() ? 'NOW()' : "datetime('now')";

    // Persist the evaluation in the permanent evaluations table
    $db->prepare(
        "INSERT INTO evaluations
         (session_id, user_id, ticket_index, topic, mood, customer_name, conversation, score, csat, controllable, evaluation, closed_at)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,$nowFn)"
    )->execute([
        $ticket['session_id'],
        $userId,
        $ticket['ticket_index'],
        $ticket['topic'],
        $ticket['mood'],
        $ticket['customer_name'],
        $ticket['conversation'],
        $score,
        $csatVal,
        $controllable,
        json_encode($evaluation),
    ]);

    // Delete the ticket now that it's been evaluated and archived
    $db->prepare("DELETE FROM tickets WHERE id=?")->execute([$ticketId]);

    // Update the session ticket count and check if the session is now complete
    $maxTix = resolveMaxTickets($db, $userId);
    $sessStmt = $db->prepare("SELECT * FROM sessions WHERE id=?");
    $sessStmt->execute([$ticket['session_id']]);
    $session = $sessStmt->fetch();

    $newDone  = (int)$session['tickets_done'] + 1;
    $complete = $newDone >= $maxTix;

    if ($complete) {
        $scoresStmt = $db->prepare("SELECT score FROM evaluations WHERE session_id=?");
        $scoresStmt->execute([$ticket['session_id']]);
        $allScores = $scoresStmt->fetchAll(PDO::FETCH_COLUMN);
        $avg       = count($allScores) > 0 ? array_sum($allScores) / count($allScores) : 0;
        $db->prepare(
            "UPDATE sessions SET tickets_done=?, overall_score=?, status='completed', completed_at=$nowFn WHERE id=?"
        )->execute([$newDone, round($avg, 1), $ticket['session_id']]);
    } else {
        $db->prepare("UPDATE sessions SET tickets_done=? WHERE id=?")->execute([$newDone, $ticket['session_id']]);
    }

    J([
        'ok'               => true,
        'evaluation'       => $evaluation,
        'tickets_done'     => $newDone,
        'session_complete' => $complete,
    ]);
}


// chat_summary — generate a quick AI summary of the current conversation for the agent.
if ($action === 'chat_summary') {
    $ticketId = (int)($input['ticket_id'] ?? 0);
    if (!$ticketId) J(['ok'=>false,'error'=>'Missing ticket_id.']);

    $stmt = $db->prepare("SELECT * FROM tickets WHERE id=? AND user_id=? AND status='open'");
    $stmt->execute([$ticketId, $userId]);
    $ticket = $stmt->fetch();
    if (!$ticket) J(['ok'=>false,'error'=>'Ticket not found.']);

    $conv = json_decode($ticket['conversation'], true) ?? [];
    if (count($conv) < 2) J(['ok'=>false,'error'=>'Not enough messages to summarise yet.']);

    $text = '';
    foreach ($conv as $m) {
        $text .= ($m['role'] === 'agent' ? 'Agent' : 'Customer') . ': ' . ($m['content'] ?? '') . "\n";
    }

    $sys = "You are a Tabby CX quality analyst. Produce a concise internal summary for the agent.\nFormat:\n"
         . "- Issue: one sentence\n- Status: resolved / pending / escalated\n"
         . "- Key facts: order IDs, amounts, dates, merchant names\n"
         . "- Next step: what agent should do next (skip if resolved)\n"
         . "Max 6 points. No preamble. No markdown.";

    $result = callCustomerAI($sys, [['role'=>'user','content'=>"Conversation:\n{$text}"]], 350);
    if (isset($result['error'])) J(['ok'=>false,'error'=>$result['error']]);
    J(['ok'=>true,'summary'=>$result['text']]);
}


// admin_stats — global view across all agents.
if ($action === 'admin_stats') {
    if (empty($_SESSION['is_admin'])) J(['ok'=>false,'error'=>'Unauthorised.']);

    $rows = $db->query(
        "SELECT u.id, u.email, u.display_name, u.total_sessions, u.last_login,
                COUNT(DISTINCT s.id)  AS session_count,
                AVG(s.overall_score)  AS avg_score,
                COUNT(e.id)           AS total_tickets,
                AVG(e.score)          AS avg_ticket_score,
                SUM(CASE WHEN e.csat IS NOT NULL THEN 1 ELSE 0 END) AS csat_total,
                SUM(CASE WHEN e.csat = 1         THEN 1 ELSE 0 END) AS csat_positive
         FROM users u
         LEFT JOIN sessions s   ON s.user_id = u.id AND s.status = 'completed'
         LEFT JOIN evaluations e ON e.user_id = u.id
         WHERE u.is_admin = 0
         GROUP BY u.id
         ORDER BY avg_score DESC"
    )->fetchAll();

    $agents = array_map(function ($row) {
        $total = (int)$row['csat_total'];
        $pos   = (int)$row['csat_positive'];
        $row['csat_rate']  = $total > 0 ? round($pos / $total * 100) : null;
        $row['csat_total'] = $total;
        return $row;
    }, $rows);

    J(['ok'=>true,'agents'=>$agents]);
}


// agent_detail — drill into a single agent's evaluation history.
if ($action === 'agent_detail') {
    if (empty($_SESSION['is_admin'])) J(['ok'=>false,'error'=>'Unauthorised.']);

    $agentId = (int)($input['agent_id'] ?? 0);
    $stmt    = $db->prepare(
        "SELECT * FROM evaluations WHERE user_id=? ORDER BY closed_at DESC LIMIT 30"
    );
    $stmt->execute([$agentId]);
    $rows = $stmt->fetchAll();

    $tickets    = [];
    $weakPoints = [];
    foreach ($rows as $row) {
        $row['evaluation']   = json_decode($row['evaluation'], true);
        $row['conversation'] = json_decode($row['conversation'], true);
        $row['csat']         = isset($row['csat']) ? (int)$row['csat'] : null;
        foreach ($row['evaluation']['weak_points'] ?? [] as $wp) $weakPoints[] = $wp;
        $tickets[] = $row;
    }

    J(['ok'=>true,'tickets'=>$tickets,'weak_points'=>$weakPoints]);
}

// reset_trainee_tickets — trainer/manager resets a trainee's active session so
// they get a fresh session with the current topic pool and ticket count.
if ($action === 'reset_trainee_tickets') {
    if (empty($_SESSION['is_admin'])) J(['ok'=>false,'error'=>'Unauthorised.']);

    $traineeId = (int)($input['trainee_id'] ?? 0);
    if (!$traineeId) J(['ok'=>false,'error'=>'trainee_id required.']);

    // Resolve the trainee's user_id
    $row = $db->prepare("SELECT user_id FROM trainees WHERE id=? LIMIT 1");
    $row->execute([$traineeId]);
    $traineeRow = $row->fetch();
    if (!$traineeRow) J(['ok'=>false,'error'=>'Trainee not found.']);
    $targetUserId = (int)$traineeRow['user_id'];

    // Close all open tickets for this user
    $db->prepare(
        "UPDATE tickets SET status='closed'
         WHERE session_id IN (SELECT id FROM sessions WHERE user_id=?)
           AND status='open'"
    )->execute([$targetUserId]);

    // Mark all active sessions as closed
    $db->prepare(
        "UPDATE sessions SET status='closed' WHERE user_id=? AND status='active'"
    )->execute([$targetUserId]);

    J(['ok'=>true,'message'=>'Session reset. Trainee will get a fresh session on next login.']);
}

// manager_trainer_detail — list trainees under a trainer with live session info.
if ($action === 'manager_trainer_detail') {
    if (empty($_SESSION['is_admin'])) J(['ok'=>false,'error'=>'Unauthorised.']);

    $trainerId = (int)($input['trainer_id'] ?? 0);
    if (!$trainerId) J(['ok'=>false,'error'=>'trainer_id required.']);

    $stmt = $db->prepare(
        "SELECT t.id, t.name, t.email, t.batch_name, t.max_tickets AS t_mt,
                u.last_login, u.total_sessions,
                (SELECT COUNT(*) FROM sessions s WHERE s.user_id = t.user_id AND s.status='active') AS active_session_count,
                (SELECT s.status FROM sessions s WHERE s.user_id = t.user_id ORDER BY s.id DESC LIMIT 1) AS latest_session_status
         FROM trainees t
         LEFT JOIN users u ON u.id = t.user_id
         WHERE t.trainer_id = ?
         ORDER BY t.name"
    );
    $stmt->execute([$trainerId]);
    J(['ok'=>true,'trainees'=>$stmt->fetchAll()]);
}

// manager_data — top-level list of trainers for manager dashboard.
if ($action === 'manager_data') {
    if (empty($_SESSION['is_admin'])) J(['ok'=>false,'error'=>'Unauthorised.']);

    $trainers = $db->query(
        "SELECT u.id, u.email, u.display_name,
                COUNT(DISTINCT t.id) AS trainee_count,
                COUNT(DISTINCT s.id) AS session_count
         FROM users u
         LEFT JOIN trainees t ON t.trainer_id = u.id
         LEFT JOIN sessions s ON s.user_id = u.id
         WHERE u.role IN ('trainer','manager')
         GROUP BY u.id
         ORDER BY u.display_name"
    )->fetchAll();
    J(['ok'=>true,'trainers'=>$trainers,'stats'=>[]]);
}

// live_ticket — return the active ticket for a trainee (for manager monitor).
if ($action === 'live_ticket') {
    if (empty($_SESSION['is_admin'])) J(['ok'=>false,'error'=>'Unauthorised.']);

    $traineeId = (int)($input['trainee_id'] ?? 0);
    if (!$traineeId) J(['ok'=>false,'error'=>'trainee_id required.']);

    $row = $db->prepare("SELECT user_id FROM trainees WHERE id=? LIMIT 1");
    $row->execute([$traineeId]);
    $tr = $row->fetch();
    if (!$tr) J(['ok'=>false,'error'=>'Trainee not found.']);

    $ticket = $db->prepare(
        "SELECT tk.* FROM tickets tk
         JOIN sessions s ON s.id = tk.session_id
         WHERE s.user_id=? AND tk.status='open'
         ORDER BY tk.id DESC LIMIT 1"
    );
    $ticket->execute([(int)$tr['user_id']]);
    $t = $ticket->fetch();
    J(['ok'=>true,'ticket'=>$t ?: null]);
}

// ── update_last_active — heartbeat from trainee ──────────────
if ($action === 'update_last_active') {
    if (empty($_SESSION['user_id'])) J(['ok'=>false,'error'=>'Not authenticated.']);
    $nowFn = isMySQL() ? 'NOW()' : "datetime('now')";
    try {
        getDB()->prepare("UPDATE users SET last_active=$nowFn WHERE id=?")->execute([(int)$_SESSION['user_id']]);
    } catch (Exception $e) {}
    J(['ok'=>true]);
}

// ── get_online_trainees — list trainees active in last 10 min ─
if ($action === 'get_online_trainees') {
    if (empty($_SESSION['is_admin'])) J(['ok'=>false,'error'=>'Unauthorised.']);
    $db = getDB();
    $win = isMySQL()
        ? "u.last_active > DATE_SUB(NOW(), INTERVAL 10 MINUTE)"
        : "u.last_active > datetime('now','-10 minutes')";
    $rows = $db->query(
        "SELECT t.id AS trainee_id, t.name, t.email, u.last_active
         FROM trainees t
         JOIN users u ON u.email = t.email
         WHERE $win
         ORDER BY u.last_active DESC"
    )->fetchAll();
    J(['ok'=>true, 'trainees'=>$rows]);
}

// ── send_message — manager sends direct message to trainee ────
if ($action === 'send_message') {
    if (empty($_SESSION['is_admin'])) J(['ok'=>false,'error'=>'Unauthorised.']);
    $db   = getDB();
    $body = trim($input['body'] ?? '');
    if (!$body) J(['ok'=>false,'error'=>'Message body required.']);
    $toEmail   = trim($input['to_email'] ?? '');
    $fromEmail = strtolower($_SESSION['user_email'] ?? '');
    $fromName  = $_SESSION['user_name'] ?? $fromEmail;
    $db->prepare(
        "INSERT INTO messages (from_email, from_name, to_email, body, is_announcement) VALUES (?,?,?,?,0)"
    )->execute([$fromEmail, $fromName, $toEmail ?: null, $body]);
    J(['ok'=>true, 'message_id'=>(int)$db->lastInsertId()]);
}

// ── send_announcement — manager sends to all online trainees ──
if ($action === 'send_announcement') {
    if (empty($_SESSION['is_admin'])) J(['ok'=>false,'error'=>'Unauthorised.']);
    $db   = getDB();
    $body = trim($input['body'] ?? '');
    if (!$body) J(['ok'=>false,'error'=>'Announcement body required.']);
    $fromEmail = strtolower($_SESSION['user_email'] ?? '');
    $fromName  = $_SESSION['user_name'] ?? $fromEmail;
    $db->prepare(
        "INSERT INTO messages (from_email, from_name, to_email, body, is_announcement) VALUES (?,?,NULL,?,1)"
    )->execute([$fromEmail, $fromName, $body]);
    J(['ok'=>true, 'message_id'=>(int)$db->lastInsertId()]);
}

// ── poll_inbox — trainee polls for new messages ───────────────
if ($action === 'poll_inbox') {
    if (empty($_SESSION['user_id'])) J(['ok'=>false,'error'=>'Not authenticated.']);
    $db    = getDB();
    $email = strtolower($_SESSION['user_email'] ?? '');

    // Update last_active
    $nowFn = isMySQL() ? 'NOW()' : "datetime('now')";
    try { $db->prepare("UPDATE users SET last_active=$nowFn WHERE id=?")->execute([(int)$_SESSION['user_id']]); } catch(Exception $e){}

    $sinceAnn = isMySQL()
        ? "m.created_at > DATE_SUB(NOW(), INTERVAL 24 HOUR)"
        : "m.created_at > datetime('now','-24 hours')";

    // Direct messages + recent announcements not yet read by this user
    $rows = $db->prepare(
        "SELECT m.id, m.from_email, m.from_name, m.body, m.is_announcement, m.created_at,
                (SELECT COUNT(*) FROM message_reads mr WHERE mr.message_id=m.id AND mr.email=?) AS is_read
         FROM messages m
         WHERE (
             (m.is_announcement = 0 AND m.to_email = ?)
             OR (m.is_announcement = 1 AND $sinceAnn)
         )
         ORDER BY m.created_at DESC
         LIMIT 20"
    );
    $rows->execute([$email, $email]);
    $messages = $rows->fetchAll();

    // Add replies to each message
    foreach ($messages as &$msg) {
        $rep = $db->prepare("SELECT * FROM message_replies WHERE message_id=? ORDER BY created_at ASC");
        $rep->execute([$msg['id']]);
        $msg['replies'] = $rep->fetchAll();
        $msg['is_read'] = (int)$msg['is_read'];
    }
    unset($msg);

    J(['ok'=>true, 'messages'=>$messages]);
}

// ── reply_message — trainee replies to a message ──────────────
if ($action === 'reply_message') {
    if (empty($_SESSION['user_id'])) J(['ok'=>false,'error'=>'Not authenticated.']);
    $db        = getDB();
    $messageId = (int)($input['message_id'] ?? 0);
    $body      = trim($input['body'] ?? '');
    if (!$messageId || !$body) J(['ok'=>false,'error'=>'message_id and body required.']);
    $fromEmail = strtolower($_SESSION['user_email'] ?? '');
    $fromName  = $_SESSION['user_name'] ?? $fromEmail;
    $db->prepare(
        "INSERT INTO message_replies (message_id, from_email, from_name, body) VALUES (?,?,?,?)"
    )->execute([$messageId, $fromEmail, $fromName, $body]);
    // Auto-mark as read
    try {
        if (isMySQL()) {
            $db->prepare("INSERT IGNORE INTO message_reads (message_id, email) VALUES (?,?)")->execute([$messageId, $fromEmail]);
        } else {
            $db->prepare("INSERT OR IGNORE INTO message_reads (message_id, email) VALUES (?,?)")->execute([$messageId, $fromEmail]);
        }
    } catch(Exception $e){}
    J(['ok'=>true]);
}

// ── mark_message_read ─────────────────────────────────────────
if ($action === 'mark_message_read') {
    if (empty($_SESSION['user_id'])) J(['ok'=>false,'error'=>'Not authenticated.']);
    $db        = getDB();
    $messageId = (int)($input['message_id'] ?? 0);
    $email     = strtolower($_SESSION['user_email'] ?? '');
    if (!$messageId) J(['ok'=>false,'error'=>'message_id required.']);
    try {
        if (isMySQL()) {
            $db->prepare("INSERT IGNORE INTO message_reads (message_id, email) VALUES (?,?)")->execute([$messageId, $email]);
        } else {
            $db->prepare("INSERT OR IGNORE INTO message_reads (message_id, email) VALUES (?,?)")->execute([$messageId, $email]);
        }
    } catch(Exception $e){}
    J(['ok'=>true]);
}

// ── get_inbox_manager — manager sees all their sent threads ───
if ($action === 'get_inbox_manager') {
    if (empty($_SESSION['is_admin'])) J(['ok'=>false,'error'=>'Unauthorised.']);
    $db        = getDB();
    $fromEmail = strtolower($_SESSION['user_email'] ?? '');
    $stmt = $db->prepare(
        "SELECT m.* FROM messages m WHERE m.from_email=? ORDER BY m.created_at DESC LIMIT 50"
    );
    $stmt->execute([$fromEmail]);
    $messages = $stmt->fetchAll();
    foreach ($messages as &$msg) {
        $rep = $db->prepare("SELECT * FROM message_replies WHERE message_id=? ORDER BY created_at ASC");
        $rep->execute([$msg['id']]);
        $msg['replies'] = $rep->fetchAll();
    }
    unset($msg);
    J(['ok'=>true, 'messages'=>$messages]);
}

// Catch-all — unknown action
// ---------------------------------------------------------------------------

http_response_code(404);
J(['ok'=>false,'error'=>'Unknown action.']);
