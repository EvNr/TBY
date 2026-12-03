// kit.js: fictional merchants, personas and the account builder every scenario uses.
//
// Every person, merchant, phone, email, ID and amount here is made up. The account follows the
// candidate's region (content/regions.js): currency, phone, ID, cards and people.

import { randomBytes, randomInt } from 'node:crypto';
import { serviceFee, trainingFor } from './training-config.js';
import { REGIONS, normRegion } from './regions.js';

export const DAY = 86400000;
export const pick = (arr) => arr[randomInt(arr.length)];
export const money = (n) => Number(n).toFixed(2);
export const hex = (n) => randomBytes(Math.ceil(n / 2)).toString('hex').slice(0, n);
export const round2 = (n) => Math.round(n * 100) / 100;
// Receipt total = order + charges + processing fee (with VAT, charged with payment 1) + shipping, minus refunds and amounts deducted from the purchase.
// Matches the rows the order tab shows, so the receipt always adds up.
export const receiptTotal = (r) => round2(r.orderTotal + r.collectionCharges + r.processingFee + r.shippingFee - r.refundedCard - r.refundedWallet - r.deductedFromPurchase);

// The region values a scenario needs while it builds or writes its texts. Texts run again later
// with the stored ctx, so they call rx(c) and get the ticket's own region (old tickets: Saudi).
// cur(12) is "12.00 AED"; curAr(12) is "12.00 درهم".
export function rx(c) {
  const region = normRegion(c?.region);
  const R = REGIONS[region];
  return {
    region,
    R,
    T: trainingFor(region),
    cur: (n) => `${money(n)} ${R.currency}`,
    curAr: (n) => `${money(n)} ${R.currencyAr}`,
  };
}

export const MERCHANTS = {
  najma: { name: 'Najma Fashion', initial: 'N', disputable: true, blacklisted: false },
  sawt: { name: 'Sawt Electronics', initial: 'S', disputable: true, blacklisted: false },
  ward: { name: 'Dar Ward Perfumes', initial: 'D', disputable: true, blacklisted: false },
  qamar: { name: 'Qamar Optics', initial: 'Q', disputable: true, blacklisted: false },
  rimal: { name: 'Rimal Sports', initial: 'R', disputable: true, blacklisted: false },
  tala: { name: 'Tala Kids', initial: 'T', disputable: true, blacklisted: false },
  bustan: { name: 'Bustan Gifts', initial: 'B', disputable: true, blacklisted: false },
  lamsa: { name: 'Lamsa Home', initial: 'L', disputable: true, blacklisted: true },
};

// The people of each region live in content/regions.js. arFirst and arLast are how an
// Arabic-speaking customer would write the name, so a draft where the customer introduces themselves
// in Arabic is caught too (see ownNames in server/customer.js). PERSONAS: every person of every
// region, for that check.
export const personasFor = (region) => REGIONS[normRegion(region)].personas;
export const PERSONAS = Object.values(REGIONS).flatMap((r) => r.personas);

export function makeKit(lang, gender, region = 'SA') {
  const { region: reg, R, T, cur, curAr } = rx({ region });
  const now = Date.now();
  const iso = (daysAgo, hour = 13, min = 20) => {
    const d = new Date(now - daysAgo * DAY);
    if (daysAgo !== 0) d.setHours(hour, min, 0, 0);
    return d.toISOString();
  };
  const seq = { e: 0 };

  const ev = (daysAgo, tag, category, text, opts = {}) => ({
    id: `ev${++seq.e}`,
    ts: opts.hoursAgo !== undefined ? new Date(now - opts.hoursAgo * 3600000).toISOString() : iso(daysAgo, opts.hour, opts.min),
    tag,
    category,
    text,
    amount: opts.amount ?? null,
    status: opts.status ?? null,
    failed: Boolean(opts.failed),
    purchaseId: opts.purchaseId ?? null,
    details: opts.details ?? [],
  });

  // Build a Pay in 4 purchase with a monthly schedule and matching payment events.
  function pay4({ merchant, total, startDaysAgo, paid = 1, overdueN = null, status, merchantStatus = 'Captured', historicalOverdue = 0, card = R.cards.primary.last4, shipping = 0, allowEarly = false, dispute = null }) {
    // The KB pre-check for a dispute says the customer is not overdue.
    if (dispute === 'Active' && overdueN) throw new Error(`${merchant.name}: an active dispute cannot have an overdue installment`);
    const id = `${hex(8)}-${hex(4)}-${hex(12)}`;
    const each = Math.round((total / T.product.payments) * 100) / 100;
    const fee = serviceFee(total, T);
    const installments = [];
    const events = [];
    for (let n = 1; n <= T.product.payments; n++) {
      const dueDaysAgo = startDaysAgo - (n - 1) * 30;
      let st = 'UPCOMING';
      if (n <= paid) st = 'PAID';
      else if (overdueN === n) st = 'OVERDUE';
      // The KB: raising a dispute pauses repayments on the order until it is reviewed.
      else if (dispute === 'Active') st = 'PAUSED';
      // The last installment takes the rounding, so the installments always add up to the order total.
      const amt = n === T.product.payments ? round2(total - each * (T.product.payments - 1)) : each;
      installments.push({ n, due: iso(dueDaysAgo), amount: amt, status: st, extended: false });
      if (n <= paid) {
        // A scheduled payment cannot have happened after today, unless the scenario says it was early.
        if (dueDaysAgo < 0 && !allowEarly) throw new Error(`${merchant.name}: installment ${n} is paid but due in the future`);
        events.push(
          ev(Math.max(dueDaysAgo, 1), n === 1 ? 'DOWNPAYMENT' : 'REPAYMENT', 'transactions', `${merchant.name} payment ${n} of ${T.product.payments}`, {
            amount: amt,
            status: 'PAID',
            purchaseId: id,
            details: [
              ['Initiator', n === 1 ? 'Customer' : 'System'],
              ['Card', `•••• ${card}`],
              ['RRN', `${randomInt(100000000000, 999999999999)}`],
              // Only where the market charges a service fee.
              ...(n === 1 && fee.total > 0 ? [['Service fee with VAT, charged with this payment', cur(fee.total)]] : []),
            ],
          }),
        );
      }
    }
    const due = installments.filter((i) => i.status === 'OVERDUE').reduce((s, i) => s + i.amount, 0);
    const purchase = {
      id,
      shortId: id.slice(-10),
      orderNumber: `${randomInt(100000000, 999999999)}`,
      merchant,
      planName: T.product.planName,
      status: status ?? (paid >= T.product.payments ? 'PAID' : overdueN ? 'OVERDUE' : 'ACTIVE'),
      merchantStatus,
      date: iso(startDaysAgo),
      amountDue: due,
      currentOverdue: overdueN ? Math.max(0, startDaysAgo - (overdueN - 1) * 30) : 0,
      historicalOverdue,
      installments,
      receipt: {
        orderTotal: total,
        collectionCharges: 0,
        processingFee: fee.total,
        shippingFee: shipping,
        refundedCard: 0,
        refundedWallet: 0,
        deductedFromPurchase: 0,
        // The same sum as receiptTotal() for a new order: the fee and shipping are part of the total.
        totalAmount: round2(total + fee.total + shipping),
      },
      tags: [],
      dispute: dispute ? { status: dispute } : null,
    };
    return { purchase, events };
  }

  function account(persona, { patch = {}, purchases = [], events = [], previous = [], newCustomer = false } = {}) {
    const name = `${persona.first} ${persona.middle} ${persona.last}`.toUpperCase();
    const email = `${persona.first}.${persona.last}.sim@example.com`.toLowerCase();
    const tail = `${randomInt(1000, 9999)}`;
    // Notifications follow the account, so a new customer gets no reminder and no purchase code, and
    // installments PAUSED by an active dispute get no payment reminder.
    const notif = [ev(0, 'NOTIFICATIONS', 'notifications', 'push Notification chat customer new message', { hoursAgo: 0.1, status: 'DELIVERED' })];
    if (purchases.some((p) => p.installments.some((i) => i.status === 'UPCOMING' || i.status === 'OVERDUE'))) {
      notif.push(ev(3, 'NOTIFICATIONS', 'notifications', 'push Notification payment reminder', { status: 'DELIVERED' }));
    }
    for (const p of purchases) {
      const age = Math.round((now - Date.parse(p.date)) / DAY);
      if (age <= 30) notif.push(ev(age, 'NOTIFICATIONS', 'notifications', 'sms Notification otp customer purchase', { status: 'DELIVERED', hour: 13, min: 15 }));
    }
    for (const e of events) {
      if (e.tag === 'REJECTION') notif.push(ev(0, 'NOTIFICATIONS', 'notifications', 'sms Notification otp customer purchase', { status: 'DELIVERED', hoursAgo: (now - Date.parse(e.ts)) / 3600000 + 0.05 }));
    }
    const created = newCustomer ? 0 : 432;
    const identity = [
      ev(Math.max(created - 2, 0), 'CONSENT HISTORY', 'personal', 'Updated decision: "Privacy policy" is "accepted"', newCustomer ? { hoursAgo: 0.3 } : {}),
      ev(created, 'IDENTITY DATA CHANGED', 'personal', 'Identity created', newCustomer ? { hoursAgo: 0.5 } : {}),
    ];
    const base = {
      id: `${hex(8)}-${hex(4)}-${hex(12)}`,
      name,
      email,
      phone: `${R.phonePrefix}${tail}`,
      country: R.country,
      nationality: persona.nat ?? R.iso3,
      language: lang === 'ar' ? 'Arabic' : 'English',
      languageCode: lang === 'ar' ? 'ara' : 'eng',
      password: 'Enabled',
      emailVerifiedAt: iso(430),
      // The customer's ID: a National ID or Iqama in Saudi Arabia, an Emirates ID in the UAE. The
      // phone-to-ID check (Tahaquq) exists only where the region has one.
      nationalId: {
        label: R.idShort,
        masked: R.idMask(randomInt(100, 999)),
        expires: iso(-700),
        gender: persona.g,
        dob: iso(10500),
        ...(R.phoneIdCheck ? { tahaquq: 'SUCCESS' } : {}),
      },
      registeredAt: iso(432),
      restrictions: [],
      collections: { currentOverdue: 0, historicalOverdue: 0, lastCall: '—', overdueAmount: 0, collectionCharge: 0, legalFee: 0, principal: 0, totalOwed: 0 },
      paymentMethods: [
        { ...R.cards.primary, isDefault: true },
        { ...R.cards.secondary, isDefault: false },
      ],
      wallet: { balance: 0, pending: 0 },
    };
    const collections = { ...base.collections, ...(patch.collections ?? {}) };
    // Outstanding principal = every installment not yet paid or cancelled (upcoming, overdue or paused).
    // It is worked out here, after the patch, so Total owed always matches the payment plans.
    collections.principal = round2(purchases.reduce((s, p) => s + p.installments.filter((i) => i.status !== 'PAID' && i.status !== 'CANCELLED').reduce((a, i) => a + i.amount, 0), 0));
    collections.totalOwed = round2(collections.principal + collections.collectionCharge + collections.legalFee);
    const customer = {
      ...base,
      ...patch,
      collections,
      nationalId: { ...base.nationalId, ...(patch.nationalId ?? {}) },
    };
    return {
      // What the CRM screens need to show this account in its own market: currency, time zone, ID name.
      market: { region: reg, country: R.country, currency: R.currency, currencyAr: R.currencyAr, tz: R.tz, idName: R.idShort, phoneIdCheck: R.phoneIdCheck },
      customer,
      purchases,
      events: [...events, ...notif, ...identity].sort((a, b) => b.ts.localeCompare(a.ts)),
      previousTickets: previous,
    };
  }

  return { iso, ev, pay4, account, lang, gender, region: reg, R, T, cur, curAr };
}

export function prevTicket(k, daysAgo, status, en, ar, arF) {
  const messages = k.lang === 'ar' ? (k.gender === 'Female' && arF ? arF : ar) : en;
  return { title: 'Open session chat ticket', group: 'General', daysAgo, status, messages };
}
