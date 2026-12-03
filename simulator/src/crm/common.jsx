import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import Box from '@mui/material/Box';
import Typography from '@mui/material/Typography';
import Chip from '@mui/material/Chip';
import IconButton from '@mui/material/IconButton';
import Tooltip from '@mui/material/Tooltip';
import ExpandMore from '@mui/icons-material/ExpandMore';
import ChevronLeft from '@mui/icons-material/ChevronLeft';
import { c } from '../theme.js';

// Regions: SA is Saudi Arabia. GENERAL is the United Arab Emirates, used for every candidate outside
// Saudi Arabia. Anything that is not exactly GENERAL is Saudi, so data from before regions stays Saudi.
export const normRegion = (r) => (String(r ?? '').toUpperCase() === 'GENERAL' ? 'GENERAL' : 'SA');
export const REGION_OPTIONS = [['SA', 'Saudi Arabia'], ['GENERAL', 'General (UAE)']];
export const regionLabel = (r) => (normRegion(r) === 'GENERAL' ? 'General (UAE)' : 'Saudi Arabia');

// What the screens need to show a ticket in its own market. A ticket's account carries its market
// (account.market); these fill in whatever an older ticket does not have. countryIn: the country as
// it reads after "in".
export const MARKETS = {
  SA: { region: 'SA', country: 'Saudi Arabia', countryIn: 'Saudi Arabia', countryAr: 'المملكة العربية السعودية', code: 'SA', currency: 'SAR', currencyAr: 'ريال', tz: 'Asia/Riyadh', idName: 'National ID', phoneIdCheck: 'Tahaquq', regulator: 'SAMA' },
  GENERAL: { region: 'GENERAL', country: 'United Arab Emirates', countryIn: 'the United Arab Emirates', countryAr: 'الإمارات العربية المتحدة', code: 'AE', currency: 'AED', currencyAr: 'درهم', tz: 'Asia/Dubai', idName: 'Emirates ID', phoneIdCheck: null, regulator: 'CBUAE' },
};
export const marketFor = (region) => MARKETS[normRegion(region)];

// A time zone the browser does not know would make every date throw, so it falls back to the market's.
function knownTz(tz) {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

export function marketOf(ticket) {
  const own = ticket?.account?.market ?? {};
  const base = marketFor(own.region ?? ticket?.region);
  const m = { ...base };
  for (const [k, v] of Object.entries(own)) if (v !== undefined) m[k] = v;
  m.region = base.region;
  if (!m.tz || !knownTz(m.tz)) m.tz = base.tz;
  return m;
}

const MarketContext = createContext(MARKETS.SA);
// Everything inside shows the ticket's currency, ID name and time zone.
export function MarketProvider({ ticket, children }) {
  const region = ticket?.account?.market?.region ?? ticket?.region;
  const own = ticket?.account?.market;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const value = useMemo(() => marketOf(ticket), [region, JSON.stringify(own ?? null)]);
  return <MarketContext.Provider value={value}>{children}</MarketContext.Provider>;
}
export const useMarket = () => useContext(MarketContext);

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

// The ticket's currency in front of an amount: the riyal sign for SAR, the code for any other currency.
export function CurrencySign({ size = 13, color }) {
  const { currency } = useMarket();
  if (currency === 'SAR') return <Riyal size={size} color={color ?? 'currentColor'} />;
  return <Box component="span" sx={{ fontSize: Math.round(size * 0.82), fontWeight: 600, letterSpacing: 0.2, mr: 0.4, color: color ?? 'inherit' }}>{currency}</Box>;
}

export function Amount({ value, bold, size = 14, color }) {
  return (
    <Box component="span" sx={{ display: 'inline-flex', alignItems: 'center', fontWeight: bold ? 600 : 400, fontSize: size, color: color ?? 'inherit', whiteSpace: 'nowrap' }}>
      <CurrencySign size={size - 1} />
      {fmtNum(value)}
    </Box>
  );
}

// Dates and times take the ticket's time zone (useMarket().tz), so they match what the customer says.
// Without one they use the browser's own.
const inTz = (tz) => (tz ? { timeZone: tz } : {});
export const fmtDate = (iso, tz) => (iso ? new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', ...inTz(tz) }) : '—');
export const fmtTime = (iso, tz) => (iso ? new Date(iso).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', ...inTz(tz) }).toLowerCase() : '');
export const fmtEventTime = (iso, tz) => new Date(iso).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', ...inTz(tz) }).toUpperCase();
export const fmtDmy = (iso, tz) => (iso ? new Date(iso).toLocaleDateString('en-GB', inTz(tz)) : '—');
export const fmtDmyTime = (iso, tz) => {
  if (!iso) return '—';
  const d = new Date(iso);
  return `${d.toLocaleDateString('en-GB', inTz(tz))} ${d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', ...inTz(tz) })}`;
};
export const fmtSeconds = (iso, tz) => new Date(iso).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', second: '2-digit', ...inTz(tz) });

// Midnight at the start of today in a time zone, in milliseconds.
export function startOfToday(tz, now = Date.now()) {
  if (!tz) {
    const d = new Date(now);
    d.setHours(0, 0, 0, 0);
    return d.getTime();
  }
  const parts = new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric' }).formatToParts(new Date(now));
  const p = Object.fromEntries(parts.map((x) => [x.type, Number(x.value)]));
  const wall = Date.UTC(p.year, p.month - 1, p.day, p.hour % 24, p.minute, p.second);
  const offset = wall - Math.floor(now / 1000) * 1000;
  return Date.UTC(p.year, p.month - 1, p.day) - offset;
}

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
