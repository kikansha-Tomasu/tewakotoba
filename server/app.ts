import express, { type Express, type Request, type Response } from 'express';
import cors from 'cors';
import path from 'node:path';

export interface EmbeddedAssetResolver {
  getAsset: (routePath: string) => { data: Buffer; contentType: string } | null;
}

export interface CreateAppOptions {
  staticDir?: string;
  embeddedAssets?: EmbeddedAssetResolver;
  runtimeMode?: 'node-server' | 'standalone-exe';
}

function isAllowedLocalOrigin(origin: string | undefined): boolean {
  if (!origin) return true;
  return /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(origin);
}

/**
 * Pure local, zero-API-key Express server.
 * Serves the React app, embedded MediaPipe GPU models, bundled illustrations,
 * and optional local-only Ollama detection (zero external API keys required).
 */
export function createApp(options: CreateAppOptions = {}): Express {
  const app = express();
  const runtimeMode = options.runtimeMode || 'node-server';

  app.use(
    cors({
      origin: (origin, callback) => {
        callback(null, isAllowedLocalOrigin(origin));
      },
    })
  );
  app.use((req: Request, res: Response, next) => {
    const origin = req.header('origin');
    if (origin && !isAllowedLocalOrigin(origin)) {
      res.status(403).json({ error: 'Forbidden origin' });
      return;
    }
    next();
  });

  app.use(express.json({ limit: '25mb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({
      ok: true,
      runtimeMode,
      apiKeyRequired: false,
      localAiStack: {
        handTracking: 'MediaPipe HandLandmarker (float16 GPU / Local Bundled)',
        llmDefault: 'onnx-community/Qwen3-4B-ONNX (WebGPU)',
        vlmDefault: 'onnx-community/Qwen2.5-VL-3B-Instruct-ONNX (WebGPU)',
        videoEngine: 'Local HD Canvas + WebAudio Studio (MP4/WebM)',
      },
    });
  });

  // Frontend & local neural model asset delivery (SEA embedded or disk dist/)
  if (options.embeddedAssets) {
    const resolver = options.embeddedAssets;
    app.use((req: Request, res: Response, next) => {
      if ((req.method !== 'GET' && req.method !== 'HEAD') || req.path.startsWith('/api')) {
        next();
        return;
      }
      const reqPath = req.path === '/' ? '/index.html' : req.path;
      const exact = resolver.getAsset(reqPath);
      const found = exact || resolver.getAsset('/index.html');
      if (!found) {
        res.status(404).send('Not Found');
        return;
      }
      res.setHeader('Content-Type', found.contentType);
      if (exact && (reqPath.startsWith('/assets/') || reqPath.startsWith('/models/mediapipe/'))) {
        res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
      } else {
        res.setHeader('Cache-Control', 'no-cache');
      }
      res.send(found.data);
    });
  } else if (options.staticDir) {
    const distDir = options.staticDir;
    app.use(express.static(distDir));
    app.use((req: Request, res: Response, next) => {
      if ((req.method !== 'GET' && req.method !== 'HEAD') || req.path.startsWith('/api')) {
        next();
        return;
      }
      res.sendFile(path.join(distDir, 'index.html'), (err) => {
        if (err) next();
      });
    });
  }

  return app;
}
