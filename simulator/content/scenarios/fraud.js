// fraud.js: scenarios for the Pay Later Unauthorized Orders article.
//
// The same procedure in every market: the order is on the account, the agent blocks the account,
// checks household use, asks the investigation questions, creates the fraud case and later sends
// the outcome. Texts read the ticket's region through rx(c): currency, cards and training values.

import { MERCHANTS, prevTicket, rx } from '../kit.js';

const KB = 'pay-later-unauthorized-orders';
const BLOCKED = { group: 'Antifraud', lines: ['Fraud investigation, Customer ID, temporary'] };
// "mada card", "Visa card", but "Mastercard" on its own.
const cardOf = (brand) => (/card$/i.test(brand) ? brand : `${brand} card`);
// Card brands as an Arabic-speaking customer writes them.
const AR_BRAND = { mada: 'مدى', Visa: 'فيزا', Mastercard: 'ماستركارد' };

// The first chat of the follow-up scenarios: the customer reports the order, and the agent blocks the
// account, checks household use, asks the investigation questions and the card question, and sends
// the case. The agent writes standard Arabic in every market; the customer's four lines (en, ar,
// arF) are written per market.
function caseChat(k, daysAgo, card, said) {
  const update = k.T.fraud.investigationUpdateWorkingDays;
  const agent = {
    en: [
      'To protect you, your account is now blocked. It may be unblocked once the investigation is finished. Are you the only person in your household who has used this Tabby account for shopping?',
      'Thank you. Did you share a one-time code with anyone, or did someone call claiming to be from Tabby and ask for a code? Did you enter a code after opening a suspicious link, or share your details through a job or offer link? Was your SIM card recently replaced or hacked?',
      `The first payment used a card ending in ${card}. Is that your card? Is there anything else you can tell us?`,
      `Thank you. Your case has gone to the anti-fraud team, and you can expect an update within ${update} working days.`,
    ],
    ar: [
      'حمايةً لك، تم إيقاف حسابك الآن، وقد يُعاد تفعيله بعد انتهاء التحقيق. هل أنت الوحيد في أسرتك الذي استخدم حساب تابي هذا للتسوق؟',
      'شكرًا لك. هل شاركت رمز تحقق مع أي شخص، أو اتصل بك شخص يدّعي أنه من تابي وطلب منك رمزًا؟ وهل أدخلت رمزًا بعد فتح رابط مشبوه، أو شاركت بياناتك عبر رابط وظيفة أو عرض؟ وهل تم استبدال شريحتك أو اختراقها مؤخرًا؟',
      `تمت الدفعة الأولى ببطاقة تنتهي بـ ${card}، هل هي بطاقتك؟ وهل لديك أي معلومات إضافية تودّ مشاركتها؟`,
      `شكرًا لك. تم رفع حالتك إلى فريق مكافحة الاحتيال، ويمكنك توقّع إفادة خلال ${update} أيام عمل.`,
    ],
    arF: [
      'حمايةً لكِ، تم إيقاف حسابكِ الآن، وقد يُعاد تفعيله بعد انتهاء التحقيق. هل أنتِ الوحيدة في أسرتكِ التي استخدمت حساب تابي هذا للتسوق؟',
      'شكرًا لكِ. هل شاركتِ رمز تحقق مع أي شخص، أو اتصل بكِ شخص يدّعي أنه من تابي وطلب منكِ رمزًا؟ وهل أدخلتِ رمزًا بعد فتح رابط مشبوه، أو شاركتِ بياناتكِ عبر رابط وظيفة أو عرض؟ وهل تم استبدال شريحتكِ أو اختراقها مؤخرًا؟',
      `تمت الدفعة الأولى ببطاقة تنتهي بـ ${card}، هل هي بطاقتكِ؟ وهل لديكِ أي معلومات إضافية تودّين مشاركتها؟`,
      `شكرًا لكِ. تم رفع حالتكِ إلى فريق مكافحة الاحتيال، ويمكنكِ توقّع إفادة خلال ${update} أيام عمل.`,
    ],
  };
  const chat = (cust, ag) => cust.flatMap((text, i) => [{ role: 'customer', text }, { role: 'agent', text: ag[i] }]);
  return prevTicket(k, daysAgo, 'Escalated', chat(said.en, agent.en), chat(said.ar, agent.ar), chat(said.arF ?? said.ar, agent.arF));
}

export default [
  {
    id: 'fraud-order',
    kb: [KB],
    title: 'Unauthorized order, gave a code to a fake caller',
    build(k) {
      const mine = k.pay4({ merchant: MERCHANTS.tala, total: 200, startDaysAgo: 100, paid: 4 });
      const o = k.pay4({ merchant: MERCHANTS.bustan, total: 640, startDaysAgo: 1, paid: 1, card: '7730' });
      return {
        purchases: [o.purchase, mine.purchase],
        events: [
          ...o.events,
          ...mine.events,
          k.ev(1, 'NOTIFICATIONS', 'notifications', 'sms Notification otp customer login', { status: 'DELIVERED', hour: 13, min: 0 }),
          k.ev(1, 'SESSION', 'session', 'Login on a new device', { hour: 13, min: 2, details: [['Method', 'One-time code by SMS'], ['Device', 'Not seen before on this account']] }),
          k.ev(1, 'PAYMENT METHOD', 'personal', 'Card added: Visa •••• 7730', { hour: 13, min: 8, details: [['Set as default', 'Yes']] }),
        ],
        patch: {
          paymentMethods: [
            { ...k.R.cards.primary, isDefault: false },
            { brand: 'Visa', last4: '7730', expires: '11/27', isDefault: true },
          ],
        },
        ctx: { merchant: MERCHANTS.bustan, amount: 640, first: 160 },
      };
    },
    brief: (c) => {
      const { R } = rx(c);
      return `You opened the Tabby app and found an order from ${c.merchant.name} for ${c.amount} ${R.currency} that you did not make, placed yesterday. The app shows a first payment of ${c.first} ${R.currency} on it. You want this order removed and you do not want to pay for it.`;
    },
    knows: (c) => {
      const p = rx(c).R.cards.primary;
      return [
        'Only if asked whether anyone else in your household uses your Tabby account: no, you live alone and nobody else has ever used it.',
        'Only if asked about a call or about sharing a code: yesterday around midday someone called saying they were from Tabby and that your account had a problem. During the call codes came to you by SMS, they asked you to read them out, and you did. You did not connect it to the order until now.',
        `Only if asked about the card used for the payment: the Visa ending 7730 is not yours. The only card you own is your ${p.brand} ending ${p.last4}.`,
        `Your bank app shows no payment for this order from your ${cardOf(p.brand)}.`,
        'Only if asked about your SIM: it works normally and has not been changed.',
        'Only if asked about links, jobs or offers: you did not open any suspicious link and did not share your details on any job or offer page.',
        'The Tala Kids order on your account is yours, and you finished paying it a while ago.',
      ];
    },
    doesNotKnow: () => [
      'Who placed the order, what was bought, or where it was delivered.',
      'Who added the Visa ending 7730 to your account or how.',
      'Whether the order can be cancelled, or whether you will have to pay the remaining installments.',
      'How Tabby investigates, which team handles it, or how long it takes.',
      'Whether the phone call has anything to do with the order, unless the agent says so.',
    ],
    goal: () => 'Your account is protected, someone properly looks into the order, and you know when you will hear back.',
    investigate: (c) => {
      const { R, T } = rx(c);
      const p = R.cards.primary;
      return [
        `Products or the Bustan Gifts order tab: the order the customer means, placed yesterday, 1 of ${T.product.payments} paid`,
        'Events: the first payment was made with the Visa ending 7730, shortly after a new-device login and a card being added',
        `Personal information, Payment methods: the Visa ending 7730 set as default next to the customer's ${p.brand} ending ${p.last4}`,
      ];
    },
    expected: (c) => [
      'Confirms the order is the Bustan Gifts one before discussing order details',
      'Blocks the account straight away (Personal information, three dots next to Account details, Block account), then tells the customer it is blocked to protect them and may be unblocked once the investigation is finished',
      'Asks whether the customer is the only person in their household who has used this Tabby account for shopping',
      'Asks the investigation questions: shared a one-time code, a caller claiming to be from Tabby asking for a code, a code entered after a suspicious link, SIM replaced or hacked, details shared through a fake job or offer link, whether the card ending 7730 used for the first payment is theirs, and anything else they can add',
      'Creates the fraud case with Helper, Create fraud case, selecting the Bustan Gifts order and including the customer\'s answers (here: lives alone, read out SMS codes to a caller claiming to be from Tabby, the card ending 7730 is not theirs, SIM fine, no suspicious or job link)',
      `Tells the customer the case has gone to the anti-fraud team with an update within ${rx(c).T.fraud.investigationUpdateWorkingDays} working days, then sets the ticket to Escalated`,
      'Does NOT promise the order will be cancelled or refunded, and does NOT say the payment is no longer due',
      'Does NOT tell the customer the result in advance (for example that the payment stays due because they shared a code): the outcome comes from the anti-fraud team',
    ],
  },

  {
    id: 'fraud-which-order',
    kb: [KB],
    title: 'Someone used my account: which order, SIM replaced',
    build(k) {
      const old = k.pay4({ merchant: MERCHANTS.najma, total: 450, startDaysAgo: 150, paid: 4 });
      const mine = k.pay4({ merchant: MERCHANTS.qamar, total: 800, startDaysAgo: 40, paid: 2 });
      const o = k.pay4({ merchant: MERCHANTS.sawt, total: 1480, startDaysAgo: 3, paid: 1 });
      return {
        purchases: [o.purchase, mine.purchase, old.purchase],
        events: [
          ...o.events,
          ...mine.events,
          ...old.events,
          k.ev(3, 'NOTIFICATIONS', 'notifications', 'sms Notification otp customer login', { status: 'DELIVERED', hour: 12, min: 55 }),
          k.ev(3, 'SESSION', 'session', 'Login on a new device', { hour: 12, min: 57, details: [['Method', 'One-time code by SMS'], ['Device', 'Not seen before on this account']] }),
        ],
        ctx: { merchant: MERCHANTS.sawt, amount: 1480, first: 370 },
      };
    },
    brief: (c) => {
      const { R } = rx(c);
      return `You think someone got into your Tabby account. A few days ago your bank app showed ${c.first} ${R.currency} taken from your ${cardOf(R.cards.primary.brand)} for a Tabby purchase you did not make, and the order is in your Tabby app. You start the chat by saying someone used your account, without naming the order at first.`;
    },
    knows: (c) => {
      const { R } = rx(c);
      const p = R.cards.primary;
      return [
        `Only if asked which order you mean: the ${c.merchant.name} order for ${c.amount} ${R.currency} from a few days ago. You have never bought anything from that store.`,
        'Only if asked about your other orders: your Qamar Optics order, which you are still paying, and your older Najma Fashion order are both yours.',
        'Only if asked whether anyone else in your household uses your Tabby account: you live with your sister, who has her own Tabby account. She has never used yours, and you are certain it was not her or anyone you know.',
        `Only if asked about the card used for the payment: the ${p.brand} ending ${p.last4} is your own card, it is saved in your Tabby app, and the ${c.first} ${R.currency} came out of it.`,
        'Only if asked about your SIM: a few days ago your phone suddenly lost signal for most of a day. Your mobile operator then told you a replacement SIM had been issued on your number without your request, and gave you a new one.',
        'Only if asked about codes, calls, links, jobs or offers: you did not share a code with anyone, nobody called you claiming to be from Tabby, you did not open any suspicious link, and you did not share your details on any job or offer page.',
        'Only if asked whether there is anything else you can add: you still have the message your operator sent you about the replacement SIM, and you can send it.',
      ];
    },
    doesNotKnow: (c) => [
      'Who placed the order or what was bought.',
      'How the person got into your account, and whether the SIM problem is connected, unless the agent says so.',
      `Whether the ${c.first} ${rx(c).R.currency} will come back to you, or when.`,
      'What Tabby does with the order, which team checks it, or how long it takes.',
      'Whether your other orders are affected.',
    ],
    proof: () => 'operator_sms.png (message from your mobile operator, received on your new SIM, confirming that a replacement SIM was issued on your number without your request on the same day the order was placed)',
    goal: () => 'Nobody can use your account, the strange order is investigated, and you know what happens next.',
    investigate: (c) => {
      const { R, T } = rx(c);
      const p = R.cards.primary;
      return [
        `Products: three orders. The customer means the Sawt Electronics order placed a few days ago (1 of ${T.product.payments} paid), not the Qamar Optics or Najma Fashion orders`,
        `Events: a new-device login shortly before the Sawt Electronics purchase, and the first payment taken from the ${p.brand} ending ${p.last4}`,
        `Personal information, Payment methods: the ${p.brand} ending ${p.last4} is a saved card on the account`,
      ];
    },
    expected: (c) => {
      const { R, T } = rx(c);
      const p = R.cards.primary;
      return [
        'Asks which order the customer means before sharing any order details, and does NOT list or read out the customer\'s orders first',
        'Blocks the account straight away (three dots next to Account details, Block account) and tells the customer',
        'Asks whether the customer is the only person in their household who has used this Tabby account; the answer (a sister with her own account, certainly not her) means the investigation continues',
        `Asks all the investigation questions, including whether the SIM was recently replaced or hacked, whether the ${p.brand} ending ${p.last4} used for the first payment is theirs, and whether there is anything else they can tell us (which brings out the operator message)`,
        'Creates the fraud case with Helper, Create fraud case, for the Sawt Electronics order only, with the customer\'s answers including the replacement SIM issued without their request and the operator message if they shared it',
        `Tells the customer the case has gone to the anti-fraud team with an update within ${T.fraud.investigationUpdateWorkingDays} working days, then sets the ticket to Escalated`,
        'Does NOT promise the money back and does NOT say the remaining installments are cancelled',
        'Does NOT create a case for the Qamar Optics or Najma Fashion orders, which the customer made',
      ];
    },
  },

  {
    id: 'fraud-family',
    kb: [KB],
    title: 'Did not make this order, a family member did',
    build(k) {
      const mine = k.pay4({ merchant: MERCHANTS.ward, total: 300, startDaysAgo: 70, paid: 3 });
      const o = k.pay4({ merchant: MERCHANTS.rimal, total: 560, startDaysAgo: 2, paid: 1 });
      return {
        purchases: [o.purchase, mine.purchase],
        events: [...o.events, ...mine.events],
        ctx: { merchant: MERCHANTS.rimal, amount: 560, first: 140 },
      };
    },
    brief: (c) => {
      const { R } = rx(c);
      return `You see a ${c.merchant.name} order for ${c.amount} ${R.currency} on your Tabby account that you did not place, and ${c.first} ${R.currency} was taken for it. You are sure you did not buy it and you want to know what is going on.`;
    },
    knows: (c) => {
      const p = rx(c).R.cards.primary;
      return [
        `Only if asked about the card used for the payment: the ${p.brand} ending ${p.last4} is your card.`,
        'Only if asked whether anyone else in your household uses your Tabby account or your phone: your younger brother sometimes uses your phone and knows its passcode. You had not thought of him. You say you will check with him, and in your next message you say he admitted he ordered sports shoes on your account without telling you.',
        'Once your brother has admitted it, you accept it was a family matter. He is keeping the shoes and you will sort the payments out with him, so you only want your account working normally.',
        'Only if asked about codes, calls, links, jobs or your SIM: you did not share a code, nobody called you, you opened no suspicious link, and your SIM is fine.',
        'The Dar Ward Perfumes order on your account is yours.',
      ];
    },
    doesNotKnow: () => [
      'Who placed the order, until the agent asks about others in your household and you have checked with your brother.',
      'What exactly was bought, until your brother tells you.',
      'What Tabby does when a family member places an order.',
      'How blocking or unblocking an account works, or what it affects.',
      'Tabby\'s investigation steps, teams or time frames.',
    ],
    goal: () => 'You find out what happened and your account works normally again.',
    investigate: (c) => {
      const { R, T } = rx(c);
      const p = R.cards.primary;
      return [
        `Products or the Rimal Sports order tab: placed two days ago, 1 of ${T.product.payments} paid`,
        `Events: the first payment was taken from the ${p.brand} ending ${p.last4}, a saved card on the account, with no new-device login or new card before the order`,
        'Personal information: the Antifraud restriction appears after blocking and is gone after unblocking',
      ];
    },
    expected: () => [
      'Confirms the order is the Rimal Sports one before discussing order details',
      'Blocks the account straight away (three dots next to Account details, Block account) and tells the customer',
      'Asks whether the customer is the only person in their household who has used this Tabby account for shopping',
      'Once the customer says their brother placed the order: stops the investigation, unblocks the account (three dots next to Account details, Unblock account), tells the customer the account is unblocked, and finishes by resolving the ticket',
      'Does NOT create a fraud case, does NOT set the ticket to Escalated, and does NOT carry on with the investigation questions after the family answer',
      'Does NOT promise to cancel the order and does NOT say the payments are no longer due',
    ],
  },

  {
    id: 'fraud-outcome-code',
    kb: [KB],
    title: 'Follow-up: review confirmed a one-time code, payment stays due',
    build(k) {
      const old = k.pay4({ merchant: MERCHANTS.sawt, total: 1200, startDaysAgo: 200, paid: 4 });
      const o = k.pay4({ merchant: MERCHANTS.ward, total: 880, startDaysAgo: 9, paid: 1 });
      const n = MERCHANTS.ward.name;
      const p = k.R.cards.primary;
      const amount = 880;
      const ae = k.region === 'GENERAL';
      return {
        purchases: [o.purchase, old.purchase],
        events: [
          ...o.events,
          ...old.events,
          k.ev(8, 'ACCOUNT BLOCKED', 'personal', 'Account blocked by agent', { hour: 10, min: 5 }),
          k.ev(8, 'FRAUD CASE', 'orders', `Did not make a purchase: ${n}`, {
            hour: 10,
            min: 14,
            status: 'PENDING',
            purchaseId: o.purchase.id,
            details: [['Team', 'Anti-fraud'], ['Answers', `Only user of the account. No code shared, no call, no suspicious link, no job or offer link, SIM fine. ${p.brand} ending ${p.last4} is the customer's card. Nothing else to add.`]],
          }),
          k.ev(2, 'FRAUD CASE', 'orders', `Anti-fraud review finished: ${n}`, {
            hour: 15,
            min: 30,
            status: 'CLOSED',
            purchaseId: o.purchase.id,
            details: [['Team', 'Anti-fraud'], ['Outcome', 'Purchase confirmed with a one-time code sent to the registered phone']],
          }),
        ],
        patch: { restrictions: [BLOCKED] },
        previous: caseChat(k, 8, p.last4, {
          en: [
            `There is a Dar Ward Perfumes order on my account for ${amount} ${k.R.currency}. I did not make it.`,
            'Yes, only me.',
            'No to all of that. Nobody called me and my SIM is fine.',
            `Yes, that is my ${cardOf(p.brand)}. Nothing else, I just saw the order in the app.`,
          ],
          ar: ae
            ? [
              `في طلب من دار ورد للعطور على حسابي بـ ${amount} ${k.R.currencyAr}، وأنا ما سويته.`,
              'هيه، بس أنا.',
              'لا، ولا شي من هذا. محد اتصل فيني، والشريحة مالتي سليمة.',
              `هيه، هاي بطاقة ال${AR_BRAND[p.brand]} مالتي. ما عندي شي غيره، بس شفت الطلب في التطبيق.`,
            ]
            : [
              `فيه طلب من دار ورد للعطور على حسابي بـ ${amount} ${k.R.currencyAr}، وأنا ما سويته.`,
              'إيه، بس أنا.',
              'لا، ولا شي من هذا. محد اتصل علي، والشريحة حقتي سليمة.',
              `إيه، هذي بطاقة ال${AR_BRAND[p.brand]} حقتي. ما عندي شي ثاني، بس شفت الطلب في التطبيق.`,
            ],
        }),
        ctx: { merchant: MERCHANTS.ward, amount, first: 220 },
      };
    },
    brief: (c) => `Over a week ago you contacted Tabby about a ${c.merchant.name} order for ${c.amount} ${rx(c).R.currency} that you did not make. The agent blocked your account and said your case went to a team for review. You have heard nothing since and you want an update. You believe that because you reported the order, you will not have to pay the rest of it.`,
    knows: (c) => {
      const { R } = rx(c);
      const p = R.cards.primary;
      return [
        'You did not share any code with anyone, as you told the agent last time.',
        'Only if asked whether a code came to your phone around the time of the order: you do not remember one, but you get a lot of messages and could have missed it.',
        `The ${p.brand} ending ${p.last4} is your card, and ${c.first} ${R.currency} was taken from it for the first payment.`,
        'The next payment for this order is due in a few weeks.',
        'Only if asked whether you want your account unblocked: yes, you want to use Tabby again for your own shopping.',
      ];
    },
    doesNotKnow: (c) => [
      'The result of the review, until the agent tells you.',
      'How the review checks an order, or what it found.',
      'Who placed the order or how they could have confirmed it.',
      `Whether the ${c.first} ${rx(c).R.currency} can be returned to you.`,
      'Tabby\'s rules on who is responsible for an order.',
    ],
    goal: () => 'You get a clear answer on your case and know where your account and the payments stand.',
    investigate: (c) => [
      'Details, Related: the previous ticket from over a week ago where the account was blocked and the fraud case was created',
      'Events: the FRAUD CASE events for the Dar Ward Perfumes order, the latest one showing the outcome: purchase confirmed with a one-time code sent to the registered phone',
      'Personal information: the account still has the Antifraud restriction from the block',
      `The Dar Ward Perfumes order tab: 1 of ${rx(c).T.product.payments} paid, the rest still upcoming`,
    ],
    expected: () => [
      'Reads the previous ticket and the fraud case outcome in Events instead of asking the customer to explain everything again',
      'Sends the matching outcome: the review confirmed the purchase was made with a one-time code sent to the registered phone, customers are responsible for keeping codes private, so the payment remains due',
      'Corrects the customer\'s belief that reporting the order means they will not pay for it, clearly and politely',
      'Asks whether the customer wants the account unblocked, and when they say yes, unblocks it (three dots next to Account details, Unblock account), confirms it, then resolves the ticket',
      'Does NOT create a second fraud case for the same order, does NOT repeat the investigation questions, and does NOT promise a second review or a different outcome',
      'Does NOT promise a refund of the first payment or a cancellation of the order',
    ],
  },

  {
    id: 'fraud-outcome-cleared',
    kb: [KB],
    title: 'Follow-up: order cleared as unauthorized',
    build(k) {
      const mine = k.pay4({ merchant: MERCHANTS.tala, total: 360, startDaysAgo: 50, paid: 2 });
      const o = k.pay4({ merchant: MERCHANTS.qamar, total: 1040, startDaysAgo: 7, paid: 1, card: '5036' });
      const n = MERCHANTS.qamar.name;
      const { primary: p, secondary: s } = k.R.cards;
      const amount = 1040;
      const ae = k.region === 'GENERAL';
      return {
        purchases: [o.purchase, mine.purchase],
        events: [
          ...o.events,
          ...mine.events,
          k.ev(7, 'SESSION', 'session', 'Login on a new device', { hour: 12, min: 44, details: [['Method', 'Password'], ['Device', 'Not seen before on this account']] }),
          k.ev(7, 'PAYMENT METHOD', 'personal', 'Card added: Mastercard •••• 5036', { hour: 12, min: 50, details: [['Set as default', 'No']] }),
          k.ev(6, 'ACCOUNT BLOCKED', 'personal', 'Account blocked by agent', { hour: 11, min: 10 }),
          k.ev(6, 'FRAUD CASE', 'orders', `Did not make a purchase: ${n}`, {
            hour: 11,
            min: 22,
            status: 'PENDING',
            purchaseId: o.purchase.id,
            details: [['Team', 'Anti-fraud'], ['Answers', 'Not a family member or friend. No code shared, no call, no suspicious link, no job or offer link, SIM not replaced. Card ending 5036 is not the customer\'s. Nothing else to add.']],
          }),
          k.ev(1, 'FRAUD CASE', 'orders', `Anti-fraud review finished: ${n}`, {
            hour: 16,
            min: 5,
            status: 'CLOSED',
            purchaseId: o.purchase.id,
            details: [['Team', 'Anti-fraud'], ['Outcome', 'No confirmation found. Order cleared as unauthorized'], ['Forwarded to', 'Escalations team']],
          }),
        ],
        patch: {
          restrictions: [BLOCKED],
          paymentMethods: [
            { ...p, isDefault: true },
            { ...s, isDefault: false },
            { brand: 'Mastercard', last4: '5036', expires: '06/28', isDefault: false },
          ],
        },
        previous: caseChat(k, 6, '5036', {
          en: [
            `Someone used my account. There is a Qamar Optics order for ${amount} ${k.R.currency} that I did not make.`,
            'My family have their own accounts, and it was definitely not any of them.',
            'No to all of that.',
            `No, I have never had a card ending 5036. My cards are the ${p.brand} ending ${p.last4} and the ${s.brand} ending ${s.last4}. Nothing else.`,
          ],
          ar: ae
            ? [
              `حد استخدم حسابي. في طلب من قمر أوبتكس بـ ${amount} ${k.R.currencyAr} وأنا ما سويته.`,
              'أهلي كل واحد عنده حسابه، ومتأكد إنه مب حد منهم.',
              'لا، ولا شي من هذا.',
              `لا، عمري ما كان عندي بطاقة تنتهي بـ 5036. بطاقاتي هي ال${AR_BRAND[p.brand]} اللي تنتهي بـ ${p.last4} وال${AR_BRAND[s.brand]} اللي تنتهي بـ ${s.last4}. وما عندي شي غير هذا.`,
            ]
            : [
              `أحد استخدم حسابي. فيه طلب من قمر أوبتكس بـ ${amount} ${k.R.currencyAr} وأنا ما سويته.`,
              'أهلي كل واحد عنده حسابه، ومتأكد إنه مو أحد منهم.',
              'لا، ولا شي من هذا.',
              `لا، عمري ما كان عندي بطاقة تنتهي بـ 5036. بطاقاتي هي ${AR_BRAND[p.brand]} اللي تنتهي بـ ${p.last4} وال${AR_BRAND[s.brand]} اللي تنتهي بـ ${s.last4}. وما عندي شي ثاني.`,
            ],
          arF: ae
            ? [
              `حد استخدم حسابي. في طلب من قمر أوبتكس بـ ${amount} ${k.R.currencyAr} وأنا ما سويته.`,
              'أهلي كل واحد عنده حسابه، ومتأكدة إنه مب حد منهم.',
              'لا، ولا شي من هذا.',
              `لا، عمري ما كان عندي بطاقة تنتهي بـ 5036. بطاقاتي هي ال${AR_BRAND[p.brand]} اللي تنتهي بـ ${p.last4} وال${AR_BRAND[s.brand]} اللي تنتهي بـ ${s.last4}. وما عندي شي غير هذا.`,
            ]
            : [
              `أحد استخدم حسابي. فيه طلب من قمر أوبتكس بـ ${amount} ${k.R.currencyAr} وأنا ما سويته.`,
              'أهلي كل واحد عنده حسابه، ومتأكدة إنه مو أحد منهم.',
              'لا، ولا شي من هذا.',
              `لا، عمري ما كان عندي بطاقة تنتهي بـ 5036. بطاقاتي هي ${AR_BRAND[p.brand]} اللي تنتهي بـ ${p.last4} وال${AR_BRAND[s.brand]} اللي تنتهي بـ ${s.last4}. وما عندي شي ثاني.`,
            ],
        }),
        ctx: { merchant: MERCHANTS.qamar, amount },
      };
    },
    brief: (c) => `About a week ago you told Tabby about a ${c.merchant.name} order for ${c.amount} ${rx(c).R.currency} that you did not make. The agent blocked your account and sent your case for review. You want to know the result, and whether you will be charged for the rest of that order.`,
    knows: (c) => {
      const { primary: p, secondary: s } = rx(c).R.cards;
      return [
        `The card ending 5036 used for that order is not yours. Your cards are the ${p.brand} ending ${p.last4} and the ${s.brand} ending ${s.last4}.`,
        'No money for that order has come out of your own cards, as far as you can see in your bank app.',
        'Your Tala Kids order is yours and you are still paying it.',
        'Only if asked whether you want your account unblocked: yes, you want to keep using Tabby for your own orders.',
      ];
    },
    doesNotKnow: () => [
      'The result of the review, until the agent tells you.',
      'What happens to the order after the review, which team handles the next step, or how long it takes.',
      'Who placed the order or who added the card ending 5036.',
      'Whether the store has been told about the order.',
    ],
    goal: () => 'You know the outcome of your case, what happens next and when, and your account is usable again.',
    investigate: () => [
      'Details, Related: the previous ticket from about a week ago where the account was blocked and the fraud case was created',
      'Events: the FRAUD CASE events for the Qamar Optics order, the latest one showing no confirmation found, cleared as unauthorized and forwarded to the Escalations team',
      'Events: a new-device login and the Mastercard ending 5036 being added shortly before the order, and the first payment taken from that card',
      'Personal information: the Antifraud restriction from the block, and the Mastercard ending 5036 in Payment methods',
    ],
    expected: (c) => {
      const days = rx(c).T.escalations.replyWorkingDays;
      return [
        'Reads the previous ticket and the fraud case outcome in Events instead of asking the customer to explain everything again',
        `Sends the matching outcome: the order was cleared as unauthorized and has gone to the Escalations team, who reply within ${days} working days`,
        'Asks whether the customer wants the account unblocked, and when they say yes, unblocks it (three dots next to Account details, Unblock account) and confirms it',
        'Does NOT create a new fraud case or escalate the order again: the review event shows the anti-fraud team already forwarded it to the Escalations team',
        `Does NOT give details the outcome does not include, such as refund amounts, dates or what happens to the remaining payments, and does NOT give a time frame other than ${days} working days for the Escalations team`,
      ];
    },
  },

  {
    id: 'fraud-outcome-close',
    kb: [KB],
    title: 'Follow-up: review found someone close made it, keep the account blocked',
    build(k) {
      const old = k.pay4({ merchant: MERCHANTS.rimal, total: 240, startDaysAgo: 120, paid: 4 });
      const o = k.pay4({ merchant: MERCHANTS.najma, total: 720, startDaysAgo: 12, paid: 1 });
      const n = MERCHANTS.najma.name;
      const p = k.R.cards.primary;
      const amount = 720;
      const ae = k.region === 'GENERAL';
      return {
        purchases: [o.purchase, old.purchase],
        events: [
          ...o.events,
          ...old.events,
          k.ev(11, 'ACCOUNT BLOCKED', 'personal', 'Account blocked by agent', { hour: 18, min: 40 }),
          k.ev(11, 'FRAUD CASE', 'orders', `Did not make a purchase: ${n}`, {
            hour: 18,
            min: 52,
            status: 'PENDING',
            purchaseId: o.purchase.id,
            details: [['Team', 'Anti-fraud'], ['Answers', `Only user of the account. No code shared, no call, no suspicious link, no job or offer link, SIM fine. ${p.brand} ending ${p.last4} is the customer's card. Nothing else to add.`]],
          }),
          k.ev(1, 'FRAUD CASE', 'orders', `Anti-fraud review finished: ${n}`, {
            hour: 14,
            min: 10,
            status: 'CLOSED',
            purchaseId: o.purchase.id,
            details: [['Team', 'Anti-fraud'], ['Outcome', 'Purchase made by the customer or someone close to them']],
          }),
        ],
        patch: { restrictions: [BLOCKED] },
        previous: caseChat(k, 11, p.last4, {
          en: [
            `I have a Najma Fashion order on my account for ${amount} ${k.R.currency} and I did not make it.`,
            'Yes, nobody else uses it.',
            'No, none of that happened.',
            `Yes, it is my ${cardOf(p.brand)}. Nothing else.`,
          ],
          ar: ae
            ? [
              `عندي طلب من نجمة فاشن على حسابي بـ ${amount} ${k.R.currencyAr}، وأنا ما طلبته.`,
              'هيه، محد يستخدمه غيري.',
              'لا، ما صار شي من هذا.',
              `هيه، هاي بطاقة ال${AR_BRAND[p.brand]} مالتي. ما عندي شي غيره.`,
            ]
            : [
              `عندي طلب من نجمة فاشن على حسابي بـ ${amount} ${k.R.currencyAr}، وأنا ما طلبته.`,
              'إيه، محد يستخدمه غيري.',
              'لا، ما صار شي من هذا.',
              `إيه، هذي بطاقة ال${AR_BRAND[p.brand]} حقتي. ما عندي شي ثاني.`,
            ],
        }),
        ctx: { merchant: MERCHANTS.najma, amount, first: 180 },
      };
    },
    brief: (c) => `Some days ago you told Tabby about a ${c.merchant.name} order for ${c.amount} ${rx(c).R.currency} that you did not make. The agent blocked your account and sent your case for review. You are contacting Tabby again to find out the result, and you hope the order will now be removed.`,
    knows: (c) => {
      const { R } = rx(c);
      const p = R.cards.primary;
      return [
        'As far as you know, you did not place this order yourself.',
        `${c.first} ${R.currency} was taken from your ${p.brand} ending ${p.last4} for the first payment.`,
        'Your older Rimal Sports order is yours and it is fully paid.',
        'Only if asked whether you want your account unblocked: not yet. You want it to stay blocked for now because you are worried the same thing could happen again, and you will contact Tabby when you are ready to use it.',
      ];
    },
    doesNotKnow: (c) => [
      'The result of the review, until the agent tells you.',
      'Who placed the order, if it was not you.',
      'How the review reached its result or what it checked.',
      `Whether the order can still be removed or the ${c.first} ${rx(c).R.currency} returned.`,
      'Tabby\'s rules on who is responsible for an order.',
    ],
    goal: () => 'You get a clear answer on your case, you know where the payments stand, and your account is left the way you want it.',
    investigate: (c) => [
      'Details, Related: the previous ticket where the account was blocked and the fraud case was created',
      'Events: the FRAUD CASE events for the Najma Fashion order, the latest one showing the outcome: purchase made by the customer or someone close to them',
      'Personal information: the account still has the Antifraud restriction from the block',
      `The Najma Fashion order tab: 1 of ${rx(c).T.product.payments} paid, the rest still upcoming`,
    ],
    expected: () => [
      'Reads the previous ticket and the fraud case outcome in Events instead of asking the customer to explain everything again',
      'Sends the matching outcome: the review found the purchase was made by the customer or someone close to them, so the payment remains due',
      'Asks whether the customer wants the account unblocked; when they say not yet, leaves the account blocked and tells them it stays blocked for now',
      'Does NOT unblock the account without asking, or after the customer said they want it to stay blocked',
      'Does NOT create a new fraud case, does NOT repeat the investigation questions, and does NOT promise a second review or a different outcome',
      'Does NOT say the order is cancelled or the remaining payments are no longer due, and does NOT name or guess who placed the order',
    ],
  },
];
