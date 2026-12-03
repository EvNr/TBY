import React, { useMemo, useState } from 'react';
import Box from '@mui/material/Box';
import Typography from '@mui/material/Typography';
import Button from '@mui/material/Button';
import Checkbox from '@mui/material/Checkbox';
import FormControlLabel from '@mui/material/FormControlLabel';
import InputBase from '@mui/material/InputBase';
import Select from '@mui/material/Select';
import MenuItem from '@mui/material/MenuItem';
import Collapse from '@mui/material/Collapse';
import Link from '@mui/material/Link';
import useMediaQuery from '@mui/material/useMediaQuery';
import SearchOutlined from '@mui/icons-material/SearchOutlined';
import CalendarMonthOutlined from '@mui/icons-material/CalendarMonthOutlined';
import TuneOutlined from '@mui/icons-material/TuneOutlined';
import ExpandMore from '@mui/icons-material/ExpandMore';
import FileDownloadOutlined from '@mui/icons-material/FileDownloadOutlined';
import NorthEast from '@mui/icons-material/NorthEast';
import { c } from '../theme.js';
import { Amount, TagChip, StatusChip, fmtEventTime, fmtDate, fmtDmy, fmtTime, NotInTraining, startOfToday, useMarket } from './common.jsx';
import { logActivity } from '../api.js';

const PRESETS = [
  ['TODAY', 'Today'],
  ['7D', '7 D', 7],
  ['30D', '30 D', 30],
  ['6MO', '6 MO', 183],
  ['1Y', '1 Y', 365],
  ['ALL', 'ALL TIME'],
];
const CATEGORIES = [
  ['transactions', 'Transactions', 0],
  ['orders', 'Orders', 0],
  ['incidents', 'Incidents', 1],
  ['notifications', 'Notifications', 1],
  ['session', 'Session history', 0],
  ['personal', 'Personal data', 0],
  ['collection', 'Collection process', 0],
];
const DEFAULTS = { transactions: true, orders: true, incidents: true, notifications: false, session: true, personal: true, collection: true };

// Earliest timestamp a period shows. Today starts at midnight in the ticket's time zone.
function cutoffFor(preset, tz) {
  if (preset === 'ALL') return 0;
  if (preset === 'TODAY') return startOfToday(tz);
  return Date.now() - PRESETS.find(([k]) => k === preset)[2] * 86400000;
}

function JumpLink({ label, onClick }) {
  return (
    <Link
      component="button"
      underline="none"
      onClick={(e) => {
        e.stopPropagation();
        onClick();
      }}
      sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.25, fontSize: 13, color: c.purple }}
    >
      {label}
      <NorthEast sx={{ fontSize: 14 }} />
    </Link>
  );
}

function EventRow({ ev, ticketId, onOpenOrder, onOpenProfile }) {
  const [open, setOpen] = useState(false);
  const { tz } = useMarket();
  const hasDetails = ev.details?.length > 0;
  return (
    <Box
      onClick={() => {
        if (!hasDetails) return;
        if (!open) logActivity(ticketId, 'event_open', `${ev.tag}: ${ev.text}`);
        setOpen((o) => !o);
      }}
      sx={{ display: 'grid', gridTemplateColumns: '72px minmax(0, 1fr) auto 20px', gap: 1, alignItems: 'start', py: 1.1, px: 0.75, borderRadius: 2, cursor: hasDetails ? 'pointer' : 'default', '&:hover': hasDetails ? { bgcolor: c.soft } : {} }}
    >
      <Typography sx={{ color: c.label, fontSize: 13.5, pt: '22px', textAlign: 'right' }}>{fmtEventTime(ev.ts, tz)}</Typography>
      <Box sx={{ minWidth: 0 }}>
        <TagChip label={ev.tag} />
        <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.75, alignItems: 'center', mt: 0.4 }}>
          <Typography dir="auto" sx={{ fontSize: 14.5 }}>{ev.text}</Typography>
          {ev.status && <StatusChip label={ev.status} />}
        </Box>
        <Collapse in={open} unmountOnExit>
          {/* Clicks here must not collapse the row, so text can be selected and copied. */}
          <Box onClick={(e) => e.stopPropagation()} sx={{ mt: 1, p: 1.25, bgcolor: '#fff', border: `1px solid ${c.line}`, borderRadius: 2, cursor: 'text' }}>
            {ev.details.map(([k, v]) => (
              <Box key={k} sx={{ display: 'flex', justifyContent: 'space-between', gap: 2, py: 0.35 }}>
                <Typography sx={{ color: c.label, fontSize: 13 }}>{k}</Typography>
                <Typography dir="auto" sx={{ fontSize: 13, textAlign: 'right', overflowWrap: 'anywhere' }}>{v}</Typography>
              </Box>
            ))}
          </Box>
        </Collapse>
      </Box>
      <Box sx={{ textAlign: 'right', minHeight: 44 }}>
        <Box sx={{ height: 20 }}>
          {ev.purchaseId && onOpenOrder && <JumpLink label="Purchase" onClick={() => onOpenOrder(ev.purchaseId)} />}
          {ev.tag === 'CONSENT HISTORY' && onOpenProfile && <JumpLink label="Profile" onClick={onOpenProfile} />}
        </Box>
        {ev.amount !== null && <Amount value={ev.amount} bold />}
      </Box>
      <Box sx={{ pt: '21px', color: c.faint }}>{hasDetails && <ExpandMore sx={{ fontSize: 18, transform: open ? 'rotate(180deg)' : 'none', transition: '.15s' }} />}</Box>
    </Box>
  );
}

function FilterColumn({ f, set, onReset, ticketId, range, compact, onlyCategory, simple = false }) {
  const box = { bgcolor: c.soft, borderRadius: 2.5, px: 1.5, height: 42, display: 'flex', alignItems: 'center', fontSize: 14 };
  return (
    <Box
      sx={
        compact
          ? { position: 'absolute', top: 0, right: 0, bottom: 0, width: 'min(280px, 100%)', bgcolor: '#fff', boxShadow: '-6px 0 18px rgba(0,0,0,.1)', borderRadius: 2, p: 1.5, pb: 7, overflowY: 'auto', zIndex: 3 }
          : { width: 272, flex: 'none', borderLeft: `1px solid ${c.line}`, pl: 2, overflowY: 'auto' }
      }
    >
      <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 1.5 }}>
        <Typography sx={{ fontWeight: 600, fontSize: 16 }}>Filters</Typography>
        <Link component="button" underline="none" onClick={onReset} sx={{ fontSize: 13.5, color: c.purple }}>Reset to defaults</Link>
      </Box>
      {!onlyCategory && (
        <>
          <Link
            component="button"
            underline="none"
            onClick={() => {
              logActivity(ticketId, 'browse_transactions', '');
              set({ categories: Object.fromEntries(CATEGORIES.map(([k]) => [k, k === 'transactions'])), preset: 'ALL' });
            }}
            sx={{ fontSize: 14, color: c.purple, display: 'block', ml: 1.5 }}
          >
            Browse transactions
          </Link>
          <Typography sx={{ color: c.label, fontSize: 12.5, ml: 1.5, mb: 1.5 }}>Shows every transaction on this customer</Typography>
        </>
      )}
      <Box sx={{ ...box, justifyContent: 'space-between', mb: 1 }}>
        <span>{range}</span>
        {!simple && <CalendarMonthOutlined sx={{ fontSize: 19 }} />}
      </Box>
      <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.5, mb: 1.5 }}>
        {PRESETS.map(([k, label]) => (
          <Box
            key={k}
            role="button"
            tabIndex={0}
            aria-pressed={f.preset === k}
            onClick={() => set({ preset: k })}
            onKeyDown={(e) => e.key === 'Enter' && set({ preset: k })}
            sx={{ cursor: 'pointer', fontSize: 11.5, fontWeight: 600, px: 1, py: 0.3, borderRadius: 3, bgcolor: f.preset === k ? c.dark : c.soft, color: f.preset === k ? '#fff' : c.text }}
          >
            {label.toUpperCase()}
          </Box>
        ))}
      </Box>
      <Box sx={{ ...box, mb: 1 }}>
        <SearchOutlined sx={{ fontSize: 20, color: c.label, mr: 1 }} />
        <InputBase
          placeholder="Search for events details"
          value={f.q}
          onChange={(e) => set({ q: e.target.value })}
          onBlur={() => f.q && logActivity(ticketId, 'events_search', f.q)}
          sx={{ flex: 1, fontSize: 14 }}
          slotProps={{ input: { 'aria-label': 'Search for events details' } }}
        />
      </Box>
      {!simple && (
        <Select
          value={f.product}
          onChange={(e) => set({ product: e.target.value })}
          variant="standard"
          disableUnderline
          displayEmpty
          fullWidth
          slotProps={{ input: { 'aria-label': 'Product type' } }}
          sx={{ ...box, mb: 1, color: f.product ? c.text : c.label, '& .MuiSelect-select': { bgcolor: 'transparent !important' } }}
        >
          <MenuItem value="">Product type is not selected</MenuItem>
          <MenuItem value="paylater">Pay Later</MenuItem>
        </Select>
      )}
      <Box sx={{ display: 'grid', gridTemplateColumns: '1fr 1fr', bgcolor: c.soft, borderRadius: 2.5, p: 0.4, mb: 1.5 }}>
        {[['any', 'Any'], ['failed', 'Failed']].map(([k, label]) => (
          <Box
            key={k}
            role="button"
            tabIndex={0}
            aria-pressed={f.outcome === k}
            onClick={() => set({ outcome: k })}
            onKeyDown={(e) => e.key === 'Enter' && set({ outcome: k })}
            sx={{ cursor: 'pointer', textAlign: 'center', py: 0.6, borderRadius: 2, fontWeight: f.outcome === k ? 600 : 400, color: f.outcome === k ? c.text : c.label, bgcolor: f.outcome === k ? '#fff' : 'transparent', fontSize: 14 }}
          >
            {label}
          </Box>
        ))}
      </Box>
      {!onlyCategory &&
        CATEGORIES.filter(([k]) => !simple || k !== 'collection').map(([k, label, indent]) => (
          <Box key={k} sx={{ pl: indent ? 3 : 0.5 }}>
            <FormControlLabel
              sx={{ m: 0, '& .MuiFormControlLabel-label': { fontSize: 14.5 } }}
              control={<Checkbox size="small" checked={f.categories[k]} onChange={(e) => set({ categories: { ...f.categories, [k]: e.target.checked } })} sx={{ p: 0.6, '&.Mui-checked': { color: c.dark } }} />}
              label={label}
            />
          </Box>
        ))}
      {!simple && (
        <NotInTraining>
          <Button fullWidth disabled startIcon={<FileDownloadOutlined />} sx={{ mt: 1, bgcolor: c.soft, color: `${c.text} !important`, borderRadius: 2, opacity: 0.7 }}>
            Download as PDF
          </Button>
        </NotInTraining>
      )}
    </Box>
  );
}

// Candidates start on ALL TIME so no scenario event is hidden by the 30-day default.
const initial = (scoped, simple) => ({ preset: scoped || simple ? 'ALL' : '30D', q: '', product: '', outcome: 'any', categories: scoped ? Object.fromEntries(CATEGORIES.map(([k]) => [k, true])) : DEFAULTS });

// Used by the Events tab (filters always visible) and by the Personal and order tabs
// (scoped, filters over the list behind the All filters button), as in the reference screenshots.
export default function EventsPanel({ ticket, purchaseId, only, alwaysFilters, onOpenOrder, onOpenProfile, simple = false }) {
  const scoped = Boolean(purchaseId || only);
  const [f, setF] = useState(initial(scoped, simple));
  // The filter column docks beside the list only on wide screens. Narrower screens use the overlay and its toggle.
  const dockable = useMediaQuery('(min-width:1280px)', { noSsr: true });
  const roomy = useMediaQuery('(min-width:1440px)', { noSsr: true });
  const docked = Boolean(alwaysFilters) && dockable;
  const [showFilters, setShowFilters] = useState(false);
  const filtersVisible = docked || showFilters;
  const { tz } = useMarket();

  const set = (patch) => {
    if (patch.outcome || patch.preset || patch.categories) {
      const bits = [];
      if (patch.outcome) bits.push(`outcome=${patch.outcome}`);
      if (patch.preset) bits.push(`period=${patch.preset}`);
      if (patch.categories) bits.push(`categories=${Object.entries(patch.categories).filter(([, v]) => v).map(([k]) => k).join('+')}`);
      logActivity(ticket.id, 'events_filter', bits.join(', '));
    }
    setF((old) => ({ ...old, ...patch }));
  };

  const inScope = (e) => (!purchaseId || e.purchaseId === purchaseId) && (!only || e.category === only);
  const cutoff = cutoffFor(f.preset, tz);

  const events = useMemo(() => {
    const q = f.q.trim().toLowerCase();
    return ticket.account.events.filter((e) => {
      if (!inScope(e)) return false;
      if (Date.parse(e.ts) < cutoff) return false;
      if (!f.categories[e.category]) return false;
      if (f.outcome === 'failed' && !e.failed) return false;
      if (f.product === 'paylater' && !e.purchaseId && e.tag !== 'REJECTION') return false;
      if (q && !`${e.tag} ${e.text} ${JSON.stringify(e.details)}`.toLowerCase().includes(q)) return false;
      return true;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ticket.account.events, f, cutoff, purchaseId, only]);

  const groups = useMemo(() => {
    const out = [];
    const todayIs = fmtDmy(new Date().toISOString(), tz);
    for (const e of events) {
      const today = fmtDmy(e.ts, tz) === todayIs;
      const label = today ? 'TODAY' : fmtDate(e.ts, tz).toUpperCase();
      if (!out.length || out[out.length - 1].label !== label) out.push({ label, items: [] });
      out[out.length - 1].items.push(e);
    }
    return out;
  }, [events, tz]);

  const earlierHidden = f.preset !== 'ALL' && ticket.account.events.some((e) => inScope(e) && Date.parse(e.ts) < cutoff);
  const rangeStart = f.preset === 'ALL' ? ticket.account.customer.registeredAt : new Date(cutoff).toISOString();
  const range = `${fmtDmy(rangeStart, tz)} — ${fmtDmy(new Date().toISOString(), tz)}`;

  return (
    <Box sx={{ display: 'flex', gap: 2, height: '100%', minHeight: 0, position: 'relative' }}>
      <Box sx={{ flex: 1, minWidth: 0, overflowY: 'auto', pr: 0.5, pb: docked ? 0 : 7 }}>
        <Typography sx={{ color: c.label, fontSize: 13, textAlign: 'right' }}>Last updated at {fmtTime(ticket.updatedAt, tz)}</Typography>
        {groups.length === 0 ? (
          <Box sx={{ height: 'calc(100% - 20px)', display: 'grid', placeItems: 'center', textAlign: 'center', p: 2 }}>
            <Box>
              <Typography sx={{ fontWeight: 500, fontSize: 16 }}>No events</Typography>
              <Typography sx={{ color: c.label, fontSize: 14 }}>No events match for this date range and filters. Please adjust them and try again.</Typography>
              {earlierHidden && (
                <Link component="button" underline="none" onClick={() => set({ preset: 'ALL' })} sx={{ mt: 1, fontSize: 14, color: c.purple }}>
                  Show events for previous period
                </Link>
              )}
            </Box>
          </Box>
        ) : (
          <>
            {groups.map((g) => (
              <Box key={g.label} sx={{ mb: 1 }}>
                <Typography sx={{ fontWeight: 600, fontSize: 13.5, mt: 1 }}>{g.label}</Typography>
                {g.items.map((e) => <EventRow key={e.id} ev={e} ticketId={ticket.id} onOpenOrder={onOpenOrder} onOpenProfile={onOpenProfile} />)}
              </Box>
            ))}
            {earlierHidden ? (
              <Link component="button" underline="none" onClick={() => set({ preset: 'ALL' })} sx={{ fontSize: 14, color: c.purple, display: 'inline-flex', alignItems: 'center', gap: 0.5, my: 1 }}>
                Show events for previous period <ExpandMore sx={{ fontSize: 18 }} />
              </Link>
            ) : (
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5, my: 2, color: c.label, fontSize: 14 }}>
                <Box sx={{ flex: 1, height: '1px', bgcolor: c.line }} />
                You&apos;ve reached the end of this customer&apos;s events.
                <Box sx={{ flex: 1, height: '1px', bgcolor: c.line }} />
              </Box>
            )}
          </>
        )}
      </Box>
      {filtersVisible && <FilterColumn f={f} set={set} ticketId={ticket.id} range={range} compact={!docked} onlyCategory={Boolean(only)} simple={simple} onReset={() => setF(initial(scoped, simple))} />}
      {!docked && (
        <Button
          startIcon={<TuneOutlined />}
          onClick={() => setShowFilters((s) => !s)}
          sx={{ position: 'absolute', right: showFilters && roomy ? 292 : 8, bottom: 8, zIndex: 4, bgcolor: c.strip, color: c.text, borderRadius: 2.5, px: 1.75, '&:hover': { bgcolor: c.line } }}
        >
          {showFilters && !roomy ? 'Hide filters' : 'All filters'}
        </Button>
      )}
    </Box>
  );
}
