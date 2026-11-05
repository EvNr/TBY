// index.js: local entry point. On Vercel, api/index.js serves the same app.
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseEnv } from 'node:util';

const here = path.dirname(fileURLToPath(import.meta.url));
const envFile = path.join(here, '..', '.env');
if (existsSync(envFile)) process.loadEnvFile(envFile);

// Keys may also sit in TBY/.env. Only the AI key lines are taken from it. This lives here, not in
// ai.js, so the Vercel function never refers to that file.
const parentEnv = path.join(here, '..', '..', '.env');
if (existsSync(parentEnv)) {
  // parseEnv runs into the next line when a value is only spaces, and keeps a BOM on the first key.
  const parsed = parseEnv(readFileSync(parentEnv, 'utf8').replace(/^﻿/, '').replace(/[ \t]+(?=\r?$)/gm, ''));
  for (const name of ['ANTHROPIC_API_KEY', 'GEMINI_API_KEY', 'GEMINI_API_KEY_2', 'GEMINI_API_KEY_3']) {
    if (!process.env[name] && parsed[name]?.trim()) process.env[name] = parsed[name].trim();
  }
}

const { buildApp } = await import('./app.js');
const { ensureFirstAdmin } = await import('./auth.js');

await ensureFirstAdmin();

const port = Number(process.env.PORT || 5180);
buildApp().listen(port, '127.0.0.1', () => {
  console.log(`[server] CX simulator running at http://localhost:${port}`);
});
