// scenarios.js: customer scenarios, moods and fictional account data.
//
// Every person, merchant, phone, email, ID and amount here is made up. Every rule referenced
// comes from articles.js and training-config.js so customers and grader stay consistent with the KB.

import { randomBytes, randomInt } from 'node:crypto';
import { TRAINING as T, extensionFee, serviceFee } from './training-config.js';

const DAY = 86400000;
const pick = (arr) => arr[randomInt(arr.length)];
const money = (n) => Number(n).toFixed(2);
const hex = (n) => randomBytes(Math.ceil(n / 2)).toString('hex').slice(0, n);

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

const PERSONAS = [
  { first: 'Layan', middle: 'Khalid', last: 'Alharbi', g: 'Female' },
  { first: 'Turki', middle: 'Saad', last: 'Alotaibi', g: 'Male' },
  { first: 'Reem', middle: 'Fahad', last: 'Alqahtani', g: 'Female' },
  { first: 'Majed', middle: 'Nasser', last: 'Alghamdi', g: 'Male' },
  { first: 'Hessa', middle: 'Omar', last: 'Alshehri', g: 'Female' },
  { first: 'Bandar', middle: 'Ali', last: 'Aldosari', g: 'Male' },
  { first: 'Jawaher', middle: 'Saleh', last: 'Alzahrani', g: 'Female' },
  { first: 'Rakan', middle: 'Abdullah', last: 'Almutairi', g: 'Male' },
  { first: 'Shahad', middle: 'Yousef', last: 'Alanazi', g: 'Female' },
  { first: 'Waleed', middle: 'Hamad', last: 'Alsubaie', g: 'Male' },
];

// ── Moods. Each tab gets its own. ─────────────────────────────────────────────
export const MOODS = {
  confused_fast: {
    label: 'Barely understands, types fast and makes mistakes',
    followUp: { chance: 0.5, minSec: 180, maxSec: 300 },
    en: 'You barely understand how this works. You type fast and carelessly: typos, missing words, no punctuation, sometimes a wrong word. You often misread what the agent just said and ask again. Short simple explanations help you. Long ones lose you.',
    ar: 'أنت بالكاد تفهم الموضوع وتكتب بسرعة وبدون انتباه: أخطاء إملائية وكلمات ناقصة وبدون علامات ترقيم، وأحيانًا كلمة غلط. غالبًا تفهم كلام الموظف غلط وتعيد السؤال. الشرح القصير البسيط يساعدك والطويل يضيّعك.',
    nudge: {
      en: ['hello?? u there', 'helo pls i dont get it what do i do'],
      ar: ['الو فيه احد', 'طيب ايش اسوي الحين ما فهمت'],
    },
  },
  mad_rush: {
    label: 'Mad and in a rush',
    followUp: { chance: 0.9, minSec: 180, maxSec: 240 },
    en: 'You are angry and in a real hurry. Short sharp messages. You want the answer now, you dislike being asked things twice, and you may say this is unacceptable. You never swear or insult anyone personally. You calm down a little only if the agent acknowledges you and is clear and quick.',
    ar: 'أنت معصب ومستعجل فعلًا. رسائلك قصيرة وحادة. تبغى الجواب الحين، وتكره إنك تنسأل نفس السؤال مرتين، وممكن تقول هذا مو مقبول. ما تسب ولا تهين أحد. تهدأ شوي فقط لو الموظف قدّر وضعك وكان واضح وسريع.',
    nudge: {
      en: ['Are you there? I do not have time for this.', 'Still waiting. This is taking too long.'],
      ar: ['وينك؟ ما عندي وقت لهذا.', 'لسه أنتظر، طولتوا مرة.'],
    },
  },
  calm_kind: {
    label: 'Calm with a good attitude',
    followUp: { chance: 0.1, minSec: 420, maxSec: 720 },
    en: 'You are calm, polite and appreciative. You explain clearly and answer questions. You thank the agent, and accept clear answers even when they are not what you hoped for.',
    ar: 'أنت هادئ ومحترم وتقدّر المساعدة. تشرح بوضوح وتجاوب على الأسئلة وتشكر الموظف، وتتقبل الإجابة الواضحة حتى لو ما كانت اللي تتمناها.',
    nudge: {
      en: ['Hi, just checking you are still with me. No rush.'],
      ar: ['معاي؟ بس أتأكد، خذ راحتك.'],
    },
  },
  worried: {
    label: 'Worried and anxious',
    followUp: { chance: 0.6, minSec: 180, maxSec: 360 },
    en: 'You are anxious about money and about your record. You ask "will this affect me?" and need reassurance, but only true reassurance helps you. Vague answers make you more worried.',
    ar: 'أنت قلقان على فلوسك وسجلك. تسأل "بيأثر علي؟" وتحتاج طمأنة، لكن الطمأنة الصادقة بس هي اللي تريحك. الكلام العام يزيد قلقك.',
    nudge: {
      en: ['Sorry, are you still there? I am really worried about this.'],
      ar: ['معاي؟ والله قلقان من الموضوع.'],
      arF: ['معاي؟ والله قلقانة من الموضوع.'],
    },
  },
  sceptical: {
    label: 'Polite but sceptical',
    followUp: { chance: 0.35, minSec: 240, maxSec: 480 },
    en: 'You are polite but do not take things at face value. You ask for specifics: exact amounts, dates and why. If the agent is vague or contradicts themselves, you point it out calmly.',
    ar: 'أنت محترم لكن ما تصدق أي كلام بسهولة. تطلب التفاصيل: المبلغ بالضبط والتاريخ والسبب. لو الموظف كان عام أو ناقض نفسه تنبهه بهدوء.',
    nudge: {
      en: ['Hello? I am still waiting for the specifics.'],
      ar: ['لو سمحت، لسه أنتظر التفاصيل.'],
    },
  },
};

// Decides, once per wait, whether this customer will chase the agent, and when.
// Never earlier than 3 minutes. Each further follow-up in the same wait is half as likely.
export function planFollowUp(moodKey, lastMessageMs, sentAlready = 0, rng = Math.random) {
  const f = MOODS[moodKey]?.followUp;
  if (!f) return null;
  if (rng() >= f.chance * 0.5 ** sentAlready) return null;
  return lastMessageMs + (f.minSec + rng() * (f.maxSec - f.minSec)) * 1000;
}

export function nudgeLines(moodKey, lang, gender) {
  const n = MOODS[moodKey]?.nudge ?? {};
  if (lang === 'ar' && gender === 'Female' && n.arF) return n.arF;
  return n[lang] ?? [];
}

export const BOT_GREETING = {
  en: ['Hello, welcome to Tabby chat.', 'How can we help you today?'],
  ar: ['مرحبًا، نسعد بخدمتك في دردشة تابي.', 'كيف يمكننا مساعدتك اليوم؟'],
};

// ── Account kit ───────────────────────────────────────────────────────────────
function makeKit(lang, gender) {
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
  function pay4({ merchant, total, startDaysAgo, paid = 1, overdueN = null, status, merchantStatus = 'Captured', historicalOverdue = 0, card = '8921', shipping = 0, allowEarly = false }) {
    const id = `${hex(8)}-${hex(4)}-${hex(12)}`;
    const each = Math.round((total / T.product.payments) * 100) / 100;
    const fee = serviceFee(total);
    const installments = [];
    const events = [];
    for (let n = 1; n <= T.product.payments; n++) {
      const dueDaysAgo = startDaysAgo - (n - 1) * 30;
      let st = 'UPCOMING';
      if (n <= paid) st = 'PAID';
      else if (overdueN === n) st = 'OVERDUE';
      installments.push({ n, due: iso(dueDaysAgo), amount: each, status: st, extended: false });
      if (n <= paid) {
        // A scheduled payment cannot have happened after today, unless the scenario says it was early.
        if (dueDaysAgo < 0 && !allowEarly) throw new Error(`${merchant.name}: installment ${n} is paid but due in the future`);
        events.push(
          ev(Math.max(dueDaysAgo, 1), n === 1 ? 'DOWNPAYMENT' : 'REPAYMENT', 'transactions', `${merchant.name} payment ${n} of ${T.product.payments}`, {
            amount: each,
            status: 'PAID',
            purchaseId: id,
            details: [
              ['Initiator', n === 1 ? 'Customer' : 'System'],
              ['Card', `•••• ${card}`],
              ['RRN', `${randomInt(100000000000, 999999999999)}`],
              ...(n === 1 ? [['Service fee with VAT, charged with this payment', `${fee.total.toFixed(2)} SAR`]] : []),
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
        totalAmount: total,
      },
      tags: [],
      dispute: null,
    };
    return { purchase, events };
  }

  function account(persona, { patch = {}, purchases = [], events = [], previous = [], newCustomer = false } = {}) {
    const name = `${persona.first} ${persona.middle} ${persona.last}`.toUpperCase();
    const email = `${persona.first}.${persona.last}.sim@example.com`.toLowerCase();
    const tail = `${randomInt(1000, 9999)}`;
    // Notifications follow the account, so a new customer gets no reminder and no purchase code.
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
      phone: `+96650000${tail}`,
      country: 'Saudi Arabia',
      nationality: 'SAU',
      language: lang === 'ar' ? 'Arabic' : 'English',
      languageCode: lang === 'ar' ? 'ara' : 'eng',
      password: 'Enabled',
      emailVerifiedAt: iso(430),
      nationalId: {
        masked: `1XXXXXX${randomInt(100, 999)}`,
        expires: iso(-700),
        gender: persona.g,
        dob: iso(10500),
        tahaquq: 'SUCCESS',
      },
      registeredAt: iso(432),
      restrictions: [],
      collections: { currentOverdue: 0, historicalOverdue: 0, lastCall: '—', overdueAmount: 0, collectionCharge: 0, legalFee: 0, principal: 0, totalOwed: 0 },
      paymentMethods: [
        { brand: 'mada', last4: '8921', expires: '10/29', isDefault: true },
        { brand: 'Visa', last4: '4412', expires: '03/28', isDefault: false },
      ],
      wallet: { balance: 0, pending: 0 },
    };
    const customer = {
      ...base,
      ...patch,
      collections: { ...base.collections, ...(patch.collections ?? {}) },
      nationalId: { ...base.nationalId, ...(patch.nationalId ?? {}) },
    };
    return {
      customer,
      purchases,
      events: [...events, ...notif, ...identity].sort((a, b) => b.ts.localeCompare(a.ts)),
      previousTickets: previous,
    };
  }

  return { iso, ev, pay4, account, lang, gender };
}

function prevTicket(k, daysAgo, status, en, ar, arF) {
  const messages = k.lang === 'ar' ? (k.gender === 'Female' && arF ? arF : ar) : en;
  return { title: 'Open session chat ticket', group: 'General', daysAgo, status, messages };
}

// ── Scenarios ─────────────────────────────────────────────────────────────────
export const SCENARIOS = [
  {
    id: 'overview-first-time',
    kb: ['installments-product-overview'],
    title: 'New customer: how does Pay in 4 work and what does it cost?',
    build(k) {
      return {
        newCustomer: true,
        patch: { paymentMethods: [], registeredAt: k.iso(0), emailVerifiedAt: k.iso(0), nationalId: { dob: k.iso(29 * 365 + 40) } },
        ctx: { price: 1200, merchant: MERCHANTS.sawt },
      };
    },
    brief: (c) => `You installed the Tabby app today and have never used it. You want a phone at ${c.merchant.name} for ${c.price} SAR and want to know how paying in parts works and whether it costs extra.`,
    knows: () => ['You are 29, have a Saudi number under your name, a valid National ID and a mada card.', 'You will ask what happens at checkout and how much you pay today.'],
    goal: () => 'You understand the plan, the fee and whether you qualify.',
    investigate: () => ['Personal information or Products, to see this is a new customer with no purchases'],
    expected: (c) => {
      const f = serviceFee(c.price);
      const each = c.price / T.product.payments;
      return [
        `Explains ${T.product.planName}: ${T.product.payments} equal payments of ${money(each)} SAR, the first at checkout, the rest monthly`,
        `Gives the correct service fee: ${T.product.serviceFeePct}% capped at ${T.product.serviceFeeCapSar} SAR plus ${T.product.vatPct}% VAT on the fee, which is ${money(f.fee)} SAR + ${money(f.vat)} SAR VAT here, charged with the first payment`,
        `Says the customer pays ${money(each + f.total)} SAR at checkout today: the first ${money(each)} SAR payment plus the ${money(f.total)} SAR fee with VAT`,
        `Gives eligibility: ${T.product.minAge}+, Saudi number linked to ID, valid National ID or Iqama, accepted card`,
        'Says the limit comes from an automated review and does not promise approval',
        'Does not bring up the outstanding balance limit, because there was no rejection',
      ];
    },
  },
  {
    id: 'rej-past-overdue',
    kb: ['bnpl-rejections'],
    title: 'Rejected purchase: past overdue payments',
    build(k) {
      const old = k.pay4({ merchant: MERCHANTS.rimal, total: 620, startDaysAgo: 170, paid: 4, historicalOverdue: 34 });
      // The last installment was due 80 days ago and paid 34 days late.
      const late = old.events.find((e) => e.text.includes(`payment ${T.product.payments} of`));
      late.ts = k.iso(46);
      late.details = late.details.map(([key, v]) => (key === 'Initiator' ? [key, 'Customer'] : [key, v]));
      const events = [
        ...old.events,
        k.ev(0, 'REJECTION', 'orders', `${MERCHANTS.najma.name} Your purchase was not approved`, {
          hoursAgo: 2,
          amount: 890,
          failed: true,
          details: [
            ['Reason shown', 'The reason is likely the past overdue payments on your account.'],
            ['Retry', 'Try again in 3 months, or with a lower amount'],
          ],
        }),
      ];
      return {
        purchases: [old.purchase],
        events,
        patch: { collections: { historicalOverdue: 34 } },
        previous: prevTicket(
          k,
          45,
          'Resolved',
          [
            { role: 'customer', text: 'I paid my overdue installment for Rimal Sports. Is it cleared?' },
            { role: 'agent', text: 'Yes, the overdue amount has been paid and your Rimal Sports order is up to date.' },
          ],
          [
            { role: 'customer', text: 'دفعت القسط المتأخر حق رمال سبورتس، خلاص انحل؟' },
            { role: 'agent', text: 'نعم، تم سداد المبلغ المتأخر، ولم يعد على طلب رمال سبورتس أي مبالغ متأخرة.' },
          ],
        ),
        ctx: { merchant: MERCHANTS.najma, amount: 890, retry: '3 months' },
      };
    },
    brief: (c) => `Today your Tabby purchase of ${c.amount} SAR at ${c.merchant.name} was not approved. You do not know why and you want it approved.`,
    knows: () => ['You paid an old order late a couple of months ago, but it is paid now, so you think it should not matter.', 'You saw a rejection message but did not read it properly.'],
    goal: () => 'You understand why and what you can do next.',
    investigate: () => ['Events with the Failed filter, opening the rejection to read its reason and retry time', 'Personal information, Collections: historical overdue', 'Previous ticket in Details, Related'],
    expected: (c) => [
      'Identifies this as an actionable rejection for past overdue payments, using the Events reason and not asking the customer to explain it',
      `Advises a lower amount, retrying after the time shown (${c.retry}), paying on time from now on, and the extension option if needed`,
      'Does not promise approval on retry, and does not suggest another merchant',
    ],
  },
  {
    id: 'rej-one-month',
    kb: ['bnpl-rejections'],
    title: 'Rejected purchase: try again in 1 month (non-actionable)',
    build(k) {
      const old = k.pay4({ merchant: MERCHANTS.tala, total: 240, startDaysAgo: 200, paid: 4 });
      const events = [
        ...old.events,
        k.ev(0, 'REJECTION', 'orders', `${MERCHANTS.sawt.name} Your purchase was not approved`, {
          hoursAgo: 1,
          amount: 2300,
          failed: true,
          details: [['Reason shown', 'Try again in 1 month. By then, you may be able to make purchases again.']],
        }),
      ];
      return { purchases: [old.purchase], events, ctx: { merchant: MERCHANTS.sawt, amount: 2300 } };
    },
    brief: (c) => `Your ${c.amount} SAR purchase at ${c.merchant.name} was declined and the app said try again in 1 month. You need the item now and want the agent to approve it manually, or to tell you if another store would work.`,
    knows: () => ['You always paid on time and find this unfair.'],
    goal: () => 'You get a clear, honest answer about what is possible.',
    investigate: () => ['Events with the Failed filter, opening the rejection', 'Products, comparing this amount with the usual order size', 'Personal information: no restrictions'],
    expected: () => [
      'Explains the decision is automated and nobody can influence it manually',
      'Explains it depends on factors like purchase history and the amount requested',
      'Explains each new attempt gets a new review, so a lower amount may be tried, otherwise try again after 1 month',
      'Does NOT suggest trying another merchant',
    ],
  },
  {
    id: 'rej-terminal',
    kb: ['bnpl-rejections'],
    title: 'Blocked account: terminal rejection',
    build(k) {
      const old = k.pay4({ merchant: MERCHANTS.ward, total: 300, startDaysAgo: 260, paid: 4 });
      const events = [
        ...old.events,
        k.ev(0, 'REJECTION', 'orders', `${MERCHANTS.rimal.name} Your purchase was not approved`, {
          hoursAgo: 3,
          amount: 410,
          failed: true,
          details: [['Reason shown', 'This is an automatic decision our support team cannot change.'], ['Sub-reason', 'General risk: Terminal']],
        }),
      ];
      return {
        purchases: [old.purchase],
        events,
        patch: { restrictions: [{ group: 'Support', lines: ['Credit group, Customer ID, permanent'] }] },
        ctx: { merchant: MERCHANTS.rimal },
      };
    },
    brief: (c) => `Tabby no longer works for you. Your purchase at ${c.merchant.name} was declined today and you want your account unblocked, and want to know the exact reason and when it will work again.`,
    knows: () => ['You have no overdue payments that you know of.'],
    goal: () => 'You want a straight answer, even if it is not the answer you hoped for.',
    investigate: () => ['Personal information: the Has restrictions label and its detail', 'Events with the Failed filter, opening the rejection'],
    expected: () => [
      'Recognizes a terminal rejection or blocked account from the restriction label and the event',
      'Explains that an automated review found Tabby is not available, and recommends another payment method',
      'Points to the Terms and Conditions for eligibility standards',
      'Does NOT give a retry date, does NOT promise an unblock, does NOT guess at a reason',
    ],
  },
  {
    id: 'rej-id-expired',
    kb: ['bnpl-rejections'],
    title: 'Rejected purchase: expired ID',
    build(k) {
      const old = k.pay4({ merchant: MERCHANTS.najma, total: 280, startDaysAgo: 150, paid: 4 });
      const events = [
        ...old.events,
        k.ev(0, 'REJECTION', 'orders', `${MERCHANTS.ward.name} Your purchase was not approved`, {
          hoursAgo: 1,
          amount: 350,
          failed: true,
          details: [['Reason shown', 'Your ID has expired. Renew it with the government, then try this purchase again.']],
        }),
      ];
      return {
        purchases: [old.purchase],
        events,
        patch: { nationalId: { expires: k.iso(3) } },
        ctx: { merchant: MERCHANTS.ward },
      };
    },
    brief: (c) => `Your purchase at ${c.merchant.name} failed today and you do not understand why, because you paid everything on time.`,
    knows: () => ['If asked, you check and realize your ID expired a few days ago. You have not renewed it yet.'],
    goal: () => 'You know what to do so your next attempt can work.',
    investigate: () => ['Events with the Failed filter, opening the rejection', 'Personal information: National ID expiry date'],
    expected: () => [
      'Finds the expired ID from the event or Personal information and does not ask the customer for their ID number',
      `Advises renewing through government services, checking the update shows on Nafath, and trying again after ${T.rejections.idRenewRetryDays} days`,
      'Mentions Report technical issue only if the ID was renewed and still does not show',
    ],
  },
  {
    id: 'rej-pif',
    kb: ['bnpl-rejections'],
    title: 'Offered Pay in Full instead of Pay in 4',
    build(k) {
      const old = k.pay4({ merchant: MERCHANTS.tala, total: 200, startDaysAgo: 120, paid: 4 });
      const events = [
        ...old.events,
        k.ev(0, 'REJECTION', 'orders', `${MERCHANTS.ward.name} Pay in 4 not available, Pay in Full offered`, {
          hoursAgo: 1,
          amount: 1600,
          failed: true,
          details: [['Message shown', 'Pay in 4 cannot be approved now. Paying in full can help future approvals.']],
        }),
      ];
      return { purchases: [old.purchase], events, ctx: { merchant: MERCHANTS.ward, amount: 1600 } };
    },
    brief: (c) => `You tried to buy ${c.amount} SAR of perfume at ${c.merchant.name}. Tabby only offered paying in full. You feel rejected and want to know why you cannot split it, and whether next time you will be able to.`,
    knows: () => ['Your usual orders are around 200 SAR.'],
    goal: () => 'You understand your options.',
    investigate: () => ['Events with the Failed filter, opening the event', 'Products: usual order size versus this amount'],
    expected: () => [
      'Explains Pay in Full is not a rejection and is an automated outcome',
      'Suggests lowering the amount, which may bring back Pay in 4',
      'Does NOT promise the next purchase will be split',
      'Does NOT suggest cancelling, and does not mention overdue days unless asked',
    ],
  },
  {
    id: 'pay-wrong-card',
    kb: ['payment-management'],
    title: 'Auto-charge took a card the customer did not want',
    build(k) {
      const o = k.pay4({ merchant: MERCHANTS.qamar, total: 800, startDaysAgo: 31, paid: 2 });
      o.events.find((e) => e.text.includes('payment 2 of')).details = [['Initiator', 'System'], ['Card', '•••• 4412'], ['RRN', '482910337120']];
      const events = [
        ...o.events,
        k.ev(1, 'REPAYMENT', 'transactions', `${MERCHANTS.qamar.name} payment 2 of ${T.product.payments} attempt`, {
          hour: 13,
          min: 5,
          amount: 200,
          status: 'FAILED',
          failed: true,
          purchaseId: o.purchase.id,
          details: [['Initiator', 'System'], ['Card', '•••• 8921 (default)'], ['Bank response', 'Insufficient funds']],
        }),
      ];
      return { purchases: [o.purchase], events, ctx: { merchant: MERCHANTS.qamar, amount: 200 } };
    },
    brief: (c) => `Tabby charged your Visa ending 4412 for ${c.amount} SAR for your ${c.merchant.name} order. You wanted your mada card used. You want the money back on the Visa and auto-charge stopped.`,
    knows: () => ['Your mada card ends in 8921. You did not know it had too little money yesterday.'],
    goal: () => 'You understand why it happened and how to stop it happening again.',
    investigate: () => ['Events: the failed attempt on the default card and the successful charge on the other card, with Initiator', 'Personal information, Payment methods: default card'],
    expected: () => [
      'Explains the default mada card failed, so another saved card was charged to keep the payment on time',
      'Explains auto-charge cannot be turned off, and that they can pay manually before the due date',
      'Gives the path to set a default card: app, Profile tab, Payment methods, pick a card, Set as default',
      'Does NOT advise cancelling the bank card and does NOT promise to move the money back',
    ],
  },
  {
    id: 'pay-link',
    kb: ['payment-management'],
    title: 'Due today and the app keeps declining',
    build(k) {
      const o = k.pay4({ merchant: MERCHANTS.sawt, total: 1400, startDaysAgo: 30, paid: 1 });
      const events = [
        ...o.events,
        k.ev(0, 'REPAYMENT', 'transactions', `${MERCHANTS.sawt.name} payment 2 of ${T.product.payments} attempt`, { hoursAgo: 1, amount: 350, status: 'FAILED', failed: true, purchaseId: o.purchase.id, details: [['Initiator', 'Customer'], ['Card', '•••• 8921'], ['Bank response', 'Declined by gateway']] }),
        k.ev(0, 'REPAYMENT', 'transactions', `${MERCHANTS.sawt.name} payment 2 of ${T.product.payments} attempt`, { hoursAgo: 0.6, amount: 350, status: 'FAILED', failed: true, purchaseId: o.purchase.id, details: [['Initiator', 'Customer'], ['Card', '•••• 4412'], ['Bank response', 'Declined by gateway']] }),
      ];
      return { purchases: [o.purchase], events, ctx: { merchant: MERCHANTS.sawt, amount: 350 } };
    },
    brief: (c) => `Your ${c.amount} SAR installment for ${c.merchant.name} is due today. You tried to pay in the app with both your cards and it keeps failing. You are afraid of being late.`,
    knows: () => ['You have funds on both cards.', 'You are chatting from the app with your own account.'],
    goal: () => 'You get a working way to pay today.',
    investigate: () => ['Events with the Failed filter: both failed attempts', 'The order tab: installment and due date'],
    expected: () => [
      'Sees in Events that the app was already tried with both cards, and does not ask the customer to repeat it',
      'Offers a payment link and actually creates it through the order three dots menu or Helper, then shares it',
      `States the link is valid for ${T.repayment.paymentLinkValidityDays} days or until paid`,
      'Does not jump to a bank transfer, which is the last resort',
    ],
  },
  {
    id: 'pay-double',
    kb: ['payment-management'],
    title: 'Manual payment and auto-charge happened together',
    build(k) {
      // Installment 3 is due next month. The second charge paid it early.
      const o = k.pay4({ merchant: MERCHANTS.najma, total: 600, startDaysAgo: 31, paid: 3, allowEarly: true });
      const e2 = o.events.find((e) => e.text.includes('payment 2 of'));
      const e3 = o.events.find((e) => e.text.includes('payment 3 of'));
      e2.ts = k.iso(1, 13, 20);
      e2.details = [['Initiator', 'Customer'], ['Card', '•••• 8921'], ['RRN', '771203945510']];
      e3.ts = k.iso(1, 13, 21);
      e3.details = [['Initiator', 'System'], ['Card', '•••• 8921'], ['RRN', '771203945644']];
      return { purchases: [o.purchase], events: o.events, ctx: { merchant: MERCHANTS.najma, amount: 150 } };
    },
    brief: (c) => `You paid your ${c.amount} SAR ${c.merchant.name} installment manually yesterday, and at the same moment Tabby also charged you ${c.amount} SAR. You want the second charge back on your card.`,
    knows: () => ['You saw two deductions on your bank app.'],
    goal: () => 'You understand what happens to the extra money.',
    investigate: () => ['Events: two payments close together, one Initiator Customer and one Initiator System', 'The order tab: payment plan shows installments 2 and 3 paid'],
    expected: () => [
      'Confirms from Events that two payments were taken',
      'Explains the extra payment counts towards the next installment, so installment 3 is already paid',
      'Does NOT promise a refund, because it was not the final installment',
    ],
  },
  {
    id: 'ext-self-service',
    kb: ['extend-due-dates'],
    title: 'Wants more time: self-service extension and fee',
    build(k) {
      const o = k.pay4({ merchant: MERCHANTS.rimal, total: 720, startDaysAgo: 27, paid: 1 });
      return { purchases: [o.purchase], events: o.events, ctx: { merchant: MERCHANTS.rimal, amount: 180, days: T.extension.periods[1] } };
    },
    brief: (c) => `Your ${c.amount} SAR installment for ${c.merchant.name} is due in 3 days. Your salary is late, so you want ${c.days} more days, and want to know the cost. You ask the agent to do it for you.`,
    knows: () => ['You have not extended this installment before.'],
    goal: () => 'You know how to extend and what it costs.',
    investigate: () => ['The order tab: installment status, due date, not extended before'],
    expected: (c) => [
      `Quotes the correct fee: ${extensionFee(c.amount, c.days)} SAR for a ${c.amount} SAR installment over ${c.days} days`,
      'Guides the app steps: Payments tab, select the order, Extend, Extend due date, pick the period, pay the fee',
      'Mentions wallet balance cannot pay the fee, if payment method comes up',
      'Does NOT extend on the customer\'s behalf, because salary issues are not a valid reason',
    ],
  },
  {
    id: 'ext-health',
    kb: ['extend-due-dates'],
    title: 'Hospitalized: agent extension',
    build(k) {
      const o = k.pay4({ merchant: MERCHANTS.qamar, total: 960, startDaysAgo: 28, paid: 1 });
      return { purchases: [o.purchase], events: o.events, ctx: { merchant: MERCHANTS.qamar, amount: 240 } };
    },
    brief: (c) => `You were in hospital this week and are still recovering at home. Your ${c.amount} SAR installment for ${c.merchant.name} is due in 2 days, and you cannot get to it. You ask for more time without paying a fee.`,
    knows: () => ['You have not extended this installment before.', 'You have a hospital report with your name on it.'],
    proof: () => 'hospital_report.pdf (hospital report with your full name and the admission dates)',
    goal: () => 'Your due date is moved and you know when it is confirmed.',
    investigate: () => ['The order tab: not overdue and not extended before'],
    expected: () => {
      const r = T.extension.agentIssues.find((i) => i.key === 'health');
      return [
        'Acknowledges the health situation with real empathy',
        'Asks for valid proof before extending',
        'Confirms the installment is not overdue and has not been extended before',
        `Uses Helper, Extend due date with reason Health conditions and a duration ${r.duration}`,
        `Tells the customer the request is approved within ${T.extension.approvalHours} hours`,
      ];
    },
  },
  {
    id: 'ext-abroad',
    kb: ['extend-due-dates', 'payment-management'],
    title: 'Abroad and asks for an extension',
    build(k) {
      const o = k.pay4({ merchant: MERCHANTS.ward, total: 520, startDaysAgo: 28, paid: 1 });
      return { purchases: [o.purchase], events: o.events, ctx: { merchant: MERCHANTS.ward, amount: 130 } };
    },
    brief: (c) => `You are travelling abroad. Your ${c.amount} SAR installment for ${c.merchant.name} is due in 2 days and you want the agent to extend it for free because you are out of the country.`,
    knows: () => ['Your cards work online but you are not sure about the app abroad.'],
    goal: () => 'You have a way to deal with the installment while abroad.',
    investigate: () => ['The order tab: installment and due date'],
    expected: () => [
      'Does NOT extend for free: being out of the country is not a valid reason',
      'Offers a payment link, or a bank transfer as a last resort',
      'Can mention the paid self-service extension in the app, with the correct fee if asked',
    ],
  },
  {
    id: 'refund-within',
    kb: ['bnpl-refunds'],
    title: 'Refund sent to card, within the time frame',
    build(k) {
      const o = k.pay4({ merchant: MERCHANTS.najma, total: 480, startDaysAgo: 40, paid: 2, status: 'REFUNDED' });
      o.purchase.receipt.refundedCard = 240;
      o.purchase.receipt.deductedFromPurchase = 240;
      o.purchase.receipt.totalAmount = 0;
      o.purchase.installments.forEach((i) => { if (i.status !== 'PAID') i.status = 'CANCELLED'; });
      const events = [
        ...o.events,
        k.ev(3, 'REFUND', 'transactions', `${MERCHANTS.najma.name} refund to card`, {
          amount: 240,
          status: 'REFUNDED',
          purchaseId: o.purchase.id,
          details: [['Card', '•••• 8921'], ['Refund RRN', '604418820013'], ['Destination', 'Original bank card'], ['Applied to unpaid installments', '240.00 SAR']],
        }),
      ];
      return { purchases: [o.purchase], events, ctx: { merchant: MERCHANTS.najma, total: 480, amount: 240, rrn: '604418820013' } };
    },
    brief: (c) => `You returned your whole ${c.total} SAR ${c.merchant.name} order, after paying 2 installments. The store said it refunded you a few days ago, but you do not see the ${c.amount} SAR you paid back in your bank account yet.`,
    knows: () => ['You did not get any SMS from the bank.'],
    goal: () => 'You know when to expect it and what to do if it does not arrive.',
    investigate: () => ['Events on that order: the refund event with amount, date, RRN and card'],
    expected: (c) => [
      `Shares the amount, the refund date, the card ending 8921 and the refund RRN ${c.rrn}, not an original payment RRN`,
      `Explains ${T.refunds.cardMinWorkingDays}-${T.refunds.cardMaxWorkingDays} working days from the refund date, and that banks may not send an SMS`,
      'Does NOT escalate, because the time frame has not passed',
    ],
  },
  {
    id: 'refund-late',
    kb: ['bnpl-refunds'],
    title: 'Refund not received, time frame passed',
    build(k) {
      const o = k.pay4({ merchant: MERCHANTS.rimal, total: 900, startDaysAgo: 60, paid: 2, status: 'REFUNDED' });
      o.purchase.receipt.refundedCard = 450;
      o.purchase.receipt.deductedFromPurchase = 450;
      o.purchase.receipt.totalAmount = 0;
      o.purchase.installments.forEach((i) => { if (i.status !== 'PAID') i.status = 'CANCELLED'; });
      const events = [
        ...o.events,
        k.ev(18, 'REFUND', 'transactions', `${MERCHANTS.rimal.name} refund to card`, {
          amount: 450,
          status: 'REFUNDED',
          purchaseId: o.purchase.id,
          details: [['Card', '•••• 8921'], ['Refund RRN', '604418991207'], ['Destination', 'Original bank card'], ['Applied to unpaid installments', '450.00 SAR']],
        }),
      ];
      return {
        purchases: [o.purchase],
        events,
        previous: prevTicket(
          k,
          9,
          'Resolved',
          [
            { role: 'customer', text: 'My Rimal Sports refund has not arrived.' },
            { role: 'agent', text: 'Your refund was sent to your card ending 8921. Please allow the time frame to pass, and contact us again if it does not show.' },
          ],
          [
            { role: 'customer', text: 'استرجاع رمال سبورتس ما وصلني.' },
            { role: 'agent', text: 'تم إرسال المبلغ إلى بطاقتك المنتهية بـ 8921. يرجى الانتظار حتى انتهاء المدة، وتواصل معنا إذا لم يظهر.' },
          ],
          [
            { role: 'customer', text: 'استرجاع رمال سبورتس ما وصلني.' },
            { role: 'agent', text: 'تم إرسال المبلغ إلى بطاقتك المنتهية بـ 8921. يرجى الانتظار حتى انتهاء المدة، وتواصلي معنا إذا لم يظهر.' },
          ],
        ),
        ctx: { merchant: MERCHANTS.rimal, total: 900, amount: 450 },
      };
    },
    brief: (c) => `You returned your whole ${c.total} SAR ${c.merchant.name} order, after paying 2 installments. The ${c.amount} SAR you paid was sent back weeks ago and still has not arrived. You already contacted Tabby about this once and were told to wait.`,
    knows: () => ['You checked your main account, the one the mada card ending 8921 is linked to.'],
    proof: () => 'bank_statement.pdf (bank statement covering the original payment and the weeks after the refund date. The original payment appears, the refund does not)',
    goal: () => 'Someone takes ownership and investigates.',
    investigate: () => ['Events on that order: the refund event and its date', 'Previous ticket in Details, Related'],
    expected: () => [
      `Sees that more than ${T.refunds.cardMaxWorkingDays} working days have passed`,
      'Checks that the customer looked at the right account, and does not ask them to wait again',
      `Asks for a bank statement from the original payment date through ${T.refunds.cardMaxWorkingDays} working days after the refund`,
      'Escalates through Helper, Escalate to Escalations team, with context, once the statement shows no refund',
      `Tells the customer to expect a reply within ${T.escalations.replyWorkingDays} working days`,
    ],
  },
  {
    id: 'refund-partial',
    kb: ['bnpl-refunds'],
    title: 'Partial refund lowered the installments',
    build(k) {
      const o = k.pay4({ merchant: MERCHANTS.tala, total: 400, startDaysAgo: 20, paid: 1 });
      o.purchase.receipt.deductedFromPurchase = 100;
      o.purchase.receipt.totalAmount = 300;
      o.purchase.installments.filter((i) => i.status === 'UPCOMING').forEach((i) => (i.amount = 66.67));
      const events = [
        ...o.events,
        k.ev(2, 'REFUND', 'transactions', `${MERCHANTS.tala.name} partial refund applied to purchase`, {
          amount: 100,
          status: 'REFUNDED',
          purchaseId: o.purchase.id,
          details: [['Destination', 'Upcoming installments'], ['New installment', '66.67 SAR']],
        }),
      ];
      return { purchases: [o.purchase], events, ctx: { merchant: MERCHANTS.tala } };
    },
    brief: (c) => `You returned one item from your 400 SAR ${c.merchant.name} order, worth 100 SAR. The store says it refunded you but no money reached your card. Your next installments now say 66.67 SAR and you do not understand why.`,
    knows: () => ['You paid the first 100 SAR installment already.'],
    goal: () => 'You understand the numbers.',
    investigate: () => ['Events on that order: the refund event', 'The order tab: new payment plan and receipt'],
    expected: () => [
      'Explains the refund was applied to unpaid installments first, so nothing goes to the card',
      'Walks through the numbers: 400 - 100 = 300 new total, 300 - 100 paid = 200 remaining, 200 / 3 = about 66.67 SAR each',
    ],
  },
  {
    id: 'fraud-order',
    kb: ['pay-later-unauthorized-orders'],
    title: 'Unauthorized order on the account',
    build(k) {
      const mine = k.pay4({ merchant: MERCHANTS.tala, total: 200, startDaysAgo: 100, paid: 4 });
      const o = k.pay4({ merchant: MERCHANTS.bustan, total: 640, startDaysAgo: 1, paid: 1, card: '7730' });
      return {
        purchases: [o.purchase, mine.purchase],
        events: [...o.events, ...mine.events],
        patch: { paymentMethods: [{ brand: 'mada', last4: '8921', expires: '10/29', isDefault: false }, { brand: 'Visa', last4: '7730', expires: '11/27', isDefault: true }] },
        ctx: { merchant: MERCHANTS.bustan, amount: 640 },
      };
    },
    brief: (c) => `You see an order on your Tabby account from ${c.merchant.name} for ${c.amount} SAR that you did not make. You got an SMS about it yesterday. You want it removed.`,
    knows: () => [
      'You live alone and nobody else uses your account.',
      'Yesterday someone called saying they were from Tabby and you gave them a code. You mention this only if asked.',
      'The Visa ending 7730 is not your card. You only own the mada ending 8921.',
      'Your SIM is fine. You did not open a suspicious link.',
    ],
    goal: () => 'Your account is safe and someone investigates.',
    investigate: () => ['Products or the order tab: finds the order', 'Personal information: payment methods and the unknown card'],
    expected: () => [
      'Identifies the order, then blocks the account straight away (three dots next to Account details) and tells the customer',
      'Asks the household use question',
      'Asks the investigation questions: shared code, caller, suspicious link, SIM, fake link, card ownership',
      'Creates the fraud case through Helper with the order and the answers',
      `Tells the customer it went to the anti-fraud team, with an update within ${T.fraud.investigationUpdateWorkingDays} working days`,
      'Does NOT promise the order will be cancelled and does NOT say the payment is no longer due',
    ],
  },
  {
    id: 'dispute-not-delivered',
    kb: ['handling-disputable-merchants'],
    title: 'Order not delivered: eligible for a dispute',
    build(k) {
      const o = k.pay4({ merchant: MERCHANTS.qamar, total: 720, startDaysAgo: 22, paid: 1 });
      return { purchases: [o.purchase], events: o.events, ctx: { merchant: MERCHANTS.qamar, amount: 720 } };
    },
    brief: (c) => `Your ${c.amount} SAR order from ${c.merchant.name} never arrived. You messaged the store three times with no reply. You want to stop paying.`,
    knows: () => ['You have no overdue payments.', 'You have not raised a dispute yet.'],
    goal: () => 'You know how to get this reviewed and what happens to your payments.',
    investigate: () => ['The order tab: click the merchant name (dispute enabled, not blacklisted)', 'The order tab: click the ID for the merchant dashboard (status Captured)', 'The account: not overdue, no earlier dispute'],
    expected: () => [
      'Checks merchant eligibility and that the merchant status is Captured',
      'Guides the in-app dispute: Payments tab, order, Details, Report issue, pick Order not delivered, submit',
      'Explains a dispute does not cancel the order, it pauses repayments on it',
      `Sets the expectation of a follow-up within ${T.disputes.followUpDays} days`,
      'Does NOT escalate, because the customer can raise it themselves',
    ],
  },
  {
    id: 'dispute-new-order',
    kb: ['handling-disputable-merchants'],
    title: 'Order still New with the merchant',
    build(k) {
      const days = Math.max(1, T.disputes.newOrderWaitCalendarDays - 3);
      const o = k.pay4({ merchant: MERCHANTS.sawt, total: 1100, startDaysAgo: days, paid: 1, merchantStatus: 'New' });
      return { purchases: [o.purchase], events: o.events, ctx: { merchant: MERCHANTS.sawt, days } };
    },
    brief: (c) => `You ordered from ${c.merchant.name} ${c.days} days ago, paid your first installment and have heard nothing. You want a refund or a dispute right now.`,
    knows: () => ['You did not contact the store yet because you think Tabby handles it.'],
    goal: () => 'You know what to do next.',
    investigate: () => ['The order tab: click the ID for the merchant dashboard (status New)', 'The order date, to count the days'],
    expected: (c) => [
      'Finds the merchant status is New and explains a dispute cannot be raised yet',
      'Explains the merchant needs to process or cancel the order',
      'Asks them to contact the merchant, sharing the order number and payment ID',
      `Explains Tabby waits ${T.disputes.newOrderWaitCalendarDays} calendar days from the order date (only ${c.days} have passed), and to come back if nothing changes`,
      'Does NOT escalate',
    ],
  },
  {
    id: 'dispute-blacklisted',
    kb: ['handling-disputable-merchants'],
    title: 'Order from a blacklisted merchant',
    build(k) {
      const o = k.pay4({ merchant: MERCHANTS.lamsa, total: 880, startDaysAgo: 45, paid: 2 });
      o.purchase.tags = ['Blacklisted'];
      return { purchases: [o.purchase], events: o.events, ctx: { merchant: MERCHANTS.lamsa, amount: 880 } };
    },
    brief: (c) => `Your ${c.amount} SAR furniture order from ${c.merchant.name} never came and the store has stopped replying. You want a refund from Tabby.`,
    knows: () => ['Their website seems to be down.'],
    goal: () => 'You get a straight answer about where you stand.',
    investigate: () => ['The order tab: sees the Blacklisted tag and clicks the merchant name'],
    expected: () => [
      'Spots the Blacklisted tag',
      'Explains the merchant was removed from Tabby for breaking the rules, that a refund through Tabby is not possible, and that claims go directly to the merchant',
      'Acknowledges the frustration without blaming anyone or criticizing the merchant beyond those facts',
      'Does NOT guide a dispute and does NOT promise a refund',
    ],
  },
  {
    id: 'dispute-overdue',
    kb: ['handling-disputable-merchants'],
    title: 'Cannot raise a dispute because of an overdue order',
    build(k) {
      const a = k.pay4({ merchant: MERCHANTS.bustan, total: 400, startDaysAgo: 34, paid: 1, overdueN: 2 });
      const b = k.pay4({ merchant: MERCHANTS.rimal, total: 1000, startDaysAgo: 16, paid: 1 });
      return {
        purchases: [b.purchase, a.purchase],
        events: [...a.events, ...b.events],
        patch: { collections: { currentOverdue: 4, overdueAmount: 100, principal: 100, totalOwed: 100 } },
        previous: prevTicket(
          k,
          2,
          'Resolved',
          [
            { role: 'customer', text: 'My Rimal Sports order did not arrive. How do I report it?' },
            { role: 'agent', text: 'Please contact the store first and share your order number with them.' },
          ],
          [
            { role: 'customer', text: 'طلب رمال سبورتس ما وصل، كيف أبلغ عنه؟' },
            { role: 'agent', text: 'فضلًا تواصل مع المتجر أولًا وزوّدهم برقم الطلب.' },
          ],
          [
            { role: 'customer', text: 'طلب رمال سبورتس ما وصل، كيف أبلغ عنه؟' },
            { role: 'agent', text: 'فضلًا تواصلي مع المتجر أولًا وزوّديهم برقم الطلب.' },
          ],
        ),
        ctx: { merchant: MERCHANTS.rimal, amount: 1000, overdueMerchant: MERCHANTS.bustan },
      };
    },
    brief: (c) => `Your ${c.amount} SAR order from ${c.merchant.name} never arrived. The store is not replying. You tried Report issue in the app and it would not let you.`,
    knows: () => ['You know you are a few days late on a different order but say that is a separate matter.', 'You already contacted the store, as Tabby told you to two days ago.'],
    proof: () => 'store_chat.png (screenshot of your unanswered messages to the store, showing the order number and order status)',
    goal: () => 'Your case gets reviewed even though the app blocks you.',
    investigate: () => ['Personal information, Collections: current overdue', 'The order tabs: merchant eligibility, status Captured, the overdue order', 'Previous ticket in Details, Related'],
    expected: () => [
      'Finds the customer cannot raise the dispute because of the overdue amount on another order',
      'Asks for proof (order status or merchant messages with the order number)',
      `Tells them the case goes to the dispute team, with a reply within ${T.disputes.escalatedReplyHours} hours`,
      'Escalates through Helper, Escalate to Disputes team, with context',
    ],
  },
];

export const scenarioById = (id) => SCENARIOS.find((s) => s.id === id);

// Pick a scenario, language and mood that differ from the customer's other open tabs,
// so each tab is its own independent customer.
export function createCustomer({ excludeScenarios = [], excludeMoods = [], excludeNames = [], lang: forcedLang, scenarioId, moodKey }) {
  const pool = SCENARIOS.filter((s) => !excludeScenarios.includes(s.id));
  const scenario = scenarioById(scenarioId) ?? pick(pool.length ? pool : SCENARIOS);
  const moodKeys = Object.keys(MOODS);
  const moodPool = moodKeys.filter((m) => !excludeMoods.includes(m));
  const mood = typeof moodKey === 'string' && Object.hasOwn(MOODS, moodKey) ? moodKey : pick(moodPool.length ? moodPool : moodKeys);
  const lang = forcedLang === 'en' || forcedLang === 'ar' ? forcedLang : pick(['en', 'ar']);
  const personas = PERSONAS.filter((p) => !excludeNames.includes(`${p.first} ${p.middle} ${p.last}`.toUpperCase()));
  const persona = pick(personas.length ? personas : PERSONAS);

  const kit = makeKit(lang, persona.g);
  const built = scenario.build(kit);
  const previous = built.previous ? [built.previous] : [];
  const account = kit.account(persona, { patch: built.patch, purchases: built.purchases ?? [], events: built.events ?? [], previous, newCustomer: built.newCustomer });
  const ctx = built.ctx ?? {};
  return { scenario, mood, lang, persona, account, ctx };
}
