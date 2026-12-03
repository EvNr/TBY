// Crm: the agent workspace. Each top tab is one independent customer.
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import Box from '@mui/material/Box';
import Typography from '@mui/material/Typography';
import IconButton from '@mui/material/IconButton';
import Button from '@mui/material/Button';
import Tooltip from '@mui/material/Tooltip';
import Menu from '@mui/material/Menu';
import MenuItem from '@mui/material/MenuItem';
import Tabs from '@mui/material/Tabs';
import Tab from '@mui/material/Tab';
import Badge from '@mui/material/Badge';
import Dialog from '@mui/material/Dialog';
import DialogTitle from '@mui/material/DialogTitle';
import DialogContent from '@mui/material/DialogContent';
import DialogActions from '@mui/material/DialogActions';
import Alert from '@mui/material/Alert';
import Snackbar from '@mui/material/Snackbar';
import CircularProgress from '@mui/material/CircularProgress';
import ExpandMore from '@mui/icons-material/ExpandMore';
import AddOutlined from '@mui/icons-material/AddOutlined';
import NotificationsNoneOutlined from '@mui/icons-material/NotificationsNoneOutlined';
import MenuBookOutlined from '@mui/icons-material/MenuBookOutlined';
import ScheduleOutlined from '@mui/icons-material/ScheduleOutlined';
import SyncOutlined from '@mui/icons-material/SyncOutlined';
import CloseOutlined from '@mui/icons-material/CloseOutlined';
import ConfirmationNumberOutlined from '@mui/icons-material/ConfirmationNumberOutlined';
import { c } from '../theme.js';
import { api, logActivity, setActivityPaused } from '../api.js';
import { MarketProvider, fmtClock, fmtDmyTime, useNow } from '../crm/common.jsx';
import ChatPanel from '../crm/ChatPanel.jsx';
import EventsPanel from '../crm/EventsPanel.jsx';
import { DetailsTab, PIPELINE, ProductsTab, TicketTab } from '../crm/TicketDetailsTabs.jsx';
import { OrderTab, PersonalTab } from '../crm/PersonalAndOrderTabs.jsx';
import EvaluationTab from '../crm/EvaluationTab.jsx';
import Helper from '../crm/Helper.jsx';
import { TourHost } from '../tour.jsx';
import { crmTour } from '../tourText.js';
import { AssessmentBar, FinishedScreen, InstructionsScreen, PracticeBar, PracticePanel, guideText, readGuideLang, saveGuideLang } from './Instructions.jsx';

const FINISH = new Set(['RE', 'CL', 'ES']);

// The first customer message the agent has not answered yet. Later customer messages do not restart
// the wait. Any agent message, automated ones included, answers it.
function waitingSince(ticket) {
  if (ticket.status !== 'open') return null;
  const chat = ticket.conversation.filter((m) => m.role === 'customer' || m.role === 'agent');
  let i = chat.length;
  while (i > 0 && chat[i - 1].role === 'customer' && !chat[i - 1].prior) i -= 1;
  return chat[i] ? Date.parse(chat[i].ts) : null;
}

// Shows only while the customer is waiting for a reply, counting from their first unanswered message.
function TicketTimer({ ticket, offset }) {
  const now = useNow() + offset;
  const since = waitingSince(ticket);
  if (since === null) return null;
  const waiting = Math.max(0, now - since);
  const tone = waiting > 240000 ? [c.redBg, c.red] : waiting > 120000 ? [c.orangeBg, c.orange] : [c.soft, c.text];
  return (
    <Tooltip title="Customer waiting for your reply" arrow>
      <Box data-testid="ticket-timer" data-tour="timer" sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.4, bgcolor: tone[0], color: tone[1], borderRadius: 1.5, px: 0.75, height: 26, fontSize: 13, fontWeight: 600, fontVariantNumeric: 'tabular-nums' }}>
        <ScheduleOutlined sx={{ fontSize: 15 }} />
        {fmtClock(waiting)}
      </Box>
    </Tooltip>
  );
}

function TopTab({ ticket, active, unread, offset, onSelect, onStageMenu, onDismiss, simple }) {
  const done = ticket.status === 'graded';
  const el = useRef(null);
  useEffect(() => {
    if (active) el.current?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [active]);
  return (
    <Box
      ref={el}
      data-tour={active ? 'ticket-tab' : undefined}
      onClick={onSelect}
      sx={{ position: 'relative', display: 'flex', alignItems: 'center', gap: 0.75, px: 1.5, height: 44, borderRight: `1px solid ${c.line}`, cursor: 'pointer', bgcolor: active ? '#fff' : 'transparent', opacity: active ? 1 : 0.75, flex: 'none' }}
    >
      {unread && <Box aria-label="New message" sx={{ position: 'absolute', top: 5, left: 6, width: 8, height: 8, borderRadius: '50%', bgcolor: c.red }} />}
      <Typography noWrap sx={{ fontSize: 14.5, maxWidth: 130 }}>
        <Box component="span" sx={{ display: { xs: 'none', lg: 'inline' } }}>{ticket.practice ? 'Practice chat' : ticket.channel === 'email' ? 'Email ticket' : 'Open session chat'}</Box>
        <Box component="span" sx={{ display: { xs: 'inline', lg: 'none' } }}>{ticket.practice ? 'Practice' : ticket.channel === 'email' ? 'Email' : 'Chat'}</Box>
      </Typography>
      {!simple && <Box sx={{ bgcolor: c.genChip, color: '#fff', fontWeight: 600, fontSize: 12.5, borderRadius: 1.25, px: 0.75, height: 26, lineHeight: '26px', '@media (max-width:1439.95px)': { display: 'none' } }}>Gen..</Box>}
      <Box sx={{ bgcolor: c.soft, borderRadius: 1.25, px: 0.9, height: 26, lineHeight: '26px', fontSize: 13 }}>{ticket.stageLabel}</Box>
      {ticket.status === 'open' && (
        <IconButton size="small" aria-label="Change ticket status" data-tour={active ? 'stage' : undefined} onClick={(e) => { e.stopPropagation(); onStageMenu(e.currentTarget); }} sx={{ p: 0.25 }}>
          <ExpandMore sx={{ fontSize: 19 }} />
        </IconButton>
      )}
      <TicketTimer ticket={ticket} offset={offset} />
      {done && (
        <Tooltip title="Close this ticket" arrow>
          <IconButton size="small" aria-label="Close this ticket" onClick={(e) => { e.stopPropagation(); onDismiss(); }} sx={{ p: 0.25 }}>
            <CloseOutlined sx={{ fontSize: 17 }} />
          </IconButton>
        </Tooltip>
      )}
    </Box>
  );
}

const paneTabSx = {
  minHeight: 44, height: 44, textTransform: 'none', fontSize: 14.5, fontWeight: 500, color: c.label, px: 2,
  borderRadius: '14px 14px 0 0',
  '&.Mui-selected': { color: c.text, bgcolor: '#fff' },
};

function RightPane({ ticket, user, onTicket, onPickStage, onError, helperFormRequest, tab, setTab, orders, setOrders, simple }) {
  const cust = ticket.account.customer;
  // Panes stay mounted after their first visit, so filters and scroll survive switching tabs.
  const visited = useRef(new Set());
  visited.current.add(tab);
  const pane = (key, node) =>
    visited.current.has(key) ? (
      <Box key={key} sx={{ display: tab === key ? 'block' : 'none', height: '100%', minHeight: 0 }}>
        {node}
      </Box>
    ) : null;
  const openOrder = useCallback(
    (p) => {
      setOrders((o) => (o.includes(p.id) ? o : [...o, p.id]));
      setTab(`order:${p.id}`);
      logActivity(ticket.id, 'order_open', `${p.merchant.name} order`);
    },
    [setOrders, setTab, ticket.id],
  );
  const onProcedure = async (name, params) => {
    try {
      const d = await api.post(`/api/tickets/${ticket.id}/procedure`, { name, params });
      onTicket(d.ticket);
    } catch (err) {
      onError(err.message);
    }
  };
  const orderTabs = orders.map((id) => ticket.account.purchases.find((p) => p.id === id)).filter(Boolean);
  const LABELS = { ticket: 'Ticket', details: 'Details', products: 'Products', events: 'Events', personal: 'Personal information', evaluation: 'Evaluation' };
  const change = (_, value) => {
    if (value === 'customer') return;
    setTab(value);
    if (LABELS[value] && value !== 'evaluation') logActivity(ticket.id, 'tab_open', LABELS[value]);
    if (value.startsWith('order:')) {
      const p = ticket.account.purchases.find((x) => x.id === value.slice(6));
      if (p) logActivity(ticket.id, 'order_open', `${p.merchant.name} order`);
    }
  };
  const openOrderById = (id) => {
    const p = ticket.account.purchases.find((x) => x.id === id);
    if (p) openOrder(p);
  };
  // Only admins see evaluations. A trainee's ticket leaves the screen when it is finished.
  const showEval = user.role === 'admin' && ticket.status !== 'open';

  return (
    <Box data-tour="right-pane" sx={{ display: 'flex', flexDirection: 'column', minHeight: 0, minWidth: 0, height: '100%' }}>
      <Tabs
        value={tab}
        onChange={change}
        variant="scrollable"
        scrollButtons="auto"
        aria-label="Ticket and customer sections"
        data-tour="pane-tabs"
        sx={{ minHeight: 44, flex: 'none', bgcolor: c.strip, borderRadius: '14px 14px 0 0', '& .MuiTabs-indicator': { display: 'none' }, '& .MuiTabs-scrollButtons': { width: 28 } }}
      >
        {!simple && <Tab value="ticket" label="Ticket" data-tour="tab-ticket" sx={paneTabSx} />}
        {!simple && (
          <Tab
            value="customer"
            disableRipple
            sx={{ ...paneTabSx, cursor: 'default', px: 0.75, opacity: '1 !important' }}
            label={
              <Box sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.5, bgcolor: '#fff', borderRadius: 1.5, px: 1, py: 0.25, color: c.label }}>
                <SyncOutlined sx={{ fontSize: 16 }} />
                Customer:&nbsp;<Box component="span" sx={{ color: c.text, maxWidth: 110, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{cust.name}</Box>
              </Box>
            }
          />
        )}
        <Tab value="details" label="Details" data-tour="tab-details" sx={paneTabSx} />
        <Tab value="products" label="Products" data-tour="tab-products" sx={paneTabSx} />
        <Tab value="events" label="Events" data-tour="tab-events" sx={paneTabSx} />
        <Tab value="personal" label="Personal information" data-tour="tab-personal" sx={paneTabSx} />
        {orderTabs.map((p) => (
          <Tab
            key={p.id}
            value={`order:${p.id}`}
            sx={paneTabSx}
            label={
              <Box sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.5 }}>
                <Box component="span" sx={{ maxWidth: 170, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{p.merchant.name} {p.planName}</Box>
                <CloseOutlined
                  aria-label={`Close ${p.merchant.name}`}
                  sx={{ fontSize: 15, color: c.label }}
                  onClick={(e) => {
                    e.stopPropagation();
                    setOrders((o) => o.filter((x) => x !== p.id));
                    visited.current.delete(`order:${p.id}`);
                    if (tab === `order:${p.id}`) setTab('products');
                  }}
                />
              </Box>
            }
          />
        ))}
        {showEval && <Tab value="evaluation" label="Evaluation" sx={{ ...paneTabSx, color: c.purple, fontWeight: 600 }} />}
      </Tabs>
      <Box sx={{ flex: 1, minHeight: 0, bgcolor: '#fff', borderRadius: '0 0 14px 14px', p: 2.5 }}>
        {!simple && pane('ticket', <TicketTab ticket={ticket} user={user} onPickStage={onPickStage} />)}
        {pane('details', <DetailsTab ticket={ticket} simple={simple} />)}
        {pane('products', <ProductsTab ticket={ticket} onOpenOrder={openOrder} />)}
        {pane(
          'events',
          <EventsPanel
            ticket={ticket}
            alwaysFilters
            simple={simple}
            onOpenOrder={openOrderById}
            onOpenProfile={() => {
              setTab('personal');
              logActivity(ticket.id, 'tab_open', LABELS.personal);
            }}
          />,
        )}
        {pane('personal', <PersonalTab ticket={ticket} onProcedure={onProcedure} simple={simple} />)}
        {orderTabs.map((p) => pane(`order:${p.id}`, <OrderTab key={p.id} ticket={ticket} purchase={p} onHelperForm={helperFormRequest} simple={simple} />))}
        {showEval && pane('evaluation', <EvaluationTab ticket={ticket} onTicket={onTicket} />)}
      </Box>
    </Box>
  );
}

function TicketView({ ticket, user, visible, reasons, onTicket, onPickStage, onError, simple }) {
  const [tab, setTab] = useState(simple ? 'products' : 'ticket');
  const [orders, setOrders] = useState([]);
  const [fullscreen, setFullscreen] = useState(false);
  const [externalForm, setExternalForm] = useState(null);
  const status = useRef(ticket.status);

  // When grading starts, jump to the Evaluation tab.
  useEffect(() => {
    if (status.current === 'open' && ticket.status !== 'open') {
      setTab('evaluation');
      setFullscreen(false);
    }
    status.current = ticket.status;
  }, [ticket.status]);

  // Products is on screen without a click, so record it like any other tab the candidate opened.
  // The tour's practice ticket has id 0 and is skipped, and logging is paused during the tour anyway.
  const loggedDefault = useRef(false);
  useEffect(() => {
    if (!simple || !visible || !ticket.id || loggedDefault.current) return;
    loggedDefault.current = true;
    logActivity(ticket.id, 'tab_open', 'Products');
  }, [simple, visible, ticket.id]);

  // Every amount, ID name, date and time on this ticket follows its own market.
  return (
    <MarketProvider ticket={ticket}>
    <Box sx={{ display: visible ? 'grid' : 'none', gridTemplateColumns: fullscreen ? '1fr' : 'minmax(340px, 34%) minmax(0, 1fr)', gap: 1.5, flex: 1, minHeight: 0, p: 1.25, pb: 2.5 }}>
      <ChatPanel ticket={ticket} user={user} visible={visible} onTicket={onTicket} fullscreen={fullscreen} onToggleFullscreen={() => setFullscreen((f) => !f)} simple={simple} />
      {!fullscreen && (
        <RightPane
          ticket={ticket}
          user={user}
          onTicket={onTicket}
          onPickStage={onPickStage}
          onError={onError}
          helperFormRequest={(key, preset) => setExternalForm({ key, preset })}
          tab={tab}
          setTab={setTab}
          orders={orders}
          setOrders={setOrders}
          simple={simple}
        />
      )}
      {visible && <Helper ticket={ticket} onTicket={onTicket} reasons={reasons} externalForm={externalForm} onExternalFormHandled={() => setExternalForm(null)} />}
    </Box>
    </MarketProvider>
  );
}

function MyResults({ open, onClose }) {
  const [rows, setRows] = useState(null);
  const [ticket, setTicket] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => {
    if (!open) return;
    setRows(null);
    setTicket(null);
    setError('');
    api.get('/api/my/results').then((d) => setRows(d.results)).catch((e) => setError(e.message));
  }, [open]);
  return (
    <Dialog open={open} onClose={onClose} fullWidth maxWidth="md">
      <DialogTitle sx={{ fontWeight: 600 }}>{ticket ? 'Evaluation' : 'My results'}</DialogTitle>
      <DialogContent sx={{ height: ticket ? '70vh' : 'auto' }}>
        {error && <Alert severity="error">{error}</Alert>}
        {!rows && !error && <CircularProgress size={24} />}
        {rows?.length === 0 && <Typography sx={{ color: c.label }}>No graded tickets yet.</Typography>}
        {ticket ? (
          <MarketProvider ticket={ticket}><EvaluationTab ticket={ticket} onTicket={setTicket} /></MarketProvider>
        ) : (
          rows?.map((r) => (
            <Box
              key={r.id}
              role="button"
              tabIndex={0}
              onClick={() => api.get(`/api/my/tickets/${r.id}`).then((d) => setTicket(d.ticket)).catch((e) => setError(e.message))}
              onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.click()}
              sx={{ display: 'flex', justifyContent: 'space-between', gap: 2, p: 1.25, borderRadius: 2, cursor: 'pointer', '&:hover': { bgcolor: c.soft } }}
            >
              <Box sx={{ minWidth: 0 }}>
                <Typography sx={{ fontSize: 14.5, fontWeight: 500 }}>{r.title}</Typography>
                <Typography sx={{ fontSize: 13, color: c.label }}>{fmtDmyTime(r.finishedAt)}, {r.mood}</Typography>
              </Box>
              <Typography sx={{ fontWeight: 700, fontSize: 17, flex: 'none' }}>{r.score}</Typography>
            </Box>
          ))
        )}
      </DialogContent>
      <DialogActions>
        {ticket && <Button onClick={() => setTicket(null)} sx={{ color: c.text }}>Back</Button>}
        <Button onClick={onClose} sx={{ color: c.text }}>Close</Button>
      </DialogActions>
    </Dialog>
  );
}

export default function Crm({ user, onSignedOut }) {
  const [tickets, setTickets] = useState(null);
  // The ticket in front is the one in the URL, /ticket/<its unique id>, like the real CRM.
  const { ref } = useParams();
  const navigate = useNavigate();
  // The query string is kept, so an admin's ?view=candidate preview survives moving between tickets.
  const openTicket = useCallback((t, replace = false) => navigate({ pathname: t ? `/ticket/${t.ref}` : '/', search: window.location.search }, { replace }), [navigate]);
  const activeId = tickets?.find((t) => t.ref === ref)?.id ?? null;
  const [maxTabs, setMaxTabs] = useState(4);
  const [offset, setOffset] = useState(0);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState('');
  const [userMenu, setUserMenu] = useState(null);
  const [stageMenu, setStageMenu] = useState(null);
  const [confirm, setConfirm] = useState(null);
  const [reasons, setReasons] = useState([]);
  const [resultsOpen, setResultsOpen] = useState(false);
  const [autoAssigned, setAutoAssigned] = useState(user.role !== 'admin');
  const [incoming, setIncoming] = useState(false);
  const [notice, setNotice] = useState(null);
  const [info, setInfo] = useState('');
  // While the CRM tour runs before any ticket has arrived, a practice ticket fills the screen.
  const [tourRunning, setTourRunning] = useState(false);
  const [practice, setPractice] = useState(null);
  const [tourStart, setTourStart] = useState(0);
  const [tourFirst, setTourFirst] = useState(false);
  // The candidate's assessment: practice before it starts, then progress and time left.
  const [assessment, setAssessment] = useState(null);
  const [guideLang, setGuideLangState] = useState(readGuideLang);
  const setGuideLang = useCallback((lang) => {
    setGuideLangState(lang);
    saveGuideLang(lang);
  }, []);
  // The instructions show first, before the assessment starts, and again from the header.
  const [showGuide, setShowGuide] = useState(false);
  const guideDecided = useRef(false);
  const [busyStart, setBusyStart] = useState(false);
  const onTourRunning = useCallback((running, first) => {
    setTourRunning(running);
    setTourFirst(Boolean(running && first));
  }, []);
  const isAdmin = user.role === 'admin';
  // The simplified view, for candidates. Admins can preview it with ?view=candidate.
  const [previewCandidate] = useState(() => new URLSearchParams(window.location.search).get('view') === 'candidate');
  const simple = !isAdmin || previewCandidate;
  const seen = useRef({});
  const finishedRefs = useRef(new Set());
  // Every ticket this page has shown. One that later disappears was finished, expired or put away.
  const seenRefs = useRef(new Set());
  // Tickets that arrive after the page loaded start unread, so a new customer is noticed.
  const loadedOnce = useRef(false);
  // Bumped by every change made from this page, so a poll that started earlier cannot overwrite it.
  const mutation = useRef(0);
  // Set by the poll loop. Asks for a check soon, for example right after the agent sends a message.
  const pollSoon = useRef(() => {});

  const refresh = useCallback(async () => {
    const seq = mutation.current;
    const d = await api.get('/api/tickets');
    // A change made from this page wins, so ask again soon instead of showing older data.
    if (seq !== mutation.current) return { tickets: [{ customerTyping: true }] };
    for (const t of d.tickets) seenRefs.current.add(t.ref);
    setTickets(d.tickets);
    setReasons(d.extensionReasons);
    setMaxTabs(d.maxOpenTabs);
    setAutoAssigned(Boolean(d.autoAssigned));
    setIncoming(Boolean(d.incoming));
    setNotice(d.notice ?? null);
    setAssessment(d.assessment ?? null);
    setOffset(Date.parse(d.serverNow) - Date.now());
    // Before the assessment starts, the candidate sees the instructions first.
    if (!guideDecided.current) {
      guideDecided.current = true;
      if (d.assessment && !d.assessment.started) setShowGuide(true);
    }
    return d;
  }, []);

  useEffect(() => {
    let stopped = false;
    let timer;
    let inFlight = false;
    let again = false;
    // Each poll is a billed function call when hosted. Poll fast only while waiting on something.
    const tick = async () => {
      inFlight = true;
      const data = await refresh().catch(() => null);
      inFlight = false;
      if (stopped) return;
      clearTimeout(timer);
      if (again) {
        again = false;
        timer = setTimeout(tick, 300);
        return;
      }
      const waiting = data?.incoming || data?.tickets?.some((t) => t.customerTyping || t.status === 'grading');
      // A customer who is away can come back any moment, so check a little more often. A candidate
      // in their assessment with no ticket is waiting for the next one, which also arrives on a poll.
      const away = data?.tickets?.some((t) => t.replyPending);
      const idle = data?.autoAssigned && !data?.tickets?.length && data?.assessment?.started !== false;
      const cadence = document.hidden ? 30000 : waiting ? 2000 : away ? 2500 : idle ? 5000 : 10000;
      // Check right after the customer comes back or their message lands, and when the time runs out.
      const serverNow = Date.parse(data?.serverNow ?? '') || Date.now();
      const etas = (data?.tickets ?? []).map((t) => t.replyAt).filter(Boolean).map((at) => at - serverNow);
      const ends = data?.assessment?.started && data?.assessment?.endsAt && !data.assessment.timeUp ? Date.parse(data.assessment.endsAt) - serverNow : null;
      if (ends !== null) etas.push(ends);
      const next = etas.length && !document.hidden ? Math.min(cadence, Math.max(300, Math.min(...etas) + 400)) : cadence;
      timer = setTimeout(tick, next);
    };
    pollSoon.current = () => {
      if (stopped) return;
      if (inFlight) {
        again = true;
        return;
      }
      clearTimeout(timer);
      timer = setTimeout(tick, 1500);
    };
    // A hidden tab polls slowly. Coming back, for example from the Knowledge Hub tab, checks at once.
    const onVisible = () => {
      if (stopped || document.hidden) return;
      if (inFlight) {
        again = true;
        return;
      }
      clearTimeout(timer);
      tick();
    };
    document.addEventListener('visibilitychange', onVisible);
    tick();
    return () => {
      stopped = true;
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [refresh]);

  // No ticket in the URL, or one that is finished or not this person's: show the first open one.
  const missingRef = useRef(null);
  useEffect(() => {
    if (!tickets || activeId || (!ref && !tickets.length)) return;
    if (ref && missingRef.current !== ref && !tickets.some((t) => t.ref === ref)) {
      missingRef.current = ref;
      // A ticket that was just finished here is expected to go; anything else is worth saying.
      if (!finishedRefs.current.has(ref) && !seenRefs.current.has(ref)) setError('That ticket is finished or not assigned to you.');
    }
    openTicket(tickets[0] ?? null, true);
  }, [tickets, activeId, ref, openTicket]);

  useEffect(() => {
    if (tourRunning && !practice) api.get('/api/tour/crm/practice').then((d) => setPractice(d.ticket)).catch(() => {});
  }, [tourRunning, practice]);
  // The mandatory first run always shows the practice ticket (no real customer arrives during it). A
  // later, optional run uses the practice ticket only while no real customer is waiting.
  const practiceMode = Boolean(tourRunning && practice && tickets && (tourFirst || tickets.length === 0));
  useEffect(() => {
    setActivityPaused(tourRunning);
  }, [tourRunning]);

  // The server files KB reads and searches under the ticket currently in front.
  useEffect(() => {
    if (activeId) api.post(`/api/tickets/${activeId}/active`).catch(() => {});
  }, [activeId]);

  const onTicket = useCallback((t) => {
    mutation.current += 1;
    setTickets((list) => list?.map((x) => (x.id === t.id ? t : x)) ?? list);
    if (t.replyPending || t.customerTyping) pollSoon.current();
  }, []);

  const notStarted = !isAdmin && Boolean(assessment) && !assessment.started;
  const finished = !isAdmin && Boolean(assessment) && tickets !== null && (assessment.timeUp || (notice === 'quota_done' && tickets.length === 0));
  const g = guideText(guideLang);

  // An untimed practice customer, never graded. quiet: started on its own after the tour, so a refusal
  // (all practice customers used, or the assessment started meanwhile) is not shown as an error.
  async function startPractice(quiet = false) {
    setCreating(true);
    setError('');
    try {
      const d = await api.post('/api/practice', { lang: guideLang });
      mutation.current += 1;
      // One practice customer fewer, so the screen after it offers only Start when none are left.
      setAssessment((a) => (a ? { ...a, practiceLeft: Math.max(0, (a.practiceLeft ?? 1) - 1) } : a));
      seenRefs.current.add(d.ticket.ref);
      setTickets((list) => [...(list ?? []).filter((x) => x.id !== d.ticket.id), d.ticket]);
      openTicket(d.ticket);
    } catch (err) {
      if (!quiet) setError(err.message);
    } finally {
      setCreating(false);
    }
  }

  // The candidate is ready: the clock starts, practice closes, and the first customer arrives.
  async function startAssessment() {
    setBusyStart(true);
    setError('');
    try {
      const d = await api.post('/api/assessment/start');
      mutation.current += 1;
      setAssessment(d.assessment);
      for (const t of tickets ?? []) if (t.practice) finishedRefs.current.add(t.ref);
      setTickets((list) => list?.filter((x) => !x.practice) ?? list);
      setShowGuide(false);
      openTicket(null, true);
      pollSoon.current();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusyStart(false);
    }
  }

  // The first tour run just ended. Before the assessment, a practice customer comes in so the
  // candidate can try everything; after it, look for the next ticket now.
  const startPracticeRef = useRef(startPractice);
  startPracticeRef.current = startPractice;
  const practiceOpen = (tickets ?? []).some((t) => t.practice);
  const onFirstRunDone = useCallback(() => {
    setNotice(null);
    setAssessment((a) => (a ? { ...a, tourDone: true } : a));
    if (notStarted && !practiceOpen) startPracticeRef.current(true);
    pollSoon.current();
  }, [notStarted, practiceOpen]);

  async function newTicket() {
    setCreating(true);
    setError('');
    try {
      const d = await api.post('/api/tickets', {});
      mutation.current += 1;
      setTickets((list) => [...(list ?? []).filter((x) => x.id !== d.ticket.id), d.ticket]);
      openTicket(d.ticket);
    } catch (err) {
      setError(err.message);
    } finally {
      setCreating(false);
    }
  }

  async function pickStage(ticket, stage) {
    setStageMenu(null);
    if (FINISH.has(stage)) {
      setConfirm({ ticket, stage });
      return;
    }
    try {
      const d = await api.post(`/api/tickets/${ticket.id}/stage`, { stage });
      onTicket(d.ticket);
    } catch (err) {
      setError(err.message);
    }
  }

  async function finish() {
    const { ticket, stage } = confirm;
    setConfirm(null);
    try {
      const d = await api.post(`/api/tickets/${ticket.id}/finish`, { stage });
      if (isAdmin) {
        onTicket(d.ticket);
      } else {
        // The ticket leaves the trainee's screen. Its evaluation is for admins only.
        mutation.current += 1;
        finishedRefs.current.add(ticket.ref);
        setTickets((list) => list?.filter((x) => x.id !== ticket.id) ?? list);
        setInfo(ticket.practice ? 'Practice done. It did not count. Your assessment starts when you press "Start the assessment".' : 'Ticket finished. The next customer will be assigned to you shortly.');
      }
    } catch (err) {
      setError(err.message);
    }
  }

  async function dismiss(ticket) {
    try {
      await api.post(`/api/tickets/${ticket.id}/dismiss`);
      await refresh();
    } catch (err) {
      setError(err.message);
    }
  }

  async function signOut() {
    await api.post('/api/auth/logout').catch(() => {});
    onSignedOut();
  }

  // Unread: a customer message arrived on a tab that is not in front.
  const unread = useMemo(() => {
    const out = {};
    for (const t of tickets ?? []) {
      const n = t.conversation.filter((m) => m.role === 'customer').length;
      if (t.id === activeId) seen.current[t.id] = n;
      else if (seen.current[t.id] === undefined) seen.current[t.id] = loadedOnce.current ? 0 : n;
      out[t.id] = n > seen.current[t.id];
    }
    if (tickets) loadedOnce.current = true;
    return out;
  }, [tickets, activeId]);
  const unreadCount = Object.values(unread).filter(Boolean).length;
  const openCount = (tickets ?? []).filter((t) => ['open', 'grading'].includes(t.status)).length;

  return (
    <Box sx={{ height: '100vh', display: 'flex', flexDirection: 'column', bgcolor: c.page, overflow: 'hidden' }}>
      <Box sx={{ display: 'flex', alignItems: 'stretch', height: 44, flex: 'none', borderBottom: `1px solid ${c.line}`, bgcolor: c.page }}>
        <Box sx={{ display: 'flex', overflowX: 'auto', overflowY: 'hidden', scrollbarWidth: 'none', minWidth: 0 }}>
          {(practiceMode ? [practice] : tickets ?? []).map((t) => (
            <TopTab
              key={t.id}
              ticket={t}
              active={practiceMode || t.id === activeId}
              unread={unread[t.id]}
              offset={offset}
              onSelect={() => openTicket(t)}
              onStageMenu={(el) => setStageMenu({ el, ticket: t })}
              onDismiss={() => dismiss(t)}
              simple={simple}
            />
          ))}
        </Box>
        {assessment && !finished && !showGuide && (notStarted || assessment.total !== null || assessment.endsAt) && (
          <AssessmentBar
            state={assessment}
            practice={notStarted}
            tourDone={Boolean(assessment.tourDone)}
            busy={busyStart || creating}
            lang={guideLang}
            offset={offset}
            onInstructions={() => setShowGuide(true)}
            onStart={startAssessment}
          />
        )}
        {!autoAssigned && (
          <Tooltip title={openCount >= maxTabs ? `Up to ${maxTabs} open tickets` : 'Take a new ticket'} arrow>
            <span style={{ display: 'flex', alignItems: 'center', padding: '0 6px' }}>
              <IconButton size="small" aria-label="Take a new ticket" onClick={newTicket} disabled={creating || openCount >= maxTabs}>
                {creating ? <CircularProgress size={18} /> : <AddOutlined />}
              </IconButton>
            </span>
          </Tooltip>
        )}
        {autoAssigned && incoming && (tickets ?? []).length > 0 && (
          <Tooltip title="New customer connecting" arrow>
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75, px: 1.5, color: c.label, fontSize: 13.5, flex: 'none' }}>
              <CircularProgress size={14} sx={{ color: c.label }} />
              <Box component="span" sx={{ display: { xs: 'none', lg: 'inline' } }}>New customer connecting…</Box>
            </Box>
          </Tooltip>
        )}
        <Box sx={{ flex: 1 }} />
        <Tooltip title="Knowledge Hub" arrow>
          <Button
            data-tour="kb-button"
            href="/kb"
            target="_blank"
            rel="noopener"
            aria-label="Knowledge Hub"
            startIcon={<MenuBookOutlined />}
            sx={{ color: c.text, my: 'auto', mr: 0.5, flex: 'none', '@media (max-width:1439.95px)': { minWidth: 0, px: 1, '& .MuiButton-startIcon': { m: 0 } } }}
          >
            <Box component="span" sx={{ '@media (max-width:1439.95px)': { display: 'none' } }}>Knowledge Hub</Box>
          </Button>
        </Tooltip>
        <Box
          role="button"
          tabIndex={0}
          aria-label="Account menu"
          onClick={(e) => setUserMenu(e.currentTarget)}
          onKeyDown={(e) => e.key === 'Enter' && setUserMenu(e.currentTarget)}
          sx={{ display: 'flex', alignItems: 'center', gap: 0.75, px: 1, cursor: 'pointer', flex: 'none' }}
        >
          <Box sx={{ width: 8, height: 8, borderRadius: '50%', bgcolor: c.green }} />
          <Typography noWrap sx={{ fontWeight: 500, fontSize: 14.5, maxWidth: { xs: 110, lg: 180 } }}>{user.username}</Typography>
          <ExpandMore sx={{ fontSize: 20 }} />
        </Box>
        <IconButton
          data-tour="bell"
          aria-label={`${unreadCount} tabs with new messages`}
          onClick={() => {
            const next = (tickets ?? []).find((t) => unread[t.id]);
            if (next) openTicket(next);
          }}
          sx={{ mr: 1, my: 'auto' }}
        >
          <Badge badgeContent={unreadCount} color="error"><NotificationsNoneOutlined /></Badge>
        </IconButton>
        <Menu anchorEl={userMenu} open={Boolean(userMenu)} onClose={() => setUserMenu(null)}>
          <MenuItem disabled sx={{ opacity: '1 !important', fontSize: 13.5, color: c.label }}>{user.displayName}</MenuItem>
          {isAdmin && <MenuItem onClick={() => { setUserMenu(null); setResultsOpen(true); }}>My results</MenuItem>}
          {user.role === 'admin' && <MenuItem component="a" href="/admin">Admin dashboard</MenuItem>}
          <MenuItem onClick={signOut}>Sign out</MenuItem>
        </Menu>
        <Menu anchorEl={stageMenu?.el} open={Boolean(stageMenu)} onClose={() => setStageMenu(null)}>
          {PIPELINE.filter(([k]) => k !== 'NE').map(([k, label]) => (
            <MenuItem key={k} selected={stageMenu?.ticket.stage === k} onClick={() => pickStage(stageMenu.ticket, k)}>{label}</MenuItem>
          ))}
        </Menu>
      </Box>

      {/* Above the CRM, not instead of it: open tickets, drafts and Helper forms stay as they were. */}
      {showGuide && assessment && tickets !== null && !finished && (
        <Box sx={{ position: 'fixed', inset: 0, zIndex: 1300, display: 'flex', bgcolor: c.page }}>
          <InstructionsScreen
            state={assessment}
            tourDone={Boolean(assessment.tourDone)}
            busy={busyStart || creating}
            lang={guideLang}
            onLang={setGuideLang}
            onExplore={() => setShowGuide(false)}
            onStart={startAssessment}
          />
        </Box>
      )}
      {tickets === null ? (
        <Box sx={{ flex: 1, display: 'grid', placeItems: 'center' }}><CircularProgress /></Box>
      ) : finished ? (
        <FinishedScreen state={assessment} lang={guideLang} onLang={setGuideLang} />
      ) : practiceMode && tickets.length === 0 ? (
        <TicketView ticket={practice} user={user} visible reasons={reasons} onTicket={() => {}} onPickStage={() => {}} onError={() => {}} simple={simple} />
      ) : tickets.length === 0 && notStarted ? (
        <PracticePanel
          state={assessment}
          tourDone={Boolean(assessment.tourDone)}
          busy={creating || busyStart}
          connecting={creating || incoming}
          lang={guideLang}
          onLang={setGuideLang}
          onTour={() => setTourStart((n) => n + 1)}
          onPractice={startPractice}
          onInstructions={() => setShowGuide(true)}
          onStart={startAssessment}
        />
      ) : tickets.length === 0 && autoAssigned ? (
        <Box sx={{ flex: 1, display: 'grid', placeItems: 'center', p: 2 }}>
          <Box sx={{ textAlign: 'center', maxWidth: 460 }}>
            {notice === 'tour' ? (
              <>
                <ConfirmationNumberOutlined sx={{ fontSize: 44, color: c.label }} />
                <Typography sx={{ fontWeight: 600, fontSize: 20, mt: 1 }}>Take the short tour first</Typography>
                <Typography sx={{ color: c.label, fontSize: 14.5, mt: 0.5, mb: 2 }}>Your first customer is assigned when the CRM tour is finished.</Typography>
                <Button variant="contained" onClick={() => setTourStart((n) => n + 1)} sx={{ bgcolor: c.dark, px: 3, borderRadius: 2.5, '&:hover': { bgcolor: '#000' } }}>Start the tour</Button>
              </>
            ) : notice === 'quota_done' ? (
              <>
                <ConfirmationNumberOutlined sx={{ fontSize: 44, color: c.label }} />
                <Typography sx={{ fontWeight: 600, fontSize: 20, mt: 1 }}>All your tickets are done</Typography>
                <Typography sx={{ color: c.label, fontSize: 14.5, mt: 0.5 }}>You have handled every ticket assigned to you. Thank you. Your trainer will take it from here.</Typography>
              </>
            ) : notice === 'daily_limit' ? (
              <>
                <ConfirmationNumberOutlined sx={{ fontSize: 44, color: c.label }} />
                <Typography sx={{ fontWeight: 600, fontSize: 20, mt: 1 }}>That is all for today</Typography>
                <Typography sx={{ color: c.label, fontSize: 14.5, mt: 0.5 }}>You have reached today's ticket limit. Please come back tomorrow, or ask your trainer.</Typography>
              </>
            ) : (
              <>
                <CircularProgress size={34} sx={{ color: c.label }} />
                <Typography sx={{ fontWeight: 600, fontSize: 20, mt: 1.5 }}>{incoming ? 'A customer is connecting…' : 'Waiting for the next customer'}</Typography>
                <Typography sx={{ color: c.label, fontSize: 14.5, mt: 0.5 }}>
                  Tickets are assigned to you automatically. Each one is a separate customer, by chat or by email. Investigate in the tabs, use the Knowledge Hub, then set the ticket to Resolved when the customer is fully handled.
                </Typography>
              </>
            )}
          </Box>
        </Box>
      ) : tickets.length === 0 ? (
        <Box sx={{ flex: 1, display: 'grid', placeItems: 'center', p: 2 }}>
          <Box sx={{ textAlign: 'center', maxWidth: 460 }}>
            <ConfirmationNumberOutlined sx={{ fontSize: 44, color: c.label }} />
            <Typography sx={{ fontWeight: 600, fontSize: 20, mt: 1 }}>Ready for your first customer?</Typography>
            <Typography sx={{ color: c.label, fontSize: 14.5, mt: 0.5, mb: 2 }}>
              Each ticket is a separate customer with their own mood, language and problem, by chat or by email. Email customers do not reply, so answer everything in one complete email. Investigate in the tabs, use the Knowledge Hub, then set the ticket to Resolved to get your evaluation.
            </Typography>
            <Button variant="contained" onClick={newTicket} disabled={creating} sx={{ bgcolor: c.dark, px: 3, py: 1.1, borderRadius: 2.5, '&:hover': { bgcolor: '#000' } }}>
              {creating ? 'Connecting a customer…' : 'Take a ticket'}
            </Button>
          </Box>
        </Box>
      ) : (
        <>
          {/* On a practice customer, a reminder that it does not count, with the Start button right there. */}
          {notStarted && !practiceMode && tickets.some((t) => t.practice && t.id === activeId) && (
            <PracticeBar state={assessment} lang={guideLang} busy={busyStart || creating} onStart={startAssessment} />
          )}
          {practiceMode && <TicketView ticket={practice} user={user} visible reasons={reasons} onTicket={() => {}} onPickStage={() => {}} onError={() => {}} simple={simple} />}
          {tickets.map((t) => (
            <TicketView key={t.id} ticket={t} user={user} visible={!practiceMode && t.id === activeId} reasons={reasons} onTicket={onTicket} onPickStage={(stage) => pickStage(t, stage)} onError={setError} simple={simple} />
          ))}
        </>
      )}

      <Dialog open={Boolean(confirm)} onClose={() => setConfirm(null)} maxWidth="xs" fullWidth>
        <DialogTitle sx={{ fontWeight: 600 }}>Finish this ticket?</DialogTitle>
        <DialogContent>
          <Typography sx={{ fontSize: 14.5 }}>
            Setting it to {PIPELINE.find(([k]) => k === confirm?.stage)?.[1]} ends the {confirm?.ticket.channel === 'email' ? 'email thread' : 'chat'} and closes the ticket. You will not be able to reply after this.
          </Typography>
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2 }}>
          <Button onClick={() => setConfirm(null)} sx={{ color: c.text }}>Keep working</Button>
          <Button variant="contained" onClick={finish} sx={{ bgcolor: c.dark, '&:hover': { bgcolor: '#000' } }}>{isAdmin ? 'Finish and evaluate' : 'Finish ticket'}</Button>
        </DialogActions>
      </Dialog>
      {isAdmin && <MyResults open={resultsOpen} onClose={() => setResultsOpen(false)} />}
      <TourHost
        page="crm"
        steps={crmTour(isAdmin ? 'en' : guideLang, { assistant: isAdmin || Boolean(assessment?.kbAssistant), maxAtOnce: assessment?.maxAtOnce ?? 1, simple, started: isAdmin || Boolean(assessment?.started), practiceLeft: assessment?.practiceLeft ?? 1 })}
        ready={tickets !== null && !showGuide && !finished}
        onRunning={onTourRunning}
        onFirstRunDone={onFirstRunDone}
        doneLabel={notStarted && (assessment?.practiceLeft ?? 0) > 0 ? g.tourDone : undefined}
        isAdmin={isAdmin}
        startSignal={tourStart}
        lang={isAdmin ? 'en' : guideLang}
      />
      <Snackbar open={Boolean(error)} autoHideDuration={6000} onClose={() => setError('')} anchorOrigin={{ vertical: 'bottom', horizontal: 'left' }}>
        <Alert severity="error" onClose={() => setError('')}>{error}</Alert>
      </Snackbar>
      <Snackbar open={Boolean(info) && !error} autoHideDuration={5000} onClose={() => setInfo('')} anchorOrigin={{ vertical: 'bottom', horizontal: 'left' }}>
        <Alert severity="success" onClose={() => setInfo('')}>{info}</Alert>
      </Snackbar>
    </Box>
  );
}
