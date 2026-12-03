// scenarios.js: moods, and the pool of customer scenarios built from the KB articles.
//
// Each article's scenarios live in content/scenarios/. Every rule they reference comes from
// articles.js and training-config.js, so customers and grader stay consistent with the KB.
//
// Regions: a scenario serves every region unless it says `regions: ['SA']`. Where a region needs
// different wording, the scenario carries `variants: { GENERAL: { title, brief, ... } }`, which
// scenarioById(id, region) lays over the base. Texts read the ticket's region from ctx through rx(c).

import { makeKit, personasFor, pick } from './kit.js';
import { TRAINING } from './training-config.js';
import { normRegion } from './regions.js';
import overview from './scenarios/overview.js';
import rejections from './scenarios/rejections.js';
import payments from './scenarios/payments.js';
import extensions from './scenarios/extensions.js';
import refunds from './scenarios/refunds.js';
import fraud from './scenarios/fraud.js';
import disputes from './scenarios/disputes.js';

export { MERCHANTS } from './kit.js';

// ── Moods. Each tab gets its own. ─────────────────────────────────────────────
export const MOODS = {
  confused_fast: {
    label: 'Barely understands, types fast and makes mistakes',
    reply: { instant: 0.5, fast: 0.4, cps: 10 },
    followUp: { chance: 0.5, minSec: 180, maxSec: 300 },
    en: 'You barely understand how this works. You type fast and carelessly: typos, missing words, no punctuation, sometimes a wrong word. You often misread what the agent just said and ask again. Short simple explanations help you. Long ones lose you.',
    ar: 'أنت بالكاد تفهم الموضوع وتكتب بسرعة وبدون انتباه: أخطاء إملائية وكلمات ناقصة وبدون علامات ترقيم، وأحيانًا كلمة غلط. غالبًا تفهم كلام الموظف غلط وتعيد السؤال. الشرح القصير البسيط يساعدك والطويل يضيّعك.',
    // The same in the Emirati dialect, for General (UAE) customers.
    arAE: 'إنت بالكاد تفهم الموضوع وتكتب بسرعة وبدون تركيز: أخطاء إملائية وكلمات ناقصة وبدون علامات ترقيم، وأحيانًا كلمة غلط. وايد مرات تفهم كلام الموظف غلط وتعيد السؤال. الشرح القصير البسيط يساعدك والطويل يضيّعك.',
    nudge: {
      en: ['hello?? u there', 'helo pls i dont get it what do i do'],
      ar: ['الو فيه احد', 'طيب ايش اسوي الحين ما فهمت'],
      arAE: ['هلا في حد', 'لو سمحت ما فهمت شو أسوي الحين'],
    },
  },
  mad_rush: {
    label: 'Mad and in a rush',
    reply: { instant: 0.65, fast: 0.3, cps: 10 },
    followUp: { chance: 0.9, minSec: 180, maxSec: 240 },
    en: 'You are angry and in a real hurry. Short sharp messages. You want the answer now, you dislike being asked things twice, and you may say this is unacceptable. You never swear or insult anyone personally. You calm down a little only if the agent acknowledges you and is clear and quick.',
    ar: 'أنت معصب ومستعجل فعلًا. رسائلك قصيرة وحادة. تبغى الجواب الحين، وتكره إنك تنسأل نفس السؤال مرتين، وممكن تقول هذا مو مقبول. ما تسب ولا تهين أحد. تهدأ شوي فقط لو الموظف قدّر وضعك وكان واضح وسريع.',
    // The same in the Emirati dialect, for General (UAE) customers.
    arAE: 'إنت معصب ومستعجل وايد. رسايلك قصيرة وحادة. تبا الجواب الحين، وتكره حد يسألك نفس السؤال مرتين، ويمكن تقول هذا مب مقبول. ما تسب ولا تهين حد. تهدا شوي بس لو الموظف قدّر وضعك وكان واضح وسريع.',
    nudge: {
      en: ['Are you there? I do not have time for this.', 'Still waiting. This is taking too long.'],
      ar: ['وينك؟ ما عندي وقت لهذا.', 'لسه أنتظر، طولتوا مرة.'],
      arAE: ['وينك؟ ما عندي وقت حق هالشي.', 'بعدني أنتظر، طولتوا وايد.'],
    },
  },
  calm_kind: {
    label: 'Calm with a good attitude',
    reply: { instant: 0.3, fast: 0.5, cps: 8 },
    followUp: { chance: 0.1, minSec: 420, maxSec: 720 },
    en: 'You are calm, polite and appreciative. You explain clearly and answer questions. You thank the agent, and accept clear answers even when they are not what you hoped for.',
    ar: 'أنت هادئ ومحترم وتقدّر المساعدة. تشرح بوضوح وتجاوب على الأسئلة وتشكر الموظف، وتتقبل الإجابة الواضحة حتى لو ما كانت اللي تتمناها.',
    // The same in the Emirati dialect, for General (UAE) customers.
    arAE: 'إنت هادي ومحترم وتقدّر المساعدة. تشرح بوضوح وتجاوب على الأسئلة وتشكر الموظف، وتقبل الجواب الواضح حتى لو مب اللي تباه.',
    nudge: {
      en: ['Hi, just checking you are still with me. No rush.'],
      ar: ['معاي؟ بس أتأكد، خذ راحتك.'],
      arAE: ['معاي؟ بس أتأكد، خذ راحتك.'],
    },
  },
  worried: {
    label: 'Worried and anxious',
    reply: { instant: 0.45, fast: 0.4, cps: 8 },
    followUp: { chance: 0.6, minSec: 180, maxSec: 360 },
    en: 'You are anxious about money and about your record. You ask "will this affect me?" and need reassurance, but only true reassurance helps you. Vague answers make you more worried.',
    ar: 'أنت قلقان على فلوسك وسجلك. تسأل "بيأثر علي؟" وتحتاج طمأنة، لكن الطمأنة الصادقة بس هي اللي تريحك. الكلام العام يزيد قلقك.',
    // The same in the Emirati dialect, for General (UAE) customers.
    arAE: 'إنت قلقان على فلوسك وسجلك. تسأل "بيأثر علي؟" وتحتاج طمأنة، بس الطمأنة الصادقة بس هي اللي تريحك. الكلام العام يزيد قلقك.',
    nudge: {
      en: ['Sorry, are you still there? I am really worried about this.'],
      ar: ['معاي؟ والله قلقان من الموضوع.'],
      arF: ['معاي؟ والله قلقانة من الموضوع.'],
      arAE: ['معاي؟ والله إني قلقان من الموضوع.'],
      arAEF: ['معاي؟ والله إني قلقانة من الموضوع.'],
    },
  },
  sceptical: {
    label: 'Polite but sceptical',
    reply: { instant: 0.3, fast: 0.5, cps: 8 },
    followUp: { chance: 0.35, minSec: 240, maxSec: 480 },
    en: 'You are polite but do not take things at face value. You ask for specifics: exact amounts, dates and why. If the agent is vague or contradicts themselves, you point it out calmly.',
    ar: 'أنت محترم لكن ما تصدق أي كلام بسهولة. تطلب التفاصيل: المبلغ بالضبط والتاريخ والسبب. لو الموظف كان عام أو ناقض نفسه تنبهه بهدوء.',
    // The same in the Emirati dialect, for General (UAE) customers.
    arAE: 'إنت محترم بس ما تصدق أي كلام بسهولة. تطلب التفاصيل: المبلغ بالضبط والتاريخ والسبب. لو الموظف كان عام أو ناقض نفسه تنبهه بهدوء.',
    nudge: {
      en: ['Hello? I am still waiting for the specifics.'],
      ar: ['لو سمحت، لسه أنتظر التفاصيل.'],
      arAE: ['لو سمحت، بعدني أنتظر التفاصيل.'],
    },
  },
};

// How long the customer takes to come back to the chat after the agent writes. Usually within a few
// seconds, sometimes a little longer. Never more than 25 seconds, so with typing a reply lands within 45.
const REPLY_WINDOWS = { instant: [2, 6], fast: [6, 14], slow: [14, 25] };
export function planReplyDelay(moodKey, rng = Math.random) {
  const r = MOODS[moodKey]?.reply ?? { instant: 0.4, fast: 0.45 };
  const roll = rng();
  const [min, max] = roll < r.instant ? REPLY_WINDOWS.instant : roll < r.instant + r.fast ? REPLY_WINDOWS.fast : REPLY_WINDOWS.slow;
  return Math.round((min + rng() * (max - min)) * 1000);
}

// How long the typing indicator shows before the message lands, from the length and how fast this
// person types. Always at least 3 seconds, so it shows first, and at most 15.
export function typingMs(moodKey, text) {
  const cps = MOODS[moodKey]?.reply?.cps ?? 8;
  return Math.round(Math.min(15000, Math.max(3000, (String(text).length / cps) * 1000)));
}

// Decides, once per wait, whether this customer will chase the agent, and when.
// Never earlier than 3 minutes. Each further follow-up in the same wait is half as likely.
export function planFollowUp(moodKey, lastMessageMs, sentAlready = 0, rng = Math.random) {
  const f = MOODS[moodKey]?.followUp;
  if (!f) return null;
  if (rng() >= f.chance * 0.5 ** sentAlready) return null;
  return lastMessageMs + (f.minSec + rng() * (f.maxSec - f.minSec)) * 1000;
}

// The mood's description for the customer prompt, in the customer's language. Arabic follows the
// region: Saudi dialect for SA, Emirati for General.
export function moodText(moodKey, lang, region = 'SA') {
  const m = MOODS[moodKey];
  if (!m) return '';
  if (lang !== 'ar') return m.en;
  return normRegion(region) === 'GENERAL' ? m.arAE : m.ar;
}

export function nudgeLines(moodKey, lang, gender, region = 'SA') {
  const n = MOODS[moodKey]?.nudge ?? {};
  if (lang === 'ar' && normRegion(region) === 'GENERAL') return (gender === 'Female' && n.arAEF) || n.arAE || [];
  if (lang === 'ar' && gender === 'Female' && n.arF) return n.arF;
  return n[lang] ?? [];
}

export const BOT_GREETING = {
  en: ['Hello, welcome to Tabby chat.', 'How can we help you today?'],
  ar: ['مرحبًا، نسعد بخدمتك في دردشة تابي.', 'كيف يمكننا مساعدتك اليوم؟'],
};

// Every scenario, as written. Use scenariosFor(region) or scenarioById(id, region) to get them for
// one region.
export const SCENARIOS = [...overview, ...rejections, ...payments, ...extensions, ...refunds, ...fraud, ...disputes];

// Does this scenario exist for the region?
export const servesRegion = (s, region) => !s.regions || s.regions.includes(normRegion(region));

// A scenario for one region: its variant for that region laid over the base, or null when the
// scenario does not exist there.
export function scenarioById(id, region = 'SA') {
  const s = SCENARIOS.find((x) => x.id === id);
  if (!s) return undefined;
  const r = normRegion(region);
  if (!servesRegion(s, r)) return null;
  const v = s.variants?.[r];
  return v ? { ...s, ...v } : s;
}

export const scenariosFor = (region) => SCENARIOS.filter((s) => servesRegion(s, region)).map((s) => scenarioById(s.id, region));

// Pick a scenario, language and mood that differ from the customer's other open tabs,
// so each tab is its own independent customer. Everything follows the candidate's region.
export function createCustomer({ excludeScenarios = [], excludeMoods = [], excludeNames = [], lang: forcedLang, scenarioId, moodKey, region = 'SA' }) {
  const reg = normRegion(region);
  const all = scenariosFor(reg);
  const pool = all.filter((s) => !excludeScenarios.includes(s.id));
  const scenario = (scenarioId && scenarioById(scenarioId, reg)) || pick(pool.length ? pool : all);
  const moodKeys = Object.keys(MOODS);
  const moodPool = moodKeys.filter((m) => !excludeMoods.includes(m));
  const mood = typeof moodKey === 'string' && Object.hasOwn(MOODS, moodKey) ? moodKey : pick(moodPool.length ? moodPool : moodKeys);
  // Mixed language leans English, as set in training-config.js.
  const lang = forcedLang === 'en' || forcedLang === 'ar' ? forcedLang : Math.random() < TRAINING.simulator.englishShare ? 'en' : 'ar';
  // People of the region who write in this language (an Arabic customer has an Arabic name).
  const people = personasFor(reg).filter((p) => (p.langs ?? ['en', 'ar']).includes(lang));
  const personas = people.filter((p) => !excludeNames.includes(`${p.first} ${p.middle} ${p.last}`.toUpperCase()));
  const persona = pick(personas.length ? personas : people);

  const kit = makeKit(lang, persona.g, reg);
  const built = scenario.build(kit);
  const previous = built.previous ? [built.previous] : [];
  const account = kit.account(persona, { patch: built.patch, purchases: built.purchases ?? [], events: built.events ?? [], previous, newCustomer: built.newCustomer });
  // The region travels with the ticket, so every later text (customer, grader) uses the same market.
  const ctx = { ...(built.ctx ?? {}), region: reg };
  return { scenario, mood, lang, persona, account, ctx, region: reg };
}
