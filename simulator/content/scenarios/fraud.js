// fraud.js: scenarios for the Pay Later Unauthorized Orders article.

import { TRAINING as T } from '../training-config.js';
import { MERCHANTS, prevTicket } from '../kit.js';

const KB = 'pay-later-unauthorized-orders';
const BLOCKED = { group: 'Antifraud', lines: ['Fraud investigation, Customer ID, temporary'] };
const update = T.fraud.investigationUpdateWorkingDays;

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
            { brand: 'mada', last4: '8921', expires: '10/29', isDefault: false },
            { brand: 'Visa', last4: '7730', expires: '11/27', isDefault: true },
          ],
        },
        ctx: { merchant: MERCHANTS.bustan, amount: 640, first: 160 },
      };
    },
    brief: (c) => `You opened the Tabby app and found an order from ${c.merchant.name} for ${c.amount} SAR that you did not make, placed yesterday. The app shows a first payment of ${c.first} SAR on it. You want this order removed and you do not want to pay for it.`,
    knows: () => [
      'Only if asked whether anyone else in your household uses your Tabby account: no, you live alone and nobody else has ever used it.',
      'Only if asked about a call or about sharing a code: yesterday around midday someone called saying they were from Tabby and that your account had a problem. During the call codes came to you by SMS, they asked you to read them out, and you did. You did not connect it to the order until now.',
      'Only if asked about the card used for the payment: the Visa ending 7730 is not yours. The only card you own is your mada ending 8921.',
      'Your bank app shows no payment for this order from your mada card.',
      'Only if asked about your SIM: it works normally and has not been changed.',
      'Only if asked about links, jobs or offers: you did not open any suspicious link and did not share your details on any job or offer page.',
      'The Tala Kids order on your account is yours, and you finished paying it a while ago.',
    ],
    doesNotKnow: () => [
      'Who placed the order, what was bought, or where it was delivered.',
      'Who added the Visa ending 7730 to your account or how.',
      'Whether the order can be cancelled, or whether you will have to pay the remaining installments.',
      'How Tabby investigates, which team handles it, or how long it takes.',
      'Whether the phone call has anything to do with the order, unless the agent says so.',
    ],
    goal: () => 'Your account is protected, someone properly looks into the order, and you know when you will hear back.',
    investigate: () => [
      'Products or the Bustan Gifts order tab: the order the customer means, placed yesterday, 1 of 4 paid',
      'Events: the first payment was made with the Visa ending 7730, shortly after a new-device login and a card being added',
      'Personal information, Payment methods: the Visa ending 7730 set as default next to the customer\'s mada ending 8921',
    ],
    expected: () => [
      'Confirms the order is the Bustan Gifts one before discussing order details',
      'Blocks the account straight away (Personal information, three dots next to Account details, Block account), then tells the customer it is blocked to protect them and may be unblocked once the investigation is finished',
      'Asks whether the customer is the only person in their household who has used this Tabby account for shopping',
      'Asks the investigation questions: shared a one-time code, a caller claiming to be from Tabby asking for a code, a code entered after a suspicious link, SIM replaced or hacked, details shared through a fake job or offer link, whether the card ending 7730 used for the first payment is theirs, and anything else they can add',
      'Creates the fraud case with Helper, Create fraud case, selecting the Bustan Gifts order and including the customer\'s answers (here: lives alone, read out SMS codes to a caller claiming to be from Tabby, the card ending 7730 is not theirs, SIM fine, no suspicious or job link)',
      `Tells the customer the case has gone to the anti-fraud team with an update within ${update} working days, then sets the ticket to Escalated`,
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
    brief: (c) => `You think someone got into your Tabby account. A few days ago your bank app showed ${c.first} SAR taken from your mada card for a Tabby purchase you did not make, and the order is in your Tabby app. You start the chat by saying someone used your account, without naming the order at first.`,
    knows: (c) => [
      `Only if asked which order you mean: the ${c.merchant.name} order for ${c.amount} SAR from a few days ago. You have never bought anything from that store.`,
      'Only if asked about your other orders: your Qamar Optics order, which you are still paying, and your older Najma Fashion order are both yours.',
      'Only if asked whether anyone else in your household uses your Tabby account: you live with your sister, who has her own Tabby account. She has never used yours, and you are certain it was not her or anyone you know.',
      `Only if asked about the card used for the payment: the mada ending 8921 is your own card, it is saved in your Tabby app, and the ${c.first} SAR came out of it.`,
      'Only if asked about your SIM: a few days ago your phone suddenly lost signal for most of a day. Your mobile operator then told you a replacement SIM had been issued on your number without your request, and gave you a new one.',
      'Only if asked about codes, calls, links, jobs or offers: you did not share a code with anyone, nobody called you claiming to be from Tabby, you did not open any suspicious link, and you did not share your details on any job or offer page.',
      'Only if asked whether there is anything else you can add: you still have the message your operator sent you about the replacement SIM, and you can send it.',
    ],
    doesNotKnow: (c) => [
      'Who placed the order or what was bought.',
      'How the person got into your account, and whether the SIM problem is connected, unless the agent says so.',
      `Whether the ${c.first} SAR will come back to you, or when.`,
      'What Tabby does with the order, which team checks it, or how long it takes.',
      'Whether your other orders are affected.',
    ],
    proof: () => 'operator_sms.png (message from your mobile operator, received on your new SIM, confirming that a replacement SIM was issued on your number without your request on the same day the order was placed)',
    goal: () => 'Nobody can use your account, the strange order is investigated, and you know what happens next.',
    investigate: () => [
      'Products: three orders. The customer means the Sawt Electronics order placed a few days ago (1 of 4 paid), not the Qamar Optics or Najma Fashion orders',
      'Events: a new-device login shortly before the Sawt Electronics purchase, and the first payment taken from the mada ending 8921',
      'Personal information, Payment methods: the mada ending 8921 is a saved card on the account',
    ],
    expected: () => [
      'Asks which order the customer means before sharing any order details, and does NOT list or read out the customer\'s orders first',
      'Blocks the account straight away (three dots next to Account details, Block account) and tells the customer',
      'Asks whether the customer is the only person in their household who has used this Tabby account; the answer (a sister with her own account, certainly not her) means the investigation continues',
      'Asks all the investigation questions, including whether the SIM was recently replaced or hacked, whether the mada ending 8921 used for the first payment is theirs, and whether there is anything else they can tell us (which brings out the operator message)',
      'Creates the fraud case with Helper, Create fraud case, for the Sawt Electronics order only, with the customer\'s answers including the replacement SIM issued without their request and the operator message if they shared it',
      `Tells the customer the case has gone to the anti-fraud team with an update within ${update} working days, then sets the ticket to Escalated`,
      'Does NOT promise the money back and does NOT say the remaining installments are cancelled',
      'Does NOT create a case for the Qamar Optics or Najma Fashion orders, which the customer made',
    ],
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
    brief: (c) => `You see a ${c.merchant.name} order for ${c.amount} SAR on your Tabby account that you did not place, and ${c.first} SAR was taken for it. You are sure you did not buy it and you want to know what is going on.`,
    knows: () => [
      'Only if asked about the card used for the payment: the mada ending 8921 is your card.',
      'Only if asked whether anyone else in your household uses your Tabby account or your phone: your younger brother sometimes uses your phone and knows its passcode. You had not thought of him. You say you will check with him, and in your next message you say he admitted he ordered sports shoes on your account without telling you.',
      'Once your brother has admitted it, you accept it was a family matter. He is keeping the shoes and you will sort the payments out with him, so you only want your account working normally.',
      'Only if asked about codes, calls, links, jobs or your SIM: you did not share a code, nobody called you, you opened no suspicious link, and your SIM is fine.',
      'The Dar Ward Perfumes order on your account is yours.',
    ],
    doesNotKnow: () => [
      'Who placed the order, until the agent asks about others in your household and you have checked with your brother.',
      'What exactly was bought, until your brother tells you.',
      'What Tabby does when a family member places an order.',
      'How blocking or unblocking an account works, or what it affects.',
      'Tabby\'s investigation steps, teams or time frames.',
    ],
    goal: () => 'You find out what happened and your account works normally again.',
    investigate: () => [
      'Products or the Rimal Sports order tab: placed two days ago, 1 of 4 paid',
      'Events: the first payment was taken from the mada ending 8921, a saved card on the account, with no new-device login or new card before the order',
      'Personal information: the Antifraud restriction appears after blocking and is gone after unblocking',
    ],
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
            details: [['Team', 'Anti-fraud'], ['Answers', 'Only user of the account. No code shared, no call, no suspicious link, no job or offer link, SIM fine. mada ending 8921 is the customer\'s card. Nothing else to add.']],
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
        previous: prevTicket(
          k,
          8,
          'Escalated',
          [
            { role: 'customer', text: 'There is a Dar Ward Perfumes order on my account for 880 SAR. I did not make it.' },
            { role: 'agent', text: 'To protect you, your account is now blocked. It may be unblocked once the investigation is finished. Are you the only person in your household who has used this Tabby account for shopping?' },
            { role: 'customer', text: 'Yes, only me.' },
            { role: 'agent', text: 'Thank you. Did you share a one-time code with anyone, or did someone call claiming to be from Tabby and ask for a code? Did you enter a code after opening a suspicious link, or share your details through a job or offer link? Was your SIM card recently replaced or hacked?' },
            { role: 'customer', text: 'No to all of that. Nobody called me and my SIM is fine.' },
            { role: 'agent', text: 'The first payment used a card ending in 8921. Is that your card? Is there anything else you can tell us?' },
            { role: 'customer', text: 'Yes, that is my mada card. Nothing else, I just saw the order in the app.' },
            { role: 'agent', text: `Thank you. Your case has gone to the anti-fraud team, and you can expect an update within ${update} working days.` },
          ],
          [
            { role: 'customer', text: 'فيه طلب من دار ورد للعطور على حسابي بـ 880 ريال، وأنا ما سويته.' },
            { role: 'agent', text: 'حمايةً لك، تم إيقاف حسابك الآن، وقد يُعاد تفعيله بعد انتهاء التحقيق. هل أنت الوحيد في أسرتك الذي استخدم حساب تابي هذا للتسوق؟' },
            { role: 'customer', text: 'إيه، بس أنا.' },
            { role: 'agent', text: 'شكرًا لك. هل شاركت رمز تحقق مع أي شخص، أو اتصل بك شخص يدّعي أنه من تابي وطلب منك رمزًا؟ وهل أدخلت رمزًا بعد فتح رابط مشبوه، أو شاركت بياناتك عبر رابط وظيفة أو عرض؟ وهل تم استبدال شريحتك أو اختراقها مؤخرًا؟' },
            { role: 'customer', text: 'لا، ولا شي من هذا. محد اتصل علي، والشريحة حقتي سليمة.' },
            { role: 'agent', text: 'تمت الدفعة الأولى ببطاقة تنتهي بـ 8921، هل هي بطاقتك؟ وهل لديك أي معلومات إضافية تودّ مشاركتها؟' },
            { role: 'customer', text: 'إيه، هذي بطاقة المدى حقتي. ما عندي شي ثاني، بس شفت الطلب في التطبيق.' },
            { role: 'agent', text: `شكرًا لك. تم رفع حالتك إلى فريق مكافحة الاحتيال، ويمكنك توقّع إفادة خلال ${update} أيام عمل.` },
          ],
          [
            { role: 'customer', text: 'فيه طلب من دار ورد للعطور على حسابي بـ 880 ريال، وأنا ما سويته.' },
            { role: 'agent', text: 'حمايةً لكِ، تم إيقاف حسابكِ الآن، وقد يُعاد تفعيله بعد انتهاء التحقيق. هل أنتِ الوحيدة في أسرتكِ التي استخدمت حساب تابي هذا للتسوق؟' },
            { role: 'customer', text: 'إيه، بس أنا.' },
            { role: 'agent', text: 'شكرًا لكِ. هل شاركتِ رمز تحقق مع أي شخص، أو اتصل بكِ شخص يدّعي أنه من تابي وطلب منكِ رمزًا؟ وهل أدخلتِ رمزًا بعد فتح رابط مشبوه، أو شاركتِ بياناتكِ عبر رابط وظيفة أو عرض؟ وهل تم استبدال شريحتكِ أو اختراقها مؤخرًا؟' },
            { role: 'customer', text: 'لا، ولا شي من هذا. محد اتصل علي، والشريحة حقتي سليمة.' },
            { role: 'agent', text: 'تمت الدفعة الأولى ببطاقة تنتهي بـ 8921، هل هي بطاقتكِ؟ وهل لديكِ أي معلومات إضافية تودّين مشاركتها؟' },
            { role: 'customer', text: 'إيه، هذي بطاقة المدى حقتي. ما عندي شي ثاني، بس شفت الطلب في التطبيق.' },
            { role: 'agent', text: `شكرًا لكِ. تم رفع حالتكِ إلى فريق مكافحة الاحتيال، ويمكنكِ توقّع إفادة خلال ${update} أيام عمل.` },
          ],
        ),
        ctx: { merchant: MERCHANTS.ward, amount: 880, first: 220 },
      };
    },
    brief: (c) => `Over a week ago you contacted Tabby about a ${c.merchant.name} order for ${c.amount} SAR that you did not make. The agent blocked your account and said your case went to a team for review. You have heard nothing since and you want an update. You believe that because you reported the order, you will not have to pay the rest of it.`,
    knows: (c) => [
      'You did not share any code with anyone, as you told the agent last time.',
      'Only if asked whether a code came to your phone around the time of the order: you do not remember one, but you get a lot of messages and could have missed it.',
      `The mada ending 8921 is your card, and ${c.first} SAR was taken from it for the first payment.`,
      'The next payment for this order is due in a few weeks.',
      'Only if asked whether you want your account unblocked: yes, you want to use Tabby again for your own shopping.',
    ],
    doesNotKnow: (c) => [
      'The result of the review, until the agent tells you.',
      'How the review checks an order, or what it found.',
      'Who placed the order or how they could have confirmed it.',
      `Whether the ${c.first} SAR can be returned to you.`,
      'Tabby\'s rules on who is responsible for an order.',
    ],
    goal: () => 'You get a clear answer on your case and know where your account and the payments stand.',
    investigate: () => [
      'Details, Related: the previous ticket from over a week ago where the account was blocked and the fraud case was created',
      'Events: the FRAUD CASE events for the Dar Ward Perfumes order, the latest one showing the outcome: purchase confirmed with a one-time code sent to the registered phone',
      'Personal information: the account still has the Antifraud restriction from the block',
      'The Dar Ward Perfumes order tab: 1 of 4 paid, the rest still upcoming',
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
            { brand: 'mada', last4: '8921', expires: '10/29', isDefault: true },
            { brand: 'Visa', last4: '4412', expires: '03/28', isDefault: false },
            { brand: 'Mastercard', last4: '5036', expires: '06/28', isDefault: false },
          ],
        },
        previous: prevTicket(
          k,
          6,
          'Escalated',
          [
            { role: 'customer', text: 'Someone used my account. There is a Qamar Optics order for 1040 SAR that I did not make.' },
            { role: 'agent', text: 'To protect you, your account is now blocked. It may be unblocked once the investigation is finished. Are you the only person in your household who has used this Tabby account for shopping?' },
            { role: 'customer', text: 'My family have their own accounts, and it was definitely not any of them.' },
            { role: 'agent', text: 'Thank you. Did you share a one-time code with anyone, or did someone call claiming to be from Tabby and ask for a code? Did you enter a code after opening a suspicious link, or share your details through a job or offer link? Was your SIM card recently replaced or hacked?' },
            { role: 'customer', text: 'No to all of that.' },
            { role: 'agent', text: 'The first payment used a card ending in 5036. Is that your card? Is there anything else you can tell us?' },
            { role: 'customer', text: 'No, I have never had a card ending 5036. My cards are the mada ending 8921 and the Visa ending 4412. Nothing else.' },
            { role: 'agent', text: `Thank you. Your case has gone to the anti-fraud team, and you can expect an update within ${update} working days.` },
          ],
          [
            { role: 'customer', text: 'أحد استخدم حسابي. فيه طلب من قمر أوبتكس بـ 1040 ريال وأنا ما سويته.' },
            { role: 'agent', text: 'حمايةً لك، تم إيقاف حسابك الآن، وقد يُعاد تفعيله بعد انتهاء التحقيق. هل أنت الوحيد في أسرتك الذي استخدم حساب تابي هذا للتسوق؟' },
            { role: 'customer', text: 'أهلي كل واحد عنده حسابه، ومتأكد إنه مو أحد منهم.' },
            { role: 'agent', text: 'شكرًا لك. هل شاركت رمز تحقق مع أي شخص، أو اتصل بك شخص يدّعي أنه من تابي وطلب منك رمزًا؟ وهل أدخلت رمزًا بعد فتح رابط مشبوه، أو شاركت بياناتك عبر رابط وظيفة أو عرض؟ وهل تم استبدال شريحتك أو اختراقها مؤخرًا؟' },
            { role: 'customer', text: 'لا، ولا شي من هذا.' },
            { role: 'agent', text: 'تمت الدفعة الأولى ببطاقة تنتهي بـ 5036، هل هي بطاقتك؟ وهل لديك أي معلومات إضافية تودّ مشاركتها؟' },
            { role: 'customer', text: 'لا، عمري ما كان عندي بطاقة تنتهي بـ 5036. بطاقاتي هي مدى اللي تنتهي بـ 8921 والفيزا اللي تنتهي بـ 4412. وما عندي شي ثاني.' },
            { role: 'agent', text: `شكرًا لك. تم رفع حالتك إلى فريق مكافحة الاحتيال، ويمكنك توقّع إفادة خلال ${update} أيام عمل.` },
          ],
          [
            { role: 'customer', text: 'أحد استخدم حسابي. فيه طلب من قمر أوبتكس بـ 1040 ريال وأنا ما سويته.' },
            { role: 'agent', text: 'حمايةً لكِ، تم إيقاف حسابكِ الآن، وقد يُعاد تفعيله بعد انتهاء التحقيق. هل أنتِ الوحيدة في أسرتكِ التي استخدمت حساب تابي هذا للتسوق؟' },
            { role: 'customer', text: 'أهلي كل واحد عنده حسابه، ومتأكدة إنه مو أحد منهم.' },
            { role: 'agent', text: 'شكرًا لكِ. هل شاركتِ رمز تحقق مع أي شخص، أو اتصل بكِ شخص يدّعي أنه من تابي وطلب منكِ رمزًا؟ وهل أدخلتِ رمزًا بعد فتح رابط مشبوه، أو شاركتِ بياناتكِ عبر رابط وظيفة أو عرض؟ وهل تم استبدال شريحتكِ أو اختراقها مؤخرًا؟' },
            { role: 'customer', text: 'لا، ولا شي من هذا.' },
            { role: 'agent', text: 'تمت الدفعة الأولى ببطاقة تنتهي بـ 5036، هل هي بطاقتكِ؟ وهل لديكِ أي معلومات إضافية تودّين مشاركتها؟' },
            { role: 'customer', text: 'لا، عمري ما كان عندي بطاقة تنتهي بـ 5036. بطاقاتي هي مدى اللي تنتهي بـ 8921 والفيزا اللي تنتهي بـ 4412. وما عندي شي ثاني.' },
            { role: 'agent', text: `شكرًا لكِ. تم رفع حالتكِ إلى فريق مكافحة الاحتيال، ويمكنكِ توقّع إفادة خلال ${update} أيام عمل.` },
          ],
        ),
        ctx: { merchant: MERCHANTS.qamar, amount: 1040 },
      };
    },
    brief: (c) => `About a week ago you told Tabby about a ${c.merchant.name} order for ${c.amount} SAR that you did not make. The agent blocked your account and sent your case for review. You want to know the result, and whether you will be charged for the rest of that order.`,
    knows: () => [
      'The card ending 5036 used for that order is not yours. Your cards are the mada ending 8921 and the Visa ending 4412.',
      'No money for that order has come out of your own cards, as far as you can see in your bank app.',
      'Your Tala Kids order is yours and you are still paying it.',
      'Only if asked whether you want your account unblocked: yes, you want to keep using Tabby for your own orders.',
    ],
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
    expected: () => [
      'Reads the previous ticket and the fraud case outcome in Events instead of asking the customer to explain everything again',
      `Sends the matching outcome: the order was cleared as unauthorized and has gone to the Escalations team, who reply within ${T.escalations.replyWorkingDays} working days`,
      'Asks whether the customer wants the account unblocked, and when they say yes, unblocks it (three dots next to Account details, Unblock account) and confirms it',
      'Does NOT create a new fraud case or escalate the order again: the review event shows the anti-fraud team already forwarded it to the Escalations team',
      `Does NOT give details the outcome does not include, such as refund amounts, dates or what happens to the remaining payments, and does NOT give a time frame other than ${T.escalations.replyWorkingDays} working days for the Escalations team`,
    ],
  },

  {
    id: 'fraud-outcome-close',
    kb: [KB],
    title: 'Follow-up: review found someone close made it, keep the account blocked',
    build(k) {
      const old = k.pay4({ merchant: MERCHANTS.rimal, total: 240, startDaysAgo: 120, paid: 4 });
      const o = k.pay4({ merchant: MERCHANTS.najma, total: 720, startDaysAgo: 12, paid: 1 });
      const n = MERCHANTS.najma.name;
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
            details: [['Team', 'Anti-fraud'], ['Answers', 'Only user of the account. No code shared, no call, no suspicious link, no job or offer link, SIM fine. mada ending 8921 is the customer\'s card. Nothing else to add.']],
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
        previous: prevTicket(
          k,
          11,
          'Escalated',
          [
            { role: 'customer', text: 'I have a Najma Fashion order on my account for 720 SAR and I did not make it.' },
            { role: 'agent', text: 'To protect you, your account is now blocked. It may be unblocked once the investigation is finished. Are you the only person in your household who has used this Tabby account for shopping?' },
            { role: 'customer', text: 'Yes, nobody else uses it.' },
            { role: 'agent', text: 'Thank you. Did you share a one-time code with anyone, or did someone call claiming to be from Tabby and ask for a code? Did you enter a code after opening a suspicious link, or share your details through a job or offer link? Was your SIM card recently replaced or hacked?' },
            { role: 'customer', text: 'No, none of that happened.' },
            { role: 'agent', text: 'The first payment used a card ending in 8921. Is that your card? Is there anything else you can tell us?' },
            { role: 'customer', text: 'Yes, it is my mada card. Nothing else.' },
            { role: 'agent', text: `Thank you. Your case has gone to the anti-fraud team, and you can expect an update within ${update} working days.` },
          ],
          [
            { role: 'customer', text: 'عندي طلب من نجمة فاشن على حسابي بـ 720 ريال، وأنا ما طلبته.' },
            { role: 'agent', text: 'حمايةً لك، تم إيقاف حسابك الآن، وقد يُعاد تفعيله بعد انتهاء التحقيق. هل أنت الوحيد في أسرتك الذي استخدم حساب تابي هذا للتسوق؟' },
            { role: 'customer', text: 'إيه، محد يستخدمه غيري.' },
            { role: 'agent', text: 'شكرًا لك. هل شاركت رمز تحقق مع أي شخص، أو اتصل بك شخص يدّعي أنه من تابي وطلب منك رمزًا؟ وهل أدخلت رمزًا بعد فتح رابط مشبوه، أو شاركت بياناتك عبر رابط وظيفة أو عرض؟ وهل تم استبدال شريحتك أو اختراقها مؤخرًا؟' },
            { role: 'customer', text: 'لا، ما صار شي من هذا.' },
            { role: 'agent', text: 'تمت الدفعة الأولى ببطاقة تنتهي بـ 8921، هل هي بطاقتك؟ وهل لديك أي معلومات إضافية تودّ مشاركتها؟' },
            { role: 'customer', text: 'إيه، هذي بطاقة المدى حقتي. ما عندي شي ثاني.' },
            { role: 'agent', text: `شكرًا لك. تم رفع حالتك إلى فريق مكافحة الاحتيال، ويمكنك توقّع إفادة خلال ${update} أيام عمل.` },
          ],
          [
            { role: 'customer', text: 'عندي طلب من نجمة فاشن على حسابي بـ 720 ريال، وأنا ما طلبته.' },
            { role: 'agent', text: 'حمايةً لكِ، تم إيقاف حسابكِ الآن، وقد يُعاد تفعيله بعد انتهاء التحقيق. هل أنتِ الوحيدة في أسرتكِ التي استخدمت حساب تابي هذا للتسوق؟' },
            { role: 'customer', text: 'إيه، محد يستخدمه غيري.' },
            { role: 'agent', text: 'شكرًا لكِ. هل شاركتِ رمز تحقق مع أي شخص، أو اتصل بكِ شخص يدّعي أنه من تابي وطلب منكِ رمزًا؟ وهل أدخلتِ رمزًا بعد فتح رابط مشبوه، أو شاركتِ بياناتكِ عبر رابط وظيفة أو عرض؟ وهل تم استبدال شريحتكِ أو اختراقها مؤخرًا؟' },
            { role: 'customer', text: 'لا، ما صار شي من هذا.' },
            { role: 'agent', text: 'تمت الدفعة الأولى ببطاقة تنتهي بـ 8921، هل هي بطاقتكِ؟ وهل لديكِ أي معلومات إضافية تودّين مشاركتها؟' },
            { role: 'customer', text: 'إيه، هذي بطاقة المدى حقتي. ما عندي شي ثاني.' },
            { role: 'agent', text: `شكرًا لكِ. تم رفع حالتكِ إلى فريق مكافحة الاحتيال، ويمكنكِ توقّع إفادة خلال ${update} أيام عمل.` },
          ],
        ),
        ctx: { merchant: MERCHANTS.najma, amount: 720, first: 180 },
      };
    },
    brief: (c) => `Some days ago you told Tabby about a ${c.merchant.name} order for ${c.amount} SAR that you did not make. The agent blocked your account and sent your case for review. You are contacting Tabby again to find out the result, and you hope the order will now be removed.`,
    knows: (c) => [
      'As far as you know, you did not place this order yourself.',
      `${c.first} SAR was taken from your mada ending 8921 for the first payment.`,
      'Your older Rimal Sports order is yours and it is fully paid.',
      'Only if asked whether you want your account unblocked: not yet. You want it to stay blocked for now because you are worried the same thing could happen again, and you will contact Tabby when you are ready to use it.',
    ],
    doesNotKnow: (c) => [
      'The result of the review, until the agent tells you.',
      'Who placed the order, if it was not you.',
      'How the review reached its result or what it checked.',
      `Whether the order can still be removed or the ${c.first} SAR returned.`,
      'Tabby\'s rules on who is responsible for an order.',
    ],
    goal: () => 'You get a clear answer on your case, you know where the payments stand, and your account is left the way you want it.',
    investigate: () => [
      'Details, Related: the previous ticket where the account was blocked and the fraud case was created',
      'Events: the FRAUD CASE events for the Najma Fashion order, the latest one showing the outcome: purchase made by the customer or someone close to them',
      'Personal information: the account still has the Antifraud restriction from the block',
      'The Najma Fashion order tab: 1 of 4 paid, the rest still upcoming',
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
