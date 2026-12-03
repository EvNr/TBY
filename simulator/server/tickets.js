// tickets.js: ticket lifecycle, AI customer turns, Helper procedures and activity tracking.
//
// Written for serverless hosting: no timers and no state in memory. Work that outlasts a request
// runs through background(), and anything that was lost is picked up by sweepTickets() on the next
// poll. Every change to a ticket goes through mutateTicket(), which detects concurrent writers.
//
// Every ticket belongs to the market of its candidate (ctx.region, content/regions.js): its customer,
// account, procedures, wording and grading all follow it. Tickets from before regions are Saudi.

import { randomBytes, randomInt, randomUUID } from 'node:crypto';
import { waitUntil } from '@vercel/functions';
import { db, nowIso } from './db.js';
import { createCustomer, scenarioById, scenariosFor, MOODS, BOT_GREETING, nudgeLines, planFollowUp, planReplyDelay, typingMs } from '../content/scenarios.js';
import { TRAINING as T, trainingFor } from '../content/training-config.js';
import { REGIONS, normRegion } from '../content/regions.js';
import { AiError, assistTurn } from './ai.js';
import { END_TOKEN, aiHistory, customerSystem, writeCustomerMessage } from './customer.js';
import { gradeTicket } from './grader.js';
import { candidateState, publicState, itemFor } from './assessment.js';
import { AREAS, COMPLIANCE, finalScore } from '../content/quality-framework.js';

const STAGES = { NE: 'New', OP: 'Opened', PE: 'Pending', ES: 'Escalated', HO: 'Hold', RE: 'Resolved', CL: 'Closed' };
export const FINISH_STAGES = ['RE', 'CL', 'ES'];
// Longer than the hosted function limit in vercel.json, so a live grading run is never failed.
const GRADING_STUCK_MS = 6 * 60000;
const REPLY_STUCK_MS = 90000;
const CREATING_STUCK_MS = 3 * 60000;
const msgId = () => randomBytes(5).toString('hex');
// The trainee's own last message to the customer: not an automated one.
const lastTraineeText = (conversation) => [...conversation].reverse().find((m) => m.role === 'agent' && !m.auto)?.text ?? '';
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
// A background wait. Unref'd, so a pending customer reply never keeps a finished process alive.
const idle = (ms) => new Promise((resolve) => setTimeout(resolve, ms).unref?.());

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
  practice: Boolean(Number(t.practice ?? 0)),
});

const load = async (id) => {
  const row = await db.get('SELECT * FROM tickets WHERE id=?', id);
  return row ? parse(row) : null;
};

// The market of a ticket.
const regionOf = (t) => normRegion(t.ctx?.region);
// A ticket's scenario as its region tells it. null when the scenario does not serve that region.
const scenarioOf = (t) => scenarioById(t.scenario_id, regionOf(t));

// What the CRM needs to show an account in its market, for accounts made before regions existed.
function marketOf(region) {
  const R = REGIONS[region];
  return { region, country: R.country, currency: R.currency, currencyAr: R.currencyAr, tz: R.tz, idName: R.idShort, phoneIdCheck: R.phoneIdCheck };
}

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
// Only admins see evaluations. A trainee sees a finished ticket only as finished.
export function clientTicket(p, viewer) {
  const staff = viewer?.role === 'admin';
  const region = normRegion(p.ctx.region);
  return {
    id: p.id,
    ref: p.ref,
    region,
    referenceId: p.ctx.referenceId ?? null,
    stage: p.stage,
    stageLabel: STAGES[p.stage],
    status: staff || p.status === 'open' ? p.status : 'finished',
    openedAt: p.opened_at,
    finishedAt: p.finished_at,
    updatedAt: p.updated_at,
    customerTyping: Boolean(p.customer_typing),
    replyPending: Boolean(p.ctx.reply),
    // When the customer comes back or the typed message lands, so the page checks right then.
    replyAt: p.ctx.reply ? (p.ctx.reply.text ? p.ctx.reply.revealAt : p.ctx.reply.startedAt ? null : p.ctx.reply.dueAt) ?? null : null,
    practice: Boolean(p.practice),
    timeUp: Boolean(p.ctx.timeUp),
    customerLang: p.lang,
    channel: p.ctx.channel ?? 'chat',
    subject: p.ctx.subject ?? null,
    account: p.account?.market ? p.account : { ...p.account, market: marketOf(region) },
    conversation: p.conversation,
    evaluation: staff && p.evaluation ? (({ reviewNotes, ...rest }) => rest)(p.evaluation) : null,
    escalation: p.ctx.escalation ?? null,
    handover: p.ctx.handover ? { fromUser: p.ctx.handover.fromUser, reopenedAt: p.ctx.handover.reopenedAt ?? null, summary: p.ctx.handover.summary ?? null } : null,
  };
}

// Admins keep finished tickets on screen to read the evaluation. A trainee's finished ticket leaves
// their screen at once, like a resolved ticket leaves a real agent's queue.
const VISIBLE_STAFF = "('open','grading','graded','grade_failed')";

export async function listOpenTickets(user) {
  const notice = await deliverTickets(user);
  await sweepTickets(user.id);
  const staff = user.role === 'admin';
  const rows = await db.all(`SELECT * FROM tickets WHERE user_id=? AND status IN ${staff ? VISIBLE_STAFF : "('open')"} ORDER BY id`, user.id);
  const incoming = Boolean(await db.get("SELECT id FROM tickets WHERE user_id=? AND status='creating'", user.id));
  const assessment = user.role === 'trainee' ? await assessmentFor(user.id) : null;
  return { tickets: rows.map((r) => clientTicket(parse(r), user)), incoming, notice, assessment };
}

// ── AI customer ───────────────────────────────────────────────────────────────
// Offline replies, in each region's Arabic.
const MOCK_LINES = {
  SA: {
    en: ['ok so what do i do now', 'I see. Can you explain that again?', 'Alright, thank you.'],
    ar: ['طيب وش أسوي الحين', 'ما فهمت، ممكن توضح أكثر؟', 'تمام، مشكور.'],
  },
  GENERAL: {
    en: ['ok so what do i do now', 'I see. Can you explain that again?', 'Alright, thank you.'],
    ar: ['طيب شو أسوي الحين', 'ما فهمت، ممكن توضح أكثر؟', 'تمام، مشكور.'],
  },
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

const startOfToday = () => {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d.toISOString();
};
const ticketsToday = async (userId) => (await db.get("SELECT COUNT(*) AS n FROM tickets WHERE user_id=? AND practice=0 AND status<>'queued' AND opened_at>=?", userId, startOfToday())).n;

// opts.limit is set by automatic assignment: the trainee's current capacity, counting only tickets
// still being worked on. Without it, the fixed tab limit applies, as for an admin taking tickets by hand.
// opts.practice makes an untimed practice ticket that is never graded. opts.endsAt is when the
// assessment's time runs out, so the ticket refuses work after it. opts.region: the market, which is
// the candidate's own; an admin taking a ticket by hand may choose it.
export async function createTicket(user, opts = {}) {
  const region = normRegion(opts.region ?? user.region);
  if (opts.scenarioId && scenarioById(opts.scenarioId, region) === null) return { error: `This scenario is not available for ${REGIONS[region].label}.`, status: 400 };
  const limit = opts.limit ?? T.simulator.maxOpenTabs;
  const activeSet = opts.limit ? "('open','creating')" : ACTIVE_FOR_LIMIT;
  // Automatic assignment never counts a practice ticket, so a stray one cannot block the assessment.
  const kind = opts.limit ? ' AND practice=0' : '';
  const open = await db.all(`SELECT scenario_id, mood, customer_name, ctx_json FROM tickets WHERE user_id=? AND status IN ${activeSet}${kind}`, user.id);
  const limitError = { error: `You can have ${limit} open tickets at a time. Finish one first.`, status: 409 };
  if (open.length >= limit) return limitError;
  if ((await ticketsToday(user.id)) >= T.simulator.maxTicketsPerDay) return { error: 'You have reached today\'s ticket limit. Please come back tomorrow, or ask your trainer.', status: 429 };

  const recent = (await db.all('SELECT scenario_id FROM tickets WHERE user_id=? AND practice=0 ORDER BY id DESC LIMIT 8', user.id)).map((r) => r.scenario_id);
  const c = createCustomer({
    excludeScenarios: [...new Set([...open.map((o) => o.scenario_id), ...recent])],
    excludeMoods: open.map((o) => o.mood),
    excludeNames: open.map((o) => o.customer_name),
    lang: opts.lang,
    scenarioId: opts.scenarioId,
    moodKey: opts.moodKey,
    region,
  });
  // The Arabic the customer writes in: their own dialect, else the region's.
  c.ctx.dialect = c.persona.dialectEn ?? REGIONS[c.region].dialectEn;
  c.ctx.referenceId = randomUUID();
  c.ctx.channel = pickChannel(open.map((o) => JSON.parse(o.ctx_json).channel ?? 'chat'), opts.channel);
  if (opts.endsAt) c.ctx.endsAt = opts.endsAt;
  if (opts.assessmentItem !== undefined) c.ctx.assessmentItem = opts.assessmentItem;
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
    `INSERT INTO tickets (ref, user_id, scenario_id, lang, mood, customer_name, status, ctx_json, account_json, conversation_json, practice, opened_at, updated_at)
     VALUES (?,?,?,?,?,?,'creating',?,?,?,?,?,?) RETURNING id`,
    randomUUID(),
    user.id,
    c.scenario.id,
    c.lang,
    c.mood,
    c.account.customer.name,
    JSON.stringify(c.ctx),
    JSON.stringify(c.account),
    JSON.stringify(conversation),
    opts.practice ? 1 : 0,
    now,
    now,
  );
  const id = Number(row.id);
  const slots = (await db.all(`SELECT id FROM tickets WHERE user_id=? AND status IN ${activeSet}${kind} ORDER BY id`, user.id)).map((r) => Number(r.id));
  if (slots.indexOf(id) >= limit) {
    await db.run('DELETE FROM tickets WHERE id=?', id);
    return limitError;
  }
  if (opts.limit && !(await wonArrival(user.id, id))) {
    await db.run('DELETE FROM tickets WHERE id=?', id);
    return { error: 'Another ticket is already arriving.', status: 409 };
  }
  if (opts.limit && (await overQuota(user.id))) {
    await db.run('DELETE FROM tickets WHERE id=?', id);
    return { error: 'All tickets for this trainee have been received.', status: 409 };
  }
  // A practice customer is checked again now that its row exists: an admin may have changed the
  // candidate's region, or the candidate started, while it was being set up. A change after this point
  // archives the row, and the opening below then stops.
  if (opts.practice) {
    const now = await db.get('SELECT region, assessment_started_at FROM users WHERE id=?', user.id);
    const moved = normRegion(now?.region) !== region;
    if (!now || now.assessment_started_at || moved) {
      await db.run('DELETE FROM tickets WHERE id=?', id);
      return { error: moved ? 'Your region was changed. Please open a new practice customer.' : 'The assessment has started, so practice is over.', status: 409 };
    }
  }

  let opening;
  try {
    opening = await writeCustomerMessage({
      system: customerSystem({ lang: c.lang, mood: c.mood, account: c.account }, c.scenario, c.ctx),
      account: c.account,
      region: c.region,
      dialect: c.ctx.dialect,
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
    // Gone meanwhile: cleared as stuck, or a practice ticket put away because the assessment started.
    if (t.status !== 'creating') return { abort: true };
    if (isEmail) {
      const { subject, body } = splitEmail(opening.split(END_TOKEN).join(''));
      t.ctx.subject = subject;
      const { msg } = customerMessage(body, t.account, c.scenario, t.ctx);
      msg.subject = subject;
      t.conversation.push(msg);
    } else {
      t.conversation.push(customerMessage(opening, t.account, c.scenario, t.ctx).msg);
      t.ctx.agentName = agentFirstName(user);
      t.ctx.agentUsername = user.username;
      autoGreet(t);
    }
    t.status = 'open';
  });
  // The row is gone if the AI took so long that a poll cleared it as stuck.
  if (out.abort) {
    if (opts.practice) {
      // Put away while connecting: the assessment started, or the region changed.
      const now = await db.get('SELECT assessment_started_at FROM users WHERE id=?', user.id);
      return { error: now?.assessment_started_at ? 'The assessment has started, so practice is over.' : 'This practice customer was put away. Please open a new one.', status: 409 };
    }
    return { error: 'The customer took too long to connect. Please try again.', status: 503 };
  }
  nudgeReply(out.ticket);
  return { ticket: clientTicket(out.ticket, user) };
}

// ── Automated agent messages ──────────────────────────────────────────────────
// The CRM greets the customer for the agent when a chat ticket is assigned, and sends one
// "still working on it" message if the agent has not written within the first minutes. They are
// agent messages marked auto: the customer reads and answers them, and the grader knows the
// trainee did not write them.
const AUTO = () => T.automation;
const agentFirstName = (user) => String(user.display_name ?? user.displayName ?? user.username ?? '').trim().split(/\s+/)[0] || user.username;
const autoText = (template, x) => template[x.lang === 'ar' ? 'ar' : 'en'].replace('{agent}', x.ctx.agentName ?? '');

function pushAuto(x, template) {
  const id = msgId();
  x.conversation.push({ id, role: 'agent', auto: true, actor: x.ctx.agentUsername ?? x.ctx.agentName, text: autoText(template, x), ts: nowIso() });
  x.ctx.customerEnded = false;
  planReply(x, id);
  return id;
}

function autoGreet(x) {
  if (!AUTO().enabled || (x.ctx.channel ?? 'chat') !== 'chat') return;
  pushAuto(x, AUTO().greeting);
}

// Has the trainee written to the customer themselves? Notes and automated messages do not count.
const traineeWrote = (x) => x.conversation.some((m) => m.role === 'agent' && !m.prior && !m.auto);

// Once per ticket, AUTO().followUpAfterSec after it was assigned. Never if the trainee wrote first.
async function autoFollowUp(t, now) {
  const A = AUTO();
  if (!A.enabled || (t.ctx.channel ?? 'chat') !== 'chat' || t.ctx.autoFollowUp) return false;
  if (now - Date.parse(t.opened_at) < A.followUpAfterSec * 1000) return false;
  const out = await mutateTicket(t.id, (x) => {
    if (x.status !== 'open' || x.ctx.autoFollowUp) return { abort: true };
    if (traineeWrote(x)) {
      x.ctx.autoFollowUp = 'not_needed';
      return undefined;
    }
    pushAuto(x, A.followUp);
    x.ctx.autoFollowUp = 'sent';
    return undefined;
  });
  if (out.abort) return false;
  if (out.ticket.ctx.autoFollowUp === 'sent') nudgeReply(out.ticket);
  return true;
}

export { aiHistory };

// ── Automatic assignment ──────────────────────────────────────────────────────
// Trainees do not take tickets. Customers arrive like a real queue: one arrival a random few
// minutes after the last, whatever the trainee's scores, up to maxAtOnce open at once. A customer
// who arrives while the trainee is full waits, and is assigned soon after a ticket is finished.
// Timings come from the last ticket's id, so every poll computes the same times without stored state.
const seeded = (n, salt) => {
  const x = Math.sin(n * 12.9898 + salt * 78.233) * 43758.5453;
  return x - Math.floor(x);
};
const secondsBetween = ([min, max], r) => (min + r * (max - min)) * 1000;

// How many tickets a trainee has received. Practice tickets never count. all: handovers included,
// for a ticket limit. items: without handovers, for an assessment, where handovers come on top of its
// fixed tickets. withCreating also counts a ticket that is still connecting.
async function receivedCounts(userId, withCreating = false) {
  const row = await db.get(
    `SELECT COUNT(*) AS n, SUM(CASE WHEN ctx_json LIKE '%"handover":%' THEN 1 ELSE 0 END) AS h
     FROM tickets WHERE user_id=? AND practice=0 AND status NOT IN (${withCreating ? "'queued'" : "'creating','queued'"})`,
    userId,
  );
  const all = Number(row?.n ?? 0);
  return { all, items: all - Number(row?.h ?? 0) };
}
const receivedOf = (state, counts) => (state.items ? counts.items : counts.all);

const loadUser = (userId) => db.get('SELECT * FROM users WHERE id=?', userId);

// A trainee's ticket limit and how many tickets they have received. With an assessment the limit is
// its number of tickets. limit null means no limit besides the daily one.
export async function ticketQuota(userId) {
  const state = await candidateState(await loadUser(userId));
  return { limit: state.total, received: receivedOf(state, await receivedCounts(userId)) };
}

// After a new ticket took its slot: is the trainee now past their limit? Counts the new one too.
async function overQuota(userId) {
  const state = await candidateState(await loadUser(userId));
  return state.total !== null && receivedOf(state, await receivedCounts(userId, true)) > state.total;
}

// What the candidate's screen shows about their assessment.
export async function assessmentFor(userId) {
  const user = await loadUser(userId);
  if (!user || user.role !== 'trainee') return null;
  const state = await candidateState(user);
  // tourDone: the CRM tour's first run is finished, which "Start the assessment" needs.
  // practiceLeft: practice customers the candidate can still open. At 0 their screen offers only Start.
  const practiceLeft = state.startedAt ? 0 : Math.max(0, T.assessment.maxPracticeTickets - (await practiceUsed(userId)));
  return { ...publicState(state, receivedOf(state, await receivedCounts(userId))), tourDone: (await tourState(userId, 'crm')).done, practiceLeft };
}

// When the customer's first unanswered message arrived, or null when the agent has the last word.
// Later customer messages do not restart the wait. On a handover the wait never reaches back into the
// earlier conversation. The CRM timer (src/pages/Crm.jsx) uses the same rule.
export function waitingSince(conversation) {
  const chat = conversation.filter((m) => m.role === 'customer' || m.role === 'agent');
  let i = chat.length;
  while (i > 0 && chat[i - 1].role === 'customer' && !chat[i - 1].prior) i -= 1;
  return chat[i] ? Date.parse(chat[i].ts) : null;
}

// The guided tours. Rows in tours: <page>_start when a run starts, <page>_done when the first run was
// walked to the end, <page>_offer when the one extra run was used (at the end of the first run, or
// when offered on a later sign-in). A plain <page> row was written by the earlier version of the app,
// before the first run became mandatory: it counts as done, and with 2 or more views as offered too.
export async function tourState(userId, page) {
  const rows = await db.all('SELECT page, views, last_session FROM tours WHERE user_id=? AND page IN (?,?,?)', userId, page, `${page}_done`, `${page}_offer`);
  const by = Object.fromEntries(rows.map((r) => [r.page, r]));
  const legacy = by[page] ?? null;
  const done = by[`${page}_done`] ?? legacy;
  return { done: Boolean(done), doneSession: done?.last_session ?? '', offered: Boolean(by[`${page}_offer`]) || Number(legacy?.views ?? 0) >= 2 };
}

// The CRM tour runs before the first ticket: nothing arrives until its first run is finished.
async function tourHolds(userId) {
  return !(await tourState(userId, 'crm')).done;
}

// Two polls can both decide that the next ticket is due. Of the tickets that started in the last
// ARRIVAL_WINDOW_MS, only the earliest stays, so tickets never arrive together. Real arrivals are
// always further apart than this: at least the smallest gap after finishing a ticket.
const ARRIVAL_WINDOW_MS = 15000;
async function wonArrival(userId, id) {
  const since = new Date(Date.now() - ARRIVAL_WINDOW_MS).toISOString();
  const first = await db.get("SELECT id FROM tickets WHERE user_id=? AND practice=0 AND status IN ('open','creating') AND opened_at>=? ORDER BY opened_at, id LIMIT 1", userId, since);
  return !first || Number(first.id) === id;
}

// Returns a notice for the trainee's screen, or null.
async function deliverTickets(sessionUser) {
  const A = T.assignment;
  if (!A.enabled || sessionUser.role !== 'trainee') return null;
  const user = await loadUser(sessionUser.id);
  const state = await candidateState(user);
  // Nothing arrives before the candidate presses "Start the assessment". Until then they explore the
  // CRM with a practice ticket, untimed.
  if (!state.startedAt) return 'not_started';
  // Practice is over once the assessment runs. A practice ticket that is still open is put away.
  await db.run("UPDATE tickets SET status='archived', customer_typing=0, version=version+1 WHERE user_id=? AND practice=1 AND status='open'", user.id);
  // The time is up: open tickets are submitted as they are, and nothing new arrives.
  if (state.endsAt && Date.now() >= Date.parse(state.endsAt)) {
    await expireOpenTickets(user.id);
    return 'time_up';
  }
  // All the tickets of the assessment, or all the admin set for this trainee, have been received.
  // In an assessment, a handover already waiting for the candidate still comes, on top.
  const counts = await receivedCounts(user.id);
  const allReceived = state.total !== null && receivedOf(state, counts) >= state.total;
  const handoverWaiting = allReceived && state.items && state.handover
    ? Number((await db.get("SELECT COUNT(*) AS n FROM tickets WHERE user_id=? AND status='queued'", user.id)).n) > 0
    : false;
  if (allReceived && !handoverWaiting) return 'quota_done';
  const active = await db.all("SELECT id FROM tickets WHERE user_id=? AND practice=0 AND status IN ('open','creating')", user.id);
  const capacity = state.maxAtOnce;
  if (active.length >= capacity) return null;
  if ((await ticketsToday(user.id)) >= T.simulator.maxTicketsPerDay) return 'daily_limit';
  // Nothing arrives before the trainee has taken the CRM tour.
  if (await tourHolds(user.id)) return 'tour';
  const now = Date.now();
  // Optional: no new ticket while a customer has waited too long for a reply.
  if (A.holdWhileWaitingSec > 0 && active.length) {
    const open = await db.all("SELECT conversation_json FROM tickets WHERE user_id=? AND practice=0 AND status='open'", user.id);
    const longest = Math.max(0, ...open.map((r) => {
      const since = waitingSince(JSON.parse(r.conversation_json));
      return since === null ? 0 : now - since;
    }));
    if (longest >= A.holdWhileWaitingSec * 1000) return null;
  }

  const last = await db.get("SELECT MAX(id) AS id, MAX(opened_at) AS opened, MAX(finished_at) AS finished FROM tickets WHERE user_id=? AND practice=0 AND status<>'queued'", user.id);
  // The next customer arrives a random few minutes after the last one did. If they arrived while the
  // trainee was full, they are assigned a few seconds after the trainee finished a ticket. The first
  // customer of an assessment arrives as soon as it starts.
  let due = 0;
  if (last?.opened) due = Date.parse(last.opened) + secondsBetween(A.arrivalGapSec, seeded(Number(last.id), 1));
  if (last?.finished) due = Math.max(due, Date.parse(last.finished) + secondsBetween(A.afterFinishGapSec, seeded(Number(last.id), 2)));
  if (now < due) return null;

  // Claim the arrival in one write, so two polls, even on two servers, never both deliver one.
  const claimed = await db.run(
    'UPDATE users SET arrival_claim=? WHERE id=? AND (arrival_claim IS NULL OR arrival_claim<?)',
    new Date(now + ARRIVAL_WINDOW_MS).toISOString(),
    user.id,
    new Date(now).toISOString(),
  );
  if (claimed.changes !== 1) return null;
  // A customer coming back on a handed-over ticket goes first.
  const queued = state.handover ? await db.all("SELECT id, ctx_json FROM tickets WHERE user_id=? AND status='queued' ORDER BY id", user.id) : [];
  const ready = queued.find((q) => (JSON.parse(q.ctx_json).handover?.availableAt ?? 0) <= now);
  if (ready) {
    background(openHandover(user, Number(ready.id), capacity, state.endsAt));
    return null;
  }
  // Only the waiting handover was left, and it is not ready yet.
  if (allReceived) return null;
  // An assessment gives every candidate the same tickets in the same order.
  const item = state.items ? itemFor(state, user.id, counts.items) : null;
  const opts = { limit: capacity, endsAt: state.endsAt ?? undefined };
  if (item) Object.assign(opts, { scenarioId: item.scenarioId, lang: item.lang, channel: item.channel, moodKey: item.moodKey, assessmentItem: counts.items });
  // The admin can keep a candidate to English or Arabic tickets only. That wins over the assessment.
  if (state.ticketLang !== 'mixed') opts.lang = state.ticketLang;
  background(
    createTicket(user, opts).then((r) => {
      if (r.error && r.status !== 409) console.warn('[tickets] automatic ticket not created:', r.error);
    }),
  );
  return null;
}

// ── Assessment start, practice and time limit ─────────────────────────────────
const TIME_UP = { error: 'The assessment time is up. This ticket was submitted as it was.', status: 409 };
const timeIsUp = (x) => Boolean(x.ctx.endsAt && Date.now() >= Date.parse(x.ctx.endsAt));

// The candidate presses "Start the assessment". The clock starts now, practice tickets are put away,
// and the first customer arrives on the next poll.
export async function startAssessment(user) {
  if (user.role !== 'trainee') return { error: 'Only candidates take an assessment.', status: 403 };
  if (!(await tourState(user.id, 'crm')).done) return { error: 'Finish the CRM tour first.', status: 409 };
  const state = await candidateState(await loadUser(user.id));
  if (state.startedAt) return { ok: true, assessment: await assessmentFor(user.id) };
  const now = Date.now();
  const endsAt = state.timeLimitMin ? new Date(now + state.timeLimitMin * 60000).toISOString() : null;
  const r = await db.run(
    'UPDATE users SET assessment_started_at=?, assessment_ends_at=?, arrival_claim=NULL WHERE id=? AND assessment_started_at IS NULL',
    new Date(now).toISOString(),
    endsAt,
    user.id,
  );
  if (r.changes === 1) {
    // The version changes too, so a write already in flight on a practice ticket cannot reopen it.
    await db.run("UPDATE tickets SET status='archived', customer_typing=0, version=version+1 WHERE user_id=? AND practice=1 AND status IN ('open','creating')", user.id);
  }
  return { ok: true, assessment: await assessmentFor(user.id) };
}

// The practice customers that used up a candidate's allowance: one open now, or one the candidate
// finished (or an admin scored). One still connecting is not counted yet, so the screen never says
// practice is done before it arrives, and one the system put away (after a region change) is never
// counted, so the candidate can open another.
const PRACTICE_USED = "practice=1 AND (status='open' OR finished_at IS NOT NULL)";
async function practiceUsed(userId) {
  return Number((await db.get(`SELECT COUNT(*) AS n FROM tickets WHERE user_id=? AND ${PRACTICE_USED}`, userId)).n);
}

// An untimed practice customer, never graded, for exploring the CRM before the assessment starts.
export async function createPractice(user, lang) {
  if (user.role !== 'trainee') return { error: 'Only candidates have practice tickets.', status: 403 };
  const state = await candidateState(await loadUser(user.id));
  if (state.startedAt) return { error: 'The assessment has started, so practice is over.', status: 409 };
  const open = await db.get("SELECT id FROM tickets WHERE user_id=? AND practice=1 AND status IN ('open','creating')", user.id);
  if (open) return { error: 'You already have a practice customer.', status: 409 };
  if ((await practiceUsed(user.id)) >= T.assessment.maxPracticeTickets) return { error: 'You have used all your practice customers. Start the assessment when you are ready.', status: 429 };
  // In the candidate's ticket language when the admin fixed one, otherwise in the guide's language.
  const practiceLang = state.ticketLang !== 'mixed' ? state.ticketLang : lang === 'ar' ? 'ar' : 'en';
  // The practice customer of the candidate's region. Any of the region's customers if it has none.
  const scenarioId = scenarioById(T.assessment.practiceScenario, state.region) ? T.assessment.practiceScenario : undefined;
  return createTicket(user, { practice: true, scenarioId, lang: practiceLang, channel: 'chat', moodKey: 'calm_kind', region: state.region });
}

// The time ran out: every open ticket is submitted as it is and graded on what was done. A customer
// still connecting, or a handover waiting for this candidate, never reaches them.
export async function expireOpenTickets(userId) {
  await db.run("DELETE FROM tickets WHERE user_id=? AND practice=0 AND status IN ('creating','queued')", userId);
  const rows = await db.all("SELECT id FROM tickets WHERE user_id=? AND practice=0 AND status='open'", userId);
  for (const r of rows) {
    const out = await mutateTicket(Number(r.id), (x) => {
      if (x.status !== 'open') return { abort: true };
      pushSystem(x.conversation, 'Time ran out. The ticket was submitted as it was.');
      const reply = x.ctx.reply;
      x.ctx.pendingAtFinish = !reply ? null : reply.text || reply.startedAt ? 'typing' : 'away';
      x.ctx.timeUp = true;
      x.ctx.reply = null;
      x.status = 'grading';
      x.evaluation = null;
      x.finished_at = nowIso();
      x.customer_typing = 0;
      return undefined;
    });
    if (!out.abort) background(runGrading(Number(r.id)));
  }
}

// For the admin pages: candidates whose time ran out while they were away still get their open
// tickets submitted and graded.
export async function expireDueAssessments() {
  const rows = await db.all(
    "SELECT DISTINCT t.user_id AS id FROM tickets t JOIN users u ON u.id=t.user_id WHERE t.practice=0 AND t.status IN ('open','creating','queued') AND u.assessment_ends_at IS NOT NULL AND u.assessment_ends_at<?",
    nowIso(),
  );
  for (const r of rows) await expireOpenTickets(Number(r.id));
}

// ── Handovers ─────────────────────────────────────────────────────────────────
// Some refund and blocked-account tickets come back after they are finished: the customer writes
// again and the ticket opens for another trainee, with the whole earlier chat and account.
export function handoverKind(scenario) {
  const H = T.handover;
  if (!scenario) return null;
  if (scenario.kb.includes('bnpl-refunds')) return 'refund';
  if (scenario.kb.some((k) => H.articles.includes(k)) || H.scenarios.includes(scenario.id)) return 'blocked';
  return null;
}

const RETURN_REASON = {
  refund: 'you still do not see the money, or you are not sure about what you were told and want it confirmed',
  blocked: 'you still cannot use your account the way you want, or you are not sure what happens next',
};

export async function maybeHandover(ticketId, rng = Math.random) {
  const H = T.handover;
  if (!H.enabled) return null;
  const t = await load(ticketId);
  if (!t || t.ctx.handover || !H.stages.includes(t.stage) || !handoverKind(scenarioOf(t))) return null;
  if (rng() >= H.chance) return null;
  if (t.practice || t.ctx.timeUp) return null;
  const from = await loadUser(t.user_id);
  if (!from || from.role !== 'trainee' || !(await candidateState(from)).handover) return null;
  const since = new Date(Date.now() - H.activeWithinHours * 3600000).toISOString();
  const active = await db.all("SELECT * FROM users WHERE role='trainee' AND status='active' AND id<>? AND last_active_at>=?", t.user_id, since);
  // Only candidates who take handovers, are in their assessment with time left, and have room under
  // their ticket limit. Queued handovers count as received.
  const others = [];
  for (const u of active) {
    const st = await candidateState(u);
    if (!st.handover || !st.startedAt || (st.endsAt && Date.now() >= Date.parse(st.endsAt))) continue;
    // The customer stays in their market, so only candidates of the same region.
    if (st.region !== regionOf(t)) continue;
    // The customer keeps their language, so only candidates who take tickets in it.
    if (st.ticketLang !== 'mixed' && st.ticketLang !== t.lang) continue;
    if (st.items) {
      if ((await receivedCounts(u.id)).items >= st.total) continue;
    } else if (st.total !== null) {
      const n = await db.get("SELECT COUNT(*) AS n FROM tickets WHERE user_id=? AND practice=0 AND status<>'creating'", u.id);
      if (Number(n.n) >= st.total) continue;
    }
    others.push(u);
  }
  if (!others.length) return null;
  const sameCohort = others.filter((o) => o.cohort && o.cohort === from.cohort);
  const pool = sameCohort.length ? sameCohort : others;
  const target = pool[Math.floor(rng() * pool.length) % pool.length];

  const { reply, wait, pendingAtFinish, replyFailedFor, ...rest } = t.ctx;
  const ctx = { ...rest, referenceId: randomUUID(), customerEnded: false, handover: { fromTicketId: t.id, fromUser: from.username, availableAt: Date.now() + secondsBetween(H.delaySec, rng()) } };
  // Earlier messages are marked, so the grader and the limits count only the new trainee's work.
  const conversation = t.conversation.map((m) => ({ ...m, prior: true }));
  const now = nowIso();
  const row = await db.get(
    `INSERT INTO tickets (ref, user_id, scenario_id, lang, mood, customer_name, status, ctx_json, account_json, conversation_json, opened_at, updated_at)
     VALUES (?,?,?,?,?,?,'queued',?,?,?,?,?) RETURNING id`,
    randomUUID(),
    Number(target.id),
    t.scenario_id,
    t.lang,
    t.mood,
    t.customer_name,
    JSON.stringify(ctx),
    JSON.stringify(t.account),
    JSON.stringify(conversation),
    now,
    now,
  );
  const newId = Number(row.id);
  await addHandoverSummary(newId, t, from.username);
  return newId;
}

// A short summary for the next agent, written once when the ticket is handed over. The earlier
// conversation and internal notes travel with the ticket as they are.
async function addHandoverSummary(id, t, fromUser) {
  const notes = t.conversation.filter((m) => m.role === 'note').map((m) => m.text);
  const transcript = t.conversation
    .filter((m) => ['customer', 'agent', 'note'].includes(m.role))
    .map((m) => `${m.role === 'customer' ? 'CUSTOMER' : m.role === 'note' ? 'AGENT INTERNAL NOTE' : 'AGENT'}: ${m.text}`)
    .join('\n');
  const procedures = t.activity.filter((a) => a.type === 'procedure').map((a) => `- ${a.detail}`).join('\n') || '- none';
  const lastAgent = [...t.conversation].reverse().find((m) => m.role === 'agent' && !m.auto);
  // Only what the next trainee can already see: never the scenario, which stays hidden on open tickets.
  const mockText = `${fromUser} handled this case and set it to ${STAGES[t.stage]}. Last reply to the customer: "${(lastAgent?.text ?? '').slice(0, 200)}"${notes.length ? ` Internal notes: ${notes.length}.` : ''}`;
  let summary;
  try {
    summary = await assistTurn({
      purpose: 'summary',
      system: 'You write handover summaries for customer support agents. Write 2 to 4 short plain sentences in English: what the customer needed, what the previous agent checked and did, what the customer was told, and what may still be open. Use only facts from the record. No headings, no lists.',
      user: `Ticket set to: ${STAGES[t.stage]}
Procedures run:
${procedures}

Conversation:
${transcript.slice(0, 12000)}`,
      mockText,
    });
  } catch {
    summary = mockText;
  }
  await mutateTicket(id, (x) => {
    if (!x.ctx.handover) return { abort: true };
    x.ctx.handover.summary = String(summary).trim().slice(0, 1500);
    x.ctx.handover.noteCount = notes.length;
    return undefined;
  });
}

async function openHandover(user, id, capacity, endsAt) {
  const start = nowIso();
  const claimed = await db.run("UPDATE tickets SET status='creating', opened_at=?, updated_at=? WHERE id=? AND user_id=? AND status='queued'", start, start, id, user.id);
  if (claimed.changes !== 1) return;
  const requeue = () => db.run("UPDATE tickets SET status='queued' WHERE id=? AND status='creating'", id);
  const busy = await db.get("SELECT COUNT(*) AS n FROM tickets WHERE user_id=? AND practice=0 AND status IN ('open','creating')", user.id);
  if (busy.n > capacity || !(await wonArrival(user.id, id)) || (await overQuota(user.id))) return requeue();

  const t = await load(id);
  const scenario = scenarioOf(t);
  const email = t.ctx.channel === 'email';
  const kind = handoverKind(scenario) ?? 'refund';
  const messages = aiHistory(t.conversation.filter((m) => m.role !== 'note'));
  const cue = `(Time has passed since your last ${email ? 'email' : 'chat'}, which the agent closed. You contact support again about the same issue, because ${RETURN_REASON[kind]}. A different agent may answer and can read the earlier conversation, so do not tell the whole story again.${email ? ' Write a new email.' : ' Send your first message now.'})`;
  const last = messages[messages.length - 1];
  if (last?.role === 'user') messages[messages.length - 1] = { ...last, content: `${last.content}\n\n${cue}` };
  else messages.push({ role: 'user', content: cue });
  let raw;
  try {
    if (!scenario) throw new AiError('This customer scenario no longer exists.', 'scenario');
    raw = await writeCustomerMessage({
      system: customerSystem(t, scenario, t.ctx),
      account: t.account,
      region: regionOf(t),
      dialect: t.ctx.dialect,
      lastTraineeText: lastTraineeText(t.conversation),
      messages,
      lang: t.lang,
      channel: email ? 'email' : 'chat',
      opening: email,
      mockText: email
        ? t.lang === 'ar' ? 'Subject: بخصوص طلبي السابق\n\nالسلام عليكم،\nما زالت المشكلة نفسها، أحتاج متابعة.\nشكرًا' : 'Subject: Following up on my earlier request\n\nHello,\nThe same issue is still not sorted. Please follow up.\nThanks'
        : t.lang === 'ar' ? 'السلام عليكم، رجعت بخصوص نفس المشكلة' : 'hi, me again about the same issue',
    });
  } catch (err) {
    console.warn('[tickets] handover not opened yet:', err?.message ?? err);
    await requeue();
    return;
  }
  await mutateTicket(id, (x) => {
    if (x.status !== 'creating') return { abort: true };
    pushSystem(x.conversation, 'Ticket reopened by customer');
    pushSystem(x.conversation, `Assigned to ${user.username} by helpdesk_service`);
    if (email) {
      const { subject, body } = splitEmail(raw.split(END_TOKEN).join(''));
      x.ctx.subject = subject;
      const { msg } = customerMessage(body, x.account, scenario, x.ctx);
      msg.subject = subject;
      x.conversation.push(msg);
    } else {
      x.conversation.push(customerMessage(raw, x.account, scenario, x.ctx).msg);
    }
    x.ctx.handover.reopenedAt = nowIso();
    // The new candidate's own time limit applies, not the earlier one's.
    if (endsAt) x.ctx.endsAt = endsAt;
    else delete x.ctx.endsAt;
    // No greeting on a handover: the customer was greeted the first time. The follow-up still applies.
    x.ctx.agentName = agentFirstName(user);
    x.ctx.agentUsername = user.username;
    delete x.ctx.autoFollowUp;
    x.stage = 'OP';
    x.status = 'open';
    return undefined;
  });
}

// ── Customer replies ──────────────────────────────────────────────────────────
// A chat customer answers on their own time, like a real person: usually within seconds, never more
// than about 45 seconds. ctx.reply holds the plan, and each poll moves it along:
//   { forId, dueAt }             away, comes back at dueAt
//   { forId, dueAt, startedAt }  typing, the AI is writing
//   { forId, text, revealAt }    typed, the message lands at revealAt
// CUSTOMER_REPLY_DELAY_MS replaces the human timing, for tests.
const fixedDelay = () => (process.env.CUSTOMER_REPLY_DELAY_MS ? Number(process.env.CUSTOMER_REPLY_DELAY_MS) : null);
const replyDelay = (mood) => fixedDelay() ?? planReplyDelay(mood);
const typingTime = (mood, text) => (fixedDelay() !== null ? 0 : typingMs(mood, text));
// Background work waits this long at most: longer than any away time or typing time, so a reply
// never waits for the next poll. A lost background job is still picked up by the next poll.
const MAX_BACKGROUND_WAIT_MS = 30000;
// A customer never takes longer than this to answer, typing included, unless the AI itself is slow.
const MAX_REPLY_MS = 45000;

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
    // After the time ran out the customer does not answer. The pending reply stays, so the grader
    // is told the customer was still about to write.
    if (x.status !== 'open' || !y || y.text || timeIsUp(x)) return { abort: true };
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
  const scenario = scenarioOf(t);
  const forId = unanswered(t) ?? t.ctx.reply.forId;
  const sent = t.conversation.filter((m) => m.role === 'customer').length;
  const lines = MOCK_LINES[regionOf(t)][t.lang];
  const mock = lines[Math.min(2, sent - 1)] ?? lines[2];
  let raw;
  let failure = null;
  try {
    if (!scenario) throw new AiError('This customer scenario no longer exists.', 'scenario');
    raw = await writeCustomerMessage({ system: customerSystem(t, scenario, t.ctx), messages: aiHistory(t.conversation), mockText: mock, lang: t.lang, channel: 'chat', onFail: 'throw', account: t.account, region: regionOf(t), dialect: t.ctx.dialect, lastTraineeText: lastTraineeText(t.conversation) });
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
    await idle(Math.max(0, wait));
    await deliverReply(ticketId);
  }
}

async function deliverReply(ticketId) {
  const out = await mutateTicket(ticketId, (x) => {
    const r = x.ctx.reply;
    if (x.status !== 'open' || !r?.text || Date.now() < r.revealAt || timeIsUp(x)) return { abort: true };
    const scenario = scenarioOf(x);
    const { msg, ended } = customerMessage(r.text, x.account, scenario, x.ctx);
    msg.replyTo = r.forId;
    x.conversation.push(msg);
    x.customer_typing = 0;
    x.ctx.reply = null;
    if (ended) x.ctx.customerEnded = true;
    // The agent wrote again while the customer was typing, so the customer reads that next.
    const newest = [...x.conversation].reverse().find((m) => m.role === 'agent');
    if (newest && indexOfId(x.conversation, newest.id) > indexOfId(x.conversation, r.forId)) {
      x.ctx.reply = { forId: newest.id, dueAt: Date.now() + (fixedDelay() ?? 2000 + Math.random() * 4000) };
      x.ctx.customerEnded = false;
    }
    return undefined;
  });
  // The customer is right there and reads the newer message next.
  if (!out.abort && out.ticket.ctx.reply) nudgeReply(out.ticket);
}

function planReply(x, agentMsgId) {
  if (x.ctx.reply) {
    // Away or typing: the customer will read this one too when they come back.
    if (!x.ctx.reply.text && !x.ctx.reply.startedAt) x.ctx.reply.forId = agentMsgId;
    return;
  }
  x.ctx.reply = { forId: agentMsgId, dueAt: Date.now() + replyDelay(x.mood) };
}

// Hands the wait to background work, so the customer comes back on time, not on the next poll.
function nudgeReply(ticket) {
  const r = ticket.ctx.reply;
  if (!r || r.text || r.startedAt) return;
  const wait = r.dueAt - Date.now();
  if (wait <= MAX_BACKGROUND_WAIT_MS) background(idle(Math.max(0, wait)).then(() => advanceReply(ticket.id)));
}

export async function addAgentMessage(t, kind, text, user, subject) {
  const clean = String(text ?? '').trim().slice(0, T.simulator.maxMessageChars);
  if (!clean) return { error: 'Type a message first.', status: 400 };
  const id = msgId();
  const out = await mutateTicket(t.id, (x) => {
    if (x.status !== 'open') return { abort: { error: 'This ticket is finished.', status: 409 } };
    if (timeIsUp(x)) return { abort: TIME_UP };
    if (kind === 'note') {
      if (x.conversation.filter((m) => m.role === 'note' && !m.prior).length >= T.simulator.maxNotesPerTicket) return { abort: { error: 'This ticket has reached its note limit.', status: 429 } };
      x.conversation.push({ id, role: 'note', actor: user.username, text: clean, ts: nowIso() });
      return undefined;
    }
    if (x.conversation.filter((m) => m.role === 'agent' && !m.prior && !m.auto).length >= T.simulator.maxAgentMessagesPerTicket) {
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

function pushActivity(t, type, detail, src, maxLen, keepRepeats = false) {
  // eslint-disable-next-line no-control-regex
  const d = String(detail ?? '').replace(/[\u0000-\u001f\u007f]+/g, ' ').slice(0, maxLen);
  const last = t.activity[t.activity.length - 1];
  if (!keepRepeats && last && last.type === type && last.detail === d) return false; // collapse exact repeats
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

// The open ticket a trainee's Knowledge Hub use belongs to: the ticket in front if it is theirs and
// open, otherwise their most recently updated open ticket, otherwise none.
export async function kbTicketFor(user) {
  const active = user.active_ticket_id ? Number(user.active_ticket_id) : null;
  if (active) {
    const t = await db.get("SELECT id FROM tickets WHERE id=? AND user_id=? AND status='open'", active, user.id);
    if (t) return Number(t.id);
  }
  const latest = await db.get("SELECT id FROM tickets WHERE user_id=? AND status='open' ORDER BY updated_at DESC, id DESC LIMIT 1", user.id);
  return latest ? Number(latest.id) : null;
}

// Counts and logs one Knowledge Hub question in a single write, so parallel questions cannot pass
// the limit. Every question is logged, repeats included.
export async function logKbAsk(ticketId, question) {
  const out = await mutateTicket(ticketId, (t) => {
    if (t.status !== 'open') return { abort: { ok: true } };
    if (t.activity.filter((a) => a.type === 'kb_ask').length >= T.simulator.maxKbQuestionsPerTicket) return { abort: { limit: true } };
    pushActivity(t, 'kb_ask', question, 'server', 2000, true);
    return undefined;
  });
  return out.abort ?? { ok: true };
}

// ── Helper procedures ─────────────────────────────────────────────────────────
function findPurchase(account, id) {
  return account.purchases.find((p) => p.id === id);
}

function addEvent(account, tag, category, text, opts = {}) {
  account.events.unshift({ id: `ev${msgId()}`, ts: nowIso(), tag, category, text, amount: opts.amount ?? null, status: opts.status ?? null, failed: false, purchaseId: opts.purchaseId ?? null, details: opts.details ?? [] });
}

// Applies one procedure to a ticket in memory. Returns { error, status } or { result }.
// Day counts, limits and the currency are the ticket's region's.
function applyProcedure(t, name, params, user, link) {
  const a = t.account;
  const p = params ?? {};
  const R = REGIONS[regionOf(t)];
  const TR = trainingFor(R.key);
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
      const issue = TR.extension.agentIssues.find((i) => i.key === p.reason);
      const days = Number(p.days);
      if (!pur || !inst) return { error: 'Choose an order and an installment.', status: 400 };
      if (!issue) return { error: 'Choose a reason.', status: 400 };
      if (!Number.isInteger(days) || days < 1 || days > T.simulator.maxExtensionRequestDays) return { error: 'Enter the number of days.', status: 400 };
      if (inst.status === 'PAUSED') return { error: `Installment ${inst.n} is paused while the dispute on this order is reviewed, so it does not need an extension.`, status: 409 };
      // Where the market never extends an overdue installment, say so plainly.
      if (inst.status === 'OVERDUE' && TR.extension.overdueMaxDays === null) return { error: `Installment ${inst.n} is overdue, and an overdue installment cannot be extended.`, status: 409 };
      if (inst.status !== 'UPCOMING') return { error: `Installment ${inst.n} is ${inst.status.toLowerCase()}, so it cannot be extended here.`, status: 409 };
      if (inst.extended) return { error: `Installment ${inst.n} has already been extended once.`, status: 409 };
      inst.extended = true;
      inst.originalDue = inst.due;
      inst.due = new Date(Date.parse(inst.due) + days * 86400000).toISOString();
      addEvent(a, 'EXTENSION', 'transactions', `${pur.merchant.name} installment ${inst.n} extended ${days} days`, { status: 'PENDING', purchaseId: pur.id, details: [['Reason', issue.issue], ['Requested by', user.username], ['Approval', `within ${TR.extension.approvalHours} hours`]] });
      line = `Extension requested: ${pur.merchant.name} installment ${inst.n}, ${days} days, ${issue.issue}`;
      detail = line;
      result = { message: `Request submitted. Approval within ${TR.extension.approvalHours} hours.` };
      break;
    }
    case 'create_payment_link': {
      const pur = findPurchase(a, p.purchaseId);
      if (!pur) return { error: 'Choose an order.', status: 400 };
      if (!Array.isArray(p.installments) || !p.installments.length) return { error: 'Choose at least one installment.', status: 400 };
      const nums = [...new Set(p.installments.map(Number))];
      if (nums.some((n) => pur.installments.find((i) => i.n === n)?.status === 'PAUSED')) return { error: 'Repayments on this order are paused while the dispute is reviewed.', status: 409 };
      const payable = (n) => pur.installments.some((i) => i.n === n && (i.status === 'UPCOMING' || i.status === 'OVERDUE'));
      if (!nums.every(payable)) return { error: 'Choose installments that still need paying.', status: 409 };
      const reason = String(p.reason || '').slice(0, 120);
      addEvent(a, 'PAYMENT LINK', 'transactions', `${pur.merchant.name} payment link created`, { purchaseId: pur.id, details: [['Installments', nums.join(', ')], ['Reason', reason], ['Link', link.url]] });
      line = `Payment link created: ${pur.merchant.name}, installments ${nums.join(', ')}`;
      detail = `${line}, reason: ${reason}`;
      result = { link: link.url, message: `Link created. Active for ${TR.repayment.paymentLinkValidityDays} days or until paid.` };
      break;
    }
    case 'create_virtual_iban': {
      addEvent(a, 'VIRTUAL IBAN', 'transactions', 'Virtual IBAN created', { details: [['IBAN', link.iban]] });
      line = 'Virtual IBAN created';
      detail = line;
      result = { iban: link.iban, message: `Share it with the customer. Credit reaches the wallet within ${TR.repayment.virtualIbanCreditWorkingDays} working days.` };
      break;
    }
    case 'top_up_wallet': {
      const amount = Number(p.amount);
      const max = TR.simulator.maxWalletTopUp;
      if (!(amount > 0 && amount <= max)) return { error: `Enter an amount up to ${max} ${R.currency}.`, status: 400 };
      const reason = String(p.reason || '').slice(0, 120);
      a.customer.wallet.balance += amount;
      addEvent(a, 'WALLET TOP-UP', 'transactions', 'Wallet top-up by agent', { amount, status: 'PAID', details: [['Reason', reason]] });
      line = `Wallet topped up: ${amount} ${R.currency}`;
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
  // The fictional IBAN has the prefix of the ticket's market.
  const link = {
    url: `https://pay.training.example/${randomBytes(6).toString('hex')}`,
    iban: `${REGIONS[regionOf(t)].ibanPrefix} ${randomInt(1000, 9999)} ${randomInt(1000, 9999)} ${randomInt(1000, 9999)}`,
  };
  let result = {};
  const out = await mutateTicket(t.id, (x) => {
    if (x.status !== 'open') return { abort: { error: 'This ticket is finished.', status: 409 } };
    if (timeIsUp(x)) return { abort: TIME_UP };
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
    if (timeIsUp(x)) return { abort: TIME_UP };
    changeStage(x, stage, user);
    return undefined;
  });
  return out.abort ?? { ok: true };
}

export async function finishTicket(t, stage, user) {
  let closedNow = false;
  if (t.practice) {
    // A practice ticket is never graded and never handed over. Finishing it just puts it away.
    const out = await mutateTicket(t.id, (x) => {
      if (x.status !== 'open') return { abort: { error: 'This ticket has already been finished.', status: 409 } };
      changeStage(x, FINISH_STAGES.includes(stage) ? stage : 'RE', user);
      // Recorded as on a graded ticket, in case an admin scores this practice customer later.
      const r = x.ctx.reply;
      x.ctx.pendingAtFinish = !r ? null : r.text || r.startedAt ? 'typing' : 'away';
      x.status = 'archived';
      x.finished_at = nowIso();
      x.customer_typing = 0;
      x.ctx.reply = null;
      return undefined;
    });
    return out.abort ?? { ok: true };
  }
  const out = await mutateTicket(t.id, (x) => {
    // Open, or a failed grade being retried by an admin. A graded or dismissed ticket cannot be graded again.
    const retry = x.status === 'grade_failed' && user.role === 'admin';
    if (x.status !== 'open' && !retry) return { abort: { error: 'This ticket has already been finished.', status: 409 } };
    closedNow = x.status === 'open';
    if (x.status === 'open') {
      if (timeIsUp(x)) return { abort: TIME_UP };
      if (!traineeWrote(x)) return { abort: { error: 'Reply to the customer before finishing this ticket.', status: 400 } };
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
  if (closedNow) background(maybeHandover(t.id));
  return { ok: true };
}

// Admins retry an evaluation that failed. Trainees never see evaluations.
export async function regradeTicket(id, user) {
  await recoverStaleGrading();
  const t = await load(Number(id));
  if (!t) return { error: 'Ticket not found.', status: 404 };
  if (t.status !== 'grade_failed') return { error: 'Only a failed evaluation can be retried.', status: 409 };
  // A practice ticket an admin chose to score is retried the same way it was first scored.
  if (t.practice) return scorePracticeTicket(t.id, user);
  return finishTicket(t, null, user);
}

// An admin scores a practice customer, for a candidate who handled practice customers instead of
// starting the assessment, so they need not come back to redo it. The ticket stays a practice ticket:
// it never counts toward ticket assignment or an assessment, and the candidate never sees its score.
// It is graded on the conversation as it is, like any finished ticket.
export async function scorePracticeTicket(id, admin) {
  const t = await load(Number(id));
  if (!t) return { error: 'Ticket not found.', status: 404 };
  if (!t.practice) return { error: 'This is not a practice ticket.', status: 409 };
  const owner = await db.get('SELECT assessment_started_at FROM users WHERE id=?', t.user_id);
  // Once the candidate has started, their assessment tickets are what counts.
  if (owner?.assessment_started_at) return { error: 'This candidate has started the assessment, so their practice customers are not scored. Their assessment tickets are.', status: 409 };
  if (t.status === 'creating') return { error: 'This practice customer is still connecting.', status: 409 };
  if (!traineeWrote(t)) return { error: 'The candidate never replied to this customer, so there is nothing to score.', status: 400 };
  const out = await mutateTicket(t.id, (x) => {
    // Never scored: still open (the candidate left it), or put away. Or a failed scoring being retried.
    // A practice customer left open is closed here, as it stands; the candidate's next write fails.
    const unscored = (x.status === 'archived' || x.status === 'open') && !x.evaluation;
    if (!x.practice || !(unscored || x.status === 'grade_failed')) return { abort: { error: 'This ticket has already been scored.', status: 409 } };
    // What the customer was doing when it was closed, if the candidate's finish did not record it.
    if (x.ctx.pendingAtFinish === undefined) {
      const r = x.ctx.reply;
      x.ctx.pendingAtFinish = !r ? null : r.text || r.startedAt ? 'typing' : 'away';
    }
    // Closed now if the candidate left it open. One the system put away keeps no finish time, so it
    // still does not use up the candidate's practice allowance (PRACTICE_USED).
    if (x.status === 'open') x.finished_at = nowIso();
    x.status = 'grading';
    x.evaluation = null;
    x.customer_typing = 0;
    x.ctx.reply = null;
    x.ctx.scoredFromPractice = x.ctx.scoredFromPractice ?? { by: admin.displayName ?? admin.username ?? 'admin', at: nowIso() };
    return undefined;
  });
  if (out.abort) return out.abort;
  background(runGrading(t.id));
  return { ok: true };
}

// A grading run can die with its serverless function, leaving the ticket 'grading' for good. The
// trainee's own polls recover their tickets; this recovers everyone's, for the admin pages.
export async function recoverStaleGrading() {
  const before = new Date(Date.now() - GRADING_STUCK_MS).toISOString();
  const rows = await db.all("SELECT id FROM tickets WHERE status='grading' AND updated_at<?", before);
  for (const r of rows) await markGradeFailed(Number(r.id), 'The evaluation was interrupted. Please retry.');
}

async function runGrading(ticketId) {
  const t = await load(ticketId);
  const scenario = scenarioOf(t);
  let evaluation;
  try {
    evaluation = await gradeTicket({ ticket: t, scenario, ctx: t.ctx, account: t.account, conversation: t.conversation, activity: t.activity, timeUp: Boolean(t.ctx.timeUp) });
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
  const lines = nudgeLines(t.mood, t.lang, t.account.customer.nationalId.gender, regionOf(t));
  const canned = lines[t.nudges] ?? lines[0] ?? '...';
  const last = t.conversation.find((m) => m.id === lastId);
  const minutes = Math.max(1, Math.round((Date.now() - Date.parse(last.ts)) / 60000));
  let raw = canned;
  try {
    const scenario = scenarioOf(t);
    if (!scenario) throw new Error('scenario');
    raw = await writeCustomerMessage({
      system: customerSystem(t, scenario, t.ctx),
      account: t.account,
      region: regionOf(t),
      dialect: t.ctx.dialect,
      lastTraineeText: lastTraineeText(t.conversation),
      messages: [...aiHistory(t.conversation), { role: 'user', content: `(The agent has not replied for about ${minutes} minutes. Send one short follow-up in character, in your language. Do not add new facts.)` }],
      mockText: canned,
      lang: t.lang,
      channel: 'chat',
    });
  } catch {
    raw = canned; // A waiting customer should still chase even if the AI call fails.
  }
  await mutateTicket(ticketId, (fresh) => {
    if (fresh.status !== 'open' || timeIsUp(fresh)) return { abort: true };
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
  const stuckBefore = new Date(now - CREATING_STUCK_MS).toISOString();
  // A handed-over ticket must not be lost, so a stuck one goes back to the queue instead.
  await db.run(`UPDATE tickets SET status='queued' WHERE user_id=? AND status='creating' AND updated_at<? AND ctx_json LIKE '%"handover":%'`, userId, stuckBefore);
  await db.run("DELETE FROM tickets WHERE user_id=? AND status='creating' AND updated_at<?", userId, stuckBefore);
  const rows = await db.all("SELECT * FROM tickets WHERE user_id=? AND status IN ('open','grading')", userId);
  for (const row of rows) {
    const t = parse(row);

    if (t.status === 'grading') {
      if (Date.parse(t.updated_at) < now - GRADING_STUCK_MS) await markGradeFailed(t.id, 'The evaluation was interrupted. Please retry.');
      continue;
    }

    // The one automated follow-up, if it is due. The ticket changed, so pick it up on the next poll.
    if (await autoFollowUp(t, now)) continue;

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
  const scenario = scenarioOf(t);
  return {
    id: t.id,
    ref: t.ref,
    region: regionOf(t),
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
    capped: Boolean(t.evaluation?.cap?.applied),
    timeUp: Boolean(t.ctx.timeUp),
    kbAsks: t.activity.filter((a) => a.type === 'kb_ask').length,
    handoverFrom: t.ctx.handover?.fromUser ?? null,
    // An untimed practice customer, never graded. Shown to admins so practice work is never invisible.
    practice: Boolean(t.practice),
    // A practice customer an admin chose to score (scorePracticeTicket).
    practiceScored: Boolean(t.practice && t.ctx.scoredFromPractice),
    // The candidate wrote to the customer, so there is something to score.
    replied: traineeWrote(t),
  };
}

// A candidate's tickets for the admin, practice customers included and marked as such.
export async function traineeResults(userId) {
  await expireDueAssessments();
  await recoverStaleGrading();
  const rows = await db.all("SELECT t.*, (SELECT COUNT(*) FROM review_comments c WHERE c.ticket_id=t.id) AS comments FROM tickets t WHERE t.user_id=? AND t.status<>'creating' ORDER BY t.practice, t.id DESC", userId);
  return rows.map((r) => ({ ...resultRow(parse(r)), comments: Number(r.comments) }));
}

// A trainee sees only graded tickets, so the scenario and mood of an open ticket stay hidden.
export async function myResults(userId) {
  const rows = await db.all("SELECT * FROM tickets WHERE user_id=? AND practice=0 AND status IN ('graded','archived') AND evaluation_json IS NOT NULL ORDER BY id DESC", userId);
  return rows.map((r) => resultRow(parse(r)));
}

export async function myGradedTicket(id, user) {
  const t = await ownedTicket(id, user.id);
  if (!t || !['graded', 'archived'].includes(t.status)) return null;
  return clientTicket(t, user);
}

export async function adminTicket(id) {
  const t = await load(Number(id));
  if (!t) return null;
  return { ...clientTicket(t, { role: 'admin' }), activity: t.activity, scenarioTitle: scenarioOf(t)?.title, mood: MOODS[t.mood]?.label, reviewNotes: t.evaluation?.reviewNotes ?? [] };
}

// The reasons an agent may extend for, in one region.
export const extensionReasons = (region = 'SA') => trainingFor(normRegion(region)).extension.agentIssues.map(({ key, issue }) => ({ key, issue }));

// ── Admin review ──────────────────────────────────────────────────────────────
// Admins read any ticket, live or finished, and pin comments to single messages or to the whole
// ticket. Comments are for admins only.
const commentRow = (r) => ({ id: Number(r.id), messageId: r.message_id || null, author: r.author, text: r.text, createdAt: r.created_at });

export async function ticketComments(ticketId) {
  const rows = await db.all('SELECT * FROM review_comments WHERE ticket_id=? ORDER BY id', ticketId);
  return rows.map(commentRow);
}

export async function adminTicketList(limit = 150) {
  await expireDueAssessments();
  await recoverStaleGrading();
  const rows = await db.all(
    `SELECT t.*, u.username, u.display_name, (SELECT COUNT(*) FROM review_comments c WHERE c.ticket_id=t.id) AS comments
     FROM tickets t JOIN users u ON u.id=t.user_id WHERE (t.practice=0 OR t.ctx_json LIKE '%"scoredFromPractice":%') AND t.status NOT IN ('creating') ORDER BY t.id DESC LIMIT ?`,
    limit,
  );
  return rows.map((r) => ({ ...resultRow(parse(r)), trainee: r.display_name, username: r.username, comments: Number(r.comments) }));
}

export async function reviewTicket(ref) {
  await recoverStaleGrading();
  const row = await db.get('SELECT t.*, u.username, u.display_name, u.assessment_started_at AS owner_started FROM tickets t JOIN users u ON u.id=t.user_id WHERE t.ref=?', String(ref));
  if (!row) return null;
  const t = parse(row);
  return {
    // ownerStarted: the candidate has started their assessment, so a practice customer can no longer be scored.
    ticket: { ...(await adminTicket(t.id)), trainee: row.display_name, username: row.username, handoverFromTicket: t.ctx.handover?.fromTicketId ?? null, ownerStarted: Boolean(row.owner_started) },
    comments: await ticketComments(t.id),
    manual: await manualAssessment(t.id),
  };
}

export async function addReviewComment(ref, { messageId, text }, admin) {
  const row = await db.get('SELECT id, conversation_json FROM tickets WHERE ref=?', String(ref));
  if (!row) return { error: 'Ticket not found.', status: 404 };
  const clean = String(text ?? '').trim().slice(0, 2000);
  if (!clean) return { error: 'Write the comment first.', status: 400 };
  const mid = messageId ? String(messageId) : '';
  if (mid && !JSON.parse(row.conversation_json).some((m) => m.id === mid)) return { error: 'That message is not in this ticket.', status: 400 };
  await db.run('INSERT INTO review_comments (ticket_id, message_id, author, text, created_at) VALUES (?,?,?,?,?)', Number(row.id), mid, admin.username, clean, nowIso());
  return { comments: await ticketComments(Number(row.id)) };
}

export async function deleteReviewComment(ref, commentId) {
  const row = await db.get('SELECT id FROM tickets WHERE ref=?', String(ref));
  if (!row) return { error: 'Ticket not found.', status: 404 };
  await db.run('DELETE FROM review_comments WHERE id=? AND ticket_id=?', Number(commentId), Number(row.id));
  return { comments: await ticketComments(Number(row.id)) };
}

// ── Tour practice ticket ──────────────────────────────────────────────────────
// A sample customer shown under the CRM tour before any real ticket arrives. Never stored. It is a
// customer of the viewer's region (an admin may choose one), from a refund scenario that serves it.
export function demoTicket(user, region = user.region) {
  const reg = normRegion(region);
  const scenario = scenarioById('refund-late', reg) ?? scenariosFor(reg).find((s) => s.kb[0] === 'bnpl-refunds') ?? scenariosFor(reg)[0];
  const c = createCustomer({ scenarioId: scenario.id, lang: 'en', moodKey: 'calm_kind', region: reg });
  const now = Date.now();
  const at = (s) => new Date(now - s * 1000).toISOString();
  const name = String(user.display_name ?? user.username).split(/\s+/)[0];
  const conversation = [
    { id: 'd1', role: 'system', text: 'Ticket created Group general', ts: at(90) },
    { id: 'd2', role: 'bot', actor: 'Tabby Bot', text: BOT_GREETING.en[0], ts: at(85) },
    { id: 'd3', role: 'system', text: `Assigned to ${user.username} by helpdesk_service`, ts: at(60) },
    { id: 'd4', role: 'customer', actor: c.account.customer.email, text: 'Hi, my refund still has not reached my bank account. Can you check?', ts: at(55) },
    { id: 'd5', role: 'agent', auto: true, actor: user.username, text: T.automation.greeting.en.replace('{agent}', name), ts: at(54) },
    { id: 'd6', role: 'customer', actor: c.account.customer.email, text: 'Thanks. It has been a while now.', ts: at(20) },
  ];
  return clientTicket({
    id: 0, ref: 'practice', stage: 'OP', status: 'open', opened_at: at(60), finished_at: null, updated_at: at(20),
    customer_typing: 0, lang: 'en', ctx: { ...c.ctx, channel: 'chat', referenceId: 'practice' }, account: c.account, conversation, evaluation: null,
  }, user);
}

// ── Manual assessment and calibration ─────────────────────────────────────────
// An admin grades the same ticket on the same quality form. Comparing both shows where the AI
// grader disagrees with people, area by area, so its prompt can be tuned with evidence.
const manualRow = (r) => (r ? { score: Number(r.score), verdicts: JSON.parse(r.verdicts_json), note: r.note, author: r.author, updatedAt: r.updated_at } : null);

// Same rules as the AI grade: a failed compliance check gives 0, and wrong or incomplete information
// (marked by the admin when Resolution fails) caps the score.
export function manualScore(verdicts) {
  const critical = COMPLIANCE.some((c) => verdicts?.[c.key] === false);
  const sum = AREAS.reduce((s, a) => s + (verdicts?.[a.key] === true ? a.weight : 0), 0);
  const infoWrong = verdicts?.resolution === false && verdicts?.info_wrong === true;
  return finalScore({ sum, critical, infoWrong });
}

export async function manualAssessment(ticketId) {
  return manualRow(await db.get('SELECT * FROM manual_assessments WHERE ticket_id=?', ticketId));
}

export async function saveManualAssessment(ref, { verdicts, note }, admin) {
  const row = await db.get('SELECT id FROM tickets WHERE ref=?', String(ref));
  if (!row) return { error: 'Ticket not found.', status: 404 };
  const clean = {};
  for (const k of [...AREAS, ...COMPLIANCE].map((x) => x.key)) {
    if (typeof verdicts?.[k] !== 'boolean') return { error: 'Mark every area and compliance check as pass or fail.', status: 400 };
    clean[k] = verdicts[k];
  }
  if (verdicts?.info_wrong !== undefined && typeof verdicts.info_wrong !== 'boolean') return { error: 'Mark whether the information given was wrong or incomplete.', status: 400 };
  clean.info_wrong = clean.resolution === false && verdicts?.info_wrong === true;
  const { score } = manualScore(clean);
  const now = nowIso();
  await db.run(
    `INSERT INTO manual_assessments (ticket_id, score, verdicts_json, note, author, updated_at) VALUES (?,?,?,?,?,?)
     ON CONFLICT (ticket_id) DO UPDATE SET score=excluded.score, verdicts_json=excluded.verdicts_json, note=excluded.note, author=excluded.author, updated_at=excluded.updated_at`,
    Number(row.id), score, JSON.stringify(clean), String(note ?? '').trim().slice(0, 2000), admin.username, now,
  );
  return { manual: await manualAssessment(Number(row.id)) };
}

export async function calibrationReport() {
  const rows = await db.all(
    `SELECT t.*, u.display_name, m.score AS m_score, m.verdicts_json AS m_verdicts, m.note AS m_note, m.author AS m_author
     FROM manual_assessments m JOIN tickets t ON t.id=m.ticket_id JOIN users u ON u.id=t.user_id
     WHERE t.evaluation_json IS NOT NULL ORDER BY m.updated_at DESC`,
  );
  // accurate_info: the information given was right and complete, so no score cap. false is a problem
  // found, like a failed area.
  const keys = [...AREAS, ...COMPLIANCE].map((x) => ({ key: x.key, label: x.label })).concat({ key: 'accurate_info', label: 'Information correct and complete (no cap)' });
  const tickets = rows
    .map((r) => {
      const t = parse(r);
      if (!t.evaluation || t.evaluation.error) return null;
      const ai = {};
      for (const a of t.evaluation.areas ?? []) ai[a.key] = a.passed;
      for (const c of t.evaluation.compliance ?? []) ai[c.key] = c.passed;
      ai.accurate_info = !t.evaluation.cap?.triggered;
      const stored = JSON.parse(r.m_verdicts);
      const manual = { ...stored, accurate_info: stored.info_wrong !== true };
      const reasons = {};
      for (const x of [...(t.evaluation.areas ?? []), ...(t.evaluation.compliance ?? [])]) if (ai[x.key] !== manual[x.key]) reasons[x.key] = x.reasoning || x.coaching || '';
      if (ai.accurate_info !== manual.accurate_info) reasons.accurate_info = (t.evaluation.areas ?? []).find((a) => a.key === 'resolution')?.reasoning ?? '';
      return {
        ref: t.ref, trainee: r.display_name, title: scenarioOf(t)?.title ?? t.scenario_id, finishedAt: t.finished_at,
        aiScore: t.evaluation.score, manualScore: Number(r.m_score), diff: t.evaluation.score - Number(r.m_score),
        ai, manual, disagreements: Object.keys(reasons), aiReasoning: reasons, note: r.m_note, assessor: r.m_author,
      };
    })
    .filter(Boolean);
  const n = tickets.length;
  const areas = keys.map(({ key, label }) => {
    const agree = tickets.filter((x) => x.ai[key] === x.manual[key]).length;
    return {
      key, label, agreement: n ? Math.round((agree / n) * 100) : null,
      aiStricter: tickets.filter((x) => x.ai[key] === false && x.manual[key] === true).length,
      aiLenient: tickets.filter((x) => x.ai[key] === true && x.manual[key] === false).length,
    };
  });
  return {
    count: n,
    meanAbsDiff: n ? Math.round(tickets.reduce((s, x) => s + Math.abs(x.diff), 0) / n) : null,
    meanDiff: n ? Math.round(tickets.reduce((s, x) => s + x.diff, 0) / n) : null,
    areas,
    tickets,
  };
}
