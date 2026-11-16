// tour.jsx: the guided tours of the CRM and the Knowledge Hub.
// The CRM tour runs before handling begins: no ticket arrives until it is finished, and a practice
// ticket fills the screen meanwhile. The first run cannot be skipped. At the end the trainee can run
// it once more, and that run can be skipped. On a later sign-in they are asked once whether to see it
// again, and after that it is never offered.
// An admin can preview a tour by adding ?tour=1 to the URL.
import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import Box from '@mui/material/Box';
import Paper from '@mui/material/Paper';
import Typography from '@mui/material/Typography';
import Button from '@mui/material/Button';
import Dialog from '@mui/material/Dialog';
import DialogTitle from '@mui/material/DialogTitle';
import DialogContent from '@mui/material/DialogContent';
import DialogActions from '@mui/material/DialogActions';
import { api } from './api.js';

const DARK = '#1F1F1F';
const PAD = 6;
const CARD_W = 340;

// The first element for a target that is actually on screen. Hidden ticket tabs share the same
// targets but have no size.
function findTarget(selector) {
  if (!selector) return null;
  for (const el of document.querySelectorAll(selector)) {
    const r = el.getBoundingClientRect();
    if (r.width > 0 && r.height > 0) return el;
  }
  return null;
}

function cardPosition(rect) {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const width = Math.min(CARD_W, vw - 32);
  if (!rect) return { width, left: (vw - width) / 2, top: Math.max(16, vh / 2 - 120) };
  const left = Math.min(Math.max(16, rect.left + rect.width / 2 - width / 2), vw - width - 16);
  const below = rect.bottom + PAD + 12;
  if (below + 220 < vh) return { width, left, top: below };
  const above = rect.top - PAD - 12 - 220;
  if (above > 16) return { width, left, top: above };
  // Large targets such as a whole panel: put the card inside, near the top.
  return { width, left, top: Math.max(16, Math.min(rect.top + 16, vh - 240)) };
}

// onRepeat, when given, offers "Run the tour once more" on the last step. canSkip false hides
// "Skip tour" and ignores Escape, so the steps must be walked to the end.
export function Tour({ steps, onClose, onRepeat, doneLabel = 'Done', canSkip = true }) {
  const [i, setI] = useState(0);
  const [rect, setRect] = useState(null);
  const step = steps[i];
  const last = i === steps.length - 1;

  const measure = useCallback(() => {
    const el = findTarget(step?.target);
    if (!el) return setRect(null);
    const r = el.getBoundingClientRect();
    setRect({ top: r.top, left: r.left, width: r.width, height: r.height, bottom: r.bottom });
  }, [step]);

  // A step can open a tab first, so the trainee sees what it describes.
  useLayoutEffect(() => {
    if (step?.click) findTarget(step.click)?.click();
    const t = setTimeout(() => {
      findTarget(step?.target)?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      measure();
    }, step?.click ? 120 : 0);
    return () => clearTimeout(t);
  }, [measure, step]);

  useEffect(() => {
    window.addEventListener('resize', measure);
    const timer = setInterval(measure, 500);
    return () => {
      window.removeEventListener('resize', measure);
      clearInterval(timer);
    };
  }, [measure]);

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape' && canSkip) onClose();
      if (e.key === 'ArrowRight') setI((n) => Math.min(n + 1, steps.length - 1));
      if (e.key === 'ArrowLeft') setI((n) => Math.max(n - 1, 0));
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, steps.length, canSkip]);

  if (!step) return null;
  const pos = cardPosition(rect);
  return (
    <Box role="dialog" aria-modal="true" aria-label="Guided tour" sx={{ position: 'fixed', inset: 0, zIndex: 2000 }} dir="ltr">
      {/* Blocks clicks on the page while the tour is open. */}
      <Box sx={{ position: 'absolute', inset: 0, bgcolor: rect ? 'transparent' : 'rgba(15,15,20,.6)' }} />
      {rect && (
        <Box
          sx={{
            position: 'absolute', top: rect.top - PAD, left: rect.left - PAD, width: rect.width + PAD * 2, height: rect.height + PAD * 2,
            borderRadius: 2.5, boxShadow: '0 0 0 9999px rgba(15,15,20,.6)', outline: '2px solid #fff', pointerEvents: 'none', transition: 'all .2s ease',
          }}
        />
      )}
      <Paper elevation={10} sx={{ position: 'absolute', top: pos.top, left: pos.left, width: pos.width, borderRadius: 3, p: 2.25 }}>
        <Typography sx={{ fontSize: 12.5, color: '#777', mb: 0.5 }}>{i + 1} of {steps.length}</Typography>
        <Typography sx={{ fontWeight: 600, fontSize: 16.5, mb: 0.75 }}>{step.title}</Typography>
        <Typography sx={{ fontSize: 14.5, lineHeight: 1.5, whiteSpace: 'pre-line' }}>{step.body}</Typography>
        <Box sx={{ display: 'flex', alignItems: 'center', mt: 2, gap: 1, flexWrap: 'wrap' }}>
          {!last && canSkip && <Button onClick={onClose} sx={{ color: '#666', px: 1, minWidth: 0 }}>Skip tour</Button>}
          {last && onRepeat && (
            <Button onClick={() => { setI(0); onRepeat(); }} sx={{ color: DARK, px: 1, minWidth: 0 }}>Run it once more</Button>
          )}
          <Box sx={{ flex: 1 }} />
          {i > 0 && <Button onClick={() => setI(i - 1)} sx={{ color: DARK }}>Back</Button>}
          <Button variant="contained" autoFocus onClick={() => (last ? onClose() : setI(i + 1))} sx={{ bgcolor: DARK, '&:hover': { bgcolor: '#000' } }}>
            {last ? doneLabel : 'Next'}
          </Button>
        </Box>
      </Paper>
    </Box>
  );
}

// Runs the tour for a page once `ready` is true, as the server allows (see /api/tour in
// server/app.js). onRunning reports whether the tour is on screen, so the CRM shows the practice
// ticket under it. Bumping startSignal starts the mandatory first run by hand, for when it did not
// start on its own. ?tour=1 previews a tour, for admins only, and records nothing.
// onRunning(running, firstRun) also says whether this is the mandatory first run. onFirstRunDone runs
// when it ends, so the CRM can drop its "take the tour" screen at once.
export function TourHost({ page, steps, ready, onRunning, onFirstRunDone, doneLabel, isAdmin = false, startSignal = 0 }) {
  const [mode, setMode] = useState(null);
  const [running, setRunning] = useState(false);
  const [offer, setOffer] = useState(false);
  const [repeatable, setRepeatable] = useState(false);
  // The first run must be walked through. A repeat, or the run offered on a later sign-in, can be skipped.
  const [skippable, setSkippable] = useState(true);
  const firstRun = useRef(false);
  const [firstActive, setFirstActive] = useState(false);
  const firstDone = useRef(false);
  const started = useRef(false);

  // Retried a few times, so one failed request does not leave the trainee without their tour.
  useEffect(() => {
    let stop = false;
    let tries = 0;
    const load = () =>
      api.get(`/api/tour/${page}`).then((d) => !stop && setMode(d.mode)).catch(() => {
        tries += 1;
        if (!stop && tries < 5) setTimeout(load, 4000);
      });
    load();
    return () => {
      stop = true;
    };
  }, [page]);

  useEffect(() => {
    onRunning?.(running, firstActive);
  }, [running, firstActive, onRunning]);

  // Retried, because a lost 'done' would hold tickets and a lost 'offered' would offer a third run.
  const post = useCallback((what) => {
    const attempt = (n) => api.post(`/api/tour/${page}/${what}`).catch(() => n < 4 && setTimeout(() => attempt(n + 1), 1500 * n));
    attempt(1);
  }, [page]);
  const startFirstRun = useCallback(() => {
    started.current = true;
    firstRun.current = true;
    setFirstActive(true);
    post('seen');
    setSkippable(false);
    setRepeatable(true);
    setRunning(true);
  }, [post]);

  useEffect(() => {
    if (!ready || started.current) return;
    const preview = isAdmin && new URLSearchParams(window.location.search).get('tour') === '1';
    if (preview) {
      started.current = true;
      setRunning(true);
    } else if (mode === 'auto') {
      startFirstRun();
    } else if (mode === 'offer') {
      started.current = true;
      setOffer(true);
    }
  }, [ready, mode, isAdmin, startFirstRun]);

  useEffect(() => {
    if (startSignal > 0 && !running && !firstDone.current) startFirstRun();
    // Only a new signal starts a run.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [startSignal]);

  const finishFirstRun = () => {
    if (!firstRun.current) return;
    firstRun.current = false;
    firstDone.current = true;
    setFirstActive(false);
    // For the CRM, tickets start arriving after this.
    post('done');
    onFirstRunDone?.();
  };
  const close = () => {
    setRunning(false);
    finishFirstRun();
  };
  // "Run it once more" at the end of the first run: the first run is done, and the one extra run
  // is used up, so it is not offered again on a later sign-in.
  const repeat = () => {
    finishFirstRun();
    post('offered');
    setRepeatable(false);
    setSkippable(true);
  };
  const answer = (yes) => {
    setOffer(false);
    post('offered');
    setSkippable(true);
    if (yes) setRunning(true);
  };

  return (
    <>
      {running && <Tour steps={steps} onClose={close} onRepeat={repeatable ? repeat : null} doneLabel={doneLabel} canSkip={skippable} />}
      <Dialog open={offer} onClose={() => answer(false)} maxWidth="xs" fullWidth>
        <DialogTitle sx={{ fontWeight: 600 }}>See the tour again?</DialogTitle>
        <DialogContent>
          <Typography sx={{ fontSize: 14.5 }}>
            A short walk through {page === 'kb' ? 'the Knowledge Hub' : 'the CRM'}. This is the last time it will be offered.
          </Typography>
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2 }}>
          <Button onClick={() => answer(false)} sx={{ color: DARK }}>No, thanks</Button>
          <Button variant="contained" onClick={() => answer(true)} sx={{ bgcolor: DARK, '&:hover': { bgcolor: '#000' } }}>Show the tour</Button>
        </DialogActions>
      </Dialog>
    </>
  );
}

export const CRM_TOUR = [
  {
    title: 'Welcome to the CRM',
    body: 'A short tour before your first customer. The ticket on screen is a practice ticket, so nothing you see here counts.\n\nThen real customers keep coming to you on their own, a few minutes apart, up to three at once. When you finish one, the next can arrive soon after.',
  },
  { target: '[data-tour="ticket-tab"]', title: 'One tab, one customer', body: 'Each tab at the top is a separate customer. A red dot means they wrote something you have not read yet. Each ticket also has its own link.' },
  { target: '[data-tour="timer"]', title: 'Customer waiting', body: 'This timer appears when the customer writes and you have not replied yet. It counts from their first unanswered message, turns orange after 2 minutes and red after 4, and disappears when you reply.' },
  { target: '[data-tour="stage"]', title: 'Ticket status', body: 'Change the status here. Pending and Hold keep the ticket with you. Resolved, Closed or Escalated finish it and close the chat, so finish only when the customer is fully handled.' },
  { target: '[data-tour="chat"]', title: 'The conversation', body: 'The chat or email with the customer. Grey lines are system events, which you can hide with the filter button.\n\nSome tickets are handovers: the customer came back after another agent resolved the ticket. A summary, the earlier conversation and the notes are at the top. Read them first.' },
  { target: '[data-tour="composer"]', title: 'Reply or add a note', body: 'Chat goes to the customer. Note is internal, and the customer never sees it.\n\nEmail customers do not write back, so answer everything in one complete email.' },
  { title: 'Automatic messages', body: 'When a chat is assigned to you, the CRM greets the customer in your name. If you have not written within 3 minutes, it sends one "still working on your request" message for you.\n\nThese count as replies, but they do not answer the customer. Reply yourself as soon as you can.' },
  { click: '[data-tour="tab-ticket"]', target: '[data-tour="right-pane"]', title: 'Ticket tab', body: 'The pipeline, status, escalation fields, and the customer and agent linked to this ticket.' },
  { click: '[data-tour="tab-products"]', target: '[data-tour="right-pane"]', title: 'Products', body: 'Every order with its plan and status. Click an order to open it in its own tab, with the installments, receipt and merchant details.' },
  { click: '[data-tour="tab-events"]', target: '[data-tour="right-pane"]', title: 'Events', body: 'Everything that happened on the account, newest first: payments, refunds, rejections, extensions and disputes. Filter by category or date, or search, and click an event for its details. Most answers start here.' },
  { click: '[data-tour="tab-personal"]', target: '[data-tour="right-pane"]', title: 'Personal information', body: 'Profile, ID, saved cards, wallet, and any restriction on the account, such as a block.' },
  { click: '[data-tour="tab-ticket"]', target: '[data-tour="helper"]', title: 'Helper', body: 'Procedures live here: extensions, payment links, virtual IBAN, wallet top-up, blocking an account, fraud cases, escalations and technical issues.' },
  { target: '[data-tour="kb-button"]', title: 'Knowledge Hub', body: 'Opens the knowledge base in a new tab. Check the article before you give a rule, fee or time frame.\n\n"Ask the Knowledge Hub" answers questions from the articles. It cannot see the customer, so you still investigate here and choose the resolution. "How to Use the CRM" sums up this tour.' },
  { target: '[data-tour="bell"]', title: 'New messages', body: 'Shows how many tabs have unread messages. Click it to jump to the next one.' },
  { title: 'You are ready', body: 'Your first customer will be assigned once you start. Investigate, check the Knowledge Hub, reply, then set the right status.' },
];

export const KB_TOUR = [
  { title: 'Welcome to the Knowledge Hub', body: 'Every rule, fee and time frame you give a customer comes from here.' },
  { target: '[data-tour="kb-search"]', title: 'Search', body: 'Type what the customer is asking about, in English or Arabic. Results show the matching part of each article.' },
  { target: '[data-tour="kb-ask"]', title: 'Ask the Knowledge Hub', body: 'Ask a question in your own words and get a short answer from the articles, with links to them.\n\nIt cannot see the customer\'s account. When the answer depends on the customer, it tells you what to check in the CRM.' },
  { target: '[data-tour="kb-lang"]', title: 'Language', body: 'Switch the articles between English and Arabic.' },
  { target: '[data-tour="kb-categories"]', title: 'Browse by topic', body: 'Articles are grouped by product and process. "How to Use the CRM" under Getting Started explains the CRM.' },
  { title: 'Inside an article', body: 'Each article starts with what customers say when it applies, then the steps to follow. Use "Search in this article" to jump to a word, and the related articles at the end for connected cases.' },
];
