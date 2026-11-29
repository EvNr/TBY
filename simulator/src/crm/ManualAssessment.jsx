// ManualAssessment: an admin grades a finished ticket on the same quality form as the AI grader.
// The Calibration tab of the admin dashboard compares both, area by area.
import React, { useState } from 'react';
import Box from '@mui/material/Box';
import Typography from '@mui/material/Typography';
import Button from '@mui/material/Button';
import Alert from '@mui/material/Alert';
import ToggleButton from '@mui/material/ToggleButton';
import ToggleButtonGroup from '@mui/material/ToggleButtonGroup';
import { c } from '../theme.js';
import { api } from '../api.js';
import { fmtDmyTime } from './common.jsx';

export default function ManualAssessment({ ticket, manual, onSaved }) {
  const e = ticket.evaluation;
  const rows = [
    ...(e?.areas ?? []).map((a) => ({ key: a.key, label: a.label, weight: a.weight, ai: a.passed })),
    ...(e?.compliance ?? []).map((x) => ({ key: x.key, label: `${x.label} (critical)`, weight: null, ai: x.passed })),
  ];
  const [verdicts, setVerdicts] = useState(() => manual?.verdicts ?? {});
  const [note, setNote] = useState(manual?.note ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);

  if (!e || e.error) {
    return <Typography sx={{ color: c.label, fontSize: 14 }}>Manual assessment opens once the AI evaluation is ready, so both use the same form.</Typography>;
  }
  const critical = rows.some((r) => r.weight === null && verdicts[r.key] === false);
  const sum = rows.reduce((s, r) => s + (r.weight && verdicts[r.key] === true ? r.weight : 0), 0);
  // Same cap as the server: wrong or incomplete information, marked only when Resolution fails.
  const capLimit = e.cap?.limit ?? 50;
  const infoWrong = verdicts.resolution === false && verdicts.info_wrong === true;
  const score = critical ? 0 : infoWrong ? Math.min(sum, capLimit) : sum;
  const complete = rows.every((r) => typeof verdicts[r.key] === 'boolean');

  async function save() {
    setBusy(true);
    setError('');
    setSaved(false);
    try {
      const d = await api.post(`/api/admin/review/${ticket.ref}/manual`, { verdicts, note });
      onSaved(d.manual);
      setSaved(true);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Box>
      <Typography sx={{ fontSize: 13.5, color: c.label, mb: 1.5 }}>
        Grade the ticket yourself on the same form. The AI verdict is shown for reference. The Calibration tab compares your grades with the AI's.
      </Typography>
      {rows.map((r) => (
        <Box key={r.key} sx={{ display: 'flex', alignItems: 'center', gap: 1, py: 0.75, borderBottom: `1px solid ${c.line}` }}>
          <Box sx={{ flex: 1, minWidth: 0 }}>
            <Typography sx={{ fontSize: 14, fontWeight: 500 }}>{r.label}{r.weight ? ` (${r.weight})` : ''}</Typography>
            <Typography sx={{ fontSize: 12.5, color: r.ai ? c.green : c.red }}>AI: {r.ai ? 'Pass' : 'Fail'}</Typography>
          </Box>
          <ToggleButtonGroup
            size="small"
            exclusive
            value={verdicts[r.key] === undefined ? null : verdicts[r.key] ? 'pass' : 'fail'}
            onChange={(_, v) => v && setVerdicts((x) => ({ ...x, [r.key]: v === 'pass' }))}
            aria-label={`Your verdict for ${r.label}`}
          >
            <ToggleButton value="pass" sx={{ px: 1.5, '&.Mui-selected': { bgcolor: c.greenBg, color: c.green } }}>Pass</ToggleButton>
            <ToggleButton value="fail" sx={{ px: 1.5, '&.Mui-selected': { bgcolor: c.redBg, color: c.red } }}>Fail</ToggleButton>
          </ToggleButtonGroup>
        </Box>
      ))}
      {verdicts.resolution === false && (
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, py: 0.75, borderBottom: `1px solid ${c.line}` }}>
          <Box sx={{ flex: 1, minWidth: 0 }}>
            <Typography sx={{ fontSize: 14, fontWeight: 500 }}>Information given was wrong or incomplete (caps the score at {capLimit})</Typography>
            <Typography sx={{ fontSize: 12.5, color: e.cap?.triggered ? c.red : c.green }}>Evaluation: {e.cap?.triggered ? 'Yes' : 'No'}</Typography>
          </Box>
          <ToggleButtonGroup
            size="small"
            exclusive
            value={verdicts.info_wrong ? 'yes' : 'no'}
            onChange={(_, v) => v && setVerdicts((x) => ({ ...x, info_wrong: v === 'yes' }))}
            aria-label="Information given was wrong or incomplete"
          >
            <ToggleButton value="yes" sx={{ px: 1.5, '&.Mui-selected': { bgcolor: c.redBg, color: c.red } }}>Yes</ToggleButton>
            <ToggleButton value="no" sx={{ px: 1.5, '&.Mui-selected': { bgcolor: c.greenBg, color: c.green } }}>No</ToggleButton>
          </ToggleButtonGroup>
        </Box>
      )}
      <Box
        component="textarea"
        value={note}
        onChange={(ev) => setNote(ev.target.value)}
        placeholder="Why you graded it this way, especially where you disagree with the AI"
        aria-label="Assessment note"
        rows={3}
        sx={{ width: '100%', mt: 1.5, border: `1px solid ${c.line}`, borderRadius: 2, p: 1, font: 'inherit', fontSize: 14, resize: 'vertical' }}
      />
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 2, mt: 1 }}>
        <Typography sx={{ fontWeight: 700, fontSize: 18 }}>{complete ? `Your score: ${score}` : 'Mark every row'}</Typography>
        <Typography sx={{ fontSize: 14, color: c.label }}>AI score: {e.score}</Typography>
        <Box sx={{ flex: 1 }} />
        <Button variant="contained" disabled={!complete || busy} onClick={save} sx={{ bgcolor: c.dark, '&:hover': { bgcolor: '#000' } }}>Save assessment</Button>
      </Box>
      {manual && <Typography sx={{ fontSize: 12.5, color: c.label, mt: 0.75 }}>Last saved by {manual.author}, {fmtDmyTime(manual.updatedAt)}.</Typography>}
      {saved && <Alert severity="success" sx={{ mt: 1 }}>Saved.</Alert>}
      {error && <Alert severity="error" sx={{ mt: 1 }}>{error}</Alert>}
    </Box>
  );
}
