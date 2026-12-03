// training-config.js: the ONE place for every fee, day count, limit and SLA in the simulator.
//
// All values here are FICTIONAL training values. They are deliberately NOT Tabby's real
// numbers, because new hires are external until they are onboarded.
//
// TRAINING holds the Saudi values and the simulator settings. GENERAL_OVERRIDES holds what is
// different for General (UAE) candidates. trainingFor(region) gives the values for one region; the
// KB articles, the AI customers and the AI grader all read through it, so changing a value here
// changes it everywhere for that region. Restart the server after editing.

import { normRegion } from './regions.js';

export const TRAINING = {
  market: { country: 'Saudi Arabia', currency: 'SAR' },

  product: {
    planName: 'Pay in 4',
    payments: 4,
    serviceFeePct: 1.5,
    // In the market currency.
    serviceFeeCap: 40,
    vatPct: 15,
    minAge: 18,
    // Total open installments a customer may have at any time, set by regulation. In the market currency.
    outstandingLimit: 8000,
    merchantLinkValidityHours: 12,
  },

  extension: {
    // Self-service periods the customer can pick in the app.
    periods: [10, 20, 30],
    // Fee in the market currency by installment amount, one fee per period above.
    feeTable: [
      { from: 0, to: 50, fees: [6, 11, 16] },
      { from: 51, to: 100, fees: [9, 18, 27] },
      { from: 101, to: 200, fees: [12, 24, 36] },
      { from: 201, to: 400, fees: [15, 30, 45] },
      { from: 401, to: null, fees: [18, 36, 54] },
    ],
    // An overdue installment can still be extended up to this many days overdue. null: never.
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
    // Refunds after this many days go to the wallet, because mada cards cannot take them. null: no such rule.
    madaCardLimitDays: 45,
  },

  rejections: {
    // After renewing an expired ID with the government. null: the customer updates the ID in the app instead.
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
    // Share of new tickets in English when neither the candidate's setting nor the assessment fixes
    // the language. The rest are in Arabic.
    englishShare: 0.7,
    maxFollowUpsPerWait: 2,
    maxAgentMessagesPerTicket: 40,
    maxNotesPerTicket: 20,
    maxProceduresPerTicket: 30,
    maxTicketsPerDay: 40,
    maxMessageChars: 2000,
    maxExtensionRequestDays: 60,
    // In the market currency.
    maxWalletTopUp: 500,
    // Questions a trainee may ask the Knowledge Hub assistant on one ticket.
    maxKbQuestionsPerTicket: 15,
  },

  // How tickets reach a trainee. Trainees do not pick tickets: new customers keep arriving at random,
  // like a real queue, whatever the trainee's scores. Admins can set how many tickets each trainee
  // receives in total (the ticket limit on the Trainees page).
  assignment: {
    enabled: true,
    // Most tickets a trainee has open at the same time.
    maxAtOnce: 3,
    // Seconds from one customer's arrival to the next, picked at random in this range.
    arrivalGapSec: [45, 240],
    // A customer who arrived while the trainee was full is assigned this many seconds after the
    // trainee finishes a ticket, picked at random, so the next one can come almost at once.
    afterFinishGapSec: [3, 30],
    // Optional: no new ticket while a customer has waited this many seconds for a reply. 0 is off.
    holdWhileWaitingSec: 0,
  },

  // Assessments. Admins build them on the Assessments page: a fixed list of tickets, a time limit and
  // the tools allowed. These defaults apply to a candidate who has no assessment assigned.
  assessment: {
    defaults: {
      // Minutes from "Start the assessment" until open tickets are submitted. null is no limit.
      timeLimitMin: null,
      // Customers a candidate handles at the same time.
      maxAtOnce: 1,
      // Whether "Ask the Knowledge Hub" is available. Search and the articles always are.
      kbAssistant: false,
      // Whether finished refund and blocked-account tickets can come back to another candidate.
      handover: true,
    },
    // The customer candidates practise on before they start. It is never timed or graded.
    practiceScenario: 'overview-first-time',
    // Practice customers a candidate can open before starting. One keeps the way in simple: tour,
    // one practice customer, then a screen that offers only "Start the assessment".
    maxPracticeTickets: 1,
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

// What is different for General (UAE) candidates. Everything else is the same as TRAINING.
// Fictional training values shaped on the UAE knowledge base: Pay in 4 has no service fee, VAT is
// 5%, an overdue installment can never be extended, and an expired ID is updated in the app.
export const GENERAL_OVERRIDES = {
  market: { country: 'United Arab Emirates', currency: 'AED' },
  product: {
    serviceFeePct: 0,
    serviceFeeCap: 0,
    vatPct: 5,
    outstandingLimit: 18000,
    merchantLinkValidityHours: 18,
  },
  extension: {
    feeTable: [
      { from: 0, to: 50, fees: [5, 9, 14] },
      { from: 51, to: 100, fees: [8, 15, 23] },
      { from: 101, to: 200, fees: [10, 20, 30] },
      { from: 201, to: 400, fees: [13, 26, 39] },
      { from: 401, to: null, fees: [16, 32, 48] },
    ],
    overdueMaxDays: null,
  },
  repayment: { virtualIbanCreditWorkingDays: 3 },
  refunds: { madaCardLimitDays: null },
  rejections: { idRenewRetryDays: null },
  simulator: { maxWalletTopUp: 500 },
};

// The sections that hold market values. The rest (simulator behaviour, assignment, assessments,
// automation, handovers) is shared, and stays the same object, so a change to TRAINING shows in
// every region.
const MARKET_SECTIONS = ['market', 'product', 'extension', 'repayment', 'refunds', 'rejections', 'fraud', 'escalations', 'disputes'];

// The training values for one region. SA is TRAINING itself.
export function trainingFor(region) {
  if (normRegion(region) === 'SA') return TRAINING;
  const out = { ...TRAINING };
  for (const k of MARKET_SECTIONS) out[k] = { ...TRAINING[k], ...(GENERAL_OVERRIDES[k] ?? {}) };
  // Only the market part of the simulator section differs; the rest stays live.
  out.simulator = new Proxy(TRAINING.simulator, {
    get: (target, key) => (Object.hasOwn(GENERAL_OVERRIDES.simulator, key) ? GENERAL_OVERRIDES.simulator[key] : target[key]),
  });
  return out;
}

// Flat list for the admin "Training values" page.
export function listTrainingValues(region = 'SA') {
  const t = trainingFor(region);
  const cur = t.market.currency;
  const rows = [
    ['Product', 'Pay in 4 service fee', t.product.serviceFeePct ? `${t.product.serviceFeePct}% capped at ${t.product.serviceFeeCap} ${cur}, plus ${t.product.vatPct}% VAT` : 'No service fee'],
    ['Product', 'Outstanding balance limit', `${t.product.outstandingLimit} ${cur}`],
    ['Product', 'Merchant payment link validity', `${t.product.merchantLinkValidityHours} hours`],
    ['Extend due dates', 'Self-service periods', t.extension.periods.map((d) => `${d} days`).join(', ')],
    ...t.extension.feeTable.map((r) => [
      'Extend due dates',
      `Fee for installment ${r.to ? `${r.from}-${r.to}` : `${r.from}+`} ${cur}`,
      r.fees.map((f, i) => `${t.extension.periods[i]}d: ${f} ${cur}`).join(', '),
    ]),
    ['Extend due dates', 'Latest overdue day that can still extend', t.extension.overdueMaxDays === null ? 'Overdue installments cannot be extended' : `${t.extension.overdueMaxDays} days overdue`],
    ['Extend due dates', 'Agent extension approval time', `within ${t.extension.approvalHours} hours`],
    ...t.extension.agentIssues.map((r) => ['Extend for the customer when', r.issue, r.duration]),
    ['Payment management', 'Repayment link validity', `${t.repayment.paymentLinkValidityDays} days`],
    ['Payment management', 'Virtual IBAN credit time', `${t.repayment.virtualIbanCreditWorkingDays} working days`],
    ['Refunds', 'Refund to card', `${t.refunds.cardMinWorkingDays}-${t.refunds.cardMaxWorkingDays} working days`],
    ['Refunds', 'Merchant dashboard Pending: wait', `${t.refunds.merchantPendingWaitHours} hours`],
    ...(t.refunds.madaCardLimitDays === null ? [] : [['Refunds', 'mada card refund cut-off', `${t.refunds.madaCardLimitDays} days after purchase`]]),
    ...(t.rejections.idRenewRetryDays === null ? [] : [['Rejections', 'Retry after renewing ID', `${t.rejections.idRenewRetryDays} days`]]),
    ['Rejections', 'Credit bureau error: retry after', `${t.rejections.bureauRetryMinutes} minutes`],
    ['Rejections', 'Too many attempts, no time shown', `${t.rejections.attemptsRetryHours} hours`],
    ['Fraud', 'Investigation update', `within ${t.fraud.investigationUpdateWorkingDays} working days`],
    ['Escalations', 'Escalations team reply', `within ${t.escalations.replyWorkingDays} working days`],
    ['Disputes', 'Order status New: merchant wait', `${t.disputes.newOrderWaitCalendarDays} calendar days`],
    ['Disputes', 'Dispute team follow-up after in-app dispute', `within ${t.disputes.followUpDays} days`],
    ['Disputes', 'Reply after agent escalation', `within ${t.disputes.escalatedReplyHours} hours`],
    ['Disputes', 'Extend for the customer if due within', `${t.disputes.closeDueDateDays} days`],
    ['Simulator', 'Customers at once, without an assessment', `${t.assessment.defaults.maxAtOnce}`],
    ['Simulator', 'Tickets in English when the language is mixed', `${Math.round(t.simulator.englishShare * 100)}%`],
    ['Simulator', 'Most customers at once in any assessment', `${t.assignment.maxAtOnce}`],
    ['Simulator', 'Practice customers before the assessment', `${t.assessment.maxPracticeTickets}`],
    ['Simulator', 'Time between new customers', `${t.assignment.arrivalGapSec[0]}-${t.assignment.arrivalGapSec[1]} seconds`],
    ['Simulator', 'Next waiting customer after finishing a ticket', `${t.assignment.afterFinishGapSec[0]}-${t.assignment.afterFinishGapSec[1]} seconds`],
    ['Simulator', 'Handover chance (refund and blocked scenarios)', `${Math.round(t.handover.chance * 100)}%`],
  ];
  return rows.map(([area, label, value]) => ({ area, label, value }));
}

// Service fee for an order, charged with the first payment. t: the region's training values.
export function serviceFee(orderTotal, t = TRAINING) {
  const p = t.product;
  const fee = Math.min((orderTotal * p.serviceFeePct) / 100, p.serviceFeeCap);
  const vat = (fee * p.vatPct) / 100;
  const round = (n) => Math.round(n * 100) / 100;
  return { fee: round(fee), vat: round(vat), total: round(fee + vat) };
}

export function extensionFee(installmentAmount, periodDays, t = TRAINING) {
  const i = t.extension.periods.indexOf(periodDays);
  const row = t.extension.feeTable.find(
    (r) => installmentAmount >= r.from && (r.to === null || installmentAmount <= r.to),
  );
  return i >= 0 && row ? row.fees[i] : null;
}
