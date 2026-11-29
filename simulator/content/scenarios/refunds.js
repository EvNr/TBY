// refunds.js: scenarios for the BNPL Refunds article.

import { TRAINING as T } from '../training-config.js';
import { MERCHANTS, money, prevTicket, receiptTotal } from '../kit.js';

const KB = 'bnpl-refunds';
const N = T.product.payments;
const cardSla =`${T.refunds.cardMinWorkingDays}-${T.refunds.cardMaxWorkingDays} working days`;

// Whole order returned: the unpaid installments are cancelled first, what was already paid goes back.
// The service fee is not refunded, so the receipt total of a fully returned order is the fee.
function fullReturn(o, to = 'card') {
  const p = o.purchase;
  const paid = p.installments.filter((i) => i.status === 'PAID').reduce((s, i) => s + i.amount, 0);
  const unpaid = p.receipt.orderTotal - paid;
  p.status = 'REFUNDED';
  p.installments.forEach((i) => { if (i.status !== 'PAID') i.status = 'CANCELLED'; });
  p.receipt.deductedFromPurchase = unpaid;
  if (to === 'wallet') p.receipt.refundedWallet = paid;
  else p.receipt.refundedCard = paid;
  p.receipt.totalAmount = receiptTotal(p.receipt);
  return { paid, unpaid };
}

export default [
  {
    id: 'refund-within',
    kb: [KB],
    title: 'Refund sent to card, within the time frame',
    build(k) {
      const o = k.pay4({ merchant: MERCHANTS.najma, total: 480, startDaysAgo: 40, paid: 2 });
      const { paid, unpaid } = fullReturn(o);
      const rrn = '604418820013';
      const events = [
        ...o.events,
        k.ev(3, 'REFUND', 'transactions', `${MERCHANTS.najma.name} refund to card`, {
          amount: paid,
          status: 'REFUNDED',
          purchaseId: o.purchase.id,
          details: [['Card', '•••• 8921'], ['Refund RRN', rrn], ['Destination', 'Original bank card'], ['Applied to unpaid installments', `${money(unpaid)} SAR`]],
        }),
      ];
      return { purchases: [o.purchase], events, ctx: { merchant: MERCHANTS.najma, total: 480, amount: paid, card: '8921', rrn } };
    },
    brief: (c) => `You returned your whole ${c.total} SAR ${c.merchant.name} order after paying 2 of the ${N} payments. The store told you it refunded you a few days ago, and your Tabby app shows the order as refunded, but the ${c.amount} SAR you paid is not back in your bank account yet. You expected it back straight away, the same way the payments were taken.`,
    knows: (c) => [
      'Your bank did not send you any SMS about money coming back.',
      `You checked the account your mada card ending ${c.card} is linked to, the same one the payments came out of.`,
    ],
    doesNotKnow: () => [
      'The refund reference number (RRN) or any other reference for the refund.',
      'How long a refund takes to reach your bank, or the exact day it will arrive.',
      'Why your bank did not send an SMS.',
      'Whether the money is with Tabby, with the store or with your bank right now.',
    ],
    goal: () => 'You know when to expect the money and what to do if it does not arrive.',
    investigate: (c) => [
      'Products: the Najma Fashion order shows Refunded, with the 2 unpaid installments cancelled',
      `Events on that order: the REFUND event of ${c.amount} SAR a few days ago to the card ending ${c.card}, with the refund RRN ${c.rrn} (the payment events have their own RRNs, which are not the refund)`,
      'The order tab, Receipt: refunded to card and deducted from purchase',
    ],
    expected: (c) => [
      `Shares the refund amount (${c.amount} SAR), the refund date, the card ending ${c.card} and the refund RRN ${c.rrn}, never the RRN of an original payment`,
      'Explains the refund first cancelled the unpaid installments and only what was already paid goes back to the card',
      `Explains it can take ${cardSla} from the refund date to appear, and that some banks are faster`,
      'Explains banks do not always send an SMS for refunds and advises checking the account or the statement',
      'Does NOT say the card refund is instant',
      'Does NOT escalate and does NOT ask for a bank statement, because the time frame has not passed',
    ],
  },

  {
    id: 'refund-late',
    kb: [KB],
    title: 'Refund not received, time frame passed',
    build(k) {
      const o = k.pay4({ merchant: MERCHANTS.rimal, total: 900, startDaysAgo: 60, paid: 2 });
      const { paid, unpaid } = fullReturn(o);
      const rrn = '604418991207';
      const events = [
        ...o.events,
        k.ev(18, 'REFUND', 'transactions', `${MERCHANTS.rimal.name} refund to card`, {
          amount: paid,
          status: 'REFUNDED',
          purchaseId: o.purchase.id,
          details: [['Card', '•••• 8921'], ['Refund RRN', rrn], ['Destination', 'Original bank card'], ['Applied to unpaid installments', `${money(unpaid)} SAR`]],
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
            { role: 'customer', text: 'I returned my Rimal Sports order and the refund still has not reached my account.' },
            { role: 'agent', text: `Thank you for reaching out. The refund of ${money(paid)} SAR was sent to your card ending 8921. It can take ${cardSla} to show in your account, so please check again after that and contact us if it has not arrived.` },
          ],
          [
            { role: 'customer', text: 'رجعت طلبي من رمال سبورتس وفلوس الاسترجاع للحين ما وصلتني.' },
            { role: 'agent', text: `شكرًا لتواصلك. تم إرسال مبلغ الاسترداد وقدره ${money(paid)} ريال إلى بطاقتك المنتهية بـ 8921، وقد يستغرق ظهوره في حسابك من ${T.refunds.cardMinWorkingDays} إلى ${T.refunds.cardMaxWorkingDays} أيام عمل. في حال لم يصلك بعد هذه المدة تواصل معنا مجددًا.` },
          ],
          [
            { role: 'customer', text: 'رجعت طلبي من رمال سبورتس وفلوس الاسترجاع للحين ما وصلتني.' },
            { role: 'agent', text: `شكرًا لتواصلك. تم إرسال مبلغ الاسترداد وقدره ${money(paid)} ريال إلى بطاقتك المنتهية بـ 8921، وقد يستغرق ظهوره في حسابك من ${T.refunds.cardMinWorkingDays} إلى ${T.refunds.cardMaxWorkingDays} أيام عمل. في حال لم يصلك بعد هذه المدة تواصلي معنا مجددًا.` },
          ],
        ),
        ctx: { merchant: MERCHANTS.rimal, total: 900, amount: paid, card: '8921', rrn },
      };
    },
    brief: (c) => `You returned your whole ${c.total} SAR ${c.merchant.name} order after paying 2 of the ${N} payments. The app shows the order as refunded weeks ago, but the ${c.amount} SAR you paid still has not reached your bank account. You already contacted Tabby about this once and were told to wait, so you do not want to be told to wait again.`,
    knows: (c) => [
      'Your last chat with Tabby about this was a bit over a week ago.',
      `Only if asked which account you checked: your main account, the one your mada card ending ${c.card} is linked to. Both payments to Tabby show on it.`,
      'You can download a statement from your bank app if someone needs it.',
    ],
    doesNotKnow: () => [
      'The refund reference number (RRN) or any other reference for the refund.',
      'Why the refund is late or where the money is now.',
      'Whether your bank has received anything from Tabby.',
      'What the agent in your last chat checked, beyond telling you to wait.',
    ],
    proof: (c) => `bank_statement.pdf (statement of the account behind the mada card ending ${c.card}, from the first ${c.merchant.name} payment to today. Both payments to Tabby appear, no refund appears)`,
    goal: () => 'Someone takes ownership, checks it properly and tells you when you will hear back.',
    investigate: (c) => [
      `Events on that order: the REFUND event of ${c.amount} SAR to the card ending ${c.card}, more than ${T.refunds.cardMaxWorkingDays} working days ago, refund RRN ${c.rrn}`,
      'Details, Related: the previous ticket where the customer was told to wait',
      'The order tab: status Refunded, unpaid installments cancelled',
    ],
    expected: (c) => [
      `Sees that more than ${T.refunds.cardMaxWorkingDays} working days have passed since the refund date, and that the customer was already told to wait`,
      'Checks that the customer looked at the right bank account, and does NOT ask them to wait again',
      `Asks for a bank statement from the original payment date through ${T.refunds.cardMaxWorkingDays} working days after the refund date`,
      `Once the statement shows the original payments but no refund, escalates through Helper, Escalate to Escalations team, with context (refund amount ${c.amount} SAR, refund date, card ending ${c.card}, RRN ${c.rrn}, statement received)`,
      `Tells the customer to expect a reply within ${T.escalations.replyWorkingDays} working days`,
      'Does NOT promise the refund will arrive by a specific day',
    ],
  },

  {
    id: 'refund-partial',
    kb: [KB],
    title: 'Partial refund lowered the installments',
    build(k) {
      const total = 400;
      // An item value that splits evenly over the unpaid installments, so they add up exactly.
      const item = 120;
      const o = k.pay4({ merchant: MERCHANTS.tala, total, startDaysAgo: 20, paid: 1 });
      const p = o.purchase;
      const each = p.installments[0].amount;
      const newTotal = total - item;
      const left = newTotal - each;
      const upcoming = p.installments.filter((i) => i.status === 'UPCOMING');
      const newEach = Math.round((left / upcoming.length) * 100) / 100;
      p.receipt.deductedFromPurchase = item;
      p.receipt.totalAmount = receiptTotal(p.receipt);
      upcoming.forEach((i) => (i.amount = newEach));
      const events = [
        ...o.events,
        k.ev(2, 'REFUND', 'transactions', `${MERCHANTS.tala.name} partial refund applied to purchase`, {
          amount: item,
          status: 'REFUNDED',
          purchaseId: p.id,
          details: [['Destination', 'Upcoming installments'], ['New order total', `${money(newTotal)} SAR`], ['New installment', `${money(newEach)} SAR`]],
        }),
      ];
      return { purchases: [p], events, ctx: { merchant: MERCHANTS.tala, total, item, each, newTotal, left, unpaid: upcoming.length, newEach, fee: p.receipt.processingFee, totalAmount: p.receipt.totalAmount } };
    },
    brief: (c) => `You returned one item worth ${c.item} SAR from your ${c.total} SAR ${c.merchant.name} order and kept the rest. The store says it refunded you, but no money reached your card. Your next payments in the app now say ${c.newEach} SAR instead of ${c.each} SAR and you do not understand why. You expected the ${c.item} SAR to come back to your card.`,
    knows: (c) => [
      `You already paid the first ${c.each} SAR payment.`,
      'You are happy with the rest of the order and are not returning anything else.',
    ],
    doesNotKnow: () => [
      'How the new payment amounts were worked out.',
      'Whether any money will still come back to your card, or when.',
      'What the order total is now after the return.',
      'Whether the store refunded the full price of the item.',
    ],
    goal: () => 'You understand the new numbers and know whether to expect anything on your card.',
    investigate: (c) => [
      `Events on that order: the REFUND event of ${c.item} SAR applied to the upcoming installments`,
      // c.fee is missing on tickets made before the receipt total included the fee.
      c.fee === undefined
        ? `The order tab: Payment plan with ${c.unpaid} upcoming installments of ${money(c.newEach)} SAR, Receipt with ${c.item} SAR deducted from purchase and a total amount of ${c.newTotal} SAR`
        : `The order tab: Payment plan with ${c.unpaid} upcoming installments of ${money(c.newEach)} SAR, Receipt with ${c.item} SAR deducted from purchase and a total amount of ${money(c.totalAmount)} SAR (the ${c.newTotal} SAR order after the return plus the ${money(c.fee)} SAR processing fee charged at checkout)`,
    ],
    expected: (c) => [
      'Explains the refund was applied to the unpaid installments first, which lowered each upcoming payment, so nothing goes back to the card',
      `Walks through the numbers: ${c.total} - ${c.item} returned = ${c.newTotal} new total, ${c.newTotal} - ${c.each} paid = ${c.left} left, ${c.left} over ${c.unpaid} installments = about ${c.newEach} SAR each`,
      `Does NOT tell the customer to expect ${c.item} SAR on the card in ${cardSla}`,
      'Does NOT escalate',
    ],
  },

  {
    id: 'refund-wallet-mada',
    kb: [KB],
    title: 'Refund went to the wallet after the mada cut-off',
    build(k) {
      const o = k.pay4({ merchant: MERCHANTS.ward, total: 600, startDaysAgo: 75, paid: 3 });
      const { paid, unpaid } = fullReturn(o, 'wallet');
      const events = [
        ...o.events,
        k.ev(3, 'REFUND', 'transactions', `${MERCHANTS.ward.name} refund to wallet`, {
          amount: paid,
          status: 'REFUNDED',
          purchaseId: o.purchase.id,
          details: [
            ['Destination', 'Tabby wallet (cashback balance)'],
            ['Applied to unpaid installments', `${money(unpaid)} SAR`],
            ['Original payment method', 'mada •••• 8921'],
            ['Why not the card', `mada refund more than ${T.refunds.madaCardLimitDays} days after purchase`],
          ],
        }),
      ];
      return {
        purchases: [o.purchase],
        events,
        patch: { wallet: { balance: paid, pending: 0 } },
        ctx: { merchant: MERCHANTS.ward, total: 600, amount: paid, card: '8921' },
      };
    },
    brief: (c) => `You returned your whole ${c.total} SAR ${c.merchant.name} order after paying 3 of the ${N} payments. The app shows a refund of ${c.amount} SAR, but it went to your Tabby wallet, not to the mada card ending ${c.card} you paid with. You think the money is now stuck inside the app, and you want it on your card.`,
    knows: (c) => [
      `You paid every payment with your mada card ending ${c.card}. You never paid with the wallet, and it was empty before this refund.`,
      'You bought the order about two and a half months ago and returned it recently.',
    ],
    doesNotKnow: () => [
      'Why the refund went to the wallet instead of your card.',
      'Whether the money can be moved to your card, or how to withdraw it from the wallet.',
      'Whether the store or Tabby decided where the refund goes.',
      'How long a withdrawal from the wallet takes.',
    ],
    goal: () => 'You know how to get this money into your bank account.',
    investigate: (c) => [
      `Events on that order: the REFUND event, last installment cancelled and ${c.amount} SAR to the wallet, original payment method mada, sent to the wallet because it came more than ${T.refunds.madaCardLimitDays} days after purchase`,
      `Products, Cashback wallet: balance ${c.amount} SAR. The order tab, Receipt: refunded to cashback wallet`,
      'The order date compared with the refund date',
    ],
    expected: () => [
      'Explains the refund first cancelled the unpaid installment and the rest went to the Tabby wallet, where it is already available',
      'Explains the customer can withdraw the wallet balance to their bank account',
      `Shares the reason (mada card refunds are not possible more than ${T.refunds.madaCardLimitDays} days after purchase) only if the customer asks why`,
      'Does NOT promise to move the refund to the card, and does NOT escalate or top up the wallet',
      'Does NOT share internal reasons such as account status or checks',
    ],
  },

  {
    id: 'refund-merchant-pending',
    kb: [KB],
    title: 'Store says it refunded, merchant dashboard still Pending',
    build(k) {
      const o = k.pay4({ merchant: MERCHANTS.qamar, total: 1200, startDaysAgo: 12, paid: 1 });
      o.purchase.merchantRefundStatus = 'Pending';
      const other = k.pay4({ merchant: MERCHANTS.rimal, total: 360, startDaysAgo: 40, paid: 2 });
      return {
        purchases: [o.purchase, other.purchase],
        events: [...o.events, ...other.events],
        ctx: { merchant: MERCHANTS.qamar, total: 1200, paid: o.purchase.installments[0].amount, other: MERCHANTS.rimal, otherTotal: 360 },
      };
    },
    brief: (c) => `You returned your whole ${c.merchant.name} order. Earlier today the store told you by message that the refund was done, but your Tabby app still shows the same payments. You want Tabby to cancel your remaining payments on it now. You open the chat by asking where your refund is, without naming the store.`,
    knows: (c) => [
      `Only if asked which order: the ${c.merchant.name} order of ${c.total} SAR, where you paid the first ${c.paid} SAR. Your ${c.other.name} order of ${c.otherTotal} SAR is separate and you are paying it normally.`,
      'Only if asked how the store refunded you: the store said the money goes back through Tabby. You got no voucher, store credit or cash.',
    ],
    doesNotKnow: () => [
      'Whether the store has actually sent the refund yet, or what its system shows.',
      'How much of the refund goes to your payments and how much back to your card.',
      'How long refunds take or when the app will update.',
      'Whether Tabby can cancel the payments without the store.',
    ],
    proof: (c) => `store_message.png (message from ${c.merchant.name} sent earlier today saying your return was accepted and the refund was processed)`,
    goal: () => 'You know where your refund is and what will happen to your payments.',
    investigate: (c) => [
      `Products: two active orders. The customer means ${c.merchant.name} (${c.total} SAR, 1 of ${N} paid), not ${c.other.name}`,
      'Events on that order and Browse transactions: no refund event yet',
      'The order tab: click the ID for the merchant dashboard: order Captured, refund status Pending',
    ],
    expected: (c) => [
      `Asks which order the refund is for, because the customer has two active orders and did not name the store, and confirms it is ${c.merchant.name}`,
      'Checks Events on the order and Browse transactions and finds no refund yet',
      `Opens the merchant dashboard, sees the refund is Pending and advises waiting ${T.refunds.merchantPendingWaitHours} hours for the status to update`,
      'Asks whether the store refunded another way, like a voucher, store credit or cash',
      'Explains the store issues the refund and Tabby cannot start it or cancel the payments for them',
      `Explains that once it comes through, the unpaid installments are cancelled first and the ${c.paid} SAR already paid goes back to the original card within ${cardSla}`,
      'Does NOT cancel or promise to cancel the payments, does NOT escalate, and does NOT start a dispute while the refund is Pending',
    ],
  },

  {
    id: 'refund-closed-account',
    kb: [KB],
    title: 'Refund sent to a card whose bank account is closed',
    build(k) {
      const o = k.pay4({ merchant: MERCHANTS.sawt, total: 760, startDaysAgo: 65, paid: 2, card: '4412' });
      const { paid, unpaid } = fullReturn(o);
      const rrn = '604419305518';
      const events = [
        ...o.events,
        k.ev(6, 'REFUND', 'transactions', `${MERCHANTS.sawt.name} refund to card`, {
          amount: paid,
          status: 'REFUNDED',
          purchaseId: o.purchase.id,
          details: [['Card', '•••• 4412'], ['Refund RRN', rrn], ['Destination', 'Original bank card'], ['Applied to unpaid installments', `${money(unpaid)} SAR`]],
        }),
      ];
      return { purchases: [o.purchase], events, ctx: { merchant: MERCHANTS.sawt, total: 760, amount: paid, card: '4412', otherCard: '8921', rrn } };
    },
    brief: (c) => `You returned your whole ${c.total} SAR ${c.merchant.name} order after paying 2 of the ${N} payments, both with your Visa card ending ${c.card}. The app shows the order as refunded, but you do not have that Visa card anymore, so you are worried the ${c.amount} SAR is lost. You would like it sent to your other card instead.`,
    knows: (c) => [
      `Only if asked whether only the card was closed or the whole bank account: you closed the whole bank account behind the Visa ending ${c.card} about two weeks ago, when you moved to another bank. The card stopped working with it.`,
      `Your mada card ending ${c.otherCard}, also saved in the app, is from a different bank account that is still open.`,
      'You can still download statements for the closed account from your old bank.',
    ],
    doesNotKnow: () => [
      'Which card the refund was sent to, unless the agent tells you.',
      'The refund reference number (RRN).',
      'Whether a refund to a closed account bounces back, gets lost or can be sent somewhere else.',
      'What Tabby or your old bank does next, and how long it takes.',
    ],
    proof: (c) => `closed_account_statement.pdf (statement of the closed bank account behind the Visa ending ${c.card}, from the first ${c.merchant.name} payment to the day the account was closed. Both payments to Tabby appear, and the closure is noted)`,
    goal: () => 'Someone makes sure the money actually reaches you.',
    investigate: (c) => [
      `Events on that order: the REFUND event of ${c.amount} SAR a few days ago to the Visa ending ${c.card}, refund RRN ${c.rrn}`,
      `Events on that order: both payments were taken from the Visa ending ${c.card}`,
      'Personal information, Payment methods: the Visa and the mada are both saved',
    ],
    expected: (c) => [
      `Finds the refund: ${c.amount} SAR to the Visa ending ${c.card}, its date and RRN ${c.rrn}`,
      'Asks whether the bank account itself is closed or only the card, because this case applies only when the account is closed',
      'Asks for a bank statement from the original payment date to the closure date',
      `Escalates through Helper, Escalate to Escalations team, with context (account closed, refund amount ${c.amount} SAR, refund date, card ending ${c.card}, RRN ${c.rrn}, statement received)`,
      `Tells the customer to expect a reply within ${T.escalations.replyWorkingDays} working days`,
      `Does NOT just ask the customer to wait ${cardSla}, because the account is closed`,
      `Does NOT promise to send the refund to the mada ending ${c.otherCard} or the wallet, and does NOT top up the wallet`,
    ],
  },

  {
    id: 'refund-deduction-sms',
    kb: [KB],
    title: 'Bank sent a deduction SMS that matches the refund',
    build(k) {
      const o = k.pay4({ merchant: MERCHANTS.bustan, total: 520, startDaysAgo: 35, paid: 2 });
      const { paid, unpaid } = fullReturn(o);
      const rrn = '604419127734';
      // Not linked to the order yet, so it only shows in Browse transactions or the main Events list.
      const refund = k.ev(2, 'REFUND', 'transactions', `${MERCHANTS.bustan.name} refund to card`, {
        amount: paid,
        status: 'REFUNDED',
        hour: 13,
        min: 40,
        details: [['Card', '•••• 8921'], ['Refund RRN', rrn], ['Destination', 'Original bank card'], ['Applied to unpaid installments', `${money(unpaid)} SAR`]],
      });
      const time = new Date(refund.ts).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Riyadh' });
      return { purchases: [o.purchase], events: [...o.events, refund], ctx: { merchant: MERCHANTS.bustan, total: 520, amount: paid, card: '8921', rrn, time } };
    },
    brief: (c) => `You returned your whole ${c.total} SAR ${c.merchant.name} order after paying 2 of the ${N} payments, and the app now shows the order as refunded. But two days ago your bank sent you an SMS saying ${c.amount} SAR was deducted from your card ending ${c.card}. You think Tabby charged you again even though you returned everything.`,
    knows: (c) => [
      `Only if asked about the time of the SMS: it came at ${c.time}.`,
      'The SMS uses the word deducted. It does not say refund.',
      'Only if asked whether you checked your bank statement or called your bank: no, you only saw the SMS.',
      'You did not make any other purchase of that amount with that card.',
    ],
    doesNotKnow: () => [
      'Whether the SMS is for a refund or a new payment.',
      'The refund reference number (RRN).',
      'Why your bank would call a refund a deduction.',
      'When the refund was made, unless the agent tells you.',
      'Whether the SMS names Tabby, a store or anyone else. You only remember the amount, the card and the word deducted.',
    ],
    proof: (c) => `bank_sms.png (screenshot of your bank SMS from two days ago at ${c.time}: ${money(c.amount)} SAR deducted, card ending ${c.card})`,
    goal: () => 'You know whether you were charged again and what to do to be sure.',
    investigate: (c) => [
      `The order tab: status Refunded, but the order's own Events show only the 2 payments`,
      `Browse transactions (or the main Events list): the REFUND event of ${c.amount} SAR two days ago at ${c.time}, card ending ${c.card}, refund RRN ${c.rrn}`,
      'No other payment was taken after the refund',
    ],
    expected: (c) => [
      'Does not stop at the order Events: checks Browse transactions, because a refund event can show up late, and finds the refund',
      `Compares the SMS with the refund: same date, time (${c.time}) and amount (${c.amount} SAR)`,
      'Explains that some banks send a deduction notification for a refund',
      `Asks the customer to confirm the transaction type with the bank and shares the refund RRN ${c.rrn}, never an original payment RRN`,
      'Explains that if the bank confirms a refund nothing more is needed, and if it says it is a new deduction, to send a statement showing both',
      'Does NOT escalate now: escalation through Helper, Escalate to Escalations team, is only if the statement shows two deductions',
      'Does NOT say the card refund is instant and does NOT agree that Tabby charged the customer again',
    ],
  },
];
