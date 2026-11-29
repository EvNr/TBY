import React, { useEffect, useState } from 'react';
import Box from '@mui/material/Box';
import Typography from '@mui/material/Typography';
import Chip from '@mui/material/Chip';
import IconButton from '@mui/material/IconButton';
import Tooltip from '@mui/material/Tooltip';
import ExpandMore from '@mui/icons-material/ExpandMore';
import ChevronLeft from '@mui/icons-material/ChevronLeft';
import { c } from '../theme.js';

export function Riyal({ size = 13, color = 'currentColor' }) {
  return (
    <Box component="svg" viewBox="0 0 24 24" aria-label="SAR" sx={{ width: size, height: size, flex: 'none', verticalAlign: '-1px', mr: 0.25 }} fill="none" stroke={color} strokeWidth="2.4" strokeLinecap="round">
      <path d="M9 3v14.5" />
      <path d="M14.5 2v16" />
      <path d="M3.5 12l17-3.6" />
      <path d="M3.5 17l17-3.6" />
      <path d="M12 21.8l8.5-1.8" />
    </Box>
  );
}

export const fmtNum = (n) => Number(n ?? 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export function Amount({ value, bold, size = 14, color }) {
  return (
    <Box component="span" sx={{ display: 'inline-flex', alignItems: 'center', fontWeight: bold ? 600 : 400, fontSize: size, color: color ?? 'inherit', whiteSpace: 'nowrap' }}>
      <Riyal size={size - 1} />
      {fmtNum(value)}
    </Box>
  );
}

export const fmtDate = (iso) => (iso ? new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : '—');
export const fmtTime = (iso) => (iso ? new Date(iso).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }).toLowerCase() : '');
export const fmtEventTime = (iso) => new Date(iso).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }).toUpperCase();
export const fmtDmy = (iso) => (iso ? new Date(iso).toLocaleDateString('en-GB') : '—');
export const fmtDmyTime = (iso) => {
  if (!iso) return '—';
  const d = new Date(iso);
  return `${d.toLocaleDateString('en-GB')} ${d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}`;
};

const STATUS_TONES = {
  PAID: 'green', SUCCESS: 'green', DELIVERED: 'green', VERIFIED: 'green', Paid: 'green', REFUNDED: 'blue', SENT: 'green',
  PENDING: 'orange', UPCOMING: 'gray', ACTIVE: 'blue', OVERDUE: 'red', FAILED: 'red', PAUSED: 'orange',
};

export function StatusChip({ label, tone }) {
  const t = tone ?? STATUS_TONES[label] ?? 'gray';
  const map = {
    green: [c.greenBg, c.green],
    orange: [c.orangeBg, c.orange],
    red: [c.redBg, c.red],
    blue: [c.blueBg, c.blue],
    gray: [c.soft, c.label],
  };
  const [bg, fg] = map[t];
  return <Box component="span" sx={{ display: 'inline-block', px: 0.75, py: '1px', borderRadius: 1, bgcolor: bg, color: fg, fontWeight: 600, fontSize: 11.5, lineHeight: '18px', whiteSpace: 'nowrap' }}>{label}</Box>;
}

export function TagChip({ label }) {
  return <Box component="span" sx={{ display: 'inline-block', px: 0.75, border: `1px solid ${c.line}`, borderRadius: 1, fontWeight: 600, fontSize: 11, lineHeight: '19px', letterSpacing: 0.1, whiteSpace: 'nowrap' }}>{label}</Box>;
}

export function GrayChip({ label }) {
  return <Chip size="small" label={label} sx={{ bgcolor: c.soft, fontWeight: 500, fontSize: 12.5, height: 24, borderRadius: 1.5 }} />;
}

export function Kv({ label, children, dim }) {
  return (
    <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 2, py: 0.75, minHeight: 34 }}>
      <Typography sx={{ color: c.label, fontSize: 14, flex: '0 1 auto', maxWidth: '50%', overflowWrap: 'anywhere' }}>{label}</Typography>
      <Box sx={{ fontSize: 14, textAlign: 'right', overflowWrap: 'anywhere', color: dim ? c.label : c.text, minWidth: 0, flex: '1 1 auto' }}>{children}</Box>
    </Box>
  );
}

// Two scrolling columns from 1200px (lg). Below that, one stacked column that scrolls as a whole.
export const splitSx = (cols, gap) => ({
  display: 'grid', height: '100%', minHeight: 0, gap,
  gridTemplateColumns: { xs: 'minmax(0, 1fr)', lg: cols },
  overflowY: { xs: 'auto', lg: 'visible' },
  alignContent: { xs: 'start', lg: 'stretch' },
});
export const splitLeftSx = {
  overflowY: { xs: 'visible', lg: 'auto' },
  pr: { xs: 0, lg: 1.5 },
  borderRight: { xs: 'none', lg: `1px solid ${c.line}` },
  borderBottom: { xs: `1px solid ${c.line}`, lg: 'none' },
  pb: { xs: 2, lg: 0 },
};

export const Dash = () => <Box component="span" sx={{ color: c.label }}>—</Box>;

export function Section({ title, right, collapsible, defaultOpen = true, children, sx }) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <Box sx={{ mb: 2.5, ...sx }}>
      <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', mb: 0.75 }}>
        <Box
          onClick={collapsible ? () => setOpen((o) => !o) : undefined}
          sx={{ display: 'flex', alignItems: 'center', gap: 0.5, cursor: collapsible ? 'pointer' : 'default' }}
        >
          <Typography sx={{ fontWeight: 600, fontSize: 15 }}>{title}</Typography>
          {collapsible && (open ? <ExpandMore sx={{ fontSize: 18, color: c.label }} /> : <ChevronLeft sx={{ fontSize: 18, color: c.label }} />)}
        </Box>
        {right}
      </Box>
      {open && children}
    </Box>
  );
}

// Controls shown in the real CRM that the simulator does not model.
export function NotInTraining({ children }) {
  return (
    <Tooltip title="Not available in training" arrow>
      <span>{children}</span>
    </Tooltip>
  );
}

export function DecorIcon({ icon, label }) {
  return (
    <NotInTraining>
      <IconButton size="small" aria-label={label} disableRipple sx={{ color: c.dark, cursor: 'default' }}>
        {icon}
      </IconButton>
    </NotInTraining>
  );
}

export function useNow(intervalMs = 1000) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(id);
  }, [intervalMs]);
  return now;
}

export function fmtClock(ms) {
  const s = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = String(s % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${sec}` : `${String(m).padStart(2, '0')}:${sec}`;
}

export function MerchantLogo({ merchant, size = 34 }) {
  const hue = (merchant.name.charCodeAt(0) * 37 + merchant.name.length * 19) % 360;
  return (
    <Box sx={{ width: size, height: size, borderRadius: '50%', bgcolor: `hsl(${hue} 55% 92%)`, color: `hsl(${hue} 55% 30%)`, display: 'grid', placeItems: 'center', fontWeight: 700, fontSize: size * 0.42, flex: 'none' }}>
      {merchant.initial}
    </Box>
  );
}
