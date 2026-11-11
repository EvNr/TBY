// index.js: local entry point. On Vercel, api/index.js serves the same app.
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const envFile = path.join(here, '..', '.env');
if (existsSync(envFile)) process.loadEnvFile(envFile);

const { buildApp } = await import('./app.js');
const { ensureFirstAdmin } = await import('./auth.js');

await ensureFirstAdmin();

const port = Number(process.env.PORT || 5180);
buildApp().listen(port, '127.0.0.1', () => {
  console.log(`[server] CX simulator running at http://localhost:${port}`);
});
