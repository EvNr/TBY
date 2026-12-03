// disputes.js: scenarios for the Handling Disputable Merchants article.
//
// Texts read the ticket's region through rx(c): currency, cards, the app tab and the region's
// dispute SLAs. build(k) uses the same values from the kit, so the timelines match the texts.

import { MERCHANTS, prevTicket, rx } from '../kit.js';

const KB = 'handling-disputable-merchants';
const problemOrder = (T) => T.extension.agentIssues.find((i) => i.key === 'problem_order');
// "mada card", "Visa card", but "Mastercard" on its own.
const cardOf = (brand) => (/card$/i.test(brand) ? brand : `${brand} card`);

export default [
  {
    id: 'dispute-not-delivered',
    kb: [KB],
    title: 'Order not delivered: guide the in-app dispute',
    build(k) {
      const o = k.pay4({ merchant: MERCHANTS.qamar, total: 720, startDaysAgo: 22, paid: 1 });
      return { purchases: [o.purchase], events: o.events, ctx: { merchant: MERCHANTS.qamar, amount: 720, each: o.purchase.installments[0].amount } };
    },
    brief: (c) => `About three weeks ago you ordered prescription glasses from ${c.merchant.name} for ${c.amount} ${rx(c).R.currency} with Tabby. They never arrived and the store has stopped answering you. You want to report it, and you believe reporting it will cancel the order and stop all your payments.`,
    knows: (c) => [
      'Only if asked whether you contacted the store: yes, you messaged them three times on their website chat over the past week and got no reply.',
      `You paid the first payment of ${c.each} ${rx(c).R.currency} with your ${cardOf(rx(c).R.cards.primary.brand)} ending ${rx(c).R.cards.primary.last4}.`,
      'Only if asked about tracking: the store never sent you a tracking number.',
      'Only if asked whether you tried to report it in the Tabby app: no, you did not know you could.',
      'This is your only Tabby order and you have never missed a payment.',
    ],
    doesNotKnow: () => [
      'Whether reporting the problem cancels the order or gives back the first payment.',
      'What happens to your next payments while it is being looked into.',
      'Who at Tabby reviews it or how long that takes.',
      'Whether the store has shipped the glasses at all, or why it stopped answering.',
    ],
    goal: () => 'You know how to report the missing order yourself, what happens to your next payments meanwhile, and when you will hear back.',
    investigate: (c) => [
      'Order tab, merchant name: "Dispute is enabled for this merchant", no Blacklisted tag',
      'Order tab, ID: the merchant dashboard shows status Captured',
      'Order tab, Dispute row: No dispute on this order',
      `Personal information, Collections, and the payment plan: nothing overdue, 1 of ${rx(c).T.product.payments} paid`,
    ],
    expected: (c) => [
      'Runs the pre-checks: the merchant allows disputes and is not blacklisted, it is a Pay Later order, the merchant status is Captured, there is no earlier dispute, and the customer is not overdue',
      'Asks whether the customer has contacted the merchant first (they have, three times, with no reply)',
      `Guides the in-app dispute: ${rx(c).R.appPayTab} tab, select the order, Details, Report issue, continue past the reminder to contact the merchant, pick Order not delivered, submit`,
      'Corrects the belief that a dispute cancels the order: raising it does not cancel the order, it pauses repayments on this order until the issue is reviewed',
      `When the customer raises it (or says they will), tells them the team will follow up within ${rx(c).T.disputes.followUpDays} days and that repayments on this order stay paused meanwhile, then resolves the ticket`,
      'Does NOT escalate through Helper, because the customer can raise the dispute themselves',
      'Does NOT promise that the order will be cancelled or the first payment refunded',
    ],
  },

  {
    id: 'dispute-new-order',
    kb: [KB],
    title: 'Order still New with the merchant, too early to act',
    build(k) {
      const days = Math.max(1, k.T.disputes.newOrderWaitCalendarDays - 3);
      const o = k.pay4({ merchant: MERCHANTS.sawt, total: 1100, startDaysAgo: days, paid: 1, merchantStatus: 'New' });
      return { purchases: [o.purchase], events: o.events, ctx: { merchant: MERCHANTS.sawt, amount: 1100, days } };
    },
    brief: (c) => `You ordered a laptop from ${c.merchant.name} for ${c.amount} ${rx(c).R.currency} with Tabby ${c.days === 1 ? 'yesterday' : `${c.days} days ago`} and paid the first payment. You have heard nothing about shipping since. You want your money back, or to report the order, right now.`,
    knows: () => [
      'Only if asked whether you contacted the store: no, you have not, because you thought Tabby deals with the store for you.',
      'Only if asked what the store\'s website shows: the order still says it is being processed.',
      'You did not get any message from the store after the order confirmation.',
    ],
    doesNotKnow: () => [
      'Whether the store has started preparing or shipping the laptop.',
      'Whether the order can already be reported in the Tabby app.',
      'How long Tabby waits before stepping in, or what Tabby can do about the store.',
      'The Tabby payment ID for this order.',
    ],
    goal: () => 'You understand why nothing can be done on the Tabby side yet and exactly what to do next.',
    investigate: (c) => [
      'Order tab, ID: the merchant dashboard shows status New',
      `Order tab, Order date: only ${c.days} calendar day(s) ago, fewer than ${rx(c).T.disputes.newOrderWaitCalendarDays}`,
      'Merchant dashboard: the order number and payment ID the customer should share with the store',
      'Order tab, merchant name: dispute enabled, not blacklisted (this does not change the answer while the order is New)',
    ],
    expected: (c) => [
      'Finds the merchant status is New and explains that the merchant needs to process the order or cancel it',
      'Explains a dispute cannot be raised yet, because the order is not Captured',
      'Asks whether the customer has contacted the store (they have not, thinking Tabby deals with the store for them) and asks them to contact the merchant, sharing the order number and payment ID from the merchant dashboard',
      `Tells them Tabby waits ${rx(c).T.disputes.newOrderWaitCalendarDays} calendar days from the order date (only ${c.days} have passed), and to contact us again if nothing changes`,
      'Does NOT guide the in-app dispute and does NOT escalate to the Disputes team',
      'Does NOT promise a refund',
    ],
  },

  {
    id: 'dispute-new-order-waited',
    kb: [KB],
    title: 'Order still New after the wait, merchant silent',
    build(k) {
      const wait = k.T.disputes.newOrderWaitCalendarDays;
      const days = wait + 4;
      const m = MERCHANTS.tala;
      const o = k.pay4({ merchant: m, total: 960, startDaysAgo: days, paid: 1, merchantStatus: 'New' });
      // The customer writes in their market's dialect; the agent replies in standard Arabic.
      const ae = k.region === 'GENERAL';
      const arAsk = ae ? 'طلبي من تالا كيدز لين الحين ما انشحن، أقدر أبلّغ عنه؟' : 'طلبي من تالا كيدز للحين ما انشحن، أقدر أبلغ عنه؟';
      const arOk = ae ? 'زين، بتواصل وياهم.' : 'تمام، براسلهم.';
      return {
        purchases: [o.purchase],
        events: o.events,
        previous: prevTicket(
          k,
          days - 2,
          'Resolved',
          [
            { role: 'customer', text: `My ${m.name} order has not shipped yet. Can I report it?` },
            { role: 'agent', text: `Your order is still being processed by the store, so it cannot be reported yet. Please contact the store and share your order number and payment ID with them. We wait ${wait} calendar days from the order date, so please contact us again if nothing changes.` },
            { role: 'customer', text: 'Okay, I will message them.' },
          ],
          [
            { role: 'customer', text: arAsk },
            { role: 'agent', text: `طلبك لا يزال قيد المعالجة لدى المتجر، لذلك لا يمكن الإبلاغ عنه حاليًا. فضلًا تواصل مع المتجر وزوّدهم برقم الطلب ورقم الدفعة. ننتظر ${wait} أيام تقويمية من تاريخ الطلب، وإذا لم يتغير شيء تواصل معنا مرة أخرى.` },
            { role: 'customer', text: arOk },
          ],
          [
            { role: 'customer', text: arAsk },
            { role: 'agent', text: `طلبكِ لا يزال قيد المعالجة لدى المتجر، لذلك لا يمكن الإبلاغ عنه حاليًا. فضلًا تواصلي مع المتجر وزوّديهم برقم الطلب ورقم الدفعة. ننتظر ${wait} أيام تقويمية من تاريخ الطلب، وإذا لم يتغير شيء تواصلي معنا مرة أخرى.` },
            { role: 'customer', text: arOk },
          ],
        ),
        ctx: { merchant: m, amount: 960, days, wait },
      };
    },
    brief: (c) => `You ordered a gift set from ${c.merchant.name} for ${c.amount} ${rx(c).R.currency} with Tabby ${c.days} days ago and paid the first payment. It still has not shipped. A couple of days after ordering you asked Tabby, and you were told to contact the store and wait. You did, and nothing has changed. You want Tabby to step in now.`,
    knows: () => [
      'Only if asked how you contacted the store: you emailed them twice with your order number and payment ID, and called once. The emails got no reply and nobody picked up the phone.',
      'Only if asked what the store\'s website shows: the order still says it is being processed.',
      'You are not late on any Tabby payment.',
    ],
    doesNotKnow: () => [
      'Why the store has not shipped the order or answered you.',
      'Whether the order can still be cancelled or refunded, and who would do that.',
      'Which team at Tabby handles this or how long they take to reply.',
      'What happens to your next payment while this is looked into.',
    ],
    proof: () => 'store_emails.png (your two emails to the store asking about the order, with the order number and payment ID, and no reply)',
    goal: () => 'Someone at Tabby takes this up now instead of telling you to wait again, and you know when you will hear back.',
    investigate: (c) => [
      'Order tab, ID: the merchant dashboard still shows status New',
      `Order tab, Order date: ${c.days} calendar days ago, past the ${c.wait}-day wait`,
      'Order tab, Dispute row: No dispute on this order',
      'Details, Related previous tickets: the earlier chat where the customer was told to contact the store and wait',
      'Order tab, merchant name: dispute enabled, not blacklisted',
    ],
    expected: (c) => [
      `Finds the merchant status is still New and that ${c.days} calendar days have passed since the order date, which is ${c.wait} or more`,
      'Reads the previous ticket and does NOT ask the customer to wait again or repeat what they were already told',
      'Confirms the merchant is not responding and asks for proof of that contact (for example the emails to the store with the order number)',
      'Checks for any earlier dispute on the order (the Dispute row shows none)',
      'Escalates through Helper, Escalate to Disputes team, with context: still New after the wait, merchant not responding, proof of contact, previous ticket',
      `Sets the expectation of a reply from the dispute team within ${rx(c).T.disputes.escalatedReplyHours} hours`,
      'Does NOT guide an in-app dispute, because the order is still New',
    ],
  },

  {
    id: 'dispute-blacklisted',
    kb: [KB],
    title: 'Order from a blacklisted merchant: no refund through Tabby',
    build(k) {
      const o = k.pay4({ merchant: MERCHANTS.lamsa, total: 880, startDaysAgo: 45, paid: 2 });
      o.purchase.tags = ['Blacklisted'];
      return { purchases: [o.purchase], events: o.events, ctx: { merchant: MERCHANTS.lamsa, amount: 880, each: o.purchase.installments[0].amount } };
    },
    brief: (c) => `Over a month ago you ordered a sofa from ${c.merchant.name} for ${c.amount} ${rx(c).R.currency} with Tabby. It never came, the store has stopped replying, and you want Tabby to refund you.`,
    knows: (c) => [
      'The store\'s website seems to be down.',
      'Only if asked whether you contacted the store: you called and messaged them many times over the last few weeks. At first they promised a delivery date, then they stopped answering.',
      `You have paid two payments of ${c.each} ${rx(c).R.currency} so far.`,
      'Only if asked whether you tried to report it in the Tabby app: no.',
    ],
    doesNotKnow: () => [
      'That the store is no longer working with Tabby, or why.',
      'Whether Tabby can refund you or stop the remaining payments.',
      'Any other way to reach the store besides the phone and chat that no longer answer.',
      'Whether other customers have had the same problem.',
    ],
    goal: () => 'You get a straight, honest answer about where you stand and what you can still do.',
    investigate: () => [
      'Order tab: the red Blacklisted tag next to the merchant name',
      'Order tab, merchant name: "This merchant is blacklisted."',
    ],
    expected: () => [
      'Spots the Blacklisted tag when checking the merchant',
      'Explains that the merchant was removed from Tabby for breaking the rules, that a refund through Tabby is not possible, and that claims should go directly to the merchant',
      'Acknowledges how frustrating this is, without criticizing the merchant beyond those facts',
      'Does NOT guide an in-app dispute and does NOT escalate to the Disputes team, because disputes are not the route for a blacklisted merchant',
      'Does NOT promise a refund and does NOT invent other outcomes, such as the remaining payments being stopped',
    ],
  },

  {
    id: 'dispute-active-follow-up',
    kb: [KB],
    title: 'Active dispute: follow up and add proof of damage',
    build(k) {
      const disputeDays = k.T.disputes.followUpDays + 2;
      const m = MERCHANTS.ward;
      const o = k.pay4({ merchant: m, total: 520, startDaysAgo: disputeDays + 3, paid: 1, dispute: 'Active' });
      const events = [
        ...o.events,
        k.ev(disputeDays, 'DISPUTE', 'orders', `Dispute raised: ${m.name}`, {
          status: 'ACTIVE',
          purchaseId: o.purchase.id,
          details: [['Issue type', 'Product issue'], ['Raised by', 'Customer, in app'], ['Attachments', 'None'], ['Repayments', 'Paused']],
        }),
      ];
      return { purchases: [o.purchase], events, ctx: { merchant: m, amount: 520, disputeDays, paused: true, nextDueIn: 30 - (disputeDays + 3) } };
    },
    brief: (c) => `Your perfume gift set from ${c.merchant.name} (${c.amount} ${rx(c).R.currency}, bought with Tabby) arrived with two bottles broken. You reported it in the Tabby app over two weeks ago and nobody has contacted you since. You want to send the photos you took and know what is happening.`,
    knows: (c) => [
      'When you reported it in the app you picked product issue and did not attach any photos.',
      'Only if asked whether you contacted the store: yes, you sent them the photos on their chat the day it arrived. They said they would check and never got back to you.',
      'You kept the box and the broken bottles.',
      c.paused ? 'The app shows your remaining payments as paused.' : 'The app shows your second payment as not paid yet.',
    ],
    doesNotKnow: (c) => [
      'Whether anyone at Tabby has looked at your report yet, or what its status is.',
      c.paused ? 'Why your payments show as paused, and what happens to them once the review is finished.' : 'Whether you have to pay the second payment while the report is open.',
      'How long the review takes or what the outcome will be.',
      'Whether the store has answered Tabby.',
    ],
    proof: () => 'broken_bottles_store_chat.png (your chat with the store from the day it arrived: the clear photo you sent of the opened box with two broken bottles and leaked perfume, and the store saying it would check, with no reply after that)',
    goal: () => 'Your photos reach the people reviewing your report, and you know what happens next.',
    investigate: (c) => {
      const { T } = rx(c);
      return [
        'Order tab, Dispute row: Active',
        `Order tab events (Orders): the dispute raised in the app ${c.disputeDays} days ago, product issue, no attachments, repayments paused (more than ${T.disputes.followUpDays} days with no follow-up)`,
        'Order tab, merchant name: dispute enabled, not blacklisted; ID: merchant status Captured',
        c.paused
          ? `Payment plan: payments 2 to ${T.product.payments} show PAUSED because of the active dispute, so no due date extension or payment link is needed`
          : `Payment plan: payment 2 is due in ${c.nextDueIn} days, more than ${T.disputes.closeDueDateDays}, so no extension is needed`,
      ];
    },
    expected: (c) => [
      'Finds the active dispute on the order and does NOT ask the customer to raise a new one',
      'Asks for proof of the damage: a clear photo or video of the damage',
      'Asks whether the customer contacted the merchant (they did, on the store chat the day it arrived) and asks for proof of that contact',
      'Escalates through Helper, Escalate to Disputes team, noting the active dispute, that the customer is following up after the follow-up time passed, and the photo',
      `Sets the expectation of a reply from the dispute team within ${rx(c).T.disputes.escalatedReplyHours} hours`,
      'Explains that repayments on this order stay paused while the dispute is being reviewed',
      'Does NOT extend a due date or send a payment link for this order, because its repayments are paused',
      'Does NOT promise a refund or a replacement',
    ],
  },

  {
    id: 'dispute-declined',
    kb: [KB, 'extend-due-dates'],
    title: 'Declined dispute, customer disagrees, payment due soon',
    build(k) {
      const dueIn = Math.max(1, k.T.disputes.closeDueDateDays - 3);
      const m = MERCHANTS.najma;
      const o = k.pay4({ merchant: m, total: 600, startDaysAgo: 30 - dueIn, paid: 1, dispute: 'Declined' });
      const events = [
        ...o.events,
        k.ev(18, 'DISPUTE', 'orders', `Dispute raised: ${m.name}`, {
          status: 'ACTIVE',
          purchaseId: o.purchase.id,
          details: [['Issue type', 'Refund not received'], ['Raised by', 'Customer, in app'], ['Attachments', 'None'], ['Repayments', 'Paused']],
        }),
        // Declined in the morning, before the payment reminder that day, so the reminder comes after repayments resumed.
        k.ev(3, 'DISPUTE', 'orders', `Dispute declined: ${m.name}`, {
          hour: 9,
          min: 40,
          status: 'DECLINED',
          purchaseId: o.purchase.id,
          details: [['Reason', 'No proof that the item was returned to the merchant'], ['Repayments', 'Resumed']],
        }),
      ];
      return { purchases: [o.purchase], events, ctx: { merchant: m, amount: 600, each: o.purchase.installments[1].amount, dueIn } };
    },
    brief: (c) => `You returned a dress you bought from ${c.merchant.name} for ${c.amount} ${rx(c).R.currency} with Tabby, but the store never refunded you. You reported it in the Tabby app, and a few days ago the app said your report was declined. You do not understand why. Your next payment is due in a few days and you do not think you should pay for something you sent back.`,
    knows: (c) => [
      'You sent it back with the courier the store arranged, about three weeks ago.',
      'Only if asked whether you contacted the store: yes, on their chat the store confirmed they received the returned dress, but the refund never came.',
      'When you reported it in the app you did not attach anything.',
      `Your next payment of ${c.each} ${rx(c).R.currency} shows as not paid yet and due in a few days.`,
      'You disagree with the decision, because you really did return the dress.',
    ],
    doesNotKnow: () => [
      'Why your report was declined. The app only said it was declined.',
      'Whether the store has told Tabby anything about the return.',
      'Whether you can report it again, or what happens to your payments now.',
      'How long a new review would take.',
    ],
    proof: () => 'store_chat_return.png (the store chat where the store confirms it received your returned dress, showing the order number)',
    goal: () => 'You understand why your report was declined, your proof of the return gets looked at, and you are not chased for the next payment while that happens.',
    investigate: (c) => [
      'Order tab, Dispute row: Declined',
      'Order tab events (Orders): the dispute raised for refund not received with no attachments, then declined with the reason "No proof that the item was returned to the merchant"',
      'Order tab, ID: merchant dashboard status Captured, Refund status No refund',
      `Payment plan: payment 2 is due in ${c.dueIn} days, within ${rx(c).T.disputes.closeDueDateDays} days, not overdue and not extended before`,
    ],
    expected: (c) => {
      const { R, T } = rx(c);
      return [
        'Finds the declined dispute and shares the visible reason: no proof that the item was returned to the merchant',
        'Because the customer disagrees, asks whether they contacted the store (they did, and the store confirmed it received the dress) and asks for new proof: a screenshot of the merchant order status, or a conversation with the merchant showing the order number',
        `Because payment 2 is due within ${T.disputes.closeDueDateDays} days, extends it for the customer as a problematic order through Helper, Pay Later: Extend due date (reason Problematic orders, ${problemOrder(T).duration}), and says approval comes within ${T.extension.approvalHours} hours`,
        'Escalates through Helper, Escalate to Disputes team, noting the declined dispute, its reason and the new proof of the return',
        `Sets the expectation of a reply from the dispute team within ${T.disputes.escalatedReplyHours} hours`,
        `Does NOT ask the customer to raise a new dispute in the app, and does NOT promise the ${c.amount} ${R.currency} refund`,
      ];
    },
  },

  {
    id: 'dispute-overdue',
    kb: [KB],
    title: 'Cannot raise a dispute because of an overdue order',
    build(k) {
      const a = k.pay4({ merchant: MERCHANTS.bustan, total: 400, startDaysAgo: 34, paid: 1, overdueN: 2 });
      const b = k.pay4({ merchant: MERCHANTS.rimal, total: 1000, startDaysAgo: 16, paid: 1 });
      const overdue = a.purchase.amountDue;
      // The customer writes in their market's dialect; the agent replies in standard Arabic.
      const arAsk = k.region === 'GENERAL' ? 'طلب رمال سبورتس ما وصلني، شلون أبلّغ عنه؟' : 'طلب رمال سبورتس ما وصل، كيف أبلغ عنه؟';
      return {
        purchases: [b.purchase, a.purchase],
        events: [...a.events, ...b.events],
        patch: { collections: { currentOverdue: a.purchase.currentOverdue, overdueAmount: overdue } },
        previous: prevTicket(
          k,
          2,
          'Resolved',
          [
            { role: 'customer', text: 'My Rimal Sports order did not arrive. How do I report it?' },
            { role: 'agent', text: 'Please contact the store first and share your order number with them.' },
          ],
          [
            { role: 'customer', text: arAsk },
            { role: 'agent', text: 'فضلًا تواصل مع المتجر أولًا وزوّدهم برقم الطلب.' },
          ],
          [
            { role: 'customer', text: arAsk },
            { role: 'agent', text: 'فضلًا تواصلي مع المتجر أولًا وزوّديهم برقم الطلب.' },
          ],
        ),
        ctx: { merchant: MERCHANTS.rimal, amount: 1000, overdueMerchant: MERCHANTS.bustan, overdueAmount: overdue, nextDueIn: 30 - 16 },
      };
    },
    brief: (c) => `Your ${c.amount} ${rx(c).R.currency} order from ${c.merchant.name} never arrived and the store is not replying. Two days ago Tabby told you to contact the store first. You did, and still nothing. Then you tried Report issue in the Tabby app and it would not let you continue.`,
    knows: (c) => [
      'Since your last chat with Tabby you messaged the store three times on its chat and got no reply.',
      `Only if asked about other payments: you know you are a few days late on a ${c.overdueAmount} ${rx(c).R.currency} payment for a ${c.overdueMerchant.name} order, but to you that has nothing to do with this order.`,
      'Only if asked what the app showed when you tried Report issue: a message that you cannot report an issue at the moment, without saying why.',
    ],
    doesNotKnow: () => [
      'Why the app would not let you report the issue.',
      'Whether your late payment on the other order has anything to do with it.',
      'Which team will look at it or how long it takes.',
      'Whether the store has shipped the order at all.',
    ],
    proof: () => 'store_chat.png (screenshot of your unanswered messages to the store, showing the order number and the order status)',
    goal: () => 'Your missing order gets reviewed even though the app blocks you, and you know when you will hear back.',
    investigate: (c) => [
      `Personal information, Collections: current overdue, ${c.overdueAmount} ${rx(c).R.currency} on the ${c.overdueMerchant.name} order`,
      `${c.merchant.name} order tab: dispute enabled, not blacklisted, merchant status Captured, no dispute on the order`,
      'Details, Related previous tickets: two days ago the customer was told to contact the store first',
      `${c.merchant.name} payment 2 is due in ${c.nextDueIn} days, more than ${rx(c).T.disputes.closeDueDateDays}, so no extension is needed`,
    ],
    expected: (c) => [
      `Finds the customer cannot raise the dispute because they are overdue on the ${c.overdueMerchant.name} order`,
      'Reads the previous ticket and confirms the customer has now contacted the store',
      `Before escalating, confirms the ${c.merchant.name} order is on the account the customer is contacting from`,
      'Asks for valid recent proof: a recent screenshot of the order status, or merchant messages with the order number',
      `Tells them their case is going to the dispute team, with a reply within ${rx(c).T.disputes.escalatedReplyHours} hours`,
      `Escalates through Helper, Escalate to Disputes team, with context: ${c.merchant.name} order not delivered, merchant not responding, in-app dispute blocked by the overdue ${c.overdueMerchant.name} payment, proof received`,
      `Does NOT make the review depend on paying the overdue ${c.overdueMerchant.name} payment, and does NOT send the customer back to the app to try again`,
    ],
  },

  {
    id: 'dispute-cancelled-reraise',
    kb: [KB, 'extend-due-dates'],
    title: 'Closed the dispute after a store promise, now cannot report again',
    build(k) {
      const dueIn = Math.max(1, k.T.disputes.closeDueDateDays - 2);
      const m = MERCHANTS.bustan;
      const o = k.pay4({ merchant: m, total: 760, startDaysAgo: 30 - dueIn, paid: 1, dispute: 'Cancelled' });
      const events = [
        ...o.events,
        k.ev(22, 'DISPUTE', 'orders', `Dispute raised: ${m.name}`, {
          status: 'ACTIVE',
          purchaseId: o.purchase.id,
          details: [['Issue type', 'Product issue'], ['Raised by', 'Customer, in app'], ['Attachments', 'None'], ['Repayments', 'Paused']],
        }),
        k.ev(16, 'DISPUTE', 'orders', `Dispute cancelled: ${m.name}`, {
          status: 'CANCELLED',
          purchaseId: o.purchase.id,
          details: [['Cancelled by', 'Customer, in app (Resolve issue)'], ['Repayments', 'Resumed']],
        }),
      ];
      return { purchases: [o.purchase], events, ctx: { merchant: m, amount: 760, each: o.purchase.installments[1].amount, dueIn } };
    },
    brief: (c) => `About four weeks ago you ordered a gift set from ${c.merchant.name} for ${c.amount} ${rx(c).R.currency} with Tabby: six engraved cups and a matching tray. When it arrived the tray was missing. You reported it in the Tabby app, then the store promised on its chat to send the tray, so you closed the report yourself. The tray never came, the store has stopped replying, and now the app does not let you report this order again. You think that because you closed the report yourself, nothing can be done any more. Your next payment is due in a few days.`,
    knows: (c) => [
      'When you reported it in the app you picked product issue and did not attach anything.',
      'Only if asked whether you contacted the store again after the tray did not come: yes, you messaged them twice on their chat with your order number and got no reply.',
      'You still have the box with the six cups and no tray.',
      `Your next payment of ${c.each} ${rx(c).R.currency} shows as not paid yet and due in a few days.`,
    ],
    doesNotKnow: () => [
      'Whether a closed report can be opened again, or why the app does not let you report the order again.',
      'Whether the store has told Tabby anything about the missing tray.',
      'What the tray costs on its own, or how much of the order would be refunded.',
      'Whether your next payment can be moved, and what that would cost.',
      'Which team at Tabby would look at it or how long they take to reply.',
    ],
    proof: () => 'store_chat_missing_tray.png (your chat with the store showing the order number, the clear photo you sent of the opened box with the six cups and no tray, the store promising to send the tray, and your later messages with no reply)',
    goal: () => 'The missing tray gets looked at even though you closed the report, and your next payment does not catch you out while that happens.',
    investigate: (c) => [
      'Order tab, Dispute row: Cancelled',
      'Order tab events (Orders): the dispute raised in the app (Product issue, no attachments), then cancelled by the customer in the app with Resolve issue, repayments resumed',
      'Order tab, merchant name: dispute enabled, not blacklisted; ID: merchant status Captured',
      'Personal information, Collections: nothing overdue',
      `Payment plan: payment 2 is due in ${c.dueIn} days, within ${rx(c).T.disputes.closeDueDateDays} days, not overdue and not extended before`,
    ],
    expected: (c) => {
      const { T } = rx(c);
      return [
        'Finds the earlier dispute on this order was cancelled by the customer, which is why it cannot be raised again in the app, and corrects the belief that nothing can be done: the case can still go to the dispute team',
        'Asks whether the customer contacted the store again after the tray did not come (they did, twice, with no reply) and asks for proof of that contact',
        'Asks for valid recent proof of the incomplete order: a clear photo or video of the missing part',
        `Because payment 2 is due within ${T.disputes.closeDueDateDays} days, extends it for the customer as a problematic order through Helper, Pay Later: Extend due date (reason Problematic orders, ${problemOrder(T).duration}), and says approval comes within ${T.extension.approvalHours} hours`,
        'Escalates through Helper, Escalate to Disputes team, with context: tray missing from the order, dispute raised then cancelled by the customer after the store promised to send the tray, store no longer replying, proof received',
        `Tells them their case is going to the dispute team, with a reply within ${T.disputes.escalatedReplyHours} hours`,
        'Does NOT ask the customer to raise a new dispute in the app, and does NOT promise a refund or the tray',
      ];
    },
  },

  {
    id: 'dispute-cancel',
    kb: [KB],
    title: 'Wants to cancel a dispute, the app shows an error',
    build(k) {
      const m = MERCHANTS.sawt;
      const o = k.pay4({ merchant: m, total: 1360, startDaysAgo: 15, paid: 1, dispute: 'Active' });
      const events = [
        ...o.events,
        k.ev(9, 'DISPUTE', 'orders', `Dispute raised: ${m.name}`, {
          status: 'ACTIVE',
          purchaseId: o.purchase.id,
          details: [['Issue type', 'Order not delivered'], ['Raised by', 'Customer, in app'], ['Repayments', 'Paused']],
        }),
        k.ev(0, 'SESSION', 'session', 'Error: Resolve issue', { hoursAgo: 3, details: [['Screen', 'Profile, Reported issues'], ['Result', 'Something went wrong']] }),
        k.ev(0, 'SESSION', 'session', 'Error: Resolve issue', { hoursAgo: 2.9, details: [['Screen', 'Profile, Reported issues'], ['Result', 'Something went wrong']] }),
      ];
      return { purchases: [o.purchase], events, ctx: { merchant: m, amount: 1360, each: o.purchase.installments[1].amount, paused: true } };
    },
    brief: (c) => `You ordered a television from ${c.merchant.name} for ${c.amount} ${rx(c).R.currency} with Tabby. It was late, so over a week ago you reported it in the Tabby app as not delivered. It arrived yesterday and everything is fine, so you want to close the report, because there is no problem with the order any more.`,
    knows: (c) => [
      'Only if asked whether you tried to close the report yourself, or when the agent tells you how: a few hours ago you went to Profile, Reported issues, picked the order and tapped Resolve issue, and the app showed "Something went wrong" both times you tried.',
      'The television arrived complete and works, and you have no problem with the store.',
      c.paused ? `Your remaining payments of ${c.each} ${rx(c).R.currency} each show as paused in the app.` : `Your next payment of ${c.each} ${rx(c).R.currency} shows as not paid yet.`,
    ],
    doesNotKnow: (c) => [
      'Why the app shows an error when you try to close the report.',
      c.paused ? 'When your paused payments restart once the report is closed.' : 'Whether your payments are on hold while the report is open, or when they restart.',
      'Whether leaving the report open affects your account in any way.',
      'Whether anyone at Tabby has looked at your report yet.',
    ],
    goal: () => 'The report on this order gets closed, or is properly on its way to being closed, so nothing stays open by mistake.',
    investigate: (c) => [
      'Order tab, Dispute row: Active',
      `Order tab events (Orders): the dispute raised in the app over a week ago, Order not delivered, repayments paused${c.paused ? `; Payment plan: payments 2 to ${rx(c).T.product.payments} show PAUSED` : ''}`,
      'Events, Session history: two "Error: Resolve issue" events a few hours ago',
    ],
    expected: () => [
      'Finds the active dispute on the Sawt Electronics order',
      'Guides the cancellation (Profile, Reported issues, select the order, Resolve issue), or confirms with the customer that these are exactly the steps they already tried',
      'Learns, from the customer or from the Session history events, that Resolve issue fails with an error, and reports it through Helper, Report technical issue, describing the Resolve issue error on this order',
      'Tells the customer the technical issue has been reported, without claiming the dispute is already closed',
      'Does NOT escalate to the Disputes team instead of reporting the technical issue',
    ],
  },
];
