// app.js: Express routes. The server only ever serves dist/, so nothing else in the repo is reachable.

import express from 'express';
import path from 'node:path';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { db, nowIso, audit } from './db.js';
import {
  COOKIE, ensureFirstAdmin, login, logout, readCookie, requireAuth, sessionUser, publicUser, createTrainee, setTraineeAccess,
  resetAccessCode, createAdmin, changeOwnPassword, setAdminAccess, resetAdminPassword, hasGeneratedAdminPassword,
} from './auth.js';
import {
  addAgentMessage, clientTicket, createTicket, dismissTicket, extensionReasons, finishTicket, listOpenTickets,
  logClientActivity, logServerActivity, myGradedTicket, myResults, ownedTicket, runProcedure, setStage, traineeResults, adminTicket,
  regradeTicket, scorePracticeTicket, adminTicketList, reviewTicket, addReviewComment, deleteReviewComment,
  demoTicket, manualAssessment, saveManualAssessment, calibrationReport, tourState, kbTicketFor, logKbAsk,
  startAssessment, createPractice, expireDueAssessments,
} from './tickets.js';
import {
  listAssessments, getAssessment, saveAssessment, deleteAssessment, scenarioCatalog, assignAssessment, candidateState, TICKET_LANGS, parseRegion, REGION_ERROR,
} from './assessment.js';
import { MOODS } from '../content/scenarios.js';
import { askKb, searchKb } from './kbassist.js';
import { articlesFor, articleBySlug } from '../content/articles.js';
import { articlesArFor } from '../content/articles.ar.js';
import { TRAINING, listTrainingValues } from '../content/training-config.js';
import { REGIONS, normRegion } from '../content/regions.js';
import { AiError, aiSetupWarnings, usageReport } from './ai.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const dist = path.join(here, '..', 'dist');

// A ticket limit from the admin: a whole number from 1 to 500, or empty for none. undefined means invalid.
const QUOTA_ERROR = 'Enter a ticket limit from 1 to 500, or leave it empty for no limit.';
function parseQuota(v) {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  return Number.isInteger(n) && n >= 1 && n <= 500 ? n : undefined;
}

const LANG_ERROR = 'Choose English, Arabic or mixed.';

// The market a request works in. A candidate always gets their own region, whatever they send. An
// admin may choose one with ?region= (or region in the body), and otherwise gets their own, SA.
function viewRegion(req) {
  const own = normRegion(req.user.region);
  if (req.user.role !== 'admin') return own;
  return parseRegion(req.query.region ?? req.body?.region ?? own) ?? own;
}

const send = (res, r) => (r?.error ? res.status(r.status ?? 400).json({ error: r.error }) : res.json(r ?? { ok: true }));

export function buildApp() {
  const app = express();
  app.disable('x-powered-by');
  // Behind a reverse proxy, req.ip must be the real client, not the proxy. Vercel is one proxy.
  // An empty value counts as unset, so a pasted .env.example does not turn this off on Vercel.
  app.set('trust proxy', Number(process.env.TRUST_PROXY_HOPS || (process.env.VERCEL ? 1 : 0)));

  app.use((req, res, next) => {
    res.set({
      'X-Content-Type-Options': 'nosniff',
      'X-Frame-Options': 'DENY',
      'Referrer-Policy': 'same-origin',
      'Content-Security-Policy': "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'",
    });
    next();
  });
  app.use(express.json({ limit: '64kb' }));

  // CSRF: state-changing API calls must be JSON, which a cross-site form cannot send.
  // The session cookie is SameSite=Strict, which also covers the GET routes that log KB use.
  app.use('/api', (req, res, next) => {
    if (req.method !== 'GET' && !req.is('application/json')) return res.status(415).json({ error: 'JSON only.' });
    res.set('Cache-Control', 'no-store');
    next();
  });

  // Ids are numbers. Anything else would be a database error on Postgres.
  app.param('id', (req, res, next, value) => (/^\d{1,15}$/.test(value) ? next() : res.status(404).json({ error: 'Not found.' })));

  // On a fresh serverless instance, make sure the first admin exists before anything else.
  app.use('/api', async (req, res, next) => {
    await ensureFirstAdmin();
    next();
  });

  // ── Auth ────────────────────────────────────────────────────────────────────
  app.post('/api/auth/login', async (req, res) => {
    const r = await login(req.body?.username, req.body?.secret, req.ip ?? '');
    if (r.error) return res.status(r.status).json({ error: r.error });
    res.cookie(COOKIE, r.token, { httpOnly: true, sameSite: 'strict', secure: req.secure || process.env.COOKIE_SECURE === '1', maxAge: r.maxAgeMs, path: '/' });
    res.json({ user: r.user });
  });
  app.post('/api/auth/logout', async (req, res) => {
    await logout(readCookie(req, COOKIE));
    res.clearCookie(COOKIE, { path: '/' });
    res.json({ ok: true });
  });
  app.get('/api/auth/me', async (req, res) => {
    const u = await sessionUser(req);
    res.json({ user: u ? publicUser(u) : null });
  });

  // ── Tickets (each browser tab of the CRM is one ticket) ─────────────────────
  const anyUser = requireAuth();
  const admin = requireAuth('admin');
  const ticketParam = async (req, res) => {
    const t = await ownedTicket(req.params.id, req.user.id);
    if (!t) res.status(404).json({ error: 'Ticket not found.' });
    return t;
  };

  const autoAssigned = (u) => u.role === 'trainee' && TRAINING.assignment.enabled;
  app.get('/api/tickets', anyUser, async (req, res) => {
    const { tickets, incoming, notice, assessment } = await listOpenTickets(req.user);
    res.json({ tickets, incoming, notice, assessment, autoAssigned: autoAssigned(req.user), serverNow: nowIso(), maxOpenTabs: TRAINING.simulator.maxOpenTabs, extensionReasons: extensionReasons(req.user.region) });
  });
  // The candidate is ready: the clock starts and customers begin to arrive.
  app.post('/api/assessment/start', anyUser, async (req, res) => {
    send(res, await startAssessment(req.user));
  });
  // An untimed practice customer before the assessment starts. Never graded.
  app.post('/api/practice', anyUser, async (req, res) => {
    send(res, await createPractice(req.user, req.body?.lang));
  });
  app.post('/api/tickets', anyUser, async (req, res) => {
    // Trainees do not pick tickets. They arrive on their own, see deliverTickets in tickets.js.
    if (autoAssigned(req.user)) return res.status(403).json({ error: 'Tickets are assigned to you automatically.' });
    // Only admins can pick. For trainees every customer is a surprise. An admin may also pick the region.
    let opts = {};
    if (req.user.role === 'admin') {
      const region = parseRegion(req.body?.region ?? req.user.region);
      if (!region) return res.status(400).json({ error: REGION_ERROR });
      opts = { lang: req.body?.lang, scenarioId: req.body?.scenarioId, moodKey: req.body?.moodKey, channel: req.body?.channel, region };
    }
    send(res, await createTicket(req.user, opts));
  });
  app.post('/api/tickets/:id/messages', anyUser, async (req, res) => {
    const t = await ticketParam(req, res);
    if (!t) return;
    const r = await addAgentMessage(t, req.body?.kind === 'note' ? 'note' : 'chat', req.body?.text, req.user, req.body?.subject);
    if (r.error) return send(res, r);
    res.json({ ticket: clientTicket(await ownedTicket(t.id, req.user.id), req.user) });
  });
  app.post('/api/tickets/:id/activity', anyUser, async (req, res) => {
    const t = await ticketParam(req, res);
    if (!t) return;
    await logClientActivity(t.id, req.body?.type, req.body?.detail);
    res.json({ ok: true });
  });
  app.post('/api/tickets/:id/active', anyUser, async (req, res) => {
    const t = await ticketParam(req, res);
    if (!t) return;
    // Only an open ticket can be in front, so Knowledge Hub use is always filed under live work.
    if (t.status === 'open') await db.run('UPDATE sessions SET active_ticket_id=? WHERE token_hash=?', t.id, req.user.token_hash);
    res.json({ ok: true });
  });
  app.post('/api/tickets/:id/procedure', anyUser, async (req, res) => {
    const t = await ticketParam(req, res);
    if (!t) return;
    const r = await runProcedure(t, req.body?.name, req.body?.params, req.user);
    if (r.error) return send(res, r);
    res.json({ ticket: clientTicket(await ownedTicket(t.id, req.user.id), req.user), result: r.result });
  });
  app.post('/api/tickets/:id/stage', anyUser, async (req, res) => {
    const t = await ticketParam(req, res);
    if (!t) return;
    const r = await setStage(t, req.body?.stage, req.user);
    if (r.error) return send(res, r);
    res.json({ ticket: clientTicket(await ownedTicket(t.id, req.user.id), req.user) });
  });
  app.post('/api/tickets/:id/finish', anyUser, async (req, res) => {
    const t = await ticketParam(req, res);
    if (!t) return;
    const r = await finishTicket(t, req.body?.stage, req.user);
    if (r.error) return send(res, r);
    res.json({ ticket: clientTicket(await ownedTicket(t.id, req.user.id), req.user) });
  });
  app.post('/api/tickets/:id/dismiss', anyUser, async (req, res) => {
    const t = await ticketParam(req, res);
    if (!t) return;
    send(res, await dismissTicket(t));
  });
  // Scores are for admins only. A trainee never sees an evaluation.
  app.get('/api/my/results', admin, async (req, res) => {
    res.json({ results: await myResults(req.user.id) });
  });
  app.get('/api/my/tickets/:id', admin, async (req, res) => {
    const t = await myGradedTicket(req.params.id, req.user);
    if (!t) return res.status(404).json({ error: 'Ticket not found.' });
    res.json({ ticket: t });
  });

  // Ticket links use the ticket's unique id (a UUID), like the real CRM.
  const refOk = (ref) => /^[0-9a-f-]{36}$/i.test(String(ref));

  // ── Guided tour ─────────────────────────────────────────────────────────────
  // The first run of each page's tour is mandatory and cannot be skipped: it starts again until it
  // is walked to the end (<page>_done). One extra, skippable run is allowed: at the end of the first
  // run, or offered once on a later sign-in (<page>_offer). See tourState in tickets.js.
  const TOUR_PAGES = new Set(['crm', 'kb']);
  const markTour = (req, page) => db.run(
    `INSERT INTO tours (user_id, page, views, last_session, updated_at) VALUES (?,?,1,?,?)
     ON CONFLICT (user_id, page) DO UPDATE SET views = tours.views + 1, updated_at = excluded.updated_at`,
    req.user.id, page, req.user.token_hash, nowIso(),
  );
  const tourPage = (req, res) => {
    if (TOUR_PAGES.has(req.params.page)) return req.params.page;
    res.status(404).json({ error: 'Not found.' });
    return null;
  };
  app.get('/api/tour/:page', anyUser, async (req, res) => {
    if (!TOUR_PAGES.has(req.params.page) || req.user.role !== 'trainee') return res.json({ mode: 'none' });
    const st = await tourState(req.user.id, req.params.page);
    const mode = !st.done ? 'auto' : !st.offered && st.doneSession !== req.user.token_hash ? 'offer' : 'none';
    res.json({ mode });
  });
  // A sample ticket to show under the CRM tour, never stored. A customer of the viewer's region.
  app.get('/api/tour/crm/practice', anyUser, (req, res) => {
    res.json({ ticket: demoTicket(req.user, viewRegion(req)) });
  });
  // A run started. Kept for the record only: it decides nothing.
  app.post('/api/tour/:page/seen', anyUser, async (req, res) => {
    const page = tourPage(req, res);
    if (!page) return;
    if (req.user.role === 'trainee') await markTour(req, `${page}_start`);
    res.json({ ok: true });
  });
  // The first run was walked to the end. For the CRM, tickets start arriving after this.
  app.post('/api/tour/:page/done', anyUser, async (req, res) => {
    const page = tourPage(req, res);
    if (!page) return;
    if (req.user.role === 'trainee') await markTour(req, `${page}_done`);
    res.json({ ok: true });
  });
  // The one extra run was used or declined.
  app.post('/api/tour/:page/offered', anyUser, async (req, res) => {
    const page = tourPage(req, res);
    if (!page) return;
    if (req.user.role === 'trainee') await markTour(req, `${page}_offer`);
    res.json({ ok: true });
  });

  // ── Knowledge base ──────────────────────────────────────────────────────────
  // Every route reads the Knowledge Hub of the person's region (viewRegion): a candidate never sees
  // another market's articles.
  const activeTicket = (req) => kbTicketFor(req.user);
  const kbLang = (req) => (req.query.lang === 'ar' ? 'ar' : 'en');
  const inLang = (a, lang, region) => (lang === 'ar' ? { ...a, ...articlesArFor(region).ARTICLES_AR[a.slug] } : a);
  const categoryIn = (c, lang, region) => (lang === 'ar' ? { ...c, ...articlesArFor(region).CATEGORIES_AR[c.slug] } : c);
  const articleMeta = (a) => ({ slug: a.slug, category: a.category, title: a.title, description: a.description });

  // Whether "Ask the Knowledge Hub" is on for this person. Admins always have it. For a candidate,
  // their assessment decides. Search and the articles are always available.
  const assistantAllowed = async (user) => user.role === 'admin' || (await candidateState(user)).kbAssistant;
  app.get('/api/kb', anyUser, async (req, res) => {
    const lang = kbLang(req);
    const region = viewRegion(req);
    const { CATEGORIES, ARTICLES } = articlesFor(region);
    const R = REGIONS[region];
    res.json({
      categories: CATEGORIES.map((c) => categoryIn(c, lang, region)),
      articles: ARTICLES.map((a) => articleMeta(inLang(a, lang, region))),
      assistant: await assistantAllowed(req.user),
      region,
      market: { country: R.country, countryAr: R.countryAr, label: R.label },
    });
  });
  app.get('/api/kb/search', anyUser, async (req, res) => {
    const q = String(req.query.q ?? '').trim().slice(0, 120);
    if (!q) return res.json({ results: [] });
    const t = await activeTicket(req);
    if (t) await logServerActivity(t, 'kb_search', q);
    res.json({ results: searchKb(q, kbLang(req), viewRegion(req)) });
  });
  // Ask the Knowledge Hub: an AI answer from the articles only. It cannot see the customer.
  app.post('/api/kb/ask', anyUser, async (req, res) => {
    const q = String(req.body?.q ?? '').trim().slice(0, 400);
    if (q.length < 3) return res.status(400).json({ error: 'Type a question first.' });
    const lang = req.body?.lang === 'ar' ? 'ar' : 'en';
    if (!(await assistantAllowed(req.user))) return res.status(403).json({ error: 'Ask the Knowledge Hub is not available in this assessment. Use search or browse the articles.' });
    const t = await activeTicket(req);
    if (t && (await logKbAsk(t, q)).limit) {
      return res.status(429).json({ error: 'You have asked the most questions allowed on this ticket. Use search or browse the articles.' });
    }
    // Every question a candidate asks during their assessment is counted for the admin.
    if (req.user.role === 'trainee' && req.user.assessment_started_at) await db.run('UPDATE users SET kb_asks=kb_asks+1 WHERE id=?', req.user.id);
    try {
      res.json(await askKb(q, lang, viewRegion(req)));
    } catch (err) {
      if (err instanceof AiError) return res.status(503).json({ error: err.message });
      throw err;
    }
  });
  app.get('/api/kb/articles/:slug', anyUser, async (req, res) => {
    const region = viewRegion(req);
    const source = articleBySlug(req.params.slug, region);
    if (!source) return res.status(404).json({ error: 'Article not found.' });
    const lang = kbLang(req);
    const t = await activeTicket(req);
    if (t) await logServerActivity(t, 'kb_open', `${source.title}${lang === 'ar' ? ' (Arabic version)' : ''}`);
    res.json({
      article: {
        ...inLang(source, lang, region),
        related: source.related.map((s) => articleBySlug(s, region)).filter(Boolean).map((a) => articleMeta(inLang(a, lang, region))),
        crumbs: categoryIn(articlesFor(region).CATEGORIES.find((c) => c.slug === source.category), lang, region),
      },
    });
  });
  app.post('/api/kb/article-search', anyUser, async (req, res) => {
    const t = await activeTicket(req);
    const a = articleBySlug(String(req.body?.slug ?? ''), viewRegion(req));
    if (t && a) await logServerActivity(t, 'kb_article_search', `"${String(req.body?.q ?? '').slice(0, 120)}" in ${a.title}`);
    res.json({ ok: true });
  });

  // ── Admin ───────────────────────────────────────────────────────────────────

  app.get('/api/admin/status', admin, (req, res) => {
    res.json({ generatedPasswordInUse: hasGeneratedAdminPassword(), aiWarnings: aiSetupWarnings() });
  });
  app.get('/api/admin/trainees', admin, async (req, res) => {
    await expireDueAssessments();
    const rows = await db.all(
      `SELECT u.id, u.username, u.display_name AS "displayName", u.status, u.cohort, u.ticket_quota AS "ticketQuota", u.created_at AS "createdAt", u.last_active_at AS "lastActiveAt",
              u.assessment_id AS "assessmentId", a.name AS "assessmentName", u.assessment_started_at AS "startedAt", u.assessment_ends_at AS "endsAt", u.kb_asks AS "kbAsks", u.ticket_lang AS "ticketLang", u.region,
              (SELECT COUNT(*) FROM tickets t WHERE t.user_id=u.id AND t.practice=0 AND t.status NOT IN ('creating','queued')) AS tickets,
              (SELECT COUNT(*) FROM tickets t WHERE t.user_id=u.id AND t.practice=0 AND t.status NOT IN ('creating','queued') AND t.ctx_json NOT LIKE '%"handover":%') AS "itemTickets",
              (SELECT COUNT(*) FROM tickets t WHERE t.user_id=u.id AND t.practice=0 AND t.status IN ('open','creating')) AS "openTickets",
              (SELECT COUNT(*) FROM tickets t WHERE t.user_id=u.id AND t.practice=1 AND t.status<>'creating') AS "practiceTickets",
              (SELECT COUNT(*) FROM tickets t WHERE t.user_id=u.id AND t.practice=1 AND t.score IS NOT NULL) AS "practiceScored",
              (SELECT COUNT(*) FROM tickets t WHERE t.user_id=u.id AND t.score IS NOT NULL AND (t.practice=0 OR u.assessment_started_at IS NULL)) AS graded,
              (SELECT ROUND(AVG(t.score)) FROM tickets t WHERE t.user_id=u.id AND t.score IS NOT NULL AND (t.practice=0 OR u.assessment_started_at IS NULL)) AS "avgScore",
              (SELECT COUNT(*) FROM sessions s WHERE s.user_id=u.id AND s.expires_at>?) AS "signedIn"
       FROM users u LEFT JOIN assessments a ON a.id=u.assessment_id WHERE u.role='trainee' ORDER BY u.id DESC`,
      nowIso(),
    );
    const now = Date.now();
    const total = (r) => (r.assessmentId ? null : r.ticketQuota === null || r.ticketQuota === undefined ? null : Number(r.ticketQuota));
    res.json({
      trainees: await Promise.all(rows.map(async (r) => {
        const items = r.assessmentId ? (await candidateState({ assessment_id: r.assessmentId })).total : total(r);
        const timeUp = Boolean(r.endsAt && now >= Date.parse(r.endsAt));
        // An assessment counts its own tickets; handovers come on top of them.
        const received = r.assessmentId ? Number(r.itemTickets) : Number(r.tickets);
        const done = items !== null && received >= items && Number(r.openTickets) === 0;
        // not_started, practice_only (handled practice customers but never pressed Start),
        // practice_scored (an admin scored some of them), in_progress, time_up or finished. Once the
        // candidate starts, practice scores leave the average: the assessment tickets are what counts.
        const progress = !r.startedAt
          ? (Number(r.practiceScored) > 0 ? 'practice_scored' : Number(r.practiceTickets) > 0 ? 'practice_only' : 'not_started')
          : timeUp ? 'time_up' : done ? 'finished' : 'in_progress';
        return { ...r, region: normRegion(r.region), practiceTickets: Number(r.practiceTickets ?? 0), practiceScored: Number(r.practiceScored ?? 0), kbAsks: Number(r.kbAsks ?? 0), assessmentTickets: items, assessmentReceived: r.assessmentId ? received : null, progress };
      })),
    });
  });
  app.post('/api/admin/trainees', admin, async (req, res) => {
    const names = (Array.isArray(req.body?.names) ? req.body.names : [])
      .map((n) => String(n).trim())
      .filter(Boolean)
      .slice(0, 100);
    if (!names.length) return res.status(400).json({ error: 'Enter at least one name.' });
    const quota = parseQuota(req.body?.ticketQuota);
    if (quota === undefined) return res.status(400).json({ error: QUOTA_ERROR });
    // The market the candidates are trained for. SA when not given.
    const region = parseRegion(req.body?.region);
    if (!region) return res.status(400).json({ error: REGION_ERROR });
    const assessmentId = req.body?.assessmentId ? Number(req.body.assessmentId) : null;
    if (assessmentId !== null) {
      const chosen = (await listAssessments()).find((a) => a.id === assessmentId);
      if (!chosen) return res.status(400).json({ error: 'Choose an existing assessment.' });
      if (chosen.region !== region) return res.status(409).json({ error: `This assessment is for ${REGIONS[chosen.region].label} candidates.` });
    }
    const ticketLang = req.body?.ticketLang ?? 'mixed';
    if (!TICKET_LANGS.includes(ticketLang)) return res.status(400).json({ error: LANG_ERROR });
    const created = [];
    for (const n of names) {
      const t = await createTrainee(n, req.body?.cohort, req.user.username, quota, region);
      if (assessmentId !== null) await assignAssessment(t.id, assessmentId, req.user);
      if (ticketLang !== 'mixed') await db.run('UPDATE users SET ticket_lang=? WHERE id=?', ticketLang, t.id);
      created.push(t);
    }
    res.json({ created });
  });
  // How many tickets a trainee receives in total. Empty means no limit besides the daily one.
  app.post('/api/admin/trainees/:id/quota', admin, async (req, res) => {
    const quota = parseQuota(req.body?.ticketQuota);
    if (quota === undefined) return res.status(400).json({ error: QUOTA_ERROR });
    const r = await db.run("UPDATE users SET ticket_quota=? WHERE id=? AND role='trainee'", quota, Number(req.params.id));
    if (r.changes !== 1) return res.status(404).json({ error: 'Trainee not found.' });
    await audit(req.user.username, 'set_ticket_limit', `${req.params.id}: ${quota ?? 'none'}`);
    res.json({ ok: true, ticketQuota: quota });
  });
  // Which language a candidate's tickets are in: English only, Arabic only, or mixed.
  app.post('/api/admin/trainees/:id/language', admin, async (req, res) => {
    const lang = req.body?.ticketLang;
    if (!TICKET_LANGS.includes(lang)) return res.status(400).json({ error: LANG_ERROR });
    const r = await db.run("UPDATE users SET ticket_lang=? WHERE id=? AND role='trainee'", lang, Number(req.params.id));
    if (r.changes !== 1) return res.status(404).json({ error: 'Trainee not found.' });
    await audit(req.user.username, 'set_ticket_language', `${req.params.id}: ${lang}`);
    res.json({ ok: true, ticketLang: lang });
  });
  // Which market a candidate is trained for: SA or GENERAL. It cannot change once they have started.
  // Their assessment must be of the new region, or none.
  app.post('/api/admin/trainees/:id/region', admin, async (req, res) => {
    const region = req.body?.region ? parseRegion(req.body.region) : undefined;
    if (!region) return res.status(400).json({ error: REGION_ERROR });
    const id = Number(req.params.id);
    const u = await db.get("SELECT assessment_id, assessment_started_at FROM users WHERE id=? AND role='trainee'", id);
    if (!u) return res.status(404).json({ error: 'Trainee not found.' });
    const started = { error: 'This candidate has already started. Their region cannot be changed now.' };
    if (u.assessment_started_at) return res.status(409).json(started);
    const a = await getAssessment(u.assessment_id);
    if (a && a.region !== region) return res.status(409).json({ error: `This candidate's assessment is for ${REGIONS[a.region].label} candidates. Choose another assessment, or none, first.` });
    // The start and the assessment are checked again in the write, so neither can change in between.
    const r = await db.run(
      "UPDATE users SET region=? WHERE id=? AND role='trainee' AND assessment_started_at IS NULL AND COALESCE(assessment_id, 0)=?",
      region,
      id,
      u.assessment_id === null || u.assessment_id === undefined ? 0 : Number(u.assessment_id),
    );
    if (r.changes !== 1) return res.status(409).json(started);
    // A practice customer of the old region is put away. The next one is of the new region.
    await db.run("UPDATE tickets SET status='archived', customer_typing=0, version=version+1 WHERE user_id=? AND practice=1 AND status IN ('open','creating')", id);
    await audit(req.user.username, 'set_region', `${id}: ${region}`);
    res.json({ ok: true, region });
  });
  // Which assessment a candidate takes. It cannot change once they have started.
  app.post('/api/admin/trainees/:id/assessment', admin, async (req, res) => {
    const id = req.body?.assessmentId ? Number(req.body.assessmentId) : null;
    send(res, await assignAssessment(Number(req.params.id), id, req.user));
  });
  app.post('/api/admin/trainees/:id/access', admin, async (req, res) => {
    const u = await setTraineeAccess(Number(req.params.id), Boolean(req.body?.active), req.user.username);
    if (!u) return res.status(404).json({ error: 'Trainee not found.' });
    res.json({ ok: true });
  });
  app.post('/api/admin/trainees/:id/reset-code', admin, async (req, res) => {
    const r = await resetAccessCode(Number(req.params.id), req.user.username);
    if (!r) return res.status(404).json({ error: 'Trainee not found.' });
    res.json(r);
  });
  app.get('/api/admin/trainees/:id/results', admin, async (req, res) => {
    res.json({ results: await traineeResults(Number(req.params.id)) });
  });
  app.get('/api/admin/tickets/:id', admin, async (req, res) => {
    const t = await adminTicket(req.params.id);
    if (!t) return res.status(404).json({ error: 'Ticket not found.' });
    res.json({ ticket: t });
  });
  app.get('/api/admin/tickets', admin, async (req, res) => {
    res.json({ tickets: await adminTicketList() });
  });
  app.post('/api/admin/review/:ref/manual', admin, async (req, res) => {
    if (!refOk(req.params.ref)) return res.status(404).json({ error: 'Ticket not found.' });
    send(res, await saveManualAssessment(req.params.ref, req.body ?? {}, req.user));
  });
  app.get('/api/admin/calibration', admin, async (req, res) => {
    res.json(await calibrationReport());
  });
  app.get('/api/admin/review/:ref', admin, async (req, res) => {
    const r = refOk(req.params.ref) ? await reviewTicket(req.params.ref) : null;
    if (!r) return res.status(404).json({ error: 'Ticket not found.' });
    res.json(r);
  });
  app.post('/api/admin/review/:ref/comments', admin, async (req, res) => {
    if (!refOk(req.params.ref)) return res.status(404).json({ error: 'Ticket not found.' });
    send(res, await addReviewComment(req.params.ref, req.body ?? {}, req.user));
  });
  app.post('/api/admin/review/:ref/comments/:cid/delete', admin, async (req, res) => {
    if (!refOk(req.params.ref) || !/^\d{1,15}$/.test(req.params.cid)) return res.status(404).json({ error: 'Not found.' });
    send(res, await deleteReviewComment(req.params.ref, req.params.cid));
  });
  // Score a practice customer of a candidate who never started the assessment.
  app.post('/api/admin/tickets/:id/score-practice', admin, async (req, res) => {
    if (!/^\d{1,15}$/.test(req.params.id)) return res.status(404).json({ error: 'Not found.' });
    const r = await scorePracticeTicket(req.params.id, req.user);
    if (r.error) return send(res, r);
    res.json({ ticket: await adminTicket(req.params.id) });
  });
  app.post('/api/admin/tickets/:id/regrade', admin, async (req, res) => {
    const r = await regradeTicket(req.params.id, req.user);
    if (r.error) return send(res, r);
    res.json({ ticket: await adminTicket(req.params.id) });
  });
  app.get('/api/admin/admins', admin, async (req, res) => {
    res.json({ admins: await db.all(`SELECT id, username, display_name AS "displayName", status, last_active_at AS "lastActiveAt" FROM users WHERE role='admin' ORDER BY id`), selfId: req.user.id });
  });
  app.post('/api/admin/admins', admin, async (req, res) => {
    send(res, await createAdmin(req.body?.username, req.body?.displayName, req.body?.password, req.user.username));
  });
  app.post('/api/admin/admins/:id/access', admin, async (req, res) => {
    send(res, await setAdminAccess(Number(req.params.id), Boolean(req.body?.active), req.user));
  });
  app.post('/api/admin/admins/:id/reset-password', admin, async (req, res) => {
    send(res, await resetAdminPassword(Number(req.params.id), req.user));
  });
  app.post('/api/admin/change-password', admin, async (req, res) => {
    send(res, await changeOwnPassword(req.user, req.body?.current, req.body?.next));
  });
  // ── Assessments ─────────────────────────────────────────────────────────────
  app.get('/api/admin/assessments', admin, async (req, res) => {
    res.json({ assessments: await listAssessments() });
  });
  app.post('/api/admin/assessments', admin, async (req, res) => {
    send(res, await saveAssessment(null, req.body, req.user));
  });
  app.post('/api/admin/assessments/:id', admin, async (req, res) => {
    send(res, await saveAssessment(Number(req.params.id), req.body, req.user));
  });
  app.post('/api/admin/assessments/:id/delete', admin, async (req, res) => {
    send(res, await deleteAssessment(Number(req.params.id), req.user));
  });
  // The scenarios and customer moods an admin can put in an assessment of one region (?region=).
  app.get('/api/admin/scenarios', admin, (req, res) => {
    const region = parseRegion(req.query.region ?? req.user.region);
    if (!region) return res.status(400).json({ error: REGION_ERROR });
    res.json({ region, scenarios: scenarioCatalog(region), moods: Object.entries(MOODS).map(([key, m]) => ({ key, label: m.label })) });
  });
  // The training values of one region (?region=).
  app.get('/api/admin/training-values', admin, (req, res) => {
    const region = parseRegion(req.query.region ?? req.user.region);
    if (!region) return res.status(400).json({ error: REGION_ERROR });
    res.json({ region, values: listTrainingValues(region) });
  });
  app.get('/api/admin/usage', admin, async (req, res) => {
    res.json(await usageReport());
  });
  app.get('/api/admin/audit', admin, async (req, res) => {
    res.json({ rows: await db.all('SELECT ts, actor, action, target FROM audit_log ORDER BY id DESC LIMIT 100') });
  });

  app.use('/api', (req, res) => res.status(404).json({ error: 'Not found.' }));

  // ── Front end ───────────────────────────────────────────────────────────────
  if (existsSync(dist)) {
    app.use(express.static(dist, { index: false, maxAge: '1h' }));
    app.get(/.*/, (req, res) => res.sendFile(path.join(dist, 'index.html')));
  } else {
    app.get(/.*/, (req, res) => res.status(503).send('Front end not built. Run: npm run build'));
  }

  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, next) => {
    console.error('[server] error:', err?.message ?? err);
    res.status(err?.status && err.status < 500 ? err.status : 500).json({ error: 'Something went wrong.' });
  });
  return app;
}
