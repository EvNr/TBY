// AssessmentsPanel: admins build fixed assessments: which tickets, in what order, in which language,
// channel and customer mood, with a time limit and the tools candidates may use. Each assessment is
// for one region, and only that region's scenarios can be picked.
import React, { useEffect, useState } from 'react';
import Box from '@mui/material/Box';
import Typography from '@mui/material/Typography';
import Paper from '@mui/material/Paper';
import Button from '@mui/material/Button';
import IconButton from '@mui/material/IconButton';
import TextField from '@mui/material/TextField';
import MenuItem from '@mui/material/MenuItem';
import Switch from '@mui/material/Switch';
import FormControlLabel from '@mui/material/FormControlLabel';
import Alert from '@mui/material/Alert';
import LinearProgress from '@mui/material/LinearProgress';
import Autocomplete from '@mui/material/Autocomplete';
import Tooltip from '@mui/material/Tooltip';
import Chip from '@mui/material/Chip';
import ArrowUpward from '@mui/icons-material/ArrowUpward';
import ArrowDownward from '@mui/icons-material/ArrowDownward';
import DeleteOutline from '@mui/icons-material/DeleteOutlineOutlined';
import AddOutlined from '@mui/icons-material/AddOutlined';
import { api } from '../api.js';
import { c } from '../theme.js';
import { REGION_OPTIONS, normRegion, regionLabel } from '../crm/common.jsx';

const card = { p: 2.5, borderRadius: 3.5 };
const dark = { bgcolor: c.dark, '&:hover': { bgcolor: '#000' } };
const LANGS = [['any', 'Any'], ['en', 'English'], ['ar', 'Arabic']];
const CHANNELS = [['any', 'Any'], ['chat', 'Chat'], ['email', 'Email']];
// A new assessment has no region until the admin picks one.
const blank = () => ({ name: '', region: '', timeLimitMin: '', maxAtOnce: 1, kbAssistant: false, handover: false, items: [{ scenarios: [], lang: 'en', channel: 'chat', mood: 'any' }] });

function Editor({ initial, moods, onSaved, onCancel }) {
  // Saved assessments from before regions are Saudi.
  const [a, setA] = useState(() => ({ ...initial, region: initial.region === '' ? '' : normRegion(initial.region), timeLimitMin: initial.timeLimitMin ?? '' }));
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [catalog, setCatalog] = useState([]);
  // Once candidates have it, the region stays as it is.
  const regionFixed = Boolean(a.id) && a.candidates > 0;
  useEffect(() => {
    if (!a.region) {
      setCatalog([]);
      return undefined;
    }
    let live = true;
    api.get(`/api/admin/scenarios?region=${a.region}`).then((d) => {
      if (!live) return;
      setCatalog(d.scenarios);
      // A scenario that does not serve this region cannot stay in the assessment.
      const ids = new Set(d.scenarios.map((s) => s.id));
      setA((x) => ({ ...x, items: x.items.map((it) => ({ ...it, scenarios: it.scenarios.filter((id) => ids.has(id)) })) }));
    }).catch((e) => live && setError(e.message));
    return () => { live = false; };
  }, [a.region]);
  const set = (patch) => setA((x) => ({ ...x, ...patch }));
  const setItem = (i, patch) => setA((x) => ({ ...x, items: x.items.map((it, j) => (j === i ? { ...it, ...patch } : it)) }));
  const move = (i, d) => setA((x) => {
    const items = [...x.items];
    const j = i + d;
    if (j < 0 || j >= items.length) return x;
    [items[i], items[j]] = [items[j], items[i]];
    return { ...x, items };
  });
  async function save() {
    setBusy(true);
    setError('');
    try {
      const body = { ...a, timeLimitMin: String(a.timeLimitMin).trim() };
      const d = await api.post(a.id ? `/api/admin/assessments/${a.id}` : '/api/admin/assessments', body);
      onSaved(d.assessment);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }
  const byId = Object.fromEntries(catalog.map((s) => [s.id, s]));
  return (
    <Paper elevation={0} sx={{ ...card, mb: 2 }}>
      <Typography sx={{ fontWeight: 600, fontSize: 18, mb: 2 }}>{a.id ? 'Edit assessment' : 'New assessment'}</Typography>
      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', md: '2fr 1fr 1fr 1fr' }, gap: 2, mb: 2 }}>
        <TextField label="Name" value={a.name} onChange={(e) => set({ name: e.target.value })} />
        <TextField
          select
          required
          label="Region"
          value={a.region}
          disabled={regionFixed}
          onChange={(e) => set({ region: e.target.value })}
          helperText={regionFixed ? 'Fixed: candidates have this assessment.' : 'Sets which scenarios you can pick.'}
        >
          {REGION_OPTIONS.map(([v, l]) => <MenuItem key={v} value={v}>{l}</MenuItem>)}
        </TextField>
        <TextField label="Time limit in minutes" type="number" value={a.timeLimitMin} onChange={(e) => set({ timeLimitMin: e.target.value })} helperText="Empty for no limit" slotProps={{ htmlInput: { min: 5, max: 480 } }} />
        <TextField select label="Customers at once" value={a.maxAtOnce} onChange={(e) => set({ maxAtOnce: Number(e.target.value) })}>
          {[1, 2, 3].map((n) => <MenuItem key={n} value={n}>{n}</MenuItem>)}
        </TextField>
      </Box>
      <Box sx={{ display: 'flex', gap: 3, flexWrap: 'wrap', mb: 2 }}>
        <FormControlLabel control={<Switch checked={a.kbAssistant} onChange={(e) => set({ kbAssistant: e.target.checked })} />} label="Allow &quot;Ask the Knowledge Hub&quot;" />
        <FormControlLabel control={<Switch checked={a.handover} onChange={(e) => set({ handover: e.target.checked })} />} label="Allow handovers between candidates" />
      </Box>
      <Typography sx={{ fontWeight: 600, fontSize: 15, mb: 0.5 }}>Tickets, in order</Typography>
      <Typography sx={{ fontSize: 13.5, color: c.label, mb: 1.5 }}>
        Every candidate gets these tickets in this order. Pick one scenario per ticket for an identical test, or a few equivalent ones so answers are harder to share. "Any" is settled once per candidate.
      </Typography>
      {a.items.map((it, i) => (
        <Box key={i} sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', lg: '28px minmax(0, 3fr) 130px 130px 200px auto' }, gap: 1, alignItems: 'center', py: 1, borderTop: `1px solid ${c.line}` }}>
          <Typography sx={{ fontWeight: 600, color: c.label }}>{i + 1}</Typography>
          <Autocomplete
            multiple
            size="small"
            disabled={!a.region}
            options={catalog.map((s) => s.id)}
            groupBy={(id) => byId[id]?.article ?? ''}
            getOptionLabel={(id) => byId[id]?.title ?? id}
            value={it.scenarios}
            onChange={(_, v) => setItem(i, { scenarios: v.slice(0, 10) })}
            renderInput={(params) => <TextField {...params} label="Scenario" placeholder={!a.region ? 'Choose the region first' : it.scenarios.length ? '' : 'Choose a scenario'} />}
          />
          <TextField select size="small" label="Language" value={it.lang} onChange={(e) => setItem(i, { lang: e.target.value })}>
            {LANGS.map(([v, l]) => <MenuItem key={v} value={v}>{l}</MenuItem>)}
          </TextField>
          <TextField select size="small" label="Channel" value={it.channel} onChange={(e) => setItem(i, { channel: e.target.value })}>
            {CHANNELS.map(([v, l]) => <MenuItem key={v} value={v}>{l}</MenuItem>)}
          </TextField>
          <TextField select size="small" label="Customer mood" value={it.mood} onChange={(e) => setItem(i, { mood: e.target.value })}>
            <MenuItem value="any">Any</MenuItem>
            {moods.map((m) => <MenuItem key={m.key} value={m.key}>{m.label}</MenuItem>)}
          </TextField>
          <Box sx={{ display: 'flex' }}>
            <Tooltip title="Move up" arrow><span><IconButton size="small" disabled={i === 0} onClick={() => move(i, -1)} aria-label={`Move ticket ${i + 1} up`}><ArrowUpward fontSize="small" /></IconButton></span></Tooltip>
            <Tooltip title="Move down" arrow><span><IconButton size="small" disabled={i === a.items.length - 1} onClick={() => move(i, 1)} aria-label={`Move ticket ${i + 1} down`}><ArrowDownward fontSize="small" /></IconButton></span></Tooltip>
            <Tooltip title="Remove" arrow><span><IconButton size="small" disabled={a.items.length === 1} onClick={() => set({ items: a.items.filter((_, j) => j !== i) })} aria-label={`Remove ticket ${i + 1}`}><DeleteOutline fontSize="small" /></IconButton></span></Tooltip>
          </Box>
        </Box>
      ))}
      <Button startIcon={<AddOutlined />} onClick={() => set({ items: [...a.items, { scenarios: [], lang: 'en', channel: 'chat', mood: 'any' }] })} sx={{ color: c.text, mt: 1 }}>Add a ticket</Button>
      <Box sx={{ display: 'flex', gap: 1, justifyContent: 'flex-end', mt: 2 }}>
        <Button onClick={onCancel} sx={{ color: c.text }}>Cancel</Button>
        <Button variant="contained" disabled={busy || !a.region} onClick={save} sx={dark}>Save assessment</Button>
      </Box>
    </Paper>
  );
}

export default function AssessmentsPanel() {
  const [rows, setRows] = useState(null);
  const [moods, setMoods] = useState([]);
  const [editing, setEditing] = useState(null);
  const [error, setError] = useState('');
  const load = () => api.get('/api/admin/assessments').then((d) => setRows(d.assessments)).catch((e) => setError(e.message));
  useEffect(() => {
    load();
    api.get('/api/admin/scenarios').then((d) => setMoods(d.moods)).catch((e) => setError(e.message));
  }, []);
  async function remove(a) {
    setError('');
    try {
      await api.post(`/api/admin/assessments/${a.id}/delete`);
      load();
    } catch (err) {
      setError(err.message);
    }
  }
  return (
    <Box>
      {editing && <Editor key={editing.id ?? `new-${editing.name}`} initial={editing} moods={moods} onCancel={() => setEditing(null)} onSaved={() => { setEditing(null); load(); }} />}
      <Paper elevation={0} sx={card}>
        <Box sx={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 2, mb: 2, flexWrap: 'wrap' }}>
          <Box>
            <Typography sx={{ fontWeight: 600, fontSize: 18 }}>Assessments</Typography>
            <Typography sx={{ color: c.label, fontSize: 14 }}>A fixed set of tickets, so every candidate is measured on the same cases. Assign one to each candidate on the Trainees page.</Typography>
          </Box>
          {!editing && <Button variant="contained" startIcon={<AddOutlined />} onClick={() => setEditing(blank())} sx={dark}>New assessment</Button>}
        </Box>
        {error && <Alert severity="error" onClose={() => setError('')} sx={{ mb: 2 }}>{error}</Alert>}
        {!rows ? <LinearProgress /> : rows.length === 0 ? (
          <Typography sx={{ color: c.label, py: 3, textAlign: 'center' }}>No assessments yet. Candidates without one get random tickets.</Typography>
        ) : rows.map((a) => (
          <Box key={a.id} sx={{ display: 'flex', alignItems: 'center', gap: 2, py: 1.25, borderTop: `1px solid ${c.line}`, flexWrap: 'wrap' }}>
            <Box sx={{ flex: 1, minWidth: 220 }}>
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap' }}>
                <Typography sx={{ fontWeight: 600 }}>{a.name}</Typography>
                <Chip size="small" label={regionLabel(a.region)} sx={{ bgcolor: c.soft, fontWeight: 500 }} />
              </Box>
              <Typography sx={{ fontSize: 13.5, color: c.label }}>
                {a.items.length} {a.items.length === 1 ? 'ticket' : 'tickets'} · {a.timeLimitMin ? `${a.timeLimitMin} min` : 'no time limit'} · {a.maxAtOnce} at once · assistant {a.kbAssistant ? 'on' : 'off'} · handovers {a.handover ? 'on' : 'off'} · {a.candidates} {a.candidates === 1 ? 'candidate' : 'candidates'}
              </Typography>
            </Box>
            <Button size="small" onClick={() => setEditing(a)}>Edit</Button>
            {/* A started assessment cannot change, so a variant starts from a copy. */}
            <Button size="small" onClick={() => setEditing({ ...a, id: undefined, name: `${a.name} (copy)` })}>Copy</Button>
            <Button size="small" color="error" onClick={() => remove(a)}>Delete</Button>
          </Box>
        ))}
      </Paper>
    </Box>
  );
}
