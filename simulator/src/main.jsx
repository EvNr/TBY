import React, { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { ThemeProvider } from '@mui/material/styles';
import CssBaseline from '@mui/material/CssBaseline';
import Box from '@mui/material/Box';
import CircularProgress from '@mui/material/CircularProgress';
import '@fontsource/inter/400.css';
import '@fontsource/inter/500.css';
import '@fontsource/inter/600.css';
import '@fontsource/inter/700.css';
import { theme } from './theme.js';
import { api } from './api.js';
import Login from './pages/Login.jsx';
import Crm from './pages/Crm.jsx';
import Kb from './pages/Kb.jsx';
import Admin from './pages/Admin.jsx';
import Review from './pages/Review.jsx';

function App() {
  const [user, setUser] = useState(undefined);
  useEffect(() => {
    api.get('/api/auth/me').then((d) => setUser(d.user)).catch(() => setUser(null));
  }, []);
  if (user === undefined) {
    return (
      <Box sx={{ height: '100vh', display: 'grid', placeItems: 'center' }}>
        <CircularProgress />
      </Box>
    );
  }
  return (
    <Routes>
      <Route path="/login" element={user ? <AfterSignIn user={user} /> : <Login onSignedIn={setUser} />} />
      <Route path="/kb/*" element={<Guard user={user}><Kb user={user} onSignedOut={() => setUser(null)} /></Guard>} />
      <Route path="/admin" element={<Guard user={user} role="admin"><Admin user={user} onSignedOut={() => setUser(null)} /></Guard>} />
      <Route path="/admin/ticket/:ref" element={<Guard user={user} role="admin"><Review /></Guard>} />
      {/* Each ticket has its own link, /ticket/<its unique id>. One element for both, so switching tickets does not reload the CRM. */}
      {['/', '/ticket/:ref'].map((path) => (
        <Route key={path} path={path} element={<Guard user={user}><Crm user={user} onSignedOut={() => setUser(null)} /></Guard>} />
      ))}
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}

// Return to the page the person was trying to open, otherwise to their home page.
function AfterSignIn({ user }) {
  const loc = useLocation();
  const home = user.role === 'admin' ? '/admin' : '/';
  const from = loc.state?.from;
  return <Navigate to={from && from !== '/login' ? from : home} replace />;
}

function Guard({ user, role, children }) {
  const loc = useLocation();
  if (!user) return <Navigate to="/login" replace state={{ from: loc.pathname }} />;
  if (role && user.role !== role) return <Navigate to="/" replace />;
  return children;
}

createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <ThemeProvider theme={theme}>
      <CssBaseline />
      <BrowserRouter>
        <App />
      </BrowserRouter>
    </ThemeProvider>
  </React.StrictMode>,
);
