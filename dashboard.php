<?php
// ══════════════════════════════════════════════════════════════
// dashboard.php — Tabby CX Training Platform
// Thin HTML shell: auth check + React app bootstrap.
// All API handlers are in api_index.php (served via /api/).
// ══════════════════════════════════════════════════════════════
ini_set('display_errors', 0);
ini_set('display_startup_errors', 0);
ini_set('log_errors', 1);
error_reporting(E_ALL);

// ── SESSION ────────────────────────────────────────────────────
ini_set('session.cookie_samesite', 'Lax');
ini_set('session.use_strict_mode', '1');
ini_set('session.use_only_cookies', '1');
ini_set('session.cookie_httponly', '1');
session_name('TABBY_TRAINING');
session_set_cookie_params(['lifetime'=>0,'path'=>'/','httponly'=>true,'samesite'=>'Lax']);
if (session_status() === PHP_SESSION_NONE) session_start();

// ── AUTH GATE ──────────────────────────────────────────────────
$userId   = $_SESSION['user_id']   ?? null;
$userRole = strtolower(trim($_SESSION['user_role'] ?? ''));

if (!$userId) {
    header('Location: /index.php', true, 302); exit;
}

// Only trainer/staff roles may view this page; trainees use /index.php
$trainerRoles = ['trainer','training_lead','coordinator','manager','om','tl','admin'];
if (!in_array($userRole, $trainerRoles, true)) {
    header('Location: /index.php', true, 302); exit;
}

$isManager = ($userRole === 'manager');
$bodyClass = $isManager ? 'manager-theme' : '';
$pageTitle = $isManager ? 'Manager Dashboard' : 'Trainer Dashboard';
$userName  = $_SESSION['user_name']  ?? '';
$userEmail = strtolower(trim($_SESSION['user_email'] ?? ''));

$TOPICS   = ['Order Rejection / Non-Actionable Rejection','Overdue Payment / Extension Request','Refund Request','Double Charge / Duplicate Transaction','Pay in Full (PIF) Explanation','Account Limit Increase','Credit Card Repayment','Late Fee Dispute','Order Cancellation','MADA / Mada Atheer Payment Issues','Account Verification / Tahaquq','Cashback Wallet Issue','Merchant Dispute','App / Technical Issue','General Inquiry'];
$MOODS    = ['Angry','Frustrated','Confused','Urgent','Calm','Sad','Sarcastic'];
$CHANNELS = ['chat','email'];

function esc(string $s): string { return htmlspecialchars($s, ENT_QUOTES, 'UTF-8'); }

require_once __DIR__ . '/react_assets.php';
?>
<!doctype html>
<html lang="en" dir="ltr">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex,nofollow">
<title><?php echo esc($pageTitle); ?> — Tabby CX</title>
<link rel="icon" type="image/x-icon" href="/favicon.ico">
<link rel="stylesheet" href="<?php echo esc(tabbyVersionedAssetUrl('/dist/legacy/dashboard.css')); ?>">
<style>
/* ── Hide React's create-batch card entirely — we use our own overlay ── */
#createBatchCard { display: none !important; }
</style>
</head>
<body class="<?php echo esc($bodyClass); ?>">
<div id="root"></div>
<?php tabbyReactAssetTags(); ?>
<script>
// API now served from /api/ — dashboard.php is a pure HTML shell
window.__TABBY_DASHBOARD_API__  = '/api/';
window.__TABBY_DASHBOARD_ROLE__ = <?php echo json_encode($userRole); ?>;
window.__DASHBOARD_BOOTSTRAP__  = window.__DASHBOARD_BOOTSTRAP__ || {
  userRole:    <?php echo json_encode($userRole); ?>,
  isTrainer:   <?php echo json_encode(in_array($userRole, ['trainer','training_lead','coordinator','manager','om','tl','admin'], true)); ?>,
  isManager:   <?php echo json_encode($userRole === 'manager'); ?>,
  isCoord:     <?php echo json_encode($userRole === 'coordinator'); ?>,
  displayName: <?php echo json_encode($userName ?: explode('@', $userEmail)[0]); ?>,
  userEmail:   <?php echo json_encode($userEmail); ?>,
  topics:      <?php echo json_encode($TOPICS); ?>,
  moods:       <?php echo json_encode($MOODS); ?>,
  channels:    <?php echo json_encode($CHANNELS); ?>
};
</script>
<script src="<?php echo esc(tabbyVersionedAssetUrl('/dist/legacy/dashboardLegacy.js')); ?>"></script>
</body>
</html>
