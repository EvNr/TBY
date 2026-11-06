// Crm: the agent workspace. Each top tab is one independent customer.
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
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
import { api, logActivity } from '../api.js';
import { fmtClock, fmtDmyTime, useNow } from '../crm/common.jsx';
import ChatPanel from '../crm/ChatPanel.jsx';
import EventsPanel from '../crm/EventsPanel.jsx';
import { DetailsTab, PIPELINE, ProductsTab, TicketTab } from '../crm/TicketDetailsTabs.jsx';
import { OrderTab, PersonalTab } from '../crm/PersonalAndOrderTabs.jsx';
import EvaluationTab from '../crm/EvaluationTab.jsx';
import Helper from '../crm/Helper.jsx';

const FINISH = new Set(['RE', 'CL', 'ES']);

function TicketTimer({ ticket, offset }) {
  const now = useNow() + offset;
  const end = ticket.finishedAt ? Date.parse(ticket.finishedAt) : now;
  const handled = end - Date.parse(ticket.openedAt);
  const chat = ticket.conversation.filter((m) => m.role === 'customer' || m.role === 'agent');
  const last = chat[chat.length - 1];
  const waiting = ticket.status === 'open' && last?.role === 'customer' ? now - Date.parse(last.ts) : 0;
  const tone = waiting > 240000 ? [c.redBg, c.red] : waiting > 120000 ? [c.orangeBg, c.orange] : [c.soft, c.text];
  return (
    <Tooltip title={waiting > 0 ? `Customer waiting ${fmtClock(waiting)}` : 'Time on this ticket'} arrow>
      <Box data-testid="ticket-timer" sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.4, bgcolor: tone[0], color: tone[1], borderRadius: 1.5, px: 0.75, height: 26, fontSize: 13, fontWeight: 600, fontVariantNumeric: 'tabular-nums' }}>
        <ScheduleOutlined sx={{ fontSize: 15 }} />
        {fmtClock(handled)}
      </Box>
    </Tooltip>
  );
}

function TopTab({ ticket, active, unread, offset, onSelect, onStageMenu, onDismiss }) {
  const done = ticket.status === 'graded';
  const el = useRef(null);
  useEffect(() => {
    if (active) el.current?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [active]);
  return (
    <Box
      ref={el}
      onClick={onSelect}
      sx={{ position: 'relative', display: 'flex', alignItems: 'center', gap: 0.75, px: 1.5, height: 44, borderRight: `1px solid ${c.line}`, cursor: 'pointer', bgcolor: active ? '#fff' : 'transparent', opacity: active ? 1 : 0.75, flex: 'none' }}
    >
      {unread && <Box aria-label="New message" sx={{ position: 'absolute', top: 5, left: 6, width: 8, height: 8, borderRadius: '50%', bgcolor: c.red }} />}
      <Typography noWrap sx={{ fontSize: 14.5, maxWidth: 130 }}>{ticket.channel === 'email' ? 'Email ticket' : 'Open session chat'}</Typography>
      <Box sx={{ bgcolor: c.genChip, color: '#fff', fontWeight: 600, fontSize: 12.5, borderRadius: 1.25, px: 0.75, height: 26, lineHeight: '26px' }}>Gen..</Box>
      <Box sx={{ bgcolor: c.soft, borderRadius: 1.25, px: 0.9, height: 26, lineHeight: '26px', fontSize: 13 }}>{ticket.stageLabel}</Box>
      {ticket.status === 'open' && (
        <IconButton size="small" aria-label="Change ticket status" onClick={(e) => { e.stopPropagation(); onStageMenu(e.currentTarget); }} sx={{ p: 0.25 }}>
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

function RightPane({ ticket, user, onTicket, onPickStage, onError, helperFormRequest, tab, setTab, orders, setOrders }) {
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
  const showEval = ticket.status !== 'open';

  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', minHeight: 0, minWidth: 0, height: '100%' }}>
      <Tabs
        value={tab}
        onChange={change}
        variant="scrollable"
        scrollButtons="auto"
        aria-label="Ticket and customer sections"
        sx={{ minHeight: 44, flex: 'none', bgcolor: c.strip, borderRadius: '14px 14px 0 0', '& .MuiTabs-indicator': { display: 'none' }, '& .MuiTabs-scrollButtons': { width: 28 } }}
      >
        <Tab value="ticket" label="Ticket" sx={paneTabSx} />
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
        <Tab value="details" label="Details" sx={paneTabSx} />
        <Tab value="products" label="Products" sx={paneTabSx} />
        <Tab value="events" label="Events" sx={paneTabSx} />
        <Tab value="personal" label="Personal information" sx={paneTabSx} />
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
        {pane('ticket', <TicketTab ticket={ticket} user={user} onPickStage={onPickStage} />)}
        {pane('details', <DetailsTab ticket={ticket} />)}
        {pane('products', <ProductsTab ticket={ticket} onOpenOrder={openOrder} />)}
        {pane(
          'events',
          <EventsPanel
            ticket={ticket}
            alwaysFilters
            onOpenOrder={openOrderById}
            onOpenProfile={() => {
              setTab('personal');
              logActivity(ticket.id, 'tab_open', LABELS.personal);
            }}
          />,
        )}
        {pane('personal', <PersonalTab ticket={ticket} onProcedure={onProcedure} />)}
        {orderTabs.map((p) => pane(`order:${p.id}`, <OrderTab key={p.id} ticket={ticket} purchase={p} onHelperForm={helperFormRequest} />))}
        {showEval && pane('evaluation', <EvaluationTab ticket={ticket} onTicket={onTicket} />)}
      </Box>
    </Box>
  );
}

function TicketView({ ticket, user, visible, reasons, onTicket, onPickStage, onError }) {
  const [tab, setTab] = useState('ticket');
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

  return (
    <Box sx={{ display: visible ? 'grid' : 'none', gridTemplateColumns: fullscreen ? '1fr' : 'minmax(340px, 34%) minmax(0, 1fr)', gap: 1.5, flex: 1, minHeight: 0, p: 1.25 }}>
      <ChatPanel ticket={ticket} user={user} visible={visible} onTicket={onTicket} fullscreen={fullscreen} onToggleFullscreen={() => setFullscreen((f) => !f)} />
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
        />
      )}
      {visible && <Helper ticket={ticket} onTicket={onTicket} reasons={reasons} externalForm={externalForm} onExternalFormHandled={() => setExternalForm(null)} />}
    </Box>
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
          <EvaluationTab ticket={ticket} onTicket={setTicket} />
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
  const [activeId, setActiveId] = useState(null);
  const [maxTabs, setMaxTabs] = useState(4);
  const [offset, setOffset] = useState(0);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState('');
  const [userMenu, setUserMenu] = useState(null);
  const [stageMenu, setStageMenu] = useState(null);
  const [confirm, setConfirm] = useState(null);
  const [reasons, setReasons] = useState([]);
  const [resultsOpen, setResultsOpen] = useState(false);
  const seen = useRef({});
  // Bumped by every change made from this page, so a poll that started earlier cannot overwrite it.
  const mutation = useRef(0);
  // Set by the poll loop. Asks for a check soon, for example right after the agent sends a message.
  const pollSoon = useRef(() => {});

  const refresh = useCallback(async () => {
    const seq = mutation.current;
    const d = await api.get('/api/tickets');
    // A change made from this page wins, so ask again soon instead of showing older data.
    if (seq !== mutation.current) return { tickets: [{ customerTyping: true }] };
    setTickets(d.tickets);
    setReasons(d.extensionReasons);
    setMaxTabs(d.maxOpenTabs);
    setOffset(Date.parse(d.serverNow) - Date.now());
    setActiveId((id) => (id && d.tickets.some((t) => t.id === id) ? id : d.tickets[0]?.id ?? null));
    return d;
  }, []);

  useEffect(() => {
    let stopped = false;
    let timer;
    // Each poll is a billed function call when hosted. Poll fast only while waiting on something.
    const tick = async () => {
      const data = await refresh().catch(() => null);
      if (stopped) return;
      const waiting = data?.tickets?.some((t) => t.customerTyping || t.status === 'grading');
      // A customer who is away can come back any moment, so check a little more often.
      const away = data?.tickets?.some((t) => t.replyPending);
      timer = setTimeout(tick, document.hidden ? 30000 : waiting ? 3000 : away ? 5000 : 10000);
    };
    pollSoon.current = () => {
      if (stopped) return;
      clearTimeout(timer);
      timer = setTimeout(tick, 1500);
    };
    tick();
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [refresh]);

  // The server files KB reads and searches under the ticket currently in front.
  useEffect(() => {
    if (activeId) api.post(`/api/tickets/${activeId}/active`).catch(() => {});
  }, [activeId]);

  const onTicket = useCallback((t) => {
    mutation.current += 1;
    setTickets((list) => list?.map((x) => (x.id === t.id ? t : x)) ?? list);
    if (t.replyPending || t.customerTyping) pollSoon.current();
  }, []);

  async function newTicket() {
    setCreating(true);
    setError('');
    try {
      const d = await api.post('/api/tickets', {});
      mutation.current += 1;
      setTickets((list) => [...(list ?? []).filter((x) => x.id !== d.ticket.id), d.ticket]);
      setActiveId(d.ticket.id);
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
      onTicket(d.ticket);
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
      else if (seen.current[t.id] === undefined) seen.current[t.id] = n;
      out[t.id] = n > seen.current[t.id];
    }
    return out;
  }, [tickets, activeId]);
  const unreadCount = Object.values(unread).filter(Boolean).length;
  const openCount = (tickets ?? []).filter((t) => ['open', 'grading'].includes(t.status)).length;

  return (
    <Box sx={{ height: '100vh', display: 'flex', flexDirection: 'column', bgcolor: c.page, overflow: 'hidden' }}>
      <Box sx={{ display: 'flex', alignItems: 'stretch', height: 44, flex: 'none', borderBottom: `1px solid ${c.line}`, bgcolor: c.page }}>
        <Box sx={{ display: 'flex', overflowX: 'auto', overflowY: 'hidden', scrollbarWidth: 'none', minWidth: 0 }}>
          {(tickets ?? []).map((t) => (
            <TopTab
              key={t.id}
              ticket={t}
              active={t.id === activeId}
              unread={unread[t.id]}
              offset={offset}
              onSelect={() => setActiveId(t.id)}
              onStageMenu={(el) => setStageMenu({ el, ticket: t })}
              onDismiss={() => dismiss(t)}
            />
          ))}
        </Box>
        <Tooltip title={openCount >= maxTabs ? `Up to ${maxTabs} open tickets` : 'Take a new ticket'} arrow>
          <span style={{ display: 'flex', alignItems: 'center', padding: '0 6px' }}>
            <IconButton size="small" aria-label="Take a new ticket" onClick={newTicket} disabled={creating || openCount >= maxTabs}>
              {creating ? <CircularProgress size={18} /> : <AddOutlined />}
            </IconButton>
          </span>
        </Tooltip>
        <Box sx={{ flex: 1 }} />
        <Button href="/kb" target="_blank" rel="noopener" startIcon={<MenuBookOutlined />} sx={{ color: c.text, my: 'auto', mr: 0.5, flex: 'none' }}>Knowledge Hub</Button>
        <Box
          role="button"
          tabIndex={0}
          aria-label="Account menu"
          onClick={(e) => setUserMenu(e.currentTarget)}
          onKeyDown={(e) => e.key === 'Enter' && setUserMenu(e.currentTarget)}
          sx={{ display: 'flex', alignItems: 'center', gap: 0.75, px: 1, cursor: 'pointer', flex: 'none' }}
        >
          <Box sx={{ width: 8, height: 8, borderRadius: '50%', bgcolor: c.green }} />
          <Typography sx={{ fontWeight: 500, fontSize: 14.5 }}>{user.username}</Typography>
          <ExpandMore sx={{ fontSize: 20 }} />
        </Box>
        <IconButton
          aria-label={`${unreadCount} tabs with new messages`}
          onClick={() => {
            const next = (tickets ?? []).find((t) => unread[t.id]);
            if (next) setActiveId(next.id);
          }}
          sx={{ mr: 1, my: 'auto' }}
        >
          <Badge badgeContent={unreadCount} color="error"><NotificationsNoneOutlined /></Badge>
        </IconButton>
        <Menu anchorEl={userMenu} open={Boolean(userMenu)} onClose={() => setUserMenu(null)}>
          <MenuItem disabled sx={{ opacity: '1 !important', fontSize: 13.5, color: c.label }}>{user.displayName}</MenuItem>
          <MenuItem onClick={() => { setUserMenu(null); setResultsOpen(true); }}>My results</MenuItem>
          {user.role === 'admin' && <MenuItem component="a" href="/admin">Admin dashboard</MenuItem>}
          <MenuItem onClick={signOut}>Sign out</MenuItem>
        </Menu>
        <Menu anchorEl={stageMenu?.el} open={Boolean(stageMenu)} onClose={() => setStageMenu(null)}>
          {PIPELINE.filter(([k]) => k !== 'NE').map(([k, label]) => (
            <MenuItem key={k} selected={stageMenu?.ticket.stage === k} onClick={() => pickStage(stageMenu.ticket, k)}>{label}</MenuItem>
          ))}
        </Menu>
      </Box>

      {tickets === null ? (
        <Box sx={{ flex: 1, display: 'grid', placeItems: 'center' }}><CircularProgress /></Box>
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
        tickets.map((t) => (
          <TicketView key={t.id} ticket={t} user={user} visible={t.id === activeId} reasons={reasons} onTicket={onTicket} onPickStage={(stage) => pickStage(t, stage)} onError={setError} />
        ))
      )}

      <Dialog open={Boolean(confirm)} onClose={() => setConfirm(null)} maxWidth="xs" fullWidth>
        <DialogTitle sx={{ fontWeight: 600 }}>Finish this ticket?</DialogTitle>
        <DialogContent>
          <Typography sx={{ fontSize: 14.5 }}>
            Setting it to {PIPELINE.find(([k]) => k === confirm?.stage)?.[1]} ends the chat and sends your handling for evaluation. You will not be able to reply after this.
          </Typography>
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2 }}>
          <Button onClick={() => setConfirm(null)} sx={{ color: c.text }}>Keep working</Button>
          <Button variant="contained" onClick={finish} sx={{ bgcolor: c.dark, '&:hover': { bgcolor: '#000' } }}>Finish and evaluate</Button>
        </DialogActions>
      </Dialog>
      <MyResults open={resultsOpen} onClose={() => setResultsOpen(false)} />
      <Snackbar open={Boolean(error)} autoHideDuration={6000} onClose={() => setError('')} anchorOrigin={{ vertical: 'bottom', horizontal: 'left' }}>
        <Alert severity="error" onClose={() => setError('')}>{error}</Alert>
      </Snackbar>
    </Box>
  );
}
