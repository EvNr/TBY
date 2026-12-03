// The Ticket, Details and Products tabs of the right-hand pane.
import React, { useState } from 'react';
import Box from '@mui/material/Box';
import Typography from '@mui/material/Typography';
import Dialog from '@mui/material/Dialog';
import DialogTitle from '@mui/material/DialogTitle';
import DialogContent from '@mui/material/DialogContent';
import Button from '@mui/material/Button';
import Tooltip from '@mui/material/Tooltip';
import VisibilityOffOutlined from '@mui/icons-material/VisibilityOffOutlined';
import ConfirmationNumberOutlined from '@mui/icons-material/ConfirmationNumberOutlined';
import MoreHoriz from '@mui/icons-material/MoreHoriz';
import PersonOutlineOutlined from '@mui/icons-material/PersonOutlineOutlined';
import GroupsOutlined from '@mui/icons-material/GroupsOutlined';
import HistoryToggleOffOutlined from '@mui/icons-material/HistoryToggleOffOutlined';
import AddOutlined from '@mui/icons-material/AddOutlined';
import { c } from '../theme.js';
import { Amount, Dash, GrayChip, Kv, MerchantLogo, NotInTraining, Section, fmtDate, fmtDmyTime, splitSx, splitLeftSx, useMarket } from './common.jsx';
import { logActivity } from '../api.js';

export const PIPELINE = [
  ['NE', 'New'], ['OP', 'Opened'], ['PE', 'Pending'], ['ES', 'Escalated'], ['HO', 'Hold'], ['RE', 'Resolved'], ['CL', 'Closed'],
];

function RelatedHistoryToggle({ value, onChange }) {
  return (
    <Box sx={{ display: 'grid', gridTemplateColumns: '1fr 1fr', bgcolor: c.soft, borderRadius: 2, p: 0.4, mb: 1.5 }}>
      {['Related', 'History'].map((k) => (
        <Box
          key={k}
          role="button"
          tabIndex={0}
          aria-pressed={value === k}
          onClick={() => onChange(k)}
          onKeyDown={(e) => e.key === 'Enter' && onChange(k)}
          sx={{ cursor: 'pointer', textAlign: 'center', py: 0.6, borderRadius: 1.5, fontWeight: value === k ? 600 : 400, color: value === k ? c.text : c.label, bgcolor: value === k ? '#fff' : 'transparent', fontSize: 14 }}
        >
          {k}
        </Box>
      ))}
    </Box>
  );
}

const Caption = ({ a, b }) => (
  <Typography sx={{ fontSize: 12, fontWeight: 600, mb: 0.75, mt: 2, letterSpacing: 0.1 }}>
    {a} <Box component="span" sx={{ color: c.faint, fontWeight: 500 }}>/ {b}</Box>
  </Typography>
);
const RoundIcon = ({ children, dark }) => (
  <Box sx={{ width: 40, height: 40, borderRadius: '50%', bgcolor: dark ? c.faint : c.soft, color: dark ? '#fff' : c.dark, display: 'grid', placeItems: 'center', flex: 'none' }}>{children}</Box>
);

export function TicketTab({ ticket, user, onPickStage }) {
  const [side, setSide] = useState('Related');
  const cust = ticket.account.customer;
  const esc = ticket.escalation;
  const { tz, code, regulator } = useMarket();
  const stageIndex = PIPELINE.findIndex(([k]) => k === ticket.stage);
  const finished = ticket.status !== 'open';
  return (
    <Box sx={splitSx('minmax(0, 1.2fr) minmax(0, 1fr)', 3)}>
      <Box sx={splitLeftSx}>
        <Section title="Pipeline">
          <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap' }}>
            {PIPELINE.map(([k, label], i) => (
              <Tooltip key={k} title={label} arrow>
                <Box
                  role="button"
                  tabIndex={finished ? -1 : 0}
                  aria-label={`Set stage ${label}`}
                  onClick={() => !finished && onPickStage(k)}
                  onKeyDown={(e) => e.key === 'Enter' && !finished && onPickStage(k)}
                  sx={{
                    width: 40, height: 40, borderRadius: '50%', display: 'grid', placeItems: 'center', fontSize: 13.5, fontWeight: 500, cursor: finished ? 'default' : 'pointer',
                    color: i === stageIndex ? c.green : i < stageIndex ? c.label : c.faint,
                    bgcolor: i === stageIndex ? '#fff' : i < stageIndex ? c.line : c.soft,
                    border: i === stageIndex ? `2px dashed ${c.green}` : '2px solid transparent',
                  }}
                >
                  {k}
                </Box>
              </Tooltip>
            ))}
          </Box>
          <Kv label="Stage"><GrayChip label={ticket.stageLabel} /></Kv>
        </Section>
        <Section title="General" collapsible defaultOpen={false}>
          <Kv label="Group">general</Kv>
          <Kv label="Channel">{ticket.channel === 'email' ? 'Email' : 'Chat'}</Kv>
        </Section>
        <Section title="Escalations" collapsible>
          <Kv label="Escalation reason">{esc?.reason ?? <Dash />}</Kv>
          <Kv label="Escalated from">{esc?.from ?? <Dash />}</Kv>
          <Kv label="Escalated to">{esc?.to ?? <Dash />}</Kv>
          <Kv label="Wrong escalation"><Dash /></Kv>
        </Section>
        <Section title="Regulatory" collapsible>
          <Kv label={`${regulator} Ticket ID`}><VisibilityOffOutlined sx={{ fontSize: 18, verticalAlign: 'middle' }} /></Kv>
          <Kv label="Regulatory due date"><Dash /></Kv>
          <Kv label="Regulatory escalation stage"><Dash /></Kv>
        </Section>
        <Section title="System properties" collapsible>
          <Kv label="Object ID">{ticket.ref ?? `OBJ-${String(ticket.id).padStart(6, '0')}`}</Kv>
          <Kv label="Reference ID">{ticket.referenceId ?? `TRN-${String(ticket.id).padStart(6, '0')}`}</Kv>
          <Kv label="Owner"><Box component="span" sx={{ color: c.blue }}>{user.username}</Box></Kv>
          <Kv label="Created At">{fmtDmyTime(ticket.openedAt, tz)}</Kv>
          <Kv label="Updated At">{fmtDmyTime(ticket.updatedAt, tz)}</Kv>
        </Section>
      </Box>
      <Box sx={{ overflowY: { xs: 'visible', lg: 'auto' } }}>
        <RelatedHistoryToggle value={side} onChange={setSide} />
        {side === 'Related' ? (
          <>
            <Caption a="CUSTOMER_TO_TICKET" b="CUSTOMER" />
            <Box sx={{ display: 'flex', gap: 1.25, alignItems: 'center' }}>
              <RoundIcon><PersonOutlineOutlined /></RoundIcon>
              <Box sx={{ minWidth: 0 }}>
                <Typography sx={{ fontSize: 15 }}>{cust.name}</Typography>
                <Typography component="div" sx={{ fontSize: 13.5, color: c.label, display: 'flex', gap: 0.75, alignItems: 'center', flexWrap: 'wrap', overflowWrap: 'anywhere', minWidth: 0 }}>
                  {cust.email} <GrayChip label={code} /> {cust.languageCode}
                </Typography>
              </Box>
            </Box>
            <Caption a="AGENT_NEW_ASSIGNMENT" b="USER" />
            <Box sx={{ display: 'flex', gap: 1.25, alignItems: 'center' }}>
              <RoundIcon><GroupsOutlined /></RoundIcon>
              <Box>
                <Typography sx={{ fontSize: 15 }}>{user.username}</Typography>
                <Box component="span" sx={{ bgcolor: c.green, color: '#fff', px: 1, py: '1px', borderRadius: 1, fontSize: 12.5, fontWeight: 600 }}>Online</Box>
              </Box>
            </Box>
            <Box sx={{ mt: 3 }}>
              <NotInTraining>
                <Button disabled startIcon={<AddOutlined />} sx={{ border: `1px solid ${c.line}`, borderRadius: 5, px: 2, color: `${c.text} !important` }}>Add association</Button>
              </NotInTraining>
            </Box>
          </>
        ) : (
          <Box sx={{ textAlign: 'center', color: c.label, mt: 6 }}>
            <HistoryToggleOffOutlined />
            <Typography sx={{ fontSize: 14 }}>History starts when this ticket changes stage.</Typography>
          </Box>
        )}
      </Box>
    </Box>
  );
}

function RelatedTickets({ ticket, simple = false }) {
  const [open, setOpen] = useState(null);
  const { tz } = useMarket();
  const prev = ticket.account.previousTickets;
  const row = (key, title, sub, onClick) => (
    <Box
      key={key}
      onClick={onClick}
      role={onClick ? 'button' : undefined}
      tabIndex={onClick ? 0 : undefined}
      onKeyDown={(e) => e.key === 'Enter' && onClick?.()}
      sx={{ display: 'flex', gap: 1.25, alignItems: 'center', py: 1, px: 0.5, borderRadius: 2, cursor: onClick ? 'pointer' : 'default', '&:hover': onClick ? { bgcolor: c.soft } : {} }}
    >
      <RoundIcon dark><ConfirmationNumberOutlined sx={{ fontSize: 20 }} /></RoundIcon>
      <Box sx={{ flex: 1, minWidth: 0 }}>
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75, flexWrap: 'wrap' }}>
          <Typography sx={{ fontSize: 14.5 }}>{title}</Typography>
          {!simple && <Box component="span" sx={{ bgcolor: c.genChip, color: '#fff', fontSize: 12, fontWeight: 600, px: 0.75, borderRadius: 1 }}>General</Box>}
        </Box>
        <Typography sx={{ fontSize: 13, color: c.label }}>{sub}</Typography>
      </Box>
      {!simple && <MoreHoriz sx={{ color: c.label }} />}
    </Box>
  );
  return (
    <>
      {simple ? (
        <Typography sx={{ fontWeight: 600, fontSize: 15, mb: 0.75 }}>Previous tickets</Typography>
      ) : (
        <>
          <Caption a="CUSTOMER_TO_TICKET" b="TICKET" />
          {row('current', ticket.channel === 'email' ? 'Email ticket' : 'Open session chat ticket', `${fmtDmyTime(ticket.openedAt, tz)} · ${ticket.stageLabel}`)}
        </>
      )}
      {simple && prev.length === 0 && <Typography sx={{ color: c.label, fontSize: 14 }}>No previous tickets for this customer.</Typography>}
      {prev.map((p, i) =>
        row(i, p.title, `${fmtDmyTime(new Date(Date.now() - p.daysAgo * 86400000).toISOString(), tz)} · ${p.status}`, () => {
          logActivity(ticket.id, 'previous_ticket_open', `${p.title}, ${p.daysAgo} days ago`);
          setOpen(p);
        }),
      )}
      <Dialog open={Boolean(open)} onClose={() => setOpen(null)} fullWidth maxWidth="sm">
        <DialogTitle sx={{ fontWeight: 600 }}>Previous ticket</DialogTitle>
        <DialogContent>
          {open?.messages.map((m, i) => (
            <Box key={i} sx={{ display: 'flex', justifyContent: m.role === 'agent' ? 'flex-end' : 'flex-start', mb: 1 }}>
              <Box dir="auto" sx={{ bgcolor: m.role === 'agent' ? c.agentBubble : c.customerBubble, borderRadius: 3, px: 1.75, py: 1, fontSize: 14.5, maxWidth: '86%' }}>{m.text}</Box>
            </Box>
          ))}
        </DialogContent>
      </Dialog>
    </>
  );
}

export function DetailsTab({ ticket, simple = false }) {
  const [side, setSide] = useState('Related');
  const cust = ticket.account.customer;
  const { tz } = useMarket();
  // Candidates only need the previous tickets.
  if (simple) {
    return (
      <Box sx={{ overflowY: 'auto', height: '100%', maxWidth: 680 }}>
        <RelatedTickets ticket={ticket} simple />
      </Box>
    );
  }
  return (
    <Box sx={splitSx('minmax(0, 1.1fr) minmax(0, 1fr)', 3)}>
      <Box sx={splitLeftSx}>
        <Section title="General" collapsible>
          <Kv label="Country"><GrayChip label={cust.country} /></Kv>
          <Kv label="DeactivatedAt"><Dash /></Kv>
          <Kv label="DeletedAt"><Dash /></Kv>
          <Kv label="Email"><Box component="span" sx={{ color: c.purple }}>{cust.email}</Box></Kv>
          <Kv label="EmailVerifyDate">{fmtDmyTime(cust.emailVerifiedAt, tz)}</Kv>
          <Kv label="IsPasswordSet"><GrayChip label="Yes" /></Kv>
          <Kv label="Language">{cust.languageCode}</Kv>
          <Kv label="Phone"><Box component="span" sx={{ color: c.purple }}>{cust.phone}</Box></Kv>
        </Section>
        <Section title="System properties" collapsible>
          <Kv label="Reference ID">{cust.id}</Kv>
          <Kv label="Name">{cust.name}</Kv>
          <Kv label="Owner"><Dash /></Kv>
          <Kv label="Co-Owners"><Dash /></Kv>
          <Kv label="Created At">{fmtDmyTime(cust.registeredAt, tz)}</Kv>
          <Kv label="Updated At">{fmtDmyTime(cust.registeredAt, tz)}</Kv>
          <Kv label="Assignee"><Dash /></Kv>
          <Kv label="Previous assignee"><Dash /></Kv>
        </Section>
      </Box>
      <Box sx={{ overflowY: { xs: 'visible', lg: 'auto' } }}>
        <RelatedHistoryToggle value={side} onChange={setSide} />
        {side === 'Related' ? <RelatedTickets ticket={ticket} /> : <Typography sx={{ textAlign: 'center', color: c.label, mt: 6, fontSize: 14 }}>No changes on this customer record.</Typography>}
      </Box>
    </Box>
  );
}

function PurchaseCard({ p, onOpen }) {
  const statusText = { PAID: 'Paid', ACTIVE: 'Active', OVERDUE: 'Overdue', REFUNDED: 'Refunded' }[p.status] ?? p.status;
  const statusColor = { PAID: c.green, ACTIVE: c.blue, OVERDUE: c.red, REFUNDED: c.blue }[p.status] ?? c.label;
  const refunded = p.status === 'REFUNDED';
  const { tz } = useMarket();
  // The processing fee is charged with installment 1, so it counts as paid once that installment is.
  // The fee is part of what was paid only on receipts whose total includes it. Tickets made before
  // that change keep their old receipt.
  const r = p.receipt;
  const feeInTotal = Math.abs(r.totalAmount - (r.orderTotal + r.collectionCharges + r.processingFee + r.shippingFee - r.refundedCard - r.refundedWallet - r.deductedFromPurchase)) < 0.01;
  const firstPaid = feeInTotal && p.installments.some((i) => i.n === 1 && i.status === 'PAID');
  const paid = refunded
    ? p.receipt.refundedCard + p.receipt.refundedWallet
    : Math.round((p.installments.filter((i) => i.status === 'PAID').reduce((s, i) => s + i.amount, 0) + (firstPaid ? (p.receipt.processingFee ?? 0) : 0)) * 100) / 100;
  const closed = p.status === 'PAID' || refunded;
  return (
    <Box
      role="button"
      tabIndex={0}
      onClick={() => onOpen(p)}
      onKeyDown={(e) => e.key === 'Enter' && onOpen(p)}
      sx={{ border: `1px solid ${c.line}`, borderRadius: 3, p: 1.5, cursor: 'pointer', bgcolor: closed ? '#F6F8FA' : '#fff', '&:hover': { borderColor: c.faint } }}
    >
      <Box sx={{ display: 'flex', gap: 1.25, alignItems: 'center', mb: 1 }}>
        <MerchantLogo merchant={p.merchant} size={30} />
        <Box sx={{ minWidth: 0, flex: 1 }}>
          <Box sx={{ display: 'flex', justifyContent: 'space-between', gap: 1 }}>
            <Typography noWrap sx={{ fontSize: 14, color: closed ? c.label : c.text }}>{p.merchant.name}</Typography>
            <Typography sx={{ fontSize: 12, color: c.label, flex: 'none' }}>…{p.orderNumber.slice(-5)}</Typography>
          </Box>
          <Typography sx={{ fontSize: 12.5, color: statusColor, fontWeight: 500 }}>{statusText}</Typography>
        </Box>
      </Box>
      <Box sx={{ display: 'flex', justifyContent: 'space-between', gap: 1, flexWrap: 'wrap' }}>
        <Box><Amount value={paid} bold /><Typography sx={{ fontSize: 12.5, color: c.label }}>{refunded ? (p.receipt.refundedWallet && !p.receipt.refundedCard ? 'Refunded to wallet' : p.receipt.refundedWallet ? 'Refunded to card and wallet' : 'Refunded to card') : closed ? 'Fully paid' : 'Paid so far'}</Typography></Box>
        <Box sx={{ textAlign: 'right' }}><Amount value={refunded ? p.receipt.orderTotal : p.receipt.totalAmount} bold /><Typography sx={{ fontSize: 12.5, color: c.label }}>{refunded ? 'Order total' : 'Total amount'}</Typography></Box>
      </Box>
      <Box sx={{ display: 'grid', gridTemplateColumns: `repeat(${p.installments.length}, 1fr)`, gap: 0.4, my: 1 }}>
        {p.installments.map((i) => (
          <Box key={i.n} sx={{ height: 3, borderRadius: 2, bgcolor: i.status === 'OVERDUE' ? c.red : i.status === 'PAUSED' ? c.orange : i.status === 'PAID' ? '#8D98A5' : c.line }} />
        ))}
      </Box>
      <Typography sx={{ fontSize: 13, fontWeight: 500 }}>{fmtDate(p.date, tz)}</Typography>
      <Typography sx={{ fontSize: 12.5, color: c.label }}>Purchased</Typography>
    </Box>
  );
}

export function ProductsTab({ ticket, onOpenOrder }) {
  const [view, setView] = useState('All');
  const { purchases, customer } = ticket.account;
  const isClosed = (p) => p.status === 'PAID' || p.status === 'REFUNDED';
  const list = purchases.filter((p) => view === 'All' || (view === 'Active' ? !isClosed(p) : isClosed(p)));
  const done = purchases.filter(isClosed).length;
  const active = purchases.length - done;
  return (
    <Box sx={{ overflowY: 'auto', height: '100%' }}>
      <Box sx={{ display: 'flex', gap: 0.5, mb: 2 }}>
        {['Active', 'Closed', 'All'].map((k) => (
          <Box
            key={k}
            role="button"
            tabIndex={0}
            aria-pressed={view === k}
            onClick={() => setView(k)}
            onKeyDown={(e) => e.key === 'Enter' && setView(k)}
            sx={{ cursor: 'pointer', px: 1.5, py: 0.5, borderRadius: 3, fontSize: 14, fontWeight: view === k ? 600 : 400, color: view === k ? c.text : c.label, bgcolor: view === k ? c.strip : 'transparent' }}
          >
            {k}
          </Box>
        ))}
      </Box>
      <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', mb: 1 }}>
        <Typography sx={{ fontWeight: 600, fontSize: 16 }}>Pay Later purchases</Typography>
        <Typography sx={{ fontSize: 13, color: c.label }}>{[active ? `${active} Active` : null, done ? `${done} Completed` : null].filter(Boolean).join(' · ') || 'None'}</Typography>
      </Box>
      {list.length ? (
        <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(230px, 1fr))', gap: 1.25, mb: 3 }}>
          {list.map((p) => <PurchaseCard key={p.id} p={p} onOpen={onOpenOrder} />)}
        </Box>
      ) : (
        <Typography sx={{ color: c.label, fontSize: 14, mb: 3 }}>No purchases here.</Typography>
      )}
      <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', mb: 1 }}>
        <Typography sx={{ fontWeight: 600, fontSize: 16 }}>Money</Typography>
        <Typography sx={{ fontSize: 13, color: c.label }}>1 Active</Typography>
      </Box>
      <Box sx={{ border: `1px solid ${c.line}`, borderRadius: 3, p: 1.5, maxWidth: 280 }}>
        <Typography sx={{ fontSize: 14.5, fontWeight: 500, mb: 1 }}>Cashback wallet</Typography>
        <Box sx={{ display: 'flex', justifyContent: 'space-between' }}>
          <Box><Amount value={customer.wallet.balance} /><Typography sx={{ fontSize: 12.5, color: c.label }}>Balance</Typography></Box>
          <Box sx={{ textAlign: 'right' }}><Amount value={customer.wallet.pending} /><Typography sx={{ fontSize: 12.5, color: c.label }}>Pending</Typography></Box>
        </Box>
      </Box>
    </Box>
  );
}
