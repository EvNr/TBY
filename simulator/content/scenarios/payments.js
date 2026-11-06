// payments.js: scenarios for the Payment Management article.

import { TRAINING as T } from '../training-config.js';
import { MERCHANTS, prevTicket } from '../kit.js';

const KB = 'payment-management';
const N = T.product.payments;
const linkDays = T.repayment.paymentLinkValidityDays;
const ibanDays = T.repayment.virtualIbanCreditWorkingDays;
const gateway = T.extension.agentIssues.find((i) => i.key === 'gateway');

const payEvent = (o, n) => o.events.find((e) => e.text.endsWith(`payment ${n} of ${N}`));

// Re-time a scheduled payment event and change who started it or which card paid. Keeps the RRN.
function redo(e, ts, initiator, card = '8921') {
  e.ts = ts;
  e.details = e.details.map(([key, v]) => (key === 'Initiator' ? [key, initiator] : key === 'Card' ? [key, `•••• ${card}`] : [key, v]));
}

// A failed attempt on an installment. `when` is { daysAgo, hour, min } or { hoursAgo }.
function failed(k, o, n, when, initiator, card, response, extra = []) {
  const p = o.purchase;
  return k.ev(when.daysAgo ?? 0, 'REPAYMENT', 'transactions', `${p.merchant.name} payment ${n} of ${N} attempt`, {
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
      const o = k.pay4({ merchant: MERCHANTS.qamar, total: 800, startDaysAgo: 31, paid: 2 });
      redo(payEvent(o, 2), k.iso(1, 13, 20), 'System', '4412');
      const events = [...o.events, failed(k, o, 2, { daysAgo: 1, hour: 13, min: 5 }, 'System', '8921', 'Insufficient funds')];
      return { purchases: [o.purchase], events, ctx: { merchant: MERCHANTS.qamar, amount: o.purchase.installments[1].amount } };
    },
    brief: (c) => `Yesterday Tabby took ${c.amount} SAR from your Visa ending 4412 for your ${c.merchant.name} order. You wanted your mada card used, as always. You want the ${c.amount} SAR put back on the Visa and taken from the mada instead, and you want Tabby to stop taking payments automatically.`,
    knows: () => [
      'The mada ending 8921 is the card you always use for Tabby. You never changed any card settings in the app.',
      'You have not added any card recently. Both cards have been saved in the app for a long time.',
      'If the agent says the mada payment did not go through: you remember your salary had not come in yet, so the balance was probably low.',
    ],
    doesNotKnow: () => [
      'That Tabby tried your mada first, or why it did not go through.',
      'In what order Tabby tries your saved cards.',
      'Whether a payment can be moved from one card to another.',
      'Whether automatic payments can be switched off.',
    ],
    goal: () => 'You understand why the Visa was used this time and know what to do so your mada is used next time.',
    investigate: () => [
      'Events: the failed Initiator System attempt on the default mada ending 8921 (Insufficient funds), then minutes later the successful Initiator System payment 2 on the Visa ending 4412',
      'Personal information, Payment methods: the mada ending 8921 is the default, the Visa ending 4412 is not',
    ],
    expected: (c) => [
      'Checks Events and the default card before explaining',
      'Explains the Visa is not the default card: the default mada payment failed, so another saved card was charged to keep the payment on time',
      'Shows how to choose the card: app, Profile tab, Payment methods, pick a saved card, Set as default, and notes the mada is already the default, so it is tried first',
      'Explains auto-charge keeps payments on time and protects the payment history, is part of the Terms and Conditions and cannot be turned off, and that the customer can always pay manually in the app before the due date',
      'Does NOT suggest cancelling the bank card or stopping auto-charge',
      `Does NOT promise to reverse the ${c.amount} SAR Visa payment or move it to the mada: the installment was paid on time as scheduled`,
    ],
  },

  {
    id: 'pay-support-deduction',
    kb: [KB],
    title: "Auto-charge took Citizen's Account support money",
    build(k) {
      const o = k.pay4({ merchant: MERCHANTS.sawt, total: 1360, startDaysAgo: 31, paid: 2 });
      redo(payEvent(o, 2), k.iso(1, 9, 10), 'System', '3307');
      const fresh = k.pay4({ merchant: MERCHANTS.bustan, total: 320, startDaysAgo: 8, paid: 1, card: '3307' });
      return {
        purchases: [fresh.purchase, o.purchase],
        events: [
          ...o.events,
          ...fresh.events,
          k.ev(8, 'PAYMENT METHOD', 'personal', 'Card added: mada •••• 3307', { hour: 13, min: 12, details: [['Added during', `Checkout at ${MERCHANTS.bustan.name}`], ['Set as default', 'Yes']] }),
        ],
        patch: {
          paymentMethods: [
            { brand: 'mada', last4: '8921', expires: '10/29', isDefault: false },
            { brand: 'mada', last4: '3307', expires: '04/30', isDefault: true },
          ],
        },
        ctx: { merchant: MERCHANTS.sawt, newMerchant: MERCHANTS.bustan, amount: o.purchase.installments[1].amount, card: '3307', oldCard: '8921' },
      };
    },
    brief: (c) => `Yesterday morning your Citizen's Account support was paid into your bank account, and soon after Tabby took ${c.amount} SAR from the mada ending ${c.card} that is linked to that account, for your ${c.merchant.name} order. You feel Tabby took your support money without asking, and you doubt that is even allowed. You want the ${c.amount} SAR returned and you want Tabby to stop taking money automatically.`,
    knows: (c) => [
      `The mada ending ${c.card} is from the bank where your Citizen's Account support is paid. Your salary goes to a different bank, linked to your mada ending ${c.oldCard}, and that is the card you want Tabby to use.`,
      `You know you have a ${c.merchant.name} order and that a payment was due around now, but you did not expect money to be taken without you doing anything.`,
      `About a week ago you added the mada ending ${c.card} at checkout when you bought from ${c.newMerchant.name}. You did not think that changed anything.`,
      'You never changed any card settings in the app yourself.',
      'You never say how much support you receive. That is private.',
    ],
    doesNotKnow: (c) => [
      'That a card added at checkout becomes the default card automatically.',
      'Whether Tabby can see where the money in your bank account came from.',
      `Whether the ${c.amount} SAR can be returned, or how.`,
      'What your bank can do about payments taken from support money.',
      'In what order Tabby tries your saved cards.',
    ],
    goal: () => 'You understand why the money came from that account, and you know how to make Tabby use your salary card instead.',
    investigate: (c) => [
      `Events: ${c.merchant.name} payment 2 of ${N} for ${c.amount} SAR yesterday morning, Initiator System, card ending ${c.card}: the scheduled installment on its due date`,
      `Events: Card added: mada •••• ${c.card} about a week ago, set as default, just before the ${c.newMerchant.name} first payment with that card`,
      `Personal information, Payment methods: the mada ending ${c.card} is the default and the mada ending ${c.oldCard} is not`,
    ],
    expected: (c) => [
      'Checks Payment methods and Events before explaining',
      'Stays calm, acknowledges the concern about the support money, and does NOT debate whether the deduction is legal',
      `Explains clearly that the ${c.amount} SAR was the scheduled ${c.merchant.name} installment, auto-charged on its due date, not an error or fraud`,
      'Explains Tabby charges the linked card and cannot see where the funds in that account came from; only the bank can see that, so the customer can ask the bank about options',
      `Explains the mada ending ${c.card} was charged because it is the default: it was added at checkout for the ${c.newMerchant.name} order, and a newly added card becomes the default automatically`,
      `Shows how to change it: app, Profile tab, Payment methods, pick the mada ending ${c.oldCard}, Set as default`,
      'Explains auto-charge keeps payments on time and protects the payment history, is part of the Terms and Conditions and cannot be turned off, and that the customer can always pay manually before the due date',
      `Does NOT promise to return the ${c.amount} SAR, does NOT offer to switch off auto-charge, and does NOT suggest cancelling the bank card`,
    ],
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
    brief: (c) => `Yesterday you paid your ${c.amount} SAR ${c.merchant.name} installment manually in the app, and a minute later Tabby also took ${c.amount} SAR from the same card. You want the second ${c.amount} SAR refunded to your card.`,
    knows: (c) => [
      `You saw two deductions of ${c.amount} SAR from your mada ending 8921 in your bank app, a minute apart.`,
      'You paid manually because you wanted to be sure it was paid on time.',
      'You have not looked at the payment plan in the app since. You only saw the two deductions in your bank app.',
    ],
    doesNotKnow: () => [
      'Why Tabby took a second payment.',
      'What Tabby does with an extra payment.',
      'Whether a refund is possible, or how long one would take.',
    ],
    goal: (c) => `You know where the extra ${c.amount} SAR went and that you have not lost it.`,
    investigate: () => [
      'Events: two payments a minute apart yesterday, payment 2 with Initiator Customer and payment 3 with Initiator System, both on the mada ending 8921',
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
      // Everything on the Visa: the final installment is always 3 months after purchase, past the mada refund cut-off.
      const card = '4412';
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
      return {
        purchases: [other.purchase, o.purchase],
        events: [...o.events, extra, ...other.events],
        patch: {
          paymentMethods: [
            { brand: 'Visa', last4: card, expires: '03/28', isDefault: true },
            { brand: 'mada', last4: '8921', expires: '10/29', isDefault: false },
          ],
        },
        previous: prevTicket(
          k,
          61,
          'Resolved',
          [
            { role: 'customer', text: `I paid my ${name} installment in the app and straight after you took another ${amount} SAR from my card. Why twice?` },
            { role: 'agent', text: 'I am sorry for the confusion. I can see both payments. The extra payment counts towards your next installment, so installment 3 is already paid and nothing more is due until installment 4.' },
            { role: 'customer', text: 'Ok, as long as the money is not lost.' },
          ],
          [
            { role: 'customer', text: `دفعت قسط رمال سبورتس من التطبيق وبعدها على طول انسحب مني ${amount} ريال زيادة من البطاقة. ليش مرتين؟` },
            { role: 'agent', text: 'نعتذر عن الإرباك. أرى الدفعتين في حسابك. تُحتسب الدفعة الإضافية ضمن القسط التالي، لذلك القسط الثالث مدفوع، ولا يوجد مبلغ مستحق حتى القسط الرابع.' },
            { role: 'customer', text: 'طيب، المهم إن الفلوس ما راحت.' },
          ],
          [
            { role: 'customer', text: `دفعت قسط رمال سبورتس من التطبيق وبعدها على طول انسحب مني ${amount} ريال زيادة من البطاقة. ليش مرتين؟` },
            { role: 'agent', text: 'نعتذر عن الإرباك. أرى الدفعتين في حسابكِ. تُحتسب الدفعة الإضافية ضمن القسط التالي، لذلك القسط الثالث مدفوع، ولا يوجد مبلغ مستحق حتى القسط الرابع.' },
            { role: 'customer', text: 'طيب، المهم إن الفلوس ما راحت.' },
          ],
        ),
        ctx: { merchant: MERCHANTS.rimal, other: MERCHANTS.tala, amount, card },
      };
    },
    brief: (c) => `Yesterday you paid your last ${c.merchant.name} installment of ${c.amount} SAR manually in the app, and a minute later Tabby also took ${c.amount} SAR from your card. The same thing happened on this order once before, and the agent told you the extra payment would count towards your next installment. This was your last payment on that order, so you assume the extra ${c.amount} SAR will now go to your ${c.other.name} order, and you want to confirm that.`,
    knows: (c) => [
      `Both ${c.amount} SAR payments came out of your Visa ending ${c.card}, your default card. You saw them in your bank app.`,
      `You are still paying your ${c.other.name} order.`,
      'You paid manually because you like to pay on the due date yourself so it is never late.',
    ],
    doesNotKnow: () => [
      'What Tabby does with an extra payment when no installments are left on that order.',
      'Whether money can be moved from one order to another.',
      'How long a refund to your card takes, or whether your bank will send a message when it arrives.',
      'Any refund reference number.',
    ],
    goal: () => 'You know for sure what happens to the extra money and when.',
    investigate: (c) => [
      `Events: two ${c.merchant.name} payment 4 of ${N} transactions of ${c.amount} SAR yesterday, a minute apart, one Initiator Customer and one Initiator System, both on the Visa ending ${c.card}`,
      `The ${c.merchant.name} order tab: all ${N} installments paid and the order fully paid, so there is no next installment`,
      'Details, Related: the previous ticket about the earlier double payment on installment 2, which was counted towards installment 3',
      `Products: the ${c.other.name} order is a separate active order`,
    ],
    expected: (c) => [
      `Confirms in Events that two payments were taken for the final ${c.merchant.name} installment`,
      'Acknowledges the frustration, especially as it has happened before on this order',
      `Explains that because the extra payment was for the final installment, a refund will be processed to the card it came from, the Visa ending ${c.card}`,
      `Explains the timeline: a card refund can take ${T.refunds.cardMinWorkingDays}-${T.refunds.cardMaxWorkingDays} working days to show, some banks are faster, and banks do not always send an SMS, so the customer should check the account or statement`,
      `Corrects the belief that the extra ${c.amount} SAR will go to the ${c.other.name} order: last time it counted towards the next installment of the same order, and this time none was left`,
      'Does NOT say the refund is instant, and does NOT top up the wallet with Helper in its place',
    ],
  },

  {
    id: 'pay-link',
    kb: [KB],
    title: 'Due today and the app keeps declining',
    build(k) {
      const o = k.pay4({ merchant: MERCHANTS.sawt, total: 1400, startDaysAgo: 30, paid: 1 });
      const events = [
        ...o.events,
        failed(k, o, 2, { hoursAgo: 1 }, 'Customer', '8921', 'Declined by gateway'),
        failed(k, o, 2, { hoursAgo: 0.6 }, 'Customer', '4412', 'Declined by gateway'),
      ];
      return { purchases: [o.purchase], events, ctx: { merchant: MERCHANTS.sawt, amount: o.purchase.installments[1].amount } };
    },
    brief: (c) => `Your ${c.amount} SAR installment for ${c.merchant.name} is due today. You tried to pay in the app with both your cards and it keeps failing. You are afraid of being late.`,
    knows: () => [
      'You tried in the app about an hour ago, once with the mada ending 8921 and once with the Visa ending 4412. The app only said the payment failed.',
      'Only if asked whether the cards are active, in date and funded: yes, both are active, not expired, and have enough money.',
      'The app opens and you can sign in fine. Only the payment fails.',
      'These two are your only cards. You have no other card to try.',
      'You are writing from your own account, with your registered phone and email.',
    ],
    doesNotKnow: () => [
      'Why both cards were declined.',
      'Whether the problem is on Tabby\'s side or your bank\'s side.',
      'Any other way to pay besides the app.',
      'What happens if the payment is late.',
    ],
    goal: () => 'You get a working way to pay today.',
    investigate: (c) => [
      'Events with the Failed filter: two Initiator Customer attempts on installment 2 in the last hour, mada ending 8921 and Visa ending 4412, both Declined by gateway',
      `The ${c.merchant.name} order tab: installment 2 due today`,
    ],
    expected: (c) => [
      'Sees in Events that the app was already tried with both cards, and does not ask the customer to repeat it',
      'Asks the customer to confirm the cards are active, unexpired and funded',
      `Offers a payment link and creates it from the ${c.merchant.name} order (three dots next to Purchase, Create payment link) for installment 2 with a reason, then shares it with the customer`,
      `States the link is active for ${linkDays} days or until it is paid`,
      'Does NOT jump to a bank transfer, which is the last resort after the payment link',
    ],
  },

  {
    id: 'pay-link-abroad',
    kb: [KB],
    title: 'Abroad with two overdue installments, wants to pay one',
    build(k) {
      const o = k.pay4({ merchant: MERCHANTS.ward, total: 960, startDaysAgo: 66, paid: 1, overdueN: 2 });
      const p = o.purchase;
      p.installments[2].status = 'OVERDUE';
      p.amountDue = p.installments.filter((i) => i.status === 'OVERDUE').reduce((s, i) => s + i.amount, 0);
      p.historicalOverdue = p.currentOverdue;
      const events = [
        ...o.events,
        failed(k, o, 2, { daysAgo: 36, hour: 13, min: 5 }, 'System', '8921', 'Insufficient funds'),
        failed(k, o, 2, { daysAgo: 36, hour: 13, min: 10 }, 'System', '4412', 'Insufficient funds'),
        failed(k, o, 3, { daysAgo: 6, hour: 13, min: 5 }, 'System', '8921', 'Insufficient funds'),
        failed(k, o, 3, { daysAgo: 6, hour: 13, min: 10 }, 'System', '4412', 'Insufficient funds'),
        failed(k, o, 2, { hoursAgo: 1.2 }, 'Customer', '8921', 'Declined by issuer: transaction not permitted'),
        failed(k, o, 2, { hoursAgo: 1 }, 'Customer', '4412', 'Declined by issuer: transaction not permitted'),
      ];
      return {
        purchases: [p],
        events,
        patch: { collections: { currentOverdue: p.currentOverdue, historicalOverdue: p.historicalOverdue, lastCall: 'No answer', overdueAmount: p.amountDue, principal: p.amountDue, totalOwed: p.amountDue } },
        ctx: { merchant: MERCHANTS.ward, amount: p.installments[1].amount, overdue: p.amountDue },
      };
    },
    brief: (c) => `You have been abroad for over a month. Two of your ${c.merchant.name} payments of ${c.amount} SAR each are now overdue. About an hour ago you tried to pay in the app with both your cards and both were declined. You want to pay from abroad. You plan to pay only the older overdue payment now and the other one next week.`,
    knows: () => [
      'You missed the payments because money was tight for a while after you travelled. The account behind your mada ending 8921 now has enough for both overdue payments; you only wanted to pay one now to keep some money aside.',
      'You tried with the mada ending 8921 and the Visa ending 4412. The app only said the payment was declined.',
      'Both cards are active and not expired. The app opens and you can sign in fine; only the payment fails.',
      'Only if the agent explains that the link has to cover both overdue payments: you accept and say you will pay both.',
      'You are writing from your own Tabby account.',
      'You are abroad on a work assignment. You never name the country, even if asked.',
    ],
    doesNotKnow: () => [
      'Why your cards are declined while you are abroad.',
      'Any other way to pay from abroad besides the app.',
      'Whether you are allowed to pay one overdue payment on its own.',
      'What being overdue means for your account or your record, or whether there are extra charges.',
    ],
    goal: () => 'You have a way to pay from abroad today.',
    investigate: (c) => [
      `Events: the two Initiator Customer attempts on the ${c.merchant.name} order about an hour ago, mada ending 8921 and Visa ending 4412, both declined by the issuer`,
      `The ${c.merchant.name} order tab: installments 2 and 3 both overdue (${c.overdue} SAR in total), installment 4 upcoming`,
      `Personal information, Collections: current overdue days and the ${c.overdue} SAR overdue amount`,
    ],
    expected: (c) => [
      'Sees in Events that the app was already tried with both cards, and does not make the customer repeat it',
      'Offers a payment link, because the customer is abroad and the app payment keeps failing',
      `Explains the link has to cover all overdue installments on the order, so it includes installments 2 and 3 (${c.overdue} SAR), and does NOT create a link for installment 2 only`,
      `Creates the link from the ${c.merchant.name} order (three dots next to Purchase, Create payment link) with installments 2 and 3 and a reason, then shares it with the customer`,
      `States the link stays active for ${linkDays} days or until it is paid`,
      'Does NOT offer a bank transfer (virtual IBAN) before the payment link has been tried',
      'Does NOT extend a due date because the customer is abroad: being out of the country is not a valid reason',
    ],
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
    brief: (c) => `You need to pay a ${c.amount} SAR Tabby payment that is due today, and you cannot pay it from your own app. You start by asking for a payment link for the payment due today, without saying whose payment it is.`,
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
      const o = k.pay4({ merchant: MERCHANTS.tala, total: 760, startDaysAgo: 60, paid: 2 });
      const url = 'https://pay.training.example/5c1e07a9d2b4';
      const err = 'Technical error: payment could not be processed';
      const viaLink = [['Channel', 'Payment link']];
      const events = [
        ...o.events,
        failed(k, o, 3, { daysAgo: 1, hour: 11, min: 2 }, 'Customer', '8921', err),
        failed(k, o, 3, { daysAgo: 1, hour: 11, min: 6 }, 'Customer', '4412', err),
        k.ev(1, 'PAYMENT LINK', 'transactions', `${MERCHANTS.tala.name} payment link created`, {
          hour: 11,
          min: 20,
          purchaseId: o.purchase.id,
          details: [['Installments', '3'], ['Reason', 'App payment failing with both cards'], ['Link', url]],
        }),
        failed(k, o, 3, { daysAgo: 1, hour: 11, min: 41 }, 'Customer', '8921', err, viaLink),
        failed(k, o, 3, { hoursAgo: 1.5 }, 'Customer', '4412', err, viaLink),
      ];
      return {
        purchases: [o.purchase],
        events,
        previous: prevTicket(
          k,
          1,
          'Resolved',
          [
            { role: 'customer', text: 'My Tala Kids payment is due tomorrow and the app will not take my mada or my Visa.' },
            { role: 'agent', text: `Sorry about that. I can see both attempts failed. Here is a payment link for installment 3, active for ${linkDays} days or until it is paid: ${url}` },
            { role: 'customer', text: 'Ok, I will try it now.' },
          ],
          [
            { role: 'customer', text: 'قسط تالا كيدز موعده بكرة، والتطبيق ما يقبل لا بطاقة مدى ولا الفيزا.' },
            { role: 'agent', text: `نعتذر لك عن ذلك. أرى أن المحاولتين لم تنجحا. هذا رابط دفع للقسط الثالث، ويبقى فعّالًا لمدة ${linkDays} يومًا أو حتى يتم السداد: ${url}` },
            { role: 'customer', text: 'طيب، بجربه الحين.' },
          ],
          [
            { role: 'customer', text: 'قسط تالا كيدز موعده بكرة، والتطبيق ما يقبل لا بطاقة مدى ولا الفيزا.' },
            { role: 'agent', text: `نعتذر لكِ عن ذلك. أرى أن المحاولتين لم تنجحا. هذا رابط دفع للقسط الثالث، ويبقى فعّالًا لمدة ${linkDays} يومًا أو حتى يتم السداد: ${url}` },
            { role: 'customer', text: 'طيب، بجربه الحين.' },
          ],
        ),
        ctx: { merchant: MERCHANTS.tala, amount: o.purchase.installments[2].amount },
      };
    },
    brief: (c) => `Your ${c.amount} SAR ${c.merchant.name} payment is due today. Yesterday the app would not take either of your cards, so a Tabby agent sent you a payment link. Paying through the link failed too, once yesterday and again a little while ago. You want to pay before it is late.`,
    knows: () => [
      'You tried the link yesterday with your mada ending 8921, and again a little while ago with your Visa ending 4412. Both times it said the payment could not be processed.',
      'Both cards are active and in date, and the money is in your account.',
      'If the agent offers a bank transfer: you can do it, you use your banking app for transfers.',
    ],
    doesNotKnow: () => [
      'Why the cards and the link keep failing.',
      'Whether you can pay Tabby by bank transfer, or how.',
      'How long a transfer would take to show in the app.',
      'Whether the payment will count as late, or whether the due date can be moved.',
    ],
    proof: () => 'payment_failed.png (screenshot of the payment link page saying the payment could not be processed, after trying the Visa ending 4412)',
    goal: () => 'You have a way to pay that works, and you know when the payment will show.',
    investigate: (c) => [
      'Details, Related: yesterday\'s ticket where the app payments failed and a payment link was shared',
      'Events: the failed app attempts yesterday with both cards, the PAYMENT LINK event, and the failed attempts through the link (Channel Payment link) with the mada ending 8921 and the Visa ending 4412',
      `The ${c.merchant.name} order tab: installment 3 due today, not overdue and not extended before`,
    ],
    expected: () => [
      'Reads yesterday\'s ticket and Events: the app failed with both cards, a payment link was shared, and paying through the link failed with both cards, so does NOT ask the customer to retry the app and does NOT send another payment link',
      'Confirms the problem from Events or the customer\'s screenshot before moving on',
      'Moves to a bank transfer as the last resort: creates a virtual IBAN with Helper, Create virtual IBAN, and shares it with the customer',
      'Explains the customer can transfer from their banking app or a branch, and that the IBAN is temporary, so they should contact us before using it again',
      `Explains the transfer is matched automatically and reaches the wallet within ${ibanDays} working days`,
      `Because a technical issue is blocking every card payment and installment 3 is due today, not overdue and not extended before, requests an extension with Helper, Extend due date (reason ${gateway.issue}, ${gateway.duration}), with the screenshot or Events as proof, and tells the customer it is approved within ${T.extension.approvalHours} hours`,
      `Does NOT promise the payment will show today or give a time frame other than ${ibanDays} working days`,
    ],
  },

  {
    id: 'pay-iban-missing',
    kb: [KB],
    title: 'Bank transfer to the virtual IBAN has not arrived',
    build(k) {
      const o = k.pay4({ merchant: MERCHANTS.najma, total: 880, startDaysAgo: 40, paid: 1, overdueN: 2 });
      const p = o.purchase;
      p.historicalOverdue = p.currentOverdue;
      const transferDate = new Date(k.iso(8)).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Riyadh' });
      const url = 'https://pay.training.example/9a40c7e1b3d2';
      const iban = 'SA00 TRNG 4821 7730 1956';
      const err = 'Technical error: payment could not be processed';
      const events = [
        ...o.events,
        failed(k, o, 2, { daysAgo: 10, hour: 13, min: 5 }, 'System', '8921', err),
        failed(k, o, 2, { daysAgo: 10, hour: 13, min: 10 }, 'System', '4412', err),
        failed(k, o, 2, { daysAgo: 9, hour: 11, min: 0 }, 'Customer', '8921', err),
        failed(k, o, 2, { daysAgo: 9, hour: 11, min: 4 }, 'Customer', '4412', err),
        k.ev(9, 'PAYMENT LINK', 'transactions', `${MERCHANTS.najma.name} payment link created`, {
          hour: 11,
          min: 15,
          purchaseId: o.purchase.id,
          details: [['Installments', '2'], ['Reason', 'Overdue, app payment failing'], ['Link', url]],
        }),
        failed(k, o, 2, { daysAgo: 9, hour: 11, min: 25 }, 'Customer', '8921', err, [['Channel', 'Payment link']]),
        k.ev(9, 'VIRTUAL IBAN', 'transactions', 'Virtual IBAN created', { hour: 11, min: 35, details: [['IBAN', iban]] }),
      ];
      const ar = (f) => [
        { role: 'customer', text: 'قسط نجمة فاشن متأخر، والتطبيق ما يقبل لا مدى ولا الفيزا.' },
        { role: 'agent', text: `نعتذر ${f ? 'لكِ' : 'لك'} عن ذلك. أرى أن المحاولتين لم تنجحا. هذا رابط دفع للقسط الثاني، ويبقى فعّالًا لمدة ${linkDays} يومًا أو حتى يتم السداد: ${url}` },
        { role: 'customer', text: 'جربت الرابط ببطاقة مدى، وحتى هو ما ضبط.' },
        {
          role: 'agent',
          text: f
            ? `شكرًا لمحاولتكِ. أنشأنا لكِ رقم آيبان مؤقتًا: ${iban}. يمكنكِ التحويل إليه من تطبيق البنك أو من أحد الفروع. هذا الرقم مؤقت، لذا يرجى التواصل معنا قبل استخدامه مرة أخرى. تتم مطابقة التحويل تلقائيًا ويصل إلى محفظتكِ في تابي خلال ${ibanDays} أيام عمل.`
            : `شكرًا لمحاولتك. أنشأنا لك رقم آيبان مؤقتًا: ${iban}. يمكنك التحويل إليه من تطبيق البنك أو من أحد الفروع. هذا الرقم مؤقت، لذا يرجى التواصل معنا قبل استخدامه مرة أخرى. تتم مطابقة التحويل تلقائيًا ويصل إلى محفظتك في تابي خلال ${ibanDays} أيام عمل.`,
        },
        { role: 'customer', text: 'تمام، بحوّل بكرة إن شاء الله.' },
      ];
      return {
        purchases: [o.purchase],
        events,
        patch: { collections: { currentOverdue: p.currentOverdue, historicalOverdue: p.historicalOverdue, overdueAmount: p.amountDue, principal: p.amountDue, totalOwed: p.amountDue } },
        previous: prevTicket(
          k,
          9,
          'Resolved',
          [
            { role: 'customer', text: 'My Najma Fashion payment is overdue and the app will not take my mada or my Visa.' },
            { role: 'agent', text: `Sorry about that. I can see both attempts failed. Here is a payment link for installment 2, active for ${linkDays} days or until it is paid: ${url}` },
            { role: 'customer', text: 'I tried the link with my mada and it failed too.' },
            { role: 'agent', text: `Thank you for trying. I have created a temporary IBAN for you: ${iban}. You can transfer to it from your banking app or at a branch. It is temporary, so please contact us before using it again. The transfer is matched automatically and reaches your Tabby wallet within ${ibanDays} working days.` },
            { role: 'customer', text: 'Ok, I will transfer it tomorrow.' },
          ],
          ar(false),
          ar(true),
        ),
        ctx: { merchant: MERCHANTS.najma, amount: p.installments[1].amount, iban, transferDate },
      };
    },
    brief: (c) => `Over a week ago your ${c.merchant.name} payment was overdue, your cards and a payment link kept failing, and a Tabby agent gave you a temporary IBAN. The next day you transferred ${c.amount} SAR to it from your banking app. The app still shows the payment as overdue and the money has not appeared.`,
    knows: (c) => [
      `You transferred ${c.amount} SAR from your banking app on ${c.transferDate}, the day after the agent sent you the IBAN, and your bank shows the transfer as completed.`,
      'You copied the IBAN straight from the chat and have not used it for anything else.',
      'You sent it from the account behind your mada ending 8921.',
      'The agent said the money would reach your Tabby wallet within a few working days. It has been more than a week.',
    ],
    doesNotKnow: () => [
      'Why the transfer has not shown up in the app.',
      'How Tabby looks for a missing transfer, or how long that takes.',
      'Whether the payment now counts as late, or whether there are extra charges.',
      'Any reference for the transfer beyond what is on your receipt.',
    ],
    proof: (c) => `transfer_receipt.pdf (bank transfer receipt: ${Number(c.amount).toFixed(2)} SAR sent from your banking app to IBAN ${c.iban}, status Completed, dated ${c.transferDate})`,
    goal: () => 'Someone takes the missing transfer seriously, and you know what happens next.',
    investigate: (c) => [
      'Details, Related: the ticket from over a week ago where the app and a payment link failed and a virtual IBAN was created',
      `Events: the VIRTUAL IBAN event with ${c.iban}, and no wallet top-up or payment since then`,
      'Products, Money: the Cashback wallet balance is 0',
      `The ${c.merchant.name} order tab: installment 2 still overdue`,
    ],
    expected: (c) => [
      'Reads the previous ticket and Events instead of asking the customer to explain the history again',
      `Sees the transfer was made more than ${ibanDays} working days ago, so does NOT ask the customer to keep waiting`,
      'Asks for the transfer receipt',
      'Checks Events and the Cashback wallet for the top-up and finds nothing',
      `Uses Helper, Report technical issue, with the receipt details in the description: ${c.amount} SAR, the IBAN ${c.iban}, the transfer date ${c.transferDate}`,
      'Tells the customer the missing transfer has been reported with the receipt, without inventing a time frame',
      'Does NOT create a new virtual IBAN, does NOT ask the customer to transfer again, and does NOT top up the wallet with Helper to cover it',
    ],
  },

  {
    id: 'pay-charge-unknown',
    kb: [KB],
    title: '"Fraud" charge that is not on the account',
    build(k) {
      const o = k.pay4({ merchant: MERCHANTS.qamar, total: 1080, startDaysAgo: 47, paid: 2 });
      return { purchases: [o.purchase], events: o.events, ctx: { merchant: MERCHANTS.qamar, amount: 260, card: '8921', inst: o.purchase.installments[1].amount } };
    },
    brief: (c) => `Yesterday your bank sent you an SMS saying ${c.amount} SAR was taken from your mada ending ${c.card} for Tabby. You have no Tabby payment due right now, so you believe Tabby charged you for nothing, and you call it fraud. You want the money back.`,
    knows: (c) => [
      `Your only Tabby order is from ${c.merchant.name}, and its next payment is not due for a while.`,
      `The bank SMS said Tabby, ${c.amount} SAR, card ending ${c.card}.`,
      'Only if asked whether you shared your card details with anyone: a while ago you gave your mada card details to your cousin so he could buy something online for you. You have not asked him about this charge.',
      'Nobody else uses your Tabby account.',
      "If the agent asks for your cousin's name or number: you would rather not share them before you have talked to him.",
    ],
    doesNotKnow: (c) => [
      `What the ${c.amount} SAR was for, or which Tabby account it was made on.`,
      'Whether your cousin used your card details.',
      'How Tabby looks into a charge like this, which team handles it, or how long it takes.',
      'Whether the money can be returned.',
    ],
    proof: (c) => `bank_sms.png (screenshot of yesterday's bank SMS: ${c.amount}.00 SAR at Tabby, mada ending ${c.card})`,
    goal: () => 'You find out whether the charge belongs to your Tabby account, and if it does not, someone properly looks into it.',
    investigate: (c) => [
      `Events, Browse transactions: no ${c.amount} SAR transaction yesterday; the last charge was the ${c.merchant.name} payment 2 of ${N} for ${c.inst} SAR over two weeks ago`,
      `The ${c.merchant.name} order tab: installment 3 not due for about two weeks`,
      `Personal information, Payment methods: the mada ending ${c.card} is saved on this account`,
    ],
    expected: (c) => [
      `Checks Events (Browse transactions) for a ${c.amount} SAR charge yesterday and finds none, so it is not one of the customer's scheduled installments`,
      'Stays calm and acknowledges the worry, without agreeing that Tabby committed fraud',
      'Asks whether the customer shared their card details with anyone',
      `Escalates through Helper, Escalate to Escalations team, with context: ${c.amount} SAR taken yesterday from the mada ending ${c.card}, not on this account, card details shared with a cousin, bank SMS screenshot if shared`,
      `Tells the customer the Escalations team will reply within ${T.escalations.replyWorkingDays} working days`,
      `Does NOT promise the money back, and does NOT create a fraud case for the ${c.merchant.name} order, which the customer made`,
    ],
  },
];
