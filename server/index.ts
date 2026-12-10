import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApp } from './app';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3001);
const distDir = path.resolve(__dirname, '../dist');

const app = createApp({
  staticDir: distDir,
  runtimeMode: 'node-server',
});

app.listen(PORT, '127.0.0.1', () => {
  console.log(`[tewakotoba-local] Listening on http://127.0.0.1:${PORT} (API-free local AI mode)`);
});
