// kbassist.js: Knowledge Hub search and "Ask the Knowledge Hub", the AI answer from the articles.
//
// The assistant reads only the training articles. It never sees a customer's account, so it can
// explain a rule and what decides it, but the agent still investigates the CRM and chooses the
// resolution. Each question is logged on the agent's active ticket, so the grader sees it.
//
// Each region has its own Knowledge Hub (same slugs, its own market). Search and answers only ever
// read the candidate's region, so a General candidate never gets a Saudi snippet and the reverse.

import { articlesFor, articleToText, fullKbText } from '../content/articles.js';
import { articlesArFor } from '../content/articles.ar.js';
import { normRegion } from '../content/regions.js';
import { assistTurn } from './ai.js';
import { inCountry } from './customer.js';

const inLang = (a, lang, region) => (lang === 'ar' ? { ...a, ...articlesArFor(region).ARTICLES_AR[a.slug] } : a);
const meta = (a) => ({ slug: a.slug, category: a.category, title: a.title, description: a.description });

// Keyword search over one language of one region's KB. Every word must appear; title hits count more.
export function searchKb(q, lang, region = 'SA') {
  const reg = normRegion(region);
  const terms = String(q).toLowerCase().split(/\s+/).filter(Boolean);
  if (!terms.length) return [];
  return articlesFor(reg).ARTICLES.map((source) => {
    const a = inLang(source, lang, reg);
    const raw = articleToText(a);
    const text = raw.toLowerCase();
    const title = a.title.toLowerCase();
    let score = 0;
    for (const term of terms) score += text.split(term).length - 1 + (title.includes(term) ? 10 : 0);
    if (!terms.every((term) => text.includes(term))) score = 0;
    const pos = text.indexOf(terms[0]);
    const snippet = pos >= 0 ? raw.slice(Math.max(0, pos - 60), pos + 140).replace(/\s+/g, ' ') : a.description;
    return { ...meta(a), score, snippet };
  })
    .filter((r) => r.score > 0)
    .sort((x, y) => y.score - x.score);
}

// Looser match for picking related articles: any word of 4 or more letters counts.
function closestArticles(q, lang, region, max = 3) {
  const words = String(q).toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((w) => w.length >= 4);
  return articlesFor(region).ARTICLES.map((source) => {
    const a = inLang(source, lang, region);
    const text = articleToText(a).toLowerCase();
    return { a, score: words.reduce((s, w) => s + (text.includes(w) ? 1 : 0) + (a.title.toLowerCase().includes(w) ? 3 : 0), 0) };
  })
    .filter((x) => x.score > 0)
    .sort((x, y) => y.score - x.score)
    .slice(0, max)
    .map((x) => x.a);
}

// The system prompt of one region, built once per region so it stays the same text and is cached.
const SYSTEM = {};
const systemFor = (region) => (SYSTEM[region] ??= `You help customer support agents in a training simulator find answers in the training knowledge base below. The product is Pay Later in ${inCountry(region)}. All numbers are fictional training values.

RULES
- Answer only from the knowledge base below. If it does not cover the question, say so in one sentence and name the closest article.
- You cannot see any customer, account, order or ticket. Never decide what applies to a particular customer. When the answer depends on the customer's situation, give the conditions from the article and say which CRM tab shows it: Products, an order tab, Events, Personal information, or Details.
- This is part of an assessment, so you explain rules; you do not handle the case. Answer only the question asked: the rule, fee, time frame, condition or procedure name. Never walk through a whole case from start to finish.
- Never write a reply, template, wording or example message for the customer, even when asked. If asked, say in one sentence that you only explain what the articles say, then give the relevant rule.
- Keep it short: at most 90 words. Plain text. Short lines starting with "- " are fine. No headings.
- Answer in the language of the question: English, or Arabic if the question is in Arabic.
- End with one line: "Articles: " followed by the exact titles of the articles you used, separated by "; ".

KNOWLEDGE BASE
${fullKbText(region)}`);

// Exported for tests.
export const kbSystem = (region = 'SA') => systemFor(normRegion(region));

export async function askKb(question, lang, region = 'SA') {
  const reg = normRegion(region);
  const q = String(question ?? '').trim().slice(0, 400);
  const closest = closestArticles(q, lang, reg);
  const mockText =
    (lang === 'ar' ? 'الإجابة الآلية غير متاحة في وضع التجربة. هذه أقرب المقالات:' : 'Answers are not available offline. These are the closest articles:') +
    (closest.length ? '' : lang === 'ar' ? ' لا توجد نتائج.' : ' none found.');
  const raw = await assistTurn({ purpose: 'kb', system: systemFor(reg), user: q, mockText });
  // Sources: the articles the answer names, by English or Arabic title, else the closest by keywords.
  const { ARTICLES_AR } = articlesArFor(reg);
  const named = articlesFor(reg).ARTICLES.filter((a) => raw.includes(a.title) || (ARTICLES_AR[a.slug] && raw.includes(ARTICLES_AR[a.slug].title)));
  const sources = (named.length ? named : closest).map((a) => meta(inLang(a, lang, reg)));
  const answer = raw.replace(/\n*(Articles|المقالات)\s*:.*$/s, '').trim();
  return { answer, sources };
}
