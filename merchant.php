<?php
ini_set('display_errors', 0);
ini_set('display_startup_errors', 0);
error_reporting(E_ALL);

function q(string $key, string $default = ''): string {
    return trim((string)($_GET[$key] ?? $default));
}
function h($value): string {
    return htmlspecialchars((string)$value, ENT_QUOTES, 'UTF-8');
}
function money($value): float {
    $n = (float)preg_replace('/[^0-9.]/', '', (string)$value);
    return $n > 0 ? $n : 0.0;
}
function dtParts(string $value): array {
    $ts = strtotime($value);
    if (!$ts) $ts = time();
    return [strtoupper(date('M j, Y', $ts)), date('g:i A', $ts)];
}

$orderNum = q('orderNum', '1022220260313610328413542000016');
$orderId = q('orderId', '019ce80c-fbf8-8079-8518-d28aa87bd250');
$merchant = q('merchant', 'Temu');
$rawStatus = strtolower(q('status', 'Paid'));
$incomingMerchantStatus = strtoupper(q('merchantStatus'));
$createdRaw = q('pDate', 'Mar 13, 2026');
$total = money(q('amount', '863.42'));
$refundAmount = money(q('refundAmount', '0'));
$refundDateRaw = q('refundDate', 'Apr 4, 2026');
$buyerEmail = q('custEmail', 'prettypricy2@gmail.com');
$rrn = q('rrn');
$last4 = q('last4');
$paidParam = (int)q('paid', '0');
$paymentsRaw = q('payments', '[]');
$payments = json_decode($paymentsRaw, true);
if (!is_array($payments)) $payments = [];
$paidInstallments = $paidParam;
foreach ($payments as $payment) {
    $st = strtoupper((string)($payment['st'] ?? ''));
    if ($st === 'PAID') $paidInstallments++;
}
$paidInstallments = min(4, $paidInstallments);
$hasCaptureEvidence = $paidInstallments >= 2 || in_array($incomingMerchantStatus, ['CAPTURED','REFUNDED','PARTIALLY REFUND'], true);

$isRefund = strpos($rawStatus, 'refund') !== false || strpos(strtolower($incomingMerchantStatus), 'refund') !== false || $refundAmount > 0;
if ($isRefund && $refundAmount <= 0) $refundAmount = $total;
$isPartial = $isRefund && $total > 0 && $refundAmount + 0.01 < $total;
if ($isRefund) {
    $merchantStatus = $isPartial ? 'PARTIALLY REFUND' : 'REFUNDED';
} elseif (!$hasCaptureEvidence && ($rawStatus === 'open' || $rawStatus === 'new' || $incomingMerchantStatus === 'NEW')) {
    $merchantStatus = 'NEW';
} else {
    $merchantStatus = 'CAPTURED';
}
$capturedAmount = $merchantStatus === 'NEW' ? 0.00 : $total;
$notCaptured = $merchantStatus === 'NEW' ? $total : 0.00;
$buyerBilled = max(0, $capturedAmount - $refundAmount);
[$createdDate, $createdTime] = dtParts($createdRaw);
[$refundDate, $refundTime] = dtParts($refundDateRaw);
$refundOne = $isPartial ? round($refundAmount * 0.548, 2) : $refundAmount;
$refundTwo = $isPartial ? max(0, $refundAmount - $refundOne) : 0;
?>
<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Orders › <?php echo h($orderId); ?></title>
<style>
*{box-sizing:border-box}html,body{margin:0;min-height:100%;overflow-x:hidden;background:#f3f6f8;color:#001426;font-family:Inter,Arial,sans-serif;font-size:14px}.app{display:grid;grid-template-columns:188px minmax(0,1fr);min-height:100vh}.sidebar{background:#fff;border-right:1px solid #dfe5ec;position:relative;padding:18px 8px}.brand{font-size:25px;line-height:1;font-weight:900;letter-spacing:-1.3px;margin:0 8px 8px}.partners{display:inline-block;margin-left:8px;background:#eef3f7;border-radius:6px;padding:4px 8px;font-size:11px;font-weight:900}.collapse{position:absolute;top:20px;right:13px;color:#8aa0b6;font-size:20px;font-weight:800}.nav-label{margin:66px 12px 9px;color:#7d8fa3;font-size:11.5px;font-weight:900}.nav-item{height:40px;border-radius:9px;background:#e8eef4;display:flex;align-items:center;gap:10px;padding:0 12px;font-size:15.5px;font-weight:800}.bag{width:22px;height:24px;border:3px solid #1d2a37;border-radius:3px;position:relative;flex:0 0 auto}.bag:before{content:"";position:absolute;left:4px;right:4px;top:-9px;height:11px;border:3px solid #1d2a37;border-bottom:none;border-radius:10px 10px 0 0}.user{position:absolute;left:20px;right:12px;bottom:18px;color:#8aa0b6;font-weight:800;font-size:13.5px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.main{min-width:0;padding:0 10px 16px}.crumb{height:52px;background:#fff;border-radius:0 0 14px 14px;display:flex;align-items:center;gap:16px;padding:0 20px;font-size:17px;font-weight:900;overflow:hidden}.crumb span:last-child{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.crumb .muted{color:#7d8fa3}.panel{background:#fff;border-radius:14px;margin-top:14px;overflow:hidden;min-height:calc(100vh - 82px)}.summary{display:grid;grid-template-columns:118px 132px minmax(160px,1fr) minmax(220px,1.35fr) minmax(220px,1.35fr);gap:16px;padding:18px 20px 22px;border-bottom:1px solid #dfe5ec}.s-title{font-size:15.5px;font-weight:900;margin-bottom:7px}.status{display:inline-block;max-width:136px;overflow:hidden;text-overflow:clip;white-space:nowrap;background:#edf2f7;border-radius:3px;padding:5px 8px;font-size:11px;font-weight:900}.body{display:grid;grid-template-columns:minmax(300px,430px) minmax(360px,470px) minmax(230px,1fr);gap:18px;padding:28px 20px}.details{border:1px solid #d4dde7;border-radius:7px;min-height:330px;padding:18px}.box-title{font-size:16px;font-weight:900;margin-bottom:18px}.field{display:grid;grid-template-columns:145px minmax(0,1fr) 20px;align-items:center;padding:10px 0;gap:8px}.field .key{color:#7e91a5}.field span:nth-child(2){min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.copy{color:#91a2b5;font-weight:900}.money-card{font-size:15px;min-width:0}.total{height:54px;background:#d9d9e1;display:flex;align-items:center;justify-content:space-between;gap:14px;padding:0 16px;font-weight:900;margin-bottom:7px;white-space:nowrap}.line{display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:center;gap:14px;padding:9px 16px}.line.indent{padding-left:36px}.success{display:inline-block;margin-left:9px;background:#c7f8dc;color:#00985e;border-radius:7px;padding:4px 10px;font-size:11px;font-weight:900;vertical-align:middle}.divider{border-top:1px solid #dfe5ec;margin:20px 0 10px}.billed{font-weight:900}.timeline{border-left:4px solid #e4e8ee;margin-left:2px;padding-left:17px;min-width:0}.event{position:relative;margin-bottom:26px}.event:before{content:"";position:absolute;left:-29px;top:1px;width:16px;height:16px;background:#e4e8ee;border-radius:50%}.date{font-size:12px;font-weight:900;color:#5d7188;text-transform:uppercase;line-height:1.2}.src{font-size:10.5px;font-weight:900;color:#415369;text-transform:uppercase;margin-top:2px}.desc{font-size:16px;margin-top:8px;line-height:1.22}.evidence{margin-top:16px;border:1px solid #dfe5ec;background:#fafbfd;border-radius:6px;padding:9px 12px;font-size:12px}.evidence div{display:flex;justify-content:space-between;gap:12px;padding:5px 0;color:#526579}.evidence strong{font-family:Consolas,monospace;color:#001426}@media(max-width:1150px){.app{grid-template-columns:1fr}.sidebar{display:none}.summary,.body{grid-template-columns:1fr}.main{padding:0}.crumb,.panel{border-radius:0}.body{padding:24px}}
</style>
</head>
<body>
<div class="app">
  <aside class="sidebar">
    <div class="brand">tabby</div><div class="partners">PARTNERS</div><div class="collapse">«</div>
    <div class="nav-label">GENERAL</div><div class="nav-item"><span class="bag"></span><span>Orders</span></div>
    <div class="user">◉ mohamed.almua...</div>
  </aside>
  <main class="main">
    <div class="crumb"><span class="muted">Orders</span><span>›</span><span><?php echo h($orderId); ?></span></div>
    <section class="panel">
      <div class="summary">
        <div><div class="s-title">Creation date</div><div><?php echo h(ucwords(strtolower($createdDate))); ?></div><div><?php echo h(strtolower($createdTime)); ?></div></div>
        <div><div class="s-title">Status</div><span class="status"><?php echo h($merchantStatus); ?></span></div>
        <div><div class="s-title">Merchant</div><a href="#"><?php echo h($merchant); ?> KSA</a></div>
        <div><div class="s-title">Payment ID</div><a href="#"><?php echo h($orderId); ?></a></div>
        <div><div class="s-title">Order number</div><div><?php echo h($orderNum); ?></div></div>
      </div>
      <div class="body">
        <div class="details">
          <div class="box-title">PAYMENT DETAILS</div>
          <div class="field"><span class="key">Buyer email</span><span><?php echo h($buyerEmail ?: 'prettypricy2@gmail.com'); ?></span><span class="copy">⧉</span></div>
          <div class="field"><span class="key">Payment method</span><span>Installments (3 months)</span><span class="copy">⧉</span></div>
          <?php if ($isRefund): ?>
          <div class="evidence">
            <div><span>Refund RRN</span><strong><?php echo h($rrn ?: ''); ?></strong></div>
            <div><span>Card last 4</span><strong><?php echo h($last4 ?: ''); ?></strong></div>
          </div>
          <?php endif; ?>
        </div>
        <div class="money-card">
          <div class="total"><span>ORDER TOTAL</span><span>SAR <?php echo number_format($total, 2); ?></span></div>
          <div class="line"><span><?php echo $merchantStatus === 'NEW' ? 'Not captured' : 'Captured'; ?></span><span>SAR <?php echo number_format($capturedAmount, 2); ?></span></div>
          <div class="line"><span>Refunded total</span><span>SAR <?php echo number_format($refundAmount, 2); ?></span></div>
          <?php if ($isRefund): ?>
          <div class="line indent"><span>Refund <span class="copy">⧉</span><span class="success">SUCCESS</span></span><span>SAR <?php echo number_format($refundOne, 2); ?></span></div>
          <?php if ($refundTwo > 0): ?><div class="line indent"><span>Refund <span class="copy">⧉</span><span class="success">SUCCESS</span></span><span>SAR <?php echo number_format($refundTwo, 2); ?></span></div><?php endif; ?>
          <?php endif; ?>
          <div class="line"><span>Not captured</span><span>SAR <?php echo number_format($notCaptured, 2); ?></span></div>
          <div class="divider"></div>
          <div class="line billed"><span>BUYER BILLED</span><span>SAR <?php echo number_format($buyerBilled, 2); ?></span></div>
        </div>
        <div class="timeline">
          <?php if ($isRefund): ?>
          <?php if ($refundTwo > 0): ?><div class="event"><div class="date"><?php echo h($refundDate); ?><br>11:46 AM</div><div class="src">• PAYMENTS API</div><div class="desc">Refunded SAR <?php echo number_format($refundTwo, 2); ?></div></div><?php endif; ?>
          <div class="event"><div class="date"><?php echo h($refundDate); ?><br>11:30 AM</div><div class="src">• PAYMENTS API</div><div class="desc">Refunded SAR <?php echo number_format($refundOne, 2); ?></div></div>
          <?php endif; ?>
          <?php if ($merchantStatus !== 'NEW'): ?><div class="event"><div class="date"><?php echo h($createdDate); ?><br>7:40 PM</div><div class="src">• PAYMENTS API</div><div class="desc">Order closed</div></div>
          <div class="event"><div class="date"><?php echo h($createdDate); ?><br>7:40 PM</div><div class="src">• PAYMENTS API</div><div class="desc">Captured SAR <?php echo number_format($capturedAmount, 2); ?></div></div><?php endif; ?>
          <div class="event"><div class="date"><?php echo h($createdDate); ?><br>7:34 PM</div><div class="desc">Order placed</div></div>
        </div>
      </div>
    </section>
  </main>
</div>
<?php if ($isRefund): ?>
<script>
(function(){
  try {
    var truth = {
      refundAmount: <?php echo json_encode(number_format($refundAmount, 2, '.', '')); ?>,
      statusLabel: <?php echo json_encode($merchantStatus); ?>,
      rrn: <?php echo json_encode($rrn ?: ''); ?>,
      last4: <?php echo json_encode($last4 ?: ''); ?>,
      refundDate: <?php echo json_encode($refundDate); ?>
    };
    var keys = [
      <?php echo json_encode($orderNum); ?>,
      <?php echo json_encode($orderId); ?>,
      <?php echo json_encode(preg_replace('/[^a-zA-Z0-9]/', '', $orderNum)); ?>,
      <?php echo json_encode(preg_replace('/[^a-zA-Z0-9]/', '', $orderId)); ?>,
      <?php echo json_encode(substr(preg_replace('/[^a-zA-Z0-9]/', '', $orderNum), -5)); ?>,
      <?php echo json_encode(substr(preg_replace('/[^a-zA-Z0-9]/', '', $orderId), -5)); ?>,
      <?php echo json_encode(substr(preg_replace('/[^a-zA-Z0-9]/', '', $orderId), -6)); ?>
    ].filter(Boolean);
    var current = JSON.parse(localStorage.getItem('__tabbyMerchantRefundTruth') || '{}');
    keys.forEach(function(key){ current[key] = truth; });
    localStorage.setItem('__tabbyMerchantRefundTruth', JSON.stringify(current));
  } catch (err) {}
})();
</script>
<?php endif; ?>
</body>
</html>
