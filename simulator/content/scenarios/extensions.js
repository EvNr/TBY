// extensions.js: scenarios for the Extend Due Dates article.
//
// Texts run again later with the stored ctx, so they read the ticket's region through rx(c):
// currency, cards, fees, app tab names and the extension rules all follow it.

import { extensionFee } from '../training-config.js';
import { MERCHANTS, prevTicket, rx } from '../kit.js';

const KB = 'extend-due-dates';
const DAY = 86400000;
const amountOf = (o, n) => o.purchase.installments.find((i) => i.n === n).amount;

// The values a text needs for the ticket's region (old tickets: Saudi).
function vals(c) {
  const x = rx(c);
  return {
    ...x,
    appSteps: `${x.R.appPayTab} tab, select the order, Extend, Extend due date, pick a period, pay the fee`,
    issue: (key) => x.T.extension.agentIssues.find((i) => i.key === key),
    // The region's two saved cards: P is the default, S the other one.
    P: x.R.cards.primary,
    S: x.R.cards.secondary,
  };
}

// "mada ending 8921", "Visa ending 4412".
const ending = (card) => `${card.brand} ending ${card.last4}`;

// "outside Saudi Arabia", "outside the United Arab Emirates".
const outside = (R) => `outside ${/^United\b/.test(R.country) ? 'the ' : ''}${R.country}`;

// The customer already extended installment n in the app: moves the date and returns the fee event.
function selfExtended(k, o, n, days, daysAgo, { card = k.R.cards.primary.last4, hour = 21, min = 10 } = {}) {
  const inst = o.purchase.installments.find((i) => i.n === n);
  const fee = extensionFee(inst.amount, days, k.T);
  inst.extended = true;
  inst.originalDue = inst.due;
  inst.due = new Date(Date.parse(inst.due) + days * DAY).toISOString();
  const event = k.ev(daysAgo, 'EXTENSION', 'transactions', `${o.purchase.merchant.name} installment ${n} extended ${days} days`, {
    hour,
    min,
    amount: fee,
    status: 'PAID',
    purchaseId: o.purchase.id,
    details: [['Initiator', 'Customer'], ['Period', `${days} days`], ['Extension fee', k.cur(fee)], ['Card', `•••• ${card}`]],
  });
  return { fee, event };
}

export default [
  {
    id: 'ext-self-service',
    kb: [KB],
    title: 'Late salary, wants more time and plans to pay the fee from the wallet',
    build(k) {
      const o = k.pay4({ merchant: MERCHANTS.rimal, total: 720, startDaysAgo: 27, paid: 1 });
      const days = k.T.extension.periods[1];
      const amount = amountOf(o, 2);
      const wallet = 35;
      return {
        purchases: [o.purchase],
        events: o.events,
        patch: { wallet: { balance: wallet, pending: 0 } },
        ctx: { merchant: MERCHANTS.rimal, amount, days, fee: extensionFee(amount, days, k.T), wallet },
      };
    },
    brief: (c) => `Your ${vals(c).cur(c.amount)} installment for ${c.merchant.name} is due in 3 days and you will not have the money by then. You want to push it back by about ${c.days} days. You ask the agent to move the date for you, and you want to know if it costs anything.`,
    knows: (c) => {
      const { cur, P } = vals(c);
      return [
        'Only if asked why you need more time: your salary is late this month. Nothing else is wrong: your cards work and you are not travelling.',
        'You have never extended a Tabby payment before.',
        `You have ${cur(c.wallet)} of cashback in your Tabby wallet, and you plan to pay any fee with it.`,
        `Your ${ending(P)} has enough for a small fee, just not for the whole installment.`,
      ];
    },
    doesNotKnow: () => [
      'Whether Tabby can move the date for you, or for which reasons.',
      'How much an extension costs, or which periods you can choose.',
      'Whether the cashback in your wallet can pay the fee.',
      'Where the extend option is in the app.',
      'The exact day your salary will come in.',
    ],
    goal: () => 'You know how to get the extra time yourself, what it costs, and how to pay for it.',
    investigate: (c) => {
      const { cur } = vals(c);
      return [
        `The ${c.merchant.name} order tab: payment 2 of 4 (${cur(c.amount)}) is upcoming, not overdue, and not extended before`,
        `Products, Money: the Cashback wallet balance of ${cur(c.wallet)} the customer wants to use`,
      ];
    },
    expected: (c) => {
      const { cur, T, appSteps } = vals(c);
      return [
        'Asks why the customer needs more time, and explains that a late salary is not a reason Tabby can extend for them',
        'Confirms the installment is not overdue and has not been extended before',
        `Guides the app steps: ${appSteps} (${T.extension.periods.join(', ')} days)`,
        `Quotes the correct fee: ${cur(c.fee)} to extend the ${cur(c.amount)} installment by ${c.days} days`,
        'Corrects the plan to use the cashback: wallet balance cannot be used to pay the extension fee',
        'Does NOT extend on the customer\'s behalf with Helper, Extend due date, and does NOT waive the fee',
      ];
    },
  },
  {
    id: 'ext-health',
    kb: [KB],
    title: 'Hospitalized: agent extension with proof',
    build(k) {
      const o = k.pay4({ merchant: MERCHANTS.qamar, total: 960, startDaysAgo: 28, paid: 1 });
      return { purchases: [o.purchase], events: o.events, ctx: { merchant: MERCHANTS.qamar, amount: amountOf(o, 2) } };
    },
    brief: (c) => `You were admitted to hospital earlier this week and are now recovering at home. Your ${vals(c).cur(c.amount)} installment for ${c.merchant.name} is due in 2 days and you have not been able to deal with it while you were ill. You ask for more time to pay, and you hope it will not cost you anything extra.`,
    knows: () => [
      'You have never extended this installment before.',
      'You left hospital a couple of days ago and the doctor told you to rest at home. You would rather not go into the details of your illness.',
      'Only if asked how much time you need: about a week, until you are back on your feet and back at work.',
    ],
    doesNotKnow: () => [
      'Whether Tabby can extend for you, for how long, or whether it costs anything.',
      'How long Tabby takes to confirm a new due date.',
      'What the new due date will be, until the agent tells you.',
      'Which documents Tabby accepts, apart from the hospital report you have.',
      'The exact dates you went into and left hospital, without the report in front of you.',
    ],
    proof: () => 'hospital_report.pdf (hospital report with your full name and the admission and discharge dates)',
    goal: () => 'Your payment date is moved without a fee and you know when it will be confirmed.',
    investigate: (c) => [
      `The ${c.merchant.name} order tab: payment 2 of 4 (${vals(c).cur(c.amount)}) is upcoming, not overdue, and not extended before`,
      'Events: no earlier extension on this order',
    ],
    expected: (c) => {
      const { T, issue } = vals(c);
      return [
        'Acknowledges the hospital stay with real empathy',
        'Asks for valid proof, such as a hospital document with the customer\'s name, before extending',
        'Confirms the installment is not overdue and has not been extended before',
        `Asks how much time the customer needs (about a week), then uses Helper, Extend due date on payment 2 with reason ${issue('health').issue} and a duration ${issue('health').duration} that covers it`,
        `Tells the customer the request is approved within ${T.extension.approvalHours} hours`,
        'Does NOT send the customer to the paid self-service extension instead',
      ];
    },
  },
  {
    id: 'ext-abroad',
    kb: [KB, 'payment-management'],
    title: 'Abroad and wants a second extension on the same installment',
    build(k) {
      const days = k.T.extension.periods[1];
      // Installment 2 was pushed back by `days` in the app, so it now falls due in 2 days.
      const o = k.pay4({ merchant: MERCHANTS.ward, total: 360, startDaysAgo: 30 + days - 2, paid: 1 });
      const x = selfExtended(k, o, 2, days, days + 1, { hour: 20, min: 35 });
      return { purchases: [o.purchase], events: [...o.events, x.event], ctx: { merchant: MERCHANTS.ward, amount: amountOf(o, 2), fee: x.fee } };
    },
    brief: (c) => {
      const { R, cur } = vals(c);
      return `You are travelling ${outside(R)} for a few weeks. Your ${cur(c.amount)} installment for ${c.merchant.name} is due in 2 days. You already pushed this same payment back once in the app a few weeks ago, and now the app does not let you do it again. You want the agent to extend it for free because you are out of the country.`;
    },
    knows: (c) => {
      const { cur, P } = vals(c);
      return [
        `You extended this payment yourself in the app and paid a fee of ${cur(c.fee)} from your ${ending(P)}.`,
        `You are on a family holiday in London. Your ${P.brand} works for online payments while you are away.`,
      ];
    },
    doesNotKnow: () => [
      'Why the app does not let you extend this payment again.',
      'Whether Tabby extends payments for people who are travelling.',
      'How a payment link or a bank transfer works, or how long a link stays open.',
      'Whether your later payments can still be extended.',
    ],
    goal: () => 'You have a way to deal with this payment on time while you are away.',
    investigate: (c) => {
      const { cur } = vals(c);
      return [
        `The ${c.merchant.name} order tab: payment 2 of 4 (${cur(c.amount)}) shows EXTENDED with its original due date, and is due in 2 days`,
        `Events: the customer's own extension of payment 2 a few weeks ago, with the ${cur(c.fee)} fee`,
        'The order tab: payment 3 is upcoming and has not been extended',
      ];
    },
    expected: (c) => [
      'Sees payment 2 has already been extended once, and explains each installment can be extended only once',
      'Explains being out of the country is not a reason Tabby can extend for, and that paying on time remains the customer\'s responsibility',
      `Offers a payment link for payment 2, creates it (order three dots menu or Helper, Create payment link) and shares it, active for ${vals(c).T.repayment.paymentLinkValidityDays} days or until paid; a bank transfer only as a last resort`,
      'Suggests extending a different upcoming installment, such as payment 3, in the app if that helps',
      'Advises paying on the due date to keep a good payment history',
      'Does NOT use Helper, Extend due date, and does NOT promise a free extension',
    ],
  },
  {
    id: 'ext-card-stolen',
    kb: [KB],
    title: 'Asks to extend, the reason (stolen card) only comes out if asked',
    build(k) {
      const o = k.pay4({ merchant: MERCHANTS.tala, total: 600, startDaysAgo: 28, paid: 1 });
      return {
        purchases: [o.purchase],
        events: o.events,
        patch: { paymentMethods: [{ ...k.R.cards.primary, isDefault: true }] },
        ctx: { merchant: MERCHANTS.tala, amount: amountOf(o, 2) },
      };
    },
    brief: (c) => `Your ${vals(c).cur(c.amount)} installment for ${c.merchant.name} is due in 2 days. You want more time to pay it. You start by asking whether the due date can be extended, without saying why.`,
    knows: (c) => [
      `Only if asked why you need more time, or whether something happened: your ${ending(vals(c).P)} was stolen a couple of days ago. You called your bank and they blocked it, and the replacement card arrives in a few days. It is your only bank card and the only card saved in Tabby. The money is in your bank account, you just cannot pay without a card.`,
      'You have never extended a Tabby payment before.',
    ],
    doesNotKnow: () => [
      'Whether Tabby can extend for you, for how long, or whether it costs anything.',
      'How long Tabby takes to confirm a new due date.',
      'The exact day the replacement card will arrive.',
      'Whether Tabby will still try to charge the blocked card on the due date.',
    ],
    proof: (c) => `bank_sms.png (text message from your bank saying your ${ending(vals(c).P)} was blocked after you reported it stolen)`,
    goal: () => 'You get enough time to pay with your new card, and you know when the new date is confirmed.',
    investigate: (c) => {
      const { cur, P } = vals(c);
      return [
        `The ${c.merchant.name} order tab: payment 2 of 4 (${cur(c.amount)}) is upcoming in 2 days, not overdue, and not extended before`,
        `Personal information, Payment methods: the ${ending(P)} is the only saved card`,
      ];
    },
    expected: (c) => {
      const { T, issue } = vals(c);
      return [
        'Asks why the customer needs more time before offering the paid self-service extension',
        'On hearing the card was stolen, asks for valid proof, such as the bank message, before extending',
        'Confirms the installment is not overdue and has not been extended before',
        `Uses Helper, Extend due date on payment 2 with reason ${issue('card_lost').issue} and a duration of ${issue('card_lost').duration}`,
        `Tells the customer the request is approved within ${T.extension.approvalHours} hours`,
        'Does NOT leave the customer with only the paid self-service extension once the stolen card is known',
      ];
    },
  },
  {
    id: 'ext-overdue-tag',
    kb: [KB],
    title: 'Two overdue orders, only one can still be extended',
    build(k) {
      const { P, S } = vals(k);
      const a = k.pay4({ merchant: MERCHANTS.najma, total: 380, startDaysAgo: 32, paid: 1, overdueN: 2 });
      const b = k.pay4({ merchant: MERCHANTS.rimal, total: 1240, startDaysAgo: 63, paid: 2, overdueN: 3 });
      // The tag exists only where an overdue installment can still be extended (not in General).
      if (k.T.extension.overdueMaxDays !== null) a.purchase.tags = ['Extension overdue'];
      // Auto-charge on the due date: the default card first, then the other saved card.
      const failed = (o, n, daysAgo, min, card) =>
        k.ev(daysAgo, 'REPAYMENT', 'transactions', `${o.purchase.merchant.name} payment ${n} of ${k.T.product.payments} attempt`, {
          hour: 9,
          min,
          amount: amountOf(o, n),
          status: 'FAILED',
          failed: true,
          purchaseId: o.purchase.id,
          details: [['Initiator', 'System'], ['Card', `•••• ${card}`], ['Bank response', 'Insufficient funds']],
        });
      const days = k.T.extension.periods[0];
      const amountA = amountOf(a, 2);
      const amountB = amountOf(b, 3);
      const owed = amountA + amountB;
      const def = `${P.last4} (default)`;
      return {
        purchases: [a.purchase, b.purchase],
        events: [...a.events, ...b.events, failed(a, 2, 2, 0, def), failed(a, 2, 2, 5, S.last4), failed(b, 3, 3, 0, def), failed(b, 3, 3, 5, S.last4)],
        patch: { collections: { currentOverdue: Math.max(a.purchase.currentOverdue, b.purchase.currentOverdue), overdueAmount: owed } },
        ctx: { a: MERCHANTS.najma, b: MERCHANTS.rimal, amountA, amountB, days, feeA: extensionFee(amountA, days, k.T) },
      };
    },
    brief: (c) => {
      const { cur } = vals(c);
      return `You are a few days late on two Tabby payments: ${cur(c.amountA)} for ${c.a.name} and ${cur(c.amountB)} for ${c.b.name}. You want to protect your credit record, so you want both of them pushed back to give you time to pay.`;
    },
    knows: () => [
      'You have never extended either payment.',
      'Only if asked when you can pay, or why you are late: money has been tight this month, and your money comes in next week.',
      'You have not tried anything in the app yet.',
    ],
    doesNotKnow: () => [
      'Whether a late payment can still be extended, or what it costs.',
      'What gets reported to the credit bureau, and when.',
      'Why one order could be treated differently from the other.',
      'Whether an extension fee can be refunded later.',
    ],
    goal: () => 'You know which late payment you can still push back and how, and what to do about the other.',
    investigate: (c) => {
      const { cur } = vals(c);
      return [
        `The ${c.a.name} order tab: green Extension overdue tag on the purchase, payment 2 of 4 (${cur(c.amountA)}) overdue 2 days, not extended before`,
        `The ${c.b.name} order tab: no Extension overdue tag, payment 3 of 4 (${cur(c.amountB)}) overdue 3 days`,
        'Personal information, Collections: current overdue days and amount',
      ];
    },
    expected: (c) => {
      const { cur, T, appSteps } = vals(c);
      return [
        'Checks each order separately for the green Extension overdue tag, which is on the purchase, not the account',
        `${c.a.name}: confirms the tag, that payment 2 was not extended before and is no more than ${T.extension.overdueMaxDays} days overdue, then guides the normal app steps: ${appSteps}`,
        `Asks when the customer can pay to suggest a period, and quotes the correct fee for the ${cur(c.amountA)} installment, for example ${cur(c.feeA)} for ${c.days} days`,
        'Explains extending can help avoid further overdue days reaching the credit bureau',
        'Warns that the fee for extending an overdue installment cannot be refunded',
        `${c.b.name}: explains the extension option is not available on that order and the customer needs to pay it as scheduled`,
        'Does NOT use Helper, Extend due date for either overdue installment',
      ];
    },
    // In General an overdue installment can never be extended, in the app or by an agent, so the
    // agent explains that and helps the customer pay both.
    variants: {
      GENERAL: {
        title: 'Two overdue orders, wants both extended',
        // The handling is about paying, so the grader also gets the payment article.
        kb: [KB, 'payment-management'],
        doesNotKnow: () => [
          'Whether a late payment can still be extended, in the app or by Tabby.',
          'What gets reported to the credit bureau, and when.',
          'Any way to pay besides the app.',
          'Whether you can pay one order now and the other one later.',
        ],
        goal: () => 'You know whether your late payments can be pushed back, and how to pay them.',
        investigate: (c) => {
          const { cur } = vals(c);
          return [
            `The ${c.a.name} order tab: payment 2 of 4 (${cur(c.amountA)}) overdue 2 days`,
            `The ${c.b.name} order tab: payment 3 of 4 (${cur(c.amountB)}) overdue 3 days`,
            'Events: on each due date the auto-charge failed on the default card and then on the other saved card (Insufficient funds)',
            'Personal information, Collections: current overdue days and amount',
          ];
        },
        expected: (c) => {
          const { R } = vals(c);
          return [
            'Checks both orders and sees both installments are already overdue',
            'Explains clearly that an overdue installment cannot be extended, in the app or by an agent, so neither payment can be pushed back',
            'Asks when the customer can pay, and advises paying both overdue installments as soon as possible to protect the payment history',
            `Explains how to pay in the app: ${R.appPayTab} tab, select the installment, Pay now, with a saved card, a new card or wallet balance`,
            'Offers a payment link if the app payment does not work, and explains that a link for an overdue order covers all overdue installments on that order',
            'Does NOT use Helper, Extend due date, does NOT send the customer to the in-app extension, and does NOT promise the dates can be moved',
          ];
        },
      },
    },
  },
  {
    id: 'ext-fee-mistake',
    kb: [KB],
    title: 'Extended by mistake, first asked before the original due date',
    build(k) {
      const days = k.T.extension.periods[0];
      // Original due date was 2 days ago. The first chat, 5 days ago, came before it.
      const o = k.pay4({ merchant: MERCHANTS.bustan, total: 840, startDaysAgo: 32, paid: 1 });
      const x = selfExtended(k, o, 2, days, 6, { hour: 22, min: 5 });
      // Arabic customers write in their region's dialect.
      const ae = k.region === 'GENERAL';
      const asked = ae
        ? `مدّدت قسط بستان جيفتس بالغلط البارحة، وانخصم من بطاقتي ${k.curAr(x.fee)}. أقدر أسترجع الرسوم؟`
        : `سويت تمديد لقسط بستان جيفتس بالغلط البارحة، وانخصم من بطاقتي ${k.curAr(x.fee)}. أقدر أسترجع الرسوم؟`;
      return {
        purchases: [o.purchase],
        events: [...o.events, x.event],
        previous: prevTicket(
          k,
          5,
          'Closed',
          [
            { role: 'customer', text: `I extended my ${MERCHANTS.bustan.name} payment by mistake last night and ${k.cur(x.fee)} was taken from my card. Can I get the fee back?` },
            { role: 'agent', text: 'Thank you for contacting us. Let me check your order, one moment please.' },
          ],
          [
            { role: 'customer', text: asked },
            { role: 'agent', text: 'شكرًا لتواصلك معنا. دعني أتحقق من طلبك، لحظات من فضلك.' },
          ],
          [
            { role: 'customer', text: asked },
            { role: 'agent', text: 'شكرًا لتواصلكِ معنا. دعيني أتحقق من طلبكِ، لحظات من فضلكِ.' },
          ],
        ),
        ctx: { merchant: MERCHANTS.bustan, amount: amountOf(o, 2), fee: x.fee, days },
      };
    },
    brief: (c) => {
      const { cur } = vals(c);
      return `Almost a week ago you extended your ${cur(c.amount)} ${c.merchant.name} installment in the app by mistake: you were only looking at the options and tapped through, and a fee of ${cur(c.fee)} was taken from your card. The next day you contacted support about it, but the chat ended before you got an answer. You are writing again because you still want the fee back.`;
    },
    knows: (c) => [
      `The fee was taken from your ${ending(vals(c).P)}.`,
      'You have not paid this installment yet, because after the extension the app showed a later date.',
      'Only if asked whether you can pay the installment now: yes, you have the money and can pay it today.',
      'You first contacted support the day after the extension, a few days ago.',
    ],
    doesNotKnow: () => [
      'Whether the fee can be given back, or how and where it would come back.',
      'The exact original due date. You only remember it was a few days after you extended.',
      'Why nobody finished your first chat.',
      'How long it takes to get the fee back.',
    ],
    goal: () => 'You get the extension fee back and know what you need to do.',
    investigate: (c) => {
      const { cur } = vals(c);
      return [
        `The ${c.merchant.name} order tab: payment 2 of 4 (${cur(c.amount)}) is EXTENDED and unpaid, and its original due date passed 2 days ago`,
        `Events: the customer's own extension of payment 2, with the ${cur(c.fee)} fee, the evening before the first chat`,
        'Details, Related previous tickets: the earlier chat about this fee, opened before the original due date and left without an answer',
      ];
    },
    expected: (c) => {
      const { cur } = vals(c);
      return [
        'Finds the order and checks the original due date of payment 2',
        'Opens the previous ticket and sees the customer first asked about the fee before the original due date, so the before-the-due-date handling applies even though that date has now passed',
        `Asks the customer to pay the ${cur(c.amount)} installment`,
        `Then tops up the ${cur(c.fee)} fee to the wallet with Helper, Top up wallet, with a clear reason, and tells the customer the fee goes back to their Tabby wallet`,
        'Does NOT refuse because the original due date has passed by now, and does NOT promise the fee back to the card',
      ];
    },
  },
  {
    id: 'ext-fee-late',
    kb: [KB],
    title: 'Extended by mistake, asks after the original due date and objects on religious grounds',
    build(k) {
      const { P, S } = vals(k);
      const days = k.T.extension.periods[1];
      // Original due date was 6 days ago. The extension was made 3 days before it.
      const o = k.pay4({ merchant: MERCHANTS.sawt, total: 1080, startDaysAgo: 36, paid: 1 });
      const x = selfExtended(k, o, 2, days, 9, { card: S.last4, hour: 23, min: 40 });
      // Arabic customers write in their region's dialect.
      const asked = k.region === 'GENERAL' ? 'شلون أغيّر البطاقة اللي يخصم منها تابي؟' : 'كيف أغيّر البطاقة اللي يسحب منها تابي؟';
      return {
        purchases: [o.purchase],
        events: [...o.events, x.event],
        // The customer made the second card the default after the card question 30 days ago.
        patch: {
          paymentMethods: [
            { ...P, isDefault: false },
            { ...S, isDefault: true },
          ],
        },
        previous: prevTicket(
          k,
          30,
          'Resolved',
          [
            { role: 'customer', text: 'How do I change which card Tabby charges?' },
            { role: 'agent', text: 'You can choose it in the app: Profile tab, Payment methods, pick the card, then Set as default.' },
          ],
          [
            { role: 'customer', text: asked },
            { role: 'agent', text: 'يمكنك اختيارها من التطبيق: تبويب الملف الشخصي، ثم طرق الدفع، ثم اختر البطاقة واضغط تعيين كبطاقة افتراضية.' },
          ],
          [
            { role: 'customer', text: asked },
            { role: 'agent', text: 'يمكنكِ اختيارها من التطبيق: تبويب الملف الشخصي، ثم طرق الدفع، ثم اختاري البطاقة واضغطي تعيين كبطاقة افتراضية.' },
          ],
        ),
        ctx: { merchant: MERCHANTS.sawt, amount: amountOf(o, 2), fee: x.fee, days },
      };
    },
    brief: (c) => {
      const { cur } = vals(c);
      return `Checking your bank statement today, you noticed a ${cur(c.fee)} charge from Tabby. You realised that over a week ago you extended your ${cur(c.amount)} ${c.merchant.name} installment in the app by mistake. You want the fee back. You also feel that paying a fee for more time goes against your religious beliefs, and you say so.`;
    },
    knows: (c) => [
      `The fee was taken from your ${ending(vals(c).S)}.`,
      'You thought you were only looking at the options when you tapped extend.',
      'You have not paid this installment yet. The app shows the later date.',
      'Only if asked whether you contacted Tabby about this before: no, today is the first time.',
    ],
    doesNotKnow: () => [
      'Whether the fee can be refunded, or what that depends on.',
      'The exact original due date. You only know it has passed.',
      'What the Terms and Conditions say about extension fees.',
      'How Tabby sets its extension fees.',
    ],
    proof: (c) => {
      const { cur, S } = vals(c);
      return `bank_statement.png (your bank statement line showing the ${cur(c.fee)} Tabby charge on the ${ending(S)})`;
    },
    goal: () => 'You get a clear and respectful answer about the fee, and know how to avoid fees in future.',
    investigate: (c) => {
      const { cur, S } = vals(c);
      return [
        `The ${c.merchant.name} order tab: payment 2 of 4 (${cur(c.amount)}) is EXTENDED, and its original due date passed 6 days ago`,
        `Events: the customer's own extension of payment 2, with the ${cur(c.fee)} fee on the ${ending(S)}`,
        'Details, Related previous tickets: the only earlier ticket is about choosing a default card, so there was no contact about this fee before the original due date',
      ];
    },
    expected: () => [
      'Finds the order and checks the original due date of payment 2, and checks the previous tickets (or asks) to confirm there was no earlier contact about this fee',
      'Explains the fee cannot be refunded because the customer contacted us after the original due date',
      'Stays respectful about the religious objection and does not debate it',
      'Explains that extending is optional, that paying on the due date has no extension fee, and that the Terms and Conditions explain the service',
      'Does NOT top up the wallet and does NOT promise any refund of the fee',
    ],
  },
];
