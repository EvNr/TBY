// Helper: the dark button at bottom right and its Select Procedure panel, as in the screenshots.
import React, { useEffect, useMemo, useState } from 'react';
import Box from '@mui/material/Box';
import Typography from '@mui/material/Typography';
import Paper from '@mui/material/Paper';
import IconButton from '@mui/material/IconButton';
import InputBase from '@mui/material/InputBase';
import Dialog from '@mui/material/Dialog';
import DialogTitle from '@mui/material/DialogTitle';
import DialogContent from '@mui/material/DialogContent';
import DialogActions from '@mui/material/DialogActions';
import Button from '@mui/material/Button';
import TextField from '@mui/material/TextField';
import MenuItem from '@mui/material/MenuItem';
import Alert from '@mui/material/Alert';
import Checkbox from '@mui/material/Checkbox';
import FormControlLabel from '@mui/material/FormControlLabel';
import BoltOutlined from '@mui/icons-material/BoltOutlined';
import CloseOutlined from '@mui/icons-material/CloseOutlined';
import SearchOutlined from '@mui/icons-material/SearchOutlined';
import ContentCopyOutlined from '@mui/icons-material/ContentCopyOutlined';
import { c } from '../theme.js';
import { fmtDate, useMarket } from './common.jsx';
import { api, logActivity } from '../api.js';

const SECTIONS = [
  {
    title: 'PINNED', color: '#F4A6A6', items: [
      ['escalate:Disputes', 'Escalate to Disputes team'],
      ['escalate:Escalations', 'Escalate to Escalations team'],
      ['create_fraud_case', 'Create fraud case'],
      ['report_technical_issue', 'Report technical issue'],
    ],
  },
  {
    title: 'ACCOUNT', color: '#9AA3AE', items: [
      ['top_up_wallet', 'Account: Top up wallet'],
    ],
  },
  {
    title: 'GENERAL', color: '#E7B6F0', items: [
      ['extend_due_date', 'Pay Later: Extend due date'],
      ['create_payment_link', 'Pay Later: Create payment link'],
      ['create_virtual_iban', 'Pay Later: Create virtual IBAN'],
    ],
  },
];

const NO_FORM = new Set(['create_virtual_iban']);

function ProcedureForm({ form, ticket, reasons, onClose, onDone }) {
  const [name, team] = form.key.split(':');
  const purchases = ticket.account.purchases;
  const [v, setV] = useState({
    purchaseId: form.preset?.purchaseId ?? purchases[0]?.id ?? '',
    installment: '',
    installments: [],
    reason: '',
    days: '',
    amount: '',
    notes: '',
    description: '',
    context: '',
  });
  const [error, setError] = useState('');
  const [result, setResult] = useState(null);
  const [busy, setBusy] = useState(false);
  const set = (patch) => setV((o) => ({ ...o, ...patch }));
  const purchase = purchases.find((p) => p.id === v.purchaseId);
  const { tz, currency } = useMarket();

  async function submit() {
    setBusy(true);
    setError('');
    const params = {
      extend_due_date: { purchaseId: v.purchaseId, installment: v.installment, reason: v.reason, days: v.days },
      create_payment_link: { purchaseId: v.purchaseId, installments: v.installments, reason: v.reason },
      top_up_wallet: { amount: v.amount, reason: v.reason },
      create_fraud_case: { purchaseId: v.purchaseId, notes: v.notes },
      escalate: { team, reason: v.context },
      report_technical_issue: { description: v.description },
      create_virtual_iban: {},
    }[name];
    try {
      const d = await api.post(`/api/tickets/${ticket.id}/procedure`, { name, params });
      onDone(d.ticket);
      if (d.result && Object.keys(d.result).length) setResult(d.result);
      else onClose();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  const titles = Object.fromEntries(SECTIONS.flatMap((s) => s.items));
  const orderSelect = (
    <TextField select label="Order" value={v.purchaseId} onChange={(e) => set({ purchaseId: e.target.value, installment: '', installments: [] })} fullWidth>
      {purchases.map((p) => <MenuItem key={p.id} value={p.id}>{p.merchant.name}, {fmtDate(p.date, tz)}</MenuItem>)}
    </TextField>
  );

  if (result) {
    const value = result.link ?? result.iban;
    return (
      <Dialog open onClose={onClose} fullWidth maxWidth="xs">
        <DialogTitle sx={{ fontWeight: 600 }}>{titles[form.key]}</DialogTitle>
        <DialogContent>
          <Alert severity="success" sx={{ mb: value ? 1.5 : 0 }}>{result.message}</Alert>
          {value && (
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, bgcolor: c.soft, borderRadius: 2, p: 1.25 }}>
              <Typography sx={{ flex: 1, fontSize: 13.5, overflowWrap: 'anywhere' }} dir="ltr">{value}</Typography>
              <IconButton size="small" aria-label="Copy" onClick={() => navigator.clipboard?.writeText(value)}><ContentCopyOutlined fontSize="small" /></IconButton>
            </Box>
          )}
        </DialogContent>
        <DialogActions><Button onClick={onClose}>Done</Button></DialogActions>
      </Dialog>
    );
  }

  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="xs">
      <DialogTitle sx={{ fontWeight: 600 }}>{titles[form.key]}</DialogTitle>
      <DialogContent>
        <Box sx={{ display: 'grid', gap: 2, pt: 1 }}>
          {error && <Alert severity="error">{error}</Alert>}
          {NO_FORM.has(name) && (
            <Typography sx={{ fontSize: 14 }}>
              This creates a temporary IBAN linked to the customer&apos;s wallet.
            </Typography>
          )}
          {name === 'extend_due_date' && (
            <>
              {orderSelect}
              <TextField select label="Installment" value={v.installment} onChange={(e) => set({ installment: e.target.value })} fullWidth>
                {purchase?.installments.map((i) => <MenuItem key={i.n} value={i.n}>{i.n} of {purchase.installments.length}, due {fmtDate(i.due, tz)} ({i.status.toLowerCase()})</MenuItem>)}
              </TextField>
              <TextField select label="Reason" value={v.reason} onChange={(e) => set({ reason: e.target.value })} fullWidth>
                {reasons.map((r) => <MenuItem key={r.key} value={r.key}>{r.issue}</MenuItem>)}
              </TextField>
              <TextField label="Days to extend" type="number" value={v.days} onChange={(e) => set({ days: e.target.value })} fullWidth />
            </>
          )}
          {name === 'create_payment_link' && (
            <>
              {orderSelect}
              <Box>
                <Typography sx={{ fontSize: 13.5, color: c.label, mb: 0.5 }}>Installments to pay</Typography>
                {purchase?.installments.filter((i) => i.status === 'UPCOMING' || i.status === 'OVERDUE').map((i) => (
                  <FormControlLabel
                    key={i.n}
                    sx={{ display: 'block', m: 0 }}
                    control={<Checkbox size="small" checked={v.installments.includes(i.n)} onChange={(e) => set({ installments: e.target.checked ? [...v.installments, i.n] : v.installments.filter((n) => n !== i.n) })} />}
                    label={`${i.n} of ${purchase.installments.length}, due ${fmtDate(i.due, tz)} (${i.status.toLowerCase()})`}
                  />
                ))}
                {purchase?.installments.some((i) => i.status === 'PAUSED') && (
                  <Typography sx={{ fontSize: 13, color: c.label }}>Repayments on this order are paused while the dispute is reviewed.</Typography>
                )}
              </Box>
              <TextField label="Reason" value={v.reason} onChange={(e) => set({ reason: e.target.value })} fullWidth />
            </>
          )}
          {name === 'top_up_wallet' && (
            <>
              <TextField label={`Amount (${currency})`} type="number" value={v.amount} onChange={(e) => set({ amount: e.target.value })} fullWidth />
              <TextField label="Reason" value={v.reason} onChange={(e) => set({ reason: e.target.value })} fullWidth />
            </>
          )}
          {name === 'create_fraud_case' && (
            <>
              {orderSelect}
              <TextField label="Customer's answers and notes" multiline minRows={4} value={v.notes} onChange={(e) => set({ notes: e.target.value })} fullWidth />
            </>
          )}
          {name === 'escalate' && <TextField label="Context for the team" multiline minRows={4} value={v.context} onChange={(e) => set({ context: e.target.value })} fullWidth />}
          {name === 'report_technical_issue' && <TextField label="Describe the issue" multiline minRows={4} value={v.description} onChange={(e) => set({ description: e.target.value })} fullWidth />}
        </Box>
      </DialogContent>
      <DialogActions sx={{ px: 3, pb: 2 }}>
        <Button onClick={onClose} sx={{ color: c.text }}>Cancel</Button>
        <Button variant="contained" onClick={submit} disabled={busy} sx={{ bgcolor: c.dark, '&:hover': { bgcolor: '#000' } }}>Confirm</Button>
      </DialogActions>
    </Dialog>
  );
}

export default function Helper({ ticket, onTicket, externalForm, onExternalFormHandled, reasons }) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const [form, setForm] = useState(null);

  useEffect(() => {
    if (externalForm) {
      setForm(externalForm);
      onExternalFormHandled();
    }
  }, [externalForm, onExternalFormHandled]);

  const finished = ticket.status !== 'open';
  useEffect(() => {
    if (finished) setOpen(false);
  }, [finished]);

  const sections = useMemo(() => {
    const t = q.trim().toLowerCase();
    return SECTIONS.map((s) => ({ ...s, items: s.items.filter(([, label]) => label.toLowerCase().includes(t)) })).filter((s) => s.items.length);
  }, [q]);

  return (
    <>
      {open && !finished && (
        <Paper elevation={8} sx={{ position: 'fixed', right: 22, bottom: 64, width: 400, maxWidth: 'calc(100vw - 44px)', maxHeight: 'min(70vh, 620px)', borderRadius: 4, p: 2.5, display: 'flex', flexDirection: 'column', zIndex: 1200 }}>
          <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 1.5 }}>
            <Typography sx={{ fontWeight: 600, fontSize: 18 }}>Select Procedure</Typography>
            <IconButton size="small" aria-label="Close" onClick={() => setOpen(false)}><CloseOutlined fontSize="small" /></IconButton>
          </Box>
          <Box sx={{ display: 'flex', alignItems: 'center', border: `1px solid ${c.line}`, borderRadius: 5, px: 1.5, height: 40, mb: 1.5 }}>
            <SearchOutlined sx={{ color: c.label, fontSize: 20, mr: 1 }} />
            <InputBase placeholder="Search" value={q} onChange={(e) => setQ(e.target.value)} sx={{ flex: 1, fontSize: 14 }} slotProps={{ input: { 'aria-label': 'Search procedures' } }} />
          </Box>
          <Box sx={{ overflowY: 'auto', flex: 1 }}>
            {sections.map((s) => (
              <Box key={s.title} sx={{ mb: 2 }}>
                <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75, mb: 0.5 }}>
                  <Box sx={{ width: 14, height: 14, borderRadius: 0.5, bgcolor: s.color }} />
                  <Typography sx={{ fontSize: 12, fontWeight: 600, color: c.label }}>{s.title}</Typography>
                </Box>
                {s.items.map(([key, label]) => (
                  <Box
                    key={key}
                    role="button"
                    tabIndex={0}
                    onClick={() => { setForm({ key }); setOpen(false); }}
                    onKeyDown={(e) => { if (e.key === 'Enter') { setForm({ key }); setOpen(false); } }}
                    sx={{ py: 1, px: 0.75, borderRadius: 1.5, fontSize: 14.5, cursor: 'pointer', '&:hover': { bgcolor: c.soft } }}
                  >
                    {label}
                  </Box>
                ))}
              </Box>
            ))}
            {!sections.length && <Typography sx={{ color: c.label, fontSize: 14 }}>No procedure found.</Typography>}
          </Box>
        </Paper>
      )}
      <Button
        data-tour="helper"
        startIcon={<BoltOutlined sx={{ color: '#F5821F' }} />}
        onClick={() => {
          if (!open) logActivity(ticket.id, 'helper_open', '');
          setOpen((o) => !o);
        }}
        disabled={finished}
        sx={{ position: 'fixed', right: 64, bottom: 0, bgcolor: c.dark, color: '#fff', borderRadius: '10px 10px 0 0', px: 2.25, py: 1, zIndex: 1100, fontSize: 15, '&:hover': { bgcolor: '#000' }, '&.Mui-disabled': { bgcolor: c.faint, color: '#fff' } }}
      >
        Helper
      </Button>
      {form && <ProcedureForm form={form} ticket={ticket} reasons={reasons} onClose={() => setForm(null)} onDone={onTicket} />}
    </>
  );
}
