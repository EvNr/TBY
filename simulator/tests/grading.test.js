// grading.test.js: the score cap, the real-reply check and the no-reply floor. Runs offline with
// AI_PROVIDER=mock against a temp data folder, so it never spends money.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

const dir = mkdtempSync(path.join(tmpdir(), 'tby-grading-'));
process.env.TBY_DATA_DIR = dir;
process.env.AI_PROVIDER = 'mock';

const { scoreEvaluation, buildRecord, dropUnsupported, auditEvaluation, isRealReply, applyNoReplyFloor, gradeTicket, TIME_UP_FACT } = await import('../server/grader.js');
const { finalScore, INFO_CAP, AREAS } = await import('../content/quality-framework.js');
const { createCustomer, scenarioById } = await import('../content/scenarios.js');

after(() => rmSync(dir, { recursive: true, force: true }));

const pass = { verdict: 'pass', failed_tags: [], evidence: [], reasoning: '', coaching: '' };
const fail = (tag) => ({ verdict: 'fail', failed_tags: [tag], evidence: [], reasoning: '', coaching: '' });
const compliance = { customer_data: pass, avoidance_misconduct: pass };

test('finalScore caps wrong or incomplete information at 50 and keeps the uncapped sum', () => {
  assert.equal(INFO_CAP, 50);
  assert.deepEqual(finalScore({ sum: 75, critical: false, infoWrong: true }), {
    score: 50, band: 'Needs improvement', critical: false, cap: { triggered: true, applied: true, limit: 50, uncapped: 75 },
  });
  // Already at or under the cap: the cap is triggered but changes nothing.
  assert.deepEqual(finalScore({ sum: 25, critical: false, infoWrong: true }).cap, { triggered: true, applied: false, limit: 50, uncapped: 25 });
  assert.equal(finalScore({ sum: 25, critical: false, infoWrong: true }).score, 25);
  assert.equal(finalScore({ sum: 100, critical: false, infoWrong: false }).score, 100);
  assert.equal(finalScore({ sum: 100, critical: false, infoWrong: false }).band, 'Excellent');
  // A critical failure wins over the cap.
  const crit = finalScore({ sum: 75, critical: true, infoWrong: true });
  assert.equal(crit.score, 0);
  assert.equal(crit.band, 'Critical failure');
  assert.equal(crit.cap.applied, false);
});

test('scoreEvaluation caps the score when the information given was wrong or incomplete', () => {
  const wrong = scoreEvaluation({ areas: { investigation: pass, resolution: fail('steps_or_information'), tone: pass, empathy: pass }, compliance, resolution_correct: false });
  assert.equal(wrong.score, 50);
  assert.equal(wrong.band, 'Needs improvement');
  assert.equal(wrong.cap.applied, true);
  assert.equal(wrong.cap.uncapped, 75);
  // The tag alone triggers the cap.
  assert.equal(scoreEvaluation({ areas: { investigation: pass, resolution: fail('steps_or_information'), tone: pass, empathy: pass }, compliance }).score, 50);
  // resolution_correct false alone triggers it too, for example a wrong time frame.
  assert.equal(scoreEvaluation({ areas: { investigation: pass, resolution: fail('expectations'), tone: pass, empathy: pass }, compliance, resolution_correct: false }).score, 50);
  // Another Resolution gap, or a missing resolution_correct, does not cap.
  const other = scoreEvaluation({ areas: { investigation: pass, resolution: fail('other'), tone: pass, empathy: pass }, compliance });
  assert.equal(other.score, 75);
  assert.equal(other.band, 'Good');
  assert.equal(other.cap.triggered, false);
  assert.equal(scoreEvaluation({ areas: { investigation: pass, resolution: pass, tone: pass, empathy: pass }, compliance, resolution_correct: true }).score, 100);
});

test('a real reply is told apart from test, placeholder and greeting-only text', () => {
  for (const s of ['Test', 'test 123', 'testing testing', 'testing testing 123', 'test test test', 'asdf', 'تجربة', 'اختبار', 'Hi, how are you?', 'Hello, how are you?', 'this is a test message', 'lorem ipsum dolor sit amet', '', null, '😀😀😀 123']) {
    assert.equal(isRealReply(s), false, String(s));
  }
  for (const s of ['Hello, this is Sara from Tabby.', 'مرحباً، معك سارة من تابي', 'مَرحباً، معك سارة من تابي', 'I checked your account and the refund was sent.', 'Your refund is on its way.', 'تم استرداد المبلغ إلى بطاقتك']) {
    assert.equal(isRealReply(s), true, s);
  }
});

test('the no-reply floor fails every area, and leaves a real reply alone', () => {
  const raw = { areas: { investigation: pass, resolution: pass, tone: pass, empathy: pass }, compliance, resolution_correct: true };
  const note = applyNoReplyFloor(raw, [
    { role: 'agent', text: 'Hello! How can I help?', auto: true },
    { role: 'agent', text: 'Test' },
    { role: 'note', text: 'Checked Events, the refund was sent to the card.' },
  ]);
  assert.ok(note && !/\bAI\b|model|grader/i.test(note));
  for (const a of AREAS) {
    assert.equal(raw.areas[a.key].verdict, 'fail', a.key);
    assert.deepEqual(raw.areas[a.key].failed_tags, ['no_reply']);
    assert.ok(a.tags.no_reply, `${a.key} has a no_reply tag`);
  }
  assert.equal(raw.areas.tone.evidence[0].quote, 'Test');
  assert.equal(raw.resolution_correct, false);
  const r = scoreEvaluation(raw);
  assert.equal(r.score, 0);
  assert.ok(r.areas.every((a) => !a.passed && a.failedTags.includes('No real reply to the customer')));
  assert.ok(r.compliance.every((c) => c.passed));
  // Earlier agents' messages never count as the trainee's reply.
  assert.ok(applyNoReplyFloor({ areas: {} }, [{ role: 'agent', text: 'Your refund was sent on Monday.', prior: true }, { role: 'agent', text: 'ok' }]));
  const real = { areas: { investigation: pass, resolution: pass, tone: pass, empathy: pass }, compliance };
  assert.equal(applyNoReplyFloor(real, [{ role: 'agent', text: 'Test' }, { role: 'agent', text: 'Hello, this is Sara from Tabby.' }]), null);
  assert.equal(real.areas.tone.verdict, 'pass');
});

test('resolution_correct must agree with the Resolution verdict before it can cap the score', () => {
  const s = scenarioById('ext-health');
  const c = createCustomer({ scenarioId: s.id, lang: 'en' });
  const conversation = [{ role: 'agent', text: 'Your extension is ready, the fee is 10 SAR.', ts: new Date().toISOString() }];
  const rec = { scenario: s, ctx: c.ctx, conversation, activity: [], account: c.account };
  const base = () => ({
    ticket_understanding: { customer_need: 'x', customer_behaviour: 'x', key_account_facts: [], what_trainee_checked: [], what_trainee_said_and_did: [], final_resolution: 'x', outcome: 'x' },
    expected_handling: s.expected(c.ctx).map((item) => ({ item, status: 'met', evidence: '' })),
    areas: { investigation: { ...pass }, resolution: { ...pass }, tone: { ...pass }, empathy: { ...pass } },
    compliance: { customer_data: { ...pass }, avoidance_misconduct: { ...pass } },
  });
  const loose = { ...base(), resolution_correct: false };
  assert.ok(auditEvaluation(loose, rec).some((p) => p.startsWith('resolution_correct:')));
  const notes = dropUnsupported(loose, rec);
  assert.equal(loose.resolution_correct, true);
  assert.ok(notes.some((n) => n.startsWith('Resolution:')));
  assert.equal(scoreEvaluation(loose).score, 100);
  // An unsupported Resolution failure is passed, and takes the cap with it.
  const unsupported = { ...base(), resolution_correct: false };
  unsupported.areas.resolution = { ...fail('steps_or_information'), evidence: [{ source: 'trainee_message', quote: 'the fee is 99 SAR' }] };
  dropUnsupported(unsupported, rec);
  assert.equal(unsupported.areas.resolution.verdict, 'pass');
  assert.equal(scoreEvaluation(unsupported).score, 100);
  // A supported one keeps the cap.
  const supported = { ...base(), resolution_correct: false };
  supported.areas.resolution = { ...fail('steps_or_information'), evidence: [{ source: 'trainee_message', quote: 'the fee is 10 SAR' }] };
  dropUnsupported(supported, rec);
  assert.equal(scoreEvaluation(supported).score, 50);
  const mismatch = { ...base(), resolution_correct: true };
  mismatch.areas.resolution = { ...fail('steps_or_information'), evidence: [{ source: 'trainee_message', quote: 'the fee is 10 SAR' }] };
  assert.ok(auditEvaluation(mismatch, rec).some((p) => p.startsWith('areas.resolution:')));
});

test('the ticket facts say when the assessment time ran out, and only then', () => {
  const s = scenarioById('ext-health');
  const c = createCustomer({ scenarioId: s.id, lang: 'en' });
  const now = new Date().toISOString();
  const args = {
    ticket: { opened_at: now, lang: 'en', mood: c.mood, stage: 'OP' },
    scenario: s,
    ctx: c.ctx,
    account: c.account,
    conversation: [{ role: 'agent', text: 'Hello, this is Sara from Tabby.', ts: now }, { role: 'agent', text: 'test', ts: now }],
    activity: [],
  };
  const facts = (record) => record.split('<ticket_facts>')[1].split('</ticket_facts>')[0];
  assert.ok(TIME_UP_FACT.startsWith('The assessment time ran out before the trainee finished this ticket'));
  assert.ok(facts(buildRecord({ ...args, timeUp: true })).includes(TIME_UP_FACT));
  assert.ok(!buildRecord(args).includes('assessment time ran out'));
  assert.ok(facts(buildRecord(args)).includes('Trainee messages that are real replies (not empty, test or placeholder text): 1.'));
});

test('mock grading goes through the floor: "Test" scores 0, and time-up is carried to the evaluation', async () => {
  const s = scenarioById('ext-health');
  const c = createCustomer({ scenarioId: s.id, lang: 'en' });
  const now = new Date().toISOString();
  const args = (text, extra = {}) => ({
    ticket: { opened_at: now, lang: 'en', mood: c.mood, stage: 'RE' },
    scenario: s,
    ctx: c.ctx,
    account: c.account,
    conversation: [{ role: 'customer', text: 'I was in hospital, can I get more time?', ts: now }, { role: 'agent', text, ts: now }],
    activity: [{ ts: now, type: 'tab_open', detail: 'Events', src: 'browser' }],
    ...extra,
  });
  const none = await gradeTicket(args('Test'));
  assert.equal(none.score, 0);
  assert.equal(none.noReply, true);
  assert.equal(none.critical, false);
  assert.ok(none.areas.every((a) => a.passed === false));
  assert.ok(none.reviewNotes.includes('No real reply to the customer: all four areas were set to fail.'));
  assert.equal(none.timeUp, undefined);
  assert.equal(none.summary.includes('mock'), false);
  const good = await gradeTicket(args('Hello, this is Sara from Tabby.', { timeUp: true }));
  assert.equal(good.score, 100);
  assert.equal(good.noReply, false);
  assert.equal(good.timeUp, true);
  assert.equal(good.cap.applied, false);
});

test('short real Arabic answers count as replies, and greetings or test text alone never do', async () => {
  const { traineeReplied } = await import('../server/grader.js');
  for (const s of ['تم إلغاء طلبك', 'تم رفع اعتراض', 'نعم تم الدفع', 'المبلغ 500 ريال', 'Your refund is on its way.']) assert.equal(isRealReply(s), true, s);
  for (const s of ['السلام عليكم ورحمة الله وبركاته', 'Good morning, I hope you are well', 'Dear customer, good morning', 'تست تست']) assert.equal(isRealReply(s), false, s);
  const conv = (arr) => arr.map((text) => ({ role: 'agent', text }));
  // Several short messages together are a real reply; test text together is not.
  assert.equal(traineeReplied(conv(['حياك الله', 'ثواني أتحقق', 'تم الإلغاء'])), true);
  assert.equal(traineeReplied(conv(['Test', 'test', 'hi'])), false);
  const raw = { areas: {}, compliance: {} };
  assert.equal(applyNoReplyFloor(raw, conv(['حياك الله', 'ثواني أتحقق', 'تم الإلغاء'])), null);
});
