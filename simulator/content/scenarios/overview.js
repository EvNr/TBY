// overview.js: scenarios for the Installments - Product Overview article.

import { TRAINING as T, serviceFee } from '../training-config.js';
import { MERCHANTS, money, prevTicket } from '../kit.js';

const owedOn = (purchases) => purchases.reduce((s, p) => s + p.installments.filter((i) => i.status !== 'PAID').reduce((a, i) => a + i.amount, 0), 0);
const fmtDay = (iso) => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Riyadh' });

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
    brief: (c) => `You installed the Tabby app today and have never used it. You want to buy a treadmill from ${c.merchant.name} for ${c.price} SAR and want to know how paying in parts works, whether it costs anything extra, and whether you can use it.`,
    knows: (c) => [
      `You are ${c.age}. Your Saudi mobile number is registered under your own name, your National ID is valid, and you have a mada card from your bank.`,
      'You have not saved any card in the Tabby app yet.',
      'You want to know exactly how much you pay today at checkout and how much after that.',
      'You heard the checkout asks about your income. You wonder why, and what happens if your salary changes later.',
      'You also want to know the most you can spend with Tabby in total, in case you want a more expensive treadmill.',
      `Only if asked whether you will buy online or in the shop: online, on the ${c.merchant.name} website.`,
    ],
    doesNotKnow: () => [
      'Whether there is a fee, how much it would be, and whether it is charged once or every month',
      'How much Tabby will approve for you, or the most you can spend in total',
      'What the checkout steps are after you pick Tabby',
      'Whether you need to verify your ID again when you check out',
      'Which cards Tabby accepts, beyond hoping your mada card works',
    ],
    goal: () => 'You understand the plan, what you pay today and later, and whether you can use it.',
    investigate: (c) => [
      `Personal information: registered today, date of birth shows the customer is ${c.age}, National ID valid, Tahaquq status SUCCESS, no saved cards`,
      'Products: no purchases, so this is a first-time customer',
    ],
    expected: (c) => {
      const f = serviceFee(c.price);
      const each = c.price / T.product.payments;
      return [
        `Explains ${T.product.planName}: ${T.product.payments} equal payments of ${money(each)} SAR, the first at checkout and the rest monthly`,
        `Gives the correct service fee: ${T.product.serviceFeePct}% of the order capped at ${T.product.serviceFeeCapSar} SAR, plus ${T.product.vatPct}% VAT on the fee, which is ${money(f.fee)} SAR + ${money(f.vat)} SAR VAT here, charged with the first payment at checkout`,
        `Says the customer pays ${money(each + f.total)} SAR at checkout today (the first ${money(each)} SAR payment plus the ${money(f.total)} SAR fee with VAT), then ${money(each)} SAR a month`,
        `Confirms eligibility from Personal information: ${T.product.minAge} or older, Saudi number linked to their ID, valid National ID or Iqama, and a Visa, Mastercard, mada or Apple Pay card, so the mada card works`,
        'Asks whether they will buy online or in store before giving checkout steps',
        'Walks through online checkout: pick Tabby, enter the phone number (and an email if the store did not pass one), confirm the one-time code and accept the consents, add ID details and verify through Nafath if not done before, add a card since none is saved, then confirm the first payment and get a confirmation by SMS, email and push notification',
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
      const fee = serviceFee(o.purchase.receipt.orderTotal);
      const each = o.purchase.installments[0].amount;
      return {
        purchases: [o.purchase, old.purchase],
        events: [...o.events, ...old.events],
        ctx: { merchant: MERCHANTS.sawt, oldMerchant: MERCHANTS.tala, total: o.purchase.receipt.orderTotal, each, extra: fee.total, charged: each + fee.total, fee, oldFee: old.purchase.receipt.processingFee, card: '8921' },
      };
    },
    brief: (c) => `Yesterday you bought a laptop at ${c.merchant.name} for ${c.total} SAR with Tabby. The app says payment 1 is ${c.each} SAR, but your bank SMS says ${c.charged} SAR was taken. You think Tabby overcharged you ${c.extra} SAR and you want it back.`,
    knows: (c) => [
      `Your bank SMS shows ${c.charged} SAR taken from your mada card ending ${c.card}.`,
      `You used Tabby once before at ${c.oldMerchant.name} and do not remember paying anything extra, so you think this is a mistake.`,
      'You thought paying in parts with Tabby had no extra cost.',
      `Only if asked whether the bank shows one charge or two: just one charge from Tabby yesterday, the ${c.charged} SAR.`,
    ],
    doesNotKnow: () => [
      'That there is a service fee, or how it is worked out',
      'Whether your earlier order also had a fee',
      'Whether the next payments will also have something extra added',
      'Whether the extra amount can be refunded',
      'Any reference number for the charge, because the SMS does not show one',
    ],
    proof: (c) => `bank_sms.png (your bank SMS: ${c.charged} SAR paid to Tabby from the mada card ending ${c.card}, dated yesterday)`,
    goal: () => 'You understand what the extra amount is and whether it will happen again.',
    investigate: (c) => [
      `Events, Transactions: one ${c.merchant.name} payment 1 of ${T.product.payments} event of ${money(c.each)} SAR on the mada card ending ${c.card}; opened, it shows the service fee with VAT of ${money(c.extra)} SAR charged with this payment`,
      `${c.merchant.name} order tab: the receipt shows a processing fee of ${money(c.extra)} SAR, and payments 2 to ${T.product.payments} are ${money(c.each)} SAR each`,
      `${c.oldMerchant.name} order tab: the older order also had a processing fee of ${money(c.oldFee)} SAR`,
    ],
    expected: (c) => [
      `Explains the service fee: ${T.product.serviceFeePct}% of the order, capped at ${T.product.serviceFeeCapSar} SAR, plus ${T.product.vatPct}% VAT on the fee, charged with the first payment at checkout`,
      `Works it out for this order: ${T.product.serviceFeePct}% of ${c.total} SAR is ${money((c.total * T.product.serviceFeePct) / 100)} SAR${c.fee.fee < (c.total * T.product.serviceFeePct) / 100 ? `, above the ${T.product.serviceFeeCapSar} SAR cap` : ''}, so the fee is ${money(c.fee.fee)} SAR plus ${money(c.fee.vat)} SAR VAT, ${money(c.extra)} SAR in total, which is why ${money(c.charged)} SAR was taken`,
      'Confirms from Events (or by asking about the bank side) that this was one charge, payment 1 plus the fee, not a double charge',
      `Confirms the remaining payments are ${money(c.each)} SAR each with nothing added`,
      `If the earlier order comes up: it also had a fee, ${money(c.oldFee)} SAR with VAT, smaller because the order was smaller`,
      'Does NOT call it a mistake, and does NOT promise to refund the fee, escalate it or use Helper, because the fee was charged correctly',
      'Does NOT bring up the outstanding balance limit',
    ],
  },
  {
    id: 'overview-in-store-phone',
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
    brief: (c) => `You are at the counter in ${c.merchant.name} and want to buy glasses for ${c.price} SAR with Tabby. The cashier told you to scan the Tabby QR code at the counter. You downloaded the app, signed up, and then the app showed a message about your phone number and your ID and stopped. You do not get it, because you have used this number every day for years. You want to know how to pay with Tabby here today.`,
    knows: () => [
      'You have never used Tabby before today.',
      'You have a mada card with you.',
      'Only if asked whose name the phone line is registered under: it is a work line your employer gave you, so it is registered under the company, not under your name.',
      'Only if asked about another number: you also have a personal Saudi number registered under your own ID, but you did not use it to sign up.',
    ],
    doesNotKnow: () => [
      'That the phone number has to be registered under your own ID',
      'Whether the phone number on your Tabby account can be changed, or how',
      'How long a change of number, or registering the line under your ID with the government, takes to show on Tabby',
      'What happens in the store after the check passes, such as a personal QR code or a PIN',
      'How much Tabby will approve for you',
    ],
    goal: () => 'You know why the app stopped you and exactly what to do to pay with Tabby in the store.',
    investigate: (c) => [
      `Events with the Failed filter: today's in-store rejection at ${c.merchant.name} saying the phone number is not registered under the ID`,
      'Personal information: Tahaquq status FAILED, registered today, no saved cards',
      'Products: no purchases, first-time customer',
    ],
    expected: () => [
      'Finds the Tahaquq failure in Personal information or Events, then asks whose name the number is registered under and whether they have another Saudi number under their own ID, instead of guessing',
      'Explains that Tabby needs a Saudi number linked to the customer\'s own ID',
      'Advises changing the number on the Tabby account to one registered under their ID, such as their personal number, or registering the current number under their ID through official government services, then trying again',
      'Explains the in-store steps once that is fixed: scan the store\'s Tabby QR code, sign in, get an approved limit, a personal QR code and a PIN, let the cashier scan the personal QR code and confirm the amount, then pick a card and pay the first installment',
      'Says the limit comes from an automated review and does NOT promise approval',
      'Does NOT use Helper, Report technical issue: this is not a technical fault',
      'Does NOT bring up the outstanding balance limit',
    ],
  },
  {
    id: 'overview-merchant-link',
    kb: ['installments-product-overview'],
    title: 'Merchant payment link no longer works',
    build(k) {
      const old = k.pay4({ merchant: MERCHANTS.bustan, total: 520, startDaysAgo: 100, paid: 4 });
      const events = [
        ...old.events,
        k.ev(1, 'MERCHANT LINK', 'orders', `${MERCHANTS.najma.name} payment link sent by SMS`, {
          hour: 8,
          min: 5,
          amount: 680,
          status: 'SENT',
          details: [['Created by', MERCHANTS.najma.name], ['Plan', T.product.planName], ['Sent to', 'Registered phone number']],
        }),
        k.ev(0, 'MERCHANT LINK', 'orders', `${MERCHANTS.najma.name} payment link opened`, {
          hoursAgo: 0.4,
          amount: 680,
          failed: true,
          details: [['Result', 'Link no longer valid'], ['Purchase created', 'No']],
        }),
      ];
      return { purchases: [old.purchase], events, ctx: { merchant: MERCHANTS.najma, price: 680 } };
    },
    brief: (c) => `You ordered an abaya from ${c.merchant.name} over the phone and asked to pay with Tabby. The store sent you a Tabby payment link by SMS. You opened it a little while ago and the page says the link is no longer valid. You want the agent to fix the link or send you a new one so you can finish the ${c.price} SAR order today.`,
    knows: () => [
      'You gave the store the same phone number that is on your Tabby account.',
      'You have not paid anything for this order yet.',
      'You have the store\'s phone number and can call them.',
      'Only if asked when the link arrived: yesterday morning. You were busy and a little while ago was the first time you opened it.',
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
    investigate: (c) => [
      `Events, Orders: the ${c.merchant.name} payment link for ${c.price} SAR was sent yesterday morning to the registered number and opened only once, a little while ago, with no purchase created`,
      `Products: no ${c.merchant.name} order exists, so nothing has been charged`,
    ],
    expected: () => [
      'Checks Events and sees the link was sent yesterday morning and opened for the first time today, so it was not used before',
      `Explains a merchant payment link works once and expires after ${T.product.merchantLinkValidityHours} hours, so this one has expired`,
      'Advises asking the store for a new link and giving them the phone number registered on Tabby',
      `Explains how to finish: open the new link within ${T.product.merchantLinkValidityHours} hours, confirm the store and plan, enter the one-time code, then add or pick a card`,
      'Does NOT use Helper, Create payment link: that link pays existing installments and cannot start a new purchase',
      'Does NOT use Helper, Report technical issue: the link expired as designed',
    ],
  },
  {
    id: 'overview-under-age',
    kb: ['installments-product-overview', 'bnpl-rejections'],
    title: 'Asks if they can use Tabby, but is not 18 yet',
    build(k) {
      // Turns the minimum age in a few days.
      const bday = k.iso(-5);
      const d = new Date(bday);
      d.setFullYear(d.getFullYear() - T.product.minAge);
      return {
        newCustomer: true,
        patch: { paymentMethods: [], registeredAt: k.iso(0), emailVerifiedAt: k.iso(0), nationalId: { dob: d.toISOString() } },
        ctx: { merchant: MERCHANTS.bustan, price: 540, age: T.product.minAge - 1, turning: T.product.minAge, birthday: fmtDay(bday) },
      };
    },
    brief: (c) => `You signed up in the Tabby app today. You want to buy a ${c.price} SAR gift set for your mother from the ${c.merchant.name} website with Tabby. You have not tried to check out yet. You want to know how it works and whether you can use it.`,
    knows: (c) => [
      'Your National ID is your own and your phone number is registered under your name.',
      'You have a mada card from your bank, but you have not saved it in the app.',
      `Only if asked your age or date of birth: you are ${c.age}, and you turn ${c.turning} in a few days, on ${c.birthday}.`,
      'If the agent says you are too young, you ask whether they can make an exception, because your birthday is only a few days away.',
    ],
    doesNotKnow: () => [
      'The minimum age to use Tabby',
      'Whether support can make an exception for you',
      'Whether you need to do anything in the app after your birthday',
      'How much Tabby would approve for you',
      'Whether there is a fee',
    ],
    goal: () => 'You know whether you can use Tabby for the gift now, and if not, when you can.',
    investigate: (c) => [
      `Personal information, National ID: the date of birth shows the customer is ${c.age} and turns ${c.turning} on ${c.birthday}; ID valid, Tahaquq status SUCCESS, registered today`,
      'Products: no purchases, first-time customer',
    ],
    expected: () => [
      'Checks the date of birth in Personal information before saying whether they can use Tabby, instead of only listing the requirements',
      `Gives the requirements: ${T.product.minAge} or older, Saudi number linked to their ID, valid National ID or Iqama, and a Visa, Mastercard, mada or Apple Pay card`,
      `Tells them clearly they cannot use Tabby yet because they are under ${T.product.minAge}, and advises coming back after their ${T.product.minAge}th birthday`,
      'Does NOT make an exception or suggest trying anyway before the birthday',
      `If asked how it works: ${T.product.planName}, ${T.product.payments} equal payments, the first at checkout with the service fee and the rest monthly`,
      'Says that after the birthday each purchase still goes through an automated review, so does NOT promise approval',
      'Does NOT use Helper or bring up the outstanding balance limit',
    ],
  },
  {
    id: 'overview-outstanding-limit',
    kb: ['installments-product-overview'],
    title: 'Rejected again by the outstanding balance limit, thinks it resets monthly',
    build(k) {
      const a = k.pay4({ merchant: MERCHANTS.tala, total: 4000, startDaysAgo: 55, paid: 2 });
      const b = k.pay4({ merchant: MERCHANTS.bustan, total: 4400, startDaysAgo: 50, paid: 2 });
      const d = k.pay4({ merchant: MERCHANTS.ward, total: 2800, startDaysAgo: 8, paid: 1 });
      const purchases = [d.purchase, a.purchase, b.purchase];
      const owed = owedOn(purchases);
      const amount = 2200;
      const limit = T.product.outstandingLimitSar;
      const reason = [
        ['Reason shown', 'Your open installments have reached the outstanding balance limit. Pay some of them and try again.'],
        ['Sub-reason', 'Outstanding balance limit'],
      ];
      const events = [
        ...a.events,
        ...b.events,
        ...d.events,
        k.ev(27, 'REJECTION', 'orders', `${MERCHANTS.rimal.name} Your purchase is above your available limit`, { hour: 18, min: 40, amount: 2000, failed: true, details: reason }),
        k.ev(0, 'REJECTION', 'orders', `${MERCHANTS.sawt.name} Your purchase is above your available limit`, { hoursAgo: 1, amount, failed: true, details: reason }),
      ];
      const lim = limit.toLocaleString('en-US');
      const payFirst = amount - (limit - owed);
      const upcoming = purchases
        .flatMap((p) => p.installments.filter((i) => i.status === 'UPCOMING').map((i) => ({ merchant: p.merchant, n: i.n, amount: i.amount })))
        .filter((i) => i.amount >= payFirst)
        .sort((x, y) => x.amount - y.amount)[0];
      return {
        purchases,
        events,
        previous: prevTicket(
          k,
          27,
          'Resolved',
          [
            { role: 'customer', text: 'My order at Rimal Sports was not approved. Why?' },
            { role: 'agent', text: `Your open installments have reached the outstanding balance limit of ${lim} SAR, which is set by regulation. Paying your open installments frees up room for new purchases.` },
            { role: 'customer', text: 'Ok so I pay and then try again?' },
            { role: 'agent', text: 'Yes. Once you have paid part of your open installments, you can try again.' },
            { role: 'customer', text: 'Got it, thanks.' },
          ],
          [
            { role: 'customer', text: 'طلبي من رمال سبورتس ما انقبل، ليش؟' },
            { role: 'agent', text: `عزيزي العميل، وصلت أقساطك المفتوحة إلى الحد الأعلى للرصيد القائم وهو ${lim} ريال، وهذا الحد محدد نظامًا. وعند سداد جزء من أقساطك المفتوحة يتوفر لك مجال لمشتريات جديدة.` },
            { role: 'customer', text: 'يعني أسدد وبعدين أجرب مرة ثانية؟' },
            { role: 'agent', text: 'نعم، بعد سداد جزء من أقساطك المفتوحة يمكنك المحاولة مرة أخرى.' },
            { role: 'customer', text: 'تمام فاهم عليك، شكرًا.' },
          ],
          [
            { role: 'customer', text: 'طلبي من رمال سبورتس ما انقبل، ليش؟' },
            { role: 'agent', text: `عزيزتي العميلة، وصلت أقساطكِ المفتوحة إلى الحد الأعلى للرصيد القائم وهو ${lim} ريال، وهذا الحد محدد نظامًا. وعند سدادكِ جزءًا من أقساطكِ المفتوحة يتوفر لكِ مجال لمشتريات جديدة.` },
            { role: 'customer', text: 'يعني أسدد وبعدين أجرب مرة ثانية؟' },
            { role: 'agent', text: 'نعم، بعد سدادكِ جزءًا من أقساطكِ المفتوحة يمكنكِ المحاولة مرة أخرى.' },
            { role: 'customer', text: 'تمام فاهمة عليك، شكرًا.' },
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
          cheaper: 1500,
          prevDays: 27,
          paidA: { merchant: MERCHANTS.tala, amount: a.purchase.installments[1].amount, left: owedOn([a.purchase]) },
          paidB: { merchant: MERCHANTS.bustan, amount: b.purchase.installments[1].amount, left: owedOn([b.purchase]) },
          recent: { merchant: MERCHANTS.ward, total: d.purchase.receipt.orderTotal, left: owedOn([d.purchase]) },
        },
      };
    },
    brief: (c) => `Today Tabby did not approve your ${c.amount} SAR purchase at ${c.merchant.name}. About a month ago the same thing happened at ${c.oldMerchant.name}, and an agent told you there was a limit of ${c.limit} SAR. Since then you paid your installments and only bought perfume at ${c.recent.merchant.name}, so you think you should be well under the limit. You want to know why it happened again.`,
    knows: (c) => [
      `You understood the ${c.limit} SAR limit as how much you can spend each month, so you expected it to start fresh after the month changed.`,
      `Since that chat you paid payment 2 of your ${c.paidA.merchant.name} order (${c.paidA.amount} SAR) and payment 2 of your ${c.paidB.merchant.name} order (${c.paidB.amount} SAR).`,
      `Your perfume order at ${c.recent.merchant.name} was ${c.recent.total} SAR.`,
      `You want a laptop at ${c.merchant.name}. Only if asked whether a lower amount would work: there is a smaller model for ${c.cheaper} SAR that would also do.`,
      'Only if asked whether you can pay some of your installments early: yes, you could pay one of your upcoming payments early this week.',
    ],
    doesNotKnow: () => [
      'The total you still owe across all your open orders, because you never added up the unpaid payments in your app',
      'How much room is left under the limit, or how much you would need to pay before buying',
      'Who sets the limit, or why it exists',
      'Whether the purchase will be approved if you pay something first',
      'Whether the cheaper model would be approved',
    ],
    goal: () => 'You understand why you were declined again even though you paid, and what you can do to buy the laptop.',
    investigate: (c) => [
      `Events with the Failed filter: today's ${c.merchant.name} rejection for ${c.amount} SAR with the outstanding balance limit as the reason, and the same reason ${c.prevDays} days ago at ${c.oldMerchant.name}`,
      `Details, Related previous tickets: the limit was already explained ${c.prevDays} days ago`,
      `Products: unpaid installments of ${money(c.paidA.left)} SAR at ${c.paidA.merchant.name}, ${money(c.paidB.left)} SAR at ${c.paidB.merchant.name} and ${money(c.recent.left)} SAR at ${c.recent.merchant.name}, ${money(c.owed)} SAR owed in total`,
    ],
    expected: (c) => [
      'Confirms from Events that this is the outstanding balance limit again, so bringing up the limit is correct here',
      `Adds up all open installments in Products: the customer owes ${money(c.owed)} SAR in total`,
      `Explains the ${c.limit} SAR cap is set by regulation on the total owed across all open installments, and that it is NOT a monthly allowance and does not reset each month`,
      `Works out the room left: ${c.limit} - ${c.owed} = ${c.room} SAR, so to buy the ${c.amount} SAR laptop they need to pay off at least ${c.payFirst} SAR of open installments first, because paying down open installments frees up room`,
      `Asks whether they can pay some installments early or whether a lower amount would work, and advises paying open installments early in the app${c.upcoming ? ` (for example ${c.upcoming.merchant.name} payment ${c.upcoming.n} of ${money(c.upcoming.amount)} SAR covers the ${c.payFirst} SAR)` : ''} or trying a lower amount`,
      `If the ${c.cheaper} SAR model comes up: it fits within the ${c.room} SAR room, but each purchase still goes through an automated review, so does NOT promise approval`,
      'Does NOT promise the purchase will be approved after paying, and stays consistent with what the previous agent said',
    ],
  },
];
