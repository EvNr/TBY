// ReviewThread: a ticket's conversation with the review comments pinned under the messages they
// are about. Admins write and delete comments here.
import React, { useState } from 'react';
import Box from '@mui/material/Box';
import Typography from '@mui/material/Typography';
import Button from '@mui/material/Button';
import IconButton from '@mui/material/IconButton';
import Tooltip from '@mui/material/Tooltip';
import AddCommentOutlined from '@mui/icons-material/AddCommentOutlined';
import DeleteOutline from '@mui/icons-material/DeleteOutlineOutlined';
import RateReviewOutlined from '@mui/icons-material/RateReviewOutlined';
import { c } from '../theme.js';
import { fmtDmyTime, fmtTime, useMarket } from './common.jsx';

const COMMENT_BG = '#E8F1FF';
const COMMENT_LINE = '#1D6FD1';

function CommentBox({ onSave, onCancel, placeholder = 'What did you notice here?' }) {
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const save = async () => {
    if (!text.trim()) return;
    setBusy(true);
    const ok = await onSave(text.trim());
    setBusy(false);
    if (ok) setText('');
  };
  return (
    <Box sx={{ bgcolor: '#fff', border: `1px solid ${c.line}`, borderRadius: 2, p: 1, mt: 0.75 }}>
      <Box
        component="textarea"
        autoFocus={Boolean(onCancel)}
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) save();
          if (e.key === 'Escape' && onCancel) onCancel();
        }}
        placeholder={placeholder}
        aria-label="Review comment"
        rows={2}
        dir="auto"
        sx={{ width: '100%', border: 0, outline: 0, resize: 'vertical', font: 'inherit', fontSize: 14, color: c.text, bgcolor: 'transparent' }}
      />
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
        <Box sx={{ flex: 1 }} />
        {onCancel && <Button size="small" onClick={onCancel} sx={{ color: c.text }}>Cancel</Button>}
        <Button size="small" variant="contained" disabled={busy || !text.trim()} onClick={save} sx={{ bgcolor: c.dark, '&:hover': { bgcolor: '#000' } }}>Comment</Button>
      </Box>
    </Box>
  );
}

function Comment({ cm, onDelete }) {
  return (
    <Box sx={{ bgcolor: COMMENT_BG, borderLeft: `3px solid ${COMMENT_LINE}`, borderRadius: 1.5, px: 1.25, py: 0.75, mt: 0.75 }}>
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75 }}>
        <RateReviewOutlined sx={{ fontSize: 15, color: COMMENT_LINE }} />
        <Typography sx={{ fontSize: 12.5, fontWeight: 600 }}>{cm.author}</Typography>
        <Typography sx={{ fontSize: 12, color: c.label }}>{fmtDmyTime(cm.createdAt)}</Typography>
        <Box sx={{ flex: 1 }} />
        {onDelete && (
          <Tooltip title="Delete comment" arrow>
            <IconButton size="small" aria-label="Delete comment" onClick={() => onDelete(cm)} sx={{ p: 0.25 }}><DeleteOutline sx={{ fontSize: 16 }} /></IconButton>
          </Tooltip>
        )}
      </Box>
      <Typography dir="auto" sx={{ fontSize: 14, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', mt: 0.25 }}>{cm.text}</Typography>
    </Box>
  );
}

const WHO = (m, prior) => {
  if (m.role === 'customer') return 'Customer';
  if (m.role === 'bot') return 'Tabby Bot';
  if (m.role === 'note') return `${prior ? 'Previous agent' : 'Trainee'} internal note, ${m.actor}`;
  if (m.auto) return `Automated message in ${prior ? 'the previous agent' : 'the trainee'}'s name, ${m.actor}`;
  return `${prior ? 'Previous agent' : 'Trainee'}, ${m.actor}`;
};

function Message({ m, comments, editable, onAdd, onDelete }) {
  const [open, setOpen] = useState(false);
  const { tz } = useMarket();
  const right = m.role === 'agent' || m.role === 'bot' || m.role === 'note';
  const bg = m.role === 'note' ? c.note : right ? c.agentBubble : c.customerBubble;
  return (
    <Box id={`msg-${m.id}`} sx={{ display: 'flex', flexDirection: 'column', alignItems: right ? 'flex-end' : 'flex-start', px: 1, py: 0.5, opacity: m.prior ? 0.7 : 1 }}>
      <Box sx={{ maxWidth: '88%', minWidth: 220, position: 'relative', '&:hover .add-comment': { opacity: 1 } }}>
        <Box sx={{ bgcolor: bg, borderRadius: 3, px: 1.75, py: 1, outline: comments.length ? `2px solid ${COMMENT_LINE}` : 'none' }}>
          <Typography sx={{ color: c.label, fontSize: 12.5, mb: 0.25 }}>{WHO(m, m.prior)} · {fmtTime(m.ts, tz)}</Typography>
          {m.subject && <Typography dir="auto" sx={{ fontWeight: 600, fontSize: 14, mb: 0.5 }}>{m.subject}</Typography>}
          <Typography component="div" dir="auto" sx={{ fontSize: 14.5, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', lineHeight: 1.55 }}>{m.text}</Typography>
          {m.attachments?.map((a) => <Typography key={a.name} sx={{ fontSize: 13, color: c.label, mt: 0.5 }}>Attachment: {a.name}</Typography>)}
        </Box>
        {editable && !open && (
          <Tooltip title="Comment on this message" arrow>
            <IconButton
              className="add-comment"
              size="small"
              aria-label="Comment on this message"
              onClick={() => setOpen(true)}
              sx={{ position: 'absolute', top: 4, [right ? 'left' : 'right']: -34, opacity: { xs: 1, md: 0.35 }, bgcolor: '#fff', boxShadow: '0 1px 4px rgba(0,0,0,.15)', '&:hover': { bgcolor: '#fff' } }}
            >
              <AddCommentOutlined sx={{ fontSize: 17 }} />
            </IconButton>
          </Tooltip>
        )}
        {comments.map((cm) => <Comment key={cm.id} cm={cm} onDelete={editable ? onDelete : null} />)}
        {open && <CommentBox onCancel={() => setOpen(false)} onSave={async (text) => { const ok = await onAdd(m.id, text); if (ok) setOpen(false); return ok; }} />}
      </Box>
    </Box>
  );
}

// onAdd(messageId | null, text) returns true when saved. Without onAdd the thread is read only.
export default function ReviewThread({ ticket, comments, onAdd, onDelete, showSystem = false }) {
  const editable = Boolean(onAdd);
  // Message times in the ticket's time zone, like the candidate saw them. Comments keep the reader's own.
  const { tz } = useMarket();
  const byMessage = new Map();
  for (const cm of comments) {
    const k = cm.messageId ?? '';
    if (!byMessage.has(k)) byMessage.set(k, []);
    byMessage.get(k).push(cm);
  }
  const general = byMessage.get('') ?? [];
  const items = ticket.conversation.filter((m) => showSystem || m.role !== 'system' || /^Ticket reopened/.test(m.text));
  return (
    <Box>
      {items.map((m) =>
        m.role === 'system' ? (
          <Typography key={m.id} sx={{ textAlign: 'center', color: /^Ticket reopened/.test(m.text) ? COMMENT_LINE : c.label, fontWeight: /^Ticket reopened/.test(m.text) ? 600 : 400, fontSize: 12.5, py: 0.5 }}>
            {/^Ticket reopened/.test(m.text) ? 'Handover: the customer came back. Earlier messages were handled by another agent.' : m.text} · {fmtTime(m.ts, tz)}
          </Typography>
        ) : (
          <Message key={m.id} m={m} comments={byMessage.get(m.id) ?? []} editable={editable} onAdd={onAdd} onDelete={onDelete} />
        ),
      )}
      <Box sx={{ borderTop: `1px solid ${c.line}`, mt: 1.5, pt: 1.5 }}>
        <Typography sx={{ fontWeight: 600, fontSize: 14.5 }}>Overall feedback</Typography>
        {general.length === 0 && !editable && <Typography sx={{ fontSize: 13.5, color: c.label }}>None.</Typography>}
        {general.map((cm) => <Comment key={cm.id} cm={cm} onDelete={editable ? onDelete : null} />)}
        {editable && <CommentBox placeholder="Feedback on the ticket as a whole" onSave={(text) => onAdd(null, text)} />}
      </Box>
    </Box>
  );
}
