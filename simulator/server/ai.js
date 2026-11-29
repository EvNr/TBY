// ai.js: AI calls with a daily spend cap. Customers use Gemini first and Claude Haiku as the
// fallback. Grading uses Claude Opus at medium effort.
//
// AI_PROVIDER=mock runs offline with canned text. The automated tests use it, so they never spend.

import Anthropic from '@anthropic-ai/sdk';
import { db } from './db.js';

// Keys come only from the environment. The local entry, server/index.js, fills it from .env files.
const anthropicKey = () => process.env.ANTHROPIC_API_KEY || '';
const geminiKeys = () => ['GEMINI_API_KEY', 'GEMINI_API_KEY_2', 'GEMINI_API_KEY_3'].map((name) => process.env[name]).filter(Boolean);

const mockMode = () => process.env.AI_PROVIDER === 'mock';
export const customerProvider = () => (process.env.AI_CUSTOMER_PROVIDER === 'anthropic' ? 'anthropic' : 'gemini');
export const geminiModel = () => process.env.AI_MODEL_GEMINI || 'gemini-flash-latest';
export const customerModel = () => process.env.AI_MODEL_CUSTOMER || 'claude-haiku-5-5';
export const graderModel = () => process.env.AI_MODEL_GRADER || 'claude-opus-5-5';
const graderEffort = () => process.env.AI_GRADER_EFFORT || 'medium';

const DEFAULT_BUDGET = 1;
export function dailyBudget() {
  const raw = process.env.AI_DAILY_BUDGET_USD;
  if (raw === undefined || raw === '') return DEFAULT_BUDGET;
  const n = Number(raw);
  if (Number.isFinite(n) && n >= 0) return n;
  console.warn(`[ai] AI_DAILY_BUDGET_USD is not a valid number, so the default of ${DEFAULT_BUDGET} is used.`);
  return DEFAULT_BUDGET;
}

// US dollars per million tokens. Used for the spend cap and the admin usage page, so it is an estimate.
const PRICES = {
  gemini: { in: 0.3, out: 2.5, cacheRead: 0, cacheWrite: 0 },
  'claude-haiku-5-5': { in: 0.1, out: 0.5, cacheRead: 0.01, cacheWrite: 0.125 },
  'claude-sonnet-5-5': { in: 2, out: 10, cacheRead: 0.2, cacheWrite: 2.5 },
  'claude-opus-5-5': { in: 4, out: 20, cacheRead: 0.2, cacheWrite: 5 },
};
const priceFor = (model) => (model.startsWith('gemini') ? PRICES.gemini : PRICES[model] ?? PRICES['claude-opus-5-5']);

// Expected cost of one call, charged up front and corrected afterwards, so parallel calls see it.
// kb answers a question from the Knowledge Hub, summary writes a handover summary.
const ESTIMATE_USD = { customer: 0.002, grader: 0.25, kb: 0.004, summary: 0.002 };

let client = null;
function getClient() {
  if (!client) {
    const apiKey = anthropicKey();
    if (!apiKey) throw new AiError('The AI service is not set up yet. Please tell your trainer.', 'no_key');
    client = new Anthropic({ apiKey, maxRetries: 2, timeout: 120000 });
  }
  return client;
}

export class AiError extends Error {
  constructor(message, code) {
    super(message);
    this.code = code;
  }
}

const today = () => new Date().toISOString().slice(0, 10);

export async function spendToday() {
  return (await db.get('SELECT COALESCE(SUM(cost_usd),0) AS c FROM ai_usage WHERE day=?', today())).c;
}

// What an admin must fix before real customers and grading can run. Shown on the admin dashboard.
export function aiSetupWarnings() {
  if (mockMode()) {
    return ['AI_PROVIDER is set to mock, so customers and grading are offline and fake. Remove AI_PROVIDER from the environment variables (on Vercel: Settings, Environment Variables), then redeploy.'];
  }
  const out = [];
  if (!anthropicKey()) out.push('ANTHROPIC_API_KEY is not set, so tickets cannot be graded. Add it to the environment variables, then redeploy.');
  if (!anthropicKey() && !geminiKeys().length) out.push('No AI key is set, so customers cannot reply. Add GEMINI_API_KEY or ANTHROPIC_API_KEY.');
  return out;
}

export async function usageReport() {
  return {
    warnings: aiSetupWarnings(),
    provider: mockMode() ? 'mock' : `customers: ${customerProvider()}`,
    budget: dailyBudget(),
    spentToday: await spendToday(),
    customerModel: customerProvider() === 'gemini' ? `${geminiModel()}, then ${customerModel()}` : customerModel(),
    graderModel: `${graderModel()} (${graderEffort()} effort)`,
    rows: await db.all('SELECT * FROM ai_usage ORDER BY day DESC, cost_usd DESC LIMIT 60'),
  };
}

async function addUsage(model, purpose, calls, input, output, cost) {
  await db.run(
    `INSERT INTO ai_usage (day, model, purpose, calls, input_tokens, output_tokens, cost_usd) VALUES (?,?,?,?,?,?,?)
     ON CONFLICT(day, model, purpose) DO UPDATE SET calls=ai_usage.calls+excluded.calls, input_tokens=ai_usage.input_tokens+excluded.input_tokens,
     output_tokens=ai_usage.output_tokens+excluded.output_tokens, cost_usd=ai_usage.cost_usd+excluded.cost_usd`,
    today(),
    model,
    purpose,
    calls,
    input,
    output,
    cost,
  );
}

// Charge the estimate before calling, so the cap holds across server instances.
async function reserveBudget(model, purpose) {
  const estimate = ESTIMATE_USD[purpose];
  if ((await spendToday()) + estimate > dailyBudget()) {
    throw new AiError('The daily AI budget has been reached. Please ask your trainer.', 'budget');
  }
  await addUsage(model, purpose, 1, 0, 0, estimate);
  return estimate;
}

// Replace the estimate with the real cost. reservedModel is where the estimate was charged.
async function settle(reservedModel, servedModel, purpose, estimate, usage) {
  const p = priceFor(servedModel);
  const input = usage?.input_tokens ?? 0;
  const output = usage?.output_tokens ?? 0;
  const read = usage?.cache_read_input_tokens ?? 0;
  const write = usage?.cache_creation_input_tokens ?? 0;
  const cost = (input * p.in + output * p.out + read * p.cacheRead + write * p.cacheWrite) / 1e6;
  await addUsage(reservedModel, purpose, 0, 0, 0, -estimate);
  await addUsage(servedModel, purpose, reservedModel === servedModel ? 0 : 1, input + read + write, output, cost);
}

function translateError(err) {
  if (err instanceof AiError) return err;
  if (err instanceof Anthropic.AuthenticationError) return new AiError('The AI service is not set up correctly. Please tell your trainer.', 'auth');
  if (err instanceof Anthropic.RateLimitError) return new AiError('The AI service is busy. Please try again in a moment.', 'rate');
  if (err instanceof Anthropic.NotFoundError) return new AiError('The AI service is not set up correctly. Please tell your trainer.', 'model');
  if (err instanceof Anthropic.BadRequestError) return new AiError('The AI request could not be completed. Please try again.', 'bad_request');
  if (err instanceof Anthropic.APIConnectionError) return new AiError('Could not reach the AI service. Please try again.', 'network');
  if (err instanceof Anthropic.APIError) return new AiError('The AI service had a problem. Please try again.', 'api');
  return new AiError('The AI request failed. Please try again.', 'unknown');
}

function logFailure(what, err) {
  // Status, type and request id only. Never the request, which holds prompts, or any header.
  console.error(`[ai] ${what} failed:`, err?.status ?? '', err?.name ?? '', err?.requestID ?? '', err instanceof Anthropic.BadRequestError ? err.message : '');
}

const textOf = (response) =>
  response.content
    .filter((b) => b.type === 'text')
    .map((b) => b.text)
    .join('\n')
    .trim();

// A fallback block marks where one model gave way to another, so only what follows it is the answer.
function finalText(response) {
  const lastFallback = response.content.map((b) => b.type).lastIndexOf('fallback');
  return textOf({ content: response.content.slice(lastFallback + 1) });
}

// One customer turn on Gemini. Tries each key, because a key can be rate limited or disabled.
async function geminiTurn({ system, messages, purpose = 'customer' }) {
  const model = geminiModel();
  const estimate = await reserveBudget(model, purpose);
  const body = JSON.stringify({
    system_instruction: { parts: [{ text: system }] },
    contents: messages.map((m) => ({ role: m.role === 'assistant' ? 'model' : 'user', parts: [{ text: m.content }] })),
    // Some Gemini models count thinking in this limit, so leave room for a short reply after it.
    generationConfig: { maxOutputTokens: 1024 },
  });
  let lastStatus = 'no key';
  for (const key of geminiKeys()) {
    let res;
    try {
      res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
        body,
        signal: AbortSignal.timeout(purpose === 'customer' ? 10000 : 15000),
      });
    } catch (err) {
      lastStatus = err?.name ?? 'network';
      continue;
    }
    lastStatus = res.status;
    if (!res.ok) continue;
    const data = await res.json();
    const text = (data.candidates?.[0]?.content?.parts ?? []).map((p) => p.text ?? '').join('').trim();
    if (!text) {
      lastStatus = `empty, ${data.candidates?.[0]?.finishReason ?? data.promptFeedback?.blockReason ?? 'unknown'}`;
      continue;
    }
    const u = data.usageMetadata ?? {};
    await settle(model, model, purpose, estimate, { input_tokens: u.promptTokenCount ?? 0, output_tokens: (u.candidatesTokenCount ?? 0) + (u.thoughtsTokenCount ?? 0) });
    return text;
  }
  await addUsage(model, purpose, 0, 0, 0, -estimate);
  console.error('[ai] Gemini failed on every key. Last result:', lastStatus);
  throw new AiError('The AI service is not available right now.', 'gemini');
}

async function claudeCustomerTurn({ system, messages, mockText }) {
  const model = customerModel();
  const estimate = await reserveBudget(model, 'customer');
  try {
    const response = await getClient().messages.create({
      model,
      max_tokens: 500,
      system,
      messages,
      // Short chat replies do not need thinking. Haiku accepts disabled at this effort.
      ...(model.includes('haiku') ? { thinking: { type: 'disabled' } } : {}),
      output_config: { effort: 'low' },
    }, { timeout: 12000, maxRetries: 1 });
    await settle(model, response.model ?? model, 'customer', estimate, response.usage);
    if (response.stop_reason === 'refusal') throw new AiError('The customer could not reply.', 'refusal');
    const text = textOf(response);
    if (!text) throw new AiError('The customer could not reply.', 'empty');
    return text;
  } catch (err) {
    // A refused or empty reply was already priced by settle, so nothing to refund.
    if (err instanceof AiError) throw err;
    logFailure('customer call', err);
    // A timed-out call may still be billed, so its estimate stays on the books.
    if (!(err instanceof Anthropic.APIConnectionTimeoutError)) await addUsage(model, 'customer', 0, 0, 0, -estimate);
    throw translateError(err);
  }
}

// One customer turn. messages uses user = agent, assistant = customer.
export async function customerTurn({ system, messages, mockText }) {
  if (mockMode()) return mockText ?? 'okay, thanks';
  const hasGemini = geminiKeys().length > 0;
  const hasClaude = Boolean(anthropicKey());
  if (!hasGemini && !hasClaude) throw new AiError('The AI service is not set up yet. Please tell your trainer.', 'no_key');
  const order = customerProvider() === 'gemini' ? ['gemini', 'claude'] : ['claude', 'gemini'];
  let lastError;
  for (const provider of order) {
    if (provider === 'gemini' && !hasGemini) continue;
    if (provider === 'claude' && !hasClaude) continue;
    try {
      return provider === 'gemini' ? await geminiTurn({ system, messages }) : await claudeCustomerTurn({ system, messages, mockText });
    } catch (err) {
      if (err instanceof AiError && err.code === 'budget') throw err;
      lastError = err;
    }
  }
  throw lastError instanceof AiError ? lastError : translateError(lastError);
}

// A short helper answer for staff: a Knowledge Hub answer or a handover summary. Claude Haiku first,
// with the large, unchanging system prompt cached, then Gemini. purpose is 'kb' or 'summary'.
export async function assistTurn({ purpose, system, user, mockText }) {
  if (mockMode()) return mockText;
  const hasClaude = Boolean(anthropicKey());
  if (!hasClaude && !geminiKeys().length) throw new AiError('The AI service is not set up yet. Please tell your trainer.', 'no_key');
  if (hasClaude) {
    const model = customerModel();
    const estimate = await reserveBudget(model, purpose);
    try {
      const response = await getClient().messages.create({
        model,
        max_tokens: 1200,
        system: [{ type: 'text', text: system, cache_control: { type: 'ephemeral' } }],
        messages: [{ role: 'user', content: user }],
        ...(model.includes('haiku') ? { thinking: { type: 'disabled' } } : {}),
        output_config: { effort: 'low' },
      }, { timeout: 30000, maxRetries: 1 });
      await settle(model, response.model ?? model, purpose, estimate, response.usage);
      const text = response.stop_reason === 'refusal' ? '' : textOf(response);
      if (text) return text;
    } catch (err) {
      logFailure(`${purpose} call`, err);
      if (!(err instanceof Anthropic.APIConnectionTimeoutError)) await addUsage(model, purpose, 0, 0, 0, -estimate);
      if (err instanceof AiError && err.code === 'budget') throw err;
      if (!geminiKeys().length) throw translateError(err);
    }
  }
  if (!geminiKeys().length) throw new AiError('No answer this time. Try asking another way.', 'empty');
  return geminiTurn({ system, messages: [{ role: 'user', content: user }], purpose });
}

// The JSON object in a model reply: the whole reply, a ```json fenced block, or the text from the
// first "{" to the last "}". Throws SyntaxError when there is none.
export function parseJsonReply(text) {
  const raw = String(text ?? '').trim();
  const fenced = raw.match(/```(?:json)?\s*([\s\S]*?)\s*```/);
  const candidates = [raw, fenced?.[1], raw.slice(raw.indexOf('{'), raw.lastIndexOf('}') + 1)].filter((c) => c && c.trim().startsWith('{'));
  for (const c of candidates) {
    try {
      const v = JSON.parse(c);
      if (v && typeof v === 'object' && !Array.isArray(v)) return v;
    } catch {
      /* try the next candidate */
    }
  }
  throw new SyntaxError('No JSON object in the reply.');
}

// One evaluation. Returns the JSON object the schema describes. The schema is in the grader's system
// prompt and the result is checked in grader.js, because the API's strict JSON format option was
// rejected with this request (400), so it is not sent.
export async function gradeTurn({ staticSystem, user, mock }) {
  if (mockMode()) return mock;
  const model = graderModel();
  const estimate = await reserveBudget(model, 'grader');
  try {
    const stream = getClient().beta.messages.stream({
      model,
      max_tokens: 16000,
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      system: [{ type: 'text', text: staticSystem, cache_control: { type: 'ephemeral' } }],
      messages: [{ role: 'user', content: user }],
      output_config: { effort: graderEffort() },
    });
    const response = await stream.finalMessage();
    // Price what actually served the request, which can be a fallback model.
    await settle(model, response.model ?? model, 'grader', estimate, response.usage);
    if (response.stop_reason === 'refusal') throw new AiError('The grader declined this conversation. Please tell your trainer.', 'refusal');
    if (response.stop_reason === 'max_tokens') throw new AiError('The evaluation was cut off. Please retry.', 'truncated');
    const text = finalText(response);
    try {
      return parseJsonReply(text);
    } catch {
      const bad = new AiError('The evaluation could not be read. Please retry.', 'parse');
      bad.rawText = text.slice(0, 20000);
      throw bad;
    }
  } catch (err) {
    if (err instanceof AiError) throw err;
    logFailure('grader call', err);
    if (!(err instanceof Anthropic.APIConnectionTimeoutError)) await addUsage(model, 'grader', 0, 0, 0, -estimate);
    throw translateError(err);
  }
}
