// tickets.js: ticket lifecycle, AI customer turns, Helper procedures and activity tracking.
//
// Written for serverless hosting: no timers and no state in memory. Work that outlasts a request
// runs through background(), and anything that was lost is picked up by sweepTickets() on the next
// poll. Every change to a ticket goes through mutateTicket(), which detects concurrent writers.

import { randomBytes, randomInt } from 'node:crypto';
import { waitUntil } from '@vercel/functions';
import { db, nowIso } from './db.js';
import { createCustomer, scenarioById, MOODS, BOT_GREETING, nudgeLines, planFollowUp, planReplyDelay, typingMs } from '../content/scenarios.js';
import { TRAINING as T } from '../content/training-config.js';
import { AiError } from './ai.js';
import { END_TOKEN, aiHistory, customerSystem, writeCustomerMessage } from './customer.js';
import { gradeTicket } from './grader.js';

const STAGES = { NE: 'New', OP: 'Opened', PE: 'Pending', ES: 'Escalated', HO: 'Hold', RE: 'Resolved', CL: 'Closed' };
export const FINISH_STAGES = ['RE', 'CL', 'ES'];
// Longer than the hosted function limit in vercel.json, so a live grading run is never failed.
const GRADING_STUCK_MS = 6 * 60000;
const REPLY_STUCK_MS = 90000;
const CREATING_STUCK_MS = 3 * 60000;
const msgId = () => randomBytes(5).toString('hex');
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// Keeps the function alive after the response on Vercel. Locally the promise simply runs.
function background(promise) {
  const guarded = promise.catch((err) => console.error('[tickets] background work failed:', err?.message ?? err));
  waitUntil(guarded);
  return guarded;
}

const parse = (t) => ({
  ...t,
  id: Number(t.id),
  user_id: Number(t.user_id),
  ctx: JSON.parse(t.ctx_json),
  account: JSON.parse(t.account_json),
  conversation: JSON.parse(t.conversation_json),
  activity: JSON.parse(t.activity_json),
  evaluation: t.evaluation_json ? JSON.parse(t.evaluation_json) : null,
});

const load = async (id) => {
  const row = await db.get('SELECT * FROM tickets WHERE id=?', id);
  return row ? parse(row) : null;
};

// Read, change and write back, retrying if another request changed the ticket in between.
// fn changes the ticket it receives. Returning { abort: value } leaves the ticket as it was.
async function mutateTicket(id, fn) {
  for (let attempt = 0; attempt < 8; attempt++) {
    const t = await load(id);
    if (!t) return { abort: { error: 'Ticket not found.', status: 404 } };
    const out = fn(t);
    if (out?.abort !== undefined) return out;
    const written = await db.run(
      `UPDATE tickets SET ctx_json=?, account_json=?, conversation_json=?, activity_json=?, evaluation_json=?, score=?, stage=?, status=?,
       customer_typing=?, nudges=?, finished_at=?, updated_at=?, version=version+1 WHERE id=? AND version=?`,
      JSON.stringify(t.ctx),
      JSON.stringify(t.account),
      JSON.stringify(t.conversation),
      JSON.stringify(t.activity),
      t.evaluation ? JSON.stringify(t.evaluation) : null,
      t.evaluation?.score ?? null,
      t.stage,
      t.status,
      t.customer_typing,
      t.nudges,
      t.finished_at ?? null,
      nowIso(),
      id,
      t.version,
    );
    if (written.changes === 1) return { ticket: t, ...out };
    await sleep(25 + Math.random() * 75);
  }
  throw new Error('Ticket is too busy to update.');
}

export async function ownedTicket(id, userId) {
  const t = await db.get('SELECT * FROM tickets WHERE id=? AND user_id=?', Number(id), userId);
  return t ? parse(t) : null;
}

// What the browser may see. Scenario, mood and expected handling stay on the server until grading.
export function clientTicket(p) {
  return {
    id: p.id,
    stage: p.stage,
    stageLabel: STAGES[p.stage],
    status: p.status,
    openedAt: p.opened_at,
    finishedAt: p.finished_at,
    updatedAt: p.updated_at,
    customerTyping: Boolean(p.customer_typing),
    replyPending: Boolean(p.ctx.reply),
    customerLang: p.lang,
    channel: p.ctx.channel ?? 'chat',
    subject: p.ctx.subject ?? null,
    account: p.account,
    conversation: p.conversation,
    evaluation: p.evaluation ? (({ reviewNotes, ...rest }) => rest)(p.evaluation) : p.evaluation,
    escalation: p.ctx.escalation ?? null,
  };
}

const VISIBLE = "('open','grading','graded','grade_failed')";

export async function listOpenTickets(userId) {
  await sweepTickets(userId);
  const rows = await db.all(`SELECT * FROM tickets WHERE user_id=? AND status IN ${VISIBLE} ORDER BY id`, userId);
  return rows.map((r) => clientTicket(parse(r)));
}

// ── AI customer ───────────────────────────────────────────────────────────────
const MOCK_LINES = {
  en: ['ok so what do i do now', 'I see. Can you explain that again?', 'Alright, thank you.'],
  ar: ['طيب وش أسوي الحين', 'ما فهمت، ممكن توضح أكثر؟', 'تمام، مشكور.'],
};

function pushSystem(conversation, text) {
  conversation.push({ id: msgId(), role: 'system', text, ts: nowIso() });
}

// Turn the customer's raw text into a stored message, handling attachments and the end token.
function customerMessage(raw, account, scenario, ctx) {
  let text = raw.trim();
  const ended = text.includes(END_TOKEN);
  text = text.split(END_TOKEN).join('').trim();
  const msg = { id: msgId(), role: 'customer', actor: account.customer.email, text, ts: nowIso() };
  const proof = scenario.proof ? scenario.proof(ctx) : null;
  const named = text.match(/\[Attachment: ([^\]]+)\]/);
  if (named) {
    if (proof && proof.startsWith(named[1].trim())) {
      msg.attachments = [{ name: named[1].trim(), description: proof.slice(proof.indexOf('(') + 1, proof.lastIndexOf(')')) }];
    } else {
      // The customer has no such document, so do not show a file that does not exist.
      msg.text = text.replace(/\[Attachment: [^\]]+\]/g, '').trim() || '...';
    }
  }
  return { msg, ended };
}

// Pull the subject line out of an email the customer wrote.
function splitEmail(raw) {
  const m = raw.trim().match(/^subject\s*:\s*(.+)\n+([\s\S]*)$/i);
  return m ? { subject: m[1].trim().slice(0, 150), body: m[2].trim() } : { subject: 'Customer email', body: raw.trim() };
}

// Keep open tickets mixed: if all open tickets share a channel, the next one uses the other.
function pickChannel(openChannels, forced) {
  if (forced === 'chat' || forced === 'email') return forced;
  const hasChat = openChannels.includes('chat');
  const hasEmail = openChannels.includes('email');
  if (hasChat && !hasEmail) return 'email';
  if (hasEmail && !hasChat) return 'chat';
  return Math.random() < T.simulator.emailShare ? 'email' : 'chat';
}

const ACTIVE_FOR_LIMIT = "('open','grading','creating')";

export async function createTicket(user, opts = {}) {
  const open = await db.all(`SELECT scenario_id, mood, customer_name, ctx_json FROM tickets WHERE user_id=? AND status IN ${ACTIVE_FOR_LIMIT}`, user.id);
  const limitError = { error: `You can have ${T.simulator.maxOpenTabs} open tickets at a time. Finish one first.`, status: 409 };
  if (open.length >= T.simulator.maxOpenTabs) return limitError;
  const startOfDay = new Date();
  startOfDay.setHours(0, 0, 0, 0);
  const today = await db.get('SELECT COUNT(*) AS n FROM tickets WHERE user_id=? AND opened_at>=?', user.id, startOfDay.toISOString());
  if (today.n >= T.simulator.maxTicketsPerDay) return { error: 'You have reached today\'s ticket limit. Please come back tomorrow, or ask your trainer.', status: 429 };

  const recent = (await db.all('SELECT scenario_id FROM tickets WHERE user_id=? ORDER BY id DESC LIMIT 8', user.id)).map((r) => r.scenario_id);
  const c = createCustomer({
    excludeScenarios: [...new Set([...open.map((o) => o.scenario_id), ...recent])],
    excludeMoods: open.map((o) => o.mood),
    excludeNames: open.map((o) => o.customer_name),
    lang: opts.lang,
    scenarioId: opts.scenarioId,
    moodKey: opts.moodKey,
  });
  c.ctx.channel = pickChannel(open.map((o) => JSON.parse(o.ctx_json).channel ?? 'chat'), opts.channel);
  const isEmail = c.ctx.channel === 'email';

  const now = nowIso();
  const conversation = [];
  pushSystem(conversation, 'Ticket created Group general');
  if (!isEmail) {
    pushSystem(conversation, 'Assigned to Tabby Bot by helpdesk_service');
    for (const line of BOT_GREETING[c.lang]) conversation.push({ id: msgId(), role: 'bot', actor: 'Tabby Bot', text: line, ts: now });
    pushSystem(conversation, 'Ticket unassigned by helpdesk_service');
  }
  pushSystem(conversation, `Assigned to ${user.username} by helpdesk_service`);

  // Take the slot first, so parallel requests, even on other instances, cannot pass the limit.
  const row = await db.get(
    `INSERT INTO tickets (user_id, scenario_id, lang, mood, customer_name, status, ctx_json, account_json, conversation_json, opened_at, updated_at)
     VALUES (?,?,?,?,?,'creating',?,?,?,?,?) RETURNING id`,
    user.id,
    c.scenario.id,
    c.lang,
    c.mood,
    c.account.customer.name,
    JSON.stringify(c.ctx),
    JSON.stringify(c.account),
    JSON.stringify(conversation),
    now,
    now,
  );
  const id = Number(row.id);
  const slots = (await db.all(`SELECT id FROM tickets WHERE user_id=? AND status IN ${ACTIVE_FOR_LIMIT} ORDER BY id`, user.id)).map((r) => Number(r.id));
  if (slots.indexOf(id) >= T.simulator.maxOpenTabs) {
    await db.run('DELETE FROM tickets WHERE id=?', id);
    return limitError;
  }

  let opening;
  try {
    opening = await writeCustomerMessage({
      system: customerSystem({ lang: c.lang, mood: c.mood, account: c.account }, c.scenario, c.ctx),
      messages: aiHistory([]),
      lang: c.lang,
      channel: c.ctx.channel,
      opening: true,
      mockText: isEmail
        ? c.lang === 'ar'
          ? 'Subject: مشكلة في طلبي\n\nالسلام عليكم،\nعندي مشكلة في طلبي وأحتاج مساعدتكم.\nشكرًا'
          : 'Subject: Problem with my order\n\nHello,\nI have a problem with my order and need your help.\nThanks'
        : c.lang === 'ar'
          ? 'السلام عليكم عندي مشكلة في طلبي'
          : 'hi i have a problem with my order',
    });
  } catch (err) {
    await db.run('DELETE FROM tickets WHERE id=?', id);
    if (err instanceof AiError) return { error: err.message, status: 503 };
    throw err;
  }

  const out = await mutateTicket(id, (t) => {
    if (isEmail) {
      const { subject, body } = splitEmail(opening.split(END_TOKEN).join(''));
      t.ctx.subject = subject;
      const { msg } = customerMessage(body, t.account, c.scenario, t.ctx);
      msg.subject = subject;
      t.conversation.push(msg);
    } else {
      t.conversation.push(customerMessage(opening, t.account, c.scenario, t.ctx).msg);
    }
    t.status = 'open';
  });
  // The row is gone if the AI took so long that a poll cleared it as stuck.
  if (out.abort) return { error: 'The customer took too long to connect. Please try again.', status: 503 };
  return { ticket: clientTicket(out.ticket) };
}

export { aiHistory };

// ── Customer replies ──────────────────────────────────────────────────────────
// A chat customer answers on their own time, like a real person: sometimes straight away, sometimes
// after a few minutes. ctx.reply holds the plan, and each poll moves it along:
//   { forId, dueAt }             away, comes back at dueAt
//   { forId, dueAt, startedAt }  typing, the AI is writing
//   { forId, text, revealAt }    typed, the message lands at revealAt
// CUSTOMER_REPLY_DELAY_MS replaces the human timing, for tests.
const fixedDelay = () => (process.env.CUSTOMER_REPLY_DELAY_MS ? Number(process.env.CUSTOMER_REPLY_DELAY_MS) : null);
const replyDelay = (mood) => fixedDelay() ?? planReplyDelay(mood);
const typingTime = (mood, text) => (fixedDelay() !== null ? 0 : typingMs(mood, text));
// Background work waits this long at most. Longer waits are picked up by the next poll.
const MAX_BACKGROUND_WAIT_MS = 1500;
// A customer never takes longer than this to answer, typing included.
const MAX_REPLY_MS = 300000;

const indexOfId = (conversation, id) => conversation.findIndex((m) => m.id === id);

// Has the agent written something the customer has not answered yet?
function unanswered(t) {
  const last = [...t.conversation].reverse().find((m) => m.role === 'customer' || m.role === 'agent');
  return last?.role === 'agent' ? last.id : null;
}

async function advanceReply(ticketId) {
  const t = await load(ticketId);
  if (!t || t.status !== 'open' || (t.ctx.channel ?? 'chat') === 'email' || !t.ctx.reply) return;
  const r = t.ctx.reply;
  const now = Date.now();
  if (r.text) {
    if (now >= r.revealAt) await deliverReply(ticketId);
    return;
  }
  const stuck = r.startedAt && now - r.startedAt >= REPLY_STUCK_MS;
  if (r.startedAt ? !stuck : now < r.dueAt) return;
  // Claim it, so two polls cannot write two replies.
  const claim = await mutateTicket(ticketId, (x) => {
    const y = x.ctx.reply;
    if (x.status !== 'open' || !y || y.text) return { abort: true };
    const n = Date.now();
    if (y.startedAt ? n - y.startedAt < REPLY_STUCK_MS : n < y.dueAt) return { abort: true };
    y.startedAt = n;
    x.customer_typing = 1;
    return undefined;
  });
  if (!claim.abort) background(writeReply(ticketId, claim.ticket.ctx.reply.startedAt));
}

async function writeReply(ticketId, startedAt) {
  const t = await load(ticketId);
  if (!t || t.status !== 'open' || t.ctx.reply?.startedAt !== startedAt) return;
  const scenario = scenarioById(t.scenario_id);
  const forId = unanswered(t) ?? t.ctx.reply.forId;
  const sent = t.conversation.filter((m) => m.role === 'customer').length;
  const mock = MOCK_LINES[t.lang][Math.min(2, sent - 1)] ?? MOCK_LINES[t.lang][2];
  let raw;
  let failure = null;
  try {
    if (!scenario) throw new AiError('This customer scenario no longer exists.', 'scenario');
    raw = await writeCustomerMessage({ system: customerSystem(t, scenario, t.ctx), messages: aiHistory(t.conversation), mockText: mock, lang: t.lang, channel: 'chat', onFail: 'throw' });
  } catch (err) {
    failure = err instanceof AiError ? err.message : 'AI error';
  }
  const out = await mutateTicket(ticketId, (x) => {
    if (x.status !== 'open' || x.ctx.reply?.startedAt !== startedAt) return { abort: true };
    if (failure) {
      pushSystem(x.conversation, `Customer could not reply: ${failure}`);
      x.ctx.reply = null;
      // Do not plan another try for the same message on every poll.
      x.ctx.replyFailedFor = forId;
      x.customer_typing = 0;
      return undefined;
    }
    const agentTs = Date.parse(x.conversation.find((m) => m.id === forId)?.ts ?? new Date(startedAt).toISOString());
    const revealAt = Math.min(startedAt + typingTime(x.mood, raw), agentTs + MAX_REPLY_MS);
    x.ctx.reply = { forId, text: raw, revealAt: Math.max(Date.now(), revealAt) };
    return undefined;
  });
  if (out.abort || failure) return;
  const wait = out.ticket.ctx.reply.revealAt - Date.now();
  if (wait <= MAX_BACKGROUND_WAIT_MS) {
    await sleep(Math.max(0, wait));
    await deliverReply(ticketId);
  }
}

async function deliverReply(ticketId) {
  await mutateTicket(ticketId, (x) => {
    const r = x.ctx.reply;
    if (x.status !== 'open' || !r?.text || Date.now() < r.revealAt) return { abort: true };
    const scenario = scenarioById(x.scenario_id);
    const { msg, ended } = customerMessage(r.text, x.account, scenario, x.ctx);
    msg.replyTo = r.forId;
    x.conversation.push(msg);
    x.customer_typing = 0;
    x.ctx.reply = null;
    if (ended) x.ctx.customerEnded = true;
    // The agent wrote again while the customer was typing, so the customer reads that next.
    const newest = [...x.conversation].reverse().find((m) => m.role === 'agent');
    if (newest && indexOfId(x.conversation, newest.id) > indexOfId(x.conversation, r.forId)) {
      x.ctx.reply = { forId: newest.id, dueAt: Date.now() + (fixedDelay() ?? 3000 + Math.random() * 12000) };
      x.ctx.customerEnded = false;
    }
    return undefined;
  });
}

function planReply(x, agentMsgId) {
  if (x.ctx.reply) {
    // Away or typing: the customer will read this one too when they come back.
    if (!x.ctx.reply.text && !x.ctx.reply.startedAt) x.ctx.reply.forId = agentMsgId;
    return;
  }
  x.ctx.reply = { forId: agentMsgId, dueAt: Date.now() + replyDelay(x.mood) };
}

// Hands a short wait to background work, so a quick reply does not wait for the next poll.
function nudgeReply(ticket) {
  const r = ticket.ctx.reply;
  if (!r || r.text || r.startedAt) return;
  const wait = r.dueAt - Date.now();
  if (wait <= MAX_BACKGROUND_WAIT_MS) background(sleep(Math.max(0, wait)).then(() => advanceReply(ticket.id)));
}

export async function addAgentMessage(t, kind, text, user, subject) {
  const clean = String(text ?? '').trim().slice(0, T.simulator.maxMessageChars);
  if (!clean) return { error: 'Type a message first.', status: 400 };
  const id = msgId();
  const out = await mutateTicket(t.id, (x) => {
    if (x.status !== 'open') return { abort: { error: 'This ticket is finished.', status: 409 } };
    if (kind === 'note') {
      if (x.conversation.filter((m) => m.role === 'note').length >= T.simulator.maxNotesPerTicket) return { abort: { error: 'This ticket has reached its note limit.', status: 429 } };
      x.conversation.push({ id, role: 'note', actor: user.username, text: clean, ts: nowIso() });
      return undefined;
    }
    if (x.conversation.filter((m) => m.role === 'agent').length >= T.simulator.maxAgentMessagesPerTicket) {
      return { abort: { error: 'This ticket has reached its message limit. Please finish it.', status: 429 } };
    }
    const msg = { id, role: 'agent', actor: user.username, text: clean, ts: nowIso() };
    if (x.ctx.channel === 'email') {
      msg.subject = String(subject ?? `Re: ${x.ctx.subject ?? ''}`).trim().slice(0, 200);
    } else {
      // The customer replies again, so the chat is live again.
      x.ctx.customerEnded = false;
      planReply(x, id);
    }
    x.conversation.push(msg);
    x.nudges = 0;
    return undefined;
  });
  if (out.abort) return out.abort;
  // An email customer does not write back in this simulation.
  if (kind !== 'note' && out.ticket.ctx.channel !== 'email') nudgeReply(out.ticket);
  return { ok: true };
}

// ── Activity tracking ─────────────────────────────────────────────────────────
// What the browser may report. Everything else is written only by server code.
const CLIENT_ACTIVITY = new Set([
  'tab_open', 'order_open', 'events_filter', 'events_search', 'event_open', 'browse_transactions',
  'merchant_info', 'merchant_dashboard', 'previous_ticket_open', 'helper_open', 'attachment_open',
]);
const MAX_CLIENT_ACTIVITY = 300;

function pushActivity(t, type, detail, src, maxLen) {
  // eslint-disable-next-line no-control-regex
  const d = String(detail ?? '').replace(/[\u0000-\u001f\u007f]+/g, ' ').slice(0, maxLen);
  const last = t.activity[t.activity.length - 1];
  if (last && last.type === type && last.detail === d) return false; // collapse exact repeats
  t.activity.push({ ts: nowIso(), type, detail: d, src });
  return true;
}

export async function logClientActivity(ticketId, type, detail) {
  if (!CLIENT_ACTIVITY.has(type)) return false;
  await mutateTicket(ticketId, (t) => {
    if (t.status !== 'open' || t.activity.length >= MAX_CLIENT_ACTIVITY) return { abort: true };
    return pushActivity(t, type, detail, 'browser', 300) ? undefined : { abort: true };
  });
  return true;
}

export async function logServerActivity(ticketId, type, detail) {
  await mutateTicket(ticketId, (t) => {
    if (t.status !== 'open') return { abort: true };
    return pushActivity(t, type, detail, 'server', 2000) ? undefined : { abort: true };
  });
}

// ── Helper procedures ─────────────────────────────────────────────────────────
function findPurchase(account, id) {
  return account.purchases.find((p) => p.id === id);
}

function addEvent(account, tag, category, text, opts = {}) {
  account.events.unshift({ id: `ev${msgId()}`, ts: nowIso(), tag, category, text, amount: opts.amount ?? null, status: opts.status ?? null, failed: false, purchaseId: opts.purchaseId ?? null, details: opts.details ?? [] });
}

// Applies one procedure to a ticket in memory. Returns { error, status } or { result }.
function applyProcedure(t, name, params, user, link) {
  const a = t.account;
  const p = params ?? {};
  let result = {};
  let line;
  let detail;

  switch (name) {
    case 'block_account': {
      if (a.customer.restrictions.some((r) => r.group === 'Antifraud')) return { error: 'This account is already blocked.', status: 409 };
      a.customer.restrictions.push({ group: 'Antifraud', lines: ['Fraud investigation, Customer ID, temporary'] });
      addEvent(a, 'ACCOUNT BLOCKED', 'personal', 'Account blocked by agent');
      line = 'Account blocked';
      detail = 'Blocked the account';
      break;
    }
    case 'unblock_account': {
      const before = a.customer.restrictions.length;
      a.customer.restrictions = a.customer.restrictions.filter((r) => r.group !== 'Antifraud');
      if (a.customer.restrictions.length === before) return { error: 'There is no agent block to remove. Automated restrictions cannot be removed.', status: 409 };
      addEvent(a, 'ACCOUNT UNBLOCKED', 'personal', 'Account unblocked by agent');
      line = 'Account unblocked';
      detail = 'Unblocked the account';
      break;
    }
    case 'extend_due_date': {
      const pur = findPurchase(a, p.purchaseId);
      const inst = pur?.installments.find((i) => i.n === Number(p.installment));
      const issue = T.extension.agentIssues.find((i) => i.key === p.reason);
      const days = Number(p.days);
      if (!pur || !inst) return { error: 'Choose an order and an installment.', status: 400 };
      if (!issue) return { error: 'Choose a reason.', status: 400 };
      if (!Number.isInteger(days) || days < 1 || days > T.simulator.maxExtensionRequestDays) return { error: 'Enter the number of days.', status: 400 };
      if (inst.status !== 'UPCOMING') return { error: `Installment ${inst.n} is ${inst.status.toLowerCase()}, so it cannot be extended here.`, status: 409 };
      if (inst.extended) return { error: `Installment ${inst.n} has already been extended once.`, status: 409 };
      inst.extended = true;
      inst.originalDue = inst.due;
      inst.due = new Date(Date.parse(inst.due) + days * 86400000).toISOString();
      addEvent(a, 'EXTENSION', 'transactions', `${pur.merchant.name} installment ${inst.n} extended ${days} days`, { status: 'PENDING', purchaseId: pur.id, details: [['Reason', issue.issue], ['Requested by', user.username], ['Approval', `within ${T.extension.approvalHours} hours`]] });
      line = `Extension requested: ${pur.merchant.name} installment ${inst.n}, ${days} days, ${issue.issue}`;
      detail = line;
      result = { message: `Request submitted. Approval within ${T.extension.approvalHours} hours.` };
      break;
    }
    case 'create_payment_link': {
      const pur = findPurchase(a, p.purchaseId);
      if (!pur) return { error: 'Choose an order.', status: 400 };
      if (!Array.isArray(p.installments) || !p.installments.length) return { error: 'Choose at least one installment.', status: 400 };
      const nums = [...new Set(p.installments.map(Number))];
      const payable = (n) => pur.installments.some((i) => i.n === n && (i.status === 'UPCOMING' || i.status === 'OVERDUE'));
      if (!nums.every(payable)) return { error: 'Choose installments that still need paying.', status: 409 };
      const reason = String(p.reason || '').slice(0, 120);
      addEvent(a, 'PAYMENT LINK', 'transactions', `${pur.merchant.name} payment link created`, { purchaseId: pur.id, details: [['Installments', nums.join(', ')], ['Reason', reason], ['Link', link.url]] });
      line = `Payment link created: ${pur.merchant.name}, installments ${nums.join(', ')}`;
      detail = `${line}, reason: ${reason}`;
      result = { link: link.url, message: `Link created. Active for ${T.repayment.paymentLinkValidityDays} days or until paid.` };
      break;
    }
    case 'create_virtual_iban': {
      addEvent(a, 'VIRTUAL IBAN', 'transactions', 'Virtual IBAN created', { details: [['IBAN', link.iban]] });
      line = 'Virtual IBAN created';
      detail = line;
      result = { iban: link.iban, message: `Share it with the customer. Credit reaches the wallet within ${T.repayment.virtualIbanCreditWorkingDays} working days.` };
      break;
    }
    case 'top_up_wallet': {
      const amount = Number(p.amount);
      if (!(amount > 0 && amount <= T.simulator.maxWalletTopUpSar)) return { error: `Enter an amount up to ${T.simulator.maxWalletTopUpSar} SAR.`, status: 400 };
      const reason = String(p.reason || '').slice(0, 120);
      a.customer.wallet.balance += amount;
      addEvent(a, 'WALLET TOP-UP', 'transactions', 'Wallet top-up by agent', { amount, status: 'PAID', details: [['Reason', reason]] });
      line = `Wallet topped up: ${amount} SAR`;
      detail = `${line}, reason: ${reason}`;
      break;
    }
    case 'create_fraud_case': {
      const pur = findPurchase(a, p.purchaseId);
      if (!pur) return { error: 'Choose the order.', status: 400 };
      const answers = String(p.notes || '').slice(0, 1500);
      addEvent(a, 'FRAUD CASE', 'orders', `Did not make a purchase: ${pur.merchant.name}`, { purchaseId: pur.id, status: 'PENDING', details: [['Team', 'Anti-fraud'], ['Answers', answers || '(none)']] });
      t.ctx.escalation = { reason: 'Did not make a purchase', from: 'CX', to: 'Anti-fraud' };
      line = `Fraud case created: ${pur.merchant.name}`;
      detail = `${line}. Notes: ${answers || '(none)'}`;
      break;
    }
    case 'escalate': {
      const team = p.team === 'Disputes' || p.team === 'Escalations' ? p.team : null;
      if (!team) return { error: 'Choose a team.', status: 400 };
      const reason = String(p.reason || '').trim().slice(0, 1500);
      if (!reason) return { error: 'Add the context the team needs.', status: 400 };
      t.ctx.escalation = { reason: reason.slice(0, 120), from: 'CX', to: team };
      line = `Escalated to ${team} team`;
      detail = `${line}. Context: ${reason}`;
      break;
    }
    case 'report_technical_issue': {
      const d = String(p.description || '').trim().slice(0, 1000);
      if (!d) return { error: 'Describe the issue.', status: 400 };
      addEvent(a, 'TECH ISSUE', 'incidents', 'Technical issue reported', { status: 'PENDING', details: [['Description', d]] });
      line = 'Technical issue reported';
      detail = `${line}: ${d}`;
      break;
    }
    default:
      return { error: 'Unknown procedure.', status: 400 };
  }

  pushSystem(t.conversation, `${line} by ${user.username}`);
  pushActivity(t, 'procedure', detail, 'server', 2000);
  return { result };
}

export async function runProcedure(t, name, params, user) {
  // Made once, so a retry after a concurrent write does not change the link shown to the trainee.
  const link = {
    url: `https://pay.training.example/${randomBytes(6).toString('hex')}`,
    iban: `SA00 TRNG ${randomInt(1000, 9999)} ${randomInt(1000, 9999)} ${randomInt(1000, 9999)}`,
  };
  let result = {};
  const out = await mutateTicket(t.id, (x) => {
    if (x.status !== 'open') return { abort: { error: 'This ticket is finished.', status: 409 } };
    if (x.activity.filter((a) => a.type === 'procedure').length >= T.simulator.maxProceduresPerTicket) {
      return { abort: { error: 'This ticket has reached its procedure limit.', status: 429 } };
    }
    const r = applyProcedure(x, name, params, user, link);
    if (r.error) return { abort: r };
    result = r.result;
    return undefined;
  });
  if (out.abort) return out.abort;
  return { ok: true, result };
}

// ── Stage changes and grading ─────────────────────────────────────────────────
function changeStage(x, stage, user) {
  if (stage === x.stage) return;
  pushSystem(x.conversation, `Ticket status changed from ${STAGES[x.stage]} to ${STAGES[stage]} by ${user.username}`);
  pushActivity(x, 'stage', STAGES[stage], 'server', 2000);
  x.stage = stage;
}

export async function setStage(t, stage, user) {
  if (!Object.hasOwn(STAGES, String(stage))) return { error: 'Unknown stage.', status: 400 };
  const out = await mutateTicket(t.id, (x) => {
    if (x.status !== 'open') return { abort: { error: 'This ticket is finished.', status: 409 } };
    changeStage(x, stage, user);
    return undefined;
  });
  return out.abort ?? { ok: true };
}

export async function finishTicket(t, stage, user) {
  const out = await mutateTicket(t.id, (x) => {
    // Open, or a failed grade being retried. A graded or dismissed ticket cannot be graded again.
    if (x.status !== 'open' && x.status !== 'grade_failed') return { abort: { error: 'This ticket has already been finished.', status: 409 } };
    if (x.status === 'open') {
      if (!x.conversation.some((m) => m.role === 'agent')) return { abort: { error: 'Reply to the customer before finishing this ticket.', status: 400 } };
      changeStage(x, FINISH_STAGES.includes(stage) ? stage : 'RE', user);
      // What the customer was doing at that moment, so the grader does not read a pending reply as silence.
      const r = x.ctx.reply;
      x.ctx.pendingAtFinish = !r ? null : r.text || r.startedAt ? 'typing' : 'away';
    }
    x.status = 'grading';
    x.evaluation = null;
    x.finished_at = x.finished_at ?? nowIso();
    x.customer_typing = 0;
    x.ctx.reply = null;
    return undefined;
  });
  if (out.abort) return out.abort;
  background(runGrading(t.id));
  return { ok: true };
}

async function runGrading(ticketId) {
  const t = await load(ticketId);
  const scenario = scenarioById(t.scenario_id);
  let evaluation;
  try {
    evaluation = await gradeTicket({ ticket: t, scenario, ctx: t.ctx, account: t.account, conversation: t.conversation, activity: t.activity });
  } catch (err) {
    console.error('[grader] failed:', err?.code ?? err?.name ?? 'error');
    await markGradeFailed(ticketId, err instanceof AiError ? err.message : 'The evaluation failed. Please retry.');
    return;
  }
  await mutateTicket(ticketId, (x) => {
    if (x.status !== 'grading') return { abort: true };
    x.status = 'graded';
    x.evaluation = evaluation;
    return undefined;
  });
}

async function markGradeFailed(ticketId, message) {
  await mutateTicket(ticketId, (x) => {
    if (x.status !== 'grading') return { abort: true };
    x.status = 'grade_failed';
    x.evaluation = { error: message };
    return undefined;
  });
}

export async function dismissTicket(t) {
  const out = await mutateTicket(t.id, (x) => {
    // A failed grade stays open so it can be retried, otherwise the ticket would have no score.
    if (x.status !== 'graded') return { abort: { error: 'Finish the ticket first.', status: 409 } };
    x.status = 'archived';
    return undefined;
  });
  return out.abort ?? { ok: true };
}

// ── Follow-ups and recovery, driven by the trainee's own polling ──────────────
async function sendFollowUp(ticketId, lastId) {
  const t = await load(ticketId);
  if (!t) return;
  const lines = nudgeLines(t.mood, t.lang, t.account.customer.nationalId.gender);
  const canned = lines[t.nudges] ?? lines[0] ?? '...';
  const last = t.conversation.find((m) => m.id === lastId);
  const minutes = Math.max(1, Math.round((Date.now() - Date.parse(last.ts)) / 60000));
  let raw = canned;
  try {
    const scenario = scenarioById(t.scenario_id);
    if (!scenario) throw new Error('scenario');
    raw = await writeCustomerMessage({
      system: customerSystem(t, scenario, t.ctx),
      messages: [...aiHistory(t.conversation), { role: 'user', content: `(The agent has not replied for about ${minutes} minutes. Send one short follow-up in character, in your language. Do not add new facts.)` }],
      mockText: canned,
      lang: t.lang,
      channel: 'chat',
    });
  } catch {
    raw = canned; // A waiting customer should still chase even if the AI call fails.
  }
  await mutateTicket(ticketId, (fresh) => {
    if (fresh.status !== 'open') return { abort: true };
    // The agent replied while this was being written, so the follow-up is no longer needed.
    const chat = fresh.conversation.filter((m) => m.role === 'customer' || m.role === 'agent');
    if (chat[chat.length - 1]?.id !== lastId) return { abort: true };
    const text = raw.split(END_TOKEN).join('').replace(/\[Attachment: [^\]]+\]/g, '').trim() || canned;
    fresh.conversation.push({ id: msgId(), role: 'customer', actor: fresh.account.customer.email, text, ts: nowIso() });
    fresh.nudges += 1;
    return undefined;
  });
}

// Runs on each poll. Serverless has no timers, so this is what moves waiting tickets along.
export async function sweepTickets(userId) {
  const now = Date.now();
  await db.run("DELETE FROM tickets WHERE user_id=? AND status='creating' AND updated_at<?", userId, new Date(now - CREATING_STUCK_MS).toISOString());
  const rows = await db.all("SELECT * FROM tickets WHERE user_id=? AND status IN ('open','grading')", userId);
  for (const row of rows) {
    const t = parse(row);

    if (t.status === 'grading') {
      if (Date.parse(t.updated_at) < now - GRADING_STUCK_MS) await markGradeFailed(t.id, 'The evaluation was interrupted. Please retry.');
      continue;
    }

    const chat = (t.ctx.channel ?? 'chat') === 'chat';
    // The agent is waiting on the customer. Plan a reply if none is planned, for example after a
    // restart lost one, then move it along. A lost typing job is retried by advanceReply.
    const waitingOn = chat ? unanswered(t) : null;
    if (waitingOn && !t.ctx.reply && t.ctx.replyFailedFor !== waitingOn) {
      const planned = await mutateTicket(t.id, (x) => {
        if (x.status !== 'open' || x.ctx.reply || unanswered(x) !== waitingOn) return { abort: true };
        planReply(x, waitingOn);
        return undefined;
      });
      if (!planned.abort) nudgeReply(planned.ticket);
    }
    if (chat && (waitingOn || t.ctx.reply)) {
      await advanceReply(t.id);
      continue;
    }

    if (!chat || t.stage !== 'OP' || t.ctx.customerEnded || t.nudges >= T.simulator.maxFollowUpsPerWait) continue;
    const last = [...t.conversation].reverse().find((m) => m.role === 'customer' || m.role === 'agent');
    if (last?.role !== 'customer') continue;

    // Decide once for this wait. Most calm customers will never chase, most angry ones will.
    if (t.ctx.wait?.forId !== last.id) {
      const fireAt = planFollowUp(t.mood, Date.parse(last.ts), t.nudges);
      await mutateTicket(t.id, (x) => {
        if (x.ctx.wait?.forId === last.id) return { abort: true };
        x.ctx.wait = { forId: last.id, fireAt };
        return undefined;
      });
      continue;
    }
    if (t.ctx.wait.fireAt && now >= t.ctx.wait.fireAt) {
      // Claim it, so a second poll cannot send the same follow-up.
      const claim = await mutateTicket(t.id, (x) => {
        if (!x.ctx.wait?.fireAt || x.ctx.wait.forId !== last.id) return { abort: true };
        x.ctx.wait.fireAt = null;
        return undefined;
      });
      if (!claim.abort) background(sendFollowUp(t.id, last.id));
    }
  }
}

// ── Results views ─────────────────────────────────────────────────────────────
function resultRow(t) {
  const scenario = scenarioById(t.scenario_id);
  return {
    id: t.id,
    title: scenario?.title ?? t.scenario_id,
    mood: MOODS[t.mood]?.label ?? t.mood,
    lang: t.lang,
    channel: t.ctx.channel ?? 'chat',
    customer: t.customer_name,
    status: t.status,
    stage: STAGES[t.stage],
    openedAt: t.opened_at,
    finishedAt: t.finished_at,
    score: t.evaluation?.score ?? null,
    band: t.evaluation?.band ?? null,
  };
}

export async function traineeResults(userId) {
  return (await db.all("SELECT * FROM tickets WHERE user_id=? AND status<>'creating' ORDER BY id DESC", userId)).map((r) => resultRow(parse(r)));
}

// A trainee sees only graded tickets, so the scenario and mood of an open ticket stay hidden.
export async function myResults(userId) {
  const rows = await db.all("SELECT * FROM tickets WHERE user_id=? AND status IN ('graded','archived') AND evaluation_json IS NOT NULL ORDER BY id DESC", userId);
  return rows.map((r) => resultRow(parse(r)));
}

export async function myGradedTicket(id, userId) {
  const t = await ownedTicket(id, userId);
  if (!t || !['graded', 'archived'].includes(t.status)) return null;
  return clientTicket(t);
}

export async function adminTicket(id) {
  const t = await load(Number(id));
  if (!t) return null;
  return { ...clientTicket(t), activity: t.activity, scenarioTitle: scenarioById(t.scenario_id)?.title, mood: MOODS[t.mood]?.label, reviewNotes: t.evaluation?.reviewNotes ?? [] };
}

export const extensionReasons = () => T.extension.agentIssues.map(({ key, issue }) => ({ key, issue }));
