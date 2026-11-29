// tour.jsx: the guided tours of the CRM and the Knowledge Hub. The steps are in tourText.js, in
// English and Arabic.
// The CRM tour runs before the assessment: it must be finished before the candidate can start, and a
// practice ticket fills the screen meanwhile. The first run cannot be skipped. At the end the candidate
// can run it once more, and that run can be skipped. On a later sign-in they are asked once whether to
// see it again, and after that it is never offered.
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

const UI = {
  en: { of: (i, n) => `${i} of ${n}`, skip: 'Skip tour', repeat: 'Run it once more', back: 'Back', next: 'Next', done: 'Done', label: 'Guided tour',
    offerTitle: 'See the tour again?', offer: (page) => `A short walk through ${page === 'kb' ? 'the Knowledge Hub' : 'the CRM'}. This is the last time it will be offered.`, no: 'No, thanks', yes: 'Show the tour' },
  ar: { of: (i, n) => `${i} من ${n}`, skip: 'تخطَّ الجولة', repeat: 'أعد الجولة مرة أخرى', back: 'السابق', next: 'التالي', done: 'تم', label: 'جولة إرشادية',
    offerTitle: 'هل تريد مشاهدة الجولة مرة أخرى؟', offer: (page) => `جولة قصيرة في ${page === 'kb' ? 'مركز المعرفة' : 'نظام إدارة العملاء'}. هذه آخر مرة تُعرض فيها.`, no: 'لا، شكرًا', yes: 'اعرض الجولة' },
};
const ui = (lang) => UI[lang === 'ar' ? 'ar' : 'en'];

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
export function Tour({ steps, onClose, onRepeat, doneLabel, canSkip = true, lang = 'en' }) {
  const u = ui(lang);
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
    <Box role="dialog" aria-modal="true" aria-label={u.label} sx={{ position: 'fixed', inset: 0, zIndex: 2000 }}>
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
      {/* The card scrolls inside the screen, so Next is always reachable on a short screen. */}
      <Paper elevation={10} dir={lang === 'ar' ? 'rtl' : 'ltr'} sx={{ position: 'absolute', top: pos.top, left: pos.left, width: pos.width, maxHeight: `calc(100vh - ${pos.top}px - 16px)`, overflowY: 'auto', borderRadius: 3, p: 2.25 }}>
        <Typography sx={{ fontSize: 12.5, color: '#777', mb: 0.5 }}>{u.of(i + 1, steps.length)}</Typography>
        <Typography sx={{ fontWeight: 600, fontSize: 16.5, mb: 0.75 }}>{step.title}</Typography>
        <Typography sx={{ fontSize: 14.5, lineHeight: 1.5, whiteSpace: 'pre-line' }}>{step.body}</Typography>
        <Box sx={{ display: 'flex', alignItems: 'center', mt: 2, gap: 1, flexWrap: 'wrap' }}>
          {!last && canSkip && <Button onClick={onClose} sx={{ color: '#666', px: 1, minWidth: 0 }}>{u.skip}</Button>}
          {last && onRepeat && (
            <Button onClick={() => { setI(0); onRepeat(); }} sx={{ color: DARK, px: 1, minWidth: 0 }}>{u.repeat}</Button>
          )}
          <Box sx={{ flex: 1 }} />
          {i > 0 && <Button onClick={() => setI(i - 1)} sx={{ color: DARK }}>{u.back}</Button>}
          <Button variant="contained" autoFocus onClick={() => (last ? onClose() : setI(i + 1))} sx={{ bgcolor: DARK, '&:hover': { bgcolor: '#000' } }}>
            {last ? doneLabel ?? u.done : u.next}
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
export function TourHost({ page, steps, ready, onRunning, onFirstRunDone, doneLabel, isAdmin = false, startSignal = 0, lang = 'en' }) {
  const u = ui(lang);
  const [mode, setMode] = useState(null);
  const [running, setRunning] = useState(false);
  const [offer, setOffer] = useState(false);
  const [repeatable, setRepeatable] = useState(false);
  // The first run must be walked through. A repeat, or the run offered on a later sign-in, can be skipped.
  const [skippable, setSkippable] = useState(true);
  const firstRun = useRef(false);
  const [firstActive, setFirstActive] = useState(false);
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

  // The buttons that send a signal show only while the server still counts the tour as not done, for
  // example when the "done" request was lost. Running it again posts "done" again.
  useEffect(() => {
    if (startSignal > 0 && !running) startFirstRun();
    // Only a new signal starts a run.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [startSignal]);

  const finishFirstRun = () => {
    if (!firstRun.current) return;
    firstRun.current = false;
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
      {running && <Tour steps={steps} onClose={close} onRepeat={repeatable ? repeat : null} doneLabel={doneLabel} canSkip={skippable} lang={lang} />}
      <Dialog open={offer} onClose={() => answer(false)} maxWidth="xs" fullWidth dir={lang === 'ar' ? 'rtl' : 'ltr'}>
        <DialogTitle sx={{ fontWeight: 600 }}>{u.offerTitle}</DialogTitle>
        <DialogContent>
          <Typography sx={{ fontSize: 14.5 }}>{u.offer(page)}</Typography>
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2 }}>
          <Button onClick={() => answer(false)} sx={{ color: DARK }}>{u.no}</Button>
          <Button variant="contained" onClick={() => answer(true)} sx={{ bgcolor: DARK, '&:hover': { bgcolor: '#000' } }}>{u.yes}</Button>
        </DialogActions>
      </Dialog>
    </>
  );
}
