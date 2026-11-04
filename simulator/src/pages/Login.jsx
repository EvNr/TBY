import React, { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import Box from '@mui/material/Box';
import Paper from '@mui/material/Paper';
import Typography from '@mui/material/Typography';
import TextField from '@mui/material/TextField';
import Button from '@mui/material/Button';
import Alert from '@mui/material/Alert';
import IconButton from '@mui/material/IconButton';
import InputAdornment from '@mui/material/InputAdornment';
import VisibilityOutlined from '@mui/icons-material/VisibilityOutlined';
import VisibilityOffOutlined from '@mui/icons-material/VisibilityOffOutlined';
import { api } from '../api.js';
import { c } from '../theme.js';

export default function Login({ onSignedIn }) {
  const [username, setUsername] = useState('');
  const [secret, setSecret] = useState('');
  const [show, setShow] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [params] = useSearchParams();

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const d = await api.post('/api/auth/login', { username, secret });
      onSignedIn(d.user);
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  }

  return (
    <Box sx={{ minHeight: '100vh', bgcolor: c.page, display: 'grid', placeItems: 'center', p: 2 }}>
      <Paper elevation={0} sx={{ width: '100%', maxWidth: 400, p: 4, borderRadius: 4 }}>
        <Typography sx={{ fontWeight: 700, fontSize: 28, letterSpacing: -1 }}>tabby</Typography>
        <Typography sx={{ fontWeight: 600, fontSize: 18, mt: 2 }}>CX Training Simulator</Typography>
        <Typography color="text.secondary" sx={{ fontSize: 14, mt: 0.5, mb: 3 }}>
          Sign in with the username and access code your trainer gave you.
        </Typography>
        {params.get('expired') && !error && (
          <Alert severity="info" sx={{ mb: 2 }}>
            Your session ended. Please sign in again.
          </Alert>
        )}
        {error && (
          <Alert severity="error" sx={{ mb: 2 }}>
            {error}
          </Alert>
        )}
        <Box component="form" onSubmit={submit} sx={{ display: 'grid', gap: 2 }}>
          <TextField
            label="Username"
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            autoFocus
            autoComplete="username"
            required
            fullWidth
          />
          <TextField
            label="Access code"
            type={show ? 'text' : 'password'}
            value={secret}
            onChange={(e) => setSecret(e.target.value)}
            autoComplete="current-password"
            required
            fullWidth
            slotProps={{
              input: {
                endAdornment: (
                  <InputAdornment position="end">
                    <IconButton aria-label={show ? 'Hide access code' : 'Show access code'} onClick={() => setShow((s) => !s)} edge="end">
                      {show ? <VisibilityOffOutlined /> : <VisibilityOutlined />}
                    </IconButton>
                  </InputAdornment>
                ),
              },
            }}
          />
          <Button type="submit" variant="contained" size="large" disabled={busy} sx={{ bgcolor: c.dark, borderRadius: 2.5, py: 1.25, '&:hover': { bgcolor: '#000' } }}>
            {busy ? 'Signing in…' : 'Sign in'}
          </Button>
        </Box>
        <Typography color="text.secondary" sx={{ fontSize: 12.5, mt: 3 }}>
          All customers, orders and numbers in this simulator are fictional, for training only.
        </Typography>
      </Paper>
    </Box>
  );
}
