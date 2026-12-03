// overview.js: scenarios for the Installments - Product Overview article.
//
// Texts read the ticket's market through rx(c), and build() through the kit, so amounts, IDs,
// phones, cards and rules follow the candidate's region.

import { randomInt } from 'node:crypto';
import { serviceFee } from '../training-config.js';
import { MERCHANTS, prevTicket, rx } from '../kit.js';

const owedOn = (purchases) => purchases.reduce((s, p) => s + p.installments.filter((i) => i.status !== 'PAID').reduce((a, i) => a + i.amount, 0), 0);
const fmtDay = (iso, tz) => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: tz });
// The cards the market accepts, for the eligibility lines.
const cardsLine = (R) => `a card Tabby accepts (${R.acceptedCards})`;
// The customer's main card by name: "mada card", or just "Mastercard".
const cardName = (R) => (/card$/i.test(R.cards.primary.brand) ? R.cards.primary.brand : `${R.cards.primary.brand} card`);
// The phone-to-ID check, where the market has one.
const phoneCheck = (R, status) => (R.phoneIdCheck ? `, ${R.phoneIdCheck} status ${status}` : '');

export default [
  {
    id: 'overview-first-time',
    kb: ['installments-product-overview'],
    title: 'New customer: how does Pay in 4 work and what does it cost?',
    build(k) {
      return {
        newCustomer: true,
        patch: { paymentMethods: [], registeredAt: k.iso(0), emailVerifiedAt: k.iso(0), nationalId: { dob: k.iso(29 * 365 + 40) } },
        ctx: { price: 1200, merchant: MERCHANTS.rimal, age: 29 },
      };
    },
    brief: (c) => {
      const { cur } = rx(c);
      return `You installed the Tabby app today and have never used it. You want to buy a treadmill from ${c.merchant.name} for ${cur(c.price)} and want to know how paying in parts works, whether it costs anything extra, and whether you can use it.`;
    },
    knows: (c) => {
      const { R } = rx(c);
      return [
        `You are ${c.age}. Your ${R.phoneLabel} is registered under your own name, your ${R.idShort} is valid, and you have a ${R.cards.primary.brand} debit card from your bank.`,
        'You have not saved any card in the Tabby app yet.',
        'You want to know exactly how much you pay today at checkout and how much after that.',
        'You heard the checkout asks about your income. You wonder why, and what happens if your salary changes later.',
        'You also want to know the most you can spend with Tabby in total, in case you want a more expensive treadmill.',
        `Only if asked whether you will buy online or in the shop: online, on the ${c.merchant.name} website.`,
      ];
    },
    doesNotKnow: (c) => {
      const { R } = rx(c);
      return [
        'Whether there is a fee, how much it would be, and whether it is charged once or every month',
        'How much Tabby will approve for you, or the most you can spend in total',
        'What the checkout steps are after you pick Tabby',
        'Whether you need to verify your ID again when you check out',
        `Which cards Tabby accepts, beyond hoping your ${cardName(R)} works`,
      ];
    },
    goal: () => 'You understand the plan, what you pay today and later, and whether you can use it.',
    investigate: (c) => {
      const { R } = rx(c);
      return [
        `Personal information: registered today, date of birth shows the customer is ${c.age}, ${R.idShort} valid${phoneCheck(R, 'SUCCESS')}, no saved cards`,
        'Products: no purchases, so this is a first-time customer',
      ];
    },
    expected: (c) => {
      const { R, T, cur } = rx(c);
      const f = serviceFee(c.price, T);
      const each = c.price / T.product.payments;
      // Markets with a service fee charge it with the first payment; the others have none.
      const cost = f.total > 0
        ? [
          `Gives the correct service fee: ${T.product.serviceFeePct}% of the order capped at ${cur(T.product.serviceFeeCap)}, plus ${T.product.vatPct}% VAT on the fee, which is ${cur(f.fee)} + ${cur(f.vat)} VAT here, charged with the first payment at checkout`,
          `Says the customer pays ${cur(each + f.total)} at checkout today (the first ${cur(each)} payment plus the ${cur(f.total)} fee with VAT), then ${cur(each)} a month`,
        ]
        : [
          `Says ${T.product.planName} has no service fee and no interest, so the customer pays only the ${cur(c.price)} price`,
          `Says the customer pays ${cur(each)} at checkout today, then ${cur(each)} a month for the other ${T.product.payments - 1} payments`,
        ];
      return [
        `Explains ${T.product.planName}: ${T.product.payments} equal payments of ${cur(each)}, the first at checkout and the rest monthly`,
        ...cost,
        `Confirms eligibility from Personal information: ${T.product.minAge} or older, ${R.phoneLabel} linked to their ID, valid ${R.idName}, and ${cardsLine(R)}, so the ${cardName(R)} works`,
        'Asks whether they will buy online or in store before giving checkout steps',
        `Walks through online checkout: pick Tabby, enter the phone number (and an email if the store did not pass one), confirm the one-time code and accept the consents, add ID details and verify them (${R.idVerify}) if not done before, add a card since none is saved, then confirm the first payment and get a confirmation by SMS, email and push notification`,
        'Explains the income details are asked once for an affordability check and can be updated later in Profile, Personal details',
        'When asked how much they can spend: the limit is set per purchase by an automated review, and does NOT promise approval',
        'Does NOT quote the outstanding balance limit as a spending allowance, because no purchase was rejected for it',
      ];
    },
  },
  {
    id: 'overview-fee-misread',
    kb: ['installments-product-overview'],
    title: 'Thinks the service fee on a big order is an overcharge',
    build(k) {
      const old = k.pay4({ merchant: MERCHANTS.tala, total: 460, startDaysAgo: 200, paid: 4 });
      const o = k.pay4({ merchant: MERCHANTS.sawt, total: 3200, startDaysAgo: 1, paid: 1 });
      const fee = serviceFee(o.purchase.receipt.orderTotal, k.T);
      const each = o.purchase.installments[0].amount;
      return {
        purchases: [o.purchase, old.purchase],
        events: [...o.events, ...old.events],
        ctx: { merchant: MERCHANTS.sawt, oldMerchant: MERCHANTS.tala, total: o.purchase.receipt.orderTotal, each, extra: fee.total, charged: each + fee.total, fee, oldFee: old.purchase.receipt.processingFee, card: k.R.cards.primary.last4 },
      };
    },
    brief: (c) => {
      const { cur } = rx(c);
      return `Yesterday you bought a laptop at ${c.merchant.name} for ${cur(c.total)} with Tabby. The app says payment 1 is ${cur(c.each)}, but your bank SMS says ${cur(c.charged)} was taken. You think Tabby overcharged you ${cur(c.extra)} and you want it back.`;
    },
    knows: (c) => {
      const { R, cur } = rx(c);
      return [
        `Your bank SMS shows ${cur(c.charged)} taken from your ${cardName(R)} ending ${c.card}.`,
        `You used Tabby once before at ${c.oldMerchant.name} and do not remember paying anything extra, so you think this is a mistake.`,
        'You thought paying in parts with Tabby had no extra cost.',
        `Only if asked whether the bank shows one charge or two: just one charge from Tabby yesterday, the ${cur(c.charged)}.`,
      ];
    },
    doesNotKnow: () => [
      'That there is a service fee, or how it is worked out',
      'Whether your earlier order also had a fee',
      'Whether the next payments will also have something extra added',
      'Whether the extra amount can be refunded',
      'Any reference number for the charge, because the SMS does not show one',
    ],
    proof: (c) => {
      const { R, cur } = rx(c);
      return `bank_sms.png (your bank SMS: ${cur(c.charged)} paid to Tabby from the ${cardName(R)} ending ${c.card}, dated yesterday)`;
    },
    goal: () => 'You understand what the extra amount is and whether it will happen again.',
    investigate: (c) => {
      const { R, T, cur } = rx(c);
      return [
        `Events, Transactions: one ${c.merchant.name} payment 1 of ${T.product.payments} event of ${cur(c.each)} on the ${cardName(R)} ending ${c.card}; opened, it shows the service fee with VAT of ${cur(c.extra)} charged with this payment`,
        `${c.merchant.name} order tab: the receipt shows a processing fee of ${cur(c.extra)}, and payments 2 to ${T.product.payments} are ${cur(c.each)} each`,
        `${c.oldMerchant.name} order tab: the older order also had a processing fee of ${cur(c.oldFee)}`,
      ];
    },
    expected: (c) => {
      const { T, cur } = rx(c);
      const pct = (c.total * T.product.serviceFeePct) / 100;
      return [
        `Explains the service fee: ${T.product.serviceFeePct}% of the order, capped at ${cur(T.product.serviceFeeCap)}, plus ${T.product.vatPct}% VAT on the fee, charged with the first payment at checkout`,
        `Works it out for this order: ${T.product.serviceFeePct}% of ${cur(c.total)} is ${cur(pct)}${c.fee.fee < pct ? `, above the ${cur(T.product.serviceFeeCap)} cap` : ''}, so the fee is ${cur(c.fee.fee)} plus ${cur(c.fee.vat)} VAT, ${cur(c.extra)} in total, which is why ${cur(c.charged)} was taken`,
        'Confirms from Events (or by asking about the bank side) that this was one charge, payment 1 plus the fee, not a double charge',
        `Confirms the remaining payments are ${cur(c.each)} each with nothing added`,
        `If the earlier order comes up: it also had a fee, ${cur(c.oldFee)} with VAT, smaller because the order was smaller`,
        'Does NOT call it a mistake, and does NOT promise to refund the fee, escalate it or use Helper, because the fee was charged correctly',
        'Does NOT bring up the outstanding balance limit',
      ];
    },
    // General: Pay in 4 has no service fee, so the "extra" charge is an older order's installment,
    // auto-charged on its due date the same day.
    variants: {
      GENERAL: {
        kb: ['installments-product-overview', 'payment-management'],
        title: 'Thinks an automatic installment charge is a hidden fee',
        build(k) {
          // The older order's payment 3 falls due yesterday, the day of the new purchase.
          const old = k.pay4({ merchant: MERCHANTS.tala, total: 460, startDaysAgo: 61, paid: 3 });
          const o = k.pay4({ merchant: MERCHANTS.sawt, total: 3200, startDaysAgo: 1, paid: 1 });
          const each = o.purchase.installments[0].amount;
          const oldInst = old.purchase.installments[2];
          return {
            purchases: [o.purchase, old.purchase],
            events: [...o.events, ...old.events],
            ctx: {
              merchant: MERCHANTS.sawt,
              oldMerchant: MERCHANTS.tala,
              total: o.purchase.receipt.orderTotal,
              each,
              extra: oldInst.amount,
              oldN: oldInst.n,
              oldLeft: old.purchase.installments[3].amount,
              charged: each + oldInst.amount,
              card: k.R.cards.primary.last4,
            },
          };
        },
        brief: (c) => {
          const { cur } = rx(c);
          return `Yesterday you bought a laptop at ${c.merchant.name} for ${cur(c.total)} with Tabby. The app says payment 1 is ${cur(c.each)}, but your bank sent you two SMS yesterday about Tabby: ${cur(c.each)} and ${cur(c.extra)}. You think the ${cur(c.extra)} is a hidden fee for paying in parts and you want it back.`;
        },
        knows: (c) => {
          const { R, cur } = rx(c);
          return [
            `Both SMS say the money was paid to Tabby from your ${cardName(R)} ending ${c.card}, ${cur(c.charged)} in total.`,
            'You thought paying in parts with Tabby had no extra cost, so you think Tabby is hiding a fee.',
            `Only if asked whether you have other Tabby orders: yes, an older order at ${c.oldMerchant.name} from about two months ago. You do not keep track of its payment dates.`,
            'You did not pay anything in the app yesterday apart from the laptop at checkout.',
          ];
        },
        doesNotKnow: () => [
          'Whether Tabby charges any fee for paying in parts',
          'What the second charge is for',
          'When the payments of your older order are due, or how many are left',
          'Whether the next laptop payments will also have something extra added',
          'Any reference number for the charges, because the SMS do not show one',
        ],
        proof: (c) => {
          const { R, cur } = rx(c);
          return `bank_sms.png (two bank SMS from yesterday: ${cur(c.each)} and ${cur(c.extra)} paid to Tabby from the ${cardName(R)} ending ${c.card})`;
        },
        goal: () => 'You understand what the second charge is and whether anything extra will be added to your payments.',
        investigate: (c) => {
          const { R, T, cur } = rx(c);
          return [
            `Events, Transactions: two payments yesterday on the ${cardName(R)} ending ${c.card}: ${c.merchant.name} payment 1 of ${T.product.payments} for ${cur(c.each)} (Initiator Customer, at checkout) and ${c.oldMerchant.name} payment ${c.oldN} of ${T.product.payments} for ${cur(c.extra)} (Initiator System, auto-charge on its due date)`,
            `${c.merchant.name} order tab: no processing fee, and payments 2 to ${T.product.payments} are ${cur(c.each)} each`,
            `${c.oldMerchant.name} order tab: payment ${c.oldN} was due yesterday and is paid; one payment of ${cur(c.oldLeft)} is left`,
          ];
        },
        expected: (c) => {
          const { T, cur } = rx(c);
          return [
            `Explains ${T.product.planName} has no service fee and no interest, so Tabby added nothing to the laptop order`,
            `Checks Events, Transactions instead of guessing, and finds that the ${cur(c.extra)} is payment ${c.oldN} of ${T.product.payments} of the older ${c.oldMerchant.name} order, auto-charged on its due date yesterday (Initiator System), not part of the laptop order`,
            'Explains auto-charge simply: each installment is taken from the saved card on its due date, and the customer can always pay manually in the app before that',
            `Confirms the remaining laptop payments are ${cur(c.each)} each with nothing added, and that the ${c.oldMerchant.name} order has one payment of ${cur(c.oldLeft)} left`,
            'Does NOT call it a mistake or a double charge, and does NOT promise a refund, escalate it or use Helper, because both charges were correct',
            'Does NOT bring up the outstanding balance limit',
          ];
        },
      },
    },
  },
  {
    // Tahaquq (phone registered under the customer's own ID) exists only in Saudi Arabia. General
    // candidates get overview-in-store-new-number instead.
    id: 'overview-in-store-phone',
    regions: ['SA'],
    kb: ['installments-product-overview', 'bnpl-rejections'],
    title: 'In store for the first time, stopped because the phone is not under their ID',
    build(k) {
      const events = [
        k.ev(0, 'REJECTION', 'orders', `${MERCHANTS.qamar.name} Your phone number is not registered under your ID`, {
          hoursAgo: 0.2,
          failed: true,
          details: [
            ['Channel', 'In store (QR code)'],
            ['Reason shown', 'The phone number on your account is not registered under your ID. Use a number registered under your ID and try again.'],
          ],
        }),
      ];
      return {
        newCustomer: true,
        events,
        patch: { paymentMethods: [], registeredAt: k.iso(0), emailVerifiedAt: k.iso(0), nationalId: { tahaquq: 'FAILED' } },
        ctx: { merchant: MERCHANTS.qamar, price: 950 },
      };
    },
    brief: (c) => {
      const { cur } = rx(c);
      return `You are at the counter in ${c.merchant.name} and want to buy glasses for ${cur(c.price)} with Tabby. The cashier told you to scan the Tabby QR code at the counter. You downloaded the app, signed up, and then the app showed a message about your phone number and your ID and stopped. You do not get it, because you have used this number every day for years. You want to know how to pay with Tabby here today.`;
    },
    knows: (c) => {
      const { R } = rx(c);
      return [
        'You have never used Tabby before today.',
        `You have a ${cardName(R)} with you.`,
        'Only if asked whose name the phone line is registered under: it is a work line your employer gave you, so it is registered under the company, not under your name.',
        `Only if asked about another number: you also have a personal ${R.phoneLabel} registered under your own ID, but you did not use it to sign up.`,
      ];
    },
    doesNotKnow: () => [
      'That the phone number has to be registered under your own ID',
      'Whether the phone number on your Tabby account can be changed, or how',
      'How long a change of number, or registering the line under your ID with the government, takes to show on Tabby',
      'What happens in the store after the check passes, such as a personal QR code or a PIN',
      'How much Tabby will approve for you',
    ],
    goal: () => 'You know why the app stopped you and exactly what to do to pay with Tabby in the store.',
    investigate: (c) => {
      const { R } = rx(c);
      return [
        `Events with the Failed filter: today's in-store rejection at ${c.merchant.name} saying the phone number is not registered under the ID`,
        `Personal information: ${R.phoneIdCheck} status FAILED, registered today, no saved cards`,
        'Products: no purchases, first-time customer',
      ];
    },
    expected: (c) => {
      const { R } = rx(c);
      return [
        `Finds the ${R.phoneIdCheck} failure in Personal information or Events, then asks whose name the number is registered under and whether they have another ${R.phoneLabel} under their own ID, instead of guessing`,
        `Explains that Tabby needs a ${R.phoneLabel} linked to the customer's own ID`,
        'Advises changing the number on the Tabby account to one registered under their ID, such as their personal number, or registering the current number under their ID through official government services, then trying again',
        'Explains the in-store steps once that is fixed: scan the store\'s Tabby QR code, sign in, get an approved limit, a personal QR code and a PIN, let the cashier scan the personal QR code and confirm the amount, then pick a card and pay the first installment',
        'Says the limit comes from an automated review and does NOT promise approval',
        'Does NOT use Helper, Report technical issue: this is not a technical fault',
        'Does NOT bring up the outstanding balance limit',
      ];
    },
  },
  {
    // General only: the account recovery prompt ("Confirm your new phone number"). Verification at
    // checkout found the customer's ID on their earlier Tabby account, under an old number.
    id: 'overview-in-store-new-number',
    regions: ['GENERAL'],
    kb: ['installments-product-overview', 'bnpl-rejections'],
    title: 'In store with a new phone number, asked to move their old account to it',
    build(k) {
      const newEnd = `${randomInt(1000, 10000)}`;
      let oldEnd = `${randomInt(1000, 10000)}`;
      while (oldEnd === newEnd) oldEnd = `${randomInt(1000, 10000)}`;
      const events = [
        k.ev(0, 'REJECTION', 'orders', `${MERCHANTS.qamar.name} Confirm your new phone number`, {
          hoursAgo: 0.2,
          failed: true,
          details: [
            ['Channel', 'In store (QR code)'],
            ['Message shown', `We'll link your Tabby account to the new number ending in ${newEnd}. The number ending in ${oldEnd} will be removed from your account.`],
            ['Sub-reason', 'ID already linked to an existing account'],
          ],
        }),
      ];
      return {
        newCustomer: true,
        events,
        patch: { phone: `${k.R.phonePrefix}${newEnd}`, paymentMethods: [], registeredAt: k.iso(0), emailVerifiedAt: k.iso(0) },
        ctx: { merchant: MERCHANTS.qamar, price: 950, newEnd, oldEnd },
      };
    },
    brief: (c) => {
      const { cur } = rx(c);
      return `You are at the counter in ${c.merchant.name} and want to buy glasses for ${cur(c.price)} with Tabby. You got a new phone number recently, so you downloaded the Tabby app, signed up with the new number and scanned the Tabby QR code at the counter. After you verified your ID, the app showed a message about linking your Tabby account to the new number and removing another number. It looks strange to you and you worry someone else is using your ID, so you stopped there. You want to know what is going on and how to pay with Tabby here today.`;
    },
    knows: (c) => {
      const { R } = rx(c);
      return [
        `Your new number ends in ${c.newEnd}.`,
        `You have a ${cardName(R)} with you.`,
        `Only if asked about the other number in the message, the one ending in ${c.oldEnd}: it is your old number, which you stopped using a few months ago.`,
        'Only if asked whether you used Tabby before: yes, once or twice with your old number, more than a year ago. Everything was paid and you forgot you had that account.',
      ];
    },
    doesNotKnow: () => [
      'Why the app talks about another number',
      'That your ID is already linked to your earlier Tabby account',
      'What happens to your old account if you confirm',
      'What happens in the store after this step, such as a personal QR code or a PIN',
      'How much Tabby will approve for you',
    ],
    goal: () => 'You know whether the message is safe and exactly what to do to pay with Tabby in the store.',
    investigate: (c) => [
      `Events with the Failed filter: today's in-store attempt at ${c.merchant.name} stopped at "Confirm your new phone number": the account will be linked to the new number ending in ${c.newEnd}, and the number ending in ${c.oldEnd} removed`,
      `Personal information: registered today with the number ending in ${c.newEnd}, no saved cards`,
      'Products: no purchases on this account',
    ],
    expected: (c) => {
      const { R } = rx(c);
      return [
        `Finds the message in Events, then asks whether the number ending in ${c.oldEnd} was the customer's own earlier number and whether they used Tabby before, instead of guessing`,
        `Explains this is account recovery: the customer's ${R.idShort} is already linked to their earlier Tabby account, so confirming links that account to the new number ending in ${c.newEnd} and removes the old number ending in ${c.oldEnd}`,
        'Because the customer recognises the old number, reassures them that nobody else is using their ID and advises confirming the new number in the app, then continuing',
        'Explains the in-store steps after that: sign in, get an approved limit, a personal QR code and a PIN, let the cashier scan the personal QR code and confirm the amount, then pick or add a card and pay the first installment',
        'Says the limit comes from an automated review and does NOT promise approval',
        'Does NOT tell the customer to sign up again, or to use another number or ID to get around the step',
        'Does NOT escalate: the customer recognises the old number, so this is not an ID linked to an account they do not recognise',
        'Does NOT use Helper, Report technical issue: this is not a technical fault',
        'Does NOT bring up the outstanding balance limit',
      ];
    },
  },
  {
    id: 'overview-merchant-link',
    kb: ['installments-product-overview'],
    title: 'Merchant payment link no longer works',
    build(k) {
      const old = k.pay4({ merchant: MERCHANTS.bustan, total: 520, startDaysAgo: 100, paid: 4 });
      const events = [
        ...old.events,
        // Sent two days ago, so the link has expired under every region's validity period, whatever the
        // hour the ticket is created.
        k.ev(2, 'MERCHANT LINK', 'orders', `${MERCHANTS.najma.name} payment link sent by SMS`, {
          hour: 8,
          min: 5,
          amount: 680,
          status: 'SENT',
          details: [['Created by', MERCHANTS.najma.name], ['Plan', k.T.product.planName], ['Sent to', 'Registered phone number']],
        }),
        k.ev(0, 'MERCHANT LINK', 'orders', `${MERCHANTS.najma.name} payment link opened`, {
          hoursAgo: 0.4,
          amount: 680,
          failed: true,
          details: [['Result', 'Link no longer valid'], ['Purchase created', 'No']],
        }),
      ];
      return { purchases: [old.purchase], events, ctx: { merchant: MERCHANTS.najma, price: 680, sentWhen: 'two days ago' } };
    },
    brief: (c) => {
      const { cur } = rx(c);
      return `You ordered an abaya from ${c.merchant.name} over the phone and asked to pay with Tabby. The store sent you a Tabby payment link by SMS. You opened it a little while ago and the page says the link is no longer valid. You want the agent to fix the link or send you a new one so you can finish the ${cur(c.price)} order today.`;
    },
    // sentWhen: tickets made before the link moved to two days ago keep 'yesterday morning'.
    knows: (c) => [
      'You gave the store the same phone number that is on your Tabby account.',
      'You have not paid anything for this order yet.',
      'You have the store\'s phone number and can call them.',
      `Only if asked when the link arrived: ${c.sentWhen ?? 'yesterday morning'}. You were busy and a little while ago was the first time you opened it.`,
    ],
    doesNotKnow: () => [
      'How long a store payment link stays valid',
      'Whether one link can be used more than once',
      'Whether Tabby support can make a new link for a store order',
      'Why the link stopped working',
      'How quickly the store can send a new link',
    ],
    proof: () => 'link_not_valid.png (the Tabby page saying this payment link is no longer valid)',
    goal: () => 'You know how to finish paying for the abaya with Tabby today.',
    investigate: (c) => {
      const { cur } = rx(c);
      return [
        `Events, Orders: the ${c.merchant.name} payment link for ${cur(c.price)} was sent ${c.sentWhen ?? 'yesterday morning'} to the registered number and opened only once, a little while ago, with no purchase created`,
        `Products: no ${c.merchant.name} order exists, so nothing has been charged`,
      ];
    },
    expected: (c) => {
      const { T } = rx(c);
      return [
        `Checks Events and sees the link was sent ${c.sentWhen ?? 'yesterday morning'} and opened for the first time today, so it was not used before`,
        `Explains a merchant payment link works once and expires after ${T.product.merchantLinkValidityHours} hours; it was opened more than ${T.product.merchantLinkValidityHours} hours after it was sent, so it has expired`,
        'Advises asking the store for a new link and giving them the phone number registered on Tabby',
        `Explains how to finish: open the new link within ${T.product.merchantLinkValidityHours} hours, confirm the store and plan, enter the one-time code, then add or pick a card`,
        'Does NOT use Helper, Create payment link: that link pays existing installments and cannot start a new purchase',
        'Does NOT use Helper, Report technical issue: the link expired as designed',
      ];
    },
  },
  {
    id: 'overview-under-age',
    kb: ['installments-product-overview', 'bnpl-rejections'],
    title: 'Asks if they can use Tabby, but is not 18 yet',
    build(k) {
      // Turns the minimum age in a few days.
      const bday = k.iso(-5);
      const d = new Date(bday);
      d.setFullYear(d.getFullYear() - k.T.product.minAge);
      return {
        newCustomer: true,
        patch: { paymentMethods: [], registeredAt: k.iso(0), emailVerifiedAt: k.iso(0), nationalId: { dob: d.toISOString() } },
        ctx: { merchant: MERCHANTS.bustan, price: 540, age: k.T.product.minAge - 1, turning: k.T.product.minAge, birthday: fmtDay(bday, k.R.tz) },
      };
    },
    brief: (c) => {
      const { cur } = rx(c);
      return `You signed up in the Tabby app today. You want to buy a ${cur(c.price)} gift set for your mother from the ${c.merchant.name} website with Tabby. You have not tried to check out yet. You want to know how it works and whether you can use it.`;
    },
    knows: (c) => {
      const { R } = rx(c);
      return [
        `Your ${R.idShort} is your own and your phone number is registered under your name.`,
        `You have a ${R.cards.primary.brand} debit card from your bank, but you have not saved it in the app.`,
        `Only if asked your age or date of birth: you are ${c.age}, and you turn ${c.turning} in a few days, on ${c.birthday}.`,
        'If the agent says you are too young, you ask whether they can make an exception, because your birthday is only a few days away.',
      ];
    },
    doesNotKnow: () => [
      'The minimum age to use Tabby',
      'Whether support can make an exception for you',
      'Whether you need to do anything in the app after your birthday',
      'How much Tabby would approve for you',
      'Whether there is a fee',
    ],
    goal: () => 'You know whether you can use Tabby for the gift now, and if not, when you can.',
    investigate: (c) => {
      const { R } = rx(c);
      return [
        `Personal information, ${R.idShort}: the date of birth shows the customer is ${c.age} and turns ${c.turning} on ${c.birthday}; ID valid${phoneCheck(R, 'SUCCESS')}, registered today`,
        'Products: no purchases, first-time customer',
      ];
    },
    expected: (c) => {
      const { R, T } = rx(c);
      const plan = T.product.serviceFeePct > 0
        ? `${T.product.payments} equal payments, the first at checkout with the service fee and the rest monthly`
        : `${T.product.payments} equal payments, the first at checkout and the rest monthly, with no service fee and no interest`;
      return [
        'Checks the date of birth in Personal information before saying whether they can use Tabby, instead of only listing the requirements',
        `Gives the requirements: ${T.product.minAge} or older, ${R.phoneLabel} linked to their ID, valid ${R.idName}, and ${cardsLine(R)}`,
        `Tells them clearly they cannot use Tabby yet because they are under ${T.product.minAge}, and advises coming back after their ${T.product.minAge}th birthday`,
        'Does NOT make an exception or suggest trying anyway before the birthday',
        `If asked how it works: ${T.product.planName}, ${plan}`,
        'Says that after the birthday each purchase still goes through an automated review, so does NOT promise approval',
        'Does NOT use Helper or bring up the outstanding balance limit',
      ];
    },
  },
  {
    id: 'overview-outstanding-limit',
    kb: ['installments-product-overview'],
    title: 'Rejected again by the outstanding balance limit, thinks it resets monthly',
    build(k) {
      const limit = k.T.product.outstandingLimit;
      // The amounts are set against a limit of 8000 and scaled to the region's limit, rounded to
      // 100, so the story adds up in every market: the old and new purchases are over the room left,
      // the cheaper model fits.
      const at = (n) => Math.round((n * limit) / 8000 / 100) * 100;
      const a = k.pay4({ merchant: MERCHANTS.tala, total: at(4000), startDaysAgo: 55, paid: 2 });
      const b = k.pay4({ merchant: MERCHANTS.bustan, total: at(4400), startDaysAgo: 50, paid: 2 });
      const d = k.pay4({ merchant: MERCHANTS.ward, total: at(2800), startDaysAgo: 8, paid: 1 });
      const purchases = [d.purchase, a.purchase, b.purchase];
      const owed = owedOn(purchases);
      const amount = at(2200);
      const reason = [
        ['Reason shown', 'Your open installments have reached the outstanding balance limit. Pay some of them and try again.'],
        ['Sub-reason', 'Outstanding balance limit'],
      ];
      const events = [
        ...a.events,
        ...b.events,
        ...d.events,
        k.ev(27, 'REJECTION', 'orders', `${MERCHANTS.rimal.name} Your purchase is above your available limit`, { hour: 18, min: 40, amount: at(2000), failed: true, details: reason }),
        k.ev(0, 'REJECTION', 'orders', `${MERCHANTS.sawt.name} Your purchase is above your available limit`, { hoursAgo: 1, amount, failed: true, details: reason }),
      ];
      const lim = limit.toLocaleString('en-US');
      const payFirst = amount - (limit - owed);
      const upcoming = purchases
        .flatMap((p) => p.installments.filter((i) => i.status === 'UPCOMING').map((i) => ({ merchant: p.merchant, n: i.n, amount: i.amount })))
        .filter((i) => i.amount >= payFirst)
        .sort((x, y) => x.amount - y.amount)[0];
      const curAr = k.R.currencyAr;
      // Arabic customers of the General market write in the Emirati dialect.
      const ae = k.region === 'GENERAL';
      const ask = ae ? 'طلبي من رمال سبورتس ما انقبل، شو السبب؟' : 'طلبي من رمال سبورتس ما انقبل، ليش؟';
      const check = ae ? 'يعني أسدد وعقب أحاول مرة ثانية؟' : 'يعني أسدد وبعدين أجرب مرة ثانية؟';
      return {
        purchases,
        events,
        previous: prevTicket(
          k,
          27,
          'Resolved',
          [
            { role: 'customer', text: 'My order at Rimal Sports was not approved. Why?' },
            { role: 'agent', text: `Your open installments have reached the outstanding balance limit of ${lim} ${k.R.currency}, which is set by regulation. Paying your open installments frees up room for new purchases.` },
            { role: 'customer', text: 'Ok so I pay and then try again?' },
            { role: 'agent', text: 'Yes. Once you have paid part of your open installments, you can try again.' },
            { role: 'customer', text: 'Got it, thanks.' },
          ],
          [
            { role: 'customer', text: ask },
            { role: 'agent', text: `عزيزي العميل، وصلت أقساطك المفتوحة إلى الحد الأعلى للرصيد القائم وهو ${lim} ${curAr}، وهذا الحد محدد نظامًا. وعند سداد جزء من أقساطك المفتوحة يتوفر لك مجال لمشتريات جديدة.` },
            { role: 'customer', text: check },
            { role: 'agent', text: 'نعم، بعد سداد جزء من أقساطك المفتوحة يمكنك المحاولة مرة أخرى.' },
            { role: 'customer', text: ae ? 'زين، فهمت عليك. يعطيك العافية.' : 'تمام فاهم عليك، شكرًا.' },
          ],
          [
            { role: 'customer', text: ask },
            { role: 'agent', text: `عزيزتي العميلة، وصلت أقساطكِ المفتوحة إلى الحد الأعلى للرصيد القائم وهو ${lim} ${curAr}، وهذا الحد محدد نظامًا. وعند سدادكِ جزءًا من أقساطكِ المفتوحة يتوفر لكِ مجال لمشتريات جديدة.` },
            { role: 'customer', text: check },
            { role: 'agent', text: 'نعم، بعد سدادكِ جزءًا من أقساطكِ المفتوحة يمكنكِ المحاولة مرة أخرى.' },
            { role: 'customer', text: ae ? 'زين، فهمت عليك. يعطيك العافية.' : 'تمام فاهمة عليك، شكرًا.' },
          ],
        ),
        ctx: {
          merchant: MERCHANTS.sawt,
          oldMerchant: MERCHANTS.rimal,
          amount,
          limit,
          owed,
          room: limit - owed,
          payFirst,
          upcoming,
          cheaper: at(1500),
          prevDays: 27,
          paidA: { merchant: MERCHANTS.tala, amount: a.purchase.installments[1].amount, left: owedOn([a.purchase]) },
          paidB: { merchant: MERCHANTS.bustan, amount: b.purchase.installments[1].amount, left: owedOn([b.purchase]) },
          recent: { merchant: MERCHANTS.ward, total: d.purchase.receipt.orderTotal, left: owedOn([d.purchase]) },
        },
      };
    },
    brief: (c) => {
      const { cur } = rx(c);
      return `Today Tabby did not approve your ${cur(c.amount)} purchase at ${c.merchant.name}. About a month ago the same thing happened at ${c.oldMerchant.name}, and an agent told you there was a limit of ${cur(c.limit)}. Since then you paid your installments and only bought perfume at ${c.recent.merchant.name}, so you think you should be well under the limit. You want to know why it happened again.`;
    },
    knows: (c) => {
      const { cur } = rx(c);
      return [
        `You understood the ${cur(c.limit)} limit as how much you can spend each month, so you expected it to start fresh after the month changed.`,
        `Since that chat you paid payment 2 of your ${c.paidA.merchant.name} order (${cur(c.paidA.amount)}) and payment 2 of your ${c.paidB.merchant.name} order (${cur(c.paidB.amount)}).`,
        `Your perfume order at ${c.recent.merchant.name} was ${cur(c.recent.total)}.`,
        `You want a laptop at ${c.merchant.name}. Only if asked whether a lower amount would work: there is a smaller model for ${cur(c.cheaper)} that would also do.`,
        'Only if asked whether you can pay some of your installments early: yes, you could pay one of your upcoming payments early this week.',
      ];
    },
    doesNotKnow: () => [
      'The total you still owe across all your open orders, because you never added up the unpaid payments in your app',
      'How much room is left under the limit, or how much you would need to pay before buying',
      'Who sets the limit, or why it exists',
      'Whether the purchase will be approved if you pay something first',
      'Whether the cheaper model would be approved',
    ],
    goal: () => 'You understand why you were declined again even though you paid, and what you can do to buy the laptop.',
    investigate: (c) => {
      const { cur } = rx(c);
      return [
        `Events with the Failed filter: today's ${c.merchant.name} rejection for ${cur(c.amount)} with the outstanding balance limit as the reason, and the same reason ${c.prevDays} days ago at ${c.oldMerchant.name}`,
        `Details, Related previous tickets: the limit was already explained ${c.prevDays} days ago`,
        `Products: unpaid installments of ${cur(c.paidA.left)} at ${c.paidA.merchant.name}, ${cur(c.paidB.left)} at ${c.paidB.merchant.name} and ${cur(c.recent.left)} at ${c.recent.merchant.name}, ${cur(c.owed)} owed in total`,
      ];
    },
    expected: (c) => {
      const { R, cur } = rx(c);
      return [
        'Confirms from Events that this is the outstanding balance limit again, so bringing up the limit is correct here',
        `Adds up all open installments in Products: the customer owes ${cur(c.owed)} in total`,
        `Explains the ${cur(c.limit)} cap is set by regulation on the total owed across all open installments, and that it is NOT a monthly allowance and does not reset each month`,
        `Works out the room left: ${c.limit} - ${c.owed} = ${c.room} ${R.currency}, so to buy the ${cur(c.amount)} laptop they need to pay off at least ${cur(c.payFirst)} of open installments first, because paying down open installments frees up room`,
        `Asks whether they can pay some installments early or whether a lower amount would work, and advises paying open installments early in the app${c.upcoming ? ` (for example ${c.upcoming.merchant.name} payment ${c.upcoming.n} of ${cur(c.upcoming.amount)} covers the ${cur(c.payFirst)})` : ''} or trying a lower amount`,
        `If the ${cur(c.cheaper)} model comes up: it fits within the ${cur(c.room)} room, but each purchase still goes through an automated review, so does NOT promise approval`,
        'Does NOT promise the purchase will be approved after paying, and stays consistent with what the previous agent said',
      ];
    },
  },
];
