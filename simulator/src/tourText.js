// tourText.js: the steps of the CRM and Knowledge Hub tours, in English and Arabic.
// opts.assistant: whether "Ask the Knowledge Hub" is on for this person. opts.maxAtOnce: customers at
// once. opts.simple: the simplified candidate view, which has no Ticket tab and opens on Products.
// opts.started: the assessment is already running, so the tour does not talk about practice.
// opts.practiceLeft: practice customers still to come. At 0 the last step points only to Start.

const atOnceEn = (n) => (n === 1 ? 'one customer at a time' : `up to ${n} customers at once`);
const atOnceAr = (n) => (n === 1 ? 'عميل واحد في كل مرة' : `حتى ${n} عملاء في نفس الوقت`);

export function crmTour(lang, { assistant = false, maxAtOnce = 1, simple = false, started = false, practiceLeft = 1 } = {}) {
  const steps = forView(lang === 'ar' ? crmAr(assistant, maxAtOnce) : crmEn(assistant, maxAtOnce), simple);
  if (!started && practiceLeft === 0) return [...steps.slice(0, -1), { ...steps[steps.length - 1], body: NO_PRACTICE[lang === 'ar' ? 'ar' : 'en'] }];
  if (!started) return steps;
  const s = STARTED[lang === 'ar' ? 'ar' : 'en'];
  return [{ ...steps[0], body: s.welcome(maxAtOnce) }, ...steps.slice(1, -1), { ...steps[steps.length - 1], body: s.end }];
}

// The last step when the tour is seen again after the practice customer, before the start.
const NO_PRACTICE = {
  en: 'Your assessment has not started yet. When you are ready, press "Start the assessment" at the top.',
  ar: 'تقييمك لم يبدأ بعد. عندما تكون جاهزًا، اضغط "ابدأ التقييم" في الأعلى.',
};

// The first and last steps when the tour is seen again after the assessment started.
const STARTED = {
  en: { welcome: (n) => `A short walk through the CRM. Customers come to you on their own, a few minutes apart, ${atOnceEn(n)}.`, end: 'That is the whole CRM. Your customers are waiting for you.' },
  ar: { welcome: (n) => `جولة قصيرة في نظام إدارة العملاء. يصل العملاء إليك تلقائيًا بفارق دقائق، ${atOnceAr(n)}.`, end: 'هذا كل ما في النظام. عملاؤك في انتظارك.' },
};

// The candidate view has no Ticket tab: its step goes, a Details step comes in, and Helper opens from
// Products instead.
function forView(steps, simple) {
  if (!simple) return steps.filter((x) => !x.candidateOnly);
  return steps
    .filter((x) => !x.adminOnly)
    .map((x) => (x.click === '[data-tour="tab-ticket"]' ? { ...x, click: '[data-tour="tab-products"]' } : x));
}

function crmAr(assistant, maxAtOnce) {
  return [
    { title: 'مرحبًا بك في نظام إدارة العملاء', body: `جولة قصيرة قبل أن تبدأ. التذكرة الظاهرة هي تذكرة تدريب، فلا شيء هنا يُحسب عليه وقت أو درجة.\n\nبعد أن تبدأ التقييم، يصل العملاء إليك تلقائيًا بفارق دقائق، ${atOnceAr(maxAtOnce)}.` },
    { target: '[data-tour="ticket-tab"]', title: 'تبويب لكل عميل', body: 'كل تبويب في الأعلى عميل مستقل. النقطة الحمراء تعني رسالة لم تقرأها بعد. ولكل تذكرة رابط خاص بها.' },
    { target: '[data-tour="timer"]', title: 'العميل ينتظر', body: 'يظهر هذا المؤقت عندما يكتب العميل ولم ترد بعد. يبدأ من أول رسالة لم يُرد عليها، ويتحول إلى البرتقالي بعد دقيقتين وإلى الأحمر بعد 4 دقائق، ويختفي عندما ترد.' },
    { target: '[data-tour="stage"]', title: 'حالة التذكرة', body: 'غيّر الحالة من هنا. Pending وHold تُبقي التذكرة معك. أما Resolved وClosed وEscalated فتُنهيها وتغلق المحادثة، فلا تُنهِها إلا بعد أن تكتمل خدمة العميل.' },
    { target: '[data-tour="chat"]', title: 'المحادثة', body: 'المحادثة أو البريد الإلكتروني مع العميل. الأسطر الرمادية أحداث النظام، ويمكنك إخفاؤها بزر التصفية.\n\nبعض التذاكر محوّلة: عاد العميل بعد أن أنهى موظف آخر التذكرة. تجد في الأعلى ملخصًا والمحادثة السابقة والملاحظات، فاقرأها أولًا.' },
    { target: '[data-tour="composer"]', title: 'رد أو أضف ملاحظة', body: 'Chat يذهب إلى العميل. Note ملاحظة داخلية لا يراها العميل أبدًا.\n\nعملاء البريد الإلكتروني لا يردون، فأجب عن كل شيء في رسالة واحدة كاملة.' },
    { title: 'رسائل تلقائية', body: 'عند إسناد محادثة إليك، يرحب النظام بالعميل باسمك. وإذا لم تكتب خلال 3 دقائق، يرسل رسالة واحدة تفيد بأنك ما زلت تعمل على طلبه.\n\nهذه الرسائل لا تجيب العميل، فرد عليه بنفسك في أسرع وقت.' },
    { adminOnly: true, click: '[data-tour="tab-ticket"]', target: '[data-tour="right-pane"]', title: 'تبويب Ticket', body: 'مسار التذكرة والحالة وحقول التصعيد، والعميل والموظف المرتبطان بالتذكرة.' },
    { click: '[data-tour="tab-products"]', target: '[data-tour="right-pane"]', title: 'Products', body: 'كل الطلبات مع خطتها وحالتها، ومحفظة الكاش باك. اضغط على طلب لفتحه في تبويب خاص يحتوي على الأقساط والإيصال وبيانات التاجر.' },
    { click: '[data-tour="tab-events"]', target: '[data-tour="right-pane"]', title: 'Events', body: 'كل ما حدث في الحساب، الأحدث أولًا: المدفوعات والمبالغ المستردة وحالات الرفض والتمديدات والنزاعات. صفِّ حسب الفئة أو التاريخ أو ابحث، واضغط على أي حدث لعرض تفاصيله. معظم الإجابات تبدأ من هنا.' },
    { click: '[data-tour="tab-personal"]', target: '[data-tour="right-pane"]', title: 'Personal information', body: 'الملف الشخصي والهوية والبطاقات المحفوظة والمبالغ المتأخرة، وأي قيود على الحساب مثل الحظر. لحظر الحساب أو رفع الحظر استخدم النقاط الثلاث بجانب Account details.' },
    { candidateOnly: true, click: '[data-tour="tab-details"]', target: '[data-tour="right-pane"]', title: 'Details', body: 'التذاكر السابقة للعميل. اضغط على أي تذكرة لتقرأ ما قيل له من قبل، حتى لا تطلب منه شرح المشكلة من جديد.' },
    { click: '[data-tour="tab-ticket"]', target: '[data-tour="helper"]', title: 'Helper', body: 'هنا الإجراءات: التمديد وروابط الدفع والآيبان الافتراضي وشحن المحفظة وحالات الاحتيال والتصعيد والمشكلات التقنية.' },
    { target: '[data-tour="kb-button"]', title: 'مركز المعرفة', body: `يفتح قاعدة المعرفة في تبويب جديد. راجع المقالة قبل أن تذكر قاعدة أو رسومًا أو مدة.${assistant ? '\n\n"اسأل مركز المعرفة" يجيب عن الأسئلة من المقالات. لا يرى حساب العميل، فتبقى أنت من يتحقق هنا ويختار الحل.' : ''} مقالة "كيف تستخدم نظام إدارة العملاء" تلخص هذه الجولة.` },
    { target: '[data-tour="bell"]', title: 'رسائل جديدة', body: 'يعرض عدد التبويبات التي فيها رسائل غير مقروءة. اضغط عليه للانتقال إلى التالي.' },
    { title: 'أنت جاهز', body: 'جرّب عميل التدريب كما تشاء: لا وقت ولا درجة. عندما تكون جاهزًا، اضغط "ابدأ التقييم" في الأعلى.' },
  ];
}

function crmEn(assistant, maxAtOnce) {
  return [
    { title: 'Welcome to the CRM', body: `A short tour before you begin. The ticket on screen is a practice ticket, so nothing here is timed or scored.\n\nOnce you start the assessment, customers come to you on their own, a few minutes apart, ${atOnceEn(maxAtOnce)}.` },
    { target: '[data-tour="ticket-tab"]', title: 'One tab, one customer', body: 'Each tab at the top is a separate customer. A red dot means they wrote something you have not read yet. Each ticket also has its own link.' },
    { target: '[data-tour="timer"]', title: 'Customer waiting', body: 'This timer appears when the customer writes and you have not replied yet. It counts from their first unanswered message, turns orange after 2 minutes and red after 4, and disappears when you reply.' },
    { target: '[data-tour="stage"]', title: 'Ticket status', body: 'Change the status here. Pending and Hold keep the ticket with you. Resolved, Closed or Escalated finish it and close the chat, so finish only when the customer is fully handled.' },
    { target: '[data-tour="chat"]', title: 'The conversation', body: 'The chat or email with the customer. Grey lines are system events, which you can hide with the filter button.\n\nSome tickets are handovers: the customer came back after another agent resolved the ticket. A summary, the earlier conversation and the notes are at the top. Read them first.' },
    { target: '[data-tour="composer"]', title: 'Reply or add a note', body: 'Chat goes to the customer. Note is internal, and the customer never sees it.\n\nEmail customers do not write back, so answer everything in one complete email.' },
    { title: 'Automatic messages', body: 'When a chat is assigned to you, the CRM greets the customer in your name. If you have not written within 3 minutes, it sends one "still working on your request" message for you.\n\nThese do not answer the customer. Reply yourself as soon as you can.' },
    { adminOnly: true, click: '[data-tour="tab-ticket"]', target: '[data-tour="right-pane"]', title: 'Ticket tab', body: 'The pipeline, status, escalation fields, and the customer and agent linked to this ticket.' },
    { click: '[data-tour="tab-products"]', target: '[data-tour="right-pane"]', title: 'Products', body: 'Every order with its plan and status, and the Cashback wallet. Click an order to open it in its own tab, with the installments, receipt and merchant details.' },
    { click: '[data-tour="tab-events"]', target: '[data-tour="right-pane"]', title: 'Events', body: 'Everything that happened on the account, newest first: payments, refunds, rejections, extensions and disputes. Filter by category or date, or search, and click an event for its details. Most answers start here.' },
    { click: '[data-tour="tab-personal"]', target: '[data-tour="right-pane"]', title: 'Personal information', body: 'Profile, ID, saved cards, overdue amounts, and any restriction on the account, such as a block. To block or unblock the account, use the three dots next to Account details.' },
    { candidateOnly: true, click: '[data-tour="tab-details"]', target: '[data-tour="right-pane"]', title: 'Details', body: 'The customer\'s previous tickets. Click one to read what they were told before, so you do not ask them to explain it again.' },
    { click: '[data-tour="tab-ticket"]', target: '[data-tour="helper"]', title: 'Helper', body: 'Procedures live here: extensions, payment links, virtual IBAN, wallet top-up, fraud cases, escalations and technical issues.' },
    { target: '[data-tour="kb-button"]', title: 'Knowledge Hub', body: `Opens the knowledge base in a new tab. Check the article before you give a rule, fee or time frame.${assistant ? '\n\n"Ask the Knowledge Hub" answers questions from the articles. It cannot see the customer, so you still investigate here and choose the resolution.' : ''} "How to Use the CRM" sums up this tour.` },
    { target: '[data-tour="bell"]', title: 'New messages', body: 'Shows how many tabs have unread messages. Click it to jump to the next one.' },
    { title: 'You are ready', body: 'Try the practice customer as much as you like: nothing is timed or scored. When you are ready, press "Start the assessment" at the top.' },
  ];
}

export function kbTour(lang, { assistant = false } = {}) {
  if (lang === 'ar') {
    return [
      { title: 'مرحبًا بك في مركز المعرفة', body: 'كل قاعدة ورسوم ومدة تذكرها للعميل مصدرها هنا.' },
      { target: '[data-tour="kb-search"]', title: 'البحث', body: 'اكتب ما يسأل عنه العميل، بالعربية أو الإنجليزية. تعرض النتائج الجزء المطابق من كل مقالة.' },
      ...(assistant ? [{ target: '[data-tour="kb-ask"]', title: 'اسأل مركز المعرفة', body: 'اسأل بكلماتك واحصل على إجابة قصيرة من المقالات، مع روابط لها.\n\nلا يرى حساب العميل. عندما تعتمد الإجابة على حالة العميل، يخبرك بما تتحقق منه في النظام.' }] : []),
      { target: '[data-tour="kb-lang"]', title: 'اللغة', body: 'بدّل المقالات بين العربية والإنجليزية.' },
      { target: '[data-tour="kb-categories"]', title: 'تصفح حسب الموضوع', body: 'المقالات مرتبة حسب المنتج والإجراء. مقالة "كيف تستخدم نظام إدارة العملاء" في قسم البداية تشرح النظام.' },
      { title: 'داخل المقالة', body: 'تبدأ كل مقالة بما يقوله العملاء عندما تنطبق، ثم الخطوات المتبعة. استخدم "ابحث في هذه المقالة" للوصول إلى كلمة، والمقالات ذات الصلة في النهاية للحالات المرتبطة.' },
    ];
  }
  return [
    { title: 'Welcome to the Knowledge Hub', body: 'Every rule, fee and time frame you give a customer comes from here.' },
    { target: '[data-tour="kb-search"]', title: 'Search', body: 'Type what the customer is asking about, in English or Arabic. Results show the matching part of each article.' },
    ...(assistant ? [{ target: '[data-tour="kb-ask"]', title: 'Ask the Knowledge Hub', body: 'Ask a question in your own words and get a short answer from the articles, with links to them.\n\nIt cannot see the customer\'s account. When the answer depends on the customer, it tells you what to check in the CRM.' }] : []),
    { target: '[data-tour="kb-lang"]', title: 'Language', body: 'Switch the articles between English and Arabic.' },
    { target: '[data-tour="kb-categories"]', title: 'Browse by topic', body: 'Articles are grouped by product and process. "How to Use the CRM" under Getting Started explains the CRM.' },
    { title: 'Inside an article', body: 'Each article starts with what customers say when it applies, then the steps to follow. Use "Search in this article" to jump to a word, and the related articles at the end for connected cases.' },
  ];
}
