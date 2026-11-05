// app.js: Express routes. The server only ever serves dist/, so nothing else in the repo is reachable.

import express from 'express';
import path from 'node:path';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { db, nowIso } from './db.js';
import {
  COOKIE, ensureFirstAdmin, login, logout, readCookie, requireAuth, sessionUser, publicUser, createTrainee, setTraineeAccess,
  resetAccessCode, createAdmin, changeOwnPassword, setAdminAccess, resetAdminPassword, hasGeneratedAdminPassword,
} from './auth.js';
import {
  addAgentMessage, clientTicket, createTicket, dismissTicket, extensionReasons, finishTicket, listOpenTickets,
  logClientActivity, logServerActivity, myGradedTicket, myResults, ownedTicket, runProcedure, setStage, traineeResults, adminTicket,
} from './tickets.js';
import { ARTICLES, CATEGORIES, articleBySlug, articleToText } from '../content/articles.js';
import { ARTICLES_AR, CATEGORIES_AR } from '../content/articles.ar.js';
import { TRAINING, listTrainingValues } from '../content/training-config.js';
import { usageReport } from './ai.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const dist = path.join(here, '..', 'dist');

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
  const ticketParam = async (req, res) => {
    const t = await ownedTicket(req.params.id, req.user.id);
    if (!t) res.status(404).json({ error: 'Ticket not found.' });
    return t;
  };

  app.get('/api/tickets', anyUser, async (req, res) => {
    res.json({ tickets: await listOpenTickets(req.user.id), serverNow: nowIso(), maxOpenTabs: TRAINING.simulator.maxOpenTabs, extensionReasons: extensionReasons() });
  });
  app.post('/api/tickets', anyUser, async (req, res) => {
    // Only admins can pick. For trainees every customer is a surprise.
    const opts = req.user.role === 'admin' ? { lang: req.body?.lang, scenarioId: req.body?.scenarioId, moodKey: req.body?.moodKey, channel: req.body?.channel } : {};
    send(res, await createTicket(req.user, opts));
  });
  app.post('/api/tickets/:id/messages', anyUser, async (req, res) => {
    const t = await ticketParam(req, res);
    if (!t) return;
    const r = await addAgentMessage(t, req.body?.kind === 'note' ? 'note' : 'chat', req.body?.text, req.user, req.body?.subject);
    if (r.error) return send(res, r);
    res.json({ ticket: clientTicket(await ownedTicket(t.id, req.user.id)) });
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
    await db.run('UPDATE sessions SET active_ticket_id=? WHERE token_hash=?', t.id, req.user.token_hash);
    res.json({ ok: true });
  });
  app.post('/api/tickets/:id/procedure', anyUser, async (req, res) => {
    const t = await ticketParam(req, res);
    if (!t) return;
    const r = await runProcedure(t, req.body?.name, req.body?.params, req.user);
    if (r.error) return send(res, r);
    res.json({ ticket: clientTicket(await ownedTicket(t.id, req.user.id)), result: r.result });
  });
  app.post('/api/tickets/:id/stage', anyUser, async (req, res) => {
    const t = await ticketParam(req, res);
    if (!t) return;
    const r = await setStage(t, req.body?.stage, req.user);
    if (r.error) return send(res, r);
    res.json({ ticket: clientTicket(await ownedTicket(t.id, req.user.id)) });
  });
  app.post('/api/tickets/:id/finish', anyUser, async (req, res) => {
    const t = await ticketParam(req, res);
    if (!t) return;
    const r = await finishTicket(t, req.body?.stage, req.user);
    if (r.error) return send(res, r);
    res.json({ ticket: clientTicket(await ownedTicket(t.id, req.user.id)) });
  });
  app.post('/api/tickets/:id/dismiss', anyUser, async (req, res) => {
    const t = await ticketParam(req, res);
    if (!t) return;
    send(res, await dismissTicket(t));
  });
  app.get('/api/my/results', anyUser, async (req, res) => {
    res.json({ results: await myResults(req.user.id) });
  });
  app.get('/api/my/tickets/:id', anyUser, async (req, res) => {
    const t = await myGradedTicket(req.params.id, req.user.id);
    if (!t) return res.status(404).json({ error: 'Ticket not found.' });
    res.json({ ticket: t });
  });

  // ── Knowledge base ──────────────────────────────────────────────────────────
  const activeTicket = (req) => (req.user.active_ticket_id ? Number(req.user.active_ticket_id) : null);
  const kbLang = (req) => (req.query.lang === 'ar' ? 'ar' : 'en');
  const inLang = (a, lang) => (lang === 'ar' ? { ...a, ...ARTICLES_AR[a.slug] } : a);
  const categoryIn = (c, lang) => (lang === 'ar' ? { ...c, ...CATEGORIES_AR[c.slug] } : c);
  const articleMeta = (a) => ({ slug: a.slug, category: a.category, title: a.title, description: a.description });

  app.get('/api/kb', anyUser, (req, res) => {
    const lang = kbLang(req);
    res.json({ categories: CATEGORIES.map((c) => categoryIn(c, lang)), articles: ARTICLES.map((a) => articleMeta(inLang(a, lang))) });
  });
  app.get('/api/kb/search', anyUser, async (req, res) => {
    const q = String(req.query.q ?? '').trim().slice(0, 120);
    if (!q) return res.json({ results: [] });
    const t = activeTicket(req);
    if (t) await logServerActivity(t, 'kb_search', q);
    const lang = kbLang(req);
    const terms = q.toLowerCase().split(/\s+/).filter(Boolean);
    const results = ARTICLES.map((source) => {
      const a = inLang(source, lang);
      const raw = articleToText(a);
      const text = raw.toLowerCase();
      const title = a.title.toLowerCase();
      let score = 0;
      for (const term of terms) {
        const hits = text.split(term).length - 1;
        score += hits + (title.includes(term) ? 10 : 0);
      }
      if (!terms.every((term) => text.includes(term))) score = 0;
      const pos = text.indexOf(terms[0]);
      const snippet = pos >= 0 ? raw.slice(Math.max(0, pos - 60), pos + 140).replace(/\s+/g, ' ') : a.description;
      return { ...articleMeta(a), score, snippet };
    })
      .filter((r) => r.score > 0)
      .sort((x, y) => y.score - x.score);
    res.json({ results });
  });
  app.get('/api/kb/articles/:slug', anyUser, async (req, res) => {
    const source = articleBySlug(req.params.slug);
    if (!source) return res.status(404).json({ error: 'Article not found.' });
    const lang = kbLang(req);
    const t = activeTicket(req);
    if (t) await logServerActivity(t, 'kb_open', `${source.title}${lang === 'ar' ? ' (Arabic version)' : ''}`);
    res.json({
      article: {
        ...inLang(source, lang),
        related: source.related.map((s) => articleMeta(inLang(articleBySlug(s), lang))),
        crumbs: categoryIn(CATEGORIES.find((c) => c.slug === source.category), lang),
      },
    });
  });
  app.post('/api/kb/article-search', anyUser, async (req, res) => {
    const t = activeTicket(req);
    const a = articleBySlug(String(req.body?.slug ?? ''));
    if (t && a) await logServerActivity(t, 'kb_article_search', `"${String(req.body?.q ?? '').slice(0, 120)}" in ${a.title}`);
    res.json({ ok: true });
  });

  // ── Admin ───────────────────────────────────────────────────────────────────
  const admin = requireAuth('admin');

  app.get('/api/admin/status', admin, (req, res) => {
    res.json({ generatedPasswordInUse: hasGeneratedAdminPassword() });
  });
  app.get('/api/admin/trainees', admin, async (req, res) => {
    const rows = await db.all(
      `SELECT u.id, u.username, u.display_name AS "displayName", u.status, u.cohort, u.created_at AS "createdAt", u.last_active_at AS "lastActiveAt",
              (SELECT COUNT(*) FROM tickets t WHERE t.user_id=u.id AND t.status<>'creating') AS tickets,
              (SELECT COUNT(*) FROM tickets t WHERE t.user_id=u.id AND t.score IS NOT NULL) AS graded,
              (SELECT ROUND(AVG(t.score)) FROM tickets t WHERE t.user_id=u.id AND t.score IS NOT NULL) AS "avgScore",
              (SELECT COUNT(*) FROM sessions s WHERE s.user_id=u.id AND s.expires_at>?) AS "signedIn"
       FROM users u WHERE u.role='trainee' ORDER BY u.id DESC`,
      nowIso(),
    );
    res.json({ trainees: rows });
  });
  app.post('/api/admin/trainees', admin, async (req, res) => {
    const names = (Array.isArray(req.body?.names) ? req.body.names : [])
      .map((n) => String(n).trim())
      .filter(Boolean)
      .slice(0, 100);
    if (!names.length) return res.status(400).json({ error: 'Enter at least one name.' });
    const created = [];
    for (const n of names) created.push(await createTrainee(n, req.body?.cohort, req.user.username));
    res.json({ created });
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
  app.get('/api/admin/training-values', admin, (req, res) => {
    res.json({ values: listTrainingValues() });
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
