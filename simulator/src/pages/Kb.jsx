// Kb: the training Knowledge Hub. Same layout and navigation as the real hub: gray header with a
// big search, table of contents, categories, breadcrumbs, centered article, related articles.
import React, { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { Link as RouterLink, Navigate, Route, Routes, useNavigate, useParams } from 'react-router-dom';
import Box from '@mui/material/Box';
import Typography from '@mui/material/Typography';
import InputBase from '@mui/material/InputBase';
import Paper from '@mui/material/Paper';
import Menu from '@mui/material/Menu';
import MenuItem from '@mui/material/MenuItem';
import Button from '@mui/material/Button';
import Link from '@mui/material/Link';
import Accordion from '@mui/material/Accordion';
import AccordionSummary from '@mui/material/AccordionSummary';
import AccordionDetails from '@mui/material/AccordionDetails';
import Alert from '@mui/material/Alert';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import CircularProgress from '@mui/material/CircularProgress';
import Collapse from '@mui/material/Collapse';
import IconButton from '@mui/material/IconButton';
import SearchOutlined from '@mui/icons-material/SearchOutlined';
import { TourHost } from '../tour.jsx';
import { kbTour } from '../tourText.js';
import ExpandMore from '@mui/icons-material/ExpandMore';
import ChevronRight from '@mui/icons-material/ChevronRight';
import LinkOutlined from '@mui/icons-material/LinkOutlined';
import LanguageOutlined from '@mui/icons-material/LanguageOutlined';
import PublicOutlined from '@mui/icons-material/PublicOutlined';
import LogoutOutlined from '@mui/icons-material/LogoutOutlined';
import InfoOutlined from '@mui/icons-material/InfoOutlined';
import ArticleOutlined from '@mui/icons-material/ArticleOutlined';
import { api } from '../api.js';
import { REGION_OPTIONS, marketFor, normRegion, regionLabel } from '../crm/common.jsx';

const GREEN = '#4CAF50';
const HEAD_PURPLE = '#7B3FA0';

const STRINGS = {
  en: {
    current: 'ENG', logout: 'LOGOUT', noResults: 'No articles match that search.', toc: 'Table of contents', categories: 'Categories', related: 'Related articles',
    searchIn: 'Search in this article...', copy: 'Copy Article Link', copied: 'Copied', byline: 'Training version by the CX Training team', home: 'Home',
    banner: 'Training version. Fees, day counts and time frames in this guide are fictional and for practice only.', heading: (country) => `Pay Later, ${country}`, notFound: 'Category not found.', sep: '>',
  },
  ar: {
    current: 'العربية', logout: 'تسجيل الخروج', noResults: 'لا توجد مقالات تطابق هذا البحث.', toc: 'جدول المحتويات', categories: 'التصنيفات', related: 'مقالات ذات صلة',
    searchIn: 'ابحث في هذه المقالة...', copy: 'نسخ رابط المقالة', copied: 'تم النسخ', byline: 'نسخة تدريبية من فريق تدريب خدمة العملاء', home: 'الرئيسية',
    banner: 'نسخة تدريبية. الرسوم وعدد الأيام والمدد في هذا الدليل غير حقيقية وللتدريب فقط.', heading: (country) => `الدفع لاحقًا، ${country}`, notFound: 'التصنيف غير موجود.', sep: '<',
  },
};
const ASK = {
  en: {
    open: 'Ask the Knowledge Hub', placeholder: 'Ask a question in your own words, for example: how long does a refund to a card take?', ask: 'Ask', asking: 'Finding the answer…',
    note: 'Answers come only from these articles. The assistant cannot see the customer\'s account, so check the CRM and choose the resolution yourself.', sources: 'Read more:', close: 'Close',
  },
  ar: {
    open: 'اسأل مركز المعرفة', placeholder: 'اكتب سؤالك بكلماتك، مثلًا: كم يستغرق وصول المبلغ المسترد إلى البطاقة؟', ask: 'اسأل', asking: 'جارٍ البحث عن الإجابة…',
    note: 'الإجابات من هذه المقالات فقط. المساعد لا يرى حساب العميل، لذا تحقق في النظام واختر الحل بنفسك.', sources: 'اقرأ المزيد:', close: 'إغلاق',
  },
};

// Ask the Knowledge Hub: a short AI answer from the articles, with links to them.
function AskKb() {
  const lang = useContext(LangContext);
  const withRegion = useContext(RegionContext);
  const s = ASK[lang];
  const nav = useNavigate();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const [busy, setBusy] = useState(false);
  const [answer, setAnswer] = useState(null);
  const [error, setError] = useState('');
  async function ask(e) {
    e?.preventDefault();
    if (!q.trim() || busy) return;
    setBusy(true);
    setError('');
    setAnswer(null);
    try {
      setAnswer(await api.post(withRegion('/api/kb/ask'), { q: q.trim(), lang }));
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }
  if (!open) {
    return (
      <Box sx={{ textAlign: 'center', mt: 1.25 }}>
        <Button data-tour="kb-ask" onClick={() => setOpen(true)} sx={{ color: '#000', bgcolor: '#fff', borderRadius: 5, px: 2, boxShadow: '0 1px 3px rgba(0,0,0,.2)', '&:hover': { bgcolor: '#F6F6F6' } }}>
          ✦ {s.open}
        </Button>
      </Box>
    );
  }
  return (
    <Paper data-tour="kb-ask" elevation={3} component="form" onSubmit={ask} sx={{ mt: 1.25, p: 1.75, borderRadius: 3, textAlign: 'start' }}>
      <Box sx={{ display: 'flex', alignItems: 'center', mb: 1 }}>
        <Typography sx={{ fontWeight: 700, fontSize: 15, flex: 1 }}>✦ {s.open}</Typography>
        <Button size="small" onClick={() => setOpen(false)} sx={{ color: '#555' }}>{s.close}</Button>
      </Box>
      <Box sx={{ display: 'flex', gap: 1, alignItems: 'flex-end' }}>
        <InputBase
          multiline
          minRows={2}
          maxRows={5}
          autoFocus
          value={q}
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) ask(e); }}
          placeholder={s.placeholder}
          inputProps={{ maxLength: 400, 'aria-label': s.open, dir: 'auto' }}
          sx={{ flex: 1, fontSize: 14.5, border: '1px solid #DDD', borderRadius: 2, px: 1.25, py: 0.75 }}
        />
        <Button type="submit" variant="contained" disabled={busy || !q.trim()} sx={{ bgcolor: '#000', '&:hover': { bgcolor: '#333' } }}>{s.ask}</Button>
      </Box>
      <Typography sx={{ fontSize: 12.5, color: '#666', mt: 0.75 }}>{s.note}</Typography>
      {busy && <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mt: 1.5 }}><CircularProgress size={16} /><Typography sx={{ fontSize: 14 }}>{s.asking}</Typography></Box>}
      {error && <Alert severity="error" sx={{ mt: 1.5 }}>{error}</Alert>}
      {answer && (
        <Box sx={{ mt: 1.5, p: 1.5, bgcolor: '#F7F7F9', borderRadius: 2 }}>
          <Typography dir="auto" sx={{ fontSize: 14.5, whiteSpace: 'pre-wrap', lineHeight: 1.6 }}>{answer.answer}</Typography>
          {answer.sources.length > 0 && (
            <Box sx={{ mt: 1 }}>
              <Typography sx={{ fontSize: 13, color: '#666' }}>{s.sources}</Typography>
              {answer.sources.map((a) => (
                <Link key={a.slug} component="button" type="button" onClick={() => nav(`/kb/article/${a.slug}`)} sx={{ display: 'block', fontSize: 14, textAlign: 'start' }}>{a.title}</Link>
              ))}
            </Box>
          )}
        </Box>
      )}
    </Paper>
  );
}

const LangContext = createContext('en');
const useStrings = () => STRINGS[useContext(LangContext)];
// Adds the region an admin picked to a KB request. Candidates always get their own region's KB, so
// for them this leaves the URL as it is.
const RegionContext = createContext((url) => url);
const regionAdder = (region) => (url) => (region ? `${url}${url.includes('?') ? '&' : '?'}region=${region}` : url);

// An admin can open a KB link for another region, for example from a ticket's evaluation.
function readUrlRegion() {
  const r = new URLSearchParams(window.location.search).get('region');
  return r ? normRegion(r) : null;
}

function readSavedLang() {
  const fromUrl = new URLSearchParams(window.location.search).get('lang');
  if (fromUrl === 'ar' || fromUrl === 'en') return fromUrl;
  try {
    return window.localStorage.getItem('kbLang') === 'ar' ? 'ar' : 'en';
  } catch {
    return 'en';
  }
}

function Rich({ text, mark }) {
  const chunks = String(text).split(/(\*\*[^*]+\*\*)/);
  const renderMark = (t, key) => {
    if (!mark) return <React.Fragment key={key}>{t}</React.Fragment>;
    const re = new RegExp(`(${mark.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})`, 'ig');
    return (
      <React.Fragment key={key}>
        {t.split(re).map((p, i) => (p.toLowerCase() === mark.toLowerCase() ? <mark key={i} data-kb-hit style={{ background: '#FFE97F' }}>{p}</mark> : p))}
      </React.Fragment>
    );
  };
  return chunks.map((ch, i) => (ch.startsWith('**') ? <b key={i}>{renderMark(ch.slice(2, -2), 'b')}</b> : renderMark(ch, i)));
}

// Keeps Arabic letters too, so the table of contents works in both languages.
const slugify = (t) => t.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/(^-|-$)/g, '');

function Blocks({ blocks, mark, expandAll }) {
  return blocks.map((b, i) => {
    switch (b.t) {
      case 'usewhen':
        return (
          <Box key={i} sx={{ bgcolor: '#D8EEDD', border: '2px solid #1F5C34', borderRadius: 1.5, p: 2.25, mb: 2.5 }}>
            <Typography sx={{ fontWeight: 700, mb: 1 }}><Rich text={b.title} mark={mark} /></Typography>
            <Box component="ul" sx={{ m: 0, paddingInlineStart: '24px' }}>{b.items.map((x, j) => <li key={j} style={{ marginBottom: 4 }}><Rich text={x} mark={mark} /></li>)}</Box>
          </Box>
        );
      case 'h':
        return <Typography key={i} id={slugify(b.text)} component="h2" sx={{ color: HEAD_PURPLE, fontWeight: 700, fontSize: 18, mt: 3, mb: 1, scrollMarginTop: 16 }}><Rich text={b.text} mark={mark} /></Typography>;
      case 'h3':
        return <Typography key={i} component="h3" sx={{ fontWeight: 700, fontSize: 15.5, mt: 1.75, mb: 0.5 }}><Rich text={b.text} mark={mark} /></Typography>;
      case 'p':
        return <Typography key={i} sx={{ fontSize: 15, lineHeight: 1.7, mb: 1.25 }}><Rich text={b.text} mark={mark} /></Typography>;
      case 'ul':
        return <Box key={i} component="ul" sx={{ mt: 0.5, mb: 1.5, paddingInlineStart: '24px', fontSize: 15, lineHeight: 1.7 }}>{b.items.map((x, j) => <li key={j}><Rich text={x} mark={mark} /></li>)}</Box>;
      case 'ol':
        return <Box key={i} component="ol" sx={{ mt: 0.5, mb: 1.5, paddingInlineStart: '24px', fontSize: 15, lineHeight: 1.7 }}>{b.items.map((x, j) => <li key={j}><Rich text={x} mark={mark} /></li>)}</Box>;
      case 'table':
        return (
          <Box key={i} sx={{ overflowX: 'auto', mb: 2, border: '1px solid #DDD', borderRadius: 1.5, bgcolor: '#fff' }}>
            <Table size="small">
              <TableHead>
                <TableRow>{b.head.map((h, j) => <TableCell key={j} sx={{ fontWeight: 700, bgcolor: '#EFEFEF', fontSize: 14, textAlign: 'start' }}><Rich text={h} mark={mark} /></TableCell>)}</TableRow>
              </TableHead>
              <TableBody>
                {b.rows.map((r, j) => <TableRow key={j}>{r.map((v, k) => <TableCell key={k} sx={{ fontSize: 14, verticalAlign: 'top', textAlign: 'start' }}><Rich text={v} mark={mark} /></TableCell>)}</TableRow>)}
              </TableBody>
            </Table>
          </Box>
        );
      case 'note':
        return (
          <Alert key={i} severity={b.tone === 'warn' ? 'warning' : 'info'} sx={{ mb: 1.75, fontSize: 14.5 }}>
            <Rich text={b.text} mark={mark} />
          </Alert>
        );
      case 'say':
        return (
          <Box key={i} sx={{ bgcolor: '#fff', border: '1px solid #DDD', borderRadius: 1.5, p: 1.75, mb: 1.5 }}>
            <Typography dir="auto" sx={{ fontWeight: 700, fontSize: 14, mb: 0.5 }}><Rich text={b.title} mark={mark} /></Typography>
            <Typography dir="auto" sx={{ fontSize: 14.5, lineHeight: 1.7 }}><Rich text={b.text} mark={mark} /></Typography>
          </Box>
        );
      case 'acc':
        return <KbAccordion key={i} b={b} mark={mark} expandAll={expandAll} />;
      default:
        return null;
    }
  });
}

function KbAccordion({ b, mark, expandAll }) {
  const [open, setOpen] = useState(false);
  return (
    <Accordion
      disableGutters
      elevation={0}
      expanded={open || expandAll}
      onChange={(_, v) => setOpen(v)}
      sx={{ border: '1px solid #DDD', borderRadius: '6px !important', mb: 1, bgcolor: '#fff', '&::before': { display: 'none' } }}
      slotProps={{ transition: { unmountOnExit: true } }}
    >
      <AccordionSummary expandIcon={<ExpandMore />} sx={{ fontWeight: 600, fontSize: 15 }}><Rich text={b.title} mark={mark} /></AccordionSummary>
      <AccordionDetails sx={{ pt: 0 }}><Blocks blocks={b.blocks} mark={mark} expandAll={expandAll} /></AccordionDetails>
    </Accordion>
  );
}

function Header({ onSignOut, onLang, assistant, region, onRegion }) {
  const nav = useNavigate();
  const lang = useContext(LangContext);
  const withRegion = useContext(RegionContext);
  const t = STRINGS[lang];
  const [langMenu, setLangMenu] = useState(null);
  const [regionMenu, setRegionMenu] = useState(null);
  const [q, setQ] = useState('');
  const [results, setResults] = useState(null);
  const [error, setError] = useState('');
  const box = useRef(null);

  async function run(e) {
    e?.preventDefault();
    setError('');
    const term = q.trim();
    if (!term) return setResults(null);
    try {
      const d = await api.get(withRegion(`/api/kb/search?q=${encodeURIComponent(term)}&lang=${lang}`));
      setResults(d.results);
    } catch (err) {
      setResults(null);
      setError(err.message);
    }
  }
  useEffect(() => {
    const close = (e) => { if (box.current && !box.current.contains(e.target)) setResults(null); };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, []);

  return (
    <Box sx={{ bgcolor: '#E6E6E6', px: { xs: 2, md: 6 }, pt: 3, pb: 4.5 }}>
      <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <Link component={RouterLink} to="/kb" aria-label="Knowledge Hub home" sx={{ display: 'block', lineHeight: 0 }}>
          <Box component="img" src="/brand/tabby-logo.png" alt="Tabby Logo" sx={{ height: 35, width: 'auto' }} />
        </Link>
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 2, fontSize: 14 }}>
          <Button data-tour="kb-lang" onClick={(e) => setLangMenu(e.currentTarget)} aria-label="Change language" sx={{ color: '#000', fontWeight: 400, p: 0, minWidth: 0, gap: 0.5 }}>
            <LanguageOutlined sx={{ fontSize: 17 }} /> {t.current}
          </Button>
          <Menu anchorEl={langMenu} open={Boolean(langMenu)} onClose={() => setLangMenu(null)}>
            <MenuItem selected={lang === 'ar'} onClick={() => { setLangMenu(null); onLang('ar'); }}>العربية</MenuItem>
            <MenuItem selected={lang === 'en'} onClick={() => { setLangMenu(null); onLang('en'); }}>English (US)</MenuItem>
          </Menu>
          {/* Admins only: read the KB of either region. Candidates always see their own. */}
          {onRegion && (
            <>
              <Button onClick={(e) => setRegionMenu(e.currentTarget)} aria-label="Change region" sx={{ color: '#000', fontWeight: 400, p: 0, minWidth: 0, gap: 0.5, whiteSpace: 'nowrap' }}>
                <PublicOutlined sx={{ fontSize: 17 }} /> {regionLabel(region)}
              </Button>
              <Menu anchorEl={regionMenu} open={Boolean(regionMenu)} onClose={() => setRegionMenu(null)}>
                {REGION_OPTIONS.map(([v, l]) => (
                  <MenuItem key={v} selected={normRegion(region) === v} onClick={() => { setRegionMenu(null); onRegion(v); }}>{l}</MenuItem>
                ))}
              </Menu>
            </>
          )}
          <Button onClick={onSignOut} sx={{ color: '#000', fontWeight: 400, p: 0, minWidth: 0, gap: 0.5 }}><LogoutOutlined sx={{ fontSize: 17 }} /> {t.logout}</Button>
        </Box>
      </Box>
      <Typography component="div" sx={{ textAlign: 'center', fontWeight: 700, fontSize: { xs: 26, md: 34 }, mt: 1, mb: 2 }}>Tabby Knowledge Hub</Typography>
      <Box ref={box} sx={{ maxWidth: 620, mx: 'auto', position: 'relative' }}>
        <Box component="form" data-tour="kb-search" onSubmit={run} sx={{ display: 'flex', alignItems: 'center', bgcolor: '#fff', borderRadius: 7, boxShadow: '0 2px 4px rgba(0,0,0,.25)', height: 52, overflow: 'hidden' }}>
          <Box component="img" src="/brand/tabby-mascot.svg" alt="" sx={{ height: '100%', width: 'auto', display: 'block', flex: 'none' }} />
          <InputBase value={q} onChange={(e) => setQ(e.target.value)} placeholder="Ask me anything!" sx={{ flex: 1, px: 1.5, fontSize: 15 }} slotProps={{ input: { 'aria-label': 'Ask me anything', dir: 'auto' } }} />
          <IconButton type="submit" aria-label="Search" sx={{ mr: 1 }}><SearchOutlined /></IconButton>
        </Box>
        {error && <Alert severity="error" sx={{ mt: 1 }}>{error}</Alert>}
        {results && (
          <Paper elevation={6} sx={{ position: 'absolute', top: 58, left: 0, right: 0, zIndex: 20, borderRadius: 2.5, maxHeight: 400, overflowY: 'auto' }}>
            {results.length === 0 && <Typography sx={{ p: 2, fontSize: 14 }}>{t.noResults}</Typography>}
            {results.map((r) => (
              <Box
                key={r.slug}
                role="button"
                tabIndex={0}
                onClick={() => { setResults(null); nav(`/kb/article/${r.slug}`); }}
                onKeyDown={(e) => { if (e.key === 'Enter') { setResults(null); nav(`/kb/article/${r.slug}`); } }}
                sx={{ p: 1.5, cursor: 'pointer', borderBottom: '1px solid #EEE', '&:hover': { bgcolor: '#F6F6F6' } }}
              >
                <Typography sx={{ fontWeight: 600, fontSize: 14.5 }}>{r.title}</Typography>
                <Typography sx={{ fontSize: 13, color: '#666' }}>…{r.snippet}…</Typography>
              </Box>
            ))}
          </Paper>
        )}
        {/* Only when the candidate's assessment allows it. Search and the articles are always there. */}
        {assistant && <AskKb />}
      </Box>
    </Box>
  );
}

const ColumnTitle = ({ children }) => (
  <Box sx={{ mb: 1.5 }}>
    <Typography sx={{ fontWeight: 700, fontSize: 15.5 }}>{children}</Typography>
    <Box sx={{ width: 130, height: 2, bgcolor: GREEN, mt: 0.25 }} />
  </Box>
);

function CategoriesNav({ tree, current }) {
  const t = useStrings();
  const [open, setOpen] = useState(true);
  return (
    <>
      <Box role="button" tabIndex={0} onClick={() => setOpen((o) => !o)} onKeyDown={(e) => e.key === 'Enter' && setOpen((o) => !o)} sx={{ cursor: 'pointer', display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between' }}>
        <ColumnTitle>{t.categories}</ColumnTitle>
        {open ? <ExpandMore sx={{ fontSize: 18 }} /> : <ChevronRight sx={{ fontSize: 18 }} />}
      </Box>
      <Collapse in={open}>
        {tree?.categories.map((cat) => (
          <Box key={cat.slug} sx={{ mb: 1 }}>
            <Link component={RouterLink} to={`/kb/category/${cat.slug}`} underline="hover" sx={{ color: '#000', fontWeight: 600, fontSize: 14 }}>{cat.title}</Link>
            {tree.articles.filter((a) => a.category === cat.slug).map((a) => (
              <Link key={a.slug} component={RouterLink} to={`/kb/article/${a.slug}`} underline="hover" sx={{ display: 'block', paddingInlineStart: '10px', py: 0.25, fontSize: 13.5, color: a.slug === current ? GREEN : '#333', fontWeight: a.slug === current ? 600 : 400 }}>{a.title}</Link>
            ))}
          </Box>
        ))}
      </Collapse>
    </>
  );
}

function Crumbs({ items }) {
  const t = useStrings();
  return (
    <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.75, fontSize: 13, color: '#666', mb: 2 }}>
      {items.map((it, i) => (
        <React.Fragment key={i}>
          {i > 0 && <span>{t.sep}</span>}
          {it.to ? (
            <Link component={RouterLink} to={it.to} underline="hover" sx={{ color: i === items.length - 1 ? GREEN : '#666' }}>{it.label}</Link>
          ) : (
            <Box component="span" sx={{ color: i === items.length - 1 ? GREEN : '#666' }}>{it.label}</Box>
          )}
        </React.Fragment>
      ))}
    </Box>
  );
}

function TrainingBanner() {
  const t = useStrings();
  return (
    <Box sx={{ display: 'flex', gap: 1, alignItems: 'flex-start', bgcolor: '#FFF8E1', border: '1px solid #F5D77A', borderRadius: 1.5, p: 1.25, mb: 2.5, fontSize: 13.5 }}>
      <InfoOutlined sx={{ fontSize: 18, color: '#B7791F', mt: '1px' }} />
      <span>{t.banner}</span>
    </Box>
  );
}

function ArticlePage({ tree, region }) {
  const { slug } = useParams();
  const lang = useContext(LangContext);
  const withRegion = useContext(RegionContext);
  const t = STRINGS[lang];
  const [article, setArticle] = useState(null);
  const [error, setError] = useState('');
  const [inArticle, setInArticle] = useState('');
  const [copied, setCopied] = useState(false);
  const logged = useRef('');

  useEffect(() => {
    let live = true;
    setArticle(null);
    setError('');
    setInArticle('');
    api.get(withRegion(`/api/kb/articles/${slug}?lang=${lang}`)).then((d) => live && setArticle(d.article)).catch((e) => live && setError(e.message));
    window.scrollTo(0, 0);
    return () => { live = false; };
  }, [slug, lang, withRegion]);

  const toc = useMemo(() => (article ? article.blocks.filter((b) => b.t === 'h').map((b) => b.text) : []), [article]);
  const term = inArticle.trim();

  useEffect(() => {
    if (term.length < 2) return undefined;
    const timer = setTimeout(() => {
      document.querySelector('[data-kb-hit]')?.scrollIntoView({ block: 'center', behavior: 'smooth' });
      if (logged.current !== `${slug}|${term}`) {
        logged.current = `${slug}|${term}`;
        api.post(withRegion('/api/kb/article-search'), { q: term, slug }).catch(() => {});
      }
    }, 500);
    return () => clearTimeout(timer);
  }, [term, slug, withRegion]);

  if (error) return <Alert severity="error" sx={{ m: 3 }}>{error}</Alert>;
  if (!article) return <Box sx={{ display: 'grid', placeItems: 'center', p: 8 }}><CircularProgress /></Box>;
  const cat = article.crumbs;
  const crumbs = [
    { label: t.home, to: '/kb' },
    ...cat.crumbs.map((label) => ({ label })),
    { label: cat.title, to: `/kb/category/${cat.slug}` },
    { label: article.title },
  ];

  return (
    <>
      <Box sx={{ borderBottom: '1px solid #DDD', px: { xs: 2, md: 6 }, py: 1.25, display: 'flex', justifyContent: 'flex-end' }}>
        <Box sx={{ display: 'flex', alignItems: 'center', bgcolor: '#F5F5F5', border: '1px solid #DDD', borderRadius: 1, px: 1, height: 34, width: 290, maxWidth: '100%' }}>
          <SearchOutlined sx={{ fontSize: 17, color: '#888', mr: 0.75 }} />
          <InputBase value={inArticle} onChange={(e) => setInArticle(e.target.value)} placeholder={t.searchIn} sx={{ flex: 1, fontSize: 13.5 }} slotProps={{ input: { 'aria-label': t.searchIn } }} />
        </Box>
      </Box>
      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', md: '260px minmax(0, 1fr) 260px' }, maxWidth: 1500, mx: 'auto' }}>
        <Box component="nav" sx={{ display: { xs: 'none', md: 'block' }, p: 3.5, borderInlineEnd: '1px solid #DDD' }}>
          <Box sx={{ position: 'sticky', top: 16, maxHeight: 'calc(100vh - 32px)', overflowY: 'auto' }}>
            <ColumnTitle>{t.toc}</ColumnTitle>
            {toc.map((t) => (
              <Link key={t} href={`#${slugify(t)}`} underline="hover" sx={{ display: 'block', color: '#333', fontSize: 13.5, mb: 1.25 }}>{t}</Link>
            ))}
            <Box sx={{ mt: 3 }}><CategoriesNav tree={tree} current={slug} /></Box>
          </Box>
        </Box>
        <Box component="main" sx={{ p: { xs: 2, md: 3.5 }, minWidth: 0 }}>
          <Typography component="h1" sx={{ textAlign: 'center', fontWeight: 700, fontSize: { xs: 25, md: 32 } }}>{article.title}</Typography>
          <Typography sx={{ textAlign: 'center', fontSize: 15, mt: 1, color: '#333' }}>{article.description}</Typography>
          <Typography sx={{ textAlign: 'center', fontSize: 13.5, mt: 1, color: '#777' }}>{t.byline}</Typography>
          <Box sx={{ display: 'flex', justifyContent: 'flex-end', mt: 2 }}>
            <Button
              startIcon={<LinkOutlined sx={{ fontSize: 16 }} />}
              onClick={() => { navigator.clipboard?.writeText(`${window.location.origin}${window.location.pathname}?lang=${lang}${region ? `&region=${region}` : ''}`); setCopied(true); setTimeout(() => setCopied(false), 1500); }}
              sx={{ bgcolor: '#F0F0F0', color: '#000', borderRadius: 5, px: 1.75, fontWeight: 500, fontSize: 13.5, border: '1px solid #DDD' }}
            >
              {copied ? t.copied : t.copy}
            </Button>
          </Box>
          <Crumbs items={crumbs} />
          <Box sx={{ bgcolor: '#F7F7F7', borderRadius: { xs: 3, md: 7 }, p: { xs: 2, md: 3.5 } }}>
            <TrainingBanner />
            <Blocks blocks={article.blocks} mark={term.length >= 2 ? term : ''} expandAll={term.length >= 2} />
          </Box>
        </Box>
        <Box component="aside" sx={{ display: { xs: 'none', md: 'block' }, p: 3.5 }}>
          <ColumnTitle>{t.related}</ColumnTitle>
          {article.related.map((r) => (
            <Link key={r.slug} component={RouterLink} to={`/kb/article/${r.slug}`} underline="hover" sx={{ display: 'block', color: '#333', fontSize: 14, mb: 1.5 }}>{r.title}</Link>
          ))}
        </Box>
      </Box>
    </>
  );
}

function CategoryPage({ tree }) {
  const { slug } = useParams();
  const t = useStrings();
  const cat = tree?.categories.find((x) => x.slug === slug);
  if (!tree) return null;
  if (!cat) return <Alert severity="error" sx={{ m: 3 }}>{t.notFound}</Alert>;
  return (
    <Box sx={{ maxWidth: 900, mx: 'auto', p: 3.5 }}>
      <Typography component="h1" sx={{ fontWeight: 700, fontSize: 28, mb: 1 }}>{cat.title}</Typography>
      <Crumbs items={[{ label: t.home, to: '/kb' }, ...cat.crumbs.map((label) => ({ label })), { label: cat.title }]} />
      {tree.articles.filter((a) => a.category === slug).map((a) => (
        <Link key={a.slug} component={RouterLink} to={`/kb/article/${a.slug}`} underline="none" sx={{ color: '#000', display: 'flex', gap: 1.25, p: 1.75, border: '1px solid #DDD', borderRadius: 2, mb: 1, '&:hover': { bgcolor: '#F7F7F7' } }}>
          <ArticleOutlined sx={{ color: GREEN }} />
          <Box>
            <Typography sx={{ fontWeight: 600, fontSize: 15 }}>{a.title}</Typography>
            <Typography sx={{ fontSize: 13.5, color: '#555' }}>{a.description}</Typography>
          </Box>
        </Link>
      ))}
    </Box>
  );
}

// The heading names the market of the KB on screen, as the server sends it.
function kbCountry(tree, lang) {
  const fallback = marketFor(tree?.region);
  const m = tree?.market ?? {};
  return lang === 'ar' ? (m.countryAr ?? fallback.countryAr) : (m.country ?? fallback.country);
}

function HomePage({ tree }) {
  const t = useStrings();
  const lang = useContext(LangContext);
  if (!tree) return <Box sx={{ display: 'grid', placeItems: 'center', p: 8 }}><CircularProgress /></Box>;
  return (
    <Box sx={{ maxWidth: 1100, mx: 'auto', p: 3.5 }}>
      <TrainingBanner />
      <Typography sx={{ fontWeight: 700, fontSize: 20, mb: 2 }}>{t.heading(kbCountry(tree, lang))}</Typography>
      <Box data-tour="kb-categories" sx={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(300px, 1fr))', gap: 2 }}>
        {tree.categories.map((cat) => (
          <Box key={cat.slug} sx={{ border: '1px solid #DDD', borderRadius: 3, p: 2.25 }}>
            <Link component={RouterLink} to={`/kb/category/${cat.slug}`} underline="hover" sx={{ color: '#000', fontWeight: 700, fontSize: 16 }}>{cat.title}</Link>
            <Box sx={{ width: 60, height: 2, bgcolor: GREEN, my: 1 }} />
            {tree.articles.filter((a) => a.category === cat.slug).map((a) => (
              <Link key={a.slug} component={RouterLink} to={`/kb/article/${a.slug}`} underline="hover" sx={{ display: 'block', color: '#333', fontSize: 14.5, mb: 0.75 }}>{a.title}</Link>
            ))}
          </Box>
        ))}
      </Box>
    </Box>
  );
}

export default function Kb({ user, onSignedOut }) {
  const [tree, setTree] = useState(null);
  const [loadError, setLoadError] = useState('');
  const [lang, setLang] = useState(readSavedLang);
  const isAdmin = user?.role === 'admin';
  // null: the person's own region, which is the only one a candidate can read.
  const [region, setRegion] = useState(() => (isAdmin ? readUrlRegion() : null));
  const withRegion = useMemo(() => regionAdder(isAdmin ? region : null), [isAdmin, region]);
  useEffect(() => {
    // An answer for a language or region no longer picked is dropped.
    let live = true;
    api.get(withRegion(`/api/kb?lang=${lang}`)).then((d) => live && setTree(d)).catch((e) => live && setLoadError(e.message));
    try {
      window.localStorage.setItem('kbLang', lang);
    } catch {
      /* Only a convenience: the page still works without saved language. */
    }
    return () => { live = false; };
  }, [lang, withRegion]);
  const signOut = async () => {
    await api.post('/api/auth/logout').catch(() => {});
    onSignedOut();
  };
  return (
    <LangContext.Provider value={lang}>
    <RegionContext.Provider value={withRegion}>
    <Box dir={lang === 'ar' ? 'rtl' : 'ltr'} lang={lang} sx={{ minHeight: '100vh', bgcolor: '#fff', color: '#000', '& a': { cursor: 'pointer' } }}>
      <Header
        onSignOut={signOut}
        onLang={setLang}
        assistant={Boolean(tree?.assistant)}
        region={region ?? tree?.region}
        onRegion={isAdmin ? setRegion : null}
      />
      {loadError && <Alert severity="error" sx={{ m: 3 }}>{loadError}</Alert>}
      <Routes>
        <Route index element={<HomePage tree={tree} />} />
        <Route path="category/:slug" element={<CategoryPage tree={tree} />} />
        <Route path="article/:slug" element={<ArticlePage tree={tree} region={isAdmin ? region : null} />} />
        <Route path="*" element={<Navigate to="/kb" replace />} />
      </Routes>
      <TourHost page="kb" steps={kbTour(lang, { assistant: Boolean(tree?.assistant) })} ready={Boolean(tree)} isAdmin={user?.role === 'admin'} lang={lang} />

    </Box>
    </RegionContext.Provider>
    </LangContext.Provider>
  );
}
