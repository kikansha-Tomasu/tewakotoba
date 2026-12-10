import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { spawn } from 'node:child_process';
import sea from 'node:sea';
import { createApp, type EmbeddedAssetResolver } from './app';

interface ManifestEntry {
  route: string;
  contentType: string;
}

function createSeaAssetResolver(): EmbeddedAssetResolver {
  const cache = new Map<string, { data: Buffer; contentType: string }>();
  const manifestMap = new Map<string, string>();

  if (sea.isSea()) {
    const manifestRaw = sea.getAsset('manifest.json', 'utf8');
    const entries = JSON.parse(manifestRaw) as ManifestEntry[];
    for (const entry of entries) {
      manifestMap.set(entry.route, entry.contentType);
    }
  }

  return {
    getAsset(routePath: string) {
      let normalized = routePath;
      try {
        normalized = decodeURIComponent(routePath);
      } catch {
        return null;
      }
      const cached = cache.get(normalized);
      if (cached) return cached;

      const contentType = manifestMap.get(normalized);
      if (!contentType || !sea.isSea()) return null;

      try {
        const raw = sea.getRawAsset(normalized);
        const buf = Buffer.from(raw);
        const item = { data: buf, contentType };
        cache.set(normalized, item);
        return item;
      } catch {
        return null;
      }
    },
  };
}

function parseCliArgs(argv: string[]): { preferredPort: number; noOpen: boolean } {
  let preferredPort = Number(process.env.PORT || 3001);
  let noOpen = process.env.TEWAKOTOBA_NO_OPEN === '1';

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--no-open') {
      noOpen = true;
    } else if (arg === '--port' && argv[i + 1]) {
      const parsed = Number(argv[i + 1]);
      if (Number.isInteger(parsed) && parsed > 0 && parsed < 65536) {
        preferredPort = parsed;
      }
    }
  }
  return { preferredPort, noOpen };
}

function listenWithFallback(server: http.Server, startPort: number): Promise<number> {
  return new Promise((resolve, reject) => {
    const tryPort = (port: number, attemptsLeft: number) => {
      const onError = (err: NodeJS.ErrnoException) => {
        server.removeListener('listening', onListening);
        if (err.code === 'EADDRINUSE' && attemptsLeft > 0) {
          tryPort(port === 0 ? 0 : port + 1, attemptsLeft - 1);
        } else if (err.code === 'EADDRINUSE' && port !== 0) {
          tryPort(0, 0);
        } else {
          reject(err);
        }
      };

      const onListening = () => {
        server.removeListener('error', onError);
        const addr = server.address();
        const actualPort = typeof addr === 'object' && addr ? addr.port : port;
        resolve(actualPort);
      };

      server.once('error', onError);
      server.once('listening', onListening);
      server.listen(port, '127.0.0.1');
    };

    tryPort(startPort, 15);
  });
}

function launchDesktopWindow(url: string) {
  if (process.platform === 'win32') {
    const localAppData = process.env.LOCALAPPDATA || '';
    const browserCandidates = [
      'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
      'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
      path.join(localAppData, 'Microsoft\\Edge\\Application\\msedge.exe'),
      'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
      'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
      path.join(localAppData, 'Google\\Chrome\\Application\\chrome.exe'),
    ];

    const browserExe = browserCandidates.find((p) => p && fs.existsSync(p));
    if (browserExe) {
      const child = spawn(browserExe, [`--app=${url}`, '--window-size=1320,880'], {
        detached: true,
        stdio: 'ignore',
      });
      child.unref();
      return;
    }

    const fallback = spawn('cmd.exe', ['/c', 'start', '', url], {
      detached: true,
      stdio: 'ignore',
    });
    fallback.unref();
  }
}

async function main() {
  const { preferredPort, noOpen } = parseCliArgs(process.argv.slice(2));
  const embeddedAssets = createSeaAssetResolver();

  const app = createApp({
    embeddedAssets,
    runtimeMode: sea.isSea() ? 'standalone-exe' : 'node-server',
  });

  const server = http.createServer(app);
  const actualPort = await listenWithFallback(server, preferredPort);
  const url = `http://127.0.0.1:${actualPort}`;

  if (process.stdout.isTTY) {
    process.stdout.write('\x1b]0;てわことば — 完全API不要・ローカルAI手話翻訳＆学習スタジオ\x07');
  }

  console.log('================================================================');
  console.log('  てわことば — 完全API不要・ローカルAI手話翻訳＆学習スタジオ');
  console.log('================================================================');
  console.log(`  URL          : ${url}`);
  console.log(`  実行モード   : ${sea.isSea() ? 'スタンドアロン実行ファイル (.exe)' : 'Nodeサーバー'}`);
  console.log('  APIキー      : 不要（100%オンデバイスAI稼働）');
  console.log('  内蔵AIモデル : MediaPipe GPU HandLandmarker (float16)');
  console.log('                 Qwen3-4B / Qwen2.5-VL-3B (WebGPU)');
  console.log('');
  if (!noOpen) {
    console.log('  アプリウィンドウを起動しています...');
    launchDesktopWindow(url);
  }
  console.log('  終了するにはこのウィンドウを閉じるか Ctrl+C を押してください。');
  console.log('================================================================');

  const shutdown = () => {
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 1500).unref();
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

main().catch((err) => {
  console.error('[てわことば] 起動エラー:', err);
  process.exit(1);
});
