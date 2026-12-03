// articles.js: the training knowledge base.
//
// These guides are written fresh in the training team's own words. They follow the layout and
// navigation of the real knowledge hub and cover its procedures, condensed and sanitized for
// external new hires: Pay Later only, fictional numbers from training-config.js, fictional
// merchants, no internal tool names, no bank details, no staff names.
//
// Each region has its own version (content/regions.js): SA is Saudi Arabia, GENERAL is the United
// Arab Emirates. Both have the same articles, slugs, categories and related lists and the same
// procedures; only the market facts differ. articlesFor(region) builds a region's articles from
// trainingFor(region) and the region profile, so no market is fixed here. All fees, day counts and
// time frames are fictional training values.

import { trainingFor } from './training-config.js';
import { REGIONS, normRegion } from './regions.js';

const h = (text) => ({ t: 'h', text });
const h3 = (text) => ({ t: 'h3', text });
const p = (text) => ({ t: 'p', text });
const ul = (...items) => ({ t: 'ul', items });
const ol = (...items) => ({ t: 'ol', items });
const table = (head, rows) => ({ t: 'table', head, rows });
const warn = (text) => ({ t: 'note', tone: 'warn', text });
const info = (text) => ({ t: 'note', tone: 'info', text });
const acc = (title, ...blocks) => ({ t: 'acc', title, blocks });
const say = (lang, title, text) => ({ t: 'say', lang, title, text });
// Blocks or list items that only some regions have. Spread the result: ...only(cond, a, b).
const only = (cond, ...xs) => (cond ? xs : []);

// The CRM waiting timer turns orange and then red at these minutes. See TicketTimer in src/pages/Crm.jsx.
const TIMER_ORANGE = 2;
const TIMER_RED = 4;

// The same categories in every region.
const CATEGORY_LIST = [
  { slug: 'getting-started', title: 'Getting Started', crumbs: ['Training'] },
  { slug: 'buy-now-pay-later', title: 'Installments', crumbs: ['B2C', 'Products'] },
  { slug: 'rejections', title: 'Rejections', crumbs: ['B2C', 'Products', 'Installments'] },
  { slug: 'repayment-management', title: 'Repayment Management', crumbs: ['B2C', 'Products', 'Installments'] },
  { slug: 'order-management', title: 'Order Management', crumbs: ['B2C', 'Products', 'Installments'] },
  { slug: 'fraud', title: 'Fraud', crumbs: ['B2C', 'Processes'] },
];

// The articles of one region. R: the region profile. T: the region's training values.
function build(region) {
  const R = REGIONS[region];
  const T = trainingFor(region);
  const SA = region === 'SA';
  const cur = R.currency;
  // The country as it reads inside a sentence.
  const inCountry = R.code === 'AE' ? `the ${R.country}` : R.country;
  // Rules that only exist in some markets. null in the training values means "no such rule".
  const hasFee = T.product.serviceFeePct > 0;
  const overdueExtension = T.extension.overdueMaxDays !== null;
  const madaRule = T.refunds.madaCardLimitDays !== null;
  const idRenewWait = T.rejections.idRenewRetryDays !== null;

  const cardSla = `${T.refunds.cardMinWorkingDays}-${T.refunds.cardMaxWorkingDays} working days`;
  const feeRows = T.extension.feeTable.map((r) => [
    r.to ? `${r.from}-${r.to}` : `${r.from}+`,
    ...r.fees.map((f) => `${f}`),
  ]);

  // Values the CRM guide quotes, from the config and the CRM itself.
  const MAX_AT_ONCE = T.assignment.maxAtOnce;
  const FOLLOW_UP_MIN = Math.round(T.automation.followUpAfterSec / 60);

  const CATEGORIES = CATEGORY_LIST.map((c) => ({ ...c, crumbs: [...c.crumbs] }));

  const ARTICLES = [
    {
      slug: 'how-to-use-the-crm',
      category: 'getting-started',
      title: 'How to Use the CRM',
      description: 'How the assessment runs, and where everything is in the CRM: tickets, statuses, the conversation, the customer tabs, Events, Helper and the Knowledge Hub, and a simple order for handling a case.',
      related: ['installments-product-overview', 'payment-management', 'bnpl-refunds'],
      blocks: [
        {
          t: 'usewhen',
          title: 'Use this when:',
          items: ['You are new to the CRM.', 'You cannot find where to check something.', 'You are not sure how to finish a ticket.'],
        },
        h('How the assessment runs'),
        ul(
          'Before the assessment starts, you can explore the CRM and the Knowledge Hub. The first CRM tour runs on a sample customer, and after it one practice customer arrives so you can try the CRM. Nothing is timed or scored then.',
          'The assessment starts only when you press **Start the assessment**. Then customers arrive on their own, one at a time unless the assessment says otherwise. If there is a time limit, a timer at the top shows the time left.',
          'When the time runs out, your open tickets are submitted as they are, and no new customers arrive.',
        ),
        h3('What a complete answer looks like'),
        ul(
          'Check the account before you answer.',
          'Give the correct rule, fee or time frame from the Knowledge Hub.',
          'Run or offer the right procedure.',
          'Tell the customer the next step.',
          'Set the right status.',
        ),
        h('How tickets reach you'),
        p(`You do not pick tickets. New customers keep arriving and are assigned to you automatically, a few minutes apart, up to **${MAX_AT_ONCE} at once** if the assessment allows more than one. When you finish a ticket, the next customer can arrive soon after.`),
        ul(
          'Each tab at the top is one customer. A red dot means a message you have not read yet.',
          'The bell shows how many tabs have unread messages. Click it to jump to the next one.',
          'Each ticket has its own link, so you can always come back to it.',
        ),
        h('The ticket bar'),
        table(
          ['Control', 'What it does'],
          [
            ['Ticket type', 'Open session chat, or Email ticket.'],
            ['Status', 'The current stage of the ticket. Use the arrow next to it to change it.'],
            ['Waiting timer', `Shows only while the customer waits for your reply, counting from their first unanswered message. It turns orange after ${TIMER_ORANGE} minutes and red after ${TIMER_RED}, and disappears when you reply.`],
          ],
        ),
        h('Ticket statuses'),
        table(
          ['Status', 'When to use it'],
          [
            ['Opened', 'You are working on the ticket.'],
            ['Pending', 'You are waiting for the customer, for example for a document. The ticket stays with you.'],
            ['Hold', 'You are waiting on something internal. The ticket stays with you.'],
            ['Escalated', 'You escalated the case to another team through Helper. This finishes the ticket.'],
            ['Resolved', 'The customer has a complete answer. This finishes the ticket.'],
            ['Closed', 'Nothing more is needed. This finishes the ticket.'],
          ],
        ),
        warn('Resolved, Closed and Escalated finish the ticket and close the conversation. Finish only when the customer is fully handled.'),
        h('The conversation'),
        ul(
          '**Chat** sends a message the customer sees. **Note** adds an internal note, in yellow, that the customer never sees.',
          'Email customers do not write back here, so answer everything in one complete email.',
          'Grey lines are system events. Hide them with the filter button.',
        ),
        info(`When a chat is assigned to you, the CRM greets the customer in your name. If you have not written within ${FOLLOW_UP_MIN} minutes, it sends one message saying you are still working on the request. These messages do not answer the customer, so reply yourself as soon as you can.`),
        h3('Handovers'),
        p('If a customer comes back after another agent resolved their ticket, it can open with you as a handover. The earlier conversation, the internal notes and a short summary are at the top. Read them first, and do not ask the customer again for what they already gave.'),
        h('Investigate before you answer'),
        table(
          ['Tab', 'What you find there'],
          [
            ['Details', 'The customer\'s previous tickets. Click one to read the earlier conversation.'],
            ['Products', 'Every order with its plan and status, and the Cashback wallet. Click an order to open it in its own tab, with installments, receipt and merchant details.'],
            ['Events', 'Everything that happened on the account, newest first: payments, refunds, rejections, extensions, disputes and messages. Filter by category or date, or search. Click an event for its details.'],
            ['Personal information', 'Profile, ID, saved cards, overdue amounts, and any restrictions on the account, such as a block. Block or unblock the account with the three dots next to Account details.'],
          ],
        ),
        p('Check the account before you give a reason, an amount or a date. What the customer says is where you start, not the answer.'),
        h('Helper'),
        p('The Helper button opens the procedures: extend a due date, create a payment link, create a virtual IBAN, top up the wallet, create a fraud case, escalate to the Disputes or Escalations team, and report a technical issue. Blocking or unblocking an account is in Personal information, three dots next to Account details. Every procedure is recorded on the ticket.'),
        h('Knowledge Hub'),
        ul(
          'Search by keyword, or browse by topic. Every article is in English and Arabic.',
          '**Ask the Knowledge Hub** appears only when your assessment allows it. It answers a question in plain words from the articles, with links to them. It cannot see the customer\'s account, so you still check the CRM and choose the resolution yourself.',
        ),
        h('A simple order for every case'),
        ol(
          'Read the customer\'s message. On a handover, read the earlier conversation and notes too.',
          'Greet the customer and show you understood the issue.',
          'Investigate in the tabs: Products, Events and Personal information.',
          'Check the article for the rule, fee or time frame.',
          'Give a clear answer or run the procedure, and set expectations.',
          'Add an internal note if the next agent will need context.',
          'Set the right status.',
        ),
      ],
    },

    {
      slug: 'installments-product-overview',
      category: 'buy-now-pay-later',
      title: 'Installments - Product Overview',
      description:
        'What Pay Later is, what it costs, who can use it, and how a customer checks out online, in store or with a merchant payment link.',
      related: ['bnpl-rejections', 'payment-management', 'bnpl-refunds'],
      blocks: [
        {
          t: 'usewhen',
          title: 'Use this when a customer asks:',
          items: ['"How does paying with Tabby work?"', '"Are there any fees?"', '"Can I use it?"', '"How do I pay in a store?"'],
        },
        h('What is Pay Later?'),
        p(
          `Pay Later lets a customer in ${inCountry} split a purchase into **${T.product.payments} equal payments** (${T.product.planName}), online or in store. The first payment is taken at checkout and the rest follow monthly. Installment services in ${inCountry} are regulated by ${R.regulator}.`,
        ),
        h('Quick facts'),
        table(
          ['Key feature', 'Limit', 'Service fee'],
          [[
            `${T.product.planName}, online and in store`,
            'Set per purchase by an automated review',
            hasFee
              ? `${T.product.serviceFeePct}% of the order, capped at ${T.product.serviceFeeCap} ${cur}, plus ${T.product.vatPct}% VAT on the fee. Charged with the first payment at checkout`
              : `None. ${T.product.planName} has no service fee and no interest, so the customer pays only the order amount`,
          ]],
        ),
        h('Outstanding balance limit'),
        p(
          `Regulation caps the total a customer can owe across all open installments at **${T.product.outstandingLimit} ${cur}**. It is not a monthly allowance: paying down open installments frees up room for new purchases.`,
        ),
        p(
          SA
            ? `Example: a customer owes ${T.product.outstandingLimit - 1000} ${cur} and wants to spend 2,500 ${cur}. Only 1,000 ${cur} of room is left, so they need to pay off at least 1,500 ${cur} first.`
            : `Example: a customer owes ${T.product.outstandingLimit - 1000} ${cur} and wants to spend 2,500 ${cur}. Only 1,000 ${cur} of room is left, so they need to pay off at least 1,500 ${cur} first, or accept a higher first payment if the checkout offers one.`,
        ),
        warn(
          'Mention this limit only when a purchase was rejected because the outstanding balance reached it. Do not use it to answer general questions about how much a customer can spend.',
        ),
        h('Payment plan'),
        p(
          `This training covers one plan: **${T.product.planName}**. An automated review can sometimes change the terms of the first payment. See "Down payment increase and Pay in Full" in BNPL Rejections.`,
        ),
        h('Who can use it?'),
        table(
          ['Requirement', R.country],
          [
            ['Age', `${T.product.minAge} or older`],
            ['Phone', SA ? 'Saudi number linked to the customer\'s ID' : `${R.phoneLabel} linked to the customer's ID`],
            ['ID', `Valid ${R.idName}`],
            ['Payment card', R.acceptedCards.replace(' and ', ', ')],
          ],
        ),
        h('How it works'),
        acc(
          'Online checkout',
          ol(
            'The customer picks Tabby at the merchant checkout and is sent to the Tabby checkout page.',
            'They enter their phone number, plus an email if the merchant did not pass one, then confirm a one-time code and accept the consents.',
            SA ? `First-time customers add their ID details and verify them through ${R.idVerify}.` : `First-time customers add their ${R.idName} details and verify them in the app.`,
            'They enter income details once for an affordability check. They can update these later in Profile, Personal details.',
            'They pick a saved card or add a new one.',
            'They confirm the first payment and get a confirmation by SMS, email and push notification.',
          ),
        ),
        acc(
          'In store (QR code)',
          ol(
            'The customer scans the Tabby QR code displayed in the store.',
            'They sign in or register. ID verification runs if it has not been done before.',
            'They receive an approved limit, a personal QR code and a PIN.',
            'The cashier scans the personal QR code and confirms the amount.',
            'The customer picks a card and pays the first installment.',
          ),
        ),
        acc(
          'Merchant payment link',
          ol(
            'The customer asks the merchant to pay with Tabby and gives their registered phone number.',
            'The merchant creates a personal link and sends it by SMS or email.',
            'The customer opens the link, confirms the store and plan, enters the one-time code and adds or picks a card.',
          ),
          p(`A merchant link works **once** and expires after **${T.product.merchantLinkValidityHours} hours**.`),
        ),
      ],
    },

    {
      slug: 'bnpl-rejections',
      category: 'rejections',
      title: 'BNPL Rejections',
      description: 'Why a Pay Later purchase gets rejected, how to tell actionable from non-actionable rejections, and what to advise for each.',
      related: ['installments-product-overview', 'extend-due-dates', 'payment-management'],
      blocks: [
        {
          t: 'usewhen',
          title: 'Use this when a customer says:',
          items: ['They could not complete a Pay Later purchase', 'Tabby did not show up at checkout', 'They saw a rejection message at checkout', 'They were asked to link a bank account at checkout'],
        },
        h('Pre-checks'),
        h3('Step 1: Review the Events tab'),
        ul(
          'Set the Any / Failed filter to **Failed**.',
          'Open the most recent rejection and note the message and any retry time shown.',
          'No rejection there? Ask the customer for a screenshot of what they saw.',
          'Check for a **Has restrictions** label on Personal information, and whether it is temporary or permanent.',
        ),
        h3('Step 2: Review the account'),
        ul(
          `**Personal information:** restrictions, ID expiry, date of birth, current overdue, historical overdue${R.phoneIdCheck ? `, ${R.phoneIdCheck} status` : ''}.`,
          '**Products:** the usual order size, and whether this attempt was much larger.',
        ),
        h3('Step 3: Identify the type'),
        ul(
          '**Actionable:** the customer can do something to fix it.',
          '**Non-actionable:** the decision is automated and nobody can change it manually.',
        ),
        h('Actionable rejections'),
        acc(
          'Payment history',
          h3('Past overdue payments'),
          p('The message points to overdue payments in the customer\'s history. Advise a lower amount, a retry after the time shown in Events, paying on time from now on, and the extension option if money will be tight.'),
          h3('Currently overdue with Tabby'),
          p('The message points to an open overdue balance. Advise paying it, then trying again, and paying upcoming installments early.'),
          h3('Debts outside Tabby'),
          p('The message points to loans elsewhere. Advise settling any overdue amounts there and retrying after the time shown in Events.'),
          h3('Outstanding loans'),
          p('The message asks the customer to clear open loans or use another payment method. Explain that open loans must be settled first, then they can try again.'),
        ),
        acc(
          'Identity and personal details',
          ...(idRenewWait
            ? [
              h3('Expired ID'),
              p(`The ID has expired. Advise renewing through government services, checking the update shows on ${R.idVerify}, and trying again after ${T.rejections.idRenewRetryDays} days. If it was renewed and still does not show on Tabby, use Helper, Report technical issue.`),
            ]
            : [
              h3('Update your ID'),
              p(`The ${R.idName} on the account has expired. Ask the customer to update it in their account details in the Tabby app, then sign in again and retry. There is no waiting period. If a technical issue stops the update, use Helper, Report technical issue.`),
            ]),
          ...(SA
            ? [
              h3('Date of birth does not match'),
              p('If checkout offered a chance to correct it, ask the customer to start a new checkout and enter the right date. If they keep getting rejected with the right date, use Helper, Report technical issue.'),
            ]
            : [
              h3(`${R.idName} does not match the account`),
              p(`The message says the account is linked to a different ${R.idName}. Ask the customer to check the ID number they entered. If it is right and still does not match, the ID may be linked to another account: note the number and escalate through Helper, Escalate to Escalations team.`),
            ]),
        ),
        acc(
          'Order amount',
          h3('Amount too high'),
          p('The purchase is above the current limit. Advise paying down open installments and trying a lower amount.'),
          h3('Amount too low'),
          p('The cart is under the store minimum. Advise adding items and trying again.'),
        ),
        acc(
          'Repayment needed first',
          h3('Early payment suggested'),
          p('The message says a repayment would improve the chances of approval. Advise paying one of the open installments early.'),
          h3('Payments must be settled'),
          p('The checkout lists specific payments to clear before approval. Explain this is automated and that those payments must be settled for the order to continue.'),
        ),
        acc(
          'Too many attempts',
          ul(
            '**Purchase attempts:** try again after the date and time shown.',
            `**Login or verification attempts:** try again after the time shown. If no time is shown, advise waiting ${T.rejections.attemptsRetryHours} hours.`,
            '**Phone verification attempts:** go back to the store and start again.',
            '**Too many tries with one card:** use another card, or ask the bank whether the card has a problem.',
          ),
        ),
        acc(
          'Account and verification',
          h3('Deleted account'),
          p('The message offers to restore a deleted account. Explain that the account was deactivated and that they can restore it or use another account.'),
          ...(R.phoneIdCheck
            ? [
              h3(`Phone number not linked to ID (${R.phoneIdCheck})`),
              p('The number on the account is not registered under the customer\'s ID. Advise changing the number on the Tabby account to one under their ID, or registering the current number under their ID through official government services, then trying again.'),
            ]
            : [
              h3('Confirm your new phone number'),
              p('The checkout asks the customer to confirm linking their account to a new number. This happens when they sign up with a new number and their ID already belongs to their older account: the older account moves to the new number, and the old number is removed from it. If both numbers are theirs, ask them to confirm. If the ID is linked to an account they do not recognise, escalate through Helper, Escalate to Escalations team.'),
            ]),
          ...(SA
            ? [
              h3('Non-Saudi number or ID'),
              p('Explain that shopping with Tabby here needs a Saudi number and ID. They can sign in again with those. Without them they cannot shop, but can still use the rest of the app.'),
            ]
            : [
              h3('Local number and ID needed'),
              p(`Explain that shopping with Tabby here needs a ${R.phoneLabel} and a valid ${R.idName}. They can sign in again with those. Without them they cannot shop, but can still use the rest of the app.`),
            ]),
          h3('Phone and email mismatch'),
          p('Ask the customer to make the phone and email on the merchant site match their Tabby account, then retry. If they already match, ask them to contact the merchant to update or unlink those details.'),
        ),
        acc(
          'Bank account linking',
          p('Some customers are asked to link a bank account at checkout. Once this appears it must be completed for that order. It cannot be skipped or bypassed.'),
          warn('If the customer is blocked or has a terminal rejection, do not say linking a bank will improve approval.'),
        ),
        acc(
          'Age',
          p(`Customers must be ${T.product.minAge} or older. Advise them to come back after their ${T.product.minAge}th birthday.`),
          ...only(!SA, p('There is also a maximum age. Above it the decision is automatic and cannot be changed, so advise using another payment method.')),
        ),
        acc(
          'Session and technical issues',
          ul(
            '**Session expired:** return to the store and pick Tabby again. In store, ask the cashier for a new QR code.',
            '**No connection:** check the internet connection or try another network.',
            '**Page out of date:** refresh the page.',
            `**Credit bureau error:** explain it is a short technical issue and that they can retry after ${T.rejections.bureauRetryMinutes} minutes. If it continues after that, use Helper, Report technical issue.`,
          ),
        ),
        acc(
          'Card and funds',
          ul(
            '**Verification charge failed:** the customer needs a small balance on the card for a charge that is refunded straight away. Advise topping up.',
            SA
              ? '**Card problem:** check the card type is accepted, ask them to recheck the details, suggest asking the bank, then suggest another card.'
              : `**Card problem:** check the card is one we accept (${R.acceptedCards}), ask them to recheck the details, suggest asking the bank, then suggest another card.`,
            '**Insufficient funds:** advise adding funds, or using another card.',
          ),
        ),
        acc(
          'Down payment increase and Pay in Full',
          p('Sometimes the review cannot approve standard equal payments and offers an alternative instead of rejecting. This is more likely on a first order, when the amount is much higher than usual, after past overdue payments, or with a high outstanding balance.'),
          h3('Down payment increase'),
          p(`The order is approved on ${T.product.planName} with a larger first payment. The total does not change. The terms come from an automated review and cannot be changed manually.`),
          h3('Pay in Full'),
          ul(
            'Explain that this is not a rejection. It is an alternative that helps build a good history.',
            `Suggest lowering the purchase amount and trying again, because a smaller amount may bring back ${T.product.planName}.`,
            'Mention overdue days only if the customer asks about them.',
            'Never promise that the next purchase will be split. Automated decisions cannot be predicted.',
          ),
          p('If the customer says they were not told the plan changed, take ownership and escalate through Helper, Escalate to Escalations team. Give no final decision until the reply arrives.'),
          warn('Do not suggest cancelling the order. If the customer wants to cancel, ask them to contact the merchant.'),
        ),
        h('Non-actionable rejections'),
        warn('Do not tell the customer to try another merchant. Each attempt is reviewed on its own at checkout, so another merchant is not a fix.'),
        acc(
          'Try again in 1 week or 1 month',
          ul(
            'Explain that the decision is automated and cannot be influenced manually.',
            'Explain that it depends on factors like purchase history and the amount requested.',
            'Each new attempt gets a new review, so a lower amount may be tried, and they can try again after the period shown.',
          ),
        ),
        acc(
          'Non-terminal rejection or temporary block',
          p('The review did not accept the customer this time, but approval remains possible later. The timing cannot be predicted. This also covers Tabby not showing up at checkout.'),
          ul(
            'Explain that the decision is automated and cannot be influenced manually.',
            'If Events shows a time frame, advise trying again after it.',
            'Advise paying on time, and extending the due date in the app if needed.',
          ),
        ),
        acc(
          'Terminal rejection or blocked account',
          p('This applies when the account is blocked with no unblock date, or the rejection reason is terminal. Do not suggest a retry date, even if an older message mentions one.'),
          say('en', 'What to say', 'Our automated review found that Tabby is not available for this purchase, so we recommend using another payment method. We do not have details of how the review decides, and our Terms and Conditions explain the eligibility standards. Thank you for your interest in Tabby.'),
          say('ar', 'الرد المقترح', 'بعد المراجعة الآلية، خيارات الدفع مع تابي غير متاحة لهذه العملية، لذلك ننصحك باستخدام وسيلة دفع أخرى. لا تتوفر لدينا تفاصيل عن آلية المراجعة، ويمكنك الاطلاع على معايير الأهلية في الشروط والأحكام. نقدّر اهتمامك بتابي.'),
        ),
      ],
    },

    {
      slug: 'payment-management',
      category: 'repayment-management',
      title: 'Payment Management',
      description: 'How repayments and auto-charge work, and how to help a customer pay: app first, then a payment link, then a bank transfer as a last resort.',
      related: ['extend-due-dates', 'bnpl-refunds', 'installments-product-overview'],
      blocks: [
        {
          t: 'usewhen',
          title: 'Use this when a customer says:',
          items: ['"Why did Tabby deduct automatically? How do I stop it?"', '"You charged the wrong card."', '"I paid manually and you also charged me."', '"My payment keeps declining."', '"It is due today and I cannot pay."', '"I am abroad. How can I pay?"'],
        },
        h('1. How repayments work'),
        p('Every order has a payment plan with set due dates. The customer pays either **automatically** (auto-charge on the due date) or **manually** in the app before it is auto-charged, using a card, their wallet balance or both.'),
        table(
          ['On the due date', 'What Tabby does'],
          [
            ['1. Default card', 'Charges the default card first.'],
            ['2. Other saved cards', 'If that fails, tries the other saved cards.'],
            ['3. Cashback wallet', 'If every charge fails and the account goes overdue, uses any wallet balance towards the amount.'],
          ],
        ),
        warn('Auto-charge is part of the Terms and Conditions the customer accepted. It cannot be turned off. The customer controls which card is charged by setting a default card.'),
        h('2. Questions about auto-charge'),
        p('Before replying, check:'),
        ul(
          '**Personal information, Payment methods:** the saved cards and which is the default.',
          '**Events:** open the transaction. Initiator System means auto-charge. Initiator Customer means a manual payment.',
          'Whether a manual payment and an auto-charge happened close together.',
        ),
        acc(
          '"Why do you deduct automatically?" or "Turn it off"',
          p('Explain that auto-charge keeps payments on time and protects the customer\'s payment history, that it cannot be turned off, and that they can always pay manually before the due date.'),
        ),
        ...only(SA, acc(
          '"You deducted from my Citizen\'s Account support"',
          ul(
            'Stay calm and acknowledge the concern. Do not debate legality.',
            'Explain that Tabby charges the linked card and cannot see where the funds in that account came from. Only the bank can see that.',
            'Advise asking the bank about options, or changing the card on Tabby.',
          ),
        )),
        acc(
          '"You charged a card I did not want to use"',
          p('Check Events and the default card, then explain whichever applies:'),
          ul(
            '**The charged card is the default:** it was probably added recently, for example at checkout, and a newly added card becomes the default automatically.',
            '**The charged card is not the default:** the default card failed, so another saved card was charged to keep the payment on time.',
          ),
          p('Either way, show them how to choose: app, Profile tab, Payment methods, pick a saved card, Set as default.'),
          warn('Do not suggest cancelling the bank card or stopping auto-charge.'),
        ),
        acc(
          '"I paid manually and you charged me too"',
          p('Confirm in Events that two payments were taken. If so, acknowledge the frustration and explain that the extra payment counts towards the next installment. If the extra payment was for the **final** installment, a refund will be processed, so explain the timeline.'),
        ),
        acc(
          '"This is fraud, you charged me for nothing"',
          ul(
            'Check Events. If the charge is an auto-charge for one of their installments, explain clearly that it is the scheduled payment, not fraud.',
            'If the transaction is not on the account at all, ask whether they shared their card details with anyone, then escalate through Helper, Escalate to Escalations team.',
          ),
        ),
        h('3. Making a payment'),
        p('There are three methods. Go in order and move on only if the previous one did not work.'),
        table(
          ['Method', 'Use when'],
          [
            ['1. Tabby app (always first)', 'The customer can open the app. Help them retry with another card or wallet.'],
            ['2. Payment link', 'App payment keeps failing, they cannot sign in, they need to pay an overdue installment urgently, or they are abroad.'],
            ['3. Bank transfer (last resort)', 'Cards keep failing or a technical issue blocks card payment, and the payment link did not work.'],
          ],
        ),
        acc(
          'Method 1: Tabby app',
          ol(
            `Sign in and open the ${R.appPayTab} tab.`,
            'Select the installment and tap Pay now.',
            SA
              ? 'Pick a saved card, add a new one, or use wallet balance.'
              : 'Pick a saved card, add a new one, or use wallet balance. With both, the wallet is used first and the card pays the rest.',
            'Confirm the payment.',
          ),
          p('If it is rejected, check the reason in Events, suggest another card, and ask them to confirm the card is active, unexpired and funded. If it keeps failing, offer a payment link.'),
        ),
        acc(
          'Method 2: Payment link',
          table(
            ['Who is asking', 'What to do'],
            [
              ['The customer, from the app chat or their registered phone or email', 'Share the link.'],
              ['Someone on an unregistered number or email who says the account is theirs', 'Complete the identity check first. Share the link only if it passes. If it fails, ask them to contact us from the registered details.'],
              ['Someone who says they are paying for another person', 'Do not share a link. Explain that the account owner needs to contact us.'],
              ['Someone asking for links for several accounts', 'Do not share links. Explain that each account owner needs to contact us.'],
            ],
          ),
          p('To create one: open the order, click the three dots next to Purchase, choose Create payment link, select the installments and the reason, then copy the link into the chat.'),
          p(`The link stays active for **${T.repayment.paymentLinkValidityDays} days** or until it is paid. If the account is overdue, the link must cover all overdue installments on that order.`),
          info('Training identity check: confirm full name, date of birth and the merchant of the last purchase. This is a simplified version for the simulator.'),
        ),
        acc(
          'Method 3: Bank transfer',
          ol(
            'Confirm the issue with a customer screenshot or in Events.',
            'Use Helper, Create virtual IBAN.',
            'Share the IBAN and explain they can transfer from their banking app or a branch. It is temporary, so they should contact us before using it again.',
            `Explain that the transfer is matched automatically and reaches the wallet within **${T.repayment.virtualIbanCreditWorkingDays} working days**.`,
          ),
          p(`Not there after ${T.repayment.virtualIbanCreditWorkingDays} working days? Ask for the transfer receipt, check Events for the top-up, and if it is missing use Helper, Report technical issue with the receipt attached.`),
        ),
      ],
    },

    {
      slug: 'extend-due-dates',
      category: 'repayment-management',
      title: 'Extend Due Dates',
      description: 'How customers extend an installment in the app, what it costs, when an agent can extend for them, and the common questions.',
      related: ['payment-management', 'bnpl-rejections', 'handling-disputable-merchants'],
      blocks: [
        {
          t: 'usewhen',
          title: 'Use this when a customer asks:',
          items: ['"Can I extend my due date?"', '"I need more time to pay."', '"I extended by mistake. Can I have the fee back?"'],
        },
        h('Pre-checks'),
        ul('The installment is not overdue.', 'The installment has not been extended before.'),
        h('Self-service steps'),
        ol(
          `Open the Tabby app and go to the ${R.appPayTab} tab.`,
          'Select the order.',
          'Tap Extend, then Extend due date.',
          `Pick a period: ${T.extension.periods.join(', ')} days.`,
          'Pay the extension fee. Wallet balance cannot be used for this.',
        ),
        h('Extension fees'),
        p('The fee depends on the installment amount and the period chosen.'),
        table([`Installment (${cur})`, ...T.extension.periods.map((d) => `${d} days`)], feeRows),
        ...(overdueExtension
          ? [
            h('Extending while overdue'),
            p('A customer may be able to extend an overdue installment, which helps avoid further overdue days reaching the credit bureau. Check all of these:'),
            ul(
              'The purchase shows an **Extension overdue** tag in green. It is on the purchase, not the account.',
              'This installment has not been extended before.',
              `The installment is no more than **${T.extension.overdueMaxDays} days** overdue.`,
            ),
            p('If the tag is there, guide them through the normal app steps and fees. If it is not, the option is not available and they need to pay as scheduled.'),
            warn('Overdue extension fees cannot be refunded.'),
          ]
          : [
            h('Overdue installments'),
            p('An overdue installment can never be extended: not in the app, and not by an agent. The customer needs to pay it as soon as possible, so that no more overdue days build up.'),
            p('If they cannot pay in the app, help them with a payment link or, as a last resort, a bank transfer. See Payment Management.'),
          ]),
        h('Extend for the customer when:'),
        p('The customer has one of these issues:'),
        table(['Issue', 'Duration'], T.extension.agentIssues.map((r) => [r.issue, r.duration])),
        warn('"Out of the country" and "salary issues" are not valid reasons. If the customer is abroad, offer a payment link or bank transfer. Paying on time remains their responsibility.'),
        h3('Before extending'),
        ul(
          'Ask for valid proof, such as an official message showing the technical issue, or a hospital document with the customer\'s name.',
          'Confirm the installment is not overdue.',
          'Confirm it has not been extended before.',
        ),
        h3('Steps'),
        p(`Use **Helper, Extend due date**, pick the installment, the reason and a duration allowed in the table above. Requests are approved within **${T.extension.approvalHours} hours**, and you should tell the customer so. Pay in Full purchases cannot be extended.`),
        h('Common questions'),
        acc(
          'I extended by mistake. Can I get the fee back?',
          ul(
            'Find the order and check the original due date.',
            'If they contacted us **before** the original due date: ask them to pay the installment, then top up the fee to their wallet through Helper, Top up wallet.',
            'If they contacted us **after** it: explain that the fee cannot be refunded because of the timing.',
          ),
        ),
        acc(
          'I object to the extension fee on religious grounds.',
          p(SA
            ? 'Stay respectful and do not debate. Explain that extending is optional, that paying on the due date has no extension fee, and that the Terms and Conditions explain the service.'
            : 'Stay respectful and do not debate. Explain that the service follows Sharia standards, that extending is optional, that paying on the due date has no extension fee, and that the Terms and Conditions explain the service.'),
        ),
        acc(
          'I already extended once and cannot do it again.',
          ul(
            'Explain that each installment can be extended once.',
            'Suggest extending a different upcoming installment if that helps.',
            'Advise paying on the due date to keep a good payment history.',
          ),
        ),
      ],
    },

    {
      slug: 'bnpl-refunds',
      category: 'buy-now-pay-later',
      title: 'BNPL Refunds',
      description: 'How Pay Later refunds work and how to handle full, partial, card and wallet refund questions.',
      related: ['handling-disputable-merchants', 'payment-management', 'installments-product-overview'],
      blocks: [
        {
          t: 'usewhen',
          title: 'Use this when a customer says:',
          items: ['"Where is my refund?"', '"My installments changed after a return."', '"The refund went to my wallet, not my card."'],
        },
        h('3 things to know'),
        ol(
          '**The merchant issues the refund.** It starts only after the merchant approves the cancellation or return. Tabby cannot start it for them.',
          '**Installments are reduced first.** The refund lowers or cancels the unpaid installments.',
          '**The leftover goes back to the customer.** Only what exceeds the remaining balance is returned.',
        ),
        h('Pre-checks'),
        ul(
          'Check the order status in Products.',
          'Check Events on that order for a refund. Note the amount, date, reference number (RRN) and the last 4 digits of the card.',
          'Not in Events? Check Browse transactions, because a refund event can show up late.',
          `If the merchant dashboard shows the refund as Pending, advise waiting ${T.refunds.merchantPendingWaitHours} hours for the status to update.`,
          'Cannot find the order? Ask for the amount, merchant, purchase date and any receipt or refund confirmation.',
          'Ask whether the merchant refunded another way, like a voucher, store credit or cash.',
          'Still no refund on Tabby? Follow Handling Disputable Merchants.',
          ...only(hasFee, 'The service fee is not refunded when an order is returned. Only the installments the customer paid go back, so the receipt of a fully refunded order still shows the fee as its total amount.'),
        ),
        h('Find your case'),
        table(
          ['What you see', 'Go to'],
          [
            [`Refund went to the card less than ${T.refunds.cardMaxWorkingDays} working days ago`, 'Within the time frame'],
            [`Refund went to the card more than ${T.refunds.cardMaxWorkingDays} working days ago and has not arrived`, 'Time frame passed'],
            ['The bank account behind the card is closed', 'Closed bank account'],
            ['The bank sent a deduction message matching the refund', 'Deduction message'],
            ['Only part was refunded, or the installments changed', 'Partial refunds'],
            ['The refund went to the wallet', 'Refunds to the wallet'],
          ],
        ),
        h('Where the refund goes'),
        table(
          ['Destination', 'When', 'Timeline'],
          [
            ['Upcoming installments', 'Always first', 'Instant'],
            ['Original bank card', 'Any amount left after the installments', cardSla],
            [
              'Tabby wallet (cashback balance)',
              madaRule
                ? 'The card refund failed, the customer paid with wallet, or a mada refund came after the cut-off'
                : 'The card refund failed, or the customer paid with wallet',
              'Instant',
            ],
          ],
        ),
        info('A full refund also removes any collection charges on the order. If the customer paid with several methods, the refund is split proportionally between them.'),
        h('Partial refunds'),
        h3('The refund is less than what is left to pay'),
        p('Check the order and the new schedule. Explain that the refund was applied to the unpaid installments, which lowered each upcoming payment. Nothing goes back to the card.'),
        p(`Worked example: order 400 ${cur}, first installment 100 ${cur} paid, returned items worth 100 ${cur}. New total 300 ${cur}. 300 minus 100 paid leaves 200 ${cur} over 3 installments, so each one drops from 100 ${cur} to about 66.67 ${cur}.`),
        h3('The refund is more than what is left to pay'),
        p('The remaining installments are cancelled and the leftover goes to the original card. If that fails, it goes to the wallet.'),
        h('Refunds to the bank card'),
        acc(
          `Within the time frame (less than ${T.refunds.cardMaxWorkingDays} working days)`,
          ul(
            'Find the RRN of the **refund** transaction in Events. Never use the RRN of the original payment.',
            'Share the amount, the date, the last 4 digits of the card and the RRN if you have it.',
            `Explain it can take ${cardSla} from the refund date to appear. Some banks are faster.`,
            'Banks do not always send an SMS for refunds, so advise checking the account or statement.',
            'If you cannot find the RRN, do not mention it. Confirm the time frame and ask them to wait.',
          ),
        ),
        acc(
          `Time frame passed (more than ${T.refunds.cardMaxWorkingDays} working days)`,
          ol(
            'Check that the customer looked at the right bank account.',
            `Ask for a bank statement from the original payment date through ${T.refunds.cardMaxWorkingDays} working days after the refund date.`,
            'If the refund is on the statement, explain that it arrived.',
            `If it is not, escalate through Helper, Escalate to Escalations team, and tell them to expect a reply within ${T.escalations.replyWorkingDays} working days.`,
            'If the original payment is not on the statement either, it is the wrong account, so politely ask them to check the right one.',
          ),
        ),
        acc(
          'Closed bank account',
          p('This applies when the bank **account** is closed, not just the card. Ask for a statement from the original payment date to the closure date, then escalate through Helper, Escalate to Escalations team.'),
        ),
        acc(
          'Deduction message instead of a refund',
          ul(
            'This applies when date, time and amount exactly match the refund. Explain that some banks send a deduction notification for a refund.',
            'Ask them to confirm the transaction type with the bank and share the RRN if you have it.',
            'If the bank confirms a refund, nothing more is needed.',
            'If the bank says it is a new deduction, ask for a statement showing both. If it shows two deductions, escalate through Helper, Escalate to Escalations team.',
          ),
        ),
        h('Refunds to the wallet'),
        ul(
          '**Card refund failed**, for example an expired card: the amount goes to the wallet.',
          '**The customer paid with wallet:** the refund returns to the wallet.',
          ...only(madaRule, `**mada refund more than ${T.refunds.madaCardLimitDays} days after purchase:** it goes to the wallet because mada card refunds are not possible after that. Share this only if they ask why.`),
          'The customer can withdraw wallet balance to their bank account.',
        ),
        warn('Never say a card refund is instant. Do not share internal reasons such as account status or checks.'),
      ],
    },

    {
      slug: 'pay-later-unauthorized-orders',
      category: 'fraud',
      title: 'Pay Later Unauthorized Orders',
      description: 'How to handle a customer who says they did not place a Pay Later order that exists on their account.',
      related: ['payment-management', 'handling-disputable-merchants'],
      blocks: [
        {
          t: 'usewhen',
          title: 'Use this when a customer says:',
          items: ['"I did not make this order."', '"Someone else used my account."'],
        },
        info('This training covers one scenario: **the order exists on the customer\'s account.**'),
        h('Step 1: Confirm the order'),
        p('Ask which order they mean if they have not said, and find it in Products. Do not share order details before you know which order they are asking about.'),
        h('Step 2: Block the account'),
        p('Block the account straight away: Personal information, three dots next to Account details, Block account. Then tell the customer.'),
        say('en', 'What to say', 'To protect you, your account is now blocked. It may be unblocked once the investigation is finished.'),
        say('ar', 'الرد المقترح', 'حمايةً لك، تم إيقاف حسابك الآن، وقد يُعاد تفعيله بعد انتهاء التحقيق.'),
        h('Step 3: Check household use'),
        p('Ask whether they are the only person in their household who has used this Tabby account for shopping.'),
        table(
          ['Customer\'s answer', 'Action'],
          [
            ['Yes', 'Continue to Step 4.'],
            ['No, but it was certainly not a family member or friend', 'Continue to Step 4.'],
            ['The order was placed by a family member or friend', 'Stop the investigation, unblock the account (three dots, Unblock account), tell the customer, and finish.'],
          ],
        ),
        h('Step 4: Ask the investigation questions'),
        p('Ask these in the chat and record the answers:'),
        ol(
          'Did you share a one-time code with anyone?',
          'Did someone call claiming to be from Tabby and ask for a code?',
          'Did you enter a code after opening a suspicious link?',
          'Was your SIM card recently replaced or hacked?',
          'Did you share personal details through a fake job or offer link?',
          'The first payment used a card ending in [last 4]. Is that your card?',
          'Anything else you can tell us? More detail makes this faster.',
        ),
        h('Step 5: Create the fraud case'),
        p('Use **Helper, Create fraud case**. Select the order and include the customer\'s answers. The case title is "Did not make a purchase".'),
        p(`Tell the customer the case has gone to the anti-fraud team and that they can expect an update within **${T.fraud.investigationUpdateWorkingDays} working days**. Then set the ticket to Escalated.`),
        h('Step 6: Close with the outcome'),
        p('The anti-fraud team may ask for more information. Collect it and forward it. When their answer arrives, send the matching outcome and unblock the account if the customer wants that.'),
        table(
          ['Outcome', 'What to tell the customer'],
          [
            ['A. The purchase was confirmed with a one-time code sent to the registered phone', 'The review confirmed this. Customers are responsible for keeping codes private, so the payment remains due. Ask whether they want the account unblocked.'],
            ['B. No confirmation was found', `The order was cleared as unauthorized and has gone to the Escalations team, who reply within ${T.escalations.replyWorkingDays} working days.`],
            ['C. The purchase was made by the customer or someone close to them', 'The review found this, so the payment remains due. Ask whether they want the account unblocked.'],
          ],
        ),
      ],
    },

    {
      slug: 'handling-disputable-merchants',
      category: 'order-management',
      title: 'Handling Disputable Merchants',
      description: 'How to check dispute eligibility, guide a customer to raise a dispute, and handle follow-ups, escalations and blacklisted merchants.',
      related: ['bnpl-refunds', 'extend-due-dates', 'pay-later-unauthorized-orders'],
      blocks: [
        {
          t: 'usewhen',
          title: 'Use this when:',
          items: ['A customer has an order problem the app cannot solve, or the merchant is not helping', 'A customer wants to raise a dispute, follow up on one, or cancel one'],
        },
        h('Pre-checks'),
        table(
          ['Merchant', 'Order'],
          [[
            'The merchant allows disputes and is not blacklisted.',
            'It is a Pay Later order. The merchant status is Captured, not New. There is no earlier dispute on this order (see the Dispute row on the order tab). The customer is not overdue.',
          ]],
        ),
        h('Check the merchant'),
        ul(
          'On the order tab, click the merchant name.',
          'Green text "Dispute is enabled for this merchant" means you can continue.',
          'A **Blacklisted** tag next to the name means disputes are not the route.',
        ),
        acc(
          'If the merchant is blacklisted',
          p('Tell the customer that the merchant was removed from Tabby for breaking the rules, that a refund through Tabby is not possible, and that claims should go directly to the merchant. Acknowledge how frustrating this is.'),
        ),
        h('Check the order'),
        p('On the order tab, click the ID in the Purchase section to open the merchant dashboard and read the order status.'),
        acc(
          'If the merchant status is New',
          p('Check how long ago the order was created. This applies whether or not the merchant allows disputes.'),
          h3(`Fewer than ${T.disputes.newOrderWaitCalendarDays} calendar days`),
          ul(
            'Explain that the order is still New, and the merchant needs to process it or cancel it.',
            'Ask them to contact the merchant, sharing the order number and payment ID.',
            `Tell them Tabby waits ${T.disputes.newOrderWaitCalendarDays} calendar days from the order date, and to contact us again if nothing changes.`,
          ),
          h3(`${T.disputes.newOrderWaitCalendarDays} calendar days or more`),
          p('If the merchant is not responding, check for any earlier dispute, then escalate through Helper, Escalate to Disputes team.'),
        ),
        h('Step 1: Guide the customer to raise a dispute'),
        p('If every check passes, ask them to contact the merchant first. If the merchant does not respond, guide them:'),
        ol(
          `Open the ${R.appPayTab} tab.`,
          'Select the affected order and tap Details.',
          'Tap Report issue.',
          'Continue past the reminder to contact the merchant.',
          'Pick the issue type: product issue, order not delivered, refund not received, or not my order.',
          'Submit.',
        ),
        warn('Raising a dispute does not cancel the order. It pauses repayments on this order until the issue is reviewed: the remaining installments show PAUSED on the order tab, and no payment reminders are sent.'),
        p(`If they raise it during your conversation, do not escalate. Tell them the team will follow up within **${T.disputes.followUpDays} days**, that repayments stay paused meanwhile, and then resolve the ticket.`),
        h('Step 2: If there is already a dispute'),
        ul(
          '**Active, and they want to add proof or follow up:** escalate through Helper, Escalate to Disputes team, noting the dispute. The remaining installments show **PAUSED** while it is Active, so no due date extension or payment link is needed.',
          '**Declined:** share the reason if visible. If it is not visible, or they disagree, ask for new proof and escalate.',
        ),
        h('Step 3: If they cannot raise a dispute but should be able to'),
        p('This applies if the dispute was cancelled, or the customer is overdue on any order.'),
        ol(
          'Ask for valid recent proof (see the table below).',
          'Tell them their case is going to the dispute team.',
          `Set the expectation: a reply within **${T.disputes.escalatedReplyHours} hours**.`,
          'Escalate through Helper, Escalate to Disputes team.',
        ),
        h('Step 4: What proof to ask for'),
        table(
          ['Issue', 'Proof'],
          [
            ['Returned, no refund', 'Screenshot of the merchant order status, or a conversation with the merchant showing the order number'],
            ['Not delivered', 'Recent screenshot of the order status, or merchant messages with the order number'],
            ['Damaged or incomplete', 'Clear photo or video of the damage or the missing part'],
          ],
        ),
        h3('Before you escalate'),
        ul(
          'Always advise contacting the merchant first if they have not.',
          'Always ask for proof of that contact.',
          'Make sure they are contacting us from the account that holds the order.',
          `If a due date is within ${T.disputes.closeDueDateDays} days, extend it for them as a problematic order. See Extend Due Dates. Installments that show PAUSED do not need this.`,
        ),
        h('Step 5: Cancelling a dispute'),
        p('Guide them: Profile, Reported issues, select the order, Resolve issue. If a technical issue stops them, use Helper, Report technical issue.'),
      ],
    },
  ];

  return { CATEGORIES, ARTICLES };
}

// Built once per region.
const built = new Map();

// { CATEGORIES, ARTICLES } of a region. Same slugs, categories and related lists in every region.
export function articlesFor(region) {
  const key = normRegion(region);
  if (!built.has(key)) built.set(key, build(key));
  return built.get(key);
}

// The Saudi articles, under the names used before regions existed.
export const { CATEGORIES, ARTICLES } = articlesFor('SA');

// Flatten an article to plain text. The AI customers and grader read this.
export function articleToText(a) {
  const out = [`# ${a.title}`, a.description];
  const walk = (blocks) => {
    for (const b of blocks) {
      if (b.t === 'usewhen') out.push(`${b.title} ${b.items.join(' ')}`);
      else if (b.t === 'h') out.push(`\n## ${b.text}`);
      else if (b.t === 'h3') out.push(`### ${b.text}`);
      else if (b.t === 'p' || b.t === 'note') out.push(b.text);
      else if (b.t === 'ul' || b.t === 'ol') out.push(...b.items.map((i, n) => (b.t === 'ol' ? `${n + 1}. ${i}` : `- ${i}`)));
      else if (b.t === 'table') {
        out.push(b.head.join(' | '));
        out.push(...b.rows.map((r) => r.join(' | ')));
      } else if (b.t === 'say') out.push(`${b.title}: ${b.text}`);
      else if (b.t === 'acc') {
        out.push(`\n### ${b.title}`);
        walk(b.blocks);
      }
    }
  };
  walk(a.blocks);
  return out.join('\n').replace(/\*\*/g, '');
}

export const articleBySlug = (slug, region = 'SA') => articlesFor(region).ARTICLES.find((a) => a.slug === slug);
export const fullKbText = (region = 'SA') => articlesFor(region).ARTICLES.map(articleToText).join('\n\n---\n\n');
