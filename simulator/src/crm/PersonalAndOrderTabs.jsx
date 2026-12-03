// The Personal information tab and the per-order tab of the right-hand pane.
import React, { useState } from 'react';
import Box from '@mui/material/Box';
import Typography from '@mui/material/Typography';
import Tooltip from '@mui/material/Tooltip';
import IconButton from '@mui/material/IconButton';
import Menu from '@mui/material/Menu';
import MenuItem from '@mui/material/MenuItem';
import Dialog from '@mui/material/Dialog';
import DialogTitle from '@mui/material/DialogTitle';
import DialogContent from '@mui/material/DialogContent';
import Popover from '@mui/material/Popover';
import Link from '@mui/material/Link';
import MoreHoriz from '@mui/icons-material/MoreHoriz';
import ChevronRight from '@mui/icons-material/ChevronRight';
import ExpandMore from '@mui/icons-material/ExpandMore';
import VerifiedUserOutlined from '@mui/icons-material/VerifiedUserOutlined';
import ErrorOutline from '@mui/icons-material/ErrorOutlineOutlined';
import EditOutlined from '@mui/icons-material/EditOutlined';
import AddOutlined from '@mui/icons-material/AddOutlined';
import CreditCardOutlined from '@mui/icons-material/CreditCardOutlined';
import CheckCircleOutline from '@mui/icons-material/CheckCircleOutlineOutlined';
import { c } from '../theme.js';
import { Amount, CurrencySign, DecorIcon, GrayChip, Kv, MerchantLogo, Section, StatusChip, fmtDate, fmtNum, splitSx, splitLeftSx, useMarket } from './common.jsx';
import EventsPanel from './EventsPanel.jsx';
import { logActivity } from '../api.js';

function Restrictions({ list }) {
  if (!list.length) return null;
  const title = (
    <Box sx={{ p: 0.5, minWidth: 240 }}>
      {list.map((r) => (
        <Box key={r.group} sx={{ mb: 0.75 }}>
          <Typography sx={{ fontWeight: 600, fontSize: 14 }}>{r.group}</Typography>
          {r.lines.map((l) => <Typography key={l} sx={{ fontSize: 13.5, pl: 1 }}>• {l}</Typography>)}
        </Box>
      ))}
    </Box>
  );
  return (
    <Tooltip title={title} arrow placement="bottom-start">
      <Box tabIndex={0} sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.5, bgcolor: c.redBg, color: c.red, borderRadius: 4, px: 1.25, py: 0.4, fontSize: 13.5, mt: 1, cursor: 'help' }}>
        <ErrorOutline sx={{ fontSize: 15 }} /> Has restrictions
      </Box>
    </Tooltip>
  );
}

const CollectionCard = ({ label, children }) => (
  <Box sx={{ border: `1px solid ${c.line}`, borderRadius: 2.5, p: 1.25, textAlign: 'center' }}>
    <Box sx={{ fontWeight: 500, fontSize: 15 }}>{children}</Box>
    <Typography sx={{ color: c.label, fontSize: 13, textDecoration: 'underline dotted' }}>{label}</Typography>
  </Box>
);
const money = (v) => <><CurrencySign size={13} />{fmtNum(v)}</>;

export function PersonalTab({ ticket, onProcedure, simple = false }) {
  const cust = ticket.account.customer;
  const col = cust.collections;
  const { tz, idName, phoneIdCheck } = useMarket();
  // The ID's name in this market (National ID, Emirates ID). The phone-to-ID check exists only in
  // markets that have one.
  const idLabel = cust.nationalId.label ?? idName;
  const [menu, setMenu] = useState(null);
  const blockedByAgent = cust.restrictions.some((r) => r.group === 'Antifraud');
  const act = (name) => {
    setMenu(null);
    onProcedure(name, {});
  };
  return (
    <Box sx={splitSx('minmax(0, 1fr) minmax(0, 1fr)', 2.5)}>
      <Box sx={splitLeftSx}>
        <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
          <Box>
            <Typography sx={{ fontWeight: 600, fontSize: 16 }}>{cust.name}</Typography>
            <Typography sx={{ color: c.label, fontSize: 14 }}>{cust.nationality}</Typography>
            <Restrictions list={cust.restrictions} />
          </Box>
          {!simple && <DecorIcon label="Edit" icon={<EditOutlined sx={{ fontSize: 19 }} />} />}
        </Box>
        <Section
          title="Account details"
          sx={{ mt: 2 }}
          right={
            <>
              <IconButton size="small" aria-label="Account actions" onClick={(e) => setMenu(e.currentTarget)}><MoreHoriz /></IconButton>
              <Menu anchorEl={menu} open={Boolean(menu)} onClose={() => setMenu(null)}>
                <MenuItem disabled={blockedByAgent || ticket.status !== 'open'} onClick={() => act('block_account')}>Block account</MenuItem>
                <MenuItem disabled={!blockedByAgent || ticket.status !== 'open'} onClick={() => act('unblock_account')}>Unblock account</MenuItem>
              </Menu>
            </>
          }
        >
          <Kv label="Email"><Box sx={{ display: 'inline-flex', gap: 1, alignItems: 'center', flexWrap: 'wrap', justifyContent: 'flex-end' }}>{cust.email} <StatusChip label="VERIFIED" /></Box></Kv>
          <Kv label="Customer ID">…{cust.id.slice(-5)}</Kv>
          <Kv label="Phone number">{cust.phone}</Kv>
          <Kv label="Nationality">{cust.nationality}</Kv>
          <Kv label="Language">{cust.language}</Kv>
          <Kv label="Password">{cust.password}</Kv>
        </Section>
        <Section
          title={<Box component="span" sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.75 }}>{idLabel} <VerifiedUserOutlined sx={{ fontSize: 17, color: c.green }} /></Box>}
          right={simple ? null : <DecorIcon label={`${idLabel} actions`} icon={<MoreHoriz />} />}
        >
          <Kv label="ID number">{cust.nationalId.masked}</Kv>
          <Kv label="Expires">
            <Box component="span" sx={{ color: Date.parse(cust.nationalId.expires) < Date.now() ? c.red : 'inherit' }}>{fmtDate(cust.nationalId.expires, tz)}</Box>
          </Kv>
          <Kv label="Gender">{cust.nationalId.gender}</Kv>
          <Kv label="Date of birth">{fmtDate(cust.nationalId.dob, tz)}</Kv>
          {cust.nationalId.tahaquq && phoneIdCheck && <Kv label={`${phoneIdCheck} status`}><StatusChip label={cust.nationalId.tahaquq} /></Kv>}
        </Section>
        <Section title="Onboarding data">
          <Kv label="Date of registration">{fmtDate(cust.registeredAt, tz)}</Kv>
        </Section>
        {!simple && <Section title="Other contact information" right={<DecorIcon label="Add contact" icon={<AddOutlined sx={{ fontSize: 19 }} />} />}>{null}</Section>}
        <Section title={<Box component="span" sx={{ display: 'inline-flex', alignItems: 'center', gap: 1 }}>Collections <StatusChip label="SUCCESS" /></Box>}>
          <Box sx={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 1 }}>
            <CollectionCard label="Current overdue">{col.currentOverdue} days</CollectionCard>
            <CollectionCard label="Historical overdue">{col.historicalOverdue} days</CollectionCard>
            {!simple && <CollectionCard label="Last call status">{col.lastCall}</CollectionCard>}
            <CollectionCard label="Overdue amount">{money(col.overdueAmount)}</CollectionCard>
            {!simple && <CollectionCard label="Collection charge">{money(col.collectionCharge)}</CollectionCard>}
            {!simple && <CollectionCard label="Legal processing fee">{money(col.legalFee)}</CollectionCard>}
            <CollectionCard label="Principal amount">{money(col.principal)}</CollectionCard>
            <CollectionCard label="Total owed">{money(col.totalOwed)}</CollectionCard>
          </Box>
        </Section>
        <Section title="Payment methods">
          {cust.paymentMethods.length === 0 && <Typography sx={{ color: c.label, fontSize: 14 }}>No saved cards.</Typography>}
          <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(170px, 1fr))', gap: 1 }}>
            {cust.paymentMethods.map((m) => (
              <Box key={m.last4} sx={{ border: `1px solid ${c.line}`, borderRadius: 3, p: 1.5 }}>
                <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 0.75 }}>
                  <Box sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.5, fontSize: 12.5, fontWeight: 600 }}><CreditCardOutlined sx={{ fontSize: 17 }} />{m.brand}</Box>
                  {m.isDefault && <GrayChip label="DEFAULT" />}
                </Box>
                <Typography sx={{ fontSize: 14.5 }}>•••• {m.last4}</Typography>
                <Typography sx={{ fontSize: 12.5, color: c.label }}>Expires {m.expires}</Typography>
              </Box>
            ))}
          </Box>
        </Section>
      </Box>
      <Box sx={{ minHeight: 0, height: { xs: 520, lg: 'auto' } }}>
        <EventsPanel ticket={ticket} only="notifications" simple={simple} />
      </Box>
    </Box>
  );
}

function InstallmentRow({ i, total }) {
  const [open, setOpen] = useState(false);
  const { tz } = useMarket();
  return (
    <Box sx={{ py: 0.75 }}>
      <Box role="button" tabIndex={0} onClick={() => setOpen((o) => !o)} onKeyDown={(e) => e.key === 'Enter' && setOpen((o) => !o)} sx={{ display: 'flex', alignItems: 'center', cursor: 'pointer' }}>
        {open ? <ExpandMore sx={{ fontSize: 18, color: c.label, mr: 1 }} /> : <ChevronRight sx={{ fontSize: 18, color: c.label, mr: 1 }} />}
        <Box sx={{ flex: 1 }}>
          <Typography sx={{ fontSize: 15 }}>{fmtDate(i.due, tz)}</Typography>
          <Typography sx={{ fontSize: 13, color: c.label }}>{i.n} of {total}</Typography>
        </Box>
        <Box sx={{ textAlign: 'right' }}>
          <Amount value={i.amount} bold />
          <Box sx={{ mt: 0.25, display: 'flex', gap: 0.5, justifyContent: 'flex-end' }}>
            {i.extended && <StatusChip label="EXTENDED" tone="blue" />}
            <StatusChip label={i.status} />
          </Box>
        </Box>
      </Box>
      {open && (
        <Box sx={{ pl: 3.25, pt: 0.5, fontSize: 13, color: c.label }}>
          {i.originalDue ? <div>Original due date: {fmtDate(i.originalDue, tz)}</div> : null}
          <div>{i.extended ? 'This installment has been extended once.' : 'Not extended before.'}</div>
          {i.status === 'PAUSED' && <div>Paused while the dispute on this order is reviewed.</div>}
        </Box>
      )}
    </Box>
  );
}

export function OrderTab({ ticket, purchase: p, onHelperForm, simple = false }) {
  const [merchantEl, setMerchantEl] = useState(null);
  const [dash, setDash] = useState(false);
  const [menu, setMenu] = useState(null);
  const { tz } = useMarket();
  const r = p.receipt;
  const active = ticket.status === 'open';
  const receiptRow = (label, value, strong) => (
    <Box sx={{ display: 'flex', justifyContent: 'space-between', py: 0.6 }}>
      <Typography sx={{ fontSize: 14, color: strong ? c.text : c.label, fontWeight: strong ? 600 : 400 }}>{label}</Typography>
      <Amount value={value} bold={strong} color={strong ? c.text : c.label} />
    </Box>
  );
  return (
    <Box sx={splitSx('minmax(0, 1fr) minmax(0, 1fr)', 2.5)}>
      <Box sx={splitLeftSx}>
        <Box sx={{ display: 'flex', gap: 1.25, alignItems: 'center', mb: 2 }}>
          <MerchantLogo merchant={p.merchant} />
          <Box sx={{ flex: 1, minWidth: 0 }}>
            <Typography sx={{ fontWeight: 600, fontSize: 16 }}>{p.planName} purchase</Typography>
            <Box sx={{ display: 'flex', gap: 0.75, alignItems: 'center', flexWrap: 'wrap' }}>
              <Link
                component="button"
                onClick={(e) => {
                  logActivity(ticket.id, 'merchant_info', p.merchant.name);
                  setMerchantEl(e.currentTarget);
                }}
                sx={{ color: c.label, fontSize: 14, textDecorationStyle: 'dotted', textDecorationColor: c.label }}
              >
                {p.merchant.name}
              </Link>
              {p.tags.map((t) => <StatusChip key={t} label={t} tone={t === 'Blacklisted' ? 'red' : 'green'} />)}
            </Box>
          </Box>
          <StatusChip label={p.status} />
        </Box>
        <Popover open={Boolean(merchantEl)} anchorEl={merchantEl} onClose={() => setMerchantEl(null)} anchorOrigin={{ vertical: 'bottom', horizontal: 'left' }}>
          <Box sx={{ p: 2, maxWidth: 300 }}>
            <Typography sx={{ fontWeight: 600, mb: 0.5 }}>{p.merchant.name}</Typography>
            {p.merchant.disputable && !p.merchant.blacklisted && (
              <Typography sx={{ color: c.green, fontSize: 14, display: 'flex', gap: 0.5, alignItems: 'center' }}><CheckCircleOutline sx={{ fontSize: 17 }} /> Dispute is enabled for this merchant</Typography>
            )}
            {p.merchant.blacklisted && <Typography sx={{ color: c.red, fontSize: 14 }}>This merchant is blacklisted.</Typography>}
          </Box>
        </Popover>

        <Section
          title="Purchase"
          right={
            <>
              <IconButton size="small" aria-label="Purchase actions" onClick={(e) => setMenu(e.currentTarget)} disabled={!active}><MoreHoriz /></IconButton>
              <Menu anchorEl={menu} open={Boolean(menu)} onClose={() => setMenu(null)}>
                <MenuItem onClick={() => { setMenu(null); onHelperForm('create_payment_link', { purchaseId: p.id }); }}>Create payment link</MenuItem>
                <MenuItem onClick={() => { setMenu(null); onHelperForm('extend_due_date', { purchaseId: p.id }); }}>Extend due date</MenuItem>
              </Menu>
            </>
          }
        >
          <Kv label="ID">
            <Link component="button" onClick={() => { logActivity(ticket.id, 'merchant_dashboard', `${p.merchant.name}: status ${p.merchantStatus}`); setDash(true); }} sx={{ color: c.purple, fontSize: 14 }} underline="none">…{p.shortId}</Link>
          </Kv>
          <Kv label="Order number"><Box component="span" sx={{ color: c.purple }}>{p.orderNumber}</Box></Kv>
          <Kv label="Order date">{fmtDate(p.date, tz)}</Kv>
          <Kv label="Amount due"><Amount value={p.amountDue} /></Kv>
          <Kv label="Current overdue days">{p.currentOverdue}</Kv>
          <Kv label="Historical overdue days">{p.historicalOverdue}</Kv>
          <Kv label="Dispute">{!p.dispute ? 'No dispute on this order' : p.dispute.status === 'Active' ? 'Active, repayments paused' : p.dispute.status}</Kv>
        </Section>
        <Section title="Payment plan">
          {p.installments.map((i) => <InstallmentRow key={i.n} i={i} total={p.installments.length} />)}
        </Section>
        <Section title="Receipt">
          <Box sx={{ border: `1px solid ${c.line}`, borderRadius: 3, p: 1.75 }}>
            {receiptRow('Order total', r.orderTotal, false)}
            {receiptRow('Collection charges', r.collectionCharges)}
            {receiptRow('Processing fee', r.processingFee)}
            {receiptRow('Shipping fee', r.shippingFee)}
            {receiptRow('Refunded to card', r.refundedCard)}
            {receiptRow('Refunded to cashback wallet', r.refundedWallet)}
            {receiptRow('Deducted from purchase', r.deductedFromPurchase)}
            <Box sx={{ borderTop: `1px solid ${c.line}`, mt: 1, pt: 0.5 }}>{receiptRow('Total amount', r.totalAmount, true)}</Box>
          </Box>
        </Section>
        {!simple && <Section title="Attachments" right={<DecorIcon label="Add attachment" icon={<AddOutlined sx={{ fontSize: 19 }} />} />}>{null}</Section>}
      </Box>
      <Box sx={{ minHeight: 0, height: { xs: 520, lg: 'auto' } }}>
        <EventsPanel ticket={ticket} purchaseId={p.id} simple={simple} />
      </Box>
      <Dialog open={dash} onClose={() => setDash(false)} fullWidth maxWidth="xs">
        <DialogTitle sx={{ fontWeight: 600 }}>Merchant dashboard</DialogTitle>
        <DialogContent>
          <Kv label="Merchant">{p.merchant.name}</Kv>
          <Kv label="Order status"><GrayChip label={p.merchantStatus} /></Kv>
          <Kv label="Refund status">{p.status === 'REFUNDED' ? 'Refunded' : p.merchantRefundStatus ?? 'No refund'}</Kv>
          <Kv label="Order number">{p.orderNumber}</Kv>
          <Kv label="Payment ID">…{p.shortId}</Kv>
          <Kv label="Created">{fmtDate(p.date, tz)}</Kv>
          <Kv label="Amount"><Amount value={r.orderTotal} /></Kv>
        </DialogContent>
      </Dialog>
    </Box>
  );
}
