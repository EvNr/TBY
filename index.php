<?php
// ── index.php ─────────────────────────────────────────────────────────────────
// Tabby CX Training Platform – main entry point.
// Unauthenticated users see the login page (PHP-rendered, no React).
// Authenticated trainees receive the React training app.
// Authenticated trainers/managers are redirected to /dashboard.

ini_set('display_errors', 0);
ini_set('display_startup_errors', 0);
ini_set('log_errors', 1);
error_reporting(E_ALL);

// ── ENV ───────────────────────────────────────────────────────────────────────
function idx_projectRoot(): string {
    return basename(__DIR__) === 'api' ? dirname(__DIR__) : __DIR__;
}

function idx_loadEnv(): void {
    static $done = false;
    if ($done) return;
    $done = true;
    foreach ([idx_projectRoot() . '/.env', __DIR__ . '/.env'] as $f) {
        if (!file_exists($f)) continue;
        foreach (file($f, FILE_IGNORE_NEW_LINES | FILE_SKIP_EMPTY_LINES) as $line) {
            $line = trim($line);
            if (!$line || $line[0] === '#' || strpos($line, '=') === false) continue;
            [$k, $v] = explode('=', $line, 2);
            $k = trim($k);
            $v = trim($v, " \t\n\r\"'");
            $_ENV[$k] = $_SERVER[$k] = $v;
            putenv("$k=$v");
        }
        break;
    }
}
idx_loadEnv();

function idx_env(string $key, string $default = ''): string {
    if (array_key_exists($key, $_ENV)) return (string)$_ENV[$key];
    $v = getenv($key);
    return $v !== false ? (string)$v : ($default);
}

// ── SESSION ───────────────────────────────────────────────────────────────────
ini_set('session.cookie_samesite', 'Lax');
ini_set('session.use_strict_mode', '1');
ini_set('session.use_only_cookies', '1');
ini_set('session.cookie_httponly', '1');
ini_set('session.gc_maxlifetime', '28800');
session_name('TABBY_TRAINING');
session_set_cookie_params(['lifetime' => 0, 'path' => '/', 'httponly' => true, 'samesite' => 'Lax']);
if (session_status() === PHP_SESSION_NONE) session_start();

// ── TRAINER ROLES ─────────────────────────────────────────────────────────────
// Any user with one of these roles is sent to the trainer/manager dashboard.
define('TRAINER_ROLES', ['trainer', 'training_lead', 'coordinator', 'manager', 'om', 'tl', 'admin']);

// ── AUTH STATE ────────────────────────────────────────────────────────────────
$sessionUserId   = $_SESSION['user_id']   ?? null;
$sessionUserRole = $_SESSION['user_role'] ?? null; // cached on login

// ── GOOGLE OAUTH URL GENERATOR ────────────────────────────────────────────────
function idx_googleSignInUrl(): string {
    $clientId     = idx_env('GOOGLE_CLIENT_ID');
    $clientSecret = idx_env('GOOGLE_CLIENT_SECRET');
    if (!$clientId || !$clientSecret) return '';

    $state = bin2hex(random_bytes(16));
    $cookieOpts = ['expires' => time() + 600, 'path' => '/', 'httponly' => true, 'samesite' => 'Lax'];
    if (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off') $cookieOpts['secure'] = true;
    setcookie('_g_state', $state, $cookieOpts);

    $proto       = (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off') ? 'https' : 'http';
    $host        = $_SERVER['HTTP_HOST'] ?? 'localhost';
    $redirectUri = $proto . '://' . $host . '/api/?api=google_callback';

    return 'https://accounts.google.com/o/oauth2/v2/auth?' . http_build_query([
        'client_id'     => $clientId,
        'redirect_uri'  => $redirectUri,
        'response_type' => 'code',
        'scope'         => 'openid email profile',
        'state'         => $state,
        'prompt'        => 'select_account',
        'access_type'   => 'online',
    ]);
}

// ── ROUTING ───────────────────────────────────────────────────────────────────
if ($sessionUserId) {
    // Determine role: prefer session cache, otherwise check DB quickly
    if (!$sessionUserRole) {
        try {
            $host = idx_env('DB_HOST'); $name = idx_env('DB_NAME');
            $user = idx_env('DB_USER'); $pass = idx_env('DB_PASS');
            if ($host && $name && $user) {
                $pdo = new PDO("mysql:host=$host;dbname=$name;charset=utf8mb4", $user, $pass,
                    [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION, PDO::ATTR_TIMEOUT => 3]);
                $s = $pdo->prepare("SELECT role, is_admin FROM users WHERE id = ? LIMIT 1");
                $s->execute([$sessionUserId]);
                $row = $s->fetch(PDO::FETCH_ASSOC);
                $sessionUserRole = (!empty($row['is_admin']) || ($row['role'] ?? '') === 'manager')
                    ? 'manager'
                    : ($row['role'] ?? 'agent');
                $_SESSION['user_role'] = $sessionUserRole;
            }
        } catch (Exception $e) {
            // If DB unavailable, fall through
        }
    }

    // Trainers/managers go to dashboard
    if ($sessionUserRole && in_array($sessionUserRole, TRAINER_ROLES, true)) {
        header('Location: /dashboard.php', true, 302);
        exit;
    }

    // Authenticated trainee — serve React training app
    // Resolve assets inline — no dependency on react_assets.php functions
    $idx_manifest = @json_decode(@file_get_contents(__DIR__ . '/dist/manifest.json'), true);
    if (!empty($idx_manifest['index.html']['file'])) {
        $idx_bundle = '/dist/' . $idx_manifest['index.html']['file'];
    } else {
        $idx_glob   = glob(__DIR__ . '/dist/assets/index-*.js') ?: [];
        $idx_bundle = $idx_glob ? '/dist/assets/' . basename($idx_glob[0]) : '/dist/assets/index.js';
    }
    // Simple cache-buster: append md5 fragment if file exists
    function idx_ver(string $path): string {
        $full = __DIR__ . $path;
        return file_exists($full) ? $path . '?v=' . substr(md5_file($full), 0, 8) : $path;
    }
    ?>
    <!doctype html>
    <html lang="en" dir="ltr">
    <head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width,initial-scale=1">
    <meta name="robots" content="noindex,nofollow">
    <title>Tabby CX Training</title>
    <link rel="icon" type="image/x-icon" href="/favicon.ico">
    <link rel="stylesheet" href="<?php echo htmlspecialchars(idx_ver('/dist/legacy/training.css'), ENT_QUOTES, 'UTF-8'); ?>">
    <style>
      /* Hide login/boot elements instantly — trainee is already authenticated */
      #view-login, #boot-loader, #step-google, #step1, #step2 { display: none !important; }
      /* Remove QA Hint tab completely */
      .qa-hint-tab, [data-tab="qa_hint"], [data-tab="qa-hint"],
      .tab-qa-hint, #tab-qa-hint, .tab-panel-qa,
      button[onclick*="qa_hint"], button[onclick*="qaHint"],
      li[data-tab*="qa"], .nav-tab[data-tab*="qa"] { display: none !important; }
    </style>
    </head>
    <body>
    <div id="root"></div>
    <script type="module" crossorigin src="<?php echo htmlspecialchars(idx_ver($idx_bundle), ENT_QUOTES, 'UTF-8'); ?>"></script>
    <script src="<?php echo htmlspecialchars(idx_ver('/dist/legacy/trainingLegacy.js'), ENT_QUOTES, 'UTF-8'); ?>"></script>
    <script>
    // Remove any QA hint tab that React may have rendered after mount
    (function removeQaHint() {
      function purge() {
        document.querySelectorAll(
          '[data-tab="qa_hint"],[data-tab="qa-hint"],.qa-hint-tab,#tab-qa-hint,' +
          '.tab-qa-hint,[id*="qa-hint"],[class*="qa-hint"],[class*="qaHint"]'
        ).forEach(function(el){ el.remove(); });
      }
      purge();
      if (typeof MutationObserver !== 'undefined') {
        new MutationObserver(purge).observe(document.body, {childList: true, subtree: true});
      }
    })();
    </script>
    </body>
    </html>
    <?php
    exit;
}

// ── LOGIN PAGE ────────────────────────────────────────────────────────────────
// Not authenticated — show the two-button login page.

$authError = $_GET['auth_error'] ?? '';
$errorMessages = [
    'trainee_blocked'    => 'This Google account is registered as a trainee. Please use "Login as Trainee" instead.',
    'not_trainer'        => 'Your account does not have trainer or manager access. If this is an error, contact your administrator.',
    'domain'             => 'Only @tabby.sa and @tabby.ai Google accounts are allowed for trainer login.',
    'cancelled'          => 'Google sign-in was cancelled. Please try again.',
    'state'              => 'Security check failed. Please try again.',
    'exchange'           => 'Google sign-in failed. Please try again.',
    'verify'             => 'Could not verify your Google account. Please try again.',
];
$errorMsg = $errorMessages[$authError] ?? ($authError ? 'Login failed. Please try again.' : '');

$googleUrl = idx_googleSignInUrl();
?>
<!doctype html>
<html lang="en" dir="ltr">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex,nofollow">
<title>Tabby CX Training — Login</title>
<link rel="icon" type="image/x-icon" href="/favicon.ico">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap" rel="stylesheet">
<style>
*,*::before,*::after{box-sizing:border-box;margin:0;padding:0}
:root{
  --green:#3db984;--green-d:#2ea872;
  --g50:#f9fafb;--g100:#f3f4f6;--g200:#e5e7eb;--g300:#d1d5db;
  --g400:#9ca3af;--g500:#6b7280;--g700:#374151;--g900:#111827;
  --red:#ef4444;--red-l:#fef2f2;--blue:#2563eb;
  --r:10px;--r-lg:14px;
  --shadow-sm:0 1px 3px rgba(0,0,0,.08),0 1px 2px rgba(0,0,0,.04);
  --shadow:0 4px 16px rgba(0,0,0,.08),0 1px 4px rgba(0,0,0,.05);
  --shadow-lg:0 10px 40px rgba(0,0,0,.1),0 4px 10px rgba(0,0,0,.06);
}
body{
  font-family:'Inter',sans-serif;background:var(--g50);
  min-height:100vh;display:flex;flex-direction:column;
  align-items:center;justify-content:center;padding:24px;
  color:var(--g900);-webkit-font-smoothing:antialiased;
}
.login-wrap{width:100%;max-width:420px}

/* Header */
.login-brand{text-align:center;margin-bottom:32px}
.login-logo{display:inline-flex;align-items:center;gap:10px;margin-bottom:12px}
.login-logo-mark{
  width:44px;height:44px;border-radius:12px;
  background:var(--green);color:#fff;font-size:22px;font-weight:800;
  display:flex;align-items:center;justify-content:center;letter-spacing:-1px;
}
.login-logo-text{font-size:22px;font-weight:700;color:var(--g900);letter-spacing:-.5px}
.login-sub{font-size:14px;color:var(--g500);margin-top:4px}

/* Cards */
.login-card{
  background:#fff;border:1px solid var(--g200);border-radius:var(--r-lg);
  box-shadow:var(--shadow);padding:26px;margin-bottom:12px;
}
.login-card-title{
  font-size:13px;font-weight:600;color:var(--g500);
  text-transform:uppercase;letter-spacing:.05em;margin-bottom:16px;
  display:flex;align-items:center;gap:8px;
}
.login-card-title::before{content:'';flex:1;height:1px;background:var(--g200)}
.login-card-title span{white-space:nowrap}
.login-card-title::after{content:'';flex:1;height:1px;background:var(--g200)}

/* Buttons */
.btn{
  display:flex;align-items:center;justify-content:center;gap:10px;
  width:100%;padding:12px 18px;border-radius:var(--r);font-size:14px;font-weight:600;
  cursor:pointer;border:none;transition:all .18s;letter-spacing:-.1px;
}
.btn-google{
  background:#fff;border:1px solid var(--g200);color:var(--g900);
  box-shadow:var(--shadow-sm);
}
.btn-google:hover{background:var(--g50);border-color:var(--g300);box-shadow:var(--shadow)}
.btn-google svg{width:18px;height:18px;flex-shrink:0}
.btn-primary{background:var(--green);color:#fff;box-shadow:var(--shadow-sm)}
.btn-primary:hover{background:var(--green-d);box-shadow:var(--shadow)}
.btn-primary:disabled{opacity:.6;cursor:not-allowed}
.btn-link{
  background:none;border:none;color:var(--blue);font-size:13px;
  cursor:pointer;padding:0;text-decoration:underline;display:inline;width:auto;
}
.btn-link:hover{color:#1d4ed8}

/* Form fields */
.field{margin-bottom:14px}
.field label{display:block;font-size:12px;font-weight:600;color:var(--g700);margin-bottom:6px}
.field input{
  width:100%;padding:10px 12px;border:1px solid var(--g200);border-radius:var(--r);
  font-size:14px;font-family:'Inter',sans-serif;color:var(--g900);outline:none;
  transition:border-color .15s;background:#fff;
}
.field input:focus{border-color:var(--green);box-shadow:0 0 0 3px rgba(61,185,132,.12)}
.field input.err{border-color:var(--red)}

/* Error + info */
.alert{
  padding:10px 14px;border-radius:var(--r);font-size:13px;
  margin-bottom:16px;line-height:1.5;
}
.alert-error{background:var(--red-l);color:#b91c1c;border:1px solid #fca5a5}
.alert-info{background:#eff6ff;color:#1e40af;border:1px solid #bfdbfe}
.err-text{font-size:12px;color:var(--red);margin-top:4px;display:none}
.err-text.show{display:block}

/* Divider */
.divider{
  display:flex;align-items:center;gap:10px;margin:16px 0;
  font-size:12px;color:var(--g400);
}
.divider::before,.divider::after{content:'';flex:1;height:1px;background:var(--g200)}

/* Footer */
.login-footer{text-align:center;font-size:12px;color:var(--g400);margin-top:20px}

/* Spinner */
.spin{
  width:16px;height:16px;border:2px solid rgba(255,255,255,.4);
  border-top-color:#fff;border-radius:50%;animation:spin .7s linear infinite;display:none;
}
@keyframes spin{to{transform:rotate(360deg)}}

/* Ensure step divs start hidden (overridden by JS goStep) */
#step-username,#step-password,#step-create-pw,#step-reset{display:none}
</style>
</head>
<body>
<div class="login-wrap">

  <!-- Brand -->
  <div class="login-brand">
    <div class="login-logo">
      <div class="login-logo-mark">t</div>
      <div class="login-logo-text">tabby</div>
    </div>
    <div class="login-sub">CX Training Platform</div>
  </div>

  <?php if ($errorMsg): ?>
  <div class="alert alert-error"><?php echo htmlspecialchars($errorMsg, ENT_QUOTES, 'UTF-8'); ?></div>
  <?php endif; ?>

  <!-- ── TRAINER / STAFF LOGIN ──────────────────────────────────────────── -->
  <div class="login-card">
    <div class="login-card-title"><span>For Trainers &amp; Staff</span></div>

    <?php if ($googleUrl): ?>
    <a href="<?php echo htmlspecialchars($googleUrl, ENT_QUOTES, 'UTF-8'); ?>" class="btn btn-google">
      <svg viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg">
        <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"/>
        <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/>
        <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"/>
        <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"/>
      </svg>
      Login as Trainer / Staff
    </a>
    <?php else: ?>
    <div class="alert alert-info">Google login is not configured. Please add GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET to your .env file.</div>
    <?php endif; ?>
  </div>

  <!-- ── TRAINEE LOGIN ───────────────────────────────────────────────────── -->
  <div class="login-card" id="trainee-card">
    <div class="login-card-title"><span>For Trainees (Frontline Agents)</span></div>

    <!-- Shared error box -->
    <div id="tl-error" class="alert alert-error" style="display:none;margin-bottom:14px"></div>

    <!-- ① Entry: single "Login as Trainee" button -->
    <div id="step-entry">
      <button type="button" class="btn btn-primary" onclick="startTraineeLogin()">
        <svg xmlns="http://www.w3.org/2000/svg" width="17" height="17" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2"><path stroke-linecap="round" stroke-linejoin="round" d="M5.121 17.804A8.966 8.966 0 0112 15a8.966 8.966 0 016.879 2.804M15 10a3 3 0 11-6 0 3 3 0 016 0z"/></svg>
        Login as Trainee
      </button>
      <div style="text-align:center;margin-top:10px">
        <button type="button" class="btn-link" onclick="goStep('step-reset')">Forgot / Reset Password</button>
      </div>
    </div>

    <!-- ② Username input -->
    <div id="step-username" style="display:none">
      <div class="field">
        <label>Username</label>
        <input type="text" id="tl-username" placeholder="your.username"
               autocomplete="username" autocapitalize="none" autocorrect="off" spellcheck="false"
               onkeydown="if(event.key==='Enter')checkUsername()">
      </div>
      <button type="button" class="btn btn-primary" onclick="checkUsername()" id="tl-continue-btn">
        <span id="tl-continue-txt">Continue</span>
        <span class="spin" id="tl-continue-spin"></span>
      </button>
      <div style="text-align:center;margin-top:10px">
        <button type="button" class="btn-link" onclick="goStep('step-entry')">← Back</button>
        &nbsp;·&nbsp;
        <button type="button" class="btn-link" onclick="goStep('step-reset')">Forgot password?</button>
      </div>
    </div>

    <!-- ③a Password input (has existing password) -->
    <div id="step-password" style="display:none">
      <div class="field">
        <label>Username</label>
        <input type="text" id="tl-uname-display" readonly
               style="background:var(--g50);color:var(--g500);font-family:monospace;cursor:default">
      </div>
      <div class="field">
        <label>Password</label>
        <input type="password" id="tl-password" placeholder="Your password"
               autocomplete="current-password"
               onkeydown="if(event.key==='Enter')submitLogin()">
      </div>
      <button type="button" class="btn btn-primary" onclick="submitLogin()" id="tl-login-btn">
        <span id="tl-login-txt">Login</span>
        <span class="spin" id="tl-login-spin"></span>
      </button>
      <div style="text-align:center;margin-top:10px">
        <button type="button" class="btn-link" onclick="goStep('step-username')">← Back</button>
        &nbsp;·&nbsp;
        <button type="button" class="btn-link" onclick="goStep('step-reset')">Forgot password?</button>
      </div>
    </div>

    <!-- ③b Create password (first login / after reset) -->
    <div id="step-create-pw" style="display:none">
      <div class="alert alert-info" style="margin-bottom:14px">
        👋 Welcome! Create a password to activate your account.
      </div>
      <div class="field">
        <label>New Password</label>
        <input type="password" id="tl-newpw" placeholder="At least 6 characters"
               onkeydown="if(event.key==='Enter')document.getElementById('tl-confirmpw').focus()">
      </div>
      <div class="field">
        <label>Confirm Password</label>
        <input type="password" id="tl-confirmpw" placeholder="Repeat your password"
               onkeydown="if(event.key==='Enter')submitSetup()">
      </div>
      <button type="button" class="btn btn-primary" onclick="submitSetup()" id="tl-setup-btn">
        <span id="tl-setup-txt">Set Password &amp; Login</span>
        <span class="spin" id="tl-setup-spin"></span>
      </button>
      <div style="text-align:center;margin-top:10px">
        <button type="button" class="btn-link" onclick="goStep('step-username')">← Back</button>
      </div>
    </div>

    <!-- ④ Forgot password request -->
    <div id="step-reset" style="display:none">
      <div class="alert alert-info" style="margin-bottom:14px">
        Enter your username and your trainer will be notified to reset your password.
      </div>
      <div id="tr-success" class="alert" style="background:#f0fdf4;color:#166534;border:1px solid #bbf7d0;display:none;margin-bottom:14px">
        ✅ Reset request sent. Your trainer will reset your password shortly.
      </div>
      <div id="tr-form">
        <div class="field">
          <label>Username</label>
          <input type="text" id="tr-username" placeholder="your.username"
                 autocapitalize="none" onkeydown="if(event.key==='Enter')submitResetRequest()">
        </div>
        <button type="button" class="btn btn-primary" onclick="submitResetRequest()" id="tr-submit-btn">
          <span id="tr-btn-txt">Request Password Reset</span>
          <span class="spin" id="tr-spin"></span>
        </button>
      </div>
      <div style="text-align:center;margin-top:10px">
        <button type="button" class="btn-link" onclick="goStep('step-entry')">← Back to Login</button>
      </div>
    </div>
  </div>

  <div class="login-footer">Tabby &copy; <?php echo date('Y'); ?> &mdash; Internal Training Platform</div>
</div>

<script>
var _tlUsername = ''; // stores confirmed username across steps

// ── Navigation ──────────────────────────────────────────────────────────────
var _STEPS = ['step-entry','step-username','step-password','step-create-pw','step-reset'];
function goStep(id) {
  _STEPS.forEach(function(s){ document.getElementById(s).style.display = 'none'; });
  document.getElementById(id).style.display = 'block';
  hideError();
  // Auto-focus first input in the target step
  var inp = document.querySelector('#'+id+' input:not([readonly])');
  if (inp) setTimeout(function(){ inp.focus(); }, 30);
}
function hideError(){ document.getElementById('tl-error').style.display = 'none'; }
function showError(msg){ var e=document.getElementById('tl-error'); e.textContent=msg; e.style.display='block'; }
function spin(txtId, spinId, btnId, on) {
  document.getElementById(txtId).style.opacity = on ? '0' : '1';
  document.getElementById(spinId).style.display = on ? 'inline-block' : 'none';
  if (btnId) document.getElementById(btnId).disabled = on;
}
function post(endpoint, payload) {
  return fetch('/api/?api=' + endpoint, {
    method: 'POST',
    headers: {'Content-Type':'application/json'},
    body: JSON.stringify(payload)
  }).then(function(r){ return r.json(); });
}

// ── Step entry ──────────────────────────────────────────────────────────────
function startTraineeLogin() {
  goStep('step-username');
}

// ── Step: check username ─────────────────────────────────────────────────────
function checkUsername() {
  var username = (document.getElementById('tl-username').value || '').trim().toLowerCase();
  if (!username) { showError('Please enter your username.'); return; }
  hideError();
  spin('tl-continue-txt','tl-continue-spin','tl-continue-btn', true);
  post('check_trainee_username', {username: username})
    .then(function(d) {
      spin('tl-continue-txt','tl-continue-spin','tl-continue-btn', false);
      if (!d.ok) { showError(d.error || 'Username not found.'); return; }
      _tlUsername = username;
      if (d.has_password) {
        document.getElementById('tl-uname-display').value = username;
        goStep('step-password');
      } else {
        goStep('step-create-pw');
      }
    })
    .catch(function(){ spin('tl-continue-txt','tl-continue-spin','tl-continue-btn',false); showError('Connection error. Please try again.'); });
}

// ── Step: login with existing password ───────────────────────────────────────
function submitLogin() {
  var pw = document.getElementById('tl-password').value || '';
  if (!pw) { showError('Please enter your password.'); return; }
  hideError();
  spin('tl-login-txt','tl-login-spin','tl-login-btn', true);
  post('trainee_login', {username: _tlUsername, password: pw})
    .then(function(d) {
      spin('tl-login-txt','tl-login-spin','tl-login-btn', false);
      if (!d.ok) { showError(d.error || 'Incorrect password. Please try again.'); return; }
      window.location.href = '/';
    })
    .catch(function(){ spin('tl-login-txt','tl-login-spin','tl-login-btn',false); showError('Connection error.'); });
}

// ── Step: create password (first login or after reset) ───────────────────────
function submitSetup() {
  var np = document.getElementById('tl-newpw').value;
  var cp = document.getElementById('tl-confirmpw').value;
  if (!np || np.length < 6) { showError('Password must be at least 6 characters.'); return; }
  if (np !== cp) { showError('Passwords do not match.'); return; }
  hideError();
  spin('tl-setup-txt','tl-setup-spin','tl-setup-btn', true);
  post('trainee_setup_password', {username: _tlUsername, password: np})
    .then(function(d) {
      spin('tl-setup-txt','tl-setup-spin','tl-setup-btn', false);
      if (!d.ok) { showError(d.error || 'Could not set password. Please try again.'); return; }
      window.location.href = '/';
    })
    .catch(function(){ spin('tl-setup-txt','tl-setup-spin','tl-setup-btn',false); showError('Connection error.'); });
}

// ── Step: forgot password request ────────────────────────────────────────────
function submitResetRequest() {
  var username = (document.getElementById('tr-username').value || '').trim().toLowerCase();
  document.getElementById('tr-success').style.display = 'none';
  if (!username) { showError('Please enter your username.'); return; }
  hideError();
  spin('tr-btn-txt','tr-spin','tr-submit-btn', true);
  document.getElementById('tr-form').style.opacity = '.5';
  post('trainee_request_reset', {username: username})
    .then(function(d) {
      spin('tr-btn-txt','tr-spin','tr-submit-btn', false);
      document.getElementById('tr-form').style.opacity = '1';
      // Always show success (avoids username enumeration)
      document.getElementById('tr-form').style.display = 'none';
      document.getElementById('tr-success').style.display = 'block';
    })
    .catch(function() {
      spin('tr-btn-txt','tr-spin','tr-submit-btn', false);
      document.getElementById('tr-form').style.opacity = '1';
      showError('Connection error. Please try again.');
    });
}
</script>
</body>
</html>
