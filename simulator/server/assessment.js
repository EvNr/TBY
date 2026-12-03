// assessment.js: assessments, the fixed set of tickets candidates are measured on.
//
// An admin builds an assessment: a list of tickets (each one scenario, or a few equivalent ones to
// choose from), the language, channel and customer mood of each, a time limit, how many tickets a
// candidate handles at once, and whether the Knowledge Hub assistant and handovers are on. Every
// candidate given the assessment gets the same tickets in the same order, so candidates can be
// compared fairly. Candidates without an assessment use the defaults in content/training-config.js.
//
// A candidate explores the CRM and a practice ticket first, untimed and unscored. The clock starts
// only when they press "Start the assessment".
//
// Every assessment is for one region (content/regions.js): its scenarios all serve that region, and
// only candidates of that region can be given it.

import { db, nowIso, audit } from './db.js';
import { TRAINING as T } from '../content/training-config.js';
import { MOODS, scenarioById, scenariosFor } from '../content/scenarios.js';
import { articlesFor } from '../content/articles.js';
import { REGIONS, REGION_KEYS, normRegion } from '../content/regions.js';

const LANGS = ['any', 'en', 'ar'];
const CHANNELS = ['any', 'chat', 'email'];
const MAX_ITEMS = 50;

const seeded = (n, salt) => {
  const x = Math.sin(n * 12.9898 + salt * 78.233) * 43758.5453;
  return x - Math.floor(x);
};
const pickSeeded = (list, n, salt) => list[Math.floor(seeded(n, salt) * list.length) % list.length];
export const TICKET_LANGS = ['mixed', 'en', 'ar'];

// A region from the admin: SA or GENERAL, SA when empty. undefined means invalid.
export const REGION_ERROR = 'Choose the region: Saudi Arabia or General (UAE).';
export function parseRegion(v) {
  if (v === undefined || v === null || v === '') return 'SA';
  const r = String(v).trim().toUpperCase();
  return REGION_KEYS.includes(r) ? r : undefined;
}

// Checks an assessment from the admin form. Returns { settings } or { error }. keepRegion: the region
// an edited assessment already has, kept when the form sends none.
export function cleanAssessment(body, keepRegion = 'SA') {
  const name = String(body?.name ?? '').trim().slice(0, 80);
  if (!name) return { error: 'Give the assessment a name.' };
  const region = parseRegion(body?.region || keepRegion);
  if (!region) return { error: REGION_ERROR };
  const limit = body?.timeLimitMin === '' || body?.timeLimitMin === null || body?.timeLimitMin === undefined ? null : Number(body.timeLimitMin);
  if (limit !== null && !(Number.isInteger(limit) && limit >= 5 && limit <= 480)) return { error: 'Enter a time limit from 5 to 480 minutes, or leave it empty for none.' };
  const atOnce = Number(body?.maxAtOnce ?? 1);
  if (!(Number.isInteger(atOnce) && atOnce >= 1 && atOnce <= T.assignment.maxAtOnce)) return { error: `Tickets at once must be from 1 to ${T.assignment.maxAtOnce}.` };
  const raw = Array.isArray(body?.items) ? body.items : [];
  if (!raw.length) return { error: 'Add at least one ticket.' };
  if (raw.length > MAX_ITEMS) return { error: `An assessment can have up to ${MAX_ITEMS} tickets.` };
  const items = [];
  for (const [i, it] of raw.entries()) {
    const ids = [...new Set((Array.isArray(it?.scenarios) ? it.scenarios : []).map(String))];
    // A scenario that exists but not in this region is refused, so a candidate never gets a customer
    // from another market. Unknown ids are dropped.
    const other = ids.find((id) => scenarioById(id, region) === null);
    if (other) return { error: `Ticket ${i + 1}: "${other}" is not available for ${REGIONS[region].label} candidates.` };
    const scenarios = ids.filter((id) => scenarioById(id, region)).slice(0, 10);
    if (!scenarios.length) return { error: `Choose a scenario for ticket ${i + 1}.` };
    const lang = LANGS.includes(it?.lang) ? it.lang : 'any';
    const channel = CHANNELS.includes(it?.channel) ? it.channel : 'any';
    const mood = it?.mood === 'any' || Object.hasOwn(MOODS, it?.mood ?? '') ? it.mood : 'any';
    items.push({ scenarios, lang, channel, mood });
  }
  return {
    settings: { name, region, timeLimitMin: limit, maxAtOnce: atOnce, kbAssistant: Boolean(body?.kbAssistant), handover: Boolean(body?.handover), items },
  };
}

// Assessments made before regions existed are Saudi.
const rowOut = (r) => {
  if (!r) return null;
  const settings = JSON.parse(r.settings_json);
  return { id: Number(r.id), ...settings, region: normRegion(settings.region), name: r.name, createdAt: r.created_at, updatedAt: r.updated_at };
};

export async function listAssessments() {
  const rows = await db.all(
    'SELECT a.*, (SELECT COUNT(*) FROM users u WHERE u.assessment_id=a.id) AS candidates FROM assessments a ORDER BY a.id DESC',
  );
  return rows.map((r) => ({ ...rowOut(r), candidates: Number(r.candidates) }));
}

export async function getAssessment(id) {
  return id ? rowOut(await db.get('SELECT * FROM assessments WHERE id=?', Number(id))) : null;
}

export async function saveAssessment(id, body, admin) {
  const { settings, error } = cleanAssessment(body, id ? (await getAssessment(id))?.region : 'SA');
  if (error) return { error, status: 400 };
  const { name, ...rest } = settings;
  const now = nowIso();
  if (id) {
    // Candidates already given this assessment keep their region, so it cannot move to another one.
    const other = await db.get('SELECT 1 AS x FROM users WHERE assessment_id=? AND region<>? LIMIT 1', Number(id), settings.region);
    if (other) return { error: `Candidates of another region are assigned to this assessment, so it cannot be made for ${REGIONS[settings.region].label} candidates. Make a new assessment instead.`, status: 409 };
    // Candidates who already started must keep the test they started, so the results stay comparable.
    // Both checks are part of the write, so a candidate starting, or being assigned from another region,
    // at the same moment cannot slip through.
    const r = await db.run(
      `UPDATE assessments SET name=?, settings_json=?, updated_at=? WHERE id=?
       AND NOT EXISTS (SELECT 1 FROM users WHERE assessment_id=? AND assessment_started_at IS NOT NULL)
       AND NOT EXISTS (SELECT 1 FROM users WHERE assessment_id=? AND region<>?)`,
      name, JSON.stringify(rest), now, Number(id), Number(id), Number(id), settings.region,
    );
    if (r.changes !== 1) {
      if (!(await getAssessment(id))) return { error: 'Assessment not found.', status: 404 };
      if (await db.get('SELECT 1 AS x FROM users WHERE assessment_id=? AND region<>? LIMIT 1', Number(id), settings.region)) {
        return { error: `Candidates of another region are assigned to this assessment, so it cannot be made for ${REGIONS[settings.region].label} candidates. Make a new assessment instead.`, status: 409 };
      }
      return { error: 'Candidates have already started this assessment, so it cannot be changed. Make a copy as a new assessment instead.', status: 409 };
    }
    await audit(admin.username, 'edit_assessment', String(id));
    return { assessment: await getAssessment(id) };
  }
  const row = await db.get('INSERT INTO assessments (name, settings_json, created_at, updated_at) VALUES (?,?,?,?) RETURNING id', name, JSON.stringify(rest), now, now);
  await audit(admin.username, 'create_assessment', String(row.id));
  return { assessment: await getAssessment(row.id) };
}

export async function deleteAssessment(id, admin) {
  const r = await db.run('DELETE FROM assessments WHERE id=? AND NOT EXISTS (SELECT 1 FROM users WHERE assessment_id=?)', Number(id), Number(id));
  if (r.changes !== 1) {
    if (!(await getAssessment(id))) return { error: 'Assessment not found.', status: 404 };
    return { error: 'Candidates are assigned to this assessment. Assign them another one first.', status: 409 };
  }
  await audit(admin.username, 'delete_assessment', String(id));
  return { ok: true };
}

// The scenarios an admin can put in an assessment for one region, grouped by their main KB article
// as that region's Knowledge Hub names it.
export function scenarioCatalog(region = 'SA') {
  const reg = normRegion(region);
  const { ARTICLES } = articlesFor(reg);
  const article = (slug) => ARTICLES.find((a) => a.slug === slug)?.title ?? slug;
  return scenariosFor(reg).map((s) => ({ id: s.id, title: s.title, article: article(s.kb[0]) }));
}

// The ticket a candidate gets at position index of the assessment: the same for every candidate,
// except where the admin left a choice ("any", or several equivalent scenarios), which is settled
// once per candidate and ticket.
export function itemFor(settings, userId, index) {
  const it = settings?.items?.[index];
  if (!it) return null;
  const n = Number(userId) * 101 + index;
  return {
    scenarioId: pickSeeded(it.scenarios, n, 3),
    // "Any" leans English, like other tickets.
    lang: it.lang === 'any' ? (seeded(n, 4) < T.simulator.englishShare ? 'en' : 'ar') : it.lang,
    channel: it.channel === 'any' ? pickSeeded(['chat', 'email'], n, 5) : it.channel,
    moodKey: it.mood === 'any' ? pickSeeded(Object.keys(MOODS), n, 6) : it.mood,
  };
}

// Everything that decides how a candidate's session runs: their assessment, or the defaults.
// total: how many tickets they receive (the assessment's list, else their ticket limit, else none).
// ticketLang: en or ar when the admin fixed the candidate's language, which wins over the assessment.
export async function candidateState(user) {
  const a = await getAssessment(user.assessment_id);
  const d = T.assessment.defaults;
  const quota = user.ticket_quota === null || user.ticket_quota === undefined ? null : Number(user.ticket_quota);
  return {
    assessmentId: a?.id ?? null,
    name: a?.name ?? null,
    // The candidate's market. Every customer they get and everything they read follows it.
    region: normRegion(user.region),
    items: a?.items ?? null,
    total: a ? a.items.length : quota,
    timeLimitMin: a ? a.timeLimitMin : d.timeLimitMin,
    maxAtOnce: a ? a.maxAtOnce : d.maxAtOnce,
    kbAssistant: a ? a.kbAssistant : d.kbAssistant,
    handover: a ? a.handover : d.handover,
    ticketLang: TICKET_LANGS.includes(user.ticket_lang) ? user.ticket_lang : 'mixed',
    startedAt: user.assessment_started_at ?? null,
    endsAt: user.assessment_ends_at ?? null,
  };
}

// What the candidate's screen shows about their session. Nothing about scenarios or scores.
export function publicState(state, received, now = Date.now()) {
  const timeUp = Boolean(state.endsAt && now >= Date.parse(state.endsAt));
  const allReceived = state.total !== null && received >= state.total;
  return {
    name: state.name,
    region: state.region,
    total: state.total,
    received,
    timeLimitMin: state.timeLimitMin,
    maxAtOnce: state.maxAtOnce,
    kbAssistant: state.kbAssistant,
    started: Boolean(state.startedAt),
    startedAt: state.startedAt,
    endsAt: state.endsAt,
    timeUp,
    allReceived,
  };
}

export async function assignAssessment(userId, assessmentId, admin) {
  const a = assessmentId !== null ? await getAssessment(assessmentId) : null;
  if (assessmentId !== null && !a) return { error: 'Assessment not found.', status: 404 };
  const u = await db.get("SELECT assessment_started_at, region FROM users WHERE id=? AND role='trainee'", Number(userId));
  if (!u) return { error: 'Trainee not found.', status: 404 };
  const started = { error: 'This candidate has already started. Their assessment cannot be changed now.', status: 409 };
  if (u.assessment_started_at) return started;
  // Every customer of an assessment is of its region, so only candidates of that region take it.
  const wrongRegion = (region) => ({ error: `This assessment is for ${REGIONS[region].label} candidates.`, status: 409 });
  if (a && a.region !== normRegion(u.region)) return wrongRegion(a.region);
  // The region is part of the write, so a region change at the same moment cannot slip through.
  const r = await db.run(
    "UPDATE users SET assessment_id=? WHERE id=? AND role='trainee' AND assessment_started_at IS NULL AND region=?",
    assessmentId,
    Number(userId),
    normRegion(u.region),
  );
  if (r.changes !== 1) {
    const now = await db.get('SELECT assessment_started_at FROM users WHERE id=?', Number(userId));
    return now?.assessment_started_at || !a ? started : wrongRegion(a.region);
  }
  // The assessment may have been moved to another region at the same moment. Its save refuses while a
  // candidate of another region holds it, so if it moved before this write, undo the assignment.
  if (a) {
    const fresh = await getAssessment(assessmentId);
    if (!fresh || fresh.region !== normRegion(u.region)) {
      await db.run('UPDATE users SET assessment_id=NULL WHERE id=? AND assessment_id=? AND assessment_started_at IS NULL', Number(userId), assessmentId);
      return fresh ? wrongRegion(fresh.region) : { error: 'Assessment not found.', status: 404 };
    }
  }
  await audit(admin.username, 'assign_assessment', `${userId}: ${assessmentId ?? 'none'}`);
  return { ok: true };
}
