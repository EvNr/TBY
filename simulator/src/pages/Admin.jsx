// Admin: grant and remove trainee access, build and assign assessments, see results, manage admins,
// review training values.
import React, { useCallback, useEffect, useRef, useState } from 'react';
import Box from '@mui/material/Box';
import Typography from '@mui/material/Typography';
import Paper from '@mui/material/Paper';
import Tabs from '@mui/material/Tabs';
import Tab from '@mui/material/Tab';
import Button from '@mui/material/Button';
import TextField from '@mui/material/TextField';
import Switch from '@mui/material/Switch';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableContainer from '@mui/material/TableContainer';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import Dialog from '@mui/material/Dialog';
import DialogTitle from '@mui/material/DialogTitle';
import DialogContent from '@mui/material/DialogContent';
import DialogActions from '@mui/material/DialogActions';
import Alert from '@mui/material/Alert';
import Chip from '@mui/material/Chip';
import Tooltip from '@mui/material/Tooltip';
import IconButton from '@mui/material/IconButton';
import LinearProgress from '@mui/material/LinearProgress';
import MenuItem from '@mui/material/MenuItem';
import ToggleButton from '@mui/material/ToggleButton';
import ToggleButtonGroup from '@mui/material/ToggleButtonGroup';
import PersonAddAltOutlined from '@mui/icons-material/PersonAddAltOutlined';
import ContentCopyOutlined from '@mui/icons-material/ContentCopyOutlined';
import KeyOutlined from '@mui/icons-material/KeyOutlined';
import AssessmentOutlined from '@mui/icons-material/AssessmentOutlined';
import { api } from '../api.js';
import { c } from '../theme.js';
import { REGION_OPTIONS, fmtDmyTime, normRegion, regionLabel } from '../crm/common.jsx';
import { Link as RouterLink } from 'react-router-dom';
import AssessmentsPanel from './AssessmentsPanel.jsx';

const card = { p: 2.5, borderRadius: 3.5 };
const dark = { bgcolor: c.dark, '&:hover': { bgcolor: '#000' } };
// Assessments are built for one region. Older ones without a region are Saudi.
const inRegion = (a, region) => normRegion(a.region) === normRegion(region);

function CredentialsDialog({ creds, onClose }) {
  const [copied, setCopied] = useState('');
  if (!creds) return null;
  const text = creds.map((x) => `${x.displayName}\nUsername: ${x.username}\nAccess code: ${x.accessCode}`).join('\n\n');
  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="sm">
      <DialogTitle sx={{ fontWeight: 600 }}>Access details</DialogTitle>
      <DialogContent>
        <Alert severity="warning" sx={{ mb: 2 }}>Copy these now and share them privately. Access codes are shown only once.</Alert>
        <TableContainer sx={{ border: `1px solid ${c.line}`, borderRadius: 2 }}>
          <Table size="small">
            <TableHead><TableRow><TableCell>Name</TableCell><TableCell>Username</TableCell><TableCell>Access code</TableCell></TableRow></TableHead>
            <TableBody>
              {creds.map((x) => (
                <TableRow key={x.username}>
                  <TableCell>{x.displayName}</TableCell>
                  <TableCell>{x.username}</TableCell>
                  <TableCell sx={{ fontFamily: 'Consolas, monospace', fontWeight: 600 }}>{x.accessCode}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </TableContainer>
      </DialogContent>
      <DialogActions sx={{ px: 3, pb: 2 }}>
        <Button startIcon={<ContentCopyOutlined />} onClick={() => navigator.clipboard.writeText(text).then(() => setCopied('Copied'), () => setCopied('Could not copy. Select the text instead.'))} sx={{ color: c.text }}>{copied || 'Copy all'}</Button>
        <Button variant="contained" onClick={onClose} sx={dark}>Done</Button>
      </DialogActions>
    </Dialog>
  );
}

function AddTraineesDialog({ open, onClose, onCreated }) {
  const [names, setNames] = useState('');
  const [cohort, setCohort] = useState('');
  const [quota, setQuota] = useState('');
  const [assessmentId, setAssessmentId] = useState('');
  const [ticketLang, setTicketLang] = useState('mixed');
  // No default: every cohort is granted for a region on purpose.
  const [region, setRegion] = useState('');
  const [assessments, setAssessments] = useState([]);
  const regionAssessments = region ? assessments.filter((a) => inRegion(a, region)) : [];
  useEffect(() => {
    if (!open) return;
    // Each time the dialog opens, the region (and so the assessment) is chosen again. Cohort, limit and
    // ticket language are kept, since the next cohort often shares them.
    setRegion('');
    setAssessmentId('');
    api.get('/api/admin/assessments').then((d) => setAssessments(d.assessments)).catch(() => {});
  }, [open]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  async function submit() {
    setBusy(true);
    setError('');
    try {
      const d = await api.post('/api/admin/trainees', { names: names.split('\n'), cohort, region, ticketQuota: quota.trim(), assessmentId: assessmentId || null, ticketLang });
      setNames('');
      setRegion('');
      setAssessmentId('');
      onCreated(d.created);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Dialog open={open} onClose={onClose} fullWidth maxWidth="sm">
      <DialogTitle sx={{ fontWeight: 600 }}>Grant access</DialogTitle>
      <DialogContent>
        {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
        <Typography sx={{ fontSize: 14, color: c.label, mb: 2 }}>Trainees sign in with a username and access code. No email address or Tabby account is needed.</Typography>
        <TextField label="Trainee names, one per line" multiline minRows={4} fullWidth value={names} onChange={(e) => setNames(e.target.value)} sx={{ mb: 2 }} />
        <TextField label="Cohort (optional)" fullWidth value={cohort} onChange={(e) => setCohort(e.target.value)} sx={{ mb: 2 }} />
        <TextField
          select
          required
          label="Region"
          fullWidth
          value={region}
          onChange={(e) => {
            const next = e.target.value;
            setRegion(next);
            // An assessment of the other region cannot be given to these trainees.
            if (assessmentId && !assessments.some((a) => a.id === assessmentId && inRegion(a, next))) setAssessmentId('');
          }}
          helperText="General shows UAE content everywhere: the Knowledge Hub, tickets, customers and grading. Use it for candidates outside Saudi Arabia."
          sx={{ mb: 2 }}
        >
          {REGION_OPTIONS.map(([v, l]) => <MenuItem key={v} value={v}>{l}</MenuItem>)}
        </TextField>
        <TextField
          select
          label="Assessment"
          fullWidth
          disabled={!region}
          value={assessmentId}
          onChange={(e) => setAssessmentId(e.target.value)}
          helperText={region ? 'The fixed set of tickets, time limit and tools. Without one, trainees get varied tickets, one at a time.' : 'Choose the region first. Only assessments of that region are listed.'}
          sx={{ mb: 2 }}
        >
          <MenuItem value="">None</MenuItem>
          {regionAssessments.map((a) => <MenuItem key={a.id} value={a.id}>{a.name}</MenuItem>)}
        </TextField>
        <TextField
          select
          label="Ticket language"
          fullWidth
          value={ticketLang}
          onChange={(e) => setTicketLang(e.target.value)}
          helperText="English only or Arabic only applies to every ticket, also those an assessment sets. Mixed is mostly English."
          sx={{ mb: 2 }}
        >
          {TICKET_LANGS.map(([v, l]) => <MenuItem key={v} value={v}>{l}</MenuItem>)}
        </TextField>
        <TextField
          label="Tickets each trainee receives (optional)"
          disabled={Boolean(assessmentId)}
          type="number"
          fullWidth
          value={quota}
          onChange={(e) => setQuota(e.target.value)}
          helperText={assessmentId ? 'Set by the assessment.' : 'For example 10. They arrive one by one like real customers, then stop. Leave empty for no limit.'}
          slotProps={{ htmlInput: { min: 1, max: 500 } }}
        />
      </DialogContent>
      <DialogActions sx={{ px: 3, pb: 2 }}>
        <Button onClick={onClose} sx={{ color: c.text }}>Cancel</Button>
        <Button variant="contained" disabled={busy || !names.trim() || !region} onClick={submit} sx={dark}>Create access</Button>
      </DialogActions>
    </Dialog>
  );
}

// A practice customer as the admin sees it: scored by an admin, being scored, or not scored.
const practiceLabel = (r) => (r.score !== null && r.score !== undefined ? 'Practice, scored by an admin' : r.status === 'grading' ? 'Practice, being scored' : r.status === 'grade_failed' ? 'Practice, scoring failed' : 'Practice, not scored');
// A practice customer that has a reply and no score yet: left open, put away, or a failed scoring.
const canScore = (r) => r.practice && r.replied && (r.score === null || r.score === undefined) && ['open', 'archived', 'grade_failed'].includes(r.status);

// One row per ticket. Review opens the full conversation, where comments are pinned for the trainee.
// onScore, when given, offers to score a practice customer that was never scored.
function TicketRows({ rows, showTrainee, onScore, scoring }) {
  return (
    <TableContainer sx={{ border: `1px solid ${c.line}`, borderRadius: 2 }}>
      <Table size="small">
        <TableHead>
          <TableRow>
            {showTrainee && <TableCell>Trainee</TableCell>}
            <TableCell>Scenario</TableCell><TableCell>Customer</TableCell><TableCell>Language, channel</TableCell><TableCell>Status</TableCell><TableCell>Opened</TableCell><TableCell align="right">Score</TableCell><TableCell align="right">Comments</TableCell><TableCell />
          </TableRow>
        </TableHead>
        <TableBody>
          {rows.map((r) => (
            <TableRow key={r.id} hover>
              {showTrainee && <TableCell sx={{ fontWeight: 500 }}>{r.trainee}</TableCell>}
              <TableCell>
                {r.practice && <Chip size="small" label={practiceLabel(r)} sx={{ bgcolor: r.score !== null && r.score !== undefined ? c.blueBg : c.orangeBg, color: r.score !== null && r.score !== undefined ? c.blue : c.orange, fontWeight: 600, mr: 1, mb: 0.25 }} />}
                {r.title}
                {r.handoverFrom && <Typography sx={{ fontSize: 12.5, color: c.label }}>Handover from {r.handoverFrom}</Typography>}
              </TableCell>
              <TableCell>{r.mood}</TableCell>
              <TableCell>{r.lang === 'ar' ? 'Arabic' : 'English'}, {r.channel === 'email' ? 'Email' : 'Chat'}</TableCell>
              <TableCell>
                {r.status === 'open' ? <Chip size="small" label="Live" sx={{ bgcolor: c.greenBg, color: c.green, fontWeight: 600 }} /> : r.status === 'queued' ? 'Waiting for the customer' : r.stage}
                {r.timeUp && <Typography sx={{ fontSize: 12.5, color: c.orange }}>Time ran out</Typography>}
              </TableCell>
              <TableCell>{fmtDmyTime(r.openedAt)}</TableCell>
              <TableCell align="right" sx={{ fontWeight: 600 }}>
                {r.status === 'grading' ? <Typography component="span" sx={{ fontSize: 13, color: c.label }}>Scoring…</Typography> : r.status === 'grade_failed' ? <Typography component="span" sx={{ fontSize: 13, color: c.red }}>Failed</Typography> : r.score ?? '—'}
                {r.capped && <Typography sx={{ fontSize: 12, color: c.orange, fontWeight: 500 }}>capped</Typography>}
              </TableCell>
              <TableCell align="right">{r.comments ?? '—'}</TableCell>
              <TableCell align="right" sx={{ whiteSpace: 'nowrap' }}>
                {onScore && canScore(r) && (
                  <Button size="small" disabled={Boolean(scoring)} onClick={() => onScore(r)} sx={{ mr: 0.5 }}>{scoring === r.id ? 'Scoring…' : r.status === 'grade_failed' ? 'Retry scoring' : 'Score it'}</Button>
                )}
                <Button size="small" component={RouterLink} to={`/admin/ticket/${r.ref}`}>Review</Button>
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </TableContainer>
  );
}

function ResultsDialog({ trainee, onClose, onChanged }) {
  const [rows, setRows] = useState(null);
  const [ask, setAsk] = useState(null);
  const [scoring, setScoring] = useState(null);
  const [error, setError] = useState('');
  // A failed refresh keeps the rows already shown; only a failed first load shows none.
  const load = useCallback(() => api.get(`/api/admin/trainees/${trainee.id}/results`).then((d) => setRows(d.results)).catch((e) => {
    setRows((x) => x ?? []);
    setError(e.message);
  }), [trainee]);
  useEffect(() => {
    if (trainee) load();
  }, [trainee, load]);
  // While a ticket is being scored, look again every few seconds until the score is in, then
  // refresh the Trainees page so its average includes it.
  const busy = (rows ?? []).some((r) => r.status === 'grading');
  const wasBusy = useRef(false);
  // A score was asked for here, so the Trainees page is refreshed when the dialog closes too.
  const scored = useRef(false);
  const close = () => {
    if (scored.current) onChanged?.();
    onClose();
  };
  useEffect(() => {
    if (wasBusy.current && !busy) onChanged?.();
    wasBusy.current = busy;
    if (!busy) return undefined;
    const timer = setInterval(load, 5000);
    return () => clearInterval(timer);
  }, [busy, load, onChanged]);
  async function score(r) {
    setAsk(null);
    setScoring(r.id);
    setError('');
    try {
      await api.post(`/api/admin/tickets/${r.id}/score-practice`);
      scored.current = true;
      await load();
      onChanged?.();
    } catch (err) {
      setError(err.message);
    } finally {
      setScoring(null);
    }
  }
  if (!trainee) return null;
  // Practice is scored only for a candidate who never started: after that, the assessment counts.
  const scorable = !trainee.startedAt;
  const unscored = scorable ? (rows ?? []).filter(canScore) : [];
  return (
    <Dialog open onClose={close} fullWidth maxWidth="lg">
      <DialogTitle sx={{ fontWeight: 600 }}>{trainee.displayName}: tickets and scores</DialogTitle>
      <DialogContent>
        {error && <Alert severity="error" sx={{ mb: 1.5 }} onClose={() => setError('')}>{error}</Alert>}
        {unscored.length > 0 && (
          <Alert severity="info" sx={{ mb: 1.5 }}>
            This candidate handled practice customers but never started the assessment. Practice is not scored on its own. Use Score it to grade a practice conversation like an assessment ticket, so the candidate does not need to come back.
          </Alert>
        )}
        {!rows ? <LinearProgress /> : rows.length === 0 ? <Typography sx={{ color: c.label }}>No tickets yet.</Typography> : <TicketRows rows={rows} onScore={scorable ? setAsk : undefined} scoring={scoring} />}
      </DialogContent>
      <DialogActions><Button onClick={close} sx={{ color: c.text }}>Close</Button></DialogActions>
      <Dialog open={Boolean(ask)} onClose={() => setAsk(null)} maxWidth="xs" fullWidth>
        <DialogTitle sx={{ fontWeight: 600 }}>Score this practice customer?</DialogTitle>
        <DialogContent>
          <Typography sx={{ fontSize: 14.5, lineHeight: 1.6 }}>
            The conversation is graded as it is, like an assessment ticket. If the candidate still has this customer open, it closes for them. The score shows here, on the Trainees page and in Tickets. The candidate does not see it. This cannot be undone.
          </Typography>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setAsk(null)} sx={{ color: c.text }}>Cancel</Button>
          <Button variant="contained" onClick={() => score(ask)} sx={{ bgcolor: c.dark, '&:hover': { bgcolor: '#000' } }}>Score it</Button>
        </DialogActions>
      </Dialog>
    </Dialog>
  );
}

// AI grades next to admins' manual grades on the same form, to find where the grader prompt needs work.
function CalibrationPanel() {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => {
    api.get('/api/admin/calibration').then(setData).catch((e) => setError(e.message));
  }, []);
  const yesNo = (v) => (v ? 'Pass' : 'Fail');
  function exportCsv() {
    const keys = data.areas.map((a) => a.key);
    const head = ['ticket', 'trainee', 'scenario', 'finished', 'ai_score', 'manual_score', 'difference', ...keys.flatMap((k) => [`ai_${k}`, `manual_${k}`]), 'disagreements', 'ai_reasoning_where_different', 'assessor', 'assessor_note'];
    const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const lines = data.tickets.map((t) => [
      t.ref, t.trainee, t.title, t.finishedAt, t.aiScore, t.manualScore, t.diff,
      ...keys.flatMap((k) => [yesNo(t.ai[k]), yesNo(t.manual[k])]),
      t.disagreements.join(' '), Object.entries(t.aiReasoning).map(([k, v]) => `${k}: ${v}`).join(' | '), t.assessor, t.note,
    ].map(esc).join(','));
    const blob = new Blob([[head.join(','), ...lines].join('\n')], { type: 'text/csv' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'grading-calibration.csv';
    a.click();
    URL.revokeObjectURL(a.href);
  }
  return (
    <Paper elevation={0} sx={card}>
      <Box sx={{ display: 'flex', alignItems: 'flex-start', gap: 2, mb: 2, flexWrap: 'wrap' }}>
        <Box sx={{ flex: 1, minWidth: 260 }}>
          <Typography sx={{ fontWeight: 600, fontSize: 18 }}>Calibration: AI grades against manual grades</Typography>
          <Typography sx={{ color: c.label, fontSize: 14 }}>
            Grade tickets yourself under Review, Manual QA. This page shows where the AI agrees with you, area by area. Export the CSV after the first interviews to tune the grader where it disagrees.
          </Typography>
        </Box>
        {data?.count > 0 && <Button variant="outlined" onClick={exportCsv} sx={{ color: c.text, borderColor: c.line }}>Export CSV</Button>}
      </Box>
      {error && <Alert severity="error">{error}</Alert>}
      {!data && !error && <LinearProgress />}
      {data?.count === 0 && <Typography sx={{ color: c.label, py: 3, textAlign: 'center' }}>No manual grades yet. Open a graded ticket under Tickets, Review, Manual QA.</Typography>}
      {data?.count > 0 && (
        <>
          <Box sx={{ display: 'flex', gap: 4, mb: 2, flexWrap: 'wrap' }}>
            {[['Tickets compared', data.count], ['Average gap in points', data.meanAbsDiff], ['AI minus manual, on average', data.meanDiff > 0 ? `+${data.meanDiff}` : data.meanDiff]].map(([k, v]) => (
              <Box key={k}><Typography sx={{ fontSize: 13, color: c.label }}>{k}</Typography><Typography sx={{ fontSize: 22, fontWeight: 700 }}>{v}</Typography></Box>
            ))}
          </Box>
          <TableContainer sx={{ border: `1px solid ${c.line}`, borderRadius: 2, mb: 3 }}>
            <Table size="small">
              <TableHead><TableRow><TableCell>Area</TableCell><TableCell align="right">Agreement</TableCell><TableCell align="right">AI failed, you passed</TableCell><TableCell align="right">AI passed, you failed</TableCell></TableRow></TableHead>
              <TableBody>
                {data.areas.map((a) => (
                  <TableRow key={a.key}>
                    <TableCell>{a.label}</TableCell>
                    <TableCell align="right" sx={{ fontWeight: 600, color: a.agreement >= 85 ? c.green : a.agreement >= 70 ? c.orange : c.red }}>{a.agreement}%</TableCell>
                    <TableCell align="right">{a.aiStricter}</TableCell>
                    <TableCell align="right">{a.aiLenient}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </TableContainer>
          <TableContainer sx={{ border: `1px solid ${c.line}`, borderRadius: 2 }}>
            <Table size="small">
              <TableHead><TableRow><TableCell>Trainee</TableCell><TableCell>Scenario</TableCell><TableCell align="right">AI</TableCell><TableCell align="right">Manual</TableCell><TableCell align="right">Gap</TableCell><TableCell>Disagreed on</TableCell><TableCell /></TableRow></TableHead>
              <TableBody>
                {data.tickets.map((t) => (
                  <TableRow key={t.ref} hover>
                    <TableCell>{t.trainee}</TableCell>
                    <TableCell>{t.title}</TableCell>
                    <TableCell align="right">{t.aiScore}</TableCell>
                    <TableCell align="right">{t.manualScore}</TableCell>
                    <TableCell align="right" sx={{ fontWeight: 600, color: t.diff === 0 ? c.green : Math.abs(t.diff) >= 25 ? c.red : c.orange }}>{t.diff > 0 ? `+${t.diff}` : t.diff}</TableCell>
                    <TableCell>{t.disagreements.map((k) => data.areas.find((a) => a.key === k)?.label ?? k).join(', ') || 'None'}</TableCell>
                    <TableCell align="right"><Button size="small" component={RouterLink} to={`/admin/ticket/${t.ref}`}>Review</Button></TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </TableContainer>
        </>
      )}
    </Paper>
  );
}

function TicketsPanel() {
  const [rows, setRows] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => {
    api.get('/api/admin/tickets').then((d) => setRows(d.tickets)).catch((e) => setError(e.message));
  }, []);
  return (
    <Paper elevation={0} sx={card}>
      <Typography sx={{ fontWeight: 600, fontSize: 18 }}>All tickets</Typography>
      <Typography sx={{ color: c.label, fontSize: 14, mb: 2 }}>The latest 150. Open Review to read the full conversation and pin comments for other admins. A live ticket keeps updating while you watch.</Typography>
      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
      {!rows ? <LinearProgress /> : rows.length === 0 ? <Typography sx={{ color: c.label }}>No tickets yet.</Typography> : <TicketRows rows={rows} showTrainee />}
    </Paper>
  );
}

// Which assessment a trainee takes. It cannot change once they have started.
function AssessmentCell({ trainee, assessments, onSaved, onError }) {
  const [busy, setBusy] = useState(false);
  async function pick(value) {
    setBusy(true);
    try {
      await api.post(`/api/admin/trainees/${trainee.id}/assessment`, { assessmentId: value || null });
      onSaved();
    } catch (err) {
      onError(err.message);
    } finally {
      setBusy(false);
    }
  }
  if (trainee.startedAt) return <Typography sx={{ fontSize: 14 }}>{trainee.assessmentName ?? 'None'}</Typography>;
  // Only assessments of the trainee's region, plus the one they already have.
  const options = assessments.filter((a) => inRegion(a, trainee.region) || a.id === trainee.assessmentId);
  return (
    <TextField
      select
      size="small"
      value={trainee.assessmentId ?? ''}
      disabled={busy}
      onChange={(e) => pick(e.target.value)}
      slotProps={{ htmlInput: { 'aria-label': `Assessment for ${trainee.displayName}` } }}
      sx={{ minWidth: 150, maxWidth: 220 }}
    >
      <MenuItem value="">None</MenuItem>
      {options.map((a) => <MenuItem key={a.id} value={a.id}>{a.name}</MenuItem>)}
    </TextField>
  );
}

// Which region a trainee is trained for. It cannot change once they have started.
function RegionCell({ trainee, onSaved, onError }) {
  const [busy, setBusy] = useState(false);
  async function pick(value) {
    setBusy(true);
    try {
      await api.post(`/api/admin/trainees/${trainee.id}/region`, { region: value });
      onSaved();
    } catch (err) {
      onError(err.message);
    } finally {
      setBusy(false);
    }
  }
  if (trainee.startedAt) return <Typography sx={{ fontSize: 14, whiteSpace: 'nowrap' }}>{regionLabel(trainee.region)}</Typography>;
  return (
    <TextField
      select
      size="small"
      value={normRegion(trainee.region)}
      disabled={busy}
      onChange={(e) => pick(e.target.value)}
      slotProps={{ htmlInput: { 'aria-label': `Region for ${trainee.displayName}` } }}
      sx={{ minWidth: 140 }}
    >
      {REGION_OPTIONS.map(([v, l]) => <MenuItem key={v} value={v}>{l}</MenuItem>)}
    </TextField>
  );
}

const TICKET_LANGS = [['mixed', 'Mixed'], ['en', 'English only'], ['ar', 'Arabic only']];

// Which language a trainee's tickets are in. Changes apply to the next ticket.
function LanguageCell({ trainee, onSaved, onError }) {
  const [busy, setBusy] = useState(false);
  async function pick(value) {
    setBusy(true);
    try {
      await api.post(`/api/admin/trainees/${trainee.id}/language`, { ticketLang: value });
      onSaved();
    } catch (err) {
      onError(err.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <TextField
      select
      size="small"
      value={trainee.ticketLang ?? 'mixed'}
      disabled={busy}
      onChange={(e) => pick(e.target.value)}
      slotProps={{ htmlInput: { 'aria-label': `Ticket language for ${trainee.displayName}` } }}
      sx={{ minWidth: 130 }}
    >
      {TICKET_LANGS.map(([v, l]) => <MenuItem key={v} value={v}>{l}</MenuItem>)}
    </TextField>
  );
}

const PROGRESS = {
  not_started: ['Not started', c.soft, c.label],
  practice_only: ['Practice only', c.orangeBg, c.orange],
  practice_scored: ['Scored from practice', c.blueBg, c.blue],
  in_progress: ['In progress', c.greenBg, c.green],
  time_up: ['Time ran out', c.orangeBg, c.orange],
  finished: ['Finished', c.soft, c.text],
};

// The ticket limit of one trainee, edited in place. Empty means no limit besides the daily one.
function QuotaCell({ trainee, onSaved, onError }) {
  const [value, setValue] = useState(trainee.ticketQuota ?? '');
  const [busy, setBusy] = useState(false);
  const changed = String(value) !== String(trainee.ticketQuota ?? '');
  async function save() {
    setBusy(true);
    try {
      await api.post(`/api/admin/trainees/${trainee.id}/quota`, { ticketQuota: String(value).trim() });
      onSaved();
    } catch (err) {
      onError(err.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
      <TextField
        size="small"
        type="number"
        placeholder="None"
        value={value}
        onChange={(e) => setValue(e.target.value)}
        onKeyDown={(e) => e.key === 'Enter' && changed && save()}
        slotProps={{ htmlInput: { min: 1, max: 500, 'aria-label': `Ticket limit for ${trainee.displayName}` } }}
        sx={{ width: 84 }}
      />
      {changed && <Button size="small" disabled={busy} onClick={save}>Save</Button>}
    </Box>
  );
}

function TraineesPanel() {
  const [rows, setRows] = useState(null);
  const [adding, setAdding] = useState(false);
  const [creds, setCreds] = useState(null);
  const [results, setResults] = useState(null);
  const [error, setError] = useState('');
  const [assessments, setAssessments] = useState([]);
  const load = useCallback(() => api.get('/api/admin/trainees').then((d) => setRows(d.trainees)).catch((e) => setError(e.message)), []);
  useEffect(() => {
    load();
    api.get('/api/admin/assessments').then((d) => setAssessments(d.assessments)).catch(() => {});
  }, [load]);

  async function toggle(t, active) {
    setRows((list) => list.map((x) => (x.id === t.id ? { ...x, status: active ? 'active' : 'revoked', signedIn: active ? x.signedIn : 0 } : x)));
    try {
      await api.post(`/api/admin/trainees/${t.id}/access`, { active });
    } catch (e) {
      setError(e.message);
    }
    load();
  }
  async function reset(t) {
    try {
      const d = await api.post(`/api/admin/trainees/${t.id}/reset-code`);
      setCreds([d]);
    } catch (e) {
      setError(e.message);
    }
  }

  return (
    <Paper elevation={0} sx={card}>
      <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 2, gap: 2, flexWrap: 'wrap' }}>
        <Box>
          <Typography sx={{ fontWeight: 600, fontSize: 18 }}>Trainee access</Typography>
          <Typography sx={{ color: c.label, fontSize: 14 }}>Turning access off signs the trainee out straight away.</Typography>
        </Box>
        <Button variant="contained" startIcon={<PersonAddAltOutlined />} onClick={() => setAdding(true)} sx={dark}>Grant access</Button>
      </Box>
      {error && <Alert severity="error" onClose={() => setError('')} sx={{ mb: 2 }}>{error}</Alert>}
      {!rows ? <LinearProgress /> : rows.length === 0 ? (
        <Typography sx={{ color: c.label, py: 4, textAlign: 'center' }}>No trainees yet. Use Grant access to add your first cohort.</Typography>
      ) : (
        <TableContainer>
          <Table size="small">
            <TableHead>
              <TableRow>
                <TableCell>Name</TableCell><TableCell>Username</TableCell><TableCell>Cohort</TableCell><TableCell>Region</TableCell><TableCell>Assessment</TableCell><TableCell>Language</TableCell><TableCell>Progress</TableCell><TableCell>Last active</TableCell>
                <TableCell align="right">Tickets received</TableCell><TableCell align="right">Avg score</TableCell>
                <TableCell align="right"><Tooltip title="Questions asked to Ask the Knowledge Hub during the assessment" arrow><span>Questions asked</span></Tooltip></TableCell>
                <TableCell>Ticket limit</TableCell><TableCell>Access</TableCell><TableCell align="right">Actions</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {rows.map((t) => (
                <TableRow key={t.id} hover>
                  <TableCell sx={{ fontWeight: 500 }}>{t.displayName}</TableCell>
                  <TableCell>{t.username}</TableCell>
                  <TableCell>{t.cohort || '—'}</TableCell>
                  <TableCell><RegionCell trainee={t} onSaved={load} onError={setError} /></TableCell>
                  <TableCell><AssessmentCell trainee={t} assessments={assessments} onSaved={load} onError={setError} /></TableCell>
                  <TableCell><LanguageCell trainee={t} onSaved={load} onError={setError} /></TableCell>
                  <TableCell>
                    <Chip size="small" label={PROGRESS[t.progress]?.[0] ?? t.progress} sx={{ bgcolor: PROGRESS[t.progress]?.[1], color: PROGRESS[t.progress]?.[2], fontWeight: 600 }} />
                    {t.progress === 'in_progress' && t.endsAt && <Typography sx={{ fontSize: 12.5, color: c.label, mt: 0.25 }}>Ends {fmtDmyTime(t.endsAt)}</Typography>}
                    {t.progress === 'practice_only' && (
                      <Typography sx={{ fontSize: 12.5, color: c.orange, mt: 0.25 }}>
                        {t.practiceTickets} practice {t.practiceTickets === 1 ? 'customer' : 'customers'}, never pressed Start
                      </Typography>
                    )}
                    {t.progress === 'practice_scored' && (
                      <Typography sx={{ fontSize: 12.5, color: c.blue, mt: 0.25 }}>
                        {t.practiceScored} of {t.practiceTickets} practice {t.practiceTickets === 1 ? 'customer' : 'customers'} scored, never pressed Start
                      </Typography>
                    )}
                  </TableCell>
                  <TableCell>{t.lastActiveAt ? fmtDmyTime(t.lastActiveAt) : 'Never'}</TableCell>
                  <TableCell align="right">{t.assessmentTickets ? `${t.assessmentReceived ?? t.tickets} of ${t.assessmentTickets}` : t.tickets}</TableCell>
                  <TableCell align="right">{t.avgScore ?? '—'}</TableCell>
                  <TableCell align="right">{t.kbAsks}</TableCell>
                  <TableCell>{t.assessmentId ? <Typography sx={{ fontSize: 13.5, color: c.label }}>Set by assessment</Typography> : <QuotaCell trainee={t} onSaved={load} onError={setError} />}</TableCell>
                  <TableCell>
                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
                      <Switch size="small" color="success" checked={t.status === 'active'} slotProps={{ input: { 'aria-label': `Access for ${t.displayName}` } }} onChange={(e) => toggle(t, e.target.checked)} />
                      <Chip size="small" label={t.status === 'active' ? (t.signedIn ? 'Signed in' : 'Active') : 'Removed'} sx={{ bgcolor: t.status === 'active' ? c.greenBg : c.redBg, color: t.status === 'active' ? c.green : c.red, fontWeight: 600 }} />
                    </Box>
                  </TableCell>
                  <TableCell align="right">
                    <Tooltip title="See tickets and scores" arrow><IconButton size="small" aria-label={`Results for ${t.displayName}`} onClick={() => setResults(t)}><AssessmentOutlined fontSize="small" /></IconButton></Tooltip>
                    <Tooltip title="Issue a new access code" arrow><IconButton size="small" aria-label={`New access code for ${t.displayName}`} onClick={() => reset(t)}><KeyOutlined fontSize="small" /></IconButton></Tooltip>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </TableContainer>
      )}
      <AddTraineesDialog open={adding} onClose={() => setAdding(false)} onCreated={(created) => { setAdding(false); setCreds(created); load(); }} />
      <CredentialsDialog key={creds?.[0]?.username ?? 'none'} creds={creds} onClose={() => setCreds(null)} />
      <ResultsDialog key={results?.id ?? 'none'} trainee={results} onClose={() => setResults(null)} onChanged={load} />
    </Paper>
  );
}

function AdminsPanel({ user }) {
  const [rows, setRows] = useState([]);
  const [selfId, setSelfId] = useState(null);
  const [creds, setCreds] = useState(null);
  const [form, setForm] = useState({ username: '', displayName: '', password: '' });
  const [pw, setPw] = useState({ current: '', next: '' });
  const [msg, setMsg] = useState(null);
  const load = useCallback(
    () =>
      api
        .get('/api/admin/admins')
        .then((d) => {
          setRows(d.admins);
          setSelfId(d.selfId);
        })
        .catch(() => {}),
    [],
  );
  useEffect(() => { load(); }, [load]);
  return (
    <Box sx={{ display: 'grid', gap: 2 }}>
      <Paper elevation={0} sx={card}>
        <Typography sx={{ fontWeight: 600, fontSize: 18, mb: 1.5 }}>Admins</Typography>
        {msg && <Alert severity={msg.ok ? 'success' : 'error'} onClose={() => setMsg(null)} sx={{ mb: 2 }}>{msg.text}</Alert>}
        <TableContainer sx={{ mb: 2.5 }}>
          <Table size="small">
            <TableHead><TableRow><TableCell>Name</TableCell><TableCell>Username</TableCell><TableCell>Last active</TableCell><TableCell>Access</TableCell><TableCell align="right">Password</TableCell></TableRow></TableHead>
            <TableBody>
              {rows.map((a) => (
                <TableRow key={a.id}>
                  <TableCell>{a.displayName}</TableCell>
                  <TableCell>{a.username}</TableCell>
                  <TableCell>{a.lastActiveAt ? fmtDmyTime(a.lastActiveAt) : 'Never'}</TableCell>
                  <TableCell>
                    <Switch
                      size="small"
                      color="success"
                      checked={a.status === 'active'}
                      disabled={a.id === selfId}
                      slotProps={{ input: { 'aria-label': `Access for ${a.displayName}` } }}
                      onChange={async (e) => {
                        try {
                          await api.post(`/api/admin/admins/${a.id}/access`, { active: e.target.checked });
                        } catch (err) {
                          setMsg({ ok: false, text: err.message });
                        }
                        load();
                      }}
                    />
                  </TableCell>
                  <TableCell align="right">
                    <Button
                      size="small"
                      disabled={a.id === selfId}
                      onClick={async () => {
                        try {
                          setCreds([await api.post(`/api/admin/admins/${a.id}/reset-password`)]);
                        } catch (err) {
                          setMsg({ ok: false, text: err.message });
                        }
                      }}
                    >
                      New password
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </TableContainer>
        <Typography sx={{ fontWeight: 600, fontSize: 15, mb: 1 }}>Add an admin</Typography>
        <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', md: '1fr 1fr 1fr auto' }, gap: 1.5 }}>
          <TextField size="small" label="Username" value={form.username} onChange={(e) => setForm({ ...form, username: e.target.value })} />
          <TextField size="small" label="Name" value={form.displayName} onChange={(e) => setForm({ ...form, displayName: e.target.value })} />
          <TextField size="small" label="Password (10+ characters)" type="password" autoComplete="new-password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} />
          <Button
            variant="contained"
            sx={dark}
            onClick={async () => {
              try {
                await api.post('/api/admin/admins', form);
                setForm({ username: '', displayName: '', password: '' });
                setMsg({ ok: true, text: 'Admin added.' });
                load();
              } catch (e) {
                setMsg({ ok: false, text: e.message });
              }
            }}
          >
            Add
          </Button>
        </Box>
      </Paper>
      <Paper elevation={0} sx={card}>
        <CredentialsDialog key={creds?.[0]?.username ?? 'none'} creds={creds} onClose={() => setCreds(null)} />
        <Typography sx={{ fontWeight: 600, fontSize: 15, mb: 1 }}>Change your password ({user.username})</Typography>
        <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', md: '1fr 1fr auto' }, gap: 1.5 }}>
          <TextField size="small" label="Current password" type="password" autoComplete="current-password" value={pw.current} onChange={(e) => setPw({ ...pw, current: e.target.value })} />
          <TextField size="small" label="New password (10+ characters)" type="password" autoComplete="new-password" value={pw.next} onChange={(e) => setPw({ ...pw, next: e.target.value })} />
          <Button
            variant="contained"
            sx={dark}
            onClick={async () => {
              try {
                await api.post('/api/admin/change-password', pw);
                setPw({ current: '', next: '' });
                setMsg({ ok: true, text: 'Password changed.' });
              } catch (e) {
                setMsg({ ok: false, text: e.message });
              }
            }}
          >
            Change
          </Button>
        </Box>
      </Paper>
    </Box>
  );
}

function ValuesPanel() {
  const [rows, setRows] = useState([]);
  const [region, setRegion] = useState('SA');
  useEffect(() => {
    let live = true;
    setRows([]);
    api.get(`/api/admin/training-values?region=${region}`).then((d) => live && setRows(d.values)).catch(() => {});
    return () => { live = false; };
  }, [region]);
  return (
    <Paper elevation={0} sx={card}>
      <Box sx={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 2, mb: 2, flexWrap: 'wrap' }}>
        <Box sx={{ flex: 1, minWidth: 260 }}>
          <Typography sx={{ fontWeight: 600, fontSize: 18 }}>Training values</Typography>
          <Typography sx={{ color: c.label, fontSize: 14 }}>Reference values used across the Knowledge Hub, customer scenarios and grading, for the region you pick. All values are for training only.</Typography>
        </Box>
        <ToggleButtonGroup size="small" exclusive value={region} onChange={(_, v) => v && setRegion(v)} aria-label="Region">
          {REGION_OPTIONS.map(([v, l]) => <ToggleButton key={v} value={v} sx={{ px: 1.5, textTransform: 'none' }}>{l}</ToggleButton>)}
        </ToggleButtonGroup>
      </Box>
      <TableContainer>
        <Table size="small">
          <TableHead><TableRow><TableCell>Area</TableCell><TableCell>Item</TableCell><TableCell>Value</TableCell></TableRow></TableHead>
          <TableBody>{rows.map((r, i) => <TableRow key={i}><TableCell sx={{ color: c.label }}>{r.area}</TableCell><TableCell>{r.label}</TableCell><TableCell sx={{ fontWeight: 500 }}>{r.value}</TableCell></TableRow>)}</TableBody>
        </Table>
      </TableContainer>
    </Paper>
  );
}

function UsagePanel() {
  const [u, setU] = useState(null);
  useEffect(() => { api.get('/api/admin/usage').then(setU).catch(() => {}); }, []);
  if (!u) return <LinearProgress />;
  const pct = Math.min(100, (u.spentToday / u.budget) * 100);
  return (
    <Paper elevation={0} sx={card}>
      <Typography sx={{ fontWeight: 600, fontSize: 18 }}>AI usage</Typography>
      <Typography sx={{ color: c.label, fontSize: 14, mb: 2 }}>Provider: {u.provider}. Customers: {u.customerModel}. Grading: {u.graderModel}. Estimated from token counts.</Typography>
      <Typography sx={{ fontSize: 14.5, mb: 0.5 }}>Today: ${u.spentToday.toFixed(4)} of ${u.budget.toFixed(2)} daily cap</Typography>
      <LinearProgress variant="determinate" value={pct} sx={{ height: 8, borderRadius: 4, mb: 2.5 }} />
      <TableContainer>
        <Table size="small">
          <TableHead><TableRow><TableCell>Day</TableCell><TableCell>Model</TableCell><TableCell>Purpose</TableCell><TableCell align="right">Calls</TableCell><TableCell align="right">Input tokens</TableCell><TableCell align="right">Output tokens</TableCell><TableCell align="right">Cost</TableCell></TableRow></TableHead>
          <TableBody>
            {u.rows.map((r, i) => <TableRow key={i}><TableCell>{r.day}</TableCell><TableCell>{r.model}</TableCell><TableCell>{r.purpose}</TableCell><TableCell align="right">{r.calls}</TableCell><TableCell align="right">{r.input_tokens}</TableCell><TableCell align="right">{r.output_tokens}</TableCell><TableCell align="right">${r.cost_usd.toFixed(4)}</TableCell></TableRow>)}
          </TableBody>
        </Table>
      </TableContainer>
    </Paper>
  );
}

export default function Admin({ user, onSignedOut }) {
  const [tab, setTab] = useState('trainees');
  const [generatedPassword, setGeneratedPassword] = useState(false);
  const [aiWarnings, setAiWarnings] = useState([]);
  useEffect(() => {
    api.get('/api/admin/status').then((d) => {
      setGeneratedPassword(d.generatedPasswordInUse);
      setAiWarnings(d.aiWarnings ?? []);
    }).catch(() => {});
  }, [tab]);
  const signOut = async () => {
    await api.post('/api/auth/logout').catch(() => {});
    onSignedOut();
  };
  return (
    <Box sx={{ minHeight: '100vh', bgcolor: c.page }}>
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 2, px: 3, height: 56, bgcolor: '#fff', borderBottom: `1px solid ${c.line}`, flexWrap: 'wrap' }}>
        <Typography sx={{ fontWeight: 700, fontSize: 22, letterSpacing: -1 }}>tabby</Typography>
        <Typography sx={{ fontWeight: 600, fontSize: 15 }}>Training admin</Typography>
        <Box sx={{ flex: 1 }} />
        <Button href="/" sx={{ color: c.text }}>Open simulator</Button>
        <Button href="/kb" target="_blank" rel="noopener" sx={{ color: c.text }}>Knowledge Hub</Button>
        <Typography sx={{ fontSize: 14, color: c.label }}>{user.username}</Typography>
        <Button onClick={signOut} sx={{ color: c.text }}>Sign out</Button>
      </Box>
      <Box sx={{ maxWidth: 1300, mx: 'auto', p: { xs: 1.5, md: 3 } }}>
        {generatedPassword && (
          <Alert severity="warning" sx={{ mb: 2 }} action={<Button color="inherit" size="small" onClick={() => setTab('admins')}>Change it</Button>}>
            You are using the generated first password. Change it, which also deletes the file that holds it.
          </Alert>
        )}
        {aiWarnings.map((w) => <Alert key={w} severity="error" sx={{ mb: 2 }}>{w}</Alert>)}
        <Tabs value={tab} onChange={(_, v) => setTab(v)} variant="scrollable" scrollButtons="auto" sx={{ mb: 2 }}>
          <Tab value="trainees" label="Trainees" />
          <Tab value="assessments" label="Assessments" />
          <Tab value="tickets" label="Tickets" />
          <Tab value="calibration" label="Calibration" />
          <Tab value="values" label="Training values" />
          <Tab value="usage" label="AI usage" />
          <Tab value="admins" label="Admins" />
        </Tabs>
        {tab === 'trainees' && <TraineesPanel />}
        {tab === 'assessments' && <AssessmentsPanel />}
        {tab === 'tickets' && <TicketsPanel />}
        {tab === 'calibration' && <CalibrationPanel />}
        {tab === 'values' && <ValuesPanel />}
        {tab === 'usage' && <UsagePanel />}
        {tab === 'admins' && <AdminsPanel user={user} />}
      </Box>
    </Box>
  );
}
