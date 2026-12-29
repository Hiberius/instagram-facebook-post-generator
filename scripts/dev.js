// Development: API server plus Vite with live reload.
import { existsSync } from 'node:fs';
import { createServer } from 'vite';
import { createApp, defaultDataDir, listen } from '../server/app.js';

for (const name of ['.env.local', '.env']) if (existsSync(name)) process.loadEnvFile(name);
const { app } = createApp({ dataDir: defaultDataDir() });
await listen(app, 4320);
const vite = await createServer();
await vite.listen();
vite.printUrls();
