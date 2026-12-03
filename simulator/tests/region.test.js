// region.test.js: Saudi (SA) and General (UAE) candidates each get only their own market.
// Everything a candidate can see or hear is rendered for both regions and checked against the
// region's forbidden words: the Knowledge Hub in both languages, every scenario's account and texts,
// the customer and grading prompts, and the training values.

import { test } from 'node:test';
import assert from 'node:assert/strict';

process.env.AI_PROVIDER = 'mock';

const { REGIONS, REGION_KEYS, normRegion, FORBIDDEN_FOR_GENERAL, FORBIDDEN_FOR_SA } = await import('../content/regions.js');
const { trainingFor, serviceFee, extensionFee, listTrainingValues, TRAINING } = await import('../content/training-config.js');
const { SCENARIOS, scenariosFor, scenarioById, createCustomer, moodText, nudgeLines, MOODS } = await import('../content/scenarios.js');
const { articlesFor, articleToText, fullKbText } = await import('../content/articles.js');
const { articlesArFor } = await import('../content/articles.ar.js');
const { allowedNumbers, numbersIn } = await import('../server/customer.js');

const FORBIDDEN = { SA: FORBIDDEN_FOR_SA, GENERAL: FORBIDDEN_FOR_GENERAL };
const clean = (region, name, text) => {
  for (const re of FORBIDDEN[region]) assert.ok(!re.test(text), `${region} ${name} matches ${re}: ${String(text.match(re)?.[0])} in "…${text.slice(Math.max(0, text.search(re) - 60), text.search(re) + 60)}…"`);
};
const texts = (s, ctx) => [
  typeof s.title === 'function' ? s.title(ctx) : s.title,
  s.brief(ctx), ...s.knows(ctx), ...(s.doesNotKnow ? s.doesNotKnow(ctx) : []), s.proof ? s.proof(ctx) : '', s.goal ? s.goal(ctx) : '',
  ...s.investigate(ctx), ...s.expected(ctx),
].join('\n');

test('anything that is not exactly GENERAL is Saudi, so older data stays Saudi', () => {
  assert.deepEqual(REGION_KEYS, ['SA', 'GENERAL']);
  for (const r of [undefined, null, '', 'sa', 'SA', 'uae', 'egy']) assert.equal(normRegion(r), 'SA');
  for (const r of ['GENERAL', 'general', 'General']) assert.equal(normRegion(r), 'GENERAL');
});

test('General training values follow the UAE: no service fee, AED fees, overdue never extended', () => {
  const g = trainingFor('GENERAL');
  assert.equal(trainingFor('SA'), TRAINING);
  assert.equal(g.market.currency, 'AED');
  assert.deepEqual(serviceFee(1200, g), { fee: 0, vat: 0, total: 0 });
  assert.equal(g.extension.overdueMaxDays, null);
  assert.equal(g.refunds.madaCardLimitDays, null);
  assert.ok(extensionFee(180, g.extension.periods[1], g) > 0);
  // Shared simulator settings stay one object, so a change shows in both regions.
  assert.equal(g.assignment, TRAINING.assignment);
  assert.equal(g.simulator.englishShare, TRAINING.simulator.englishShare);
  for (const region of REGION_KEYS) clean(region, 'training values', JSON.stringify(listTrainingValues(region)));
});

test('the Knowledge Hub of each region, in English and Arabic, names only its own market', () => {
  for (const region of REGION_KEYS) {
    const { ARTICLES } = articlesFor(region);
    const { ARTICLES_AR } = articlesArFor(region);
    assert.equal(ARTICLES.length, articlesFor('SA').ARTICLES.length, `${region}: same articles in both regions`);
    clean(region, 'KB (EN)', ARTICLES.map(articleToText).join('\n'));
    clean(region, 'KB (AR)', ARTICLES.map((a) => articleToText({ ...a, ...ARTICLES_AR[a.slug] })).join('\n'));
    clean(region, 'full KB text', fullKbText(region));
  }
  const ae = fullKbText('GENERAL');
  assert.match(ae, /AED/);
  assert.match(ae, /Emirates ID/);
  assert.match(fullKbText('SA'), /SAR/);
});

test('the Arabic articles match the English structure and numbers in each region', () => {
  const shape = (blocks) =>
    blocks.map((b) => {
      if (b.t === 'acc') return ['acc', shape(b.blocks)];
      if (b.t === 'ul' || b.t === 'ol' || b.t === 'usewhen') return [b.t, b.items.length];
      if (b.t === 'table') return ['table', b.head.length, b.rows.length, b.rows.map((r) => r.length)];
      return [b.t];
    });
  const numbers = (text) => new Set((text.match(/\d+(?:\.\d+)?/g) ?? []).filter((n) => n !== '1'));
  for (const region of REGION_KEYS) {
    const { ARTICLES, CATEGORIES } = articlesFor(region);
    const { ARTICLES_AR, CATEGORIES_AR } = articlesArFor(region);
    assert.equal(Object.keys(ARTICLES_AR).length, ARTICLES.length, region);
    assert.deepEqual(Object.keys(CATEGORIES_AR).sort(), [...new Set(ARTICLES.map((a) => a.category))].sort(), region);
    assert.ok(CATEGORIES.length > 0);
    for (const a of ARTICLES) {
      const ar = ARTICLES_AR[a.slug];
      assert.ok(ar, `${region}: missing Arabic article ${a.slug}`);
      assert.deepEqual(shape(ar.blocks), shape(a.blocks), `${region}: structure differs: ${a.slug}`);
      assert.deepEqual([...numbers(articleToText({ ...a, ...ar }))].sort(), [...numbers(articleToText(a))].sort(), `${region}: numbers differ: ${a.slug}`);
    }
  }
});

test('every scenario builds for each region it serves, with an account and texts of that market only', () => {
  for (const region of REGION_KEYS) {
    const list = scenariosFor(region);
    assert.ok(list.length >= 40, `${region}: only ${list.length} scenarios`);
    const { ARTICLES } = articlesFor(region);
    for (const s of list) {
      for (const lang of ['en', 'ar']) {
        const c = createCustomer({ scenarioId: s.id, lang, region });
        assert.equal(c.scenario.id, s.id);
        assert.equal(c.ctx.region, region);
        assert.equal(c.account.market.region, region);
        assert.equal(c.account.market.currency, REGIONS[region].currency);
        for (const slug of s.kb) assert.ok(ARTICLES.some((a) => a.slug === slug), `${region} ${s.id}: missing article ${slug}`);
        const all = `${texts(c.scenario, c.ctx)}\n${JSON.stringify(c.account)}`;
        assert.ok(!/\bundefined\b|\bNaN\b/.test(all), `${region} ${s.id} ${lang}: undefined or NaN`);
        clean(region, `${s.id} (${lang})`, all);
      }
    }
  }
});

test('General customers have UAE people, phones, IDs and cards; Arabic customers have Arabic names', () => {
  for (let i = 0; i < 40; i++) {
    for (const lang of ['en', 'ar']) {
      const c = createCustomer({ lang, region: 'GENERAL' });
      const cu = c.account.customer;
      assert.match(cu.phone, /^\+9715/);
      assert.equal(cu.nationalId.label, 'Emirates ID');
      assert.match(cu.nationalId.masked, /^784-/);
      assert.equal(cu.nationalId.tahaquq, undefined);
      assert.ok(!cu.paymentMethods.some((p) => /mada/i.test(p.brand)));
      assert.ok(REGIONS.GENERAL.personas.some((p) => p.first === c.persona.first));
      if (lang === 'ar') assert.ok(c.persona.arFirst, `${c.persona.first} cannot write in Arabic`);
    }
  }
});

test('every product article has customers in each region, and the shared scenarios serve both', () => {
  for (const region of REGION_KEYS) {
    const list = scenariosFor(region);
    for (const a of articlesFor(region).ARTICLES.filter((x) => x.category !== 'getting-started')) {
      assert.ok(list.some((s) => s.kb[0] === a.slug), `${region}: no scenario for ${a.slug}`);
    }
  }
  for (const id of [TRAINING.assessment.practiceScenario, ...TRAINING.handover.scenarios]) {
    for (const region of REGION_KEYS) assert.ok(scenarioById(id, region), `${id} must serve ${region}`);
  }
  // A scenario that does not serve a region is never picked for it.
  for (const s of SCENARIOS.filter((x) => x.regions && !x.regions.includes('GENERAL'))) assert.equal(scenarioById(s.id, 'GENERAL'), null);
});

test('customers stay grounded in each region: every number they may say is in their account', () => {
  for (const region of REGION_KEYS) {
    for (const s of scenariosFor(region)) {
      for (const lang of ['en', 'ar']) {
        const c = createCustomer({ scenarioId: s.id, lang, region });
        const sc = c.scenario;
        const text = [sc.brief(c.ctx), ...sc.knows(c.ctx), ...sc.doesNotKnow(c.ctx), sc.proof ? sc.proof(c.ctx) : '', sc.goal(c.ctx)].join('\n');
        const known = allowedNumbers([JSON.stringify(c.account), JSON.stringify(c.ctx)]);
        for (const n of numbersIn(text)) if (n >= 10) assert.ok(known.has(Math.round(n * 100)), `${region} ${s.id}: ${n} is not in the account`);
      }
    }
  }
});

test('General customers speak the Emirati dialect, and Saudi customers keep theirs', () => {
  for (const mood of Object.keys(MOODS)) {
    assert.notEqual(moodText(mood, 'ar', 'GENERAL'), moodText(mood, 'ar', 'SA'));
    assert.equal(moodText(mood, 'en', 'GENERAL'), moodText(mood, 'en', 'SA'));
    for (const g of ['Male', 'Female']) assert.ok(nudgeLines(mood, 'ar', g, 'GENERAL').length > 0, mood);
    clean('GENERAL', `mood ${mood}`, moodText(mood, 'ar', 'GENERAL') + nudgeLines(mood, 'ar', 'Female', 'GENERAL').join(' '));
  }
});

test('the customer, grading and Knowledge Hub prompts of each region name only its own market', async () => {
  const { customerSystem, appView } = await import('../server/customer.js');
  const { staticSystemFor, buildRecord } = await import('../server/grader.js');
  const { kbSystem } = await import('../server/kbassist.js');
  for (const region of REGION_KEYS) {
    clean(region, 'grading prompt', staticSystemFor(region));
    clean(region, 'Knowledge Hub assistant prompt', kbSystem(region));
    for (const s of scenariosFor(region)) {
      for (const lang of ['en', 'ar']) {
        const c = createCustomer({ scenarioId: s.id, lang, region });
        const t = { lang, mood: c.mood, account: c.account, ctx: c.ctx };
        clean(region, `${s.id} customer prompt (${lang})`, customerSystem(t, c.scenario, c.ctx));
        clean(region, `${s.id} app view`, appView(c.account));
        const now = new Date().toISOString();
        const rec = buildRecord({ ticket: { opened_at: now, finished_at: now, stage: 'RE' }, scenario: c.scenario, ctx: c.ctx, account: c.account, conversation: [], activity: [] });
        clean(region, `${s.id} grading record`, typeof rec === 'string' ? rec : JSON.stringify(rec));
      }
    }
  }
  assert.match(staticSystemFor('GENERAL'), /AED/);
  assert.match(kbSystem('GENERAL'), /United Arab Emirates|UAE/);
});

test('a merchant link in an expiry scenario is always older than the region\'s validity, at any hour', () => {
  const real = Date.now;
  try {
    for (const region of REGION_KEYS) {
      const hours = trainingFor(region).product.merchantLinkValidityHours;
      for (let h = 0; h < 24; h++) {
        const at = new Date(2026, 11, 1, h, 30).getTime();
        Date.now = () => at;
        const { account } = createCustomer({ scenarioId: 'overview-merchant-link', lang: 'en', region });
        const link = account.events.filter((e) => e.tag === 'MERCHANT LINK');
        const sent = Date.parse(link.find((e) => !e.failed).ts);
        const opened = Date.parse(link.find((e) => e.failed).ts);
        assert.ok(opened - sent > hours * 3600000, `${region} at ${h}:30: opened ${((opened - sent) / 3600000).toFixed(1)} h after sending`);
      }
    }
  } finally {
    Date.now = real;
  }
});
