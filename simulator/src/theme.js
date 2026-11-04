import { createTheme } from '@mui/material/styles';

// Colors sampled from the reference CRM screenshots.
export const c = {
  page: '#EEF2F6',
  strip: '#E4EAF1',
  card: '#FFFFFF',
  text: '#1C2024',
  label: '#7C8591',
  faint: '#A7AEB8',
  line: '#E7EBF0',
  soft: '#F3F5F8',
  purple: '#5B2BE0',
  agentBubble: '#EFE7FB',
  customerBubble: '#F0F3F6',
  note: '#FFF1B8',
  noteFold: '#F5821F',
  green: '#16A34A',
  greenBg: '#D9F7E6',
  orange: '#E08600',
  orangeBg: '#FFF3C4',
  red: '#E53935',
  redBg: '#FDECEC',
  blue: '#1D6FD1',
  blueBg: '#E3EFFD',
  dark: '#1F2328',
  genChip: '#8FA3A0',
};

export const theme = createTheme({
  palette: {
    primary: { main: c.purple },
    success: { main: c.green },
    warning: { main: c.orange },
    error: { main: c.red },
    text: { primary: c.text, secondary: c.label },
    background: { default: c.page, paper: c.card },
    divider: c.line,
  },
  // MUI multiplies numeric sx borderRadius by this value, so keep the default base of 4.
  shape: { borderRadius: 4 },
  typography: {
    fontFamily: '"Inter", "Segoe UI", Tahoma, Arial, sans-serif',
    fontSize: 14,
    button: { textTransform: 'none', fontWeight: 600 },
  },
  components: {
    MuiButton: { defaultProps: { disableElevation: true }, styleOverrides: { root: { borderRadius: 10 } } },
    MuiTooltip: {
      styleOverrides: {
        tooltip: { backgroundColor: c.dark, borderRadius: 10, fontSize: 13, padding: '8px 12px' },
        arrow: { color: c.dark },
      },
    },
  },
});
