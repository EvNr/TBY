// Review: an admin reads one ticket in full, live or finished, and pins comments for the trainee.
// Linked by the ticket's unique id: /admin/ticket/<id>.
import React, { useCallback, useEffect, useState } from 'react';
import { Link as RouterLink, useParams } from 'react-router-dom';
import Box from '@mui/material/Box';
import Typography from '@mui/material/Typography';
import Button from '@mui/material/Button';
import Alert from '@mui/material/Alert';
import Tabs from '@mui/material/Tabs';
import Tab from '@mui/material/Tab';
import Switch from '@mui/material/Switch';
import FormControlLabel from '@mui/material/FormControlLabel';
import CircularProgress from '@mui/material/CircularProgress';
import ArrowBack from '@mui/icons-material/ArrowBack';
import ContentCopyOutlined from '@mui/icons-material/ContentCopyOutlined';
import { c } from '../theme.js';
import { api } from '../api.js';
import { MarketProvider, StatusChip, fmtDmyTime, fmtSeconds, marketOf, regionLabel } from '../crm/common.jsx';
import EvaluationTab from '../crm/EvaluationTab.jsx';
import ReviewThread from '../crm/ReviewThread.jsx';
import ManualAssessment from '../crm/ManualAssessment.jsx';

const STATUS = { open: ['Live', 'green'], grading: ['Grading', 'orange'], graded: ['Graded', 'gray'], archived: ['Graded', 'gray'], grade_failed: ['Grading failed', 'red'], queued: ['Waiting for the customer', 'orange'] };

export default function Review() {
  const { ref } = useParams();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [tab, setTab] = useState('evaluation');
  const [showSystem, setShowSystem] = useState(false);
  const [copied, setCopied] = useState(false);

  const load = useCallback(() => api.get(`/api/admin/review/${ref}`).then(setData).catch((e) => setError(e.message)), [ref]);
  useEffect(() => {
    load();
  }, [load]);
  // A live ticket keeps updating, so an admin can follow a trainee while they work.
  const live = data && ['open', 'grading', 'queued'].includes(data.ticket.status);
  useEffect(() => {
    if (!live) return undefined;
    const timer = setInterval(load, 8000);
    return () => clearInterval(timer);
  }, [live, load]);

  const addComment = async (messageId, text) => {
    try {
      const d = await api.post(`/api/admin/review/${ref}/comments`, { messageId, text });
      setData((x) => ({ ...x, comments: d.comments }));
      return true;
    } catch (e) {
      setError(e.message);
      return false;
    }
  };
  const deleteComment = async (cm) => {
    try {
      const d = await api.post(`/api/admin/review/${ref}/comments/${cm.id}/delete`);
      setData((x) => ({ ...x, comments: d.comments }));
    } catch (e) {
      setError(e.message);
    }
  };

  if (!data) {
    return (
      <Box sx={{ minHeight: '100vh', display: 'grid', placeItems: 'center', bgcolor: c.page }}>
        {error ? <Alert severity="error">{error}</Alert> : <CircularProgress />}
      </Box>
    );
  }
  const t = data.ticket;
  // A practice customer is put away unscored unless an admin chose to score it.
  const [statusLabel, statusTone] = t.practice && t.status === 'archived' && !t.evaluation ? ['Practice, not scored', 'orange'] : STATUS[t.status] ?? [t.status, 'gray'];
  // The ticket's market: its region, and the time zone its times show in, as the candidate saw them.
  const market = marketOf(t);
  return (
    <MarketProvider ticket={t}>
    <Box sx={{ minHeight: '100vh', bgcolor: c.page }}>
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5, px: { xs: 2, md: 3 }, py: 1.25, bgcolor: '#fff', borderBottom: `1px solid ${c.line}`, flexWrap: 'wrap' }}>
        <Button component={RouterLink} to="/admin" startIcon={<ArrowBack />} sx={{ color: c.text }}>Admin</Button>
        <Typography sx={{ fontWeight: 600, fontSize: 17 }}>Ticket review</Typography>
        <StatusChip label={statusLabel} tone={statusTone} />
        <Box sx={{ flex: 1 }} />
        <Typography sx={{ fontSize: 13, color: c.label, fontFamily: 'monospace' }}>{t.ref}</Typography>
        <Button
          size="small"
          startIcon={<ContentCopyOutlined sx={{ fontSize: 16 }} />}
          onClick={() => {
            navigator.clipboard?.writeText(window.location.href);
            setCopied(true);
            setTimeout(() => setCopied(false), 1500);
          }}
          sx={{ color: c.text }}
        >
          {copied ? 'Copied' : 'Copy link'}
        </Button>
      </Box>

      <Box sx={{ px: { xs: 2, md: 3 }, py: 2 }}>
        {error && <Alert severity="error" onClose={() => setError('')} sx={{ mb: 2 }}>{error}</Alert>}
        <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: { xs: 1.5, md: 3 }, bgcolor: '#fff', borderRadius: 3, p: 2, mb: 2 }}>
          {[
            ['Trainee', `${t.trainee} (${t.username})`],
            ['Region', regionLabel(t.region ?? market.region)],
            ['Scenario', t.scenarioTitle],
            ['Customer', `${t.account.customer.name}, ${t.mood}`],
            ['Language, channel', `${t.customerLang === 'ar' ? 'Arabic' : 'English'}, ${t.channel === 'email' ? 'Email' : 'Chat'}`],
            ['Stage', t.stageLabel],
            ['Opened', fmtDmyTime(t.openedAt, market.tz)],
            ['Finished', t.finishedAt ? fmtDmyTime(t.finishedAt, market.tz) : '—'],
            ...(t.handover ? [['Handover from', t.handover.fromUser]] : []),
            ...(t.timeUp ? [['Submitted', 'Time ran out']] : []),
            ...(t.evaluation?.score !== undefined && t.evaluation?.score !== null ? [['Score', `${t.evaluation.score}, ${t.evaluation.band}${t.evaluation.cap?.applied ? ` (capped at ${t.evaluation.cap.limit})` : ''}`]] : []),
          ].map(([k, v]) => (
            <Box key={k} sx={{ minWidth: 120, maxWidth: '100%' }}>
              <Typography sx={{ fontSize: 12.5, color: c.label }}>{k}</Typography>
              <Typography sx={{ fontSize: 14.5, fontWeight: 500, overflowWrap: 'anywhere' }}>{v}</Typography>
            </Box>
          ))}
        </Box>

        <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', lg: 'minmax(0, 1.1fr) minmax(0, 1fr)' }, gap: 2, alignItems: 'start' }}>
          <Box sx={{ bgcolor: '#fff', borderRadius: 3, p: 2 }}>
            <Box sx={{ display: 'flex', alignItems: 'center', mb: 1 }}>
              <Typography sx={{ fontWeight: 600, fontSize: 16 }}>Conversation</Typography>
              <Box sx={{ flex: 1 }} />
              <FormControlLabel control={<Switch size="small" checked={showSystem} onChange={(e) => setShowSystem(e.target.checked)} />} label={<Typography sx={{ fontSize: 13 }}>System events</Typography>} />
            </Box>
            <Typography sx={{ fontSize: 13, color: c.label, mb: 1.5 }}>
              Use the comment button beside a message to pin a comment to it. Comments are visible to admins only.
            </Typography>
            <ReviewThread ticket={t} comments={data.comments} onAdd={addComment} onDelete={deleteComment} showSystem={showSystem} />
          </Box>

          <Box sx={{ bgcolor: '#fff', borderRadius: 3, p: 2, position: { lg: 'sticky' }, top: 16, maxHeight: { lg: 'calc(100vh - 32px)' }, overflowY: 'auto' }}>
            <Tabs value={tab} onChange={(_, v) => setTab(v)} variant="scrollable" scrollButtons="auto" sx={{ mb: 1.5, minHeight: 40, '& .MuiTab-root': { minHeight: 40 } }}>
              <Tab value="evaluation" label="Evaluation" />
              <Tab value="activity" label={`Investigation (${t.activity.length})`} />
              <Tab value="manual" label={data.manual ? `Manual QA (${data.manual.score})` : 'Manual QA'} />
            </Tabs>
            {tab === 'evaluation' &&
              // A practice customer is never evaluated on finish; an open one can still be scored here.
              ((t.status === 'open' && !t.practice) || t.status === 'queued' ? (
                <Typography sx={{ color: c.label, fontSize: 14 }}>The ticket is still open. The evaluation runs when the trainee finishes it.</Typography>
              ) : (
                <EvaluationTab ticket={t} retryUrl={`/api/admin/tickets/${t.id}/regrade`} onTicket={() => load()} />
              ))}
            {tab === 'manual' && <ManualAssessment key={t.ref} ticket={t} manual={data.manual} onSaved={(m) => setData((x) => ({ ...x, manual: m }))} />}
            {tab === 'activity' && (
              <Box>
                {t.activity.length === 0 && <Typography sx={{ fontSize: 13.5, color: c.label }}>Nothing recorded.</Typography>}
                {t.activity.map((a, i) => (
                  <Box key={i} sx={{ display: 'flex', gap: 1, py: 0.5, borderBottom: `1px solid ${c.line}` }}>
                    <Typography sx={{ fontSize: 12.5, color: c.label, flex: 'none', minWidth: 70, whiteSpace: 'nowrap' }}>{fmtSeconds(a.ts, market.tz)}</Typography>
                    <Typography sx={{ fontSize: 13.5, minWidth: 0, overflowWrap: 'anywhere' }}><b>{a.type.replace(/_/g, ' ')}</b> {a.detail}</Typography>
                  </Box>
                ))}
              </Box>
            )}
            {t.reviewNotes?.length > 0 && (
              <Box sx={{ mt: 2, p: 1.5, border: `1px solid ${c.line}`, borderRadius: 2 }}>
                <Typography sx={{ fontWeight: 600, fontSize: 14, mb: 0.5 }}>Grader checks</Typography>
                {t.reviewNotes.map((n, i) => <Typography key={i} sx={{ fontSize: 13.5, color: c.label }}>{n}</Typography>)}
              </Box>
            )}
          </Box>
        </Box>
      </Box>
    </Box>
    </MarketProvider>
  );
}
