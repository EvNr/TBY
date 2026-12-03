import React, { useEffect, useMemo, useRef, useState } from 'react';
import Box from '@mui/material/Box';
import Typography from '@mui/material/Typography';
import IconButton from '@mui/material/IconButton';
import Tooltip from '@mui/material/Tooltip';
import Alert from '@mui/material/Alert';
import Dialog from '@mui/material/Dialog';
import DialogTitle from '@mui/material/DialogTitle';
import DialogContent from '@mui/material/DialogContent';
import TuneOutlined from '@mui/icons-material/TuneOutlined';
import ArrowUpward from '@mui/icons-material/ArrowUpward';
import AttachFile from '@mui/icons-material/AttachFile';
import AutoAwesomeOutlined from '@mui/icons-material/AutoAwesomeOutlined';
import FullscreenOutlined from '@mui/icons-material/FullscreenOutlined';
import FullscreenExitOutlined from '@mui/icons-material/FullscreenExitOutlined';
import DescriptionOutlined from '@mui/icons-material/DescriptionOutlined';
import { c } from '../theme.js';
import { fmtTime, DecorIcon, useMarket } from './common.jsx';
import { api, logActivity } from '../api.js';

const BOLD = /(\bGroup\b|\bgeneral\b|Tabby Bot|helpdesk_service|\bNew\b|\bOpened\b|\bPending\b|\bEscalated\b|\bHold\b|\bResolved\b|\bClosed\b)/;

function SystemLine({ m, agent }) {
  const { tz } = useMarket();
  const parts = m.text.split(new RegExp(`${BOLD.source}|(${agent.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})`)).filter(Boolean);
  return (
    <Typography sx={{ textAlign: 'center', color: c.label, fontSize: 13, px: 1, py: 0.5 }}>
      {parts.map((p, i) => (BOLD.test(p) || p === agent ? <Box key={i} component="span" sx={{ color: c.text, fontWeight: 500 }}>{p}</Box> : <span key={i}>{p}</span>))}
      {' at '}
      {fmtTime(m.ts, tz)}
    </Typography>
  );
}

function Attachment({ name, description, ticketId }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Box
        role="button"
        tabIndex={0}
        onClick={() => {
          logActivity(ticketId, 'attachment_open', name);
          setOpen(true);
        }}
        onKeyDown={(e) => e.key === 'Enter' && setOpen(true)}
        sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.75, maxWidth: '100%', bgcolor: '#fff', border: `1px solid ${c.line}`, borderRadius: 2, px: 1, py: 0.5, my: 0.5, fontSize: 13, cursor: 'pointer', '&:hover': { borderColor: c.purple } }}
      >
        <DescriptionOutlined sx={{ fontSize: 18, color: c.purple }} />
        <Box component="span" dir="ltr" sx={{ minWidth: 0, overflowWrap: 'anywhere' }}>{name}</Box>
      </Box>
      <Dialog open={open} onClose={() => setOpen(false)} fullWidth maxWidth="xs">
        <DialogTitle sx={{ fontWeight: 600, fontSize: 16 }} dir="ltr">{name}</DialogTitle>
        <DialogContent>
          <Typography sx={{ fontSize: 13, color: c.label, mb: 1 }}>What this document shows</Typography>
          <Typography sx={{ fontSize: 14.5 }}>{description}</Typography>
        </DialogContent>
      </Dialog>
    </>
  );
}

function MessageText({ m, ticketId }) {
  const parts = m.text.split(/(\[Attachment: [^\]]+\])/);
  return parts.map((part, i) => {
    const at = part.match(/^\[Attachment: ([^\]]+)\]$/);
    if (at) {
      const file = m.attachments?.find((a) => a.name === at[1].trim());
      return <Attachment key={i} name={at[1].trim()} description={file?.description ?? 'No preview available.'} ticketId={ticketId} />;
    }
    return part ? <span key={i}>{part}</span> : null;
  });
}

function Bubble({ m, ticketId }) {
  const mine = m.role === 'agent' || m.role === 'bot';
  const note = m.role === 'note';
  const { tz } = useMarket();
  const bg = note ? c.note : mine ? c.agentBubble : c.customerBubble;
  return (
    <Box sx={{ display: 'flex', justifyContent: mine || note ? 'flex-end' : 'flex-start', px: 1, py: 0.5 }}>
      <Box
        sx={{
          position: 'relative',
          maxWidth: '86%',
          bgcolor: bg,
          borderRadius: 3,
          ...(mine && !note ? { borderBottomRightRadius: 4 } : {}),
          ...(!mine && !note ? { borderBottomLeftRadius: 4 } : {}),
          px: 1.75,
          py: 1,
          ...(note ? { pb: 2.5 } : {}),
        }}
      >
        {!note && <Typography sx={{ color: c.label, fontSize: 13, mb: 0.25 }}>{m.actor}</Typography>}
        {m.subject && <Typography dir="auto" sx={{ fontWeight: 600, fontSize: 14, mb: 0.5 }}>{m.subject}</Typography>}
        <Typography component="div" dir="auto" sx={{ fontSize: 14.5, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', lineHeight: 1.55 }}>
          <MessageText m={m} ticketId={ticketId} />
        </Typography>
        <Typography sx={{ color: c.label, fontSize: 12.5, textAlign: 'right', mt: 0.25 }}>{fmtTime(m.ts, tz)}</Typography>
        {note && (
          <Box sx={{ position: 'absolute', right: 0, bottom: 0, width: 0, height: 0, borderStyle: 'solid', borderWidth: '0 0 22px 22px', borderColor: `transparent transparent ${c.noteFold} transparent`, borderBottomRightRadius: 12 }} />
        )}
      </Box>
    </Box>
  );
}

export default function ChatPanel({ ticket, user, visible, onTicket, fullscreen, onToggleFullscreen, simple = false }) {
  const [mode, setMode] = useState('chat');
  const [text, setText] = useState('');
  const isEmail = ticket.channel === 'email';
  const [subject, setSubject] = useState(ticket.subject ? `Re: ${ticket.subject}` : '');
  const [focus, setFocus] = useState(false);
  const [error, setError] = useState('');
  const [hideSystem, setHideSystem] = useState(false);
  const scroller = useRef(null);
  const count = ticket.conversation.length;
  const finished = ticket.status !== 'open';

  useEffect(() => {
    const el = scroller.current;
    if (el) el.scrollTop = el.scrollHeight;
    // A hidden panel has no height, so scroll again when its tab comes to the front.
  }, [count, ticket.customerTyping, visible]);

  const items = useMemo(() => ticket.conversation.filter((m) => !(hideSystem && m.role === 'system')), [ticket.conversation, hideSystem]);

  async function send() {
    const value = text.trim();
    if (!value) return;
    setError('');
    setText('');
    try {
      const d = await api.post(`/api/tickets/${ticket.id}/messages`, { kind: mode === 'note' ? 'note' : 'chat', text: value, ...(isEmail && mode !== 'note' ? { subject } : {}) });
      onTicket(d.ticket);
    } catch (err) {
      setText(value);
      setError(err.message);
    }
  }

  const note = mode === 'note';

  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', minHeight: 0, height: '100%' }}>
      <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flex: 'none' }}>
        <Box dir="auto" sx={{ bgcolor: c.card, borderRadius: '14px 14px 0 0', px: 2, py: 1.1, fontWeight: 600, fontSize: 14.5, flex: '0 1 auto', minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
          {isEmail ? ticket.subject : 'Open session chat ticket General'}
        </Box>
        <Box sx={{ display: 'flex', alignItems: 'center', flex: 'none', ml: 1 }}>
          <Tooltip title={hideSystem ? 'Show system events' : 'Hide system events'} arrow>
            <IconButton
              size="small"
              aria-label={hideSystem ? 'Show system events' : 'Hide system events'}
              aria-pressed={hideSystem}
              onClick={() => setHideSystem((h) => !h)}
              sx={{ color: hideSystem ? c.purple : c.label, bgcolor: hideSystem ? c.agentBubble : 'transparent' }}
            >
              <TuneOutlined sx={{ fontSize: 18 }} />
            </IconButton>
          </Tooltip>
          <Tooltip title={fullscreen ? 'Show details' : 'Expand chat'} arrow>
            <IconButton size="small" aria-label={fullscreen ? 'Show details' : 'Expand chat'} onClick={onToggleFullscreen} sx={{ color: c.label }}>
              {fullscreen ? <FullscreenExitOutlined fontSize="small" /> : <FullscreenOutlined fontSize="small" />}
            </IconButton>
          </Tooltip>
        </Box>
      </Box>
      <Box data-tour="chat" sx={{ flex: 1, minHeight: 0, bgcolor: c.card, borderRadius: '0 14px 14px 14px', display: 'flex', flexDirection: 'column', p: 1.25, position: 'relative' }}>
        {ticket.handover && (
          <Alert severity="info" sx={{ mb: 1, flex: 'none', fontSize: 13.5, maxHeight: '40%', overflowY: 'auto', '@media (max-height:760px)': { maxHeight: '25%' } }}>
            <b>Handover from {ticket.handover.fromUser}.</b> The customer came back after the ticket was resolved. Read the summary, the earlier conversation and the internal notes before you reply.
            {ticket.handover.summary && (
              <Box dir="auto" sx={{ mt: 0.75 }}><b>Summary:</b> {ticket.handover.summary}</Box>
            )}
            {(() => {
              const notes = ticket.conversation.filter((m) => m.role === 'note' && m.prior);
              return notes.length > 0 ? (
                <Box sx={{ mt: 0.75 }}>
                  <b>Internal notes:</b>
                  {notes.map((n) => <Box key={n.id} dir="auto" sx={{ pl: 1 }}>- {n.text}</Box>)}
                </Box>
              ) : null;
            })()}
          </Alert>
        )}
        <Box ref={scroller} sx={{ flex: 1, minHeight: 0, overflowY: 'auto', display: 'flex', flexDirection: 'column' }}>
          <Box sx={{ mt: 'auto' }} />
          <Typography sx={{ textAlign: 'center', color: c.label, fontSize: 13.5, py: 1 }}>Today</Typography>
          {items.map((m) => (m.role === 'system' ? <SystemLine key={m.id} m={m} agent={user.username} /> : <Bubble key={m.id} m={m} ticketId={ticket.id} />))}
          {ticket.customerTyping && (
            <Typography dir="auto" sx={{ color: c.label, fontSize: 13, px: 2, py: 0.75, fontStyle: 'italic' }}>
              {ticket.customerLang === 'ar' ? 'العميل يكتب…' : 'Customer is typing…'}
            </Typography>
          )}
        </Box>
        {error && <Alert severity="error" onClose={() => setError('')} sx={{ mt: 1 }}>{error}</Alert>}
        <Box
          data-tour="composer"
          sx={{
            mt: 1,
            flex: 'none',
            borderRadius: 3.5,
            bgcolor: note ? c.note : c.soft,
            border: `2px solid ${focus ? c.dark : 'transparent'}`,
            p: 1.25,
            opacity: finished ? 0.55 : 1,
          }}
        >
          <Box sx={{ display: 'flex', gap: 0.5, mb: 0.75 }}>
            {[['chat', isEmail ? 'Email' : 'Chat'], ['note', 'Note']].map(([k, label]) => (
              <Box
                key={k}
                role="button"
                tabIndex={0}
                aria-pressed={mode === k}
                onClick={() => setMode(k)}
                onKeyDown={(e) => e.key === 'Enter' && setMode(k)}
                sx={{ cursor: 'pointer', px: 1.25, py: 0.4, borderRadius: 1.5, fontSize: 14, fontWeight: mode === k ? 600 : 400, bgcolor: mode === k ? '#fff' : 'transparent', color: mode === k ? c.text : c.label }}
              >
                {label}
              </Box>
            ))}
          </Box>
          {isEmail && !note && (
            <Box sx={{ px: 0.75, mb: 0.5 }}>
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, borderBottom: `1px solid ${c.line}`, pb: 0.5 }}>
                <Typography sx={{ color: c.label, fontSize: 14 }}>To</Typography>
                <Box sx={{ bgcolor: '#fff', borderRadius: 1.5, px: 1, fontSize: 13.5, maxWidth: 200, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{ticket.account.customer.email}</Box>
                <Box sx={{ flex: 1 }} />
                <Typography sx={{ color: c.label, fontSize: 13 }}>CC</Typography>
              </Box>
              <Box
                component="input"
                dir="auto"
                aria-label="Email subject"
                disabled={finished}
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                sx={{ width: '100%', border: 0, borderBottom: `1px solid ${c.line}`, outline: 0, bgcolor: 'transparent', font: 'inherit', fontSize: 14, color: c.text, py: 0.5 }}
              />
            </Box>
          )}
          <Box
            component="textarea"
            dir="auto"
            aria-label={note ? 'Internal note' : isEmail ? 'Email reply' : 'Chat message'}
            disabled={finished}
            value={text}
            placeholder={finished ? 'This ticket is finished.' : note ? 'Internal note, not visible to the customer' : 'Just start typing...'}
            onChange={(e) => setText(e.target.value)}
            onFocus={() => setFocus(true)}
            onBlur={() => setFocus(false)}
            onKeyDown={(e) => {
              // In an email, Enter is a new line. The send button sends it.
              if (e.key === 'Enter' && !e.shiftKey && !(isEmail && !note)) {
                e.preventDefault();
                send();
              }
            }}
            rows={3}
            sx={{ width: '100%', border: 0, outline: 0, resize: 'none', bgcolor: 'transparent', font: 'inherit', fontSize: 14.5, color: c.text, px: 0.75, '&::placeholder': { color: c.label, opacity: 1 }, '@media (max-height:700px)': { height: 40 } }}
          />
          {/* Without the icons, keep the row height so the composer does not jump when Send appears. */}
          <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', minHeight: simple ? 36 : undefined }}>
            <Box>
              {!simple && (
                <>
                  <DecorIcon label="Attach file" icon={<AttachFile sx={{ fontSize: 20, transform: 'rotate(45deg)' }} />} />
                  <DecorIcon label="Writing assistant" icon={<AutoAwesomeOutlined sx={{ fontSize: 20 }} />} />
                </>
              )}
            </Box>
            {text.trim() && !finished && (
              <IconButton aria-label="Send" onClick={send} sx={{ bgcolor: c.dark, color: '#fff', borderRadius: 2, width: 36, height: 36, '&:hover': { bgcolor: '#000' } }}>
                <ArrowUpward sx={{ fontSize: 20 }} />
              </IconButton>
            )}
          </Box>
        </Box>
      </Box>
    </Box>
  );
}
