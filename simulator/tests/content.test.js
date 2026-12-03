// content.test.js: checks that the fictional account data agrees with itself and with the KB.
// Runs without a server. The app view import loads the database module, so it gets a temp folder.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

const dir = mkdtempSync(path.join(tmpdir(), 'tby-content-test-'));
process.env.TBY_DATA_DIR = dir;
process.env.AI_PROVIDER = 'mock';

const { appView } = await import('../server/customer.js');
const { SCENARIOS, createCustomer, scenariosFor } = await import('../content/scenarios.js');
const { makeKit, MERCHANTS, receiptTotal } = await import('../content/kit.js');
const { ARTICLES } = await import('../content/articles.js');
const { ARTICLES_AR } = await import('../content/articles.ar.js');
const { TRAINING: T } = await import('../content/training-config.js');

after(() => rmSync(dir, { recursive: true, force: true }));

const r2 = (n) => Math.round(n * 100) / 100;
const open = (p) => p.installments.filter((i) => i.status !== 'PAID' && i.status !== 'CANCELLED');
const sum = (list) => r2(list.reduce((s, i) => s + i.amount, 0));

// Every scenario, built in both languages.
// Every scenario of both regions, in both languages.
const built = ['SA', 'GENERAL'].flatMap((region) => scenariosFor(region).flatMap((s) => ['en', 'ar'].map((lang) => ({ s, lang, region, c: createCustomer({ scenarioId: s.id, lang, region }) }))));

test('receipts add up, installments add up to the order total, and Total owed equals the unpaid installments', () => {
  for (const { s, lang, c } of built) {
    const where = `${s.id} (${lang})`;
    let owed = 0;
    for (const p of c.account.purchases) {
      const r = p.receipt;
      assert.equal(r.totalAmount, receiptTotal(r), `${where}: ${p.merchant.name} receipt does not add up`);
      assert.equal(r2(r.orderTotal + r.collectionCharges + r.processingFee + r.shippingFee - r.refundedCard - r.refundedWallet - r.deductedFromPurchase), r.totalAmount, `${where}: ${p.merchant.name} receipt rows`);
      const live = p.installments.filter((i) => i.status !== 'CANCELLED');
      assert.equal(sum(live), r2(r.orderTotal - r.deductedFromPurchase), `${where}: ${p.merchant.name} installments do not add up to the order total`);
      owed += sum(open(p));
    }
    const col = c.account.customer.collections;
    assert.equal(col.principal, r2(owed), `${where}: Principal`);
    assert.equal(col.totalOwed, r2(owed + col.collectionCharge + col.legalFee), `${where}: Total owed`);
    if (owed > 0) assert.ok(col.totalOwed > 0, `${where}: Total owed is 0 while installments are unpaid`);
    assert.ok(col.overdueAmount <= col.totalOwed, `${where}: overdue amount is more than Total owed`);
  }
});

test('the processing fee is part of the receipt total of a new order', () => {
  const k = makeKit('en', 'Female');
  const { purchase } = k.pay4({ merchant: MERCHANTS.sawt, total: 1200, startDaysAgo: 5, paid: 1 });
  assert.ok(purchase.receipt.processingFee > 0);
  assert.equal(purchase.receipt.totalAmount, r2(1200 + purchase.receipt.processingFee));
});

test('the last installment takes the rounding, so the installments add up to any order total', () => {
  const k = makeKit('en', 'Male');
  for (const total of [100.01, 333.33, 999.99, 250]) {
    const { purchase } = k.pay4({ merchant: MERCHANTS.tala, total, startDaysAgo: 5, paid: 1 });
    assert.equal(purchase.installments.length, T.product.payments);
    assert.equal(sum(purchase.installments), total, `installments for ${total}`);
  }
});

test('an active dispute pauses repayments: no UPCOMING installment, no reminder and no charge after it was raised', () => {
  let checked = 0;
  for (const { s, lang, c } of built) {
    const where = `${s.id} (${lang})`;
    const { purchases, events } = c.account;
    for (const p of purchases.filter((x) => x.dispute?.status === 'Active')) {
      checked++;
      assert.ok(!p.installments.some((i) => i.status === 'UPCOMING'), `${where}: unpaid installment not paused`);
      assert.ok(p.installments.some((i) => i.status === 'PAUSED'), `${where}: no paused installment`);
      const raised = events.find((e) => e.tag === 'DISPUTE' && e.purchaseId === p.id && e.status === 'ACTIVE');
      assert.ok(raised, `${where}: no dispute event`);
      assert.ok(!events.some((e) => /payment reminder/.test(e.text) && e.ts > raised.ts), `${where}: payment reminder during the dispute`);
      assert.ok(!events.some((e) => e.purchaseId === p.id && ['REPAYMENT', 'DOWNPAYMENT'].includes(e.tag) && e.ts > raised.ts), `${where}: charge during the dispute`);
      assert.match(appView(c.account), /paused while your reported issue is reviewed/, `${where}: app view does not show the pause`);
      assert.match(appView(c.account), /Reported issue on this order: open, being reviewed/, `${where}: app view does not show the report`);
    }
    // Only an active dispute pauses repayments.
    for (const p of purchases.filter((x) => x.dispute?.status !== 'Active')) {
      assert.ok(!p.installments.some((i) => i.status === 'PAUSED'), `${where}: ${p.merchant.name} is paused without an active dispute`);
    }
  }
  assert.ok(checked > 0, 'no scenario has an active dispute, so nothing was checked');
});

test('a declined dispute is shown before the payment reminder that came after it', () => {
  for (const lang of ['en', 'ar']) {
    const { account } = createCustomer({ scenarioId: 'dispute-declined', lang });
    const declined = account.events.find((e) => e.tag === 'DISPUTE' && e.status === 'DECLINED');
    const reminder = account.events.find((e) => /payment reminder/.test(e.text));
    assert.ok(declined && reminder);
    assert.ok(reminder.ts > declined.ts, 'the reminder must come after repayments resumed');
    assert.ok(account.events.indexOf(reminder) < account.events.indexOf(declined), 'events are newest first');
    assert.match(appView(account), /reported issue on the .* order was declined/);
  }
});

test('an active dispute cannot be built on an overdue installment', () => {
  const k = makeKit('en', 'Female');
  assert.throws(() => k.pay4({ merchant: MERCHANTS.ward, total: 400, startDaysAgo: 34, paid: 1, overdueN: 2, dispute: 'Active' }), /active dispute/);
});

test('the CRM guide has no Ticket tab row, explains the assessment, and puts blocking in Personal information', () => {
  const en = ARTICLES.find((a) => a.slug === 'how-to-use-the-crm');
  const ar = ARTICLES_AR['how-to-use-the-crm'];
  for (const [lang, blocks] of [['en', en.blocks], ['ar', ar.blocks]]) {
    const tabs = blocks.find((b) => b.t === 'table' && b.rows.some((r) => r[0] === 'Products'));
    assert.ok(tabs, `${lang}: tab table missing`);
    assert.ok(!tabs.rows.some((r) => r[0] === 'Ticket'), `${lang}: Ticket row is still there`);
    assert.match(tabs.rows.find((r) => r[0] === 'Personal information')[1], /Account details/, `${lang}: blocking location`);
    const section = blocks.slice(1, 5).flatMap((b) => b.items ?? [b.text]).join('\n');
    assert.ok(!/\d/.test(section), `${lang}: the assessment section should have no digits`);
  }
  assert.equal(en.blocks[1].text, 'How the assessment runs');
  assert.ok(!/block or unblock an account,/.test(JSON.stringify(en.blocks)), 'Helper still lists blocking');
});
