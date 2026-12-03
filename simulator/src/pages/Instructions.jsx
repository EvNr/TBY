// Instructions.jsx: what a candidate sees before, during and after their assessment, in English or
// Arabic. The CRM itself stays in English, like the real tool.
import React, { useEffect, useState } from 'react';
import Box from '@mui/material/Box';
import Typography from '@mui/material/Typography';
import Button from '@mui/material/Button';
import Paper from '@mui/material/Paper';
import Dialog from '@mui/material/Dialog';
import DialogTitle from '@mui/material/DialogTitle';
import DialogContent from '@mui/material/DialogContent';
import DialogActions from '@mui/material/DialogActions';
import ToggleButton from '@mui/material/ToggleButton';
import ToggleButtonGroup from '@mui/material/ToggleButtonGroup';
import CircularProgress from '@mui/material/CircularProgress';
import CheckCircleOutline from '@mui/icons-material/CheckCircleOutlineOutlined';
import ScheduleOutlined from '@mui/icons-material/ScheduleOutlined';
import SchoolOutlined from '@mui/icons-material/SchoolOutlined';
import { c } from '../theme.js';
import { marketFor, useNow } from '../crm/common.jsx';

// The guidance language is shared with the Knowledge Hub.
export function readGuideLang() {
  try {
    return window.localStorage.getItem('kbLang') === 'ar' ? 'ar' : 'en';
  } catch {
    return 'en';
  }
}
export function saveGuideLang(lang) {
  try {
    window.localStorage.setItem('kbLang', lang);
  } catch {
    /* Only a convenience: the page still works without it. */
  }
}

const plural = (n, one, many) => (n === 1 ? one : many);

const TEXT = {
  en: {
    title: 'Welcome to your assessment',
    // The candidate's market, from their assessment state (s.region). Saudi Arabia when it is missing.
    intro: (s) => `You will work as a customer support agent for a Pay Later product in ${marketFor(s?.region).countryIn}. Customers contact you by chat or email, and you resolve their issues in a CRM.`,
    planTitle: 'Your assessment',
    tickets: (s) => (s.total ? `${s.total} ${plural(s.total, 'customer', 'customers')} in total.` : 'Customers keep arriving until your trainer ends the session.'),
    time: (s) => (s.timeLimitMin ? `${s.timeLimitMin} minutes. The clock starts only when you press "Start the assessment". When time runs out, your open tickets are submitted as they are.` : 'No time limit.'),
    atOnce: (s) => (s.maxAtOnce === 1 ? 'One customer at a time. The next one arrives after you finish, or a few minutes after the last one arrived.' : `Up to ${s.maxAtOnce} customers at the same time. New customers arrive a few minutes apart.`),
    beforeTitle: 'Before you start: untimed practice',
    before: 'Explore the CRM, take the short tour, read "How to Use the CRM" in the Knowledge Hub, and try a practice customer. Nothing in practice is timed or scored.',
    toolsTitle: 'What you can use',
    tools: (s) => [
      'The CRM tabs: Products and each order, Events, Personal information, and Details for previous tickets.',
      'Helper procedures, such as extensions, payment links and escalations.',
      'The Knowledge Hub: search and articles, in English and Arabic.',
      ...(s.kbAssistant ? ['"Ask the Knowledge Hub", which answers questions from the articles. Your questions are recorded.'] : []),
      'Internal notes, which the customer never sees.',
    ],
    goodTitle: 'What a complete answer looks like',
    good: [
      'Check the account before you answer: Products, Events and Personal information.',
      'Follow the Knowledge Hub: the correct rule, amount and time frame.',
      'Answer every question the customer asked, and say what happens next and when.',
      'Run the right Helper procedure when the case needs one.',
      'Be clear, polite and personal, and acknowledge how the customer feels.',
      'Email customers do not reply, so answer everything in one complete email.',
      'Set the right status: Resolved or Closed when the customer is fully handled, Escalated after you escalate. Pending and Hold keep the ticket with you.',
    ],
    scores: 'You will not see scores. Your trainer reviews your work.',
    explore: 'Explore the CRM first (untimed)',
    start: 'Start the assessment',
    startNeedsTour: 'Available after the short tour in practice.',
    confirmTitle: 'Start the assessment?',
    confirm: (s) => `${s.timeLimitMin ? `The ${s.timeLimitMin}-minute clock starts now. ` : ''}Your practice customer will close, and your first customer arrives in a few seconds.`,
    cancel: 'Not yet',
    go: 'Start now',
    doneTitle: 'Assessment complete',
    done: 'Thank you. Your work has been submitted for review.',
    timeUpTitle: 'Time is up',
    timeUp: 'Thank you. Your open tickets were submitted as they are, and your work is with your trainer for review.',
    practice: 'Practice: not timed or scored',
    instructions: 'Instructions',
    close: 'Back to the CRM',
    ticketOf: (s) => (s.total ? `Customer ${Math.min(s.received, s.total)} of ${s.total}` : `Customers so far: ${s.received}`),
    left: 'left',
    tourDone: 'Try a practice customer',
    practiceTitle: 'Practice before you start',
    practiceBody: 'Try a practice customer to get used to the CRM: reply, check the tabs, use Helper and the Knowledge Hub, then set a status. Practice is not timed or scored.',
    practiceTour: 'Take the short tour first. "Start the assessment" becomes available after it.',
    practiceButton: 'Try a practice customer',
    tourButton: 'Take the tour',
    practiceUsed: 'You have used all practice customers.',
    practiceNote: 'Practice customer: not timed or scored. Nothing here counts. When you are ready, press "Start the assessment".',
    practiceReady: 'When you are ready, start the assessment. Customers then arrive one by one and your answers are scored.',
    readyTitle: 'Practice is done. Start your assessment',
    readyBody: 'Your practice customer did not count. Your assessment has not started yet: it starts only when you press the button below. Customers then arrive one by one and your answers are scored.',
  },
  ar: {
    title: 'مرحبًا بك في التقييم',
    intro: (s) => `ستعمل موظف خدمة عملاء لمنتج الدفع لاحقًا في ${marketFor(s?.region).countryAr}. يتواصل معك العملاء عبر المحادثة أو البريد الإلكتروني، وتحل مشكلاتهم في نظام إدارة العملاء.`,
    planTitle: 'تقييمك',
    tickets: (s) => (s.total ? `${s.total} ${s.total === 1 ? 'عميل' : 'عملاء'} إجمالًا.` : 'يستمر وصول العملاء حتى ينهي المدرب الجلسة.'),
    time: (s) => (s.timeLimitMin ? `${s.timeLimitMin} دقيقة. يبدأ الوقت فقط عند الضغط على "ابدأ التقييم". عند انتهاء الوقت تُرسل تذاكرك المفتوحة كما هي.` : 'لا يوجد حد زمني.'),
    atOnce: (s) => (s.maxAtOnce === 1 ? 'عميل واحد في كل مرة. يصل العميل التالي بعد أن تنهي التذكرة، أو بعد دقائق من وصول العميل السابق.' : `حتى ${s.maxAtOnce} عملاء في نفس الوقت. يصل العملاء الجدد بفارق دقائق.`),
    beforeTitle: 'قبل البدء: تدريب بدون وقت',
    before: 'استكشف النظام، وخذ الجولة القصيرة، واقرأ "كيف تستخدم نظام إدارة العملاء" في مركز المعرفة، وجرّب عميل التدريب. لا شيء في التدريب يُحسب عليه وقت أو درجة.',
    toolsTitle: 'ما يمكنك استخدامه',
    tools: (s) => [
      'تبويبات النظام: Products وكل طلب وEvents وPersonal information، وDetails للتذاكر السابقة.',
      'إجراءات Helper، مثل التمديد وروابط الدفع والتصعيد.',
      'مركز المعرفة: البحث والمقالات بالعربية والإنجليزية.',
      ...(s.kbAssistant ? ['"اسأل مركز المعرفة"، ويجيب عن الأسئلة من المقالات. تُسجَّل أسئلتك.'] : []),
      'الملاحظات الداخلية، ولا يراها العميل أبدًا.',
    ],
    goodTitle: 'كيف تبدو الإجابة الكاملة',
    good: [
      'تحقق من الحساب قبل أن تجيب: Products وEvents وPersonal information.',
      'اتبع مركز المعرفة: القاعدة والمبلغ والمدة الصحيحة.',
      'أجب عن كل سؤال طرحه العميل، ووضّح ما سيحدث بعد ذلك ومتى.',
      'نفّذ إجراء Helper المناسب عندما تحتاجه الحالة.',
      'كن واضحًا ولطيفًا وشخصيًا، وتفهّم مشاعر العميل.',
      'عملاء البريد الإلكتروني لا يردون، فأجب عن كل شيء في رسالة واحدة كاملة.',
      'اختر الحالة الصحيحة: Resolved أو Closed عندما تكتمل خدمة العميل، وEscalated بعد التصعيد. Pending وHold تُبقي التذكرة معك.',
    ],
    scores: 'لن ترى الدرجات. يراجع المدرب عملك.',
    explore: 'استكشف النظام أولًا (بدون وقت)',
    start: 'ابدأ التقييم',
    startNeedsTour: 'متاح بعد الجولة القصيرة في التدريب.',
    confirmTitle: 'هل تريد بدء التقييم؟',
    confirm: (s) => `${s.timeLimitMin ? `يبدأ الوقت (${s.timeLimitMin} دقيقة) الآن. ` : ''}سيُغلق عميل التدريب، ويصل عميلك الأول خلال ثوانٍ.`,
    cancel: 'ليس الآن',
    go: 'ابدأ الآن',
    doneTitle: 'اكتمل التقييم',
    done: 'شكرًا لك. أُرسل عملك للمراجعة.',
    timeUpTitle: 'انتهى الوقت',
    timeUp: 'شكرًا لك. أُرسلت تذاكرك المفتوحة كما هي، وعملك الآن لدى المدرب للمراجعة.',
    practice: 'تدريب: بدون وقت أو درجة',
    instructions: 'التعليمات',
    close: 'العودة إلى النظام',
    ticketOf: (s) => (s.total ? `العميل ${Math.min(s.received, s.total)} من ${s.total}` : `العملاء حتى الآن: ${s.received}`),
    left: 'متبقٍ',
    tourDone: 'جرّب عميل التدريب',
    practiceTitle: 'تدرّب قبل أن تبدأ',
    practiceBody: 'جرّب عميل التدريب لتعتاد على النظام: رد عليه، وتحقق من التبويبات، واستخدم Helper ومركز المعرفة، ثم اختر الحالة. التدريب بدون وقت أو درجة.',
    practiceTour: 'خذ الجولة القصيرة أولًا. يصبح زر "ابدأ التقييم" متاحًا بعدها.',
    practiceButton: 'جرّب عميل التدريب',
    tourButton: 'ابدأ الجولة',
    practiceUsed: 'استخدمت كل عملاء التدريب.',
    practiceNote: 'عميل تدريب: بدون وقت أو درجة، ولا شيء هنا يُحتسب. عندما تكون جاهزًا اضغط "ابدأ التقييم".',
    practiceReady: 'عندما تكون جاهزًا ابدأ التقييم. بعدها يصل العملاء واحدًا تلو الآخر وتُقيَّم إجاباتك.',
    readyTitle: 'انتهى التدريب. ابدأ تقييمك',
    readyBody: 'عميل التدريب لم يُحتسب. تقييمك لم يبدأ بعد، ولن يبدأ إلا عندما تضغط الزر أدناه. بعدها يصل العملاء واحدًا تلو الآخر وتُقيَّم إجاباتك.',
  },
};

export const guideText = (lang) => TEXT[lang === 'ar' ? 'ar' : 'en'];

function LangSwitch({ lang, onLang }) {
  return (
    <ToggleButtonGroup size="small" exclusive value={lang} onChange={(_, v) => v && onLang(v)} aria-label="Language">
      <ToggleButton value="en" sx={{ px: 1.5 }}>English</ToggleButton>
      <ToggleButton value="ar" sx={{ px: 1.5 }}>العربية</ToggleButton>
    </ToggleButtonGroup>
  );
}

const Section = ({ title, children }) => (
  <Box sx={{ mb: 2.25 }}>
    <Typography sx={{ fontWeight: 700, fontSize: 15.5, mb: 0.75 }}>{title}</Typography>
    {children}
  </Box>
);
const Bullets = ({ items }) => (
  <Box component="ul" sx={{ m: 0, ps: 2.5 }}>
    {items.map((x) => <Typography key={x} component="li" sx={{ fontSize: 14.5, mb: 0.5, lineHeight: 1.55 }}>{x}</Typography>)}
  </Box>
);

// The start confirmation, shared by the instructions screen and the practice bar.
export function StartDialog({ open, state, lang, busy = false, onCancel, onStart }) {
  const t = guideText(lang);
  return (
    <Dialog open={open} onClose={onCancel} maxWidth="xs" fullWidth dir={lang === 'ar' ? 'rtl' : 'ltr'}>
      <DialogTitle sx={{ fontWeight: 600 }}>{t.confirmTitle}</DialogTitle>
      <DialogContent><Typography sx={{ fontSize: 14.5 }}>{t.confirm(state)}</Typography></DialogContent>
      <DialogActions sx={{ px: 3, pb: 2 }}>
        <Button onClick={onCancel} sx={{ color: c.text }}>{t.cancel}</Button>
        <Button variant="contained" disabled={busy} onClick={onStart} sx={{ bgcolor: c.dark, '&:hover': { bgcolor: '#000' } }}>{t.go}</Button>
      </DialogActions>
    </Dialog>
  );
}

// Before the assessment: what it is, how long, which tools, and what a good answer looks like.
export function InstructionsScreen({ state, tourDone, busy = false, lang, onLang, onExplore, onStart }) {
  const t = guideText(lang);
  const [confirm, setConfirm] = useState(false);
  return (
    <Box dir={lang === 'ar' ? 'rtl' : 'ltr'} sx={{ flex: 1, overflowY: 'auto', bgcolor: c.page, p: { xs: 1.5, md: 3 } }}>
      <Paper elevation={0} sx={{ maxWidth: 760, mx: 'auto', borderRadius: 4, p: { xs: 2.5, md: 4 } }}>
        <Box sx={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 2, mb: 1.5, flexWrap: 'wrap' }}>
          <Typography sx={{ fontWeight: 700, fontSize: { xs: 22, md: 26 } }}>{t.title}</Typography>
          <LangSwitch lang={lang} onLang={onLang} />
        </Box>
        <Typography sx={{ fontSize: 15, color: c.label, mb: 2.5, lineHeight: 1.6 }}>{t.intro(state)}</Typography>
        <Section title={t.planTitle}>
          <Bullets items={[t.tickets(state), t.time(state), t.atOnce(state)]} />
        </Section>
        <Section title={t.beforeTitle}>
          <Typography sx={{ fontSize: 14.5, lineHeight: 1.6 }}>{t.before}</Typography>
        </Section>
        <Section title={t.toolsTitle}><Bullets items={t.tools(state)} /></Section>
        <Section title={t.goodTitle}><Bullets items={t.good} /></Section>
        <Typography sx={{ fontSize: 14.5, fontWeight: 600, mb: 3 }}>{t.scores}</Typography>
        <Box sx={{ display: 'flex', gap: 1.5, flexWrap: 'wrap', alignItems: 'center' }}>
          <Button variant="outlined" onClick={onExplore} sx={{ color: c.text, borderColor: c.line, px: 2.5, py: 1 }}>{state.started ? t.close : t.explore}</Button>
          {!state.started && (
            <>
              <Button variant="contained" disabled={!tourDone || busy} onClick={() => setConfirm(true)} sx={{ bgcolor: c.dark, px: 2.5, py: 1, '&:hover': { bgcolor: '#000' } }}>{t.start}</Button>
              {!tourDone && <Typography sx={{ fontSize: 13, color: c.label }}>{t.startNeedsTour}</Typography>}
            </>
          )}
        </Box>
      </Paper>
      <StartDialog open={confirm} state={state} lang={lang} busy={busy} onCancel={() => setConfirm(false)} onStart={() => { setConfirm(false); onStart(); }} />
    </Box>
  );
}

// After the assessment.
export function FinishedScreen({ state, lang, onLang }) {
  const t = guideText(lang);
  return (
    <Box dir={lang === 'ar' ? 'rtl' : 'ltr'} sx={{ flex: 1, display: 'grid', placeItems: 'center', p: 2 }}>
      <Box sx={{ textAlign: 'center', maxWidth: 480 }}>
        <CheckCircleOutline sx={{ fontSize: 48, color: c.green }} />
        <Typography sx={{ fontWeight: 700, fontSize: 22, mt: 1 }}>{state.timeUp ? t.timeUpTitle : t.doneTitle}</Typography>
        <Typography sx={{ color: c.label, fontSize: 15, mt: 0.75, mb: 2 }}>{state.timeUp ? t.timeUp : t.done}</Typography>
        <LangSwitch lang={lang} onLang={onLang} />
      </Box>
    </Box>
  );
}

// Before the assessment, when no practice customer is open: take the tour, or try a practice customer.
// connecting: a practice customer is on its way, so practice is not over yet.
export function PracticePanel({ state, tourDone, busy, connecting = false, lang, onLang, onTour, onPractice, onInstructions, onStart }) {
  const t = guideText(lang);
  const [confirm, setConfirm] = useState(false);
  // Practice used up: the only way forward is the assessment, so the screen offers nothing else.
  if (tourDone && onStart && state?.practiceLeft === 0 && !connecting) {
    return (
      <Box dir={lang === 'ar' ? 'rtl' : 'ltr'} sx={{ flex: 1, display: 'grid', placeItems: 'center', p: 2, overflowY: 'auto' }}>
        <Box sx={{ textAlign: 'center', maxWidth: 520 }}>
          <SchoolOutlined sx={{ fontSize: 44, color: c.label }} />
          <Typography sx={{ fontWeight: 700, fontSize: 23, mt: 1 }}>{t.readyTitle}</Typography>
          <Typography sx={{ color: c.label, fontSize: 15, mt: 1, mb: 2.5, lineHeight: 1.6 }}>{t.readyBody}</Typography>
          <Button variant="contained" size="large" disabled={busy} onClick={() => setConfirm(true)} sx={{ bgcolor: c.dark, px: 4, py: 1.4, fontSize: 16, '&:hover': { bgcolor: '#000' } }}>{t.start}</Button>
          <Box sx={{ mt: 2, mb: 2 }}>
            <Button onClick={onInstructions} sx={{ color: c.text }}>{t.instructions}</Button>
          </Box>
          <LangSwitch lang={lang} onLang={onLang} />
        </Box>
        <StartDialog open={confirm} state={state} lang={lang} busy={busy} onCancel={() => setConfirm(false)} onStart={() => { setConfirm(false); onStart(); }} />
      </Box>
    );
  }
  return (
    <Box dir={lang === 'ar' ? 'rtl' : 'ltr'} sx={{ flex: 1, display: 'grid', placeItems: 'center', p: 2, overflowY: 'auto' }}>
      <Box sx={{ textAlign: 'center', maxWidth: 500 }}>
        <SchoolOutlined sx={{ fontSize: 44, color: c.label }} />
        <Typography sx={{ fontWeight: 700, fontSize: 21, mt: 1 }}>{t.practiceTitle}</Typography>
        <Typography sx={{ color: c.label, fontSize: 14.5, mt: 0.75, mb: 2.25, lineHeight: 1.6 }}>{tourDone ? t.practiceBody : t.practiceTour}</Typography>
        <Box sx={{ display: 'flex', gap: 1.25, justifyContent: 'center', flexWrap: 'wrap', mb: 2 }}>
          {tourDone ? (
            <Button variant="outlined" disabled={busy} onClick={onPractice} startIcon={busy ? <CircularProgress size={16} color="inherit" /> : null} sx={{ color: c.text, borderColor: c.line, px: 2.5, py: 1 }}>{t.practiceButton}</Button>
          ) : (
            <Button variant="contained" onClick={onTour} sx={{ bgcolor: c.dark, px: 2.5, py: 1, '&:hover': { bgcolor: '#000' } }}>{t.tourButton}</Button>
          )}
          <Button variant="outlined" onClick={onInstructions} sx={{ color: c.text, borderColor: c.line, px: 2.5, py: 1 }}>{t.instructions}</Button>
        </Box>
        {/* The main way forward once the tour is done: practice is optional, the assessment is not. */}
        {tourDone && onStart && (
          <Box sx={{ border: `1px solid ${c.line}`, borderRadius: 3, p: 2, mb: 2, bgcolor: c.soft }}>
            <Typography sx={{ fontSize: 14.5, mb: 1.25, lineHeight: 1.6 }}>{t.practiceReady}</Typography>
            <Button variant="contained" size="large" disabled={busy} onClick={() => setConfirm(true)} sx={{ bgcolor: c.dark, px: 3, '&:hover': { bgcolor: '#000' } }}>{t.start}</Button>
          </Box>
        )}
        <LangSwitch lang={lang} onLang={onLang} />
      </Box>
      <StartDialog open={confirm} state={state} lang={lang} busy={busy} onCancel={() => setConfirm(false)} onStart={() => { setConfirm(false); onStart(); }} />
    </Box>
  );
}

// Above a practice ticket: a reminder that it does not count, with the way to start.
export function PracticeBar({ state, lang, busy, onStart }) {
  const t = guideText(lang);
  const [confirm, setConfirm] = useState(false);
  return (
    <Box dir={lang === 'ar' ? 'rtl' : 'ltr'} sx={{ display: 'flex', alignItems: 'center', gap: 1.5, flexWrap: 'wrap', px: 2, py: 1, bgcolor: c.orangeBg, color: c.text, borderBottom: `1px solid ${c.line}`, flex: 'none' }}>
      <Typography sx={{ fontSize: 14, flex: 1, minWidth: 220 }}>{t.practiceNote}</Typography>
      <Button size="small" variant="contained" disabled={busy} onClick={() => setConfirm(true)} sx={{ bgcolor: c.dark, whiteSpace: 'nowrap', '&:hover': { bgcolor: '#000' } }}>{t.start}</Button>
      <StartDialog open={confirm} state={state} lang={lang} busy={busy} onCancel={() => setConfirm(false)} onStart={() => { setConfirm(false); onStart(); }} />
    </Box>
  );
}

const fmt = (ms) => {
  const s = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = String(s % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${sec}` : `${m}:${sec}`;
};

// The strip in the CRM header: practice with a start button, or progress and time left.
export function AssessmentBar({ state, practice, tourDone, busy = false, lang, offset, onInstructions, onStart }) {
  const t = guideText(lang);
  const now = useNow() + offset;
  const [confirm, setConfirm] = useState(false);
  const left = state.endsAt ? Date.parse(state.endsAt) - now : null;
  useEffect(() => {
    if (!practice) setConfirm(false);
  }, [practice]);
  if (practice) {
    return (
      <Box dir={lang === 'ar' ? 'rtl' : 'ltr'} sx={{ display: 'flex', alignItems: 'center', gap: 1, px: 1, flex: 'none' }}>
        <Box sx={{ bgcolor: c.orangeBg, color: c.orange, fontWeight: 600, fontSize: 12.5, borderRadius: 1.5, px: 1, py: 0.4, whiteSpace: 'nowrap' }}>{t.practice}</Box>
        <Button size="small" onClick={onInstructions} sx={{ color: c.text, minWidth: 0 }}>{t.instructions}</Button>
        <Button size="small" variant="contained" disabled={!tourDone || busy} onClick={() => setConfirm(true)} sx={{ bgcolor: c.dark, whiteSpace: 'nowrap', '&:hover': { bgcolor: '#000' } }}>{t.start}</Button>
        <StartDialog open={confirm} state={state} lang={lang} busy={busy} onCancel={() => setConfirm(false)} onStart={() => { setConfirm(false); onStart(); }} />
      </Box>
    );
  }
  return (
    <Box dir={lang === 'ar' ? 'rtl' : 'ltr'} sx={{ display: 'flex', alignItems: 'center', gap: 1, px: 1, flex: 'none' }}>
      <Typography sx={{ fontSize: 13.5, fontWeight: 600, whiteSpace: 'nowrap' }}>{t.ticketOf(state)}</Typography>
      {left !== null && (
        <Box sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.4, bgcolor: left < 300000 ? c.redBg : c.soft, color: left < 300000 ? c.red : c.text, borderRadius: 1.5, px: 0.75, height: 26, fontSize: 13, fontWeight: 600, fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' }}>
          <ScheduleOutlined sx={{ fontSize: 15 }} /> {fmt(left)} {t.left}
        </Box>
      )}
      <Button size="small" onClick={onInstructions} sx={{ color: c.text, minWidth: 0 }}>{t.instructions}</Button>
    </Box>
  );
}
