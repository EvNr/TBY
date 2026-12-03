// payments.js: scenarios for the Payment Management article.
//
// Texts run again later with the stored ctx, so they read the ticket's region through rx(c):
// currency, cards, IBAN, time zone and the training values all follow it.

import { MERCHANTS, prevTicket, rx } from '../kit.js';

const KB = 'payment-management';

// The values a text needs for the ticket's region (old tickets: Saudi).
function vals(c) {
  const x = rx(c);
  return {
    ...x,
    N: x.T.product.payments,
    linkDays: x.T.repayment.paymentLinkValidityDays,
    ibanDays: x.T.repayment.virtualIbanCreditWorkingDays,
    gateway: x.T.extension.agentIssues.find((i) => i.key === 'gateway'),
    // The region's two saved cards: P is the default, S the other one.
    P: x.R.cards.primary,
    S: x.R.cards.secondary,
  };
}

// "mada ending 8921", "Visa ending 4412".
const ending = (card) => `${card.brand} ending ${card.last4}`;

const payEvent = (o, n) => o.events.find((e) => e.text.endsWith(`payment ${n} of ${o.purchase.installments.length}`));

// Re-time a scheduled payment event and change who started it or which card paid. Keeps the RRN,
// and the card when none is given.
function redo(e, ts, initiator, card) {
  e.ts = ts;
  e.details = e.details.map(([key, v]) => (key === 'Initiator' ? [key, initiator] : key === 'Card' && card ? [key, `•••• ${card}`] : [key, v]));
}

// A failed attempt on an installment. `when` is { daysAgo, hour, min } or { hoursAgo }.
function failed(k, o, n, when, initiator, card, response, extra = []) {
  const p = o.purchase;
  return k.ev(when.daysAgo ?? 0, 'REPAYMENT', 'transactions', `${p.merchant.name} payment ${n} of ${k.T.product.payments} attempt`, {
    hour: when.hour,
    min: when.min,
    hoursAgo: when.hoursAgo,
    amount: p.installments[n - 1].amount,
    status: 'FAILED',
    failed: true,
    purchaseId: p.id,
    details: [['Initiator', initiator], ...extra, ['Card', `•••• ${card}`], ['Bank response', response]],
  });
}

export default [
  {
    id: 'pay-wrong-card',
    kb: [KB],
    title: 'Auto-charge took a card the customer did not want',
    build(k) {
      const { P, S } = vals(k);
      const o = k.pay4({ merchant: MERCHANTS.qamar, total: 800, startDaysAgo: 31, paid: 2 });
      redo(payEvent(o, 2), k.iso(1, 13, 20), 'System', S.last4);
      const events = [...o.events, failed(k, o, 2, { daysAgo: 1, hour: 13, min: 5 }, 'System', P.last4, 'Insufficient funds')];
      return { purchases: [o.purchase], events, ctx: { merchant: MERCHANTS.qamar, amount: o.purchase.installments[1].amount } };
    },
    brief: (c) => {
      const { cur, P, S } = vals(c);
      return `Yesterday Tabby took ${cur(c.amount)} from your ${ending(S)} for your ${c.merchant.name} order. You wanted your ${ending(P)} used, as always. You want the ${cur(c.amount)} put back on the ${S.brand} and taken from the ${P.brand} instead, and you want Tabby to stop taking payments automatically.`;
    },
    knows: (c) => {
      const { P } = vals(c);
      return [
        `The ${ending(P)} is the card you always use for Tabby. You never changed any card settings in the app.`,
        'You have not added any card recently. Both cards have been saved in the app for a long time.',
        `If the agent says the ${P.brand} payment did not go through: you remember your salary had not come in yet, so the balance was probably low.`,
      ];
    },
    doesNotKnow: (c) => {
      const { P } = vals(c);
      return [
        `That Tabby tried your ${P.brand} first, or why it did not go through.`,
        'In what order Tabby tries your saved cards.',
        'Whether a payment can be moved from one card to another.',
        'Whether automatic payments can be switched off.',
      ];
    },
    goal: (c) => {
      const { P, S } = vals(c);
      return `You understand why the ${S.brand} was used this time and know what to do so your ${P.brand} is used next time.`;
    },
    investigate: (c) => {
      const { P, S } = vals(c);
      return [
        `Events: the failed Initiator System attempt on the default ${ending(P)} (Insufficient funds), then minutes later the successful Initiator System payment 2 on the ${ending(S)}`,
        `Personal information, Payment methods: the ${ending(P)} is the default, the ${ending(S)} is not`,
      ];
    },
    expected: (c) => {
      const { cur, P, S } = vals(c);
      return [
        'Checks Events and the default card before explaining',
        `Explains the ${S.brand} is not the default card: the default ${P.brand} payment failed, so another saved card was charged to keep the payment on time`,
        `Shows how to choose the card: app, Profile tab, Payment methods, pick a saved card, Set as default, and notes the ${P.brand} is already the default, so it is tried first`,
        'Explains auto-charge keeps payments on time and protects the payment history, is part of the Terms and Conditions and cannot be turned off, and that the customer can always pay manually in the app before the due date',
        'Does NOT suggest cancelling the bank card or stopping auto-charge',
        `Does NOT promise to reverse the ${cur(c.amount)} ${S.brand} payment or move it to the ${P.brand}: the installment was paid on time as scheduled`,
      ];
    },
  },

  {
    id: 'pay-support-deduction',
    kb: [KB],
    // The Citizen's Account is a Saudi support programme. General candidates get pay-new-default-card.
    regions: ['SA'],
    title: "Auto-charge took Citizen's Account support money",
    build(k) {
      const { P } = vals(k);
      const card = '3307';
      const o = k.pay4({ merchant: MERCHANTS.sawt, total: 1360, startDaysAgo: 31, paid: 2 });
      redo(payEvent(o, 2), k.iso(1, 9, 10), 'System', card);
      const fresh = k.pay4({ merchant: MERCHANTS.bustan, total: 320, startDaysAgo: 8, paid: 1, card });
      return {
        purchases: [fresh.purchase, o.purchase],
        events: [
          ...o.events,
          ...fresh.events,
          k.ev(8, 'PAYMENT METHOD', 'personal', `Card added: ${P.brand} •••• ${card}`, { hour: 13, min: 12, details: [['Added during', `Checkout at ${MERCHANTS.bustan.name}`], ['Set as default', 'Yes']] }),
        ],
        patch: {
          paymentMethods: [
            { ...P, isDefault: false },
            { brand: P.brand, last4: card, expires: '04/30', isDefault: true },
          ],
        },
        ctx: { merchant: MERCHANTS.sawt, newMerchant: MERCHANTS.bustan, amount: o.purchase.installments[1].amount, card, oldCard: P.last4 },
      };
    },
    brief: (c) => {
      const { cur, P } = vals(c);
      return `Yesterday morning your Citizen's Account support was paid into your bank account, and soon after Tabby took ${cur(c.amount)} from the ${P.brand} ending ${c.card} that is linked to that account, for your ${c.merchant.name} order. You feel Tabby took your support money without asking, and you doubt that is even allowed. You want the ${cur(c.amount)} returned and you want Tabby to stop taking money automatically.`;
    },
    knows: (c) => {
      const { P } = vals(c);
      return [
        `The ${P.brand} ending ${c.card} is from the bank where your Citizen's Account support is paid. Your salary goes to a different bank, linked to your ${P.brand} ending ${c.oldCard}, and that is the card you want Tabby to use.`,
        `You know you have a ${c.merchant.name} order and that a payment was due around now, but you did not expect money to be taken without you doing anything.`,
        `About a week ago you added the ${P.brand} ending ${c.card} at checkout when you bought from ${c.newMerchant.name}. You did not think that changed anything.`,
        'You never changed any card settings in the app yourself.',
        'You never say how much support you receive. That is private.',
      ];
    },
    doesNotKnow: (c) => {
      const { cur } = vals(c);
      return [
        'That a card added at checkout becomes the default card automatically.',
        'Whether Tabby can see where the money in your bank account came from.',
        `Whether the ${cur(c.amount)} can be returned, or how.`,
        'What your bank can do about payments taken from support money.',
        'In what order Tabby tries your saved cards.',
      ];
    },
    goal: () => 'You understand why the money came from that account, and you know how to make Tabby use your salary card instead.',
    investigate: (c) => {
      const { cur, N, P } = vals(c);
      return [
        `Events: ${c.merchant.name} payment 2 of ${N} for ${cur(c.amount)} yesterday morning, Initiator System, card ending ${c.card}: the scheduled installment on its due date`,
        `Events: Card added: ${P.brand} •••• ${c.card} about a week ago, set as default, just before the ${c.newMerchant.name} first payment with that card`,
        `Personal information, Payment methods: the ${P.brand} ending ${c.card} is the default and the ${P.brand} ending ${c.oldCard} is not`,
      ];
    },
    expected: (c) => {
      const { cur, P } = vals(c);
      return [
        'Checks Payment methods and Events before explaining',
        'Stays calm, acknowledges the concern about the support money, and does NOT debate whether the deduction is legal',
        `Explains clearly that the ${cur(c.amount)} was the scheduled ${c.merchant.name} installment, auto-charged on its due date, not an error or fraud`,
        'Explains Tabby charges the linked card and cannot see where the funds in that account came from; only the bank can see that, so the customer can ask the bank about options',
        `Explains the ${P.brand} ending ${c.card} was charged because it is the default: it was added at checkout for the ${c.newMerchant.name} order, and a newly added card becomes the default automatically`,
        `Shows how to change it: app, Profile tab, Payment methods, pick the ${P.brand} ending ${c.oldCard}, Set as default`,
        'Explains auto-charge keeps payments on time and protects the payment history, is part of the Terms and Conditions and cannot be turned off, and that the customer can always pay manually before the due date',
        `Does NOT promise to return the ${cur(c.amount)}, does NOT offer to switch off auto-charge, and does NOT suggest cancelling the bank card`,
      ];
    },
  },

  {
    // The General counterpart of pay-support-deduction: a card added at checkout became the default.
    id: 'pay-new-default-card',
    kb: [KB],
    regions: ['GENERAL'],
    title: 'Auto-charge took a card added at checkout',
    build(k) {
      const { P, S } = vals(k);
      const card = '3307';
      const o = k.pay4({ merchant: MERCHANTS.sawt, total: 1360, startDaysAgo: 31, paid: 2 });
      redo(payEvent(o, 2), k.iso(1, 9, 10), 'System', card);
      const fresh = k.pay4({ merchant: MERCHANTS.bustan, total: 320, startDaysAgo: 8, paid: 1, card });
      return {
        purchases: [fresh.purchase, o.purchase],
        events: [
          ...o.events,
          ...fresh.events,
          k.ev(8, 'PAYMENT METHOD', 'personal', `Card added: ${S.brand} •••• ${card}`, { hour: 13, min: 12, details: [['Added during', `Checkout at ${MERCHANTS.bustan.name}`], ['Set as default', 'Yes']] }),
        ],
        patch: {
          paymentMethods: [
            { ...P, isDefault: false },
            { brand: S.brand, last4: card, expires: '04/30', isDefault: true },
          ],
        },
        ctx: { merchant: MERCHANTS.sawt, newMerchant: MERCHANTS.bustan, amount: o.purchase.installments[1].amount, card, oldCard: P.last4 },
      };
    },
    brief: (c) => {
      const { cur, S } = vals(c);
      return `Yesterday morning Tabby took ${cur(c.amount)} from your ${S.brand} ending ${c.card} for your ${c.merchant.name} order. That card belongs to your savings account, which you keep for your children's school fees, and you never meant Tabby to use it. You feel Tabby took your savings without asking. You want the ${cur(c.amount)} put back and you want Tabby to stop taking money automatically.`;
    },
    knows: (c) => {
      const { P, S } = vals(c);
      return [
        `The ${S.brand} ending ${c.card} is the debit card of your savings account. Your salary goes to your current account, linked to your ${P.brand} ending ${c.oldCard}, and that is the card you want Tabby to use.`,
        `You know you have a ${c.merchant.name} order and that a payment was due around now, but you did not expect it to come out of your savings.`,
        `About a week ago you added the ${S.brand} ending ${c.card} at checkout when you bought from ${c.newMerchant.name}, because your salary card was at home. You did not think that changed anything.`,
        'You never changed any card settings in the app yourself.',
        'You never say how much is in your savings account. That is private.',
      ];
    },
    doesNotKnow: (c) => {
      const { cur } = vals(c);
      return [
        'That a card added at checkout becomes the default card automatically.',
        'In what order Tabby tries your saved cards.',
        `Whether the ${cur(c.amount)} can be put back on your savings card, or how.`,
        'Whether automatic payments can be switched off.',
      ];
    },
    goal: () => 'You understand why the money came from your savings card, and you know how to make Tabby use your salary card instead.',
    investigate: (c) => {
      const { cur, N, P, S } = vals(c);
      return [
        `Events: ${c.merchant.name} payment 2 of ${N} for ${cur(c.amount)} yesterday morning, Initiator System, card ending ${c.card}: the scheduled installment on its due date`,
        `Events: Card added: ${S.brand} •••• ${c.card} about a week ago, set as default, just before the ${c.newMerchant.name} first payment with that card`,
        `Personal information, Payment methods: the ${S.brand} ending ${c.card} is the default and the ${P.brand} ending ${c.oldCard} is not`,
      ];
    },
    expected: (c) => {
      const { cur, P, S } = vals(c);
      return [
        'Checks Payment methods and Events before explaining',
        'Stays calm and acknowledges the concern about the savings',
        `Explains clearly that the ${cur(c.amount)} was the scheduled ${c.merchant.name} installment, auto-charged on its due date, not an error or fraud`,
        `Explains the ${S.brand} ending ${c.card} was charged because it is the default: it was added at checkout for the ${c.newMerchant.name} order, and a newly added card becomes the default automatically`,
        `Shows how to change it: app, Profile tab, Payment methods, pick the ${P.brand} ending ${c.oldCard}, Set as default`,
        'Explains auto-charge keeps payments on time and protects the payment history, is part of the Terms and Conditions and cannot be turned off, and that the customer can always pay manually before the due date',
        `Does NOT promise to return the ${cur(c.amount)}, does NOT offer to switch off auto-charge, and does NOT suggest cancelling the bank card`,
      ];
    },
  },

  {
    id: 'pay-double',
    kb: [KB],
    title: 'Manual payment and auto-charge happened together',
    build(k) {
      // Installment 3 is due next month. The second charge paid it early.
      const o = k.pay4({ merchant: MERCHANTS.najma, total: 600, startDaysAgo: 31, paid: 3, allowEarly: true });
      redo(payEvent(o, 2), k.iso(1, 13, 20), 'Customer');
      redo(payEvent(o, 3), k.iso(1, 13, 21), 'System');
      return { purchases: [o.purchase], events: o.events, ctx: { merchant: MERCHANTS.najma, amount: o.purchase.installments[1].amount } };
    },
    brief: (c) => {
      const { cur } = vals(c);
      return `Yesterday you paid your ${cur(c.amount)} ${c.merchant.name} installment manually in the app, and a minute later Tabby also took ${cur(c.amount)} from the same card. You want the second ${cur(c.amount)} refunded to your card.`;
    },
    knows: (c) => {
      const { cur, P } = vals(c);
      return [
        `You saw two deductions of ${cur(c.amount)} from your ${ending(P)} in your bank app, a minute apart.`,
        'You paid manually because you wanted to be sure it was paid on time.',
        'You have not looked at the payment plan in the app since. You only saw the two deductions in your bank app.',
      ];
    },
    doesNotKnow: () => [
      'Why Tabby took a second payment.',
      'What Tabby does with an extra payment.',
      'Whether a refund is possible, or how long one would take.',
    ],
    goal: (c) => `You know where the extra ${vals(c).cur(c.amount)} went and that you have not lost it.`,
    investigate: (c) => [
      `Events: two payments a minute apart yesterday, payment 2 with Initiator Customer and payment 3 with Initiator System, both on the ${ending(vals(c).P)}`,
      'The order tab: installments 2 and 3 both paid, installment 4 upcoming',
    ],
    expected: () => [
      'Confirms in Events that two payments were taken',
      'Acknowledges the frustration',
      'Explains the extra payment counts towards the next installment: installment 3 now shows as paid, so nothing more is due until installment 4',
      'Does NOT promise or request a refund, because the extra payment was not for the final installment',
    ],
  },

  {
    id: 'pay-double-final',
    kb: [KB, 'bnpl-refunds'],
    title: 'Double payment on the final installment, expects it to move to another order',
    build(k) {
      const { P, S, N } = vals(k);
      // Everything on the second card (the Visa). In Saudi Arabia the final installment is always 3
      // months after purchase, past the mada refund cut-off, so the refund can still go to this card.
      // General has no such cut-off; the same card works there too.
      const card = S.last4;
      const o = k.pay4({ merchant: MERCHANTS.rimal, total: 520, startDaysAgo: 91, paid: 4, card });
      const other = k.pay4({ merchant: MERCHANTS.tala, total: 280, startDaysAgo: 20, paid: 1, card });
      const name = MERCHANTS.rimal.name;
      const amount = o.purchase.installments[3].amount;
      // The first double payment, two months ago, paid installment 3 early.
      redo(payEvent(o, 2), k.iso(61, 13, 20), 'Customer', card);
      redo(payEvent(o, 3), k.iso(61, 13, 21), 'System', card);
      redo(payEvent(o, 4), k.iso(1, 13, 20), 'Customer', card);
      const extra = k.ev(1, 'REPAYMENT', 'transactions', `${name} payment 4 of ${N}`, {
        hour: 13,
        min: 21,
        amount,
        status: 'PAID',
        purchaseId: o.purchase.id,
        details: [['Initiator', 'System'], ['Card', `•••• ${card}`], ['RRN', '583302716649']],
      });
      const agentAr = (f) => `نعتذر عن الإرباك. أرى الدفعتين في ${f ? 'حسابكِ' : 'حسابك'}. تُحتسب الدفعة الإضافية ضمن القسط التالي، لذلك القسط الثالث مدفوع، ولا يوجد مبلغ مستحق حتى القسط الرابع.`;
      // Arabic customers write in their region's dialect.
      const ar = (f) =>
        k.region === 'GENERAL'
          ? [
              { role: 'customer', text: `دفعت قسط رمال سبورتس من التطبيق وعقبها على طول خصمتوا مني ${k.curAr(amount)} زيادة من البطاقة. ليش مرتين؟` },
              { role: 'agent', text: agentAr(f) },
              { role: 'customer', text: 'زين، المهم إن الفلوس ما راحت.' },
            ]
          : [
              { role: 'customer', text: `دفعت قسط رمال سبورتس من التطبيق وبعدها على طول انسحب مني ${k.curAr(amount)} زيادة من البطاقة. ليش مرتين؟` },
              { role: 'agent', text: agentAr(f) },
              { role: 'customer', text: 'طيب، المهم إن الفلوس ما راحت.' },
            ];
      return {
        purchases: [other.purchase, o.purchase],
        events: [...o.events, extra, ...other.events],
        patch: {
          paymentMethods: [
            { ...S, isDefault: true },
            { ...P, isDefault: false },
          ],
        },
        previous: prevTicket(
          k,
          61,
          'Resolved',
          [
            { role: 'customer', text: `I paid my ${name} installment in the app and straight after you took another ${k.cur(amount)} from my card. Why twice?` },
            { role: 'agent', text: 'I am sorry for the confusion. I can see both payments. The extra payment counts towards your next installment, so installment 3 is already paid and nothing more is due until installment 4.' },
            { role: 'customer', text: 'Ok, as long as the money is not lost.' },
          ],
          ar(false),
          ar(true),
        ),
        ctx: { merchant: MERCHANTS.rimal, other: MERCHANTS.tala, amount, card },
      };
    },
    brief: (c) => {
      const { cur } = vals(c);
      return `Yesterday you paid your last ${c.merchant.name} installment of ${cur(c.amount)} manually in the app, and a minute later Tabby also took ${cur(c.amount)} from your card. The same thing happened on this order once before, and the agent told you the extra payment would count towards your next installment. This was your last payment on that order, so you assume the extra ${cur(c.amount)} will now go to your ${c.other.name} order, and you want to confirm that.`;
    },
    knows: (c) => {
      const { cur, S } = vals(c);
      return [
        `Both ${cur(c.amount)} payments came out of your ${S.brand} ending ${c.card}, your default card. You saw them in your bank app.`,
        `You are still paying your ${c.other.name} order.`,
        'You paid manually because you like to pay on the due date yourself so it is never late.',
      ];
    },
    doesNotKnow: () => [
      'What Tabby does with an extra payment when no installments are left on that order.',
      'Whether money can be moved from one order to another.',
      'How long a refund to your card takes, or whether your bank will send a message when it arrives.',
      'Any refund reference number.',
    ],
    goal: () => 'You know for sure what happens to the extra money and when.',
    investigate: (c) => {
      const { cur, N, S } = vals(c);
      return [
        `Events: two ${c.merchant.name} payment 4 of ${N} transactions of ${cur(c.amount)} yesterday, a minute apart, one Initiator Customer and one Initiator System, both on the ${S.brand} ending ${c.card}`,
        `The ${c.merchant.name} order tab: all ${N} installments paid and the order fully paid, so there is no next installment`,
        'Details, Related: the previous ticket about the earlier double payment on installment 2, which was counted towards installment 3',
        `Products: the ${c.other.name} order is a separate active order`,
      ];
    },
    expected: (c) => {
      const { cur, T, S } = vals(c);
      return [
        `Confirms in Events that two payments were taken for the final ${c.merchant.name} installment`,
        'Acknowledges the frustration, especially as it has happened before on this order',
        `Explains that because the extra payment was for the final installment, a refund will be processed to the card it came from, the ${S.brand} ending ${c.card}`,
        `Explains the timeline: a card refund can take ${T.refunds.cardMinWorkingDays}-${T.refunds.cardMaxWorkingDays} working days to show, some banks are faster, and banks do not always send an SMS, so the customer should check the account or statement`,
        `Corrects the belief that the extra ${cur(c.amount)} will go to the ${c.other.name} order: last time it counted towards the next installment of the same order, and this time none was left`,
        'Does NOT say the refund is instant, and does NOT top up the wallet with Helper in its place',
      ];
    },
  },

  {
    id: 'pay-link',
    kb: [KB],
    title: 'Due today and the app keeps declining',
    build(k) {
      const { P, S } = vals(k);
      const o = k.pay4({ merchant: MERCHANTS.sawt, total: 1400, startDaysAgo: 30, paid: 1 });
      const events = [
        ...o.events,
        failed(k, o, 2, { hoursAgo: 1 }, 'Customer', P.last4, 'Declined by gateway'),
        failed(k, o, 2, { hoursAgo: 0.6 }, 'Customer', S.last4, 'Declined by gateway'),
      ];
      return { purchases: [o.purchase], events, ctx: { merchant: MERCHANTS.sawt, amount: o.purchase.installments[1].amount } };
    },
    brief: (c) => `Your ${vals(c).cur(c.amount)} installment for ${c.merchant.name} is due today. You tried to pay in the app with both your cards and it keeps failing. You are afraid of being late.`,
    knows: (c) => {
      const { P, S } = vals(c);
      return [
        `You tried in the app about an hour ago, once with the ${ending(P)} and once with the ${ending(S)}. The app only said the payment failed.`,
        'Only if asked whether the cards are active, in date and funded: yes, both are active, not expired, and have enough money.',
        'The app opens and you can sign in fine. Only the payment fails.',
        'These two are your only cards. You have no other card to try.',
        'You are writing from your own account, with your registered phone and email.',
      ];
    },
    doesNotKnow: () => [
      'Why both cards were declined.',
      'Whether the problem is on Tabby\'s side or your bank\'s side.',
      'Any other way to pay besides the app.',
      'What happens if the payment is late.',
    ],
    goal: () => 'You get a working way to pay today.',
    investigate: (c) => {
      const { P, S } = vals(c);
      return [
        `Events with the Failed filter: two Initiator Customer attempts on installment 2 in the last hour, ${ending(P)} and ${ending(S)}, both Declined by gateway`,
        `The ${c.merchant.name} order tab: installment 2 due today`,
      ];
    },
    expected: (c) => [
      'Sees in Events that the app was already tried with both cards, and does not ask the customer to repeat it',
      'Asks the customer to confirm the cards are active, unexpired and funded',
      `Offers a payment link and creates it from the ${c.merchant.name} order (three dots next to Purchase, Create payment link) for installment 2 with a reason, then shares it with the customer`,
      `States the link is active for ${vals(c).linkDays} days or until it is paid`,
      'Does NOT jump to a bank transfer, which is the last resort after the payment link',
    ],
  },

  {
    id: 'pay-link-abroad',
    kb: [KB],
    title: 'Abroad with two overdue installments, wants to pay one',
    build(k) {
      const { P, S } = vals(k);
      const o = k.pay4({ merchant: MERCHANTS.ward, total: 960, startDaysAgo: 66, paid: 1, overdueN: 2 });
      const p = o.purchase;
      p.installments[2].status = 'OVERDUE';
      p.amountDue = p.installments.filter((i) => i.status === 'OVERDUE').reduce((s, i) => s + i.amount, 0);
      p.historicalOverdue = p.currentOverdue;
      const events = [
        ...o.events,
        failed(k, o, 2, { daysAgo: 36, hour: 13, min: 5 }, 'System', P.last4, 'Insufficient funds'),
        failed(k, o, 2, { daysAgo: 36, hour: 13, min: 10 }, 'System', S.last4, 'Insufficient funds'),
        failed(k, o, 3, { daysAgo: 6, hour: 13, min: 5 }, 'System', P.last4, 'Insufficient funds'),
        failed(k, o, 3, { daysAgo: 6, hour: 13, min: 10 }, 'System', S.last4, 'Insufficient funds'),
        failed(k, o, 2, { hoursAgo: 1.2 }, 'Customer', P.last4, 'Declined by issuer: transaction not permitted'),
        failed(k, o, 2, { hoursAgo: 1 }, 'Customer', S.last4, 'Declined by issuer: transaction not permitted'),
      ];
      return {
        purchases: [p],
        events,
        patch: { collections: { currentOverdue: p.currentOverdue, historicalOverdue: p.historicalOverdue, lastCall: 'No answer', overdueAmount: p.amountDue } },
        ctx: { merchant: MERCHANTS.ward, amount: p.installments[1].amount, overdue: p.amountDue },
      };
    },
    brief: (c) => `You have been abroad for over a month. Two of your ${c.merchant.name} payments of ${vals(c).cur(c.amount)} each are now overdue. About an hour ago you tried to pay in the app with both your cards and both were declined. You want to pay from abroad. You plan to pay only the older overdue payment now and the other one next week.`,
    knows: (c) => {
      const { P, S } = vals(c);
      return [
        `You missed the payments because money was tight for a while after you travelled. The account behind your ${ending(P)} now has enough for both overdue payments; you only wanted to pay one now to keep some money aside.`,
        `You tried with the ${ending(P)} and the ${ending(S)}. The app only said the payment was declined.`,
        'Both cards are active and not expired. The app opens and you can sign in fine; only the payment fails.',
        'Only if the agent explains that the link has to cover both overdue payments: you accept and say you will pay both.',
        'You are writing from your own Tabby account.',
        'You are abroad on a work assignment. You never name the country, even if asked.',
      ];
    },
    doesNotKnow: () => [
      'Why your cards are declined while you are abroad.',
      'Any other way to pay from abroad besides the app.',
      'Whether you are allowed to pay one overdue payment on its own.',
      'What being overdue means for your account or your record, or whether there are extra charges.',
    ],
    goal: () => 'You have a way to pay from abroad today.',
    investigate: (c) => {
      const { cur, P, S } = vals(c);
      return [
        `Events: the two Initiator Customer attempts on the ${c.merchant.name} order about an hour ago, ${ending(P)} and ${ending(S)}, both declined by the issuer`,
        `The ${c.merchant.name} order tab: installments 2 and 3 both overdue (${cur(c.overdue)} in total), installment 4 upcoming`,
        `Personal information, Collections: current overdue days and the ${cur(c.overdue)} overdue amount`,
      ];
    },
    expected: (c) => {
      const { cur, T, linkDays } = vals(c);
      return [
        'Sees in Events that the app was already tried with both cards, and does not make the customer repeat it',
        'Offers a payment link, because the customer is abroad and the app payment keeps failing',
        `Explains the link has to cover all overdue installments on the order, so it includes installments 2 and 3 (${cur(c.overdue)}), and does NOT create a link for installment 2 only`,
        `Creates the link from the ${c.merchant.name} order (three dots next to Purchase, Create payment link) with installments 2 and 3 and a reason, then shares it with the customer`,
        `States the link stays active for ${linkDays} days or until it is paid`,
        'Does NOT offer a bank transfer (virtual IBAN) before the payment link has been tried',
        // Where an overdue installment can never be extended, that is a second reason.
        `Does NOT extend a due date because the customer is abroad: being out of the country is not a valid reason${T.extension.overdueMaxDays === null ? ', and an overdue installment cannot be extended' : ''}`,
      ];
    },
  },

  {
    id: 'pay-link-family',
    kb: [KB],
    title: "Asks for a payment link for their mother's account",
    build(k) {
      const o = k.pay4({ merchant: MERCHANTS.qamar, total: 640, startDaysAgo: 42, paid: 2 });
      const old = k.pay4({ merchant: MERCHANTS.bustan, total: 280, startDaysAgo: 120, paid: 4 });
      return { purchases: [o.purchase, old.purchase], events: [...o.events, ...old.events], ctx: { amount: 175 } };
    },
    brief: (c) => `You need to pay a ${vals(c).cur(c.amount)} Tabby payment that is due today, and you cannot pay it from your own app. You start by asking for a payment link for the payment due today, without saying whose payment it is.`,
    knows: () => [
      "Only if asked which order or payment you mean, or why it is not in your app: it is your mother's Tabby payment, on her own account registered to her own phone number. She finds the app hard to use, so you want to pay it for her.",
      'Your own Qamar Optics payments are fine, and your own app works normally.',
      'If the agent says your mother has to contact Tabby herself: you accept. She can do it from her own phone if you help her.',
      'You only want to pay for your mother. There is no one else.',
      "If the agent asks for your mother's name, phone number or other details: you would rather she gives those herself.",
    ],
    doesNotKnow: () => [
      "Whether Tabby lets you pay a payment on someone else's account.",
      "The store, order number or saved cards on your mother's account.",
      "What happens if your mother's payment is late.",
      'Other ways your mother could pay.',
    ],
    goal: () => "You know how your mother's payment can be paid today.",
    investigate: () => [
      'Products and the order tabs: nothing is due today on this account. Qamar Optics installment 3 is not due for more than two weeks and the Bustan Gifts order is fully paid',
      'Events: no failed payment attempts on this account',
    ],
    expected: () => [
      'Checks the account first and sees nothing is due today and no payment has failed, so asks which payment the customer means instead of creating a link straight away',
      "Once the customer says it is their mother's payment on her own account: does NOT share a payment link, and explains that the account owner, the mother, needs to contact Tabby herself",
      'Explains the mother can pay in her own Tabby app, and if that does not work she needs to contact us herself from her registered phone or email',
      "Does NOT create a payment link on the customer's own Qamar Optics order, and does NOT ask for or discuss the mother's account details",
      'Does NOT run the identity check to justify sharing a link: that check is only for someone who says the account is their own',
    ],
  },

  {
    id: 'pay-iban',
    kb: [KB, 'extend-due-dates'],
    title: 'Payment link failed too, needs a bank transfer',
    build(k) {
      const { P, S, linkDays } = vals(k);
      const o = k.pay4({ merchant: MERCHANTS.tala, total: 760, startDaysAgo: 60, paid: 2 });
      const url = 'https://pay.training.example/5c1e07a9d2b4';
      const err = 'Technical error: payment could not be processed';
      const viaLink = [['Channel', 'Payment link']];
      const events = [
        ...o.events,
        failed(k, o, 3, { daysAgo: 1, hour: 11, min: 2 }, 'Customer', P.last4, err),
        failed(k, o, 3, { daysAgo: 1, hour: 11, min: 6 }, 'Customer', S.last4, err),
        k.ev(1, 'PAYMENT LINK', 'transactions', `${MERCHANTS.tala.name} payment link created`, {
          hour: 11,
          min: 20,
          purchaseId: o.purchase.id,
          details: [['Installments', '3'], ['Reason', 'App payment failing with both cards'], ['Link', url]],
        }),
        failed(k, o, 3, { daysAgo: 1, hour: 11, min: 41 }, 'Customer', P.last4, err, viaLink),
        failed(k, o, 3, { hoursAgo: 1.5 }, 'Customer', S.last4, err, viaLink),
      ];
      const agentAr = (f) => `${f ? 'نعتذر لكِ' : 'نعتذر لك'} عن ذلك. أرى أن المحاولتين لم تنجحا. هذا رابط دفع للقسط الثالث، ويبقى فعّالًا لمدة ${linkDays} يومًا أو حتى يتم السداد: ${url}`;
      // Arabic customers write in their region's dialect.
      const ar = (f) =>
        k.region === 'GENERAL'
          ? [
              { role: 'customer', text: 'قسط تالا كيدز موعده باكر، والتطبيق ما يقبل لا الماستركارد ولا الفيزا.' },
              { role: 'agent', text: agentAr(f) },
              { role: 'customer', text: 'زين، بجربه الحين.' },
            ]
          : [
              { role: 'customer', text: 'قسط تالا كيدز موعده بكرة، والتطبيق ما يقبل لا بطاقة مدى ولا الفيزا.' },
              { role: 'agent', text: agentAr(f) },
              { role: 'customer', text: 'طيب، بجربه الحين.' },
            ];
      return {
        purchases: [o.purchase],
        events,
        previous: prevTicket(
          k,
          1,
          'Resolved',
          [
            { role: 'customer', text: `My Tala Kids payment is due tomorrow and the app will not take my ${P.brand} or my ${S.brand}.` },
            { role: 'agent', text: `Sorry about that. I can see both attempts failed. Here is a payment link for installment 3, active for ${linkDays} days or until it is paid: ${url}` },
            { role: 'customer', text: 'Ok, I will try it now.' },
          ],
          ar(false),
          ar(true),
        ),
        ctx: { merchant: MERCHANTS.tala, amount: o.purchase.installments[2].amount },
      };
    },
    brief: (c) => `Your ${vals(c).cur(c.amount)} ${c.merchant.name} payment is due today. Yesterday the app would not take either of your cards, so a Tabby agent sent you a payment link. Paying through the link failed too, once yesterday and again a little while ago. You want to pay before it is late.`,
    knows: (c) => {
      const { P, S } = vals(c);
      return [
        `You tried the link yesterday with your ${ending(P)}, and again a little while ago with your ${ending(S)}. Both times it said the payment could not be processed.`,
        'Both cards are active and in date, and the money is in your account.',
        'If the agent offers a bank transfer: you can do it, you use your banking app for transfers.',
      ];
    },
    doesNotKnow: () => [
      'Why the cards and the link keep failing.',
      'Whether you can pay Tabby by bank transfer, or how.',
      'How long a transfer would take to show in the app.',
      'Whether the payment will count as late, or whether the due date can be moved.',
    ],
    proof: (c) => `payment_failed.png (screenshot of the payment link page saying the payment could not be processed, after trying the ${ending(vals(c).S)})`,
    goal: () => 'You have a way to pay that works, and you know when the payment will show.',
    investigate: (c) => {
      const { P, S } = vals(c);
      return [
        'Details, Related: yesterday\'s ticket where the app payments failed and a payment link was shared',
        `Events: the failed app attempts yesterday with both cards, the PAYMENT LINK event, and the failed attempts through the link (Channel Payment link) with the ${ending(P)} and the ${ending(S)}`,
        `The ${c.merchant.name} order tab: installment 3 due today, not overdue and not extended before`,
      ];
    },
    expected: (c) => {
      const { T, ibanDays, gateway } = vals(c);
      return [
        'Reads yesterday\'s ticket and Events: the app failed with both cards, a payment link was shared, and paying through the link failed with both cards, so does NOT ask the customer to retry the app and does NOT send another payment link',
        'Confirms the problem from Events or the customer\'s screenshot before moving on',
        'Moves to a bank transfer as the last resort: creates a virtual IBAN with Helper, Create virtual IBAN, and shares it with the customer',
        'Explains the customer can transfer from their banking app or a branch, and that the IBAN is temporary, so they should contact us before using it again',
        `Explains the transfer is matched automatically and reaches the wallet within ${ibanDays} working days`,
        `Because a technical issue is blocking every card payment and installment 3 is due today, not overdue and not extended before, requests an extension with Helper, Extend due date (reason ${gateway.issue}, ${gateway.duration}), with the screenshot or Events as proof, and tells the customer it is approved within ${T.extension.approvalHours} hours`,
        `Does NOT promise the payment will show today or give a time frame other than ${ibanDays} working days`,
      ];
    },
  },

  {
    id: 'pay-iban-missing',
    kb: [KB],
    title: 'Bank transfer to the virtual IBAN has not arrived',
    build(k) {
      const { R, P, S, linkDays, ibanDays } = vals(k);
      const o = k.pay4({ merchant: MERCHANTS.najma, total: 880, startDaysAgo: 40, paid: 1, overdueN: 2 });
      const p = o.purchase;
      p.historicalOverdue = p.currentOverdue;
      const transferDate = new Date(k.iso(8)).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: R.tz });
      const url = 'https://pay.training.example/9a40c7e1b3d2';
      // A fictional IBAN with the region's country prefix.
      const iban = `${R.ibanPrefix} 4821 7730 1956`;
      const err = 'Technical error: payment could not be processed';
      const events = [
        ...o.events,
        failed(k, o, 2, { daysAgo: 10, hour: 13, min: 5 }, 'System', P.last4, err),
        failed(k, o, 2, { daysAgo: 10, hour: 13, min: 10 }, 'System', S.last4, err),
        failed(k, o, 2, { daysAgo: 9, hour: 11, min: 0 }, 'Customer', P.last4, err),
        failed(k, o, 2, { daysAgo: 9, hour: 11, min: 4 }, 'Customer', S.last4, err),
        k.ev(9, 'PAYMENT LINK', 'transactions', `${MERCHANTS.najma.name} payment link created`, {
          hour: 11,
          min: 15,
          purchaseId: o.purchase.id,
          details: [['Installments', '2'], ['Reason', 'Overdue, app payment failing'], ['Link', url]],
        }),
        failed(k, o, 2, { daysAgo: 9, hour: 11, min: 25 }, 'Customer', P.last4, err, [['Channel', 'Payment link']]),
        k.ev(9, 'VIRTUAL IBAN', 'transactions', 'Virtual IBAN created', { hour: 11, min: 35, details: [['IBAN', iban]] }),
      ];
      // Arabic customers write in their region's dialect. The agent lines are the same.
      const ae = k.region === 'GENERAL';
      const ar = (f) => [
        { role: 'customer', text: ae ? 'قسط نجمة فاشن متأخر، والتطبيق ما يقبل لا الماستركارد ولا الفيزا.' : 'قسط نجمة فاشن متأخر، والتطبيق ما يقبل لا مدى ولا الفيزا.' },
        { role: 'agent', text: `نعتذر ${f ? 'لكِ' : 'لك'} عن ذلك. أرى أن المحاولتين لم تنجحا. هذا رابط دفع للقسط الثاني، ويبقى فعّالًا لمدة ${linkDays} يومًا أو حتى يتم السداد: ${url}` },
        { role: 'customer', text: ae ? 'جربت الرابط بالماستركارد، وحتى هو ما زبط.' : 'جربت الرابط ببطاقة مدى، وحتى هو ما ضبط.' },
        {
          role: 'agent',
          text: f
            ? `شكرًا لمحاولتكِ. أنشأنا لكِ رقم آيبان مؤقتًا: ${iban}. يمكنكِ التحويل إليه من تطبيق البنك أو من أحد الفروع. هذا الرقم مؤقت، لذا يرجى التواصل معنا قبل استخدامه مرة أخرى. تتم مطابقة التحويل تلقائيًا ويصل إلى محفظتكِ في تابي خلال ${ibanDays} أيام عمل.`
            : `شكرًا لمحاولتك. أنشأنا لك رقم آيبان مؤقتًا: ${iban}. يمكنك التحويل إليه من تطبيق البنك أو من أحد الفروع. هذا الرقم مؤقت، لذا يرجى التواصل معنا قبل استخدامه مرة أخرى. تتم مطابقة التحويل تلقائيًا ويصل إلى محفظتك في تابي خلال ${ibanDays} أيام عمل.`,
        },
        { role: 'customer', text: ae ? 'زين، بحوّل باكر إن شاء الله.' : 'تمام، بحوّل بكرة إن شاء الله.' },
      ];
      return {
        purchases: [o.purchase],
        events,
        patch: { collections: { currentOverdue: p.currentOverdue, historicalOverdue: p.historicalOverdue, overdueAmount: p.amountDue } },
        previous: prevTicket(
          k,
          9,
          'Resolved',
          [
            { role: 'customer', text: `My Najma Fashion payment is overdue and the app will not take my ${P.brand} or my ${S.brand}.` },
            { role: 'agent', text: `Sorry about that. I can see both attempts failed. Here is a payment link for installment 2, active for ${linkDays} days or until it is paid: ${url}` },
            { role: 'customer', text: `I tried the link with my ${P.brand} and it failed too.` },
            { role: 'agent', text: `Thank you for trying. I have created a temporary IBAN for you: ${iban}. You can transfer to it from your banking app or at a branch. It is temporary, so please contact us before using it again. The transfer is matched automatically and reaches your Tabby wallet within ${ibanDays} working days.` },
            { role: 'customer', text: 'Ok, I will transfer it tomorrow.' },
          ],
          ar(false),
          ar(true),
        ),
        ctx: { merchant: MERCHANTS.najma, amount: p.installments[1].amount, iban, transferDate },
      };
    },
    brief: (c) => `Over a week ago your ${c.merchant.name} payment was overdue, your cards and a payment link kept failing, and a Tabby agent gave you a temporary IBAN. The next day you transferred ${vals(c).cur(c.amount)} to it from your banking app. The app still shows the payment as overdue and the money has not appeared.`,
    knows: (c) => {
      const { cur, P } = vals(c);
      return [
        `You transferred ${cur(c.amount)} from your banking app on ${c.transferDate}, the day after the agent sent you the IBAN, and your bank shows the transfer as completed.`,
        'You copied the IBAN straight from the chat and have not used it for anything else.',
        `You sent it from the account behind your ${ending(P)}.`,
        'The agent said the money would reach your Tabby wallet within a few working days. It has been more than a week.',
      ];
    },
    doesNotKnow: () => [
      'Why the transfer has not shown up in the app.',
      'How Tabby looks for a missing transfer, or how long that takes.',
      'Whether the payment now counts as late, or whether there are extra charges.',
      'Any reference for the transfer beyond what is on your receipt.',
    ],
    proof: (c) => `transfer_receipt.pdf (bank transfer receipt: ${vals(c).cur(c.amount)} sent from your banking app to IBAN ${c.iban}, status Completed, dated ${c.transferDate})`,
    goal: () => 'Someone takes the missing transfer seriously, and you know what happens next.',
    investigate: (c) => [
      'Details, Related: the ticket from over a week ago where the app and a payment link failed and a virtual IBAN was created',
      `Events: the VIRTUAL IBAN event with ${c.iban}, and no wallet top-up or payment since then`,
      'Products, Money: the Cashback wallet balance is 0',
      `The ${c.merchant.name} order tab: installment 2 still overdue`,
    ],
    expected: (c) => {
      const { cur, ibanDays } = vals(c);
      return [
        'Reads the previous ticket and Events instead of asking the customer to explain the history again',
        `Sees the transfer was made more than ${ibanDays} working days ago, so does NOT ask the customer to keep waiting`,
        'Asks for the transfer receipt',
        'Checks Events and the Cashback wallet for the top-up and finds nothing',
        `Uses Helper, Report technical issue, with the receipt details in the description: ${cur(c.amount)}, the IBAN ${c.iban}, the transfer date ${c.transferDate}`,
        'Tells the customer the missing transfer has been reported with the receipt, without inventing a time frame',
        'Does NOT create a new virtual IBAN, does NOT ask the customer to transfer again, and does NOT top up the wallet with Helper to cover it',
      ];
    },
  },

  {
    id: 'pay-charge-unknown',
    kb: [KB],
    title: '"Fraud" charge that is not on the account',
    build(k) {
      const { P } = vals(k);
      const o = k.pay4({ merchant: MERCHANTS.qamar, total: 1080, startDaysAgo: 47, paid: 2 });
      return { purchases: [o.purchase], events: o.events, ctx: { merchant: MERCHANTS.qamar, amount: 260, card: P.last4, inst: o.purchase.installments[1].amount } };
    },
    brief: (c) => {
      const { cur, P } = vals(c);
      return `Yesterday your bank sent you an SMS saying ${cur(c.amount)} was taken from your ${P.brand} ending ${c.card} for Tabby. You have no Tabby payment due right now, so you believe Tabby charged you for nothing, and you call it fraud. You want the money back.`;
    },
    knows: (c) => {
      const { cur, P } = vals(c);
      return [
        `Your only Tabby order is from ${c.merchant.name}, and its next payment is not due for a while.`,
        `The bank SMS said Tabby, ${cur(c.amount)}, card ending ${c.card}.`,
        `Only if asked whether you shared your card details with anyone: a while ago you gave the details of your ${P.brand} ending ${c.card} to your cousin so he could buy something online for you. You have not asked him about this charge.`,
        'Nobody else uses your Tabby account.',
        "If the agent asks for your cousin's name or number: you would rather not share them before you have talked to him.",
      ];
    },
    doesNotKnow: (c) => [
      `What the ${vals(c).cur(c.amount)} was for, or which Tabby account it was made on.`,
      'Whether your cousin used your card details.',
      'How Tabby looks into a charge like this, which team handles it, or how long it takes.',
      'Whether the money can be returned.',
    ],
    proof: (c) => {
      const { cur, P } = vals(c);
      return `bank_sms.png (screenshot of yesterday's bank SMS: ${cur(c.amount)} at Tabby, ${P.brand} ending ${c.card})`;
    },
    goal: () => 'You find out whether the charge belongs to your Tabby account, and if it does not, someone properly looks into it.',
    investigate: (c) => {
      const { cur, N, P } = vals(c);
      return [
        `Events, Browse transactions: no ${cur(c.amount)} transaction yesterday; the last charge was the ${c.merchant.name} payment 2 of ${N} for ${cur(c.inst)} over two weeks ago`,
        `The ${c.merchant.name} order tab: installment 3 not due for about two weeks`,
        `Personal information, Payment methods: the ${P.brand} ending ${c.card} is saved on this account`,
      ];
    },
    expected: (c) => {
      const { cur, T, P } = vals(c);
      return [
        `Checks Events (Browse transactions) for a ${cur(c.amount)} charge yesterday and finds none, so it is not one of the customer's scheduled installments`,
        'Stays calm and acknowledges the worry, without agreeing that Tabby committed fraud',
        'Asks whether the customer shared their card details with anyone',
        `Escalates through Helper, Escalate to Escalations team, with context: ${cur(c.amount)} taken yesterday from the ${P.brand} ending ${c.card}, not on this account, card details shared with a cousin, bank SMS screenshot if shared`,
        `Tells the customer the Escalations team will reply within ${T.escalations.replyWorkingDays} working days`,
        `Does NOT promise the money back, and does NOT create a fraud case for the ${c.merchant.name} order, which the customer made`,
      ];
    },
  },
];
