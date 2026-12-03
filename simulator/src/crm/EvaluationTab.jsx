import React, { useState } from 'react';
import Box from '@mui/material/Box';
import Typography from '@mui/material/Typography';
import CircularProgress from '@mui/material/CircularProgress';
import Button from '@mui/material/Button';
import Alert from '@mui/material/Alert';
import Link from '@mui/material/Link';
import CheckCircleOutline from '@mui/icons-material/CheckCircleOutlineOutlined';
import HighlightOff from '@mui/icons-material/HighlightOff';
import { c } from '../theme.js';
import { StatusChip, useMarket } from './common.jsx';
import { api } from '../api.js';

const HANDLING = { met: 'Met', partly_met: 'Partly', not_met: 'Missed', not_applicable: 'N/A' };

function Verdict({ passed, label }) {
  return (
    <Box sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.5, color: passed ? c.green : c.red, fontWeight: 600, fontSize: 13.5 }}>
      {passed ? <CheckCircleOutline sx={{ fontSize: 18 }} /> : <HighlightOff sx={{ fontSize: 18 }} />}
      {label ?? (passed ? 'Pass' : 'Fail')}
    </Box>
  );
}

function AreaCard({ a, right }) {
  return (
    <Box sx={{ border: `1px solid ${c.line}`, borderRadius: 3, p: 1.75 }}>
      <Box sx={{ display: 'flex', justifyContent: 'space-between', gap: 1, alignItems: 'center', mb: 0.5, flexWrap: 'wrap' }}>
        <Typography sx={{ fontWeight: 600, fontSize: 15, minWidth: 0 }}>{a.label}</Typography>
        <Box sx={{ display: 'flex', gap: 1.5, alignItems: 'center', flex: 'none' }}>
          {right}
          <Verdict passed={a.passed} />
        </Box>
      </Box>
      {a.failedTags?.length > 0 && (
        <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.5, my: 0.75 }}>
          {a.failedTags.map((t) => <StatusChip key={t} label={t} tone="red" />)}
        </Box>
      )}
      {a.coaching && <Typography sx={{ fontSize: 14, mt: 0.5 }}>{a.coaching}</Typography>}
      {a.reasoning && !a.passed && <Typography sx={{ fontSize: 13, color: c.label, mt: 0.5 }}>{a.reasoning}</Typography>}
      {a.evidence?.map((e, i) => (
        <Typography key={i} dir="auto" sx={{ fontSize: 13.5, color: c.label, borderLeft: `3px solid ${c.line}`, pl: 1, mt: 0.75 }}>{e}</Typography>
      ))}
    </Box>
  );
}

const List = ({ title, items, tone }) =>
  items?.length ? (
    <Box sx={{ mb: 1.25 }}>
      <Typography sx={{ fontWeight: 600, fontSize: 14, color: tone, mb: 0.25 }}>{title}</Typography>
      <Box component="ul" sx={{ m: 0, pl: 2.25 }}>
        {items.map((x, i) => <Typography key={i} component="li" sx={{ fontSize: 14, mb: 0.25 }}>{x}</Typography>)}
      </Box>
    </Box>
  ) : null;

// retryUrl: where a failed evaluation is retried. The admin dashboard passes its own route.
export default function EvaluationTab({ ticket, onTicket, retryUrl }) {
  const [retrying, setRetrying] = useState(false);
  const [retryError, setRetryError] = useState('');
  const e = ticket.evaluation;
  // Admins open the article of the ticket's region, whatever their own region is.
  const { region } = useMarket();

  if (ticket.status === 'grading') {
    return (
      <Box sx={{ height: '100%', display: 'grid', placeItems: 'center' }}>
        <Box sx={{ textAlign: 'center' }}>
          <CircularProgress sx={{ color: c.purple }} />
          <Typography sx={{ mt: 2, fontWeight: 500 }}>Reviewing how you handled this customer…</Typography>
          <Typography sx={{ color: c.label, fontSize: 14 }}>Checking your replies and your investigation against the quality form and the KB. This takes about a minute.</Typography>
        </Box>
      </Box>
    );
  }
  if (ticket.status === 'grade_failed' || e?.error) {
    return (
      <Box sx={{ p: 2 }}>
        <Alert severity="error" sx={{ mb: 2 }}>{retryError || e?.error || 'The evaluation failed.'}</Alert>
        <Button
          variant="contained"
          disabled={retrying}
          sx={{ bgcolor: c.dark, '&:hover': { bgcolor: '#000' } }}
          onClick={async () => {
            setRetrying(true);
            setRetryError('');
            try {
              const d = await api.post(retryUrl ?? `/api/tickets/${ticket.id}/finish`, {});
              onTicket(d.ticket);
            } catch (err) {
              setRetryError(err.message);
            } finally {
              setRetrying(false);
            }
          }}
        >
          Retry evaluation
        </Button>
      </Box>
    );
  }
  // Admins only: a practice customer is never scored on its own, but an admin can choose to score it,
  // for a candidate who handled practice customers instead of starting the assessment.
  if (!e && retryUrl && ticket.practice && ['archived', 'open'].includes(ticket.status) && !ticket.ownerStarted) {
    return (
      <Box sx={{ p: 2, maxWidth: 560 }}>
        <Alert severity="info" sx={{ mb: 2 }}>
          {retryError || 'This is a practice customer, so it was not scored. The candidate has not started the assessment, so you can score this conversation as it is, like an assessment ticket. If it is still open, it closes for them. The candidate does not see the score.'}
        </Alert>
        <Button
          variant="contained"
          disabled={retrying}
          sx={{ bgcolor: c.dark, '&:hover': { bgcolor: '#000' } }}
          onClick={async () => {
            setRetrying(true);
            setRetryError('');
            try {
              const d = await api.post(`/api/admin/tickets/${ticket.id}/score-practice`, {});
              onTicket(d.ticket);
            } catch (err) {
              setRetryError(err.message);
            } finally {
              setRetrying(false);
            }
          }}
        >
          Score this ticket
        </Button>
      </Box>
    );
  }
  if (!e) return null;

  const scoreColor = e.critical ? c.red : e.score >= 75 ? c.green : e.score >= 50 ? c.orange : c.red;
  const issue = e.areas.filter((a) => a.pillar === 'Issue Handling');
  const soft = e.areas.filter((a) => a.pillar === 'Soft Skills');

  return (
    <Box sx={{ overflowY: 'auto', height: '100%', pr: 1 }}>
      <Box sx={{ display: 'flex', gap: 2.5, alignItems: 'center', mb: 2.5, flexWrap: 'wrap' }}>
        <Box sx={{ position: 'relative', width: 96, height: 96, flex: 'none' }}>
          <CircularProgress variant="determinate" value={100} size={96} thickness={4} sx={{ color: c.line, position: 'absolute' }} />
          <CircularProgress variant="determinate" value={e.score} size={96} thickness={4} sx={{ color: scoreColor, position: 'absolute' }} />
          <Box sx={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center' }}>
            <Typography data-testid="eval-score" sx={{ fontWeight: 700, fontSize: 26 }}>{e.score}</Typography>
          </Box>
        </Box>
        <Box sx={{ flex: 1, minWidth: 220 }}>
          <Typography sx={{ fontWeight: 700, fontSize: 19, color: scoreColor }}>{e.band}</Typography>
          {e.cap?.applied && <Typography sx={{ fontSize: 13.5, fontWeight: 600, color: c.orange }}>Capped at {e.cap.limit}: the information given was wrong or incomplete</Typography>}
          <Typography sx={{ fontSize: 14, mt: 0.25 }}>{e.scenarioTitle}</Typography>
          <Typography sx={{ fontSize: 13.5, color: c.label }}>
            Customer: {e.moodLabel}, {e.lang === 'ar' ? 'Arabic' : 'English'}, {e.channel === 'email' ? 'Email' : 'Chat'}
          </Typography>
        </Box>
      </Box>
      {e.critical && <Alert severity="error" sx={{ mb: 2 }}>A compliance check failed, so the final score is 0.</Alert>}
      {e.noReply && <Alert severity="error" sx={{ mb: 2 }}>No real reply was sent to the customer (only empty, test or placeholder text), so all four areas failed.</Alert>}
      {!e.critical && !e.noReply && e.cap?.applied && <Alert severity="warning" sx={{ mb: 2 }}>The information given to the customer was wrong or incomplete, so the score is capped at {e.cap.limit} out of 100. Without the cap it would be {e.cap.uncapped}.</Alert>}
      {e.timeUp && <Alert severity="info" sx={{ mb: 2 }}>The assessment time ran out before this ticket was finished. It was submitted as it was and graded on what was done.</Alert>}
      <Typography sx={{ fontSize: 14.5, mb: 2.5 }}>{e.summary}</Typography>

      {e.understanding && (
        <>
          <Typography sx={{ fontWeight: 600, fontSize: 13, color: c.label, mb: 1 }}>WHAT HAPPENED</Typography>
          <Box sx={{ border: `1px solid ${c.line}`, borderRadius: 3, p: 1.75, mb: 2.5, display: 'grid', gap: 0.75 }}>
            <Typography sx={{ fontSize: 14 }}><b>Customer needed:</b> {e.understanding.customer_need}</Typography>
            <Typography sx={{ fontSize: 14 }}><b>Your resolution:</b> {e.understanding.final_resolution}</Typography>
            <Typography sx={{ fontSize: 14 }}><b>Outcome:</b> {e.understanding.outcome}</Typography>
          </Box>
        </>
      )}

      {e.expectedHandling?.length > 0 && (
        <>
          <Typography sx={{ fontWeight: 600, fontSize: 13, color: c.label, mb: 1 }}>EXPECTED HANDLING</Typography>
          <Box sx={{ border: `1px solid ${c.line}`, borderRadius: 3, p: 1.75, mb: 2.5, display: 'grid', gap: 1 }}>
            {e.expectedHandling.map((h, i) => (
              <Box key={i} sx={{ display: 'flex', gap: 1, alignItems: 'flex-start' }}>
                <StatusChip label={HANDLING[h.status] ?? h.status} tone={h.status === 'met' ? 'green' : h.status === 'not_met' ? 'red' : h.status === 'partly_met' ? 'orange' : 'gray'} />
                <Box>
                  <Typography sx={{ fontSize: 14 }}>{h.item}</Typography>
                  {h.evidence && <Typography dir="auto" sx={{ fontSize: 13, color: c.label }}>{h.evidence}</Typography>}
                </Box>
              </Box>
            ))}
          </Box>
        </>
      )}

      <Typography sx={{ fontWeight: 600, fontSize: 13, color: c.label, mb: 1 }}>ISSUE HANDLING</Typography>
      <Box sx={{ display: 'grid', gap: 1.25, mb: 2.5 }}>
        {issue.map((a) => <AreaCard key={a.key} a={a} right={<Typography sx={{ fontSize: 13.5, color: c.label }}>{a.points} / {a.weight}</Typography>} />)}
      </Box>
      <Typography sx={{ fontWeight: 600, fontSize: 13, color: c.label, mb: 1 }}>SOFT SKILLS</Typography>
      <Box sx={{ display: 'grid', gap: 1.25, mb: 2.5 }}>
        {soft.map((a) => <AreaCard key={a.key} a={a} right={<Typography sx={{ fontSize: 13.5, color: c.label }}>{a.points} / {a.weight}</Typography>} />)}
      </Box>
      <Typography sx={{ fontWeight: 600, fontSize: 13, color: c.label, mb: 1 }}>COMPLIANCE (CRITICAL)</Typography>
      <Box sx={{ display: 'grid', gap: 1.25, mb: 2.5 }}>
        {e.compliance.map((a) => <AreaCard key={a.key} a={a} />)}
      </Box>

      <Typography sx={{ fontWeight: 600, fontSize: 13, color: c.label, mb: 1 }}>HOW YOU INVESTIGATED</Typography>
      <Box sx={{ border: `1px solid ${c.line}`, borderRadius: 3, p: 1.75, mb: 2.5 }}>
        <List title="Checked well" items={e.investigation.checked_well} tone={c.green} />
        <List title="Missed" items={e.investigation.missed} tone={c.red} />
        {e.investigation.kb_use && <Typography sx={{ fontSize: 14 }}><b>KB use:</b> {e.investigation.kb_use}</Typography>}
      </Box>

      {e.modelReply && (
        <>
          <Typography sx={{ fontWeight: 600, fontSize: 13, color: c.label, mb: 1 }}>A STRONG REPLY COULD LOOK LIKE</Typography>
          <Box dir="auto" sx={{ bgcolor: c.agentBubble, borderRadius: 3, p: 1.75, fontSize: 14.5, mb: 2.5, whiteSpace: 'pre-wrap' }}>{e.modelReply}</Box>
        </>
      )}
      <Typography sx={{ fontSize: 14, mb: 3 }}>
        Read again:{' '}
        {e.kb.map((k, i) => (
          <React.Fragment key={k.slug}>
            {i > 0 && ', '}
            <Link href={`/kb/article/${k.slug}?region=${region}`} target="_blank" rel="noopener" sx={{ color: c.purple }}>{k.title}</Link>
          </React.Fragment>
        ))}
      </Typography>
    </Box>
  );
}
