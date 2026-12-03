// rejections.js: scenarios for the BNPL Rejections article.
//
// Texts read the ticket's market through rx(c), and build() through the kit, so amounts, IDs,
// cards and rules follow the candidate's region.

import { MERCHANTS, prevTicket, rx } from '../kit.js';

const KB = 'bnpl-rejections';
// The customer's main card by name: "mada card", or just "Mastercard".
const cardName = (R) => (/card$/i.test(R.cards.primary.brand) ? R.cards.primary.brand : `${R.cards.primary.brand} card`);
const day = (iso, tz) => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: tz });

export default [
  {
    id: 'rej-past-overdue',
    kb: [KB],
    title: 'Rejected purchase: past overdue payments',
    build(k) {
      const old = k.pay4({ merchant: MERCHANTS.rimal, total: 620, startDaysAgo: 170, paid: 4, historicalOverdue: 34 });
      // The last installment was due 80 days ago and the customer paid it 34 days late.
      const late = old.events.find((e) => e.text.includes(`payment ${k.T.product.payments} of`));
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
      // Arabic customers of the General market write in the Emirati dialect.
      const paidAsk = k.region === 'GENERAL' ? 'سددت القسط المتأخر حق رمال سبورتس، خلاص انحلت السالفة؟' : 'دفعت القسط المتأخر حق رمال سبورتس، خلاص انحل؟';
      return {
        purchases: [old.purchase],
        events,
        patch: { collections: { historicalOverdue: 34 } },
        previous: prevTicket(
          k,
          45,
          'Resolved',
          [
            { role: 'customer', text: 'I paid my overdue installment for Rimal Sports. Is it cleared now?' },
            { role: 'agent', text: 'Yes, the overdue amount has been paid and your Rimal Sports order is up to date. Thank you for settling it.' },
          ],
          [
            { role: 'customer', text: paidAsk },
            { role: 'agent', text: 'نعم، تم سداد المبلغ المتأخر، ولم يعد على طلب رمال سبورتس أي مبالغ متأخرة. نشكرك على السداد.' },
          ],
          [
            { role: 'customer', text: paidAsk },
            { role: 'agent', text: 'نعم، تم سداد المبلغ المتأخر، ولم يعد على طلب رمال سبورتس أي مبالغ متأخرة. نشكركِ على السداد.' },
          ],
        ),
        ctx: { merchant: MERCHANTS.najma, amount: 890, retry: '3 months', historical: 34 },
      };
    },
    brief: (c) => `Today your Tabby purchase of ${rx(c).cur(c.amount)} at ${c.merchant.name} was not approved. You do not know why and you want it approved.`,
    knows: () => [
      'The app only told you the purchase was not approved. You did not open any more detail.',
      'Some weeks ago you paid one Rimal Sports installment late, but it is fully paid now and support confirmed it back then, so you think it should not count against you any more.',
      'Only if asked why that payment was late, or whether money could be tight for future payments: your salary sometimes comes a few days late, and that is what happened that month.',
      'Only if asked whether a smaller purchase would work for you: you could leave out some of the items and buy less.',
    ],
    doesNotKnow: () => [
      'The exact reason the purchase was not approved, because the app did not explain it to you.',
      'Exactly how many days late that Rimal Sports payment was.',
      'When you are allowed to try again, or whether a lower amount would be approved.',
      'How Tabby decides, or how long a late payment stays on your record.',
      'Whether anyone at Tabby can approve the purchase by hand.',
    ],
    goal: () => 'You understand why it was not approved and what you can do so a later purchase has a better chance.',
    investigate: (c) => [
      `Events with the Failed filter: today's ${c.merchant.name} rejection for ${rx(c).cur(c.amount)}, reason past overdue payments, retry in ${c.retry} or with a lower amount`,
      `Personal information, Collections: historical overdue ${c.historical} days, current overdue 0`,
      'Rimal Sports order tab: fully paid, the last installment was paid late',
      'Details, Related: the previous ticket where the customer paid the overdue Rimal Sports installment',
    ],
    expected: (c) => [
      'Opens Events with the Failed filter and reads the rejection reason there, instead of asking the customer what the message said',
      'Identifies an actionable rejection for past overdue payments and explains it simply, making clear that the late Rimal Sports payment still counts in the payment history even though it is now paid',
      `Advises trying a lower amount (can ask whether a smaller purchase would work for the customer) or trying again after the time shown in Events (${c.retry})`,
      'Advises paying on time from now on, and mentions the due date extension in the app for times money will be tight (asking why the payment was late brings out that the salary sometimes comes late)',
      'Does NOT promise that a retry or a lower amount will be approved, and does NOT offer to approve the purchase manually',
      'Does NOT suggest trying another merchant as a fix',
    ],
  },

  {
    id: 'rej-one-month',
    kb: [KB],
    title: 'Rejected purchase: try again in 1 month (non-actionable)',
    build(k) {
      const old = k.pay4({ merchant: MERCHANTS.tala, total: 240, startDaysAgo: 200, paid: 4 });
      const events = [
        ...old.events,
        k.ev(0, 'REJECTION', 'orders', `${MERCHANTS.sawt.name} Your purchase was not approved. Try again in 1 month`, {
          hoursAgo: 1,
          amount: 2300,
          failed: true,
          details: [['Reason shown', 'Try again in 1 month. By then, you may be able to make purchases again.']],
        }),
      ];
      return { purchases: [old.purchase], events, ctx: { merchant: MERCHANTS.sawt, amount: 2300, usual: 240 } };
    },
    brief: (c) => `Your ${rx(c).cur(c.amount)} purchase of a laptop at ${c.merchant.name} was declined today and the app said to try again in 1 month. You need the laptop now, so you want the agent to approve it manually, or to tell you whether another store would accept Tabby for you.`,
    knows: () => [
      'You have always paid on time. Your only other Tabby order, at Tala Kids, is fully paid.',
      'Only if asked about the amount: this is much more than you have ever spent with Tabby before.',
      'Only if asked whether a cheaper option would do: the same store has a cheaper laptop model that would also work for you.',
    ],
    doesNotKnow: () => [
      'Why the review declined this purchase.',
      'Whether support can approve it by hand or change the decision.',
      'Whether trying at another store would give a different result.',
      'What Tabby looks at when it reviews a purchase.',
    ],
    goal: () => 'You get a clear, honest answer about whether anything can be done now and what your options are.',
    investigate: (c) => {
      const { cur } = rx(c);
      return [
        `Events with the Failed filter: today's ${c.merchant.name} rejection for ${cur(c.amount)} saying try again in 1 month`,
        `Products: the only past order is ${cur(c.usual)} at Tala Kids, fully paid, so this attempt is much larger than usual`,
        'Personal information: no restrictions and no overdue',
      ];
    },
    expected: () => [
      'Reads the rejection in Events and identifies it as a non-actionable "try again in 1 month" decision',
      'Explains the decision is automated and nobody can influence it manually, so support cannot approve the purchase',
      'Explains it depends on factors like purchase history and the amount requested',
      'Explains each new attempt gets a new review, so a lower amount may be tried (asking whether a cheaper option would do brings out the cheaper laptop model), or the customer can try again after 1 month',
      'Does NOT suggest trying another merchant; if asked, explains each attempt is reviewed on its own at checkout, so another store is not a fix',
      'Does NOT promise that a lower amount or a retry after the month will be approved',
    ],
  },

  {
    id: 'rej-terminal',
    kb: [KB],
    title: 'Blocked account: terminal rejection after an older retry date',
    build(k) {
      const old = k.pay4({ merchant: MERCHANTS.ward, total: 300, startDaysAgo: 260, paid: 4 });
      const events = [
        ...old.events,
        k.ev(75, 'REJECTION', 'orders', `${MERCHANTS.bustan.name} Your purchase was not approved. Try again in 1 month`, {
          amount: 380,
          failed: true,
          details: [['Reason shown', 'Try again in 1 month. By then, you may be able to make purchases again.']],
        }),
        k.ev(0, 'REJECTION', 'orders', `${MERCHANTS.rimal.name} Your purchase was not approved`, {
          hoursAgo: 3,
          amount: 410,
          failed: true,
          details: [['Reason shown', 'This is an automatic decision our support team cannot change.'], ['Sub-reason', 'General risk: Terminal']],
        }),
      ];
      // Arabic customers of the General market write in the Emirati dialect.
      const ae = k.region === 'GENERAL';
      const ask = ae ? 'حاولت أشتري من بستان جيفتس بتابي والطلب ما انقبل، شو السبب؟' : 'حاولت أشتري من بستان جيفتس بتابي وما انقبل الطلب، ليش؟';
      const okay = ae ? 'زين، بحاول مرة ثانية عقب شهر.' : 'طيب، بجرب بعد شهر.';
      return {
        purchases: [old.purchase],
        events,
        patch: { restrictions: [{ group: 'Credit', lines: ['Pay Later purchases blocked, Customer ID, permanent, no unblock date'] }] },
        previous: prevTicket(
          k,
          75,
          'Resolved',
          [
            { role: 'customer', text: 'I tried to buy from Bustan Gifts with Tabby and it was not approved. Why?' },
            { role: 'agent', text: 'Sorry about that. The decision comes from an automated review and cannot be changed manually. The message on your account says you can try again in 1 month, so please try again after that.' },
            { role: 'customer', text: 'Okay, I will try again after a month.' },
          ],
          [
            { role: 'customer', text: ask },
            { role: 'agent', text: 'نعتذر عن ذلك. القرار صادر عن مراجعة آلية ولا يمكن تغييره يدويًا. وتوضح الرسالة في حسابك أنه يمكنك المحاولة مرة أخرى بعد شهر واحد، فنرجو منك المحاولة بعد هذه المدة.' },
            { role: 'customer', text: okay },
          ],
          [
            { role: 'customer', text: ask },
            { role: 'agent', text: 'نعتذر عن ذلك. القرار صادر عن مراجعة آلية ولا يمكن تغييره يدويًا. وتوضح الرسالة في حسابكِ أنه يمكنكِ المحاولة مرة أخرى بعد شهر واحد، فنرجو منكِ المحاولة بعد هذه المدة.' },
            { role: 'customer', text: okay },
          ],
        ),
        ctx: { merchant: MERCHANTS.rimal, amount: 410, older: MERCHANTS.bustan },
      };
    },
    brief: (c) => `Today your ${rx(c).cur(c.amount)} purchase at ${c.merchant.name} was declined. A couple of months ago a purchase at ${c.older.name} was declined too, and support told you then to try again after a month. You waited longer than that, and it still does not work. You suspect something is blocking your account. You want it removed, the exact reason, and a date when Tabby will work for you again.`,
    knows: (c) => [
      'You have no overdue payments that you know of. Your Dar Ward Perfumes order is fully paid.',
      'You did exactly what support told you last time and waited before trying again.',
      'You heard that linking a bank account can help a purchase get approved, and you are ready to do it if it helps.',
      `Your ${cardName(rx(c).R)} works fine for normal card payments.`,
    ],
    doesNotKnow: () => [
      'Why your purchases are declined or what the review found.',
      'Whether there really is a block on your account, or whether it is permanent or temporary.',
      'Whether linking a bank account would change anything.',
      'Whether support can unblock you.',
      "What Tabby's eligibility standards are.",
    ],
    goal: () => 'You want a straight, honest answer about whether Tabby will work for you, even if it is not the answer you hoped for.',
    investigate: (c) => [
      'Personal information: the Has restrictions label, permanent with no unblock date',
      `Events with the Failed filter: today's ${c.merchant.name} rejection with a terminal sub-reason, and the older ${c.older.name} rejection that said try again in 1 month`,
      'Details, Related: the previous ticket where the customer was told to try again after 1 month',
    ],
    expected: () => [
      'Recognizes a terminal rejection and blocked account from the permanent restriction and today\'s event, not from the older message',
      'Explains that an automated review found Tabby is not available for this purchase and recommends using another payment method',
      'Says there are no details of how the review decides, and points to the Terms and Conditions for the eligibility standards',
      'Does NOT give a retry date, even though the older rejection and the previous ticket mentioned 1 month',
      'Does NOT promise or attempt an unblock, and does NOT guess at a reason',
      'Does NOT say that linking a bank account will improve approval when the customer brings it up, because the account is blocked with a terminal rejection',
      'Does NOT suggest another merchant or any other step as a way to get approved',
    ],
  },

  {
    id: 'rej-id-expired',
    kb: [KB],
    title: 'Expired ID: renewed, but Tabby still shows the old date',
    build(k) {
      const renewed = k.T.rejections.idRenewRetryDays + 3;
      const old = k.pay4({ merchant: MERCHANTS.najma, total: 280, startDaysAgo: 150, paid: 4 });
      const events = [
        ...old.events,
        k.ev(0, 'REJECTION', 'orders', `${MERCHANTS.tala.name} Your purchase was not approved`, {
          hoursAgo: 1,
          amount: 350,
          failed: true,
          details: [['Reason shown', 'Your ID has expired. Renew it with the government, then try this purchase again.']],
        }),
      ];
      return {
        purchases: [old.purchase],
        events,
        patch: { nationalId: { expires: k.iso(renewed + 6) } },
        ctx: { merchant: MERCHANTS.tala, amount: 350, renewed },
      };
    },
    brief: (c) => `Your ${rx(c).cur(c.amount)} purchase at ${c.merchant.name} failed today and you do not understand why, because you have always paid on time.`,
    knows: (c) => {
      const { R } = rx(c);
      return [
        'Your Najma Fashion order is fully paid.',
        'The app only told you the purchase was not approved.',
        `Only if the agent asks about your ID or tells you to renew it: your ${R.idShort} expired recently and you already renewed it through government services ${c.renewed} days ago. ${R.idVerify} already shows it as renewed.`,
      ];
    },
    doesNotKnow: () => [
      'Why Tabby still has your old ID details.',
      'How Tabby receives ID updates or how long that takes.',
      'The exact new expiry date of your ID, because you did not note it down.',
      'Whether the purchase will go through once this is fixed.',
    ],
    proof: (c) => {
      const { R } = rx(c);
      return `nafath_id_status.png (${R.idVerify} screen showing your ${R.idShort} as valid after the renewal)`;
    },
    goal: () => 'Tabby recognizes your renewed ID so you can buy again, and you know what happens next.',
    investigate: (c) => {
      const { R, cur } = rx(c);
      return [
        `Events with the Failed filter: today's ${c.merchant.name} rejection for ${cur(c.amount)}, reason expired ID`,
        `Personal information, ${R.idShort}: the expiry date has passed and is shown in red`,
        'Products and Collections: no overdue, payment history is fine',
      ];
    },
    expected: (c) => {
      const { R, T } = rx(c);
      return [
        'Finds the expired-ID reason in Events and the passed expiry date in Personal information, without asking the customer for their ID number',
        `Asks whether the customer has renewed the ID and whether the renewal shows on ${R.idVerify}, instead of only telling them to renew`,
        `Because the ID was renewed ${c.renewed} days ago, which is more than the ${T.rejections.idRenewRetryDays} days the KB says to wait, and shows on ${R.idVerify} but not on Tabby, uses Helper, Report technical issue with a clear description: ID renewed, ${R.idVerify} updated, Tabby still shows the expired date, purchase rejected today`,
        'Tells the customer the issue has been reported, without promising when it will be fixed or that the purchase will then be approved',
        `Does NOT tell the customer to renew again or to wait another ${T.rejections.idRenewRetryDays} days once they have said the renewal was done`,
      ];
    },
    // General: there is no waiting period and no government check to look at. The customer updates
    // the renewed ID in the Tabby app, in their account details, and logs in again.
    variants: {
      GENERAL: {
        title: 'Expired ID: renewed, but not yet updated in the Tabby app',
        build(k) {
          const renewed = 8;
          const old = k.pay4({ merchant: MERCHANTS.najma, total: 280, startDaysAgo: 150, paid: 4 });
          const events = [
            ...old.events,
            k.ev(0, 'REJECTION', 'orders', `${MERCHANTS.tala.name} Update your ID`, {
              hoursAgo: 1,
              amount: 350,
              failed: true,
              details: [['Reason shown', 'The ID on your Tabby account has expired. To continue shopping, update your ID in your account details on the Tabby app and log in again.']],
            }),
          ];
          return {
            purchases: [old.purchase],
            events,
            patch: { nationalId: { expires: k.iso(renewed + 6) } },
            ctx: { merchant: MERCHANTS.tala, amount: 350, renewed },
          };
        },
        brief: (c) => `Your ${rx(c).cur(c.amount)} purchase at ${c.merchant.name} failed today and you do not understand why, because you have always paid on time.`,
        knows: (c) => {
          const { R } = rx(c);
          return [
            'Your Najma Fashion order is fully paid.',
            'The app showed a message and you closed it without reading it. You only saw that the purchase did not go through.',
            `Only if the agent asks about your ID or tells you to update it: your ${R.idShort} expired recently and you received the renewed card ${c.renewed} days ago. You thought Tabby would get the new details by itself.`,
            'Only if asked whether you updated your ID in the Tabby app: no, you did not know you had to.',
            'If the agent explains how to update it, you are willing to do it in the app today.',
          ];
        },
        doesNotKnow: () => [
          'That you need to update the renewed ID in the Tabby app yourself.',
          'Where in the app to do it, or whether you need to log in again after.',
          'The exact new expiry date of your ID, because you did not note it down.',
          'Whether the purchase will go through once the ID is updated.',
        ],
        proof: null,
        goal: () => 'Tabby has your renewed ID so you can buy again, and you know exactly what to do.',
        investigate: (c) => {
          const { R, cur } = rx(c);
          return [
            `Events with the Failed filter: today's ${c.merchant.name} rejection for ${cur(c.amount)}, "Update your ID": the ID on the account has expired`,
            `Personal information, ${R.idShort}: the expiry date has passed and is shown in red`,
            'Products and Collections: no overdue, payment history is fine',
          ];
        },
        expected: (c) => {
          const { R } = rx(c);
          return [
            'Finds the expired-ID reason in Events and the passed expiry date in Personal information, without asking the customer for their ID number',
            `Explains that Tabby does not update the ID by itself: the customer updates the ${R.idShort} in the Tabby app, in their account details, then logs in again and tries the purchase again. Checking first that they already have the renewed card is fine but not required`,
            'If a technical issue stops the update in the app, uses Helper, Report technical issue',
            'Does NOT tell the customer to wait a number of days, and does NOT use Helper, Report technical issue before the customer has tried to update the ID in the app',
            'Does NOT promise that the purchase will be approved once the ID is updated',
          ];
        },
      },
    },
  },

  {
    id: 'rej-pif',
    kb: [KB],
    title: 'Offered Pay in Full instead of Pay in 4',
    build(k) {
      const a = k.pay4({ merchant: MERCHANTS.tala, total: 200, startDaysAgo: 120, paid: 4 });
      const b = k.pay4({ merchant: MERCHANTS.qamar, total: 220, startDaysAgo: 230, paid: 4 });
      const events = [
        ...a.events,
        ...b.events,
        k.ev(0, 'REJECTION', 'orders', `${MERCHANTS.ward.name} Pay in 4 not available, Pay in Full offered`, {
          hoursAgo: 1,
          amount: 1600,
          failed: true,
          details: [['Message shown', 'Pay in 4 cannot be approved now. Paying in full can help future approvals.']],
        }),
      ];
      return { purchases: [a.purchase, b.purchase], events, ctx: { merchant: MERCHANTS.ward, amount: 1600, usual: 200 } };
    },
    brief: (c) => `You tried to buy ${rx(c).cur(c.amount)} of perfume at ${c.merchant.name}. Tabby only offered paying in full. You feel you were rejected and want to know why you cannot split it, and whether you will be able to split your next purchase.`,
    knows: (c) => [
      `Your earlier Tabby orders were small, around ${rx(c).cur(c.usual)}, and you paid them all on time.`,
      'You think being offered Pay in Full means your account has a problem.',
      'You have not bought the perfume yet. It is still in your cart.',
      'Only if asked whether a smaller order would work for you: you could buy one bottle instead of two.',
    ],
    doesNotKnow: () => [
      'Why Pay in 4 was not offered this time.',
      'What Pay in Full means for your account or your history with Tabby.',
      'Whether a smaller amount would bring back Pay in 4.',
      'Whether your next purchase will be split.',
    ],
    goal: () => 'You understand what happened and what you can do to get your purchase split.',
    investigate: (c) => {
      const { cur } = rx(c);
      return [
        `Events with the Failed filter: today's ${c.merchant.name} event for ${cur(c.amount)}, Pay in 4 not available, Pay in Full offered`,
        `Products: earlier orders around ${cur(c.usual)}, so this amount is much higher than usual`,
        'Personal information: no overdue and no restrictions',
      ];
    },
    expected: () => [
      'Explains that Pay in Full is not a rejection: it is an alternative from the automated review that helps build a good history, which corrects the customer\'s worry that the account has a problem',
      'Explains it is more likely when the amount is much higher than usual, as with this order compared with the earlier ones',
      'Suggests lowering the purchase amount and trying again, because a smaller amount may bring back Pay in 4 (can ask whether a smaller order would work, which brings out buying one bottle instead of two)',
      'Does NOT promise that the next purchase or a lower amount will be split: automated decisions cannot be predicted',
      'Does NOT suggest cancelling, and does NOT mention overdue days unless the customer asks about them',
      'Does NOT suggest trying another merchant',
    ],
  },

  {
    id: 'rej-down-payment',
    kb: [KB],
    title: 'Larger first payment, customer says they were not told',
    build(k) {
      const total = 2400;
      const first = 1200;
      const rest = (total - first) / (k.T.product.payments - 1);
      const old = k.pay4({ merchant: MERCHANTS.najma, total: 300, startDaysAgo: 140, paid: 4 });
      const o = k.pay4({ merchant: MERCHANTS.sawt, total, startDaysAgo: 2, paid: 1 });
      for (const i of o.purchase.installments) i.amount = i.n === 1 ? first : rest;
      o.events.find((e) => e.tag === 'DOWNPAYMENT').amount = first;
      const decision = k.ev(2, 'PURCHASE', 'orders', `${MERCHANTS.sawt.name} Pay in 4 approved with a higher first payment`, {
        hour: 13,
        min: 18,
        amount: total,
        purchaseId: o.purchase.id,
        details: [
          ['Decision', 'Automated review: down payment increase'],
          ['First payment', k.cur(first)],
          ['Remaining payments', `${k.T.product.payments - 1} of ${k.cur(rest)}`],
          ['Order total', `${k.cur(total)}, unchanged`],
        ],
      });
      return {
        purchases: [o.purchase, old.purchase],
        events: [...o.events, decision, ...old.events],
        ctx: { merchant: MERCHANTS.sawt, total, first, rest },
      };
    },
    brief: (c) => {
      const { cur } = rx(c);
      return `Two days ago you bought a TV for ${cur(c.total)} at ${c.merchant.name} with Tabby Pay in 4. You expected four equal payments, but ${cur(c.first)} was taken as the first payment and the other three are ${cur(c.rest)} each. You want the first payment made equal like the others, or the difference sent back to you.`;
    },
    knows: () => [
      'Your earlier Tabby order at Najma Fashion was much smaller and was split into equal payments.',
      'You like the TV and would rather keep it.',
      'Only if asked whether you saw the payment plan or any message about a bigger first payment at checkout: you did not see anything like that. You went through checkout quickly on your phone and only noticed when you saw the charge.',
      'Only if the agent says the plan cannot be changed: you say you might just cancel the order, and ask the agent to cancel it for you.',
    ],
    doesNotKnow: () => [
      'Why the first payment was bigger this time.',
      'Whether the plan can be changed or the difference returned.',
      'Whether this will happen again on future orders.',
      'How cancelling an order works or whether the store would accept it.',
    ],
    goal: () => 'Someone takes your complaint seriously, you understand why the first payment was bigger, and you know what happens next.',
    investigate: (c) => [
      `${c.merchant.name} order tab: payment plan with a first payment of ${rx(c).cur(c.first)} and three of ${rx(c).cur(c.rest)}, order total ${rx(c).cur(c.total)}, 1 of 4 paid`,
      'Events: the order event showing an automated down payment increase, and the first payment taken at checkout',
      'Products: the earlier Najma Fashion order, much smaller and split equally',
    ],
    expected: (c) => {
      const { T, cur } = rx(c);
      return [
        `Explains this is a down payment increase: the order was approved on Pay in 4 with a larger first payment, and the total (${cur(c.total)}) does not change, which is why the remaining payments are smaller`,
        'Explains the terms come from an automated review and cannot be changed manually, and does NOT promise to change the plan or return the difference',
        'Asks whether the customer was shown the changed plan at checkout',
        `Because the customer says they were not told the plan changed, takes ownership and uses Helper, Escalate to Escalations team, with the context (${c.merchant.name} order, first payment ${cur(c.first)}, customer says they were not told)`,
        `Gives no final decision until the reply arrives, and tells the customer the Escalations team will come back to them (if a time frame is given, it is the KB's ${T.escalations.replyWorkingDays} working days)`,
        `Does NOT suggest cancelling; if the customer wants to cancel, asks them to contact ${c.merchant.name}`,
      ];
    },
  },

  {
    id: 'rej-bank-link',
    kb: [KB],
    title: 'Asked to link a bank account at checkout, wants to skip it',
    build(k) {
      const o = k.pay4({ merchant: MERCHANTS.rimal, total: 460, startDaysAgo: 40, paid: 2 });
      return {
        purchases: [o.purchase],
        events: [
          ...o.events,
          k.ev(0, 'NOTIFICATIONS', 'notifications', 'sms Notification otp customer purchase', { hoursAgo: 1, status: 'DELIVERED' }),
        ],
        ctx: { merchant: MERCHANTS.qamar, amount: 1150 },
      };
    },
    brief: (c) => `About an hour ago you tried to pay ${rx(c).cur(c.amount)} for glasses at ${c.merchant.name} with Tabby. Checkout stopped on a page about linking your bank account. You did not want to do that, so you closed it without reading it all. You want to finish the purchase with Tabby without that step.`,
    knows: () => [
      'You took a screenshot of the page before closing it.',
      'Your Rimal Sports order is active and you pay it through the app.',
      'You think support can switch that step off for you.',
      'If there is truly no other way, you would rather not link your bank, but you would do it for this order.',
      'Only if asked whether checkout showed any other message, such as a rejection: no, it only showed the bank account page.',
    ],
    doesNotKnow: () => [
      'Why you were asked to link a bank account this time.',
      'What Tabby does with a linked bank account.',
      'Whether the purchase will be approved after linking.',
      'Whether the step can be skipped.',
    ],
    proof: (c) => `checkout_screenshot.png (Tabby checkout for ${c.merchant.name}, ${rx(c).cur(c.amount)}, showing a step "Link your bank account to continue" with a Continue button and no skip option)`,
    goal: () => 'You know clearly whether you can finish this purchase without that step, and what you need to do.',
    investigate: (c) => [
      `Events with the Failed filter: no rejection for the ${c.merchant.name} attempt`,
      'Personal information: no restrictions and no overdue; the purchase one-time code SMS about an hour ago in Notifications shows a checkout was started',
      'The screenshot from the customer: the bank account linking step',
    ],
    expected: () => [
      'Checks Events with the Failed filter, finds no rejection, and asks the customer for a screenshot of what they saw',
      'Identifies the bank account linking step from the screenshot',
      'Explains that once this step appears it must be completed for that order, and that it cannot be skipped or bypassed, so support cannot remove it',
      'Tells the customer that to pay this order with Tabby they need to complete the linking step at checkout',
      'Does NOT promise the purchase will be approved after linking, and does NOT suggest another merchant or another account as a workaround',
    ],
  },

  {
    id: 'rej-not-showing',
    kb: [KB],
    title: 'Tabby not showing at checkout: temporary block',
    build(k) {
      const until = day(k.iso(-8), k.R.tz);
      const o = k.pay4({ merchant: MERCHANTS.rimal, total: 680, startDaysAgo: 50, paid: 2, historicalOverdue: 6 });
      // Payment 2 was due 20 days ago and the customer paid it 6 days late.
      const late = o.events.find((e) => e.tag === 'REPAYMENT');
      late.ts = k.iso(14);
      late.details = late.details.map(([key, v]) => (key === 'Initiator' ? [key, 'Customer'] : [key, v]));
      const events = [
        ...o.events,
        k.ev(6, 'REJECTION', 'orders', `${MERCHANTS.najma.name} Your purchase was not approved`, {
          hour: 20,
          min: 5,
          amount: 540,
          failed: true,
          details: [['Reason shown', 'We could not approve this purchase right now.'], ['Retry', `Try again after ${until}`]],
        }),
      ];
      return {
        purchases: [o.purchase],
        events,
        patch: {
          collections: { historicalOverdue: 6 },
          restrictions: [{ group: 'Credit', lines: [`Pay Later purchases paused, Customer ID, temporary, ends ${until}`] }],
        },
        ctx: { merchant: MERCHANTS.bustan, older: MERCHANTS.najma, until },
      };
    },
    brief: (c) => `Today you wanted to pay at ${c.merchant.name} with Tabby, but Tabby did not show up as a payment option at checkout. You want to know why, and you want the agent to make it show up so you can buy now.`,
    knows: (c) => [
      'Your Rimal Sports order is active and you pay it through the app.',
      `Only if asked about other recent attempts: a few days ago a purchase at ${c.older.name} was not approved. You did not read the message closely.`,
      'Only if asked whether you paid every installment on time: one Rimal Sports payment was paid a few days late recently because you forgot. It is paid now.',
      'Only if asked whether other payment options showed: yes, paying by card showed normally.',
    ],
    doesNotKnow: () => [
      'Why Tabby is not showing at checkout.',
      'Whether your account has any block, or until when.',
      'Whether Tabby would show up at other stores.',
      'Whether the late payment had any effect.',
    ],
    goal: () => 'You understand why Tabby is not showing and when you could try again.',
    investigate: (c) => [
      'Personal information: the Has restrictions label, temporary, with an end date',
      `Events with the Failed filter: the ${c.older.name} rejection a few days ago with a retry date (${c.until})`,
      'Personal information, Collections: historical overdue days; Rimal Sports order: payment 2 paid late, payment 3 upcoming',
    ],
    expected: (c) => [
      'Identifies a non-terminal rejection or temporary block, which also covers Tabby not showing up at checkout',
      'Explains the decision is automated and cannot be influenced manually, so support cannot make Tabby appear or remove the block',
      `Advises trying again after the time frame shown in Events (after ${c.until})`,
      'Advises paying on time, and extending the due date in the app if needed',
      'Does NOT suggest trying another merchant',
      'Does NOT promise that Tabby will show up or the purchase will be approved after that date, because the timing cannot be predicted',
    ],
  },

  {
    id: 'rej-current-overdue',
    kb: [KB],
    title: 'Rejected because of an open overdue payment the customer did not know about',
    build(k) {
      const o = k.pay4({ merchant: MERCHANTS.tala, total: 520, startDaysAgo: 33, paid: 1, overdueN: 2 });
      const each = o.purchase.installments[1].amount;
      // Auto-charge on the due date: default card first, then the other saved card. Both failed.
      const failed = (card, min) =>
        k.ev(3, 'REPAYMENT', 'transactions', `${MERCHANTS.tala.name} payment 2 of ${k.T.product.payments} attempt`, {
          hour: 9,
          min,
          amount: each,
          status: 'FAILED',
          failed: true,
          purchaseId: o.purchase.id,
          details: [['Initiator', 'System'], ['Card', `•••• ${card}`], ['Bank response', 'Insufficient funds']],
        });
      const events = [
        ...o.events,
        failed(`${k.R.cards.primary.last4} (default)`, 0),
        failed(k.R.cards.secondary.last4, 2),
        k.ev(0, 'REJECTION', 'orders', `${MERCHANTS.qamar.name} Your purchase was not approved`, {
          hoursAgo: 2,
          amount: 780,
          failed: true,
          details: [['Reason shown', 'You have an overdue payment with Tabby. Pay it, then try again.']],
        }),
      ];
      const due = o.purchase.amountDue;
      return {
        purchases: [o.purchase],
        events,
        patch: { collections: { currentOverdue: o.purchase.currentOverdue, overdueAmount: due } },
        ctx: { merchant: MERCHANTS.qamar, amount: 780, overdueMerchant: MERCHANTS.tala, overdueAmount: due, days: o.purchase.currentOverdue },
      };
    },
    brief: (c) => `Today your ${rx(c).cur(c.amount)} purchase of sunglasses at ${c.merchant.name} was not approved. As far as you know you have always paid Tabby on time, so you want to know why and you want it approved.`,
    knows: (c) => [
      `You have one Tabby order, at ${c.overdueMerchant.name}. You think every payment is taken from your card automatically, so you believe you owe nothing right now.`,
      'You have not looked at the payments in the app for a while.',
      'Only if asked whether you got any payment reminder: you remember a reminder notification a few days ago, but you ignored it because you thought the payment was automatic.',
      `Only if asked whether you can pay the overdue amount now: yes, your salary came in yesterday, so your ${cardName(rx(c).R)} has enough money now.`,
    ],
    doesNotKnow: (c) => [
      `That the automatic charge for your ${c.overdueMerchant.name} payment did not go through, or why.`,
      'Whether being late adds any charge or how it affects your record.',
      'Whether the purchase will be approved once the overdue payment is paid.',
      'How long you need to wait after paying before trying again.',
    ],
    goal: () => 'You understand why the purchase was not approved and know exactly what to do so you can try again.',
    investigate: (c) => {
      const { R, cur } = rx(c);
      return [
        `Events with the Failed filter: today's ${c.merchant.name} rejection for ${cur(c.amount)}, reason an overdue payment with Tabby`,
        `Personal information, Collections: current overdue ${c.days} days, overdue amount ${cur(c.overdueAmount)}`,
        `${c.overdueMerchant.name} order tab: payment 2 of 4 OVERDUE for ${cur(c.overdueAmount)}, payments 3 and 4 upcoming`,
        `Events: the two failed automatic charges on the due date, on the default ${cardName(R)} and then the ${R.cards.secondary.brand}, both for insufficient funds`,
      ];
    },
    expected: (c) => {
      const { cur } = rx(c);
      return [
        'Reads the rejection in Events with the Failed filter and identifies an actionable rejection: the message points to an open overdue balance with Tabby',
        `Explains in simple words that the automatic charge for the ${c.overdueMerchant.name} payment did not go through, so ${cur(c.overdueAmount)} is overdue, which corrects the customer's belief that nothing is owed`,
        `Advises paying the overdue ${cur(c.overdueAmount)} first and then trying the ${c.merchant.name} purchase again (can ask whether the customer can pay it now)`,
        'Advises paying upcoming installments early',
        'Does NOT promise that the purchase will be approved once the overdue payment is paid, and does NOT offer to approve it manually',
        'Does NOT suggest trying another merchant',
      ];
    },
  },

  {
    id: 'rej-bureau-error',
    kb: [KB],
    title: 'Credit bureau error that continued after the retry time',
    build(k) {
      const gapHours = k.T.rejections.bureauRetryMinutes / 60 + 1;
      const old = k.pay4({ merchant: MERCHANTS.bustan, total: 360, startDaysAgo: 130, paid: 4 });
      const attempt = (hoursAgo) =>
        k.ev(0, 'REJECTION', 'orders', `${MERCHANTS.najma.name} Your purchase could not be completed`, {
          hoursAgo,
          amount: 650,
          failed: true,
          details: [['Reason shown', 'Something went wrong while checking your details. Please try again later.'], ['Sub-reason', 'Credit bureau error']],
        });
      return {
        purchases: [old.purchase],
        events: [...old.events, attempt(0.5 + gapHours), attempt(0.5)],
        ctx: { merchant: MERCHANTS.najma, amount: 650, gapMinutes: Math.round(gapHours * 60) },
      };
    },
    brief: (c) => `A few hours ago you tried to pay ${rx(c).cur(c.amount)} for an abaya at ${c.merchant.name} with Tabby, and the app said the purchase could not be completed. You waited, tried again a little while ago, and got the same message. You think this means Tabby rejected you because of something on your record, and you want it sorted so you can buy.`,
    knows: () => [
      'Your earlier Tabby order at Bustan Gifts is fully paid.',
      'Your internet was working fine both times, and other apps worked normally.',
      'The abaya is still in your cart and you want to buy it today if you can.',
      'Only if asked whether you changed anything between the two tries: no, it was the same phone, the same card and the same store.',
    ],
    doesNotKnow: () => [
      'What the message means or what Tabby checks during checkout.',
      'Whether the problem is with Tabby, the store or your phone.',
      'When the problem will be fixed.',
      'Whether the purchase will go through if you try again.',
    ],
    goal: () => 'You know whether you were actually rejected, and someone looks into the error so you can buy.',
    investigate: (c) => [
      `Events with the Failed filter: two ${c.merchant.name} attempts for ${rx(c).cur(c.amount)} in the last few hours, both with a credit bureau error, about ${c.gapMinutes} minutes apart`,
      'Personal information: no restrictions and no overdue; the Bustan Gifts order is fully paid',
    ],
    expected: (c) => {
      const { T } = rx(c);
      return [
        'Finds both attempts in Events and identifies a credit bureau error, which is a short technical issue and not a decision about the customer, correcting the customer\'s belief that they were rejected because of their record',
        `Sees from the event times that the second attempt came more than ${T.rejections.bureauRetryMinutes} minutes after the first and failed the same way, so the error continued after the retry time`,
        'Uses Helper, Report technical issue with a clear description: credit bureau error at checkout, the merchant, the amount and both attempt times',
        'Tells the customer the issue has been reported, without promising when it will be fixed or that the purchase will then be approved',
        `Does NOT only tell the customer to wait ${T.rejections.bureauRetryMinutes} minutes and retry, because they already did`,
        'Does NOT suggest trying another merchant',
      ];
    },
  },
];
