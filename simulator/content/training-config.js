// training-config.js: the ONE place for every fee, day count, limit and SLA in the simulator.
//
// All values here are FICTIONAL training values. They are deliberately NOT Tabby's real
// numbers, because new hires are external until they are onboarded.
//
// The KB articles, the AI customers and the AI grader all read from this file, so changing a
// value here changes it everywhere. Restart the server after editing.

export const TRAINING = {
  market: { country: 'Saudi Arabia', currency: 'SAR' },

  product: {
    planName: 'Pay in 4',
    payments: 4,
    serviceFeePct: 1.5,
    serviceFeeCapSar: 40,
    vatPct: 15,
    minAge: 18,
    outstandingLimitSar: 8000,
    merchantLinkValidityHours: 12,
  },

  extension: {
    // Self-service periods the customer can pick in the app.
    periods: [10, 20, 30],
    // Fee in SAR by installment amount, one fee per period above.
    feeTable: [
      { from: 0, to: 50, fees: [6, 11, 16] },
      { from: 51, to: 100, fees: [9, 18, 27] },
      { from: 101, to: 200, fees: [12, 24, 36] },
      { from: 201, to: 400, fees: [15, 30, 45] },
      { from: 401, to: null, fees: [18, 36, 54] },
    ],
    overdueMaxDays: 4,
    approvalHours: 12,
    // "Extend for the customer when": the duration an agent may request for each issue.
    agentIssues: [
      { key: 'gateway', issue: 'Payment issues (gateway or maintenance)', duration: '3 days' },
      { key: 'card_lost', issue: 'Bank card lost or stolen', duration: '4 days' },
      { key: 'problem_order', issue: 'Problematic orders', duration: 'between 2 and 10 days' },
      { key: 'health', issue: 'Health conditions', duration: 'between 3 and 12 days' },
      { key: 'transfer_delay', issue: 'Bank transfer delays', duration: '6 days' },
      { key: 'wrong_date', issue: 'Wrong installment date', duration: '2 days' },
    ],
  },

  repayment: {
    paymentLinkValidityDays: 60,
    virtualIbanCreditWorkingDays: 4,
  },

  refunds: {
    cardMinWorkingDays: 4,
    cardMaxWorkingDays: 8,
    merchantPendingWaitHours: 12,
    madaCardLimitDays: 45,
  },

  rejections: {
    idRenewRetryDays: 5,
    bureauRetryMinutes: 90,
    attemptsRetryHours: '12 to 36',
  },

  fraud: {
    investigationUpdateWorkingDays: 3,
  },

  escalations: {
    replyWorkingDays: 2,
  },

  disputes: {
    newOrderWaitCalendarDays: 5,
    followUpDays: 14,
    escalatedReplyHours: 72,
    closeDueDateDays: 5,
  },

  // Simulator behaviour (not KB content).
  simulator: {
    maxOpenTabs: 3,
    // Share of new tickets that arrive by email when the open tabs do not force a mix.
    emailShare: 0.35,
    maxFollowUpsPerWait: 2,
    maxAgentMessagesPerTicket: 40,
    maxNotesPerTicket: 20,
    maxProceduresPerTicket: 30,
    maxTicketsPerDay: 40,
    maxMessageChars: 2000,
    maxExtensionRequestDays: 60,
    maxWalletTopUpSar: 500,
    // Questions a trainee may ask the Knowledge Hub assistant on one ticket.
    maxKbQuestionsPerTicket: 15,
  },

  // How tickets reach a trainee. Trainees do not pick tickets: they arrive one at a time, like a
  // real queue, and how many run at once follows how well the trainee is doing.
  assignment: {
    enabled: true,
    // Tickets at the same time, by level. Every trainee starts on the first level.
    levels: [1, 2, 3],
    // Graded scores at or above this, this many times in a row, move the trainee up one level.
    levelUpScore: 80,
    levelUpStreak: 2,
    // A graded score below this sends the trainee back to the first level.
    levelDownScore: 60,
    // Seconds between two new tickets while the trainee is working, picked at random in this range.
    arrivalGapSec: [90, 240],
    // Seconds before the next ticket after the trainee finishes one and has a free slot.
    afterFinishGapSec: [20, 75],
    // Struggling right now: no new ticket while a customer has waited this long for a reply.
    holdWhileWaitingSec: 150,
  },

  // Messages the CRM sends on the agent's behalf in chat tickets. They count as agent messages, so
  // the customer-waiting timer stops until the customer writes again.
  automation: {
    enabled: true,
    // Sent as soon as a new chat ticket is assigned. Not on a handover, where it was already sent.
    // {agent} is the trainee's first name.
    greeting: {
      en: 'Hello, my name is {agent}, I will be helping you today.',
      ar: 'مرحبًا، معك {agent}، وسأكون في خدمتك اليوم.',
    },
    // Sent once per ticket, this many seconds after it was assigned, only if the trainee has not
    // written to the customer by then.
    followUpAfterSec: 180,
    followUp: {
      en: 'Thank you for waiting, I am still working on your request and I will be back shortly.',
      ar: 'شكرًا لانتظارك، ما زلت أعمل على طلبك وسأعود إليك قريبًا.',
    },
  },

  // Some finished tickets come back: the customer writes again and the ticket opens for another
  // trainee, with the whole history. Only for these articles and scenarios.
  handover: {
    enabled: true,
    // Chance that an eligible finished ticket comes back.
    chance: 0.35,
    // KB articles whose scenarios can come back: refunds and blocked accounts.
    articles: ['bnpl-refunds', 'pay-later-unauthorized-orders'],
    // Other scenarios about a blocked account.
    scenarios: ['rej-terminal', 'rej-not-showing'],
    // Only tickets finished with one of these stages come back.
    stages: ['RE', 'CL'],
    // Seconds after the first ticket was finished before the customer can write again.
    delaySec: [180, 900],
    // Only trainees active within this many hours can receive a handover.
    activeWithinHours: 12,
  },
};

// Flat list for the admin "Training values" page and the audit report.
export function listTrainingValues() {
  const t = TRAINING;
  const rows = [
    ['Product', 'Pay in 4 service fee', `${t.product.serviceFeePct}% capped at ${t.product.serviceFeeCapSar} SAR, plus ${t.product.vatPct}% VAT`],
    ['Product', 'Outstanding balance limit', `${t.product.outstandingLimitSar} SAR`],
    ['Product', 'Merchant payment link validity', `${t.product.merchantLinkValidityHours} hours`],
    ['Extend due dates', 'Self-service periods', t.extension.periods.map((d) => `${d} days`).join(', ')],
    ...t.extension.feeTable.map((r) => [
      'Extend due dates',
      `Fee for installment ${r.to ? `${r.from}-${r.to}` : `${r.from}+`} SAR`,
      r.fees.map((f, i) => `${t.extension.periods[i]}d: ${f} SAR`).join(', '),
    ]),
    ['Extend due dates', 'Latest overdue day that can still extend', `${t.extension.overdueMaxDays} days overdue`],
    ['Extend due dates', 'Agent extension approval time', `within ${t.extension.approvalHours} hours`],
    ...t.extension.agentIssues.map((r) => ['Extend for the customer when', r.issue, r.duration]),
    ['Payment management', 'Repayment link validity', `${t.repayment.paymentLinkValidityDays} days`],
    ['Payment management', 'Virtual IBAN credit time', `${t.repayment.virtualIbanCreditWorkingDays} working days`],
    ['Refunds', 'Refund to card', `${t.refunds.cardMinWorkingDays}-${t.refunds.cardMaxWorkingDays} working days`],
    ['Refunds', 'Merchant dashboard Pending: wait', `${t.refunds.merchantPendingWaitHours} hours`],
    ['Refunds', 'mada card refund cut-off', `${t.refunds.madaCardLimitDays} days after purchase`],
    ['Rejections', 'Retry after renewing ID', `${t.rejections.idRenewRetryDays} days`],
    ['Rejections', 'Credit bureau error: retry after', `${t.rejections.bureauRetryMinutes} minutes`],
    ['Rejections', 'Too many attempts, no time shown', `${t.rejections.attemptsRetryHours} hours`],
    ['Fraud', 'Investigation update', `within ${t.fraud.investigationUpdateWorkingDays} working days`],
    ['Escalations', 'Escalations team reply', `within ${t.escalations.replyWorkingDays} working days`],
    ['Disputes', 'Order status New: merchant wait', `${t.disputes.newOrderWaitCalendarDays} calendar days`],
    ['Disputes', 'Dispute team follow-up after in-app dispute', `within ${t.disputes.followUpDays} days`],
    ['Disputes', 'Reply after agent escalation', `within ${t.disputes.escalatedReplyHours} hours`],
    ['Disputes', 'Extend for the customer if due within', `${t.disputes.closeDueDateDays} days`],
    ['Simulator', 'Tickets at the same time, by level', t.assignment.levels.join(', ')],
    ['Simulator', 'Level up', `${t.assignment.levelUpStreak} scores of ${t.assignment.levelUpScore} or more in a row`],
    ['Simulator', 'Back to level 1', `a score below ${t.assignment.levelDownScore}`],
    ['Simulator', 'Time between new tickets', `${t.assignment.arrivalGapSec[0]}-${t.assignment.arrivalGapSec[1]} seconds`],
    ['Simulator', 'Handover chance (refund and blocked scenarios)', `${Math.round(t.handover.chance * 100)}%`],
  ];
  return rows.map(([area, label, value]) => ({ area, label, value }));
}

// Service fee for an order, charged with the first payment.
export function serviceFee(orderTotal) {
  const p = TRAINING.product;
  const fee = Math.min((orderTotal * p.serviceFeePct) / 100, p.serviceFeeCapSar);
  const vat = (fee * p.vatPct) / 100;
  const round = (n) => Math.round(n * 100) / 100;
  return { fee: round(fee), vat: round(vat), total: round(fee + vat) };
}

export function extensionFee(installmentAmount, periodDays) {
  const i = TRAINING.extension.periods.indexOf(periodDays);
  const row = TRAINING.extension.feeTable.find(
    (r) => installmentAmount >= r.from && (r.to === null || installmentAmount <= r.to),
  );
  return i >= 0 && row ? row.fees[i] : null;
}
